import test from "node:test";
import assert from "node:assert/strict";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const ai = await import("../../.test-build/qa-knowledge-ai.mjs");

function fixture() {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "结构化维护");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 3, fingerprint: "hash-a", quote: "At high DBA content the blocking force decreases."});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "DBA 提高增强驱动力", body: "随着 DBA 含量提高，驱动力增强。", conditions: "DBA ≤ 30 wt%",
        evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    knowledge.addKnowledgeFormula(state, node.id, {latex: "F=kd", variables: "k", conditions: "线性区"});
    return {state, project, evidence, node};
}

test("refine_condition requires a new boundary and records structured metadata", () => {
    const {state, project, evidence, node} = fixture();
    const missing = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: node.body, evidenceIds: [evidence.id],
        operation: "refine_condition"});
    assert.equal(missing, null, "a condition refinement without conditions is rejected");
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: node.body, proposedConditions: "DBA > 40 wt%",
        evidenceIds: [evidence.id], operation: "refine_condition", rationale: "高含量区间的结果相反",
        uncertainty: "medium"});
    assert.ok(candidate);
    assert.equal(candidate.operation, "refine_condition");
    assert.equal(candidate.proposedConditions, "DBA > 40 wt%");
    assert.equal(candidate.rationale, "高含量区间的结果相反");
    assert.equal(candidate.uncertainty, "medium");
});

test("record_dispute stores stance/rationale and falls back to unclear for an invalid stance", () => {
    const {state, project, evidence, node} = fixture();
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: node.body,
        evidenceIds: [evidence.id], operation: "record_dispute", stance: "refutes",
        rationale: "该来源报告高含量下力下降", uncertainty: "high"});
    assert.ok(candidate);
    assert.equal(candidate.operation, "record_dispute");
    assert.equal(candidate.stance, "refutes");
    const coerced = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: "另一条争议描述",
        evidenceIds: [evidence.id], operation: "record_dispute", stance: "maybe"});
    assert.ok(coerced);
    assert.equal(coerced.stance, "unclear", "invalid stances are downgraded, never trusted");
});

test("accepting a condition refinement changes boundaries only and flags formulas", () => {
    const {state, project, evidence, node} = fixture();
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: node.body, proposedConditions: "DBA > 40 wt%",
        evidenceIds: [evidence.id], operation: "refine_condition", rationale: "阈值以上相反"});
    const bodyBefore = state.nodes[node.id].body;
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept"), true);
    assert.equal(state.nodes[node.id].body, bodyBefore, "refinement does not rewrite the claim body");
    assert.equal(state.nodes[node.id].conditions, "DBA > 40 wt%");
    assert.ok(state.nodes[node.id].contentBlocks.every(block => block.needsReview), "formulas must be re-reviewed");
    assert.ok(state.nodes[node.id].evidenceIds.includes(evidence.id));
    const change = state.changes.find(item => item.reason === "人工接受条件细化候选");
    assert.ok(change, "refinement acceptance is audited");
    assert.equal(change.before.conditions, "DBA ≤ 30 wt%");
});

test("accepting a dispute marks the claim contested and keeps the refuting review record", () => {
    const {state, project, evidence, node} = fixture();
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: node.body,
        evidenceIds: [evidence.id], operation: "record_dispute", stance: "refutes",
        rationale: "高含量下力下降，与主张相反", uncertainty: "high"});
    const bodyBefore = state.nodes[node.id].body;
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept"), true);
    assert.equal(state.nodes[node.id].body, bodyBefore, "recording a dispute never rewrites the claim");
    assert.equal(state.nodes[node.id].status, "contested");
    const link = Object.values(state.supportLinks).find(item => item.nodeId === node.id && item.evidenceId === evidence.id);
    assert.ok(link, "the disputed source becomes a support link");
    assert.equal(link.stance, "refutes");
    assert.equal(link.reviewState, "reviewed");
    assert.match(link.rationale, /高含量/);
    assert.equal(knowledge.supportAssessment(state, node.id), "refuted");
    assert.ok(state.changes.some(item => item.entity === "node" && /存在分歧/.test(item.reason)));
    // Undo restores the claim status, removes the review link and reopens the candidate.
    const batchId = state.changes.find(item => item.reason === "人工确认存在分歧，主张标为有争议")?.batchId;
    assert.ok(batchId);
    assert.equal(knowledge.undoKnowledgeBatch(state, batchId), true);
    assert.equal(state.nodes[node.id].status, "grounded");
    assert.equal(Object.values(state.supportLinks).some(item => item.stance === "refutes" && item.reviewState === "reviewed"), false);
    assert.equal(state.maintenanceCandidates[candidate.id].status, "pending");
});

test("normalization keeps structured operation metadata and explicit empty conditions", () => {
    const raw = {
        schema: 1,
        projects: {p: {id: "p", name: "项目", attachmentIds: [], createdAt: 1, updatedAt: 1}},
        activeProjectByAttachment: {},
        evidence: {},
        supportLinks: {},
        nodes: {n: {id: "n", projectId: "p", kind: "finding", title: "节点", body: "正文",
            status: "grounded", evidenceIds: [], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1}},
        edges: {},
        maintenanceCandidates: {
            c1: {id: "c1", projectId: "p", targetNodeId: "n", proposedKind: "finding", proposedTitle: "节点",
                proposedBody: "正文", proposedConditions: "", operation: "refine_condition", rationale: "边界更窄",
                uncertainty: "high", evidenceIds: [], status: "pending", createdAt: 1, updatedAt: 1},
            c2: {id: "c2", projectId: "p", targetNodeId: "n", proposedKind: "finding", proposedTitle: "节点",
                proposedBody: "正文", operation: "record_dispute", stance: "refutes", evidenceIds: [],
                status: "pending", createdAt: 1, updatedAt: 1},
        },
        changes: [],
    };
    const state = knowledge.normalizeKnowledgeState(raw);
    assert.equal(state.maintenanceCandidates.c1.operation, "refine_condition");
    assert.equal(state.maintenanceCandidates.c1.proposedConditions, "", "explicit empty conditions survive");
    assert.equal(state.maintenanceCandidates.c1.uncertainty, "high");
    assert.equal(state.maintenanceCandidates.c2.operation, "record_dispute");
    assert.equal(state.maintenanceCandidates.c2.stance, "refutes");
});

test("blank and conversational turns never reach extraction", () => {
    assert.equal(ai.isLowValueTurn("谢谢，先这样。", "好的，随时继续。"), true);
    assert.equal(ai.isLowValueTurn("", ""), true);
    assert.equal(ai.isLowValueTurn("这篇文章的结论是什么？", "短结论"), true, "too little content to extract");
    assert.equal(ai.isLowValueTurn("接触角与电压的关系式？", "$\\cos\\theta=\\cos\\theta_0+CV^2/(2\\gamma)$"), false,
        "a short but substantive formula answer is kept");
    assert.equal(ai.isLowValueTurn("作者如何解释弯曲？",
        "作者把弯曲归因于阳极薄层空间电荷积累，并给出电压与曲率的定量关系。"), false);
});

test("AI refine/dispute operations queue review candidates without rewriting the graph", async () => {
    const {state, project, node} = fixture();
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const pageText = "At high DBA content above 40 wt% the blocking force decreases with increasing plasticizer.";
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u",
        assistantMessageId: "a", question: "DBA 含量提高会怎样影响驱动力？", answer: "高含量时驱动力下降。",
        sentPages: [1], pageText: async () => pageText, currentFingerprint: "hash-a"};
    const bodyBefore = node.body;
    const conditionsBefore = node.conditions;
    const applied = await ai.applyKnowledgeDraft(state, turn, {operation: "maintain", nodes: [{
        kind: "finding", title: node.title, body: node.body, existingNodeId: node.id, operation: "refine_condition",
        conditions: "DBA > 40 wt%", rationale: "高含量区间结果相反",
        pdfEvidence: [{page: 1, quote: "At high DBA content above 40 wt% the blocking force decreases"}],
    }]});
    assert.equal(applied, 1, "the refinement is queued");
    assert.equal(state.nodes[node.id].body, bodyBefore, "graph is untouched before review");
    assert.equal(state.nodes[node.id].conditions, conditionsBefore);
    const candidate = Object.values(state.maintenanceCandidates)[0];
    assert.equal(candidate.operation, "refine_condition");
    assert.equal(candidate.proposedConditions, "DBA > 40 wt%");

    const disputed = await ai.applyKnowledgeDraft(state, turn, {operation: "maintain", nodes: [{
        kind: "finding", title: node.title, body: node.body, existingNodeId: node.id, operation: "record_dispute",
        stance: "refutes", rationale: "高含量下力下降",
        pdfEvidence: [{page: 1, quote: "At high DBA content above 40 wt% the blocking force decreases"}],
    }]});
    assert.equal(disputed, 1);
    const disputeCandidate = Object.values(state.maintenanceCandidates).find(item => item.operation === "record_dispute");
    assert.ok(disputeCandidate);
    assert.equal(disputeCandidate.stance, "refutes");
    assert.equal(state.nodes[node.id].status, "grounded", "a dispute is not auto-applied");
});

test("no_change drafts and drafts without evidence change nothing", async () => {
    const {state, project, node} = fixture();
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u",
        assistantMessageId: "a", question: "问题", answer: "这是一个足够长的回答，用于测试没有证据时不写入。",
        sentPages: [1], pageText: async () => "无关页面文本", currentFingerprint: "hash-a"};
    const before = JSON.stringify(state);
    assert.equal(await ai.applyKnowledgeDraft(state, turn, {operation: "no_change", nodes: [], relations: []}), 0);
    assert.equal(JSON.stringify(state), before);
    assert.equal(await ai.applyKnowledgeDraft(state, turn, {operation: "maintain", nodes: [{
        kind: "finding", title: "新结论", body: "没有摘录支撑的结论", pdfEvidence: [{page: 1, quote: "不存在于页面的句子"}],
    }]}), 0);
    assert.equal(state.nodes[node.id].body, "随着 DBA 含量提高，驱动力增强。");
});
