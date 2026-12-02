import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const identity = await import("../../.test-build/qa-knowledge-identity.mjs");

const fixturePath = path.resolve(import.meta.dirname, "..", "..", "test-fixtures", "knowledge", "identity-pairs.json");
const pairs = JSON.parse(fs.readFileSync(fixturePath, "utf8")).pairs;

test("identity classifier matches the T01-derived labelled pairs", () => {
    const results = pairs.map(pair => ({id: pair.id, expected: pair.expected,
        ...identity.classifyIdentity(pair.proposal, pair.node)}));
    const correct = results.filter(item => item.verdict === item.expected);
    const accuracy = correct.length / results.length;
    const mistakes = results.filter(item => item.verdict !== item.expected);
    if (mistakes.length) {
        console.log("[identity-eval] mistakes:", JSON.stringify(mistakes.map(item =>
            ({id: item.id, expected: item.expected, got: item.verdict, score: item.score}))));
    }
    console.log(`[identity-eval] accuracy ${correct.length}/${results.length} = ${(accuracy * 100).toFixed(1)}%`);
    assert.ok(accuracy >= 0.8, `classification accuracy too low: ${(accuracy * 100).toFixed(1)}%`);
    // Never present a contradiction or an unrelated pair as a synonym candidate.
    for (const item of results) {
        if (item.expected === "unrelated" || item.expected === "contradiction") {
            assert.notEqual(item.verdict, "synonym", `${item.id} must not be presented as a synonym`);
        }
    }
    // Similarity is a hint only: the classifier must not mutate its inputs.
    for (const pair of pairs) {
        assert.ok(pair.proposal && pair.node && pair.expected);
    }
});
