import test from "node:test";
import assert from "node:assert/strict";

const view = await import("../../.test-build/qa-knowledge-view.mjs");

test("view state normalizes valid navigation data", () => {
    const state = view.normalizeKnowledgeViewState({
        version: 1, mode: "compare", focusNodeId: "kn-1", selectedNodeId: "kn-2", search: "DBA 条件",
        showAll: true, box: {x: 10, y: 20, width: 800, height: 600}, updatedAt: 123,
    });
    assert.equal(state.mode, "compare");
    assert.equal(state.focusNodeId, "kn-1");
    assert.equal(state.selectedNodeId, "kn-2");
    assert.equal(state.search, "DBA 条件");
    assert.equal(state.showAll, true);
    assert.deepEqual(state.box, {x: 10, y: 20, width: 800, height: 600});
});

test("view state drops unknown modes and invalid boxes instead of trusting them", () => {
    assert.equal(view.normalizeKnowledgeViewState(null), null);
    assert.equal(view.normalizeKnowledgeViewState("nope"), null);
    const fallback = view.normalizeKnowledgeViewState({mode: "hologram", box: {x: 0, y: 0, width: 0, height: 0}});
    assert.equal(fallback.mode, "explore");
    assert.equal(fallback.box, undefined, "zero-size boxes are not restored");
    assert.equal(fallback.version, 1);
});

test("view keys are project-scoped and versioned", () => {
    assert.equal(view.knowledgeViewKey("kp-1"), "knowledge-view-v1-kp-1");
    assert.notEqual(view.knowledgeViewKey("kp-1"), view.knowledgeViewKey("kp-2"));
});
