#!/usr/bin/env node
/**
 * Read-only preflight for T22 (e2e). It does NOT create test flags, reports or knowledge changes:
 * it only checks that the installed plugin, state, backups and fixtures are ready for an authorized run.
 *
 *   node scripts/e2e-preflight.mjs --workspace "C:/Users/Asus/SiYuan/Dataset"
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const workspace = process.argv.find(item => item.startsWith("--workspace="))?.slice("--workspace=".length)
    || "C:/Users/Asus/SiYuan/Dataset";
const pluginDir = path.join(workspace, "data", "plugins", "siyuan-pdf-zotero");
const petalDir = path.join(workspace, "data", "storage", "petal", "siyuan-pdf-zotero");
const statePath = path.join(petalDir, "state-v1");
const distPath = path.join(root, "dist", "index.js");
const outPath = path.join(root, "docs", `e2e-preflight-${new Date().toISOString().slice(0, 10)}.json`);
const sha256 = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const wantBackup = process.argv.includes("--backup");

const report = {at: new Date().toISOString(), workspace, readOnly: true, checks: [], ok: true};
const check = (name, ok, detail) => {
    report.checks.push({name, ok: Boolean(ok), detail});
    if (!ok) report.ok = false;
};

try {
    const conf = JSON.parse(fs.readFileSync(path.join(workspace, "conf", "conf.json"), "utf8"));
    const token = conf.api?.token || "";
    check("api token", Boolean(token), token ? "conf.json has api.token" : "missing api.token");
    const response = await fetch("http://127.0.0.1:6806/api/system/version", {
        headers: token ? {Authorization: `Token ${token}`} : {},
        signal: AbortSignal.timeout(5000),
    });
    const version = await response.json();
    check("SiYuan API", response.ok && version.code === 0, `HTTP ${response.status} version=${version.data}`);
} catch (error) {
    check("SiYuan API", false, String(error?.message || error));
}

check("installed bundle", fs.existsSync(path.join(pluginDir, "index.js")), pluginDir);
if (fs.existsSync(path.join(pluginDir, "index.js")) && fs.existsSync(distPath)) {
    const installed = sha256(path.join(pluginDir, "index.js"));
    const dist = sha256(distPath);
    check("installed matches dist", installed === dist, `installed=${installed.slice(0, 12)} dist=${dist.slice(0, 12)}`);
}
try {
    const pluginJson = JSON.parse(fs.readFileSync(path.join(pluginDir, "plugin.json"), "utf8"));
    check("plugin version", pluginJson.version === "0.9.99", pluginJson.version);
} catch (error) {
    check("plugin version", false, String(error?.message || error));
}

try {
    const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    const knowledge = state.knowledge || {};
    const schema = knowledge.schema;
    check("state schema", schema === 3, `schema=${schema}`);
    const violations = Object.values(knowledge.supportLinks || {}).filter(link =>
        !knowledge.nodes?.[link.nodeId] || !knowledge.evidence?.[link.evidenceId]).length;
    check("no dangling supports", violations === 0, `dangling=${violations}`);
    const backups = fs.readdirSync(petalDir).filter(name => name === "state-backup-1" || name === "knowledge-migration-backup-v1");
    check("migration backups", backups.length >= 2, backups.join(","));
} catch (error) {
    check("state readable", false, String(error?.message || error));
}

const installBackups = fs.existsSync(path.join(root, "backup"))
    ? fs.readdirSync(path.join(root, "backup")).filter(name => name.startsWith("install-before-"))
    : [];
check("pre-install backup", installBackups.length > 0, installBackups.join(","));
check("e2e runner", fs.existsSync(path.join(root, "tests", "e2e", "run-e2e.mjs")), "tests/e2e/run-e2e.mjs");
check("annotation fixture", fs.existsSync(path.join(root, "test-fixtures", "knowledge", "annotation-cases.json")),
    "test-fixtures/knowledge/annotation-cases.json");

if (wantBackup) {
    // Snapshot the current (already migrated) state before the authorized e2e run writes test data.
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const dest = path.join(root, "backup", `pre-e2e-${stamp}`);
    const dataDir = path.join(dest, "data");
    fs.mkdirSync(dataDir, {recursive: true});
    const files = fs.readdirSync(petalDir).filter(name => name === "state-v1" || name.startsWith("knowledge-index-")
        || name.startsWith("knowledge-view-v1-") || name === "knowledge-migration-backup-v1" || name.startsWith("state-backup-"));
    for (const name of files) fs.copyFileSync(path.join(petalDir, name), path.join(dataDir, name));
    const stateHash = sha256(statePath);
    fs.writeFileSync(path.join(dest, "MANIFEST.txt"), [
        `backup=${dest}`, `workspace=${workspace}`, `state_sha256=${stateHash}`,
        `installed_index_sha256=${sha256(path.join(pluginDir, "index.js"))}`,
        "restore: stop/disable plugin, copy data/* back to the petal directory, re-enable, verify state hash.",
    ].join("\n"), "utf8");
    check("pre-e2e backup", true, `${dest} (${files.length} files, state=${stateHash.slice(0, 12)})`);
    report.backup = {dir: dest, files: files.length, stateSha256: stateHash};
}

fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`[preflight] ok=${report.ok} checks=${report.checks.length} report=${outPath}`);
for (const item of report.checks) console.log(`[preflight] ${item.ok ? "PASS" : "FAIL"} ${item.name}: ${JSON.stringify(item.detail)}`);
process.exit(report.ok ? 0 : 1);
