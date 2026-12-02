import test from "node:test";
import assert from "node:assert/strict";

const {pageTextFromItems, normalizeSelectionText, selectionSnippet} = await import("../../.test-build/qa-text.mjs");

/** pdf.js text matrix with the baseline set to `value` (index 5). */
const at = value => [1, 0, 0, 1, 10, value];

test("pageTextFromItems joins fragments that share a baseline", () => {
    assert.equal(
        pageTextFromItems([
            {str: "Hello", transform: at(100)},
            {str: "world", transform: at(100)},
        ]),
        "Hello world",
    );
    assert.equal(
        pageTextFromItems([
            {str: "2024", transform: at(100)},
            {str: "results", transform: at(100)},
        ]),
        "2024 results",
    );
});

test("pageTextFromItems starts a new line when the baseline moves", () => {
    assert.equal(
        pageTextFromItems([
            {str: "First", transform: at(100)},
            {str: "line", transform: at(100)},
            {str: "Second", transform: at(120)},
            {str: "line", transform: at(120)},
        ]),
        "First line\nSecond line",
    );
});

test("pageTextFromItems keeps jitter inside the line tolerance on one line", () => {
    assert.equal(
        pageTextFromItems([
            {str: "The", transform: at(100)},
            {str: "quick", transform: at(101.2)},
            {str: "fox", transform: at(100.4)},
        ]),
        "The quick fox",
    );
});

test("pageTextFromItems flushes on hasEOL even without a baseline change", () => {
    assert.equal(
        pageTextFromItems([
            {str: "alpha", transform: at(100), hasEOL: true},
            {str: "beta", transform: at(100)},
        ]),
        "alpha\nbeta",
    );
    assert.equal(
        pageTextFromItems([
            {str: "one", hasEOL: true},
            {str: "two"},
        ]),
        "one\ntwo",
    );
});

test("pageTextFromItems never pads CJK fragments", () => {
    assert.equal(
        pageTextFromItems([
            {str: "损失", transform: at(100)},
            {str: "函数", transform: at(100)},
        ]),
        "损失函数",
    );
    // CJK on the left, Latin on the right: the left edge is not alphanumeric, so no space is added.
    assert.equal(
        pageTextFromItems([
            {str: "模型", transform: at(100)},
            {str: "A", transform: at(100)},
        ]),
        "模型A",
    );
});

test("pageTextFromItems collapses intra-line whitespace", () => {
    assert.equal(
        pageTextFromItems([
            {str: "Hello   ", transform: at(100)},
            {str: "world", transform: at(100)},
        ]),
        "Hello world",
    );
});

test("pageTextFromItems drops blank lines and empty input", () => {
    assert.equal(
        pageTextFromItems([
            {str: "top", transform: at(100)},
            {str: "   ", transform: at(120)},
            {str: "bottom", transform: at(140)},
        ]),
        "top\nbottom",
    );
    assert.equal(pageTextFromItems([]), "");
    assert.equal(pageTextFromItems(undefined), "");
    assert.equal(pageTextFromItems(null), "");
});

test("pageTextFromItems keeps a separator after Latin punctuation", () => {
    // pdf.js can split right after a comma or period; without a separator the words glue together.
    assert.equal(
        pageTextFromItems([
            {str: "results,", transform: at(100)},
            {str: "which", transform: at(100)},
        ]),
        "results, which",
    );
    assert.equal(
        pageTextFromItems([
            {str: "结果，", transform: at(100)},
            {str: "表明", transform: at(100)},
        ]),
        "结果，表明",
    );
});

test("normalizeSelectionText collapses all whitespace and trims", () => {
    assert.equal(normalizeSelectionText("  损失\n\t函数  "), "损失 函数");
    assert.equal(normalizeSelectionText("a\u00a0\u00a0b"), "a b");
    assert.equal(normalizeSelectionText(" \n\t "), "");
    assert.equal(normalizeSelectionText(null), "");
});

test("selectionSnippet appends an ellipsis only when truncating", () => {
    assert.equal(selectionSnippet("  a   b  "), "a b");
    assert.equal(selectionSnippet("abcdefghij", 10), "abcdefghij");
    assert.equal(selectionSnippet("abcdefghijk", 10), "abcdefghij…");
    assert.equal(selectionSnippet("abcdefghijk", 10).length, 11);
    assert.equal(selectionSnippet("损失函数优化", 4), "损失函数…");
    assert.equal(selectionSnippet("", 10), "");
});
