import test from "node:test";
import assert from "node:assert/strict";
import {retrieveProjectPassages} from "../../.test-build/qa-project-retrieval.mjs";

test("project retrieval bounds concurrent index loads and survives one unavailable PDF", async () => {
    let active = 0;
    let maximum = 0;
    const loaded = [];
    const progress = [];
    const result = await retrieveProjectPassages(["current", "a", "b", "missing", "c", "a"], "current", "ionic gel actuator",
        async id => {
            active++;
            maximum = Math.max(maximum, active);
            loaded.push(id);
            await new Promise(resolve => setTimeout(resolve, 2));
            active--;
            if (id === "missing") throw new Error("unavailable");
            return {version: 1, attachmentId: id, fingerprint: `hash-${id}`, mtimeMs: 0, builtAt: 1,
                pages: [{page: 1, text: `${id} ionic gel actuator method`}, {page: 2, text: `${id} unrelated content`}]};
        }, 4, (done, total) => progress.push([done, total]));
    assert.ok(maximum <= 2);
    assert.equal(loaded.includes("current"), false);
    assert.equal(loaded.filter(id => id === "a").length, 1);
    assert.deepEqual(new Set(result.map(item => item.attachmentId)), new Set(["a", "b", "c"]));
    assert.ok(result.every(item => item.page === 1 && item.fingerprint));
    assert.deepEqual(progress.at(-1), [4, 4]);
});
