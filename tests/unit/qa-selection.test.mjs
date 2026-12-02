import test from "node:test";
import assert from "node:assert/strict";

const {
    makeSelectionAttachment,
    resolveQaSelection,
    sameSelectionAttachment,
    selectionKey,
} = await import("../../.test-build/qa-selection.mjs");

const stored = (overrides = {}) => ({text: "stored passage", page: 2, pinned: false, createdAt: 1, ...overrides});

test("makeSelectionAttachment floors and clamps the page", () => {
    assert.deepEqual(makeSelectionAttachment("损失函数", 3.9, true, 1234), {
        text: "损失函数",
        page: 3,
        pinned: true,
        createdAt: 1234,
    });
    assert.equal(makeSelectionAttachment("text", 0, false, 5).page, 1);
    assert.equal(makeSelectionAttachment("text", -4, false, 5).page, 1);
    assert.equal(makeSelectionAttachment("text", Number.NaN, false, 5).page, 1);
    assert.equal(makeSelectionAttachment(null, 2, 0, 5).text, "");
    assert.equal(makeSelectionAttachment("text", 2, 0, 5).pinned, false);
});

test("sameSelectionAttachment compares page and normalized text", () => {
    const a = makeSelectionAttachment("  loss   function ", 2, false, 1);
    const b = makeSelectionAttachment("loss function", 2, true, 99);
    assert.equal(sameSelectionAttachment(a, b), true, "whitespace and pinned/createdAt do not matter");
    assert.equal(sameSelectionAttachment(a, makeSelectionAttachment("loss function", 3, false, 1)), false);
    assert.equal(sameSelectionAttachment(a, makeSelectionAttachment("other", 2, false, 1)), false);
    assert.equal(sameSelectionAttachment(null, null), true);
    assert.equal(sameSelectionAttachment(undefined, undefined), true);
    assert.equal(sameSelectionAttachment(a, null), false);
    assert.equal(sameSelectionAttachment(null, a), false);
});

test("resolveQaSelection returns nothing when muted, even with live and stored text", () => {
    const resolution = resolveQaSelection({
        stored: stored({pinned: true}),
        muted: true,
        liveText: "损失函数的最新进展",
        livePage: 5,
        fallbackPage: 7,
    });
    assert.deepEqual(resolution, {text: "", page: 7, origin: "none", consume: false});
    assert.equal(resolveQaSelection({muted: true, fallbackPage: 0}).page, 1);
});

test("resolveQaSelection prefers the live selection over the stored attachment", () => {
    const resolution = resolveQaSelection({
        stored: stored({pinned: true, page: 2}),
        muted: false,
        liveText: "新的段落",
        livePage: 5,
        fallbackPage: 1,
    });
    assert.equal(resolution.text, "新的段落");
    assert.equal(resolution.page, 5);
    assert.equal(resolution.origin, "live");
    assert.equal(resolution.consume, false, "a live selection is never consumed");
});

test("resolveQaSelection attributes a live selection without a valid page to the fallback", () => {
    const resolution = resolveQaSelection({muted: false, liveText: "selected", livePage: 0, fallbackPage: 4});
    assert.equal(resolution.origin, "live");
    assert.equal(resolution.text, "selected");
    assert.equal(resolution.page, 4);
});

test("resolveQaSelection ignores a whitespace-only live selection", () => {
    const resolution = resolveQaSelection({
        stored: stored({page: 2, pinned: false}),
        muted: false,
        liveText: " \n\t ",
        livePage: 9,
        fallbackPage: 1,
    });
    assert.equal(resolution.origin, "stored");
    assert.equal(resolution.text, "stored passage");
    assert.equal(resolution.page, 2);
    assert.equal(resolveQaSelection({muted: false, liveText: "   ", fallbackPage: 3}).origin, "none");
    assert.equal(resolveQaSelection({muted: false, liveText: " \n ", fallbackPage: 3}).page, 3);
});

test("resolveQaSelection consumes only unpinned stored attachments", () => {
    const pinned = resolveQaSelection({stored: stored({pinned: true, page: 3}), muted: false, fallbackPage: 1});
    assert.equal(pinned.origin, "stored");
    assert.equal(pinned.page, 3);
    assert.equal(pinned.consume, false, "a pinned passage persists across questions");

    const oneShot = resolveQaSelection({stored: stored({pinned: false}), muted: false, fallbackPage: 1});
    assert.equal(oneShot.origin, "stored");
    assert.equal(oneShot.consume, true, "an unpinned passage is one-shot");
});

test("resolveQaSelection falls back for invalid stored metadata", () => {
    assert.equal(resolveQaSelection({stored: stored({page: 0}), muted: false, fallbackPage: 6}).page, 6);
    assert.equal(resolveQaSelection({stored: stored({text: "   "}), muted: false, fallbackPage: 6}).origin, "none");
    assert.equal(resolveQaSelection({stored: null, muted: false, fallbackPage: 2.7}).origin, "none");
    assert.equal(resolveQaSelection({muted: false, fallbackPage: 2.7}).page, 2);
});

test("resolveQaSelection returns the stored text verbatim", () => {
    const raw = "raw  spacing\nkept as captured";
    assert.equal(resolveQaSelection({stored: stored({text: raw}), muted: false, fallbackPage: 1}).text, raw);
});

test("resolveQaSelection clamps the fallback page to at least one", () => {
    assert.deepEqual(resolveQaSelection({muted: false, fallbackPage: 0}), {
        text: "",
        page: 1,
        origin: "none",
        consume: false,
    });
    assert.equal(resolveQaSelection({muted: false, fallbackPage: -3}).page, 1);
});

test("selectionKey is whitespace-insensitive and page-scoped", () => {
    assert.equal(selectionKey("a  b", 3), selectionKey("a b", 3));
    assert.equal(selectionKey("  a\n b ", 3), "3|a b");
    assert.equal(selectionKey("text", 0), "1|text", "an invalid page clamps to 1");
    assert.notEqual(selectionKey("a b", 3), selectionKey("a b", 4));
    assert.notEqual(selectionKey("a b", 3), selectionKey("a c", 3));
});

test("resolveQaSelection ignores a live selection that was already consumed", () => {
    const liveText = "损失函数 的 定义";
    const livePage = 5;
    const consumedKey = selectionKey(liveText, livePage);
    // Regression: the DOM selection survives a send, so a spent passage must not be re-sent next turn.
    assert.deepEqual(
        resolveQaSelection({muted: false, liveText, livePage, fallbackPage: 1, consumedKey}),
        {text: "", page: 1, origin: "none", consume: false},
    );
    const fallsThrough = resolveQaSelection({
        stored: stored({page: 2}),
        muted: false,
        liveText,
        livePage,
        fallbackPage: 1,
        consumedKey,
    });
    assert.equal(fallsThrough.origin, "stored");
    assert.equal(fallsThrough.text, "stored passage");
    assert.equal(fallsThrough.page, 2);
});

test("resolveQaSelection keeps a live selection when the consumed key differs", () => {
    const resolution = resolveQaSelection({
        muted: false,
        liveText: "new passage",
        livePage: 4,
        fallbackPage: 1,
        consumedKey: selectionKey("old passage", 4),
    });
    assert.equal(resolution.origin, "live");
    assert.equal(resolution.text, "new passage");
    assert.equal(resolution.page, 4);
});

test("consumed-key matching normalizes whitespace but stays page-sensitive", () => {
    assert.equal(
        resolveQaSelection({muted: false, liveText: "a  b", livePage: 3, fallbackPage: 1, consumedKey: "3|a b"}).origin,
        "none",
    );
    const otherPage = resolveQaSelection({muted: false, liveText: "a  b", livePage: 4, fallbackPage: 1, consumedKey: "3|a b"});
    assert.equal(otherPage.origin, "live");
    assert.equal(otherPage.page, 4);
    // A live page that falls back to the reading page must be compared using the resolved page.
    assert.equal(
        resolveQaSelection({muted: false, liveText: "x", livePage: 0, fallbackPage: 3, consumedKey: selectionKey("x", 3)}).origin,
        "none",
    );
    assert.equal(
        resolveQaSelection({muted: false, liveText: "live", livePage: 1, fallbackPage: 1, consumedKey: ""}).origin,
        "live",
        "an empty key never suppresses the live selection",
    );
});
