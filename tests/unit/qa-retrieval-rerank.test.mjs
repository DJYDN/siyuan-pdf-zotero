import test from "node:test";
import assert from "node:assert/strict";

const ai = await import("../../.test-build/qa-knowledge-ai.mjs");
const knowledge = await import("../../.test-build/qa-knowledge.mjs");

function setup() {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "检索重排");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    knowledge.assignPdfToProject(state, project.id, "pdf-b");
    return {state, project};
}

function addNode(state, projectId, input) {
    const attachmentId = input.attachmentId || "pdf-a";
    const page = input.page || 1;
    const evidence = knowledge.recordEvidence(state, {projectId, origin: "pdf", attachmentId, page,
        fingerprint: input.fingerprint || "hash-a", quote: input.quote || `关于 ${input.title} 的原文摘录`});
    const node = knowledge.upsertKnowledgeNode(state, {projectId, kind: input.kind || "finding",
        title: input.title, body: input.body, conditions: input.conditions,
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    if (input.stance) {
        knowledge.reviewKnowledgeSupport(state, node.id, evidence.id, input.stance,
            input.rationale || "人工核对来源", 100, input.conditions || "");
    }
    return {node, evidence};
}

test("retrieval exposes an explainable multi-channel trace", () => {
    const {state, project} = setup();
    addNode(state, project.id, {title: "阳极薄层电荷积累驱动弯曲",
        body: "PVC 凝胶的弯曲集中在阳极薄层，空间电荷积累是驱动力。"});
    const result = ai.retrieveProjectMemoryContext(state, project.id,
        "PVC 凝胶为什么在阳极薄层弯曲？", "pdf-a", 6, {"pdf-a": "hash-a"});
    assert.ok(result.text.includes("阳极薄层"), "the claim is retrieved");
    assert.ok(Array.isArray(result.selection) && result.selection.length >= 1);
    const entry = result.selection.find(item => item.title === "阳极薄层电荷积累驱动弯曲");
    assert.ok(entry);
    assert.equal(entry.included, true);
    assert.ok(entry.channels.some(channel => channel.startsWith("词面")), `channels: ${entry.channels.join(",")}`);
    assert.ok(entry.score > 0);
});

test("a semantic candidate adds the identity channel to ranking", () => {
    const {state, project} = setup();
    addNode(state, project.id, {title: "阳极薄层电荷积累驱动弯曲",
        body: "弯曲变形集中在阳极附近的薄层，空间电荷积累被认为是驱动力来源。"});
    const result = ai.retrieveProjectMemoryContext(state, project.id,
        "弯曲来自阳极侧电荷积累", "pdf-a", 6, {"pdf-a": "hash-a"});
    const entry = result.selection.find(item => item.title === "阳极薄层电荷积累驱动弯曲");
    assert.ok(entry, "the existing claim is recalled even with reworded query");
    assert.ok(entry.channels.some(channel => channel.startsWith("语义候选")), `channels: ${entry.channels.join(",")}`);
});

test("condition matches are ranked and visible in the trace", () => {
    const {state, project} = setup();
    addNode(state, project.id, {title: "DBA 高含量驱动力下降", body: "超过阈值后驱动力下降。",
        conditions: "DBA > 40 wt%"});
    const result = ai.retrieveProjectMemoryContext(state, project.id,
        "DBA 40 wt% 高含量 驱动力", "pdf-a", 6, {"pdf-a": "hash-a"});
    const entry = result.selection.find(item => item.title === "DBA 高含量驱动力下降");
    assert.ok(entry);
    assert.ok(entry.channels.some(channel => channel.startsWith("条件命中")), `channels: ${entry.channels.join(",")}`);
    assert.match(result.text, /适用条件：DBA > 40 wt%/);
});

test("a reviewed counterexample is retained even when lexical ranking would drop it", () => {
    const {state, project} = setup();
    const main = addNode(state, project.id, {title: "DBA 含量提高增强驱动力",
        body: "DBA 含量提高时驱动力增强，输出力上升。", stance: "supports", conditions: "DBA ≤ 30 wt%"});
    const counter = addNode(state, project.id, {title: "高含量区间结果相反",
        body: "超过阈值后输出力下降，与低含量趋势相反。", stance: "refutes", conditions: "DBA > 40 wt%"});
    const result = ai.retrieveProjectMemoryContext(state, project.id,
        "DBA 含量提高 驱动力 增强 输出力", "pdf-a", 1, {"pdf-a": "hash-a"});
    assert.match(result.text, /高含量区间结果相反/, "the counterexample keeps a slot");
    assert.match(result.text, /人工标记的反对依据/);
    assert.match(result.text, /适用条件：DBA > 40 wt%/);
    const counterEntry = result.selection.find(item => item.title === "高含量区间结果相反");
    assert.equal(counterEntry.included, true);
    assert.ok(counterEntry.channels.some(channel => channel.includes("反对")));
    assert.equal(main.node.id !== counter.node.id, true);
});

test("cross-paper evidence is retrievable and cites its own attachment", () => {
    const {state, project} = setup();
    addNode(state, project.id, {title: "跨论文补证：阳极薄层发光与形变同步",
        body: "另一篇论文在同一电压区间观测到阳极薄层的发光与形变同步。", attachmentId: "pdf-b",
        fingerprint: "hash-b", quote: "At 200-1000 V the electroluminescence is confined to the anode layer."});
    const result = ai.retrieveProjectMemoryContext(state, project.id,
        "阳极薄层 发光 形变 同步", "pdf-a", 6, {"pdf-a": "hash-a", "pdf-b": "hash-b"});
    assert.match(result.text, /跨论文补证/);
    assert.ok(result.sources.some(source => source.attachmentId === "pdf-b"), "sources keep the cross-paper attachment");
    assert.ok(result.text.includes("PDF pdf-b p.1"));
});

test("budget truncation is explained and never exceeds the requested size", () => {
    const {state, project} = setup();
    const longBody = "驱动力 弯曲 阳极 空间电荷 ".repeat(40);
    for (let index = 0; index < 5; index += 1) {
        addNode(state, project.id, {title: `长条目 ${index}`, body: longBody});
    }
    const result = ai.retrieveProjectMemoryContext(state, project.id,
        "驱动力 弯曲 阳极 空间电荷", "pdf-a", 6, {"pdf-a": "hash-a"}, 700);
    assert.ok(result.text.length <= 700, `text length ${result.text.length}`);
    assert.ok(result.selection.some(item => item.included === false && item.reason === "budget"),
        "the trace explains why a candidate was dropped");
});
