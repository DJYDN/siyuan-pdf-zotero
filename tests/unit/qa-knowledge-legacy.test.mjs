import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const {retrieveProjectMemoryContext} = await import("../../.test-build/qa-knowledge-ai.mjs");

const fixturePath = path.resolve(import.meta.dirname, "..", "..", "test-fixtures", "legacy", "knowledge-state-v0.json");
const raw = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

test("legacy knowledge state loads without losing evidence, locks or old formulas", () => {
    const state = knowledge.normalizeKnowledgeState(raw);
    assert.deepEqual(Object.keys(state.projects), ["kp-legacy"]);
    assert.equal(Object.keys(state.evidence).length, 2);
    assert.equal(Object.keys(state.nodes).length, 4);
    assert.equal(Object.keys(state.edges).length, 1);
    assert.equal(state.changes.length, 1);
    // A mapping that points at a deleted project is dropped; the valid one survives.
    assert.equal(state.activeProjectByAttachment["pdf-a"], "kp-legacy");
    assert.equal(state.activeProjectByAttachment["pdf-gone"], undefined);
    // Registries introduced after this fixture load as empty defaults instead of crashing.
    assert.deepEqual(state.supportLinks, {});
    // User edits and old statuses are preserved verbatim.
    assert.equal(state.nodes["kn-locked"].locked, true);
    assert.equal(state.nodes["kn-superseded"].status, "superseded");
    assert.equal(state.nodes["kn-formula"].contentBlocks?.[0]?.latex, "\\cos\\theta=\\cos\\theta_0+\\frac{CV^2}{2\\gamma}");
});

test("legacy grounded status is not upgraded to reviewed semantic support", () => {
    const state = knowledge.normalizeKnowledgeState(raw);
    // "grounded" only claimed a locatable excerpt; it must not be read as a reviewed support judgement.
    assert.equal(knowledge.supportAssessment(state, "kn-grounded"), "unreviewed");
    // Retrieval works on the legacy shape and does not throw on the missing new fields.
    const memory = retrieveProjectMemoryContext(state, "kp-legacy", "阳极 弯曲", "pdf-a", 6, {"pdf-a": "legacy-hash-a"});
    assert.ok(Array.isArray(memory.sources));
    assert.ok(memory.text.includes("阳极") || memory.text.includes("弯曲"), "legacy node is still retrievable");
    // A fingerprint mismatch makes the old PDF evidence unusable, without deleting it.
    const stale = retrieveProjectMemoryContext(state, "kp-legacy", "阳极 弯曲", "pdf-a", 6, {"pdf-a": "changed-hash"});
    assert.equal(stale.text, "");
    assert.equal(Object.keys(state.evidence).length, 2, "evidence is retained, only excluded from memory");
});
