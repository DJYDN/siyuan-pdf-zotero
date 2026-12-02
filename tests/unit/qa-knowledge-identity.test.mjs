import test from "node:test";
import assert from "node:assert/strict";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const knowledgeAi = await import("../../.test-build/qa-knowledge-ai.mjs");
const identity = await import("../../.test-build/qa-knowledge-identity.mjs");

function node(overrides = {}) {
    return {
        id: "kn-1",
        kind: "finding",
        title: "阳极薄层电荷积累驱动 PVC 凝胶弯曲",
        body: "PVC 凝胶的弯曲变形集中在阳极附近的薄层，作者把驱动力归因于该区域的空间电荷积累。",
        updatedAt: 1,
        ...overrides,
    };
}

test("reworded claims are recalled as synonym candidates, not merged", () => {
    const existing = node();
    const match = identity.classifyIdentity({
        kind: "finding",
        title: "PVC凝胶弯曲来源于阳极侧电荷积累",
        body: "弯曲变形主要发生在阳极附近薄层，空间电荷积累被认为是驱动力来源。",
    }, existing);
    assert.equal(match.verdict, "synonym");
    assert.ok(match.score > 0.3, `expected a meaningful score, got ${match.score}`);
    assert.equal(existing.id, "kn-1", "classification has no side effects");
});

test("same claim with different boundaries is range-different, not synonym", () => {
    const existing = node({conditions: "DBA ≤ 30 wt%"});
    const match = identity.classifyIdentity({
        kind: "finding",
        title: "阳极薄层电荷积累驱动 PVC 凝胶弯曲",
        body: "PVC 凝胶的弯曲变形集中在阳极附近的薄层，驱动力来自空间电荷积累。",
        conditions: "DBA > 40 wt%",
    }, existing);
    assert.equal(match.conditions, "different");
    assert.equal(match.verdict, "range-different");
    assert.ok(match.reasons.some(reason => /适用条件不同/.test(reason)));
});

test("opposite direction words on a shared claim are flagged as a contradiction", () => {
    const existing = node({title: "DBA 含量提高增强驱动力",
        body: "随着 DBA 含量提高，PVC 凝胶的驱动力增强，输出力上升。"});
    const match = identity.classifyIdentity({kind: "finding", title: "DBA 含量提高削弱驱动力",
        body: "随着 DBA 含量提高，PVC 凝胶的驱动力减弱，输出力下降。"}, existing);
    assert.equal(match.verdict, "contradiction");
    assert.ok(match.reasons.some(reason => /方向词相反/.test(reason)));
});

test("unrelated claims are filtered out of the candidate list", () => {
    const nodes = [node(), node({id: "kn-2", title: "PDF 分页渲染与缩放",
        body: "阅读器按 DPR 超采样渲染页面并同步文本层。"})];
    const match = identity.classifyIdentity({kind: "concept", title: "介电层弹簧常数",
        body: "介电层可等效为弹簧，位移与力成正比。"}, nodes[1]);
    assert.equal(match.verdict, "unrelated");
    const ranked = identity.rankIdentityCandidates({kind: "concept", title: "介电层弹簧常数",
        body: "介电层可等效为弹簧，位移与力成正比。"}, nodes);
    assert.equal(ranked.length, 0, "unrelated nodes never surface as candidates");
});

test("unknown and explicitly-unconditional boundaries stay distinguishable", () => {
    assert.equal(identity.conditionsRelation(undefined, ""), "unknown");
    assert.equal(identity.conditionsRelation("", undefined), "unknown");
    assert.equal(identity.conditionsRelation("", ""), "same");
    assert.equal(identity.conditionsRelation("DBA ≤ 30 wt%", "dba ≤ 30 wt%"), "same");
    assert.equal(identity.conditionsRelation("DBA ≤ 30 wt%", "DBA > 40 wt%"), "different");
});

test("alias titles still recall the existing identity", () => {
    const existing = node({title: "阳极薄层电荷积累", aliases: ["阳极侧空间电荷驱动弯曲"]});
    const match = identity.classifyIdentity({kind: "finding", title: "阳极侧空间电荷驱动弯曲",
        body: "该区域的空间电荷积累驱动弯曲。"}, existing);
    assert.equal(match.verdict, "synonym");
    assert.ok(match.reasons.some(reason => /标题\/别名/.test(reason)));
});

test("ranking orders closer identities first and respects the limit", () => {
    const nodes = [
        node({id: "far", title: "空间电荷与电极极化", body: "电极极化影响电流波形。"}),
        node({id: "close", title: "阳极薄层电荷积累驱动 PVC 凝胶弯曲",
            body: "弯曲集中在阳极薄层，空间电荷积累是驱动力。"}),
    ];
    const ranked = identity.rankIdentityCandidates({kind: "finding",
        title: "PVC凝胶弯曲源自阳极薄层电荷",
        body: "弯曲变形集中在阳极附近薄层，由空间电荷积累驱动。"}, nodes, {limit: 1});
    assert.equal(ranked.length, 1);
    assert.equal(ranked[0].id, "close");
});

test("full-project recall finds nodes hidden by a truncated prompt catalog", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "召回回退");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user",
        threadId: "t", messageId: "m", quote: "召回回退证据"});
    // Fill the project with many recent, unrelated nodes so the character-capped catalog truncates.
    for (let index = 0; index < 30; index += 1) {
        knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept",
            title: `无关条目 ${index}`, body: `第 ${index} 条与主题无关的描述文本。`,
            evidenceIds: [evidence.id], actor: "user", reason: "填充"});
    }
    const target = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "阳极薄层电荷积累驱动弯曲", conditions: "DBA ≤ 30 wt%",
        body: "PVC 凝胶弯曲集中在阳极薄层，空间电荷积累驱动变形。",
        evidenceIds: [evidence.id], actor: "user", reason: "目标"});
    target.updatedAt = 0;
    const catalog = knowledgeAi.projectIdentityCatalog(state, project.id, 120);
    assert.match(catalog, /仅列出/, "the prompt catalog is deliberately truncated");
    assert.ok(!catalog.includes(target.id), "the target is not in the truncated catalog");
    const matches = identity.recallIdentityCandidates(state, project.id, {kind: "finding",
        title: "PVC 凝胶弯曲来自阳极电荷积累",
        body: "弯曲集中在阳极薄层，由空间电荷积累引起。"}, {limit: 3});
    assert.ok(matches.some(match => match.id === target.id), "scanning the project still finds it");
});

test("prompt hint block states that ranking is not evidence or a merge decision", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "提示");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user",
        threadId: "t", messageId: "m", quote: "提示证据"});
    const target = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "阳极薄层电荷积累驱动弯曲", conditions: "DBA ≤ 30 wt%",
        body: "PVC 凝胶弯曲集中在阳极薄层，空间电荷积累驱动变形。",
        evidenceIds: [evidence.id], actor: "user", reason: "目标"});
    const hints = identity.identityHintsForTurn(state, project.id,
        "为什么阳极薄层的空间电荷积累会驱动 PVC 凝胶弯曲？", 5);
    assert.ok(hints.includes(target.id), "the existing identity ID is offered to the model");
    assert.match(hints, /本地判定/);
    assert.match(hints, /不代表同义/);
    assert.equal(identity.identityHintsForTurn(state, project.id, "完全无关的排版问题", 5), "");
});

test("recall never crosses project boundaries or resurrects superseded nodes", () => {
    const state = knowledge.emptyKnowledgeState();
    const first = knowledge.createKnowledgeProject(state, "项目 A");
    const second = knowledge.createKnowledgeProject(state, "项目 B");
    const evidenceA = knowledge.recordEvidence(state, {projectId: first.id, origin: "user", threadId: "t", messageId: "m", quote: "A"});
    const evidenceB = knowledge.recordEvidence(state, {projectId: second.id, origin: "user", threadId: "t", messageId: "m", quote: "B"});
    const target = knowledge.upsertKnowledgeNode(state, {projectId: second.id, kind: "finding",
        title: "阳极薄层电荷积累驱动弯曲", body: "弯曲集中在阳极薄层，空间电荷积累驱动。",
        evidenceIds: [evidenceB.id], actor: "user", reason: "B 项目节点"});
    const retired = knowledge.upsertKnowledgeNode(state, {projectId: first.id, kind: "finding",
        title: "已被取代的旧解释", body: "旧解释认为形变是均匀的。", evidenceIds: [evidenceA.id], actor: "user", reason: "旧"});
    retired.status = "superseded";
    const matches = identity.recallIdentityCandidates(state, first.id, {kind: "finding",
        title: "阳极薄层电荷积累驱动弯曲", body: "弯曲集中在阳极薄层，空间电荷积累驱动。"}, {limit: 5});
    assert.equal(matches.some(match => match.id === target.id), false, "other projects are excluded");
    assert.equal(matches.some(match => match.id === retired.id), false, "superseded identities are excluded");
});
