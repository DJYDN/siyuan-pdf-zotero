import test from "node:test";
import assert from "node:assert/strict";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const ai = await import("../../.test-build/qa-knowledge-ai.mjs");

function fixture() {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "作用域");
    const other = knowledge.createKnowledgeProject(state, "另一项目");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    knowledge.assignPdfToProject(state, other.id, "pdf-b");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash-a", quote: "阳极薄层电荷积累驱动弯曲"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "阳极薄层驱动弯曲", body: "弯曲集中在阳极薄层。", evidenceIds: [evidence.id],
        actor: "user", reason: "初始"});
    const foreignEvidence = knowledge.recordEvidence(state, {projectId: other.id, origin: "pdf", attachmentId: "pdf-b",
        page: 1, fingerprint: "hash-b", quote: "另一个项目的证据"});
    const foreign = knowledge.upsertKnowledgeNode(state, {projectId: other.id, kind: "finding",
        title: "另一个项目的同名主张", body: "其他项目内容。", evidenceIds: [foreignEvidence.id],
        actor: "user", reason: "初始"});
    return {state, project, other, evidence, node, foreign};
}

test("three memory scopes declare distinct trust roles", () => {
    assert.equal(knowledge.MEMORY_SCOPE_ROLE.domain, "evidence");
    assert.equal(knowledge.MEMORY_SCOPE_ROLE.path, "navigation");
    assert.equal(knowledge.MEMORY_SCOPE_ROLE.preference, "workflow");
});

test("research path entries are project-scoped work logs", () => {
    const {state, project, other, node, foreign} = fixture();
    const entry = knowledge.recordResearchTrailEntry(state, project.id, {kind: "question",
        text: "阳极薄层为什么先形变？", nodeIds: [node.id, foreign.id], threadId: "th-1"}, 100);
    assert.ok(entry);
    assert.deepEqual(entry.nodeIds, [node.id], "nodes from other projects are dropped from the trail");
    knowledge.recordResearchTrailEntry(state, project.id, {kind: "visit", text: "查看了阳极薄层节点",
        nodeIds: [node.id]}, 200);
    assert.equal(knowledge.recordResearchTrailEntry(state, other.id, {kind: "decision", text: "决定保留两个项目"}, 300)?.kind, "decision");
    assert.equal(knowledge.recordResearchTrailEntry(state, "missing-project", {kind: "visit", text: "x"}), null);
    const trail = knowledge.trailForProject(state, project.id);
    assert.equal(trail.entries.length, 2);
    assert.equal(knowledge.trailForProject(state, other.id).entries.length, 1);
    const hints = knowledge.researchPathHints(state, project.id);
    assert.match(hints, /提问：阳极薄层为什么先形变/);
    assert.match(hints, /查看：查看了阳极薄层节点/);
    assert.equal(knowledge.researchPathHints(state, project.id).includes("其他项目"), false);
});

test("trails and decisions never enter retrieval as evidence", () => {
    const {state, project, evidence, node} = fixture();
    knowledge.recordResearchTrailEntry(state, project.id, {kind: "question",
        text: "独特路径词 ZebraTrailOnly 是否可作为证据？", nodeIds: [node.id]}, 100);
    state.decisions.d1 = {id: "d1", projectId: project.id, kind: "term-corrected",
        fromTitle: "独特偏好词 ZebraPrefOnly", toTitle: "新术语", createdAt: 100};
    const memory = ai.retrieveProjectMemoryContext(state, project.id, "ZebraTrailOnly ZebraPrefOnly 阳极薄层", "pdf-a", 6,
        {"pdf-a": "hash-a"});
    assert.equal(memory.text.includes("ZebraTrailOnly"), false, "paths are navigation, not citations");
    assert.equal(memory.text.includes("ZebraPrefOnly"), false, "preferences are workflow, not evidence");
    assert.match(memory.text, /阳极薄层/, "domain knowledge is still retrieved");
    assert.equal(Object.keys(state.evidence).length, 2, "retrieval does not create evidence");
});

test("cross-project access requires an explicit opt-in", () => {
    const {state, project, node, foreign} = fixture();
    assert.equal(knowledge.canAccessKnowledgeNode(state, project.id, foreign.id), false);
    assert.equal(knowledge.canAccessKnowledgeNode(state, project.id, foreign.id, {explicitCrossProject: true}), true);
    assert.equal(knowledge.canAccessKnowledgeNode(state, project.id, "missing"), false);
    assert.equal(knowledge.canAccessKnowledgeNode(state, project.id, node.id), true);
});

test("normalization keeps trails and migrates legacy states to schema 3", () => {
    const {state, project} = fixture();
    knowledge.recordResearchTrailEntry(state, project.id, {kind: "question", text: "保留的路径"}, 100);
    const raw = JSON.parse(JSON.stringify(state));
    raw.schema = 2;
    const {state: migrated, report} = knowledge.migrateKnowledgeState(raw);
    assert.equal(report.schemaBefore, 2);
    assert.equal(report.schemaAfter, 3);
    assert.equal(report.counts.trails, 1);
    assert.equal(Object.keys(migrated.trails).length, 1);
    assert.equal(Object.values(migrated.trails)[0].entries[0].text, "保留的路径");
    // Malformed trail entries are dropped without touching domain knowledge.
    raw.trails.bad = {id: "bad", projectId: project.id, name: "坏路径", entries: [{id: "e", kind: "nope", text: ""}],
        createdAt: 1, updatedAt: 1};
    const normalized = knowledge.normalizeKnowledgeState(raw);
    assert.equal(normalized.trails.bad.entries.length, 0);
    assert.equal(Object.keys(normalized.nodes).length > 0, true);
});

test("path hints are labeled as non-evidence in the maintenance prompt builder", () => {
    const {state, project} = fixture();
    knowledge.recordResearchTrailEntry(state, project.id, {kind: "question", text: "先看阳极薄层"}, 100);
    const hints = knowledge.researchPathHints(state, project.id);
    assert.match(hints, /提问/);
    // The prompt text itself is assembled inside the AI call; the helper must stay a plain work log.
    assert.doesNotMatch(hints, /PDF|引用来源|证据/);
});
