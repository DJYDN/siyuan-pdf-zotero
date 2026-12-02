import test from "node:test";
import assert from "node:assert/strict";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const ai = await import("../../.test-build/qa-knowledge-ai.mjs");

function fixture() {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "来源审阅");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const support = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 3, fingerprint: "hash-a", quote: "The blocking force increases with DBA up to 30 wt%."});
    const against = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 4, fingerprint: "hash-a", quote: "Above 40 wt% the blocking force decreases with DBA."});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "DBA 含量提高驱动力增强", body: "驱动力随 DBA 含量提高。",
        evidenceIds: [support.id, against.id], actor: "user", reason: "初始"});
    return {state, project, support, against, node};
}

test("support review records stance, reason and the condition it was judged under", () => {
    const {state, support, against, node} = fixture();
    const link = knowledge.reviewKnowledgeSupport(state, node.id, support.id, "supports",
        "原文报告 30 wt% 以下力随含量上升", 100, "DBA ≤ 30 wt%");
    assert.ok(link);
    assert.equal(link.condition, "DBA ≤ 30 wt%");
    assert.equal(link.reviewState, "reviewed");
    assert.equal(knowledge.supportAssessment(state, node.id), "supported");
    const change = state.changes.find(item => item.entity === "support");
    assert.equal(change.after.condition, "DBA ≤ 30 wt%");
    // A counterexample under another condition yields "mixed", not a silent replacement.
    knowledge.reviewKnowledgeSupport(state, node.id, against.id, "refutes",
        "原文报告 40 wt% 以上力随含量下降", 200, "DBA > 40 wt%");
    assert.equal(knowledge.supportAssessment(state, node.id), "mixed");
    assert.equal(Object.values(state.supportLinks).filter(item => item.reviewState === "reviewed").length, 2);
});

test("stale PDF evidence loses its reviewed force without deleting the review record", () => {
    const {state, support, node} = fixture();
    knowledge.reviewKnowledgeSupport(state, node.id, support.id, "supports", "原文明确报告", 100, "");
    const usable = () => false;
    assert.equal(knowledge.supportAssessment(state, node.id, usable), "unreviewed",
        "a stale source cannot keep certifying the claim");
    const link = Object.values(state.supportLinks).find(item => item.evidenceId === support.id);
    assert.equal(link.reviewState, "reviewed", "the review record is kept for re-review");
    assert.equal(state.evidence[support.id].quote.length > 0, true, "the located quote is not deleted");
});

test("AI relations require a passage that states the relation itself", async () => {
    const {state, project} = fixture();
    const pageText = "The sensor uses a conductive hydrogel for strain detection. The hydrogel and the circuit are co-designed.";
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u",
        assistantMessageId: "a", question: "材料与传感器如何关联？", answer: "水凝胶与电路需要协同设计。",
        sentPages: [1], pageText: async () => pageText, currentFingerprint: "hash-a"};
    const count = await ai.applyKnowledgeDraft(state, turn, {nodes: [
        {kind: "method", title: "导电水凝胶", body: "用于应变检测。",
            pdfEvidence: [{page: 1, quote: "The sensor uses a conductive hydrogel for strain detection."}]},
        {kind: "method", title: "协同设计电路", body: "水凝胶与电路协同设计。",
            pdfEvidence: [{page: 1, quote: "The hydrogel and the circuit are co-designed."}]},
    ], relations: [
        {fromTitle: "导电水凝胶", toTitle: "协同设计电路", relation: "depends",
            pdfEvidence: [{page: 1, quote: "This sentence is not in the supplied page."}]},
        {fromTitle: "导电水凝胶", toTitle: "协同设计电路", relation: "similar",
            pdfEvidence: [{page: 1, quote: "The hydrogel and the circuit are co-designed."}]},
    ]});
    assert.equal(count, 2, "new identities wait for review before relations can enter the graph");
    assert.equal(Object.values(state.edges).length, 0);
    for (const candidate of Object.values(state.maintenanceCandidates)) {
        assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept"), true);
    }
    assert.equal(await ai.applyKnowledgeDraft(state, turn, {relations: [
        {fromTitle: "导电水凝胶", toTitle: "协同设计电路", relation: "depends",
            pdfEvidence: [{page: 1, quote: "This sentence is not in the supplied page."}]},
        {fromTitle: "导电水凝胶", toTitle: "协同设计电路", relation: "similar",
            pdfEvidence: [{page: 1, quote: "The hydrogel and the circuit are co-designed."}]},
    ]}), 1);
    const edges = Object.values(state.edges);
    assert.equal(edges.length, 1, "the relation with invented evidence is rejected");
    assert.equal(edges[0].relation, "similar");
    assert.equal(edges[0].evidenceIds.length, 1);
    const edgeEvidence = state.evidence[edges[0].evidenceIds[0]];
    assert.match(edgeEvidence.quote, /co-designed/);
    // Endpoint evidence is not silently attached to the relation.
    const endpointEvidence = new Set(Object.values(state.nodes).flatMap(node => node.evidenceIds));
    assert.equal(edges[0].evidenceIds.some(id => !endpointEvidence.has(id)), false);
});

test("relation review needs an explicit reason and records its condition", () => {
    const {state, project, support, node} = fixture();
    const other = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "高含量驱动力下降", body: "超过阈值后下降。", conditions: "DBA > 40 wt%",
        evidenceIds: [support.id], actor: "user", reason: "并存"});
    const edge = knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: node.id, toId: other.id,
        relation: "contradicts", condition: "", evidenceIds: [support.id], actor: "ai", reason: "候选"});
    assert.ok(edge);
    assert.equal(knowledge.reviewKnowledgeEdge(state, edge.id, "太短", 100, "DBA > 40 wt%"), null);
    const reviewed = knowledge.reviewKnowledgeEdge(state, edge.id, "对照原文，超过阈值后结果相反", 200, "DBA > 40 wt%");
    assert.ok(reviewed);
    assert.equal(reviewed.validation, "reviewed");
    assert.equal(reviewed.condition, "DBA > 40 wt%");
    assert.equal(reviewed.reviewNote, "对照原文，超过阈值后结果相反");
    assert.equal(state.nodes[node.id].status, "contested", "reviewing a contradiction marks the claim contested");
});

test("normalization keeps support conditions", () => {
    const {state, support, node} = fixture();
    knowledge.reviewKnowledgeSupport(state, node.id, support.id, "refutes", "原文只支持部分区间", 100, "DBA > 40 wt%");
    const clone = JSON.parse(JSON.stringify(state));
    const normalized = knowledge.normalizeKnowledgeState(clone);
    const link = Object.values(normalized.supportLinks).find(item => item.evidenceId === support.id);
    assert.equal(link.condition, "DBA > 40 wt%");
    assert.equal(link.stance, "refutes");
});
