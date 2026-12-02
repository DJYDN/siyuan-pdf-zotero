import test from "node:test";
import assert from "node:assert/strict";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");

function fixture() {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "条件并存");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "实验只在 30 wt% DBA 以下进行"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "DBA 提高增强驱动力",
        body: "DBA 含量提高时驱动力上升。", conditions: "DBA ≤ 30 wt%", evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    return {state, project, evidence, node};
}

test("omitted conditions inherit the target boundary instead of erasing it", () => {
    const {state, project, evidence, node} = fixture();
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: "DBA 含量提高时驱动力先升后降。",
        evidenceIds: [evidence.id]});
    assert.ok(candidate);
    assert.equal(candidate.proposedConditions, "DBA ≤ 30 wt%", "omission is not a boundary removal");
});

test("unknown conditions stay distinguishable from an explicitly unconditional claim", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "无条件");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t2", messageId: "m2", quote: "定性描述"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "无边界结论",
        body: "结论正文。", evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    assert.equal(node.conditions, undefined, "a legacy/new node without boundaries has no value, not an empty string");
    const unknown = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: "修订后的正文。", evidenceIds: [evidence.id]});
    assert.ok(unknown, "a body revision is still a candidate even without boundary info");
    assert.equal(unknown.proposedConditions, undefined, "omission must not be stored as unconditional");
    // Same title/body but an explicit "no boundary" is a different proposal, not a duplicate.
    const explicit = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: "修订后的正文。", proposedConditions: "",
        evidenceIds: [evidence.id]});
    assert.ok(explicit, "explicit empty conditions differ from unassessed conditions");
    assert.equal(explicit.proposedConditions, "");
    assert.notEqual(unknown.id, explicit.id);
});

test("accepting a revision updates body/conditions and flags formulas, keeping evidence", () => {
    const {state, project, evidence, node} = fixture();
    knowledge.addKnowledgeFormula(state, node.id, {latex: "F=kd", variables: "k 弹簧常数", conditions: "线性区"});
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: "DBA 提高先增强后减弱", proposedBody: "低含量增强，超阈值后减弱。",
        proposedConditions: "DBA ≤ 30 wt% 增强，> 40 wt% 减弱", evidenceIds: [evidence.id]});
    const bodyBefore = node.body;
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept"), true);
    const updated = state.nodes[node.id];
    assert.notEqual(updated.body, bodyBefore);
    assert.match(updated.conditions, /> 40 wt%/);
    assert.ok(updated.contentBlocks.every(block => block.needsReview), "old formulas must be re-reviewed");
    assert.ok(updated.aliases.includes("DBA 提高先增强后减弱"), "a changed title becomes an alias");
    assert.ok(updated.evidenceIds.includes(evidence.id));
    assert.equal(state.maintenanceCandidates[candidate.id].status, "accepted");
    const change = state.changes.find(item => item.entity === "node" && item.reason === "人工接受知识修订候选");
    assert.ok(change, "accept is audited");
    assert.equal(change.before.body, bodyBefore);
});

test("accepting an unassessed revision keeps the recorded boundary", () => {
    const {state, project, evidence, node} = fixture();
    // A legacy candidate without a conditions field (unassessed).
    state.maintenanceCandidates.legacy = {id: "legacy", projectId: project.id, targetNodeId: node.id,
        targetRevisionAt: node.updatedAt, proposedKind: "finding", proposedTitle: node.title,
        proposedBody: "更精确的正文。", evidenceIds: [evidence.id], status: "pending", createdAt: 1, updatedAt: 1};
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, "legacy", "accept"), true);
    assert.equal(state.nodes[node.id].body, "更精确的正文。");
    assert.equal(state.nodes[node.id].conditions, "DBA ≤ 30 wt%", "unknown must not erase the old boundary");
});

test("keeping a candidate separate preserves the original claim and creates a conditional one", () => {
    const {state, project, evidence, node} = fixture();
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: "高含量时驱动力下降。",
        proposedConditions: "DBA > 40 wt%", evidenceIds: [evidence.id]});
    const originalBody = node.body;
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "separate"), true);
    assert.equal(state.nodes[node.id].body, originalBody, "the original claim is untouched");
    const parallel = Object.values(state.nodes).find(item => item.id !== node.id && item.title === node.title);
    assert.ok(parallel, "a same-title parallel claim is allowed for a different boundary");
    assert.equal(parallel.conditions, "DBA > 40 wt%");
    assert.equal(parallel.createdBy, "user");
    assert.equal(state.maintenanceCandidates[candidate.id].status, "separate");
    // The batch undo restores both entities and returns the candidate to pending.
    const batchId = state.changes.find(item => item.reason === "人工保留条件不同的独立主张")?.batchId;
    assert.ok(batchId);
    assert.equal(knowledge.undoKnowledgeBatch(state, batchId), true);
    assert.equal(state.nodes[node.id].body, originalBody);
    assert.equal(Object.values(state.nodes).filter(item => item.title === node.title).length, 1);
    assert.equal(state.maintenanceCandidates[candidate.id].status, "pending");
});

test("merging protects different or unassessed boundaries", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "合并保护");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t3", messageId: "m3", quote: "边界实验"});
    const make = (title, conditions) => knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title, body: "正文", conditions, evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    const a = make("主张 A", "DBA ≤ 30 wt%");
    const b = make("主张 B", "DBA ≤ 30 wt%");
    assert.ok(knowledge.mergeKnowledgeNodes(state, b.id, a.id), "same boundary can merge");
    const c = make("主张 C", "DBA > 40 wt%");
    assert.equal(knowledge.mergeKnowledgeNodes(state, c.id, a.id), null, "different boundaries cannot merge");
    const d = make("主张 D", undefined);
    const e = make("主张 E", "");
    assert.equal(knowledge.mergeKnowledgeNodes(state, e.id, d.id), null, "unknown != explicitly unconditional");
    const f = make("主张 F", undefined);
    assert.ok(knowledge.mergeKnowledgeNodes(state, f.id, d.id), "both unassessed can merge");
});

test("AI cannot append evidence to a locked node while the user still can", () => {
    const {state, project, evidence, node} = fixture();
    node.locked = true;
    const extra = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t4", messageId: "m4", quote: "另一条证据"});
    const before = JSON.stringify(node);
    const blocked = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: node.title,
        body: node.body, conditions: node.conditions, evidenceIds: [extra.id], actor: "ai", reason: "AI 补证"});
    assert.equal(blocked?.id, node.id);
    assert.equal(JSON.stringify(state.nodes[node.id]), before, "locked claims reject AI evidence appends");
    const allowed = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: node.title,
        body: "人工修订正文。", conditions: node.conditions, evidenceIds: [extra.id], actor: "user", reason: "人工补证"});
    assert.equal(allowed?.body, "人工修订正文。");
    assert.ok(state.nodes[node.id].evidenceIds.includes(extra.id), "the user can still edit a locked claim");
});

test("revision candidates are refused when the target moved or is superseded", () => {
    const {state, project, evidence, node} = fixture();
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: "新正文。", evidenceIds: [evidence.id]});
    node.updatedAt += 1;
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept"), false,
        "a stale revision must not overwrite a later edit");
    node.updatedAt = candidate.targetRevisionAt;
    node.status = "superseded";
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept"), false);
});
