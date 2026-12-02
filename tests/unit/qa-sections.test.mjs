import test from "node:test";
import assert from "node:assert/strict";

const {detectSections, sectionForPage, sectionWeight} = await import("../../.test-build/qa-sections.mjs");

test("detectSections finds numbered English headings in document order", () => {
    const page = [
        "A Study of Things",
        "Abstract",
        "This paper studies things.",
        "1. Introduction",
        "Some text.",
        "2.1 Methods",
        "We use tools.",
        "3. Results",
        "Numbers.",
        "4. Discussion",
        "4.1 Conclusion",
    ].join("\n");
    const spans = detectSections(3, page);
    assert.deepEqual(spans.map(span => span.kind), ["abstract", "introduction", "method", "result", "discussion", "conclusion"]);
    assert.ok(spans.every(span => span.page === 3));
    assert.equal(spans[0].offset, "A Study of Things\n".length);
    assert.ok(spans.every((span, index) => index === 0 || span.offset > spans[index - 1].offset));
});

test("detectSections recognises Chinese headings, including spaced forms", () => {
    const page = ["摘 要", "摘要正文", "引 言", "方 法", "结 果", "讨 论", "结 论", "参考文献", "附 录"].join("\n");
    assert.deepEqual(
        detectSections(1, page).map(span => span.kind),
        ["abstract", "introduction", "method", "result", "discussion", "conclusion", "references", "appendix"],
    );
});

test("detectSections ignores long body lines that merely mention heading words", () => {
    const body = "In this paper we describe the methods and results in considerable detail for reproducibility.";
    assert.ok(body.length > 48);
    assert.deepEqual(detectSections(2, body), []);
    assert.deepEqual(detectSections(2, "Abstract: this paper studies things"), []);
    assert.deepEqual(detectSections(2, ""), []);
});

test("detectSections records the page and character offset of the heading", () => {
    assert.deepEqual(detectSections(7, "Body text\n2. Methods\nMore body"), [
        {kind: "method", page: 7, offset: "Body text\n".length},
    ]);
});

test("sectionWeight ranks abstract and conclusion above body and references", () => {
    const kinds = ["abstract", "conclusion", "introduction", "discussion", "result", "method", "body", "appendix", "references"];
    assert.deepEqual(kinds.map(sectionWeight), [10, 9, 6, 6, 5, 4, 3, 1, 0]);
    assert.ok(sectionWeight("abstract") > sectionWeight("result"));
    assert.ok(sectionWeight("references") < sectionWeight("appendix"));
});

test("sectionForPage assigns the heading's own page to its section", () => {
    const spans = [
        {kind: "abstract", page: 2, offset: 0},
        {kind: "method", page: 3, offset: 0},
    ];
    // Regression: "2. Methods" on page 3 must make page 3 method, not the page before it.
    assert.equal(sectionForPage(spans, 3), "method");
    assert.equal(sectionForPage(spans, 2), "abstract");
    assert.equal(sectionForPage(spans, 5), "method", "later pages keep the last heading");
    assert.equal(sectionForPage(spans, 1), "abstract", "pages before the first heading are title/abstract");
});

test("sectionForPage uses the early returns of detected spans", () => {
    const spans = detectSections(3, "Intro text\n2. Methods\nOur approach");
    assert.equal(sectionForPage(spans, 3), "method");
    assert.equal(sectionForPage(spans, 4), "method");
    assert.equal(sectionForPage(spans, 2), "abstract");
});

test("sectionForPage falls back to body with no headings", () => {
    assert.equal(sectionForPage([], 4), "body");
    assert.equal(sectionForPage([], 1), "body");
});
