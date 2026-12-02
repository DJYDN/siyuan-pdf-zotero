import test from "node:test";
import assert from "node:assert/strict";

const policy = await import("../../.test-build/qa-answer-policy.mjs");

test("pdf-only mode forbids unsupported general knowledge and requires abstention", () => {
    const rules = policy.qaAnswerPolicy({knowledgeMode: "pdf"}).join("\n");
    assert.match(rules, /只依据下面当前 PDF/);
    assert.match(rules, /文中未提及/);
    assert.match(rules, /不要编造/);
    assert.doesNotMatch(rules, /可以直接用通用知识回答/);
});

test("auto mode separates general knowledge from paper evidence", () => {
    const rules = policy.qaAnswerPolicy({knowledgeMode: "auto"}).join("\n");
    assert.match(rules, /PDF 上下文只是参考资料/);
    assert.match(rules, /通用知识/);
    assert.match(rules, /以下为通用知识，非 PDF 原文/);
    assert.match(rules, /术语疑似错别字/);
});

test("answers must label provenance: author, synthesis, user assumption, speculation and unknown", () => {
    const rules = policy.qaAnswerPolicy({knowledgeMode: "pdf"}).join("\n");
    for (const label of ["作者原话", "跨文献综合", "用户假设", "模型推测", "未知"]) {
        assert.match(rules, new RegExp(label), `missing provenance label ${label}`);
    }
    assert.equal(policy.QA_PROVENANCE_LABELS.length, 5);
    assert.equal(new Set(policy.QA_PROVENANCE_LABELS).size, 5);
});

test("previous assistant answers are context, not evidence", () => {
    const rules = policy.qaAnswerPolicy({knowledgeMode: "auto"}).join("\n");
    assert.match(rules, /历史对话（包括你之前的回答）只是对话上下文，不是证据/);
    assert.match(rules, /不得用上一轮回答证明本轮结论/);
});

test("insufficient evidence must be stated before any speculative direction", () => {
    const rules = policy.qaAnswerPolicy({knowledgeMode: "pdf"}).join("\n");
    assert.match(rules, /证据不足\/无法确定/);
    assert.match(rules, /不要编造引用或页码/);
    // Project memory formulas are transcriptions, not paper originals.
    assert.match(rules, /人工转录公式.*不得称为论文原式/);
});

test("history formatter drops failed turns and marks AI answers as non-evidence", () => {
    const text = policy.formatQaHistory([
        {role: "user", text: "第一个问题"},
        {role: "assistant", text: "上一轮回答"},
        {role: "user", text: "失败的问题", failed: true},
        {role: "assistant", text: "失败的答案", failed: true},
        {role: "user", text: "第二个问题"},
    ], 8);
    assert.match(text, /用户：第一个问题/);
    assert.match(text, /AI（历史回答，仅对话上下文，不是证据）：上一轮回答/);
    assert.doesNotMatch(text, /失败的问题|失败的答案/);
    assert.match(text, /用户：第二个问题/);
    const limited = policy.formatQaHistory([
        {role: "user", text: "一"}, {role: "assistant", text: "二"}, {role: "user", text: "三"},
    ], 1);
    assert.equal(limited, "用户：三");
});
