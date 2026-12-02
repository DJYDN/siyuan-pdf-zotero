import test from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";

if (!globalThis.window || !globalThis.document) {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
        url: "http://127.0.0.1:6806/",
        pretendToBeVisual: true,
    });
    Object.defineProperty(globalThis, "window", {value: dom.window, configurable: true});
    Object.defineProperty(globalThis, "document", {value: dom.window.document, configurable: true});
    Object.defineProperty(globalThis, "localStorage", {value: dom.window.localStorage, configurable: true});
    if (typeof dom.window.requestAnimationFrame !== "function") {
        Object.defineProperty(dom.window, "requestAnimationFrame", {
            value: callback => dom.window.setTimeout(() => callback(Date.now()), 16),
            configurable: true,
        });
    }
}
// The dock restores its last view; this test needs the Zotero tab, which owns the search box.
globalThis.localStorage.setItem("pdf-zotero-dock-view", "zotero");

const {renderDock} = await import("../../.test-build/ui-dock.mjs");

function makeHost() {
    const state = {
        zotero: {
            items: [
                {key: "K1", title: "Paper one", creators: ["Alice"], year: "2020", doi: "10.1/x", collections: [], attachments: []},
                {key: "K2", title: "Paper two", creators: ["Bob"], year: "2021", doi: "", collections: [], attachments: []},
            ],
            attachments: [],
            collections: [],
            updatedAt: Date.UTC(2026, 0, 1),
            lastError: "",
        },
        settings: {},
        translationOutputs: {},
        attachments: {},
        books: {},
        reading: {},
    };
    const store = {
        state,
        save: async () => true,
        getAttachment: () => undefined,
        getBook: () => undefined,
        isZoteroItemPinned: () => false,
        itemMeta: () => ({}),
        readingStat: () => null,
        recentAttachments: () => [],
        translationOutputs: () => [],
        removeTranslationOutput: () => undefined,
        setItemRating: () => undefined,
        setItemRemark: () => undefined,
        setJournalEntry: () => undefined,
        toggleAttachmentPin: () => undefined,
        toggleZoteroItemPin: () => undefined,
    };
    return {
        store,
        refreshDock: () => undefined,
        importLocalPath: async () => null,
        importLocalPdfFromPicker: async () => null,
        ocrClipboardImage: async () => undefined,
        openAttachment: () => undefined,
        openCitationDialog: () => undefined,
        openZoteroItem: () => undefined,
        refreshZotero: async () => undefined,
    };
}

const tick = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));

test("dock search keeps focus and caret across the debounced re-render", async () => {
    const element = document.createElement("div");
    document.body.append(element);
    const host = makeHost();
    try {
        renderDock(host, element);
        const first = element.querySelector('[data-role="zotero-search"]');
        assert.ok(first, "zotero search input should exist");

        first.focus();
        first.value = "PVC";
        first.setSelectionRange(3, 3);
        first.dispatchEvent(new window.Event("input", {bubbles: true}));
        await tick(40);

        // The debounced refresh re-renders the whole dock; simulate that call.
        renderDock(host, element);
        await tick(40);

        const second = element.querySelector('[data-role="zotero-search"]');
        assert.notEqual(first, second, "the render should have replaced the input node");
        assert.equal(second.value, "PVC", "typed text survives the refresh");
        assert.equal(document.activeElement, second, "focus must return to the search box");
        assert.equal(second.selectionStart, 3);
        assert.equal(second.selectionEnd, 3);
    } finally {
        element.remove();
    }
});

test("dock search waits for the IME composition before refreshing", async () => {
    const element = document.createElement("div");
    document.body.append(element);
    const host = makeHost();
    let refreshes = 0;
    host.refreshDock = () => {
        refreshes += 1;
        renderDock(host, element);
    };
    try {
        renderDock(host, element);
        element.querySelector('[data-view="zotero"]')?.click();
        await tick(40);
        const input = element.querySelector('[data-role="zotero-search"]');
        assert.ok(input, "zotero search input should exist after switching views");
        const before = refreshes;
        input.focus();
        input.dispatchEvent(new window.Event("compositionstart", {bubbles: true}));
        input.value = "zhong";
        input.dispatchEvent(new window.Event("input", {bubbles: true}));
        await tick(400); // longer than the 260ms debounce
        assert.equal(refreshes, before, "no refresh may run during an active composition");
        assert.equal(element.querySelector('[data-role="zotero-search"]'), input, "input node must stay alive while composing");
        input.value = "中文";
        input.dispatchEvent(new window.Event("compositionend", {bubbles: true}));
        await tick(150);
        assert.ok(refreshes > before, "committing the composition refreshes the list");
        const next = element.querySelector('[data-role="zotero-search"]');
        assert.equal(next.value, "中文");
        assert.equal(document.activeElement, next);
    } finally {
        element.remove();
    }
});

test("dock re-render preserves the list scroll position", async () => {
    const element = document.createElement("div");
    document.body.append(element);
    const host = makeHost();
    try {
        renderDock(host, element);
        const list = element.querySelector(".pz-list");
        assert.ok(list);
        // jsdom has no layout, so scrollTop is a plain number we can set and read back.
        list.scrollTop = 120;
        renderDock(host, element);
        const next = element.querySelector(".pz-list");
        assert.equal(next.scrollTop, 120);
    } finally {
        element.remove();
    }
});
