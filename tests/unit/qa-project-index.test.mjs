import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {fixtureDir, nodeGetDocument} from "../integration/pdf-test-utils.mjs";
import {extractPdfPageTexts, normalizePdfKnowledgeIndex, searchProjectIndexes} from "../../.test-build/qa-project-search.mjs";

const index = (attachmentId, pages) => ({version: 1, attachmentId, fingerprint: "hash", mtimeMs: 0,
    builtAt: Date.now(), pages: pages.map((text, i) => ({page: i + 1, text}))});

test("project index rejects malformed or overlarge cached data", () => {
    assert.equal(normalizePdfKnowledgeIndex({version: 1, attachmentId: "a", fingerprint: "x", pages: [{page: 0, text: "x"}]}), null);
    assert.equal(normalizePdfKnowledgeIndex({version: 1, attachmentId: "a", fingerprint: "x", pages: [{page: 2, text: "x"}]}), null);
    assert.equal(normalizePdfKnowledgeIndex(index("a", ["x".repeat(10_000_001)])), null);
    assert.deepEqual(normalizePdfKnowledgeIndex(index("a", ["valid"])).pages, [{page: 1, text: "valid"}]);
});

test("project search ranks other PDFs and preserves physical page citations", () => {
    const hits = searchProjectIndexes([
        index("current", ["柔性传感器 repeated"]),
        index("other", ["unrelated", "柔性传感器的制备方法与应用"]),
    ], "柔性传感器制备方法", "current");
    assert.equal(hits.length, 1);
    assert.equal(hits[0].attachmentId, "other");
    assert.equal(hits[0].page, 2);
    assert.match(hits[0].text, /制备方法/);
});

test("project search does not let one paper crowd out every other relevant paper", () => {
    const results = searchProjectIndexes([
        index("a", ["ionic gel actuator method", "ionic gel actuator method", "ionic gel actuator method"]),
        index("b", ["ionic gel actuator method from another study"]),
    ], "ionic gel actuator method", "current", 4);
    assert.ok(results.some(item => item.attachmentId === "b"));
    assert.ok(results.filter(item => item.attachmentId === "a").length <= 2);
});

test("project indexing extracts and orders all pages of a real PDF", async () => {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = nodeGetDocument(pdfjs, path.join(fixtureDir, "sample-paper.pdf"));
    const pdf = await task.promise;
    const progress = [];
    try {
        const pages = await extractPdfPageTexts(pdf, (done, total) => progress.push([done, total]));
        assert.equal(pages.length, 2);
        assert.deepEqual(pages.map(page => page.page), [1, 2]);
        assert.match(pages[0].text, /PVC|poly\(vinyl chlo/i);
        assert.deepEqual(progress.at(-1), [2, 2]);
    } finally {
        await task.destroy();
    }
});

test("cancelled indexing rejects rather than returning a partial index", async () => {
    const controller = new AbortController();
    const fakePdf = {numPages: 2, getPage: async page => ({getTextContent: async () => ({items: [{str: `page ${page}`} ]})})};
    await assert.rejects(extractPdfPageTexts(fakePdf, done => { if (done === 1) controller.abort(); }, controller.signal), /已取消/);
});
