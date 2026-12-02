import test from "node:test";
import assert from "node:assert/strict";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const ai = await import("../../.test-build/qa-knowledge-ai.mjs");

function fixture() {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "用户决定");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "高含量下输出力下降"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "DBA 提高增强驱动力", body: "驱动力随 DBA 含量提高。", conditions: "DBA ≤ 30 wt%",
        evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    return {state, project, evidence, node};
}

test("a dismissed proposal is remembered and surfaced to later maintenance", () => {
    const {state, project, evidence, node} = fixture();
    const first = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: "DBA 提高先增强后减弱", proposedBody: "低含量增强，高含量减弱。",
        evidenceIds: [evidence.id]});
    assert.ok(first);
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, first.id, "dismiss"), true);
    const refusal = Object.values(state.decisions).find(item => item.kind === "revision-refused");
    assert.ok(refusal, "the refusal is stored as a durable decision");
    assert.equal(refusal.subjectNodeId, node.id);
    assert.equal(refusal.fromTitle, "DBA 提高先增强后减弱");
    const refusalChange = state.changes.find(change => change.entity === "decision" && change.entityId === refusal.id);
    assert.ok(refusalChange, "the refusal is also an auditable change");
    assert.match(refusalChange.reason, /拒绝修订/);
    const hints = ai.projectDecisionHints(state, project.id);
    assert.match(hints, /用户已拒绝/);
    assert.match(hints, /DBA 提高先增强后减弱/);
    // The exact same wording is still suppressed; a substantively different proposal stays reviewable
    // (the refusal is surfaced to the model instead of hard-blocking all future changes).
    assert.equal(knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: "DBA 提高先增强后减弱", proposedBody: "低含量增强，高含量减弱。",
        evidenceIds: [evidence.id]}), null);
    const different = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: "高含量区间驱动力下降", proposedBody: "超过阈值后驱动力下降。",
        evidenceIds: [evidence.id]});
    assert.ok(different, "a different proposal is still reviewable");
});

test("correcting a term records the decision and feeds maintenance hints", () => {
    const {state, project, node} = fixture();
    knowledge.editKnowledgeNode(state, node.id, {title: "DBA 含量与驱动力的关系"}, "用户纠正术语");
    const decision = Object.values(state.decisions).find(item => item.kind === "term-corrected");
    assert.ok(decision);
    assert.equal(decision.fromTitle, "DBA 提高增强驱动力");
    assert.equal(decision.toTitle, "DBA 含量与驱动力的关系");
    const correctionChange = state.changes.find(change => change.entity === "decision" && change.entityId === decision.id);
    assert.ok(correctionChange, "a term correction is auditable");
    assert.match(correctionChange.reason, /术语纠正/);
    const hints = ai.projectDecisionHints(state, project.id);
    assert.match(hints, /术语纠正/);
    assert.match(hints, /DBA 提高增强驱动力/);
    assert.match(hints, /DBA 含量与驱动力的关系/);
});

test("keeping a dispute separate creates a conditioned conflict relation and decision", () => {
    const {state, project, evidence, node} = fixture();
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: "DBA 提高增强驱动力",
        proposedBody: "超过 40 wt% 后驱动力下降。", proposedConditions: "DBA > 40 wt%",
        evidenceIds: [evidence.id], operation: "record_dispute", stance: "refutes",
        rationale: "高含量区间结果相反"});
    assert.ok(candidate);
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "separate"), true);
    const parallel = Object.values(state.nodes).find(item => item.id !== node.id);
    assert.ok(parallel);
    const edge = Object.values(state.edges)[0];
    assert.equal(edge.relation, "contradicts", "opposite results under another boundary are linked as conflicting");
    assert.equal(edge.condition, "DBA > 40 wt%");
    assert.equal(edge.fromId, node.id);
    assert.equal(edge.toId, parallel.id);
    const decision = Object.values(state.decisions).find(item => item.kind === "coexist-conflict");
    assert.ok(decision);
    assert.equal(decision.counterpartNodeId, parallel.id);
    assert.equal(decision.condition, "DBA > 40 wt%");
    const coexisting = knowledge.coexistingClaims(state, node.id);
    assert.equal(coexisting.length, 1);
    assert.equal(coexisting[0].node.id, parallel.id);
    assert.equal(coexisting[0].relation, "contradicts");
    assert.equal(coexisting[0].condition, "DBA > 40 wt%");
    assert.equal(coexisting[0].evidenceCount, 1);
    // The batch undo removes the parallel claim and its relation, leaving the original intact.
    const batchId = state.changes.find(item => item.reason === "人工保留条件不同的独立主张")?.batchId;
    assert.ok(batchId);
    assert.equal(knowledge.undoKnowledgeBatch(state, batchId), true);
    assert.equal(state.nodes[node.id].status, "provisional", "the original status is restored");
    assert.equal(Object.values(state.edges).length, 0);
    assert.equal(Object.values(state.nodes).filter(item => item.id !== node.id).length, 0);
    assert.equal(Object.keys(state.decisions).length, 0, "the coexistence decision is undone with the batch");
});

test("normalization preserves user decisions and drops only malformed ones", () => {
    const raw = {
        schema: 2,
        projects: {p: {id: "p", name: "项目", attachmentIds: [], createdAt: 1, updatedAt: 1}},
        activeProjectByAttachment: {},
        evidence: {},
        supportLinks: {},
        nodes: {},
        edges: {},
        maintenanceCandidates: {},
        decisions: {
            d1: {id: "d1", projectId: "p", kind: "term-corrected", fromTitle: "旧术语", toTitle: "新术语", createdAt: 1},
            d2: {id: "d2", projectId: "p", kind: "unknown-kind", createdAt: 1},
            d3: {id: "d3", projectId: "p", kind: "coexist-conflict", condition: "高压区", note: "contradicts", createdAt: 2},
        },
        changes: [],
    };
    const {state, report} = knowledge.migrateKnowledgeState(raw);
    assert.deepEqual(Object.keys(state.decisions), ["d1", "d3"]);
    assert.equal(state.decisions.d1.toTitle, "新术语");
    assert.equal(state.decisions.d3.condition, "高压区");
    assert.ok(report.repairs.some(item => /用户决定 d2/.test(item)));
    assert.equal(report.counts.decisions, 2);
});
