#!/usr/bin/env node
/**
 * T21 rehearsal on a COPY of the live workspace data. Nothing under the real workspace is written:
 *
 *   1. copy state-v1 + knowledge-index-* into backup/t21-rehearsal-<stamp>/
 *   2. run the real Store.load() against the copy (migration + freshness audit persist there)
 *   3. restart (second Store) to prove the migrated state reads back
 *   4. inject a write failure on the main state key and prove the copy stays legacy / retry works
 *   5. restore the pristine copy and verify the pre-migration hash is recoverable
 *
 * Output: docs/t21-rehearsal-<stamp>.json and a console summary.
 */
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";

const workspace = process.argv.find(item => item.startsWith("--workspace="))?.slice("--workspace=".length)
    || "C:/Users/Asus/SiYuan/Dataset";
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const root = process.cwd();
const sourceDir = path.join(workspace, "data", "storage", "petal", "siyuan-pdf-zotero");
const rehearsalRoot = path.join(root, "backup", `t21-rehearsal-${stamp}`);
const pristineDir = path.join(rehearsalRoot, "pristine");
const okDir = path.join(rehearsalRoot, "migrated");
const failDir = path.join(rehearsalRoot, "write-failure");
const outPath = path.join(root, "docs", `t21-rehearsal-${stamp}.json`);

for (const file of ["storage", "qa-knowledge"]) {
    if (!fs.existsSync(path.join(root, ".test-build", `${file}.mjs`))) {
        console.error("[rehearsal] run: node scripts/build-tests.mjs first");
        process.exit(2);
    }
}
const {Store} = await import(new URL(`file://${path.join(root, ".test-build", "storage.mjs").replace(/\\/g, "/")}`));
const knowledge = await import(new URL(`file://${path.join(root, ".test-build", "qa-knowledge.mjs").replace(/\\/g, "/")}`));

const sha256 = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const copyFiles = (target) => {
    fs.mkdirSync(target, {recursive: true});
    const files = fs.readdirSync(sourceDir).filter(name => name === "state-v1" || name.startsWith("knowledge-index-"));
    for (const name of files) fs.copyFileSync(path.join(sourceDir, name), path.join(target, name));
    return files;
};
const filePlugin = (dir, failWrite = () => false) => ({
    async loadData(key) {
        const file = path.join(dir, key);
        if (!fs.existsSync(file)) return "";
        return JSON.parse(fs.readFileSync(file, "utf8"));
    },
    async saveData(key, value) {
        if (failWrite(key, value)) throw new Error(`injected write failure: ${key}`);
        fs.writeFileSync(path.join(dir, key), JSON.stringify(value));
        return {code: 0};
    },
});

const report = {stamp, workspace, readOnlyRealWorkspace: true, steps: [], files: []};
const record = (name, data) => {
    report.steps.push({name, at: new Date().toISOString(), ...data});
};
try {
    // 1. pristine copy + baseline
    report.files = copyFiles(pristineDir);
    const pristineState = path.join(pristineDir, "state-v1");
    const pristineHash = sha256(pristineState);
    const raw = JSON.parse(fs.readFileSync(pristineState, "utf8"));
    const before = knowledge.migrateKnowledgeState(raw.knowledge);
    record("pristine", {
        hash: pristineHash,
        schema: before.report.schemaBefore,
        counts: before.report.counts,
        violations: before.report.violations.length,
    });

    // 2. migrate a copy through the real Store
    fs.mkdirSync(okDir, {recursive: true});
    for (const name of report.files) fs.copyFileSync(path.join(pristineDir, name), path.join(okDir, name));
    const store = new Store(filePlugin(okDir));
    await store.load();
    const migratedState = path.join(okDir, "state-v1");
    const migrated = JSON.parse(fs.readFileSync(migratedState, "utf8"));
    record("migrated", {
        hash: sha256(migratedState),
        schema: migrated.knowledge?.schema ?? null,
        knowledgeCounts: {
            projects: Object.keys(migrated.knowledge?.projects || {}).length,
            evidence: Object.keys(migrated.knowledge?.evidence || {}).length,
            nodes: Object.keys(migrated.knowledge?.nodes || {}).length,
            supportLinks: Object.keys(migrated.knowledge?.supportLinks || {}).length,
            changes: (migrated.knowledge?.changes || []).length,
        },
        backups: fs.readdirSync(okDir).filter(name => name.includes("backup")),
    });

    // 3. restart: a second Store must read the migrated copy without re-migrating
    const restarted = new Store(filePlugin(okDir));
    await restarted.load();
    record("restarted", {
        schema: restarted.state.knowledge.schema,
        violations: knowledge.knowledgeInvariantViolations(restarted.state.knowledge).length,
        migrationLegacy: restarted.knowledgeMigration?.legacy ?? null,
    });

    // 4. write-failure injection: main state write fails, disk must stay legacy
    fs.mkdirSync(failDir, {recursive: true});
    for (const name of report.files) fs.copyFileSync(path.join(pristineDir, name), path.join(failDir, name));
    const failing = new Store(filePlugin(failDir, key => key === "state-v1"));
    await failing.load();
    const failedState = path.join(failDir, "state-v1");
    const failedDisk = JSON.parse(fs.readFileSync(failedState, "utf8"));
    record("write-failure", {
        diskSchema: failedDisk.knowledge?.schema ?? null,
        memorySchema: failing.state.knowledge.schema,
        diskHashUnchanged: sha256(failedState) === pristineHash,
        hasPreMigrationKnowledgeBackup: fs.existsSync(path.join(failDir, "knowledge-migration-backup-v1")),
    });
    // retry on the same copy with a clean plugin
    const retried = new Store(filePlugin(failDir));
    await retried.load();
    record("retry-after-failure", {
        diskSchema: JSON.parse(fs.readFileSync(failedState, "utf8")).knowledge?.schema ?? null,
        supportLinks: Object.keys(retried.state.knowledge.supportLinks).length,
    });

    // 5. rollback: restore pristine files over the migrated copy, verify the hash is recoverable
    for (const name of report.files) fs.copyFileSync(path.join(pristineDir, name), path.join(okDir, name));
    record("rollback", {
        restoredHash: sha256(path.join(okDir, "state-v1")),
        matchesPristine: sha256(path.join(okDir, "state-v1")) === pristineHash,
        diskSchema: JSON.parse(fs.readFileSync(path.join(okDir, "state-v1"), "utf8")).knowledge?.schema ?? null,
    });

    report.ok = report.steps.every(step => step.name !== "rollback" || step.matchesPristine === true);
} catch (error) {
    report.ok = false;
    report.error = error?.stack || error?.message || String(error);
}
report.rehearsalDir = rehearsalRoot;
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`[rehearsal] ok=${report.ok} dir=${rehearsalRoot}`);
for (const step of report.steps) console.log(`[rehearsal] ${step.name}: ${JSON.stringify(Object.fromEntries(Object.entries(step).filter(([key]) => !["name", "at"].includes(key))))}`);
if (report.error) console.log(`[rehearsal] error: ${report.error}`);
console.log(`[rehearsal] report: ${outPath}`);
process.exit(report.ok ? 0 : 1);
