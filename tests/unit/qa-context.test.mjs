import test from "node:test";
import assert from "node:assert/strict";

const {
    contextCharBudget,
    estimateTokens,
    packContext,
    queryTerms,
    scoreText,
    termIdf,
    verifyCitations,
} = await import("../../.test-build/qa-context.mjs");

const close = (actual, expected) => Math.abs(actual - expected) < 1e-12;

test("queryTerms cuts CJK runs into overlapping bigrams", () => {
    assert.deepEqual(queryTerms("损失函数"), ["损失", "失函", "函数"]);

    // Regression: the old whitespace split produced one long token, which never matched a PDF.
    const terms = queryTerms("如何优化损失函数");
    assert.ok(terms.length >= 4);
    assert.ok(terms.every(term => term.length === 2));
    for (const expected of ["损失", "失函", "函数", "优化"]) {
        assert.ok(terms.includes(expected), `expected bigram ${expected} in ${terms.join(",")}`);
    }
});

test("queryTerms keeps Latin words and drops stopwords and single characters", () => {
    assert.deepEqual(queryTerms("How does the model learn?"), ["model", "learn"]);
    assert.deepEqual(queryTerms("The METHOD uses 128 tokens"), ["method", "uses", "128", "tokens"]);
    assert.deepEqual(queryTerms("中"), []);
    assert.deepEqual(queryTerms(""), []);
});

test("queryTerms dedupes in order and truncates to the limit", () => {
    assert.deepEqual(queryTerms("损失函数 损失函数"), ["损失", "失函", "函数"]);
    assert.deepEqual(queryTerms("损失函数", 2), ["损失", "失函"]);
    assert.deepEqual(queryTerms("方法 方法 方法"), ["方法"]);
});

test("termIdf discounts common terms and keeps absent terms weighted high", () => {
    const idf = termIdf(["alpha beta", "beta gamma"], ["alpha", "beta", "missing"]);
    assert.ok(close(idf.get("alpha"), Math.log(3)), "term on one page of two");
    assert.ok(close(idf.get("beta"), Math.log(2)), "term on every page");
    assert.ok(idf.get("beta") < idf.get("alpha"));
    assert.ok(close(idf.get("missing"), Math.log(3)), "term absent everywhere keeps the maximum weight");
    assert.ok(close(termIdf([], ["anything"]).get("anything"), Math.log(2)));
    assert.ok(close(termIdf(["METHOD"], ["method"]).get("method"), Math.log(2)), "document frequency is case-insensitive");
});

test("scoreText combines hit count with idf weights", () => {
    const idf = new Map([["loss", 2], ["function", 3]]);
    assert.equal(scoreText("The loss function", ["loss", "function"], idf), 25);
    assert.equal(scoreText("Nothing relevant", ["loss"], idf), 0);
    assert.equal(scoreText("alpha", ["alpha"], new Map()), 11, "a term without an idf falls back to 1");
    assert.ok(
        scoreText("loss and function", ["loss", "function"], new Map([["loss", 1], ["function", 1]]))
        > scoreText("loss only", ["loss"], new Map([["loss", 1]])),
        "matching more terms must rank higher",
    );
    assert.equal(scoreText("THE METHOD", ["method"], new Map([["method", 2]])), 12, "matching is case-insensitive");
});

test("verifyCitations separates sent pages from hallucinated ones", () => {
    const check = verifyCitations("See [p.12] and [p.3].", [2, 3, 5], 10);
    assert.deepEqual(check.pages, [3]);
    assert.deepEqual(check.unverified, [12]);
    assert.deepEqual(
        verifyCitations("Supported by [p 2] and [P.4].", [2, 4], 10),
        {pages: [2, 4], unverified: []},
        "[p 2] and [P.4] are the same citation syntax",
    );
    assert.deepEqual(verifyCitations("no markers here", [1], 10), {pages: [], unverified: []});
    assert.deepEqual(verifyCitations("", [], 10), {pages: [], unverified: []});
});

test("verifyCitations dedupes, sorts and rejects out-of-range pages", () => {
    const check = verifyCitations("[p.9] [p.2] [p.2], [p.99] and [p.12]", [2, 9, 12], 10);
    assert.deepEqual(check.pages, [2, 9]);
    assert.deepEqual(check.unverified, [12, 99]);
});

test("contextCharBudget clamps the window and leaves answer headroom", () => {
    assert.equal(contextCharBudget(1000), contextCharBudget(2000), "window floors at 2000 tokens");
    assert.equal(contextCharBudget(1_000_000), contextCharBudget(400_000), "window caps at 400000 tokens");
    assert.ok(contextCharBudget(8000) > contextCharBudget(4000), "budget scales with the window");
    assert.ok(contextCharBudget(8000) < 8000 * 2.5, "the answer reserve leaves less than the raw window");
    assert.ok(contextCharBudget(2000) >= 1200, "budget never drops below the floor");
});

test("CJK text buys fewer characters per token than Latin text", () => {
    const cjkText = "机器学习模型的训练与评估方法";
    const latinText = "training and evaluation of machine learning models";
    assert.ok(contextCharBudget(10_000, cjkText) < contextCharBudget(10_000, latinText));
    assert.ok(contextCharBudget(10_000, "中文样本") > 0);
    assert.ok(estimateTokens(cjkText) > estimateTokens("abcd"), "CJK packs more tokens per character");
    assert.equal(estimateTokens("abcd"), 2);
    assert.equal(estimateTokens(""), 0);
});

test("packContext ranks by score but emits chunks in page order", () => {
    const {context, pages} = packContext([
        {page: 3, text: "third", score: 5},
        {page: 1, text: "first", score: 1},
        {page: 2, text: "second", score: 3},
    ], 1000);
    assert.deepEqual(pages, [1, 2, 3]);
    assert.equal(context, "[p.1]\nfirst\n\n[p.2]\nsecond\n\n[p.3]\nthird");
    assert.ok(context.startsWith("[p.1]"));
    assert.ok(context.indexOf("[p.2]") < context.indexOf("[p.3]"));
});

test("packContext keeps the best-scoring chunk when the budget is tight", () => {
    const {context, pages} = packContext([
        {page: 1, text: "x".repeat(100), score: 1},
        {page: 2, text: "high", score: 9},
    ], 12);
    assert.deepEqual(pages, [2]);
    assert.equal(context, "[p.2]\nhigh");
});

test("packContext truncates a long chunk when enough room remains", () => {
    const {context, pages, passages} = packContext([{page: 4, text: "a".repeat(1000), score: 1}], 600);
    assert.deepEqual(pages, [4]);
    assert.ok(context.startsWith("[p.4]"));
    assert.ok(context.endsWith("…"));
    assert.ok(context.length <= 600, "the emitted context stays inside the character budget");
    assert.equal(passages.length, 1);
    assert.ok(passages[0].text.length < 1000, "evidence sees only the emitted excerpt");
    assert.equal(context, `[p.4]\n${passages[0].text}`);
});

test("packContext drops a long chunk when less than 400 characters would fit", () => {
    assert.deepEqual(
        packContext([{page: 4, text: "a".repeat(5000), score: 1}], 300),
        {context: "", pages: [], passages: []},
    );
    assert.deepEqual(packContext([], 100), {context: "", pages: [], passages: []});
});

test("packContext dedupes repeated pages", () => {
    const {pages, context} = packContext([
        {page: 2, text: "a", score: 2},
        {page: 1, text: "b", score: 1},
        {page: 2, text: "c", score: 3},
    ], 1000);
    assert.deepEqual(pages, [1, 2]);
    assert.equal((context.match(/\[p\.2\]/g) || []).length, 2, "both page-2 chunks are emitted");
});
