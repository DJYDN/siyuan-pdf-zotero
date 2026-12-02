import test from "node:test";
import assert from "node:assert/strict";

const k = await import("../../.test-build/qa-knowledge.mjs");

test("research memory is project-scoped and PDF quotes require exact source text", () => {
    const state = k.emptyKnowledgeState();
    const a = k.createKnowledgeProject(state, " 柔性传感 ", "", 1);
    const b = k.createKnowledgeProject(state, "机器人", "", 1);
    assert.equal(a.name, "柔性传感");
    assert.equal(k.assignPdfToProject(state, a.id, "pdf-1", 2), true);
    assert.equal(k.projectForPdf(state, "pdf-1")?.id, a.id);
    assert.equal(k.verifiedPdfQuote("Different sensing mechanisms", "Different   sensing mechanisms are compared."), "Different sensing mechanisms");
    assert.equal(k.verifiedPdfQuote("Made up quote about sensors", "Different sensing mechanisms are compared."), "");
    assert.equal(k.recordEvidence(state, {projectId: b.id, origin: "pdf", attachmentId: "pdf-1", page: 2, quote: "Different sensing mechanisms"}), null);
    const evidence = k.recordEvidence(state, {projectId: a.id, origin: "pdf", attachmentId: "pdf-1", page: 2, quote: "Different sensing mechanisms"}, 3);
    assert.ok(evidence?.id);
    assert.equal(k.recordEvidence(state, {projectId: a.id, origin: "pdf", attachmentId: "pdf-1", page: 2, quote: "Different sensing mechanisms"})?.id, evidence.id);
});

test("PDF evidence is versioned and older copies remain auditable after replacement", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "版本测试");
    k.assignPdfToProject(state, project.id, "pdf-1");
    const input = {projectId: project.id, origin: "pdf", attachmentId: "pdf-1", page: 2,
        quote: "A verified quote from page two", fingerprint: "hash-before"};
    const old = k.recordEvidence(state, input);
    const newer = k.recordEvidence(state, {...input, fingerprint: "hash-after"});
    assert.notEqual(old.id, newer.id);
    assert.equal(k.currentPdfEvidence(old, {"pdf-1": "hash-after"}), false);
    assert.equal(k.currentPdfEvidence(newer, {"pdf-1": "hash-after"}), true);
    assert.equal(k.currentPdfEvidence({...old, fingerprint: undefined}, {"pdf-1": "hash-before"}), false);
});

test("removing a PDF from a project preserves its evidence and other project memberships", () => {
    const state = k.emptyKnowledgeState();
    const a = k.createKnowledgeProject(state, "A");
    const b = k.createKnowledgeProject(state, "B");
    k.assignPdfToProject(state, a.id, "pdf-1");
    const evidence = k.recordEvidence(state, {projectId: a.id, origin: "pdf", attachmentId: "pdf-1", page: 1,
        quote: "The original PDF evidence stays archived", fingerprint: "hash"});
    k.assignPdfToProject(state, b.id, "pdf-1");
    assert.equal(k.removePdfFromProject(state, b.id, "pdf-1"), true);
    assert.equal(state.activeProjectByAttachment["pdf-1"], a.id);
    assert.equal(state.evidence[evidence.id].quote, evidence.quote);
    assert.equal(k.removePdfFromProject(state, a.id, "pdf-1"), true);
    assert.equal(state.activeProjectByAttachment["pdf-1"], undefined);
    assert.ok(state.evidence[evidence.id]);
    assert.equal(k.removePdfFromProject(state, a.id, "pdf-1"), false);
});

test("normalizeKnowledgeState drops PDF mappings that point at deleted projects", () => {
    const live = k.createKnowledgeProject(k.emptyKnowledgeState(), "保留");
    const state = k.normalizeKnowledgeState({
        projects: {[live.id]: live},
        activeProjectByAttachment: {"pdf-1": live.id, "pdf-2": "kp-missing"},
        evidence: {}, nodes: {}, edges: {}, changes: [],
    });
    assert.equal(state.activeProjectByAttachment["pdf-1"], live.id);
    assert.equal(state.activeProjectByAttachment["pdf-2"], undefined);
});

test("reading evidence is stored only in the selected project, not every project containing the PDF", () => {
    const state = k.emptyKnowledgeState();
    const a = k.createKnowledgeProject(state, "A");
    const b = k.createKnowledgeProject(state, "B");
    k.assignPdfToProject(state, a.id, "pdf-1");
    k.assignPdfToProject(state, b.id, "pdf-1");
    const evidence = k.recordProjectReadingEvidence(state, a.id, "pdf-1", 3, "A selected passage from the PDF", "hash-a");
    assert.ok(evidence);
    assert.equal(evidence.projectId, a.id);
    assert.equal(Object.values(state.evidence).filter(item => item.projectId === b.id).length, 0);
    assert.equal(k.recordProjectReadingEvidence(state, "", "pdf-1", 3, "A selected passage from the PDF", "hash-a"), null);
    assert.equal(k.recordProjectReadingEvidence(state, b.id, "pdf-1", 3, "A selected passage from the PDF", ""), null);
});

test("AI cannot overwrite a locked node; every change can be undone", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "A", "", 1);
    k.assignPdfToProject(state, project.id, "pdf-1");
    const evidence = k.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-1", page: 1, quote: "This is a grounded research claim"});
    const proposal = {projectId: project.id, kind: "finding", title: "结论", body: "原表述", evidenceIds: [evidence.id], actor: "ai", reason: "文献证据"};
    const node = k.upsertKnowledgeNode(state, proposal, 4);
    assert.equal(node.status, "grounded");
    const changesBeforeDuplicate = state.changes.length;
    k.upsertKnowledgeNode(state, proposal, 5);
    assert.equal(state.changes.length, changesBeforeDuplicate, "repeated extraction must not grow the audit log");
    node.locked = true;
    k.upsertKnowledgeNode(state, {...proposal, body: "覆盖"}, 5);
    assert.equal(state.nodes[node.id].body, "原表述");
    state.nodes[node.id].locked = false;
    const other = k.upsertKnowledgeNode(state, {...proposal, kind: "idea", title: "想法"}, 6);
    assert.equal(other.status, "provisional", "an idea is never promoted to a paper finding");
    const edge = k.upsertKnowledgeEdge(state, {projectId: project.id, fromId: node.id, toId: other.id, relation: "inspires", evidenceIds: [evidence.id], actor: "ai", reason: "迁移"}, 7);
    assert.ok(edge);
    assert.equal(k.undoKnowledgeChange(state, state.changes.at(-1).id, 8), true);
    assert.equal(state.edges[edge.id], undefined);
    assert.equal(state.changes.at(-2).revertedBy, state.changes.at(-1).id);
});

test("dialogue evidence cannot demote a finding that still has PDF evidence", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "跨轮次结论");
    k.assignPdfToProject(state, project.id, "pdf-1");
    const pdf = k.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-1", page: 1,
        quote: "The paper reports a measured sensing response", fingerprint: "hash"});
    const node = k.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "传感响应",
        body: "原文结论", evidenceIds: [pdf.id], actor: "ai", reason: "论文原文"});
    const dialogue = k.recordEvidence(state, {projectId: project.id, origin: "dialogue", threadId: "thread-1",
        messageId: "answer-2", quote: "后续讨论了相同结论的应用边界"});
    const updated = k.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "传感响应",
        body: "补充应用边界", evidenceIds: [dialogue.id], actor: "ai", reason: "问答补充"});
    assert.equal(updated.id, node.id);
    assert.equal(updated.status, "grounded");
    assert.deepEqual(new Set(updated.evidenceIds), new Set([pdf.id, dialogue.id]));
});

test("AI cannot revive a superseded node or link new relations to it", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "去重项目");
    const evidence = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m",
        quote: "同一个研究概念的两个名称"});
    const proposal = title => ({projectId: project.id, kind: "concept", title, body: title,
        evidenceIds: [evidence.id], actor: "user", reason: "手动整理"});
    const oldNode = k.upsertKnowledgeNode(state, proposal("旧名称"));
    const canonical = k.upsertKnowledgeNode(state, proposal("统一名称"));
    k.mergeKnowledgeNodes(state, oldNode.id, canonical.id);
    const before = JSON.stringify(state.nodes[oldNode.id]);
    assert.equal(k.upsertKnowledgeNode(state, {...proposal("旧名称"), body: "AI 再次提取", actor: "ai"}), null);
    assert.equal(JSON.stringify(state.nodes[oldNode.id]), before);
    assert.equal(k.upsertKnowledgeEdge(state, {projectId: project.id, fromId: oldNode.id, toId: canonical.id,
        relation: "similar", evidenceIds: [evidence.id], actor: "ai", reason: "自动关联"}), null);
});

test("AI contradiction remains a candidate until reviewed and relation deletion is reversible", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "项目");
    k.assignPdfToProject(state, project.id, "pdf-1");
    const evidence = k.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-1", page: 1, quote: "The paper reports different outcomes"});
    const node = title => k.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title, body: title,
        evidenceIds: [evidence.id], actor: "ai", reason: "证据"});
    const a = node("结果 A");
    const b = node("结果 B");
    const edge = k.upsertKnowledgeEdge(state, {projectId: project.id, fromId: a.id, toId: b.id,
        relation: "contradicts", evidenceIds: [evidence.id], actor: "ai", reason: "矛盾"});
    assert.equal(state.nodes[a.id].status, "grounded", "a proposed contradiction cannot decide scientific disagreement");
    assert.equal(state.nodes[b.id].status, "grounded");
    assert.equal(edge.validation, "candidate");
    assert.equal(k.removeKnowledgeEdge(state, edge.id), true);
    const deletion = state.changes.at(-1);
    assert.equal(state.edges[edge.id], undefined);
    assert.equal(k.undoKnowledgeChange(state, deletion.id), true);
    assert.equal(state.edges[edge.id].relation, "contradicts");
});

test("source presence and semantic support are separate; legacy records stay unreviewed", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "来源语义");
    k.assignPdfToProject(state, project.id, "pdf-1");
    const evidence = k.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-1",
        page: 2, quote: "The source discusses a material but does not prove the mechanism", fingerprint: "hash"});
    const node = k.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "某种机理",
        body: "需要独立核验的机理解释", evidenceIds: [evidence.id], actor: "ai", reason: "自动整理"});
    assert.equal(node.status, "grounded", "legacy status still means a source was located");
    assert.equal(k.supportAssessment(state, node.id), "unreviewed");
    const link = k.reviewKnowledgeSupport(state, node.id, evidence.id, "refutes", "该段未给出机理证明");
    assert.equal(link.reviewState, "reviewed");
    assert.equal(k.supportAssessment(state, node.id), "refuted");
    assert.equal(k.supportAssessment(state, node.id, id => id !== evidence.id), "unreviewed",
        "a stale or unavailable quote cannot continue to carry its prior review");
    assert.equal(k.undoKnowledgeChange(state, state.changes.at(-1).id), true);
    assert.equal(k.supportAssessment(state, node.id), "unreviewed");
    const old = k.normalizeKnowledgeState({projects: state.projects, evidence: state.evidence,
        nodes: state.nodes, edges: state.edges, changes: state.changes});
    assert.equal(k.supportAssessment(old, node.id), "unreviewed", "old state is not silently promoted");
});

test("AI revision candidates preserve the existing claim until a user accepts them", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "修订审阅");
    const original = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "原始主张"});
    const later = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "n", quote: "带条件的新主张"});
    const node = k.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "主张 A",
        body: "原始主张", evidenceIds: [original.id], actor: "ai", reason: "测试"});
    k.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "主张 A",
        body: "模型改写后的主张", evidenceIds: [later.id], actor: "ai", reason: "重复提取"});
    assert.equal(state.nodes[node.id].body, "原始主张", "an AI upsert cannot silently rewrite an existing claim");
    const candidate = k.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: "主张 A 的条件版本", proposedBody: "带条件的新主张",
        evidenceIds: [later.id]});
    assert.equal(candidate.status, "pending");
    assert.equal(state.nodes[node.id].body, "原始主张");
    assert.equal(k.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: "主张 A 的条件版本", proposedBody: "带条件的新主张",
        evidenceIds: [later.id]}).id, candidate.id, "identical proposals must not multiply");
    assert.equal(k.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept"), true);
    assert.equal(state.nodes[node.id].body, "带条件的新主张");
    assert.ok(state.nodes[node.id].aliases.includes("主张 A 的条件版本"));
    const batchId = state.changes.at(-1).batchId;
    assert.equal(k.undoKnowledgeBatch(state, batchId), true);
    assert.equal(state.nodes[node.id].body, "原始主张");
    assert.equal(state.maintenanceCandidates[candidate.id].status, "pending");
});

test("a maintenance candidate cannot overwrite a node edited after it was proposed", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "过期候选");
    const evidence = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "原文"});
    const node = k.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "原名", body: "旧内容",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"}, 100);
    const candidate = k.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "concept", proposedTitle: "别名", proposedBody: "AI 建议内容", evidenceIds: [evidence.id]}, 110);
    k.editKnowledgeNode(state, node.id, {body: "用户之后修改的内容"}, "用户修订", 120);
    assert.equal(k.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept", 130), false);
    assert.equal(state.nodes[node.id].body, "用户之后修改的内容");
    assert.equal(state.maintenanceCandidates[candidate.id].status, "pending");
});

test("dismissed wording stays dismissed when a later source suggests it again", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "拒绝记忆");
    const oldSource = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m1", quote: "原主张"});
    const newSource = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m2", quote: "另一来源"});
    const node = k.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "稳定名称",
        body: "原主张", evidenceIds: [oldSource.id], actor: "user", reason: "人工整理"}, 100);
    const input = {projectId: project.id, targetNodeId: node.id, proposedKind: "concept",
        proposedTitle: "模型改名", proposedBody: "模型的含糊重述", evidenceIds: [oldSource.id]};
    const first = k.queueKnowledgeMaintenanceCandidate(state, input, 110);
    assert.equal(k.decideKnowledgeMaintenanceCandidate(state, first.id, "dismiss", 120), true);
    k.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: node.title,
        body: node.body, evidenceIds: [newSource.id], actor: "ai", reason: "补充来源"}, 130);
    assert.equal(k.queueKnowledgeMaintenanceCandidate(state, {...input, evidenceIds: [newSource.id]}, 140), null);
    assert.equal(Object.keys(state.maintenanceCandidates).length, 1);
    assert.ok(k.queueKnowledgeMaintenanceCandidate(state, {...input, proposedBody: "有实质不同的新建议",
        evidenceIds: [newSource.id]}, 150), "a changed proposal remains reviewable");
});

test("reviewed contradiction marks nodes contested; a candidate does not", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "冲突核验");
    const source = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m",
        quote: "两个结论需要对照原始实验条件"});
    const make = title => k.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title,
        body: title, evidenceIds: [source.id], actor: "user", reason: "记录"});
    const a = make("解释 A");
    const b = make("解释 B");
    const edge = k.upsertKnowledgeEdge(state, {projectId: project.id, fromId: a.id, toId: b.id,
        relation: "contradicts", evidenceIds: [source.id], actor: "ai", reason: "候选"});
    assert.equal(state.nodes[a.id].status, "provisional");
    k.reviewKnowledgeEdge(state, edge.id, "用户核对两种解释确实相反");
    assert.equal(state.edges[edge.id].validation, "reviewed");
    assert.equal(state.nodes[a.id].status, "contested");
    assert.equal(state.nodes[b.id].status, "contested");
});

test("editing a manual relation condition updates its current note without erasing history", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "关系依据");
    const source = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "manual",
        messageId: "source", quote: "初始概念"});
    const oldNote = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "manual",
        messageId: "old", quote: "只在室温下适用"});
    const make = title => k.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title, body: title,
        evidenceIds: [source.id], actor: "user", reason: "测试"});
    const from = make("方法 A");
    const to = make("方法 B");
    const edge = k.upsertKnowledgeEdge(state, {projectId: project.id, fromId: from.id, toId: to.id,
        relation: "transfers", condition: oldNote.quote, evidenceIds: [oldNote.id], actor: "user", reason: "测试"});
    const changed = k.editKnowledgeEdge(state, edge.id, {condition: "只在低温下适用"});
    assert.equal(changed.condition, "只在低温下适用");
    assert.equal(changed.evidenceIds.includes(oldNote.id), false);
    assert.ok(state.evidence[oldNote.id], "old note remains available to the audit trail");
    assert.equal(state.evidence[changed.evidenceIds.at(-1)].quote, "只在低温下适用");
    assert.equal(k.undoKnowledgeChange(state, state.changes.at(-1).id), true);
    assert.equal(state.edges[edge.id].condition, "只在室温下适用");
    assert.deepEqual(state.edges[edge.id].evidenceIds, [oldNote.id]);
});

test("manual duplicate merge preserves evidence and relations and can be undone atomically", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "跨文献项目");
    k.assignPdfToProject(state, project.id, "pdf-a");
    k.assignPdfToProject(state, project.id, "pdf-b");
    const eA = k.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a", page: 1, quote: "One paper reports the sensor method"});
    const eB = k.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-b", page: 2, quote: "Another paper reports a related method"});
    const make = (title, evidenceIds) => k.upsertKnowledgeNode(state, {projectId: project.id, kind: "method", title, body: title,
        evidenceIds, actor: "user", reason: "测试"});
    const source = make("旧称", [eA.id]);
    const target = make("统一名称", [eB.id]);
    const third = make("应用", [eA.id]);
    const oldEdge = k.upsertKnowledgeEdge(state, {projectId: project.id, fromId: source.id, toId: third.id,
        relation: "transfers", evidenceIds: [eA.id], actor: "user", reason: "测试"});
    const batchId = k.mergeKnowledgeNodes(state, source.id, target.id);
    assert.ok(batchId);
    assert.equal(state.nodes[source.id].status, "superseded");
    assert.deepEqual(new Set(state.nodes[target.id].evidenceIds), new Set([eA.id, eB.id]));
    assert.ok(state.nodes[target.id].aliases.includes("旧称"), "merged title should remain searchable");
    assert.equal(state.edges[oldEdge.id], undefined);
    assert.ok(Object.values(state.edges).some(edge => edge.fromId === target.id && edge.toId === third.id));
    assert.equal(k.undoKnowledgeBatch(state, batchId), true);
    assert.equal(state.nodes[source.id].status, "grounded");
    assert.deepEqual(state.nodes[target.id].evidenceIds, [eB.id]);
    assert.equal(state.nodes[target.id].aliases, undefined, "undo should restore the prior aliases");
    assert.ok(state.edges[oldEdge.id]);
    assert.equal(Object.values(state.edges).filter(edge => edge.fromId === target.id && edge.toId === third.id).length, 0);
    assert.equal(k.undoKnowledgeBatch(state, batchId), false, "a batch cannot be undone twice");
});

test("merge rollback refuses later edits without partially reverting", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "项目");
    const evidence = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "一个需要整理的概念"});
    const make = title => k.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title,
        body: title, evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const source = make("同义词");
    const target = make("标准词");
    const batchId = k.mergeKnowledgeNodes(state, source.id, target.id);
    k.editKnowledgeNode(state, target.id, {body: "用户在合并后补充的内容"});
    const before = JSON.stringify(state.nodes);
    assert.equal(k.undoKnowledgeBatch(state, batchId), false);
    assert.equal(JSON.stringify(state.nodes), before);
});

test("a manually transcribed formula keeps its variables, conditions, source and undo history", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "公式记录");
    k.assignPdfToProject(state, project.id, "pdf-a");
    const source = k.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a", page: 3,
        quote: "A voltage dependent contact angle is discussed", fingerprint: "hash-a"});
    const node = k.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "电润湿模型",
        body: "需要检查适用条件", evidenceIds: [source.id], actor: "user", reason: "测试"});
    const formula = k.addKnowledgeFormula(state, node.id, {latex: "\\cos\\theta=\\cos\\theta_0+CV^2/(2\\gamma)",
        variables: "C: 单位面积电容；V: 电压", conditions: "理想绝缘层；接触角饱和前", sourceEvidenceId: source.id});
    assert.equal(formula.provenance, "user-transcribed");
    assert.equal(node.contentBlocks[0].sourceEvidenceId, source.id);
    assert.equal(node.contentBlocks[0].conditions, "理想绝缘层；接触角饱和前");
    const addedChange = state.changes.at(-1);
    const edited = k.editKnowledgeFormula(state, node.id, formula.id, {latex: formula.latex,
        variables: formula.variables, conditions: "修订后的适用边界", sourceEvidenceId: source.id});
    assert.equal(edited.conditions, "修订后的适用边界");
    assert.equal(k.undoKnowledgeChange(state, state.changes.at(-1).id), true);
    assert.equal(state.nodes[node.id].contentBlocks[0].conditions, "理想绝缘层；接触角饱和前");
    assert.equal(k.undoKnowledgeChange(state, addedChange.id), true);
    assert.equal(state.nodes[node.id].contentBlocks, undefined);
    assert.equal(k.addKnowledgeFormula(state, node.id, {latex: "", sourceEvidenceId: source.id}), null);
    const foreign = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "手动讨论"});
    assert.equal(k.addKnowledgeFormula(state, node.id, {latex: "x=y", sourceEvidenceId: foreign.id}), null,
        "a discussion quote cannot masquerade as a PDF source");
});

test("manual node merge transfers structured formulas without losing their source", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "模型合并");
    k.assignPdfToProject(state, project.id, "pdf-a");
    const sourceEvidence = k.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, quote: "A source about the model", fingerprint: "hash-a"});
    const make = title => k.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title,
        body: title, evidenceIds: [sourceEvidence.id], actor: "user", reason: "测试"});
    const oldNode = make("旧模型名称");
    const canonical = make("统一模型名称");
    const block = k.addKnowledgeFormula(state, oldNode.id, {latex: "x=y", conditions: "仅测试", sourceEvidenceId: sourceEvidence.id});
    const batchId = k.mergeKnowledgeNodes(state, oldNode.id, canonical.id);
    assert.ok(state.nodes[canonical.id].contentBlocks.some(item => item.id === block.id));
    assert.equal(k.undoKnowledgeBatch(state, batchId), true);
    assert.equal(state.nodes[canonical.id].contentBlocks, undefined);
    assert.ok(state.nodes[oldNode.id].contentBlocks.some(item => item.id === block.id));
});

test("editing a claim body flags its prior formula for review without deleting it", () => {
    const state = k.emptyKnowledgeState();
    const project = k.createKnowledgeProject(state, "条件维护");
    const evidence = k.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "用户记录"});
    const node = k.upsertKnowledgeNode(state, {projectId: project.id, kind: "hypothesis", title: "模型",
        body: "旧解释", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const block = k.addKnowledgeFormula(state, node.id, {latex: "x=y", conditions: "旧条件"});
    k.editKnowledgeNode(state, node.id, {body: "新解释"});
    assert.equal(state.nodes[node.id].contentBlocks[0].id, block.id);
    assert.equal(state.nodes[node.id].contentBlocks[0].needsReview, true);
});
