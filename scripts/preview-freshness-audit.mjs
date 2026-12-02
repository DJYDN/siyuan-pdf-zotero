#!/usr/bin/env node
/**
 * Read-only preview of the T06 page-level audit on a real SiYuan workspace copy.
 *
 * It loads the live `state-v1` and `knowledge-index-*` files through an in-memory plugin shim:
 * every write (migration backup, downgrades, repairs) is captured in memory and never touches disk.
 * Output answers "which existing reviews would be downgraded if the new build were installed?".
 */
import fs from "node:fs";
import path from "node:path";

const workspace = process.argv.find(item => item.startsWith("--workspace="))?.slice("--workspace=".length)
    || "C:/Users/Asus/SiYuan/Dataset";
const dataDir = path.join(workspace, "data", "storage", "petal", "siyuan-pdf-zotero");
const statePath = path.join(dataDir, "state-v1");
const outPath = path.join(process.cwd(), "docs", "freshness-audit-preview-2026-11-29.json");
if (!fs.existsSync(statePath)) {
    console.error(`[preview] missing ${statePath}`);
    process.exit(2);
}
for (const file of ["storage", "qa-knowledge"]) {
    const built = path.join(process.cwd(), ".test-build", `${file}.mjs`);
    if (!fs.existsSync(built)) {
        console.error(`[preview] missing ${built}; run: node scripts/build-tests.mjs`);
        process.exit(2);
    }
}
const {Store} = await import(new URL(`file://${path.join(process.cwd(), ".test-build", "storage.mjs").replace(/\\/g, "/")}`));
const knowledge = await import(new URL(`file://${path.join(process.cwd(), ".test-build", "qa-knowledge.mjs").replace(/\\/g, "/")}`));

const rawState = JSON.parse(fs.readFileSync(statePath, "utf8"));
const files = new Map(fs.readdirSync(dataDir).map(name => [name, path.join(dataDir, name)]));
const memory = {};
const writes = [];
const plugin = {
    async loadData(key) {
        if (key === "state-v1") return JSON.parse(JSON.stringify(rawState));
        const file = files.get(key);
        if (!file) return "";
        try {
            return JSON.parse(fs.readFileSync(file, "utf8"));
        } catch {
            return "";
        }
    },
    async saveData(key, value) {
        writes.push(key);
        memory[key] = value;
        return {code: 0};
    },
};
const before = knowledge.migrateKnowledgeState(rawState.knowledge);
const store = new Store(plugin);
await store.load();
const after = store.state.knowledge;

const compact = value => String(value || "").normalize("NFKC").replace(/\s+/g, "").toLocaleLowerCase();
const attachmentIds = [...new Set(Object.values(after.evidence)
    .filter(item => item.origin === "pdf" && item.attachmentId)
    .map(item => item.attachmentId))];
const current = await store.knowledgeFingerprints(attachmentIds);
const checked = Object.values(after.evidence).filter(item => item.origin === "pdf" && item.attachmentId
    && item.fingerprint && current[item.attachmentId] === item.fingerprint && compact(item.quote).length >= 12);
const staleIds = await store.staleEvidenceByQuote(current);
const changed = after.changes.slice(before.report.counts.changes);
const byReason = {};
for (const change of changed) byReason[change.reason] = (byReason[change.reason] || 0) + 1;
const details = staleIds.map(id => {
    const evidence = after.evidence[id];
    return {
        evidenceId: id,
        attachmentId: evidence?.attachmentId || "",
        page: evidence?.page ?? null,
        quote: String(evidence?.quote || "").slice(0, 120),
        nodeTitles: Object.values(after.nodes).filter(node => (node.evidenceIds || []).includes(id)).map(node => node.title).slice(0, 3),
    };
});
const report = {
    generatedAt: new Date().toISOString(),
    workspace,
    readOnly: true,
    indexFiles: [...files.keys()].filter(name => name.startsWith("knowledge-index-")).length,
    counts: {
        evidence: Object.keys(after.evidence).length,
        pdfEvidenceChecked: checked.length,
        staleEvidence: staleIds.length,
        supportLinks: Object.keys(after.supportLinks).length,
        nodes: Object.keys(after.nodes).length,
        beforeChanges: before.report.counts.changes,
        newChanges: changed.length,
        memoryWrites: writes.length,
    },
    downgradeReasons: byReason,
    staleDetails: details.slice(0, 40),
    violations: {
        before: before.report.violations.length,
        after: knowledge.knowledgeInvariantViolations(after).length,
    },
};
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`[preview] read-only; in-memory writes=${writes.length} (no disk writes)`);
console.log(`[preview] pdf evidence checked=${checked.length}, stale=${staleIds.length}, new audit changes=${changed.length}`);
console.log(`[preview] reasons=${JSON.stringify(byReason)}`);
console.log(`[preview] report: ${outPath}`);
