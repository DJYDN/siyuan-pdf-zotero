import test from "node:test";
import assert from "node:assert/strict";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const ai = await import("../../.test-build/qa-knowledge-ai.mjs");

test("memory extraction rejects invented PDF evidence but keeps provisional ideas", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "柔性传感");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const turn = {
        projectId: project.id, attachmentId: "pdf-a", threadId: "thread-a", userMessageId: "user-a", assistantMessageId: "answer-a",
        question: "我提出把导电水凝胶迁移到新传感器的假设，能否进一步验证？", answer: "可以提出将材料用于新传感器的假设，但需要实验验证。", sentPages: [2], currentFingerprint: "hash-a",
        pageText: async page => page === 2 ? "The sensor uses a conductive hydrogel for strain detection." : "",
    };
    const count = await ai.applyKnowledgeDraft(state, turn, {nodes: [
        {kind: "finding", title: "杜撰结论", body: "已有验证", pdfEvidence: [{page: 2, quote: "The sensor was proven perfect in every environment"}]},
        {kind: "method", title: "材料方法", body: "使用导电水凝胶", pdfEvidence: [{page: 2, quote: "uses a conductive hydrogel for strain detection"}]},
        {kind: "idea", title: "迁移到新传感器", body: "待实验验证"},
        {kind: "hypothesis", title: "用户假设", body: "用户提出的想法", origin: "user",
            userEvidence: "我提出把导电水凝胶迁移到新传感器的假设"},
    ], relations: [{fromTitle: "材料方法", toTitle: "迁移到新传感器", relation: "inspires", condition: "待实验验证"}]});
    // Three located proposals survive, but none is published to the graph before review.
    assert.equal(count, 3);
    assert.equal(Object.values(state.edges).length, 0, "a relation without its own excerpt is not created");
    assert.equal(Object.values(state.nodes).some(node => node.title === "杜撰结论"), false);
    assert.equal(Object.values(state.nodes).length, 0);
    const proposals = Object.values(state.maintenanceCandidates);
    assert.equal(proposals.length, 3);
    const userHypothesis = proposals.find(item => item.proposedTitle === "用户假设");
    assert.equal(state.evidence[userHypothesis.evidenceIds[0]].origin, "user");
    assert.equal(state.evidence[userHypothesis.evidenceIds[0]].quote, "我提出把导电水凝胶迁移到新传感器的假设");
    assert.doesNotMatch(ai.retrieveProjectMemory(state, project.id, "导电水凝胶新传感器", "pdf-a"), /材料方法/);
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, proposals.find(item => item.proposedTitle === "材料方法").id, "accept"), true);
    assert.equal(Object.values(state.nodes).find(node => node.title === "材料方法")?.status, "grounded");
    assert.match(ai.retrieveProjectMemory(state, project.id, "导电水凝胶新传感器", "pdf-a"), /材料方法/);
    assert.doesNotMatch(ai.retrieveProjectMemory(state, project.id, "导电水凝胶新传感器", "pdf-a"), /--inspires-->/,
        "relations without their own excerpt do not reach project memory");
    assert.equal(ai.retrieveProjectMemory(state, "another-project", "材料方法"), "");
    assert.deepEqual(ai.verifyProjectMemoryCitations("参见 [doc:pdf-a:p.2]；错误 [doc:pdf-b:p.9]", [{attachmentId: "pdf-a", page: 2}]), {
        valid: [{attachmentId: "pdf-a", page: 2}],
        unverified: [{attachmentId: "pdf-b", page: 9}],
    });
    knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a", page: 3,
        quote: "导电水凝胶可以用于柔性传感器的应变检测"});
    assert.match(ai.retrieveProjectMemory(state, project.id, "应变检测", "pdf-a"), /阅读高亮/);
});

test("model cannot attribute its own idea to the user without an exact user quote", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "归属核验");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "thread-a",
        userMessageId: "user-a", assistantMessageId: "answer-a",
        question: "这篇论文的实验方法是什么？", answer: "可以考虑把材料迁移到可穿戴传感器，但论文尚未验证。",
        sentPages: [], pageText: async () => ""};
    await ai.applyKnowledgeDraft(state, turn, {nodes: [
        {kind: "idea", title: "可穿戴迁移", body: "把材料迁移到可穿戴传感器", origin: "user",
            userEvidence: "把材料迁移到可穿戴传感器"},
        {kind: "question", title: "研究延伸", body: "进一步实验", origin: "user"},
    ]});
    for (const node of Object.values(state.nodes)) {
        const evidence = state.evidence[node.evidenceIds[0]];
        assert.equal(evidence.origin, "dialogue");
        assert.equal(evidence.messageId, "answer-a");
    }
});

test("memory extraction does not reconnect a manually superseded concept", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "概念合并");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const userEvidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user",
        threadId: "thread", messageId: "user", quote: "两个名称指向相同概念"});
    const make = title => knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept",
        title, body: title, evidenceIds: [userEvidence.id], actor: "user", reason: "合并准备"});
    const retired = make("旧概念");
    const canonical = make("统一概念");
    knowledge.mergeKnowledgeNodes(state, retired.id, canonical.id);
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "thread",
        userMessageId: "user", assistantMessageId: "answer", question: "概念之间有什么关系？",
        answer: "它们相关。", sentPages: [1], currentFingerprint: "hash",
        pageText: async () => "A reusable concept is described in the paper."};
    const changed = await ai.applyKnowledgeDraft(state, turn, {nodes: [
        {kind: "concept", title: "旧概念", body: "重新出现", pdfEvidence: [{page: 1, quote: "A reusable concept is described"}]},
    ], relations: [{fromTitle: "旧概念", toTitle: "统一概念", relation: "similar"}]});
    assert.equal(changed, 0);
    assert.equal(state.nodes[retired.id].status, "superseded");
    assert.equal(Object.values(state.edges).length, 0);
});

test("cross-PDF memory only accepts quotes from snippets actually sent this turn", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "跨论文");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    knowledge.assignPdfToProject(state, project.id, "pdf-b");
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "thread", userMessageId: "u", assistantMessageId: "a",
        question: "比较", answer: "不同论文方法", sentPages: [1], currentFingerprint: "hash-a",
        pageText: async () => "Current paper reports a baseline method.",
        projectPages: [{attachmentId: "pdf-b", fingerprint: "hash-b", page: 5, text: "The second paper uses ionic gel for actuation."}]};
    const count = await ai.applyKnowledgeDraft(state, turn, {nodes: [
        {kind: "method", title: "跨文献方法", body: "离子凝胶驱动", pdfEvidence: [{attachmentId: "pdf-b", page: 5, quote: "uses ionic gel for actuation"}]},
        {kind: "finding", title: "伪造页码", body: "不应保存", pdfEvidence: [{attachmentId: "pdf-b", page: 6, quote: "uses ionic gel for actuation"}]},
        {kind: "finding", title: "伪造文献", body: "不应保存", pdfEvidence: [{attachmentId: "pdf-c", page: 5, quote: "uses ionic gel for actuation"}]},
    ]});
    assert.equal(count, 1);
    const proposal = Object.values(state.maintenanceCandidates).find(item => item.proposedTitle === "跨文献方法");
    assert.equal(state.evidence[proposal.evidenceIds[0]].attachmentId, "pdf-b");
    assert.equal(state.evidence[proposal.evidenceIds[0]].page, 5);
    assert.equal(state.evidence[proposal.evidenceIds[0]].fingerprint, "hash-b");
    assert.doesNotMatch(ai.retrieveProjectMemoryContext(state, project.id, "离子凝胶", "pdf-a", 6,
        {"pdf-a": "hash-a", "pdf-b": "hash-b"}).text, /跨文献方法/);
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, proposal.id, "accept"), true);
    assert.match(ai.retrieveProjectMemoryContext(state, project.id, "离子凝胶", "pdf-a", 6,
        {"pdf-a": "hash-a", "pdf-b": "hash-b"}).text, /跨文献方法/);
    const stale = ai.retrieveProjectMemoryContext(state, project.id, "离子凝胶", "pdf-a", 6,
        {"pdf-a": "hash-a", "pdf-b": "hash-b-replaced"});
    assert.doesNotMatch(stale.text, /跨文献方法/);
    assert.deepEqual(stale.sources, []);
});

test("memory evidence cannot come from text outside the maintenance prompt budget", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "上下文边界");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    knowledge.assignPdfToProject(state, project.id, "pdf-b");
    const currentText = `${"x".repeat(2500)} The hidden page claim is after the cutoff.`;
    const externalText = `${"y".repeat(1200)} The hidden project claim is after the cutoff.`;
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "thread", userMessageId: "u",
        assistantMessageId: "a", question: "核对来源", answer: "只保留真实送入整理提示词的文字。",
        sentPages: [1, 2, 3, 4, 5, 6, 7, 8, 9], currentFingerprint: "hash-a",
        pageText: async page => page === 9 ? "The ninth page claim should not be used." : currentText,
        projectPages: [{attachmentId: "pdf-b", fingerprint: "hash-b", page: 2, text: externalText}]};
    const changed = await ai.applyKnowledgeDraft(state, turn, {nodes: [
        {kind: "finding", title: "页尾伪证据", body: "不能保存", pdfEvidence: [{page: 1, quote: "The hidden page claim is after the cutoff"}]},
        {kind: "finding", title: "未展示第九页", body: "不能保存", pdfEvidence: [{page: 9, quote: "The ninth page claim should not be used"}]},
        {kind: "finding", title: "项目片段末尾", body: "不能保存", pdfEvidence: [{attachmentId: "pdf-b", page: 2,
            quote: "The hidden project claim is after the cutoff"}]},
    ]});
    assert.equal(changed, 0);
    assert.equal(Object.values(state.nodes).length, 0);
});

test("strong AI relations require a separately located relation quote", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "关系证据");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u",
        assistantMessageId: "a", question: "比较", answer: "两种方法可能有关", sentPages: [1],
        currentFingerprint: "hash-a", pageText: async () =>
            "Method A uses ionic liquid. Method B changes the electrode. The authors report that A improves B under dry conditions."};
    await ai.applyKnowledgeDraft(state, turn, {nodes: [
        {kind: "method", title: "方法 A", body: "离子液体", pdfEvidence: [{page: 1, quote: "Method A uses ionic liquid"}]},
        {kind: "method", title: "方法 B", body: "改变电极", pdfEvidence: [{page: 1, quote: "Method B changes the electrode"}]},
    ], relations: [
        {fromTitle: "方法 A", toTitle: "方法 B", relation: "supports"},
        {fromTitle: "方法 A", toTitle: "方法 B", relation: "improves", pdfEvidence: [{page: 1,
            quote: "The authors report that A improves B under dry conditions"}]},
    ]});
    for (const proposal of Object.values(state.maintenanceCandidates).filter(item => item.status === "pending")) {
        assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, proposal.id, "accept"), true);
    }
    await ai.applyKnowledgeDraft(state, turn, {relations: [
        {fromTitle: "方法 A", toTitle: "方法 B", relation: "improves", pdfEvidence: [{page: 1,
            quote: "The authors report that A improves B under dry conditions"}]},
    ]});
    assert.equal(Object.values(state.edges).length, 1);
    const edge = Object.values(state.edges)[0];
    assert.equal(edge.relation, "improves");
    assert.equal(edge.validation, "candidate", "located relation text still needs semantic review");
    assert.equal(edge.evidenceIds.length, 1, "endpoint evidence must not be inherited as relation proof");
    assert.equal(state.evidence[edge.evidenceIds[0]].quote, "The authors report that A improves B under dry conditions");
});

test("a repeated AI extraction proposes a revision instead of overwriting the existing node", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "候选修订");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, quote: "The contact angle depends on the applied voltage under these conditions.", fingerprint: "hash-a"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "电压与接触角",
        body: "接触角随电压变化。", evidenceIds: [source.id], actor: "ai", reason: "旧提取"});
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u", assistantMessageId: "a",
        question: "具体条件是什么？", answer: "需要保留适用条件。", sentPages: [1], currentFingerprint: "hash-a",
        pageText: async () => "The contact angle depends on the applied voltage under these conditions."};
    const draft = {nodes: [{kind: "finding", title: "电压与接触角", body: "在指定条件下，接触角随电压变化。",
        existingNodeId: node.id, pdfEvidence: [{page: 1, quote: "The contact angle depends on the applied voltage under these conditions"}]}]};
    assert.equal(await ai.applyKnowledgeDraft(state, turn, draft), 1);
    assert.equal(state.nodes[node.id].body, "接触角随电压变化。");
    assert.equal(Object.values(state.nodes).length, 1);
    assert.equal(Object.values(state.maintenanceCandidates).length, 1);
    assert.equal(await ai.applyKnowledgeDraft(state, turn, draft), 0, "same proposal from the same source is not repeated");
});

test("an existing alias routes a differently named extraction to review instead of creating a duplicate", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "别名维护");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, quote: "The contact angle changes under applied voltage.", fingerprint: "hash-a"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "电压改变接触角",
        body: "在来源报告的条件下，接触角发生变化。", evidenceIds: [source.id], actor: "user", reason: "旧知识"});
    node.aliases = ["电润湿接触角变化"];
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u", assistantMessageId: "a",
        question: "电润湿接触角变化是什么？", answer: "需要比较条件。", sentPages: [1], currentFingerprint: "hash-a",
        pageText: async () => "The contact angle changes under applied voltage."};
    assert.equal(await ai.applyKnowledgeDraft(state, turn, {nodes: [{kind: "finding", title: "电润湿接触角变化",
        body: "施加电压后接触角变化，需核对具体条件。",
        pdfEvidence: [{page: 1, quote: "The contact angle changes under applied voltage"}]}]}), 1);
    assert.equal(Object.values(state.nodes).length, 1);
    assert.equal(Object.values(state.maintenanceCandidates)[0].targetNodeId, node.id);
});

test("memory retrieval exposes manual formulas with variables and caveats, never as verified PDF equations", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "模型记忆");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 2, quote: "The paper discusses voltage-dependent wetting", fingerprint: "hash-a"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "电润湿模型",
        body: "需要核对模型条件", evidenceIds: [source.id], actor: "user", reason: "测试"});
    knowledge.addKnowledgeFormula(state, node.id, {latex: "\\cos\\theta=\\cos\\theta_0+CV^2/(2\\gamma)",
        variables: "C 是单位面积电容", conditions: "接触角饱和前", sourceEvidenceId: source.id});
    const context = ai.retrieveProjectMemoryContext(state, project.id, "电润湿模型", "pdf-a", 6, {"pdf-a": "hash-a"});
    assert.match(context.text, /人工转录公式/);
    assert.match(context.text, /单位面积电容/);
    assert.match(context.text, /接触角饱和前/);
    assert.match(context.text, /尚未核验为论文原式/);
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "concept", proposedTitle: node.title, proposedBody: "修订后的模型解释", evidenceIds: [source.id]});
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept"), true);
    assert.equal(state.nodes[node.id].contentBlocks[0].needsReview, true);
    assert.doesNotMatch(ai.retrieveProjectMemoryContext(state, project.id, "电润湿模型", "pdf-a", 6,
        {"pdf-a": "hash-a"}).text, /人工转录公式/);
    const formula = state.nodes[node.id].contentBlocks[0];
    assert.ok(knowledge.editKnowledgeFormula(state, node.id, formula.id, {latex: formula.latex,
        variables: formula.variables, conditions: formula.conditions, sourceEvidenceId: source.id}));
    assert.equal(state.nodes[node.id].contentBlocks[0].needsReview, false);
    assert.equal(ai.retrieveProjectMemoryContext(state, project.id, "电润湿模型", "pdf-a", 6,
        {"pdf-a": "new-hash"}).text, "", "stale PDF evidence cannot carry the formula into retrieved memory");
    knowledge.assignPdfToProject(state, project.id, "pdf-b");
    const fresh = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-b",
        page: 1, quote: "A second paper mentions wetting", fingerprint: "hash-b"});
    knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: node.title,
        body: node.body, evidenceIds: [fresh.id], actor: "user", reason: "补充来源"});
    const mixedVersions = ai.retrieveProjectMemoryContext(state, project.id, "电润湿模型", "pdf-b", 6,
        {"pdf-a": "new-hash", "pdf-b": "hash-b"});
    assert.match(mixedVersions.text, /电润湿模型/);
    assert.doesNotMatch(mixedVersions.text, /人工转录公式/,
        "a different valid source cannot rehabilitate a formula tied to an outdated PDF");
});

test("identity catalog exposes stable IDs beyond lexical retrieval without promoting titles to evidence", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "跨领域节点");
    const other = knowledge.createKnowledgeProject(state, "另一个项目");
    const note = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "人工研究记录"});
    const far = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "method", title: "无需同词的旧方法",
        body: "实验方案", evidenceIds: [note.id], actor: "user", reason: "测试"});
    far.aliases = ["历史名称"];
    const outsideNote = knowledge.recordEvidence(state, {projectId: other.id, origin: "user", threadId: "t", messageId: "m", quote: "外部记录"});
    const outside = knowledge.upsertKnowledgeNode(state, {projectId: other.id, kind: "method", title: "其他项目的方法",
        body: "内容", evidenceIds: [outsideNote.id], actor: "user", reason: "测试"});
    const catalog = ai.projectIdentityCatalog(state, project.id);
    assert.match(catalog, new RegExp(far.id));
    assert.match(catalog, /历史名称/);
    assert.doesNotMatch(catalog, new RegExp(outside.id));
    assert.match(ai.projectIdentityCatalog(state, project.id, 5), /仅列出 0\/1 项/);
});

test("an invalid model-supplied old memory ID cannot silently create a duplicate node", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "错误 ID");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u", assistantMessageId: "a",
        question: "同一认识？", answer: "需核对", sentPages: [1], currentFingerprint: "hash-a",
        pageText: async () => "The same method is described in the paper."};
    assert.equal(await ai.applyKnowledgeDraft(state, turn, {nodes: [{kind: "method", title: "重复方法",
        body: "一个可能重复的方法", existingNodeId: "kn-missing",
        pdfEvidence: [{page: 1, quote: "The same method is described"}]}]}), 0);
    assert.equal(Object.keys(state.nodes).length, 0);
    assert.equal(Object.keys(state.evidence).length, 0);
});

test("explicit no_change does not write even if a model also emits nodes", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "无变化");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u", assistantMessageId: "a",
        question: "只是闲聊", answer: "没有新的研究认识", sentPages: [1], currentFingerprint: "hash-a",
        pageText: async () => "The paper describes a material in detail."};
    assert.equal(await ai.applyKnowledgeDraft(state, turn, {operation: "no_change", nodes: [{kind: "finding",
        title: "不应出现", body: "模型矛盾输出", pdfEvidence: [{page: 1, quote: "The paper describes a material"}]}]}), 0);
    assert.equal(Object.keys(state.nodes).length, 0);
    assert.equal(Object.keys(state.evidence).length, 0);
});

test("attach_source adds a located passage to an existing claim without rewriting it", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "补证");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    knowledge.assignPdfToProject(state, project.id, "pdf-b");
    const original = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, quote: "The original study reports voltage dependent wetting.", fingerprint: "hash-a"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "电压与润湿",
        body: "在原研究条件下，电压影响润湿。", evidenceIds: [original.id], actor: "user", reason: "初始认识"});
    const turn = {projectId: project.id, attachmentId: "pdf-b", threadId: "t", userMessageId: "u", assistantMessageId: "a",
        question: "还有来源吗？", answer: "有另一篇论文。", sentPages: [2], currentFingerprint: "hash-b",
        pageText: async () => "A second study reports voltage dependent wetting under dry conditions."};
    const draft = {operation: "maintain", nodes: [{operation: "attach_source", kind: "finding", title: "改写标题",
        body: "模型试图改写原主张", existingNodeId: node.id,
        pdfEvidence: [{page: 2, quote: "A second study reports voltage dependent wetting"}]}]};
    assert.equal(await ai.applyKnowledgeDraft(state, turn, draft), 1);
    assert.equal(Object.keys(state.nodes).length, 1);
    assert.equal(state.nodes[node.id].body, "在原研究条件下，电压影响润湿。");
    assert.equal(state.nodes[node.id].evidenceIds.length, 2);
    const newEvidenceId = state.nodes[node.id].evidenceIds[1];
    assert.equal(state.supportLinks[Object.keys(state.supportLinks).find(id => state.supportLinks[id].evidenceId === newEvidenceId)].stance, "mentions");
    assert.equal(await ai.applyKnowledgeDraft(state, turn, draft), 0, "same source is idempotent");
    state.nodes[node.id].locked = true;
    const changed = await ai.applyKnowledgeDraft(state, {...turn, sentPages: [3], pageText: async () =>
        "A third result reports the same material response."}, {nodes: [{operation: "attach_source", kind: "finding",
        title: "改写标题", body: "不应应用", existingNodeId: node.id,
        pdfEvidence: [{page: 3, quote: "A third result reports the same material response"}]}]});
    assert.equal(changed, 0, "locked claims do not accept AI-maintained sources");
});

test("new AI knowledge is staged, deduplicated, auditable, and only enters retrieval after review", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "候选门槛");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u",
        assistantMessageId: "a", question: "机制？", answer: "见论文", sentPages: [2], currentFingerprint: "hash-a",
        pageText: async () => "The electric field causes charge accumulation near the anode."};
    const draft = {nodes: [{kind: "finding", title: "阳极附近的电荷积累", body: "电场导致阳极附近电荷积累。",
        pdfEvidence: [{page: 2, quote: "electric field causes charge accumulation near the anode"}]}]};
    assert.equal(await ai.applyKnowledgeDraft(state, turn, draft), 1);
    assert.equal(await ai.applyKnowledgeDraft(state, turn, draft), 0);
    assert.equal(Object.keys(state.nodes).length, 0);
    const [candidate] = Object.values(state.maintenanceCandidates);
    assert.equal(candidate.operation, "create_candidate");
    assert.equal(candidate.targetNodeId, "");
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, candidate.id, "accept"), true);
    assert.equal(Object.keys(state.nodes).length, 1);
    assert.equal(Object.values(state.supportLinks)[0].reviewState, "unreviewed");
    assert.equal(Object.values(state.supportLinks)[0].stance, "mentions");
    assert.match(ai.retrieveProjectMemory(state, project.id, "阳极附近的电荷积累", "pdf-a"), /阳极附近的电荷积累/);
});

test("a stale new-identity proposal cannot publish a duplicate of a manually added claim", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "身份并发");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "用户说法"});
    const proposal = knowledge.queueNewKnowledgeCandidate(state, {projectId: project.id, proposedKind: "idea",
        proposedTitle: "已有认识", proposedBody: "用户说法", evidenceIds: [evidence.id]});
    knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "idea", title: "已有认识", body: "用户说法",
        evidenceIds: [evidence.id], actor: "user", reason: "手动先加入"});
    assert.equal(knowledge.decideKnowledgeMaintenanceCandidate(state, proposal.id, "accept"), false);
    assert.equal(Object.keys(state.nodes).length, 1);
});

test("cross-paper synthesis uses only both visible endpoint quotes and remains an unreviewed inference", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "综合推断");
    for (const id of ["pdf-a", "pdf-b"]) knowledge.assignPdfToProject(state, project.id, id);
    const a = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a", page: 1,
        fingerprint: "hash-a", quote: "Paper A reports ionic migration under voltage."});
    const b = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-b", page: 3,
        fingerprint: "hash-b", quote: "Paper B reports a delayed actuator response."});
    knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "离子迁移", body: "电压下发生离子迁移",
        evidenceIds: [a.id], actor: "user", reason: "test"});
    knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "响应延迟", body: "驱动器有响应延迟",
        evidenceIds: [b.id], actor: "user", reason: "test"});
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u", assistantMessageId: "a",
        question: "是否相关？", answer: "需要验证", sentPages: [1], currentFingerprint: "hash-a",
        pageText: async () => "Paper A reports ionic migration under voltage.",
        projectPages: [{attachmentId: "pdf-b", page: 3, fingerprint: "hash-b", text: "Paper B reports a delayed actuator response."}]};
    const relation = {fromTitle: "离子迁移", toTitle: "响应延迟", relation: "inspires", basis: "synthesis",
        rationale: "跨文献推测迁移过程可能解释延迟，尚未直接验证"};
    assert.equal(await ai.applyKnowledgeDraft(state, {...turn, projectPages: []}, {relations: [relation]}), 0);
    assert.equal(await ai.applyKnowledgeDraft(state, turn, {relations: [relation]}), 1);
    const [edge] = Object.values(state.edges);
    assert.equal(edge.provenance, "cross-source-synthesis");
    assert.equal(edge.validation, "candidate");
    assert.deepEqual(new Set(edge.evidenceIds), new Set([a.id, b.id]));
});

test("research-question membership survives reload and recalls claims from different titles", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "研究问题");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, quote: "Anode charge accumulation", fingerprint: "hash-a"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "阳极电荷积累",
        body: "电荷在阳极累积", evidenceIds: [source.id], actor: "user", reason: "test"});
    knowledge.editKnowledgeNode(state, node.id, {researchQuestion: "PVC Gel 如何变形？"});
    const loaded = knowledge.normalizeKnowledgeState(JSON.parse(JSON.stringify(state)));
    assert.equal(loaded.nodes[node.id].researchQuestion, "PVC Gel 如何变形？");
    const recalled = ai.retrieveProjectMemoryContext(loaded, project.id, "PVC Gel 如何变形？", "pdf-a", 6,
        {"pdf-a": "hash-a"});
    assert.match(recalled.text, /阳极电荷积累/);
    assert.ok(recalled.selection.some(item => item.nodeId === node.id && item.channels.some(channel => channel.includes("研究问题命中"))));
});

test("memory extraction retries when reasoning exhausts the first output limit", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "推理额度");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const turn = {projectId: project.id, attachmentId: "pdf-a", threadId: "t", userMessageId: "u",
        assistantMessageId: "a", question: "电阻信号能说明什么？",
        answer: "电阻变化可能反映形变，但需要与标定实验和具体测量条件核对。",
        sentPages: [], pageText: async () => ""};
    const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const oldFetch = globalThis.fetch;
    const budgets = [];
    Object.defineProperty(globalThis, "window", {configurable: true, value: {
        setTimeout, clearTimeout,
        siyuan: {config: {ai: {agent: {modelId: "reasoning"}, providers: [{enabled: true,
            baseURL: "https://example.invalid", protocol: "openai", models: [{id: "reasoning", name: "deepseek-flash"}]}]}}},
    }});
    globalThis.fetch = async (_url, options) => {
        const body = JSON.parse(options.body);
        budgets.push(body.max_tokens);
        return new Response(JSON.stringify(budgets.length === 1
            ? {choices: [{finish_reason: "length", message: {content: "", reasoning_content: "thinking"}}]}
            : {choices: [{finish_reason: "stop", message: {content: '{"operation":"no_change","nodes":[],"relations":[]}'}}]}),
        {headers: {"Content-Type": "application/json"}});
    };
    try {
        const draft = await ai.proposeKnowledgeAfterTurn(state, turn, "", {});
        assert.equal(draft.operation, "no_change");
        assert.deepEqual(budgets, [6000, 16000]);
    } finally {
        if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
        else delete globalThis.window;
        globalThis.fetch = oldFetch;
    }
});
