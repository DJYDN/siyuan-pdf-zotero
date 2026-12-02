import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("package, lockfile, plugin manifest and visible version stay aligned", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    const packageVersion = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
    const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
    const pluginVersion = JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8")).version;
    const constants = fs.readFileSync(path.join(root, "src", "constants.ts"), "utf8");
    const visibleVersion = constants.match(/export const VERSION = "([^"]+)";/)?.[1];
    assert.equal(lock.version, packageVersion);
    assert.equal(lock.packages[""].version, packageVersion);
    assert.equal(pluginVersion, packageVersion);
    assert.equal(visibleVersion, packageVersion);
});
