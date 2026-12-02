import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {Store} from "../../.test-build/storage.mjs";

// Storage probes local PDF mtimes through the plugin's Node shim; provide it explicitly so the
// file-based assertions do not depend on whichever test happened to run earlier in the process.
globalThis.__pzNodeRequire ??= createRequire(import.meta.url);

function parseData(value) {
    return typeof value === "string" ? JSON.parse(value) : value;
}

function fakePlugin() {
    const data = {};
    return {
        data,
        async loadData(key) {
            return data[key] ?? "";
        },
        async saveData(key, value) {
            data[key] = value;
            return {code: 0};
        },
    };
}

test("Store writes and rotates backup on load", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.books["book-1"] = {
        id: "book-1", title: "Backup marker", authors: [], source: "local",
        createdAt: 1, updatedAt: 1,
    };
    await store.save();
    await store.backupNow();
    assert.ok(plugin.data["state-backup-1"]);
    assert.equal(parseData(plugin.data["state-backup-1"]).books["book-1"].title, "Backup marker");

    const loaded = new Store(plugin);
    await loaded.load();
    assert.equal(loaded.state.books["book-1"].title, "Backup marker");
    assert.equal(loaded.recoveredFromBackup, "");
    assert.ok(plugin.data["state-backup-1"]);
});

test("Store reports rejected saves and keeps the write queue usable", async () => {
    const plugin = fakePlugin();
    const originalSave = plugin.saveData.bind(plugin);
    let attempts = 0;
    plugin.saveData = async (key, value) => {
        attempts += 1;
        if (attempts === 1) return {code: 500};
        if (attempts === 2) throw new Error("disk unavailable");
        return originalSave(key, value);
    };
    const store = new Store(plugin);
    const originalError = console.error;
    console.error = () => {};
    try {
        assert.equal(await store.save(), false);
        assert.equal(await store.save(), false);
        store.state.books["after-failure"] = {id: "after-failure", title: "Persisted", authors: [],
            source: "local", createdAt: 1, updatedAt: 1};
        assert.equal(await store.save(), true);
    } finally {
        console.error = originalError;
    }
    assert.equal(parseData(plugin.data["state-v1"]).books["after-failure"].title, "Persisted");
});

test("Store does not expose a rejected knowledge candidate to live memory", async () => {
    const plugin = fakePlugin();
    plugin.saveData = async () => ({code: 500});
    const store = new Store(plugin);
    const expected = JSON.stringify(store.state.knowledge);
    const candidate = JSON.parse(expected);
    candidate.projects.p = {id: "p", name: "未保存项目", attachmentIds: [], createdAt: 1, updatedAt: 1};
    const originalError = console.error;
    console.error = () => {};
    try {
        assert.equal(await store.saveKnowledgeCandidate(expected, candidate), "failed");
    } finally {
        console.error = originalError;
    }
    assert.equal(JSON.stringify(store.state.knowledge), expected);
    assert.equal(plugin.data["state-v1"], undefined);
});

test("Store commits a saved knowledge candidate without replacing the live state object", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    const live = store.state.knowledge;
    const expected = JSON.stringify(live);
    const candidate = JSON.parse(expected);
    candidate.projects.saved = {id: "saved", name: "已保存项目", attachmentIds: [], createdAt: 1, updatedAt: 1};
    assert.equal(await store.saveKnowledgeCandidate(expected, candidate), "saved");
    assert.equal(store.state.knowledge, live);
    assert.ok(live.projects.saved);
    assert.ok(parseData(plugin.data["state-v1"]).knowledge.projects.saved);
});

test("Store abandons a stale knowledge candidate and repairs the disk snapshot", async () => {
    const plugin = fakePlugin();
    const originalSave = plugin.saveData.bind(plugin);
    let started;
    const writing = new Promise(resolve => { started = resolve; });
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let calls = 0;
    plugin.saveData = async (key, value) => {
        calls++;
        if (calls === 1) {
            started();
            await gate;
        }
        return originalSave(key, value);
    };
    const store = new Store(plugin);
    const expected = JSON.stringify(store.state.knowledge);
    const candidate = JSON.parse(expected);
    candidate.projects.draft = {id: "draft", name: "候选", attachmentIds: [], createdAt: 1, updatedAt: 1};
    const result = store.saveKnowledgeCandidate(expected, candidate);
    await writing;
    store.state.knowledge.projects.external = {id: "external", name: "并发修改", attachmentIds: [], createdAt: 2, updatedAt: 2};
    release();
    assert.equal(await result, "stale");
    assert.ok(store.state.knowledge.projects.external);
    assert.equal(store.state.knowledge.projects.draft, undefined);
    assert.ok(parseData(plugin.data["state-v1"]).knowledge.projects.external);
    assert.equal(parseData(plugin.data["state-v1"]).knowledge.projects.draft, undefined);
});

test("QA project selection persists membership and a new thread together", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.attachments.pdfA = {id: "pdfA", fingerprint: "hash-a"};
    const oldThread = store.qaCreateThread("pdfA");
    oldThread.messages.push({id: "m1", role: "user", text: "旧提问", createdAt: 1});
    const result = await store.saveQaProjectSelection("pdfA", {newProjectName: "研究项目 A"});
    assert.equal(result.status, "saved");
    assert.ok(store.state.knowledge.projects[result.projectId].attachmentIds.includes("pdfA"));
    const next = store.state.qaThreads[store.state.qaActiveThread.pdfA];
    assert.notEqual(next.id, oldThread.id, "a populated conversation is not silently reassigned");
    assert.equal(next.projectId, result.projectId);
    assert.equal(store.state.qaThreads[oldThread.id], oldThread, "existing thread references remain valid");
    assert.equal(store.state.qaThreads[oldThread.id].projectId, undefined);
    const persisted = parseData(plugin.data["state-v1"]);
    assert.equal(persisted.qaThreads[next.id].projectId, result.projectId);
    assert.ok(persisted.knowledge.projects[result.projectId].attachmentIds.includes("pdfA"));
    assert.equal((await store.saveQaProjectSelection("pdfA", {projectId: ""})).status, "saved");
    assert.equal(store.state.qaThreads[next.id].projectId, undefined);
    assert.equal(store.state.knowledge.activeProjectByAttachment.pdfA, undefined);
});

test("QA project selection leaves live knowledge and threads untouched after a rejected write", async () => {
    const plugin = fakePlugin();
    plugin.saveData = async () => ({code: 500});
    const store = new Store(plugin);
    const before = JSON.stringify({knowledge: store.state.knowledge, qaThreads: store.state.qaThreads,
        qaActiveThread: store.state.qaActiveThread});
    assert.equal((await store.saveQaProjectSelection("pdfA", {newProjectName: "未保存项目"})).status, "failed");
    assert.equal(JSON.stringify({knowledge: store.state.knowledge, qaThreads: store.state.qaThreads,
        qaActiveThread: store.state.qaActiveThread}), before);
});

test("QA project selection repairs a concurrent change instead of committing stale state", async () => {
    const plugin = fakePlugin();
    const originalSave = plugin.saveData.bind(plugin);
    let writing;
    const started = new Promise(resolve => { writing = resolve; });
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let calls = 0;
    plugin.saveData = async (key, value) => {
        calls++;
        if (calls === 1) { writing(); await gate; }
        return originalSave(key, value);
    };
    const store = new Store(plugin);
    const result = store.saveQaProjectSelection("pdfA", {newProjectName: "候选项目"});
    await started;
    store.state.knowledge.projects.external = {id: "external", name: "并发项目", attachmentIds: [], createdAt: 1, updatedAt: 1};
    release();
    assert.equal((await result).status, "stale");
    assert.ok(store.state.knowledge.projects.external);
    assert.equal(Object.values(store.state.knowledge.projects).some(item => item.name === "候选项目"), false);
    const persisted = parseData(plugin.data["state-v1"]);
    assert.ok(persisted.knowledge.projects.external);
    assert.equal(Object.values(persisted.knowledge.projects).some(item => item.name === "候选项目"), false);
});

test("PDF highlight and project reading evidence are saved together", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.attachments.pdfA = {id: "pdfA", fingerprint: "hash-a"};
    store.state.knowledge.projects.p = {id: "p", name: "项目", attachmentIds: ["pdfA"], createdAt: 1, updatedAt: 1};
    const thread = store.qaCreateThread("pdfA");
    thread.projectId = "p";
    const annotation = {id: "ann-a", attachmentId: "pdfA", page: 2, text: "A precise reading passage",
        rects: [], color: "yellow", createdAt: 1, updatedAt: 1};
    assert.equal(await store.saveHighlightEvidence(annotation), "saved");
    assert.equal(store.state.annotations[annotation.id], annotation);
    const evidence = Object.values(store.state.knowledge.evidence);
    assert.equal(evidence.length, 1);
    assert.equal(evidence[0].quote, annotation.text);
    assert.equal(evidence[0].projectId, "p");
    const persisted = parseData(plugin.data["state-v1"]);
    assert.equal(persisted.annotations[annotation.id].text, annotation.text);
    assert.equal(Object.values(persisted.knowledge.evidence)[0].quote, annotation.text);
});

test("a rejected PDF highlight does not leave an annotation or memory evidence in RAM", async () => {
    const plugin = fakePlugin();
    plugin.saveData = async () => ({code: 500});
    const store = new Store(plugin);
    store.state.attachments.pdfA = {id: "pdfA", fingerprint: "hash-a"};
    store.state.knowledge.projects.p = {id: "p", name: "项目", attachmentIds: ["pdfA"], createdAt: 1, updatedAt: 1};
    store.state.knowledge.activeProjectByAttachment.pdfA = "p";
    const before = JSON.stringify({annotations: store.state.annotations, knowledge: store.state.knowledge});
    assert.equal(await store.saveHighlightEvidence({id: "ann-rejected", attachmentId: "pdfA", page: 2,
        text: "Uncommitted quote", rects: [], color: "yellow", createdAt: 1, updatedAt: 1}), "failed");
    assert.equal(JSON.stringify({annotations: store.state.annotations, knowledge: store.state.knowledge}), before);
});

test("a concurrent knowledge edit prevents an old highlight snapshot from overwriting it", async () => {
    const plugin = fakePlugin();
    const originalSave = plugin.saveData.bind(plugin);
    let writing;
    const started = new Promise(resolve => { writing = resolve; });
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let calls = 0;
    plugin.saveData = async (key, value) => {
        calls++;
        if (calls === 1) { writing(); await gate; }
        return originalSave(key, value);
    };
    const store = new Store(plugin);
    const pending = store.saveHighlightEvidence({id: "ann-stale", attachmentId: "pdfA", page: 1,
        text: "Stale highlight", rects: [], color: "yellow", createdAt: 1, updatedAt: 1});
    await started;
    store.state.knowledge.projects.external = {id: "external", name: "并发编辑", attachmentIds: [], createdAt: 1, updatedAt: 1};
    release();
    assert.equal(await pending, "stale");
    assert.equal(store.state.annotations["ann-stale"], undefined);
    assert.ok(parseData(plugin.data["state-v1"]).knowledge.projects.external);
    assert.equal(parseData(plugin.data["state-v1"]).annotations["ann-stale"], undefined);
});

test("Store recovers a corrupted primary state from backup-1", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.books["book-recover"] = {
        id: "book-recover", title: "Recovered book", authors: [], source: "local",
        createdAt: 1, updatedAt: 1,
    };
    await store.save();
    await store.backupNow();

    plugin.data["state-v1"] = "{ this is not valid json";
    const recovered = new Store(plugin);
    await recovered.load();

    assert.equal(recovered.recoveredFromBackup, "state-backup-1");
    assert.equal(recovered.state.books["book-recover"].title, "Recovered book");
    const written = parseData(plugin.data["state-v1"]);
    assert.equal(written.books["book-recover"].title, "Recovered book");
});

test("Store recovers matrix state from the migration backup", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.matrixProjects = [{
        id: "mx-recover", name: "Recovered matrix", collectionKeys: [], columns: [], rows: [],
        views: [], schemaVersion: 1, schemaReviewed: true, createdAt: 1, updatedAt: 1,
    }];
    await store.save();
    await store.backupNow();
    plugin.data["state-v1"] = "not json";
    plugin.data["matrix-migration-backup-v1"] = plugin.data["state-backup-1"];
    delete plugin.data["state-backup-1"];
    delete plugin.data["state-backup-2"];

    const recovered = new Store(plugin);
    await recovered.load();

    assert.equal(recovered.recoveredFromBackup, "matrix-migration-backup-v1");
    assert.equal(recovered.state.matrixProjects[0].name, "Recovered matrix");
});

test("Store falls back to defaults when primary and backups are unusable", async () => {
    const plugin = fakePlugin();
    plugin.data["state-v1"] = "not json";
    plugin.data["state-backup-1"] = "also not json";
    plugin.data["state-backup-2"] = "{broken";
    const store = new Store(plugin);
    await store.load();
    assert.deepEqual(store.state.books, {});
    assert.equal(store.recoveredFromBackup, "");
});

test("Store refuses to persist knowledge that introduces structural breakage", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.knowledge.projects.p = {id: "p", name: "项目", description: "", attachmentIds: [], createdAt: 1, updatedAt: 1};
    store.state.knowledge.nodes.n = {id: "n", projectId: "p", kind: "concept", title: "节点", body: "正文",
        status: "provisional", evidenceIds: ["not-there"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1};
    const originalError = console.error;
    console.error = () => {};
    let saved;
    try {
        saved = await store.save();
    } finally {
        console.error = originalError;
    }
    assert.equal(saved, false, "an introducing violation makes the write fail loudly");
    assert.equal(plugin.data["state-v1"], undefined, "nothing invalid reaches the disk");
});


test("loading downgrades reviews whose PDF fingerprint changed but keeps the evidence", async () => {
    const plugin = fakePlugin();
    const knowledgeState = {
        schema: 1,
        projects: {p: {id: "p", name: "项目", description: "", attachmentIds: ["pdf-a"], createdAt: 1, updatedAt: 1}},
        activeProjectByAttachment: {},
        evidence: {e1: {id: "e1", projectId: "p", origin: "pdf", attachmentId: "pdf-a", page: 2,
            fingerprint: "hash-old", quote: "A locatable quote", createdAt: 1}},
        supportLinks: {s1: {id: "s1", projectId: "p", nodeId: "n1", evidenceId: "e1", stance: "supports",
            reviewState: "reviewed", rationale: "支持", reviewedBy: "user", createdAt: 1, updatedAt: 1}},
        maintenanceCandidates: {},
        nodes: {n1: {id: "n1", projectId: "p", kind: "finding", title: "结论", body: "正文", status: "grounded",
            evidenceIds: ["e1"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1,
            contentBlocks: [{id: "kf1", kind: "formula", latex: "x^2", variables: "x", conditions: "",
                sourceEvidenceId: "e1", provenance: "user-transcribed", createdAt: 1, updatedAt: 1}]}},
        edges: {ed1: {id: "ed1", projectId: "p", fromId: "n1", toId: "n1", relation: "supports", condition: "",
            evidenceIds: ["e1"], validation: "reviewed", createdBy: "user", createdAt: 1, updatedAt: 1}},
        changes: [],
    };
    plugin.data["state-v1"] = {version: 6, knowledge: knowledgeState, attachments: {
        "pdf-a": {id: "pdf-a", path: "", fingerprint: "hash-new", mtimeMs: 0}},
        books: {}, annotations: {}, qaThreads: {}, qaActiveThread: {}};
    const store = new Store(plugin);
    await store.load();
    assert.equal(store.state.knowledge.supportLinks.s1.reviewState, "unreviewed");
    assert.equal(store.state.knowledge.supportLinks.s1.rationale, "支持");
    assert.equal(store.state.knowledge.edges.ed1.validation, "candidate");
    assert.ok(store.state.knowledge.nodes.n1.contentBlocks[0].needsReview);
    assert.equal(Object.keys(store.state.knowledge.evidence).length, 1, "the evidence itself is kept");
    const disk = parseData(plugin.data["state-v1"]);
    assert.equal(disk.knowledge.supportLinks.s1.reviewState, "unreviewed", "the downgrade is persisted");
    assert.ok(disk.knowledge.changes.some(change => change.entity === "support" && change.before?.reviewState === "reviewed"));
});

test("loading retires dangling support links into the audit log", async () => {
    const plugin = fakePlugin();
    const knowledgeState = {
        schema: 1,
        projects: {p: {id: "p", name: "项目", description: "", attachmentIds: [], createdAt: 1, updatedAt: 1}},
        activeProjectByAttachment: {},
        evidence: {},
        supportLinks: {gone: {id: "gone", projectId: "p", nodeId: "kn-gone", evidenceId: "ke-gone",
            stance: "refutes", reviewState: "reviewed", rationale: "曾经的判断", reviewedBy: "user", createdAt: 1, updatedAt: 1}},
        maintenanceCandidates: {},
        nodes: {},
        edges: {},
        changes: [],
    };
    plugin.data["state-v1"] = {version: 6, knowledge: knowledgeState, books: {}, attachments: {},
        annotations: {}, qaThreads: {}, qaActiveThread: {}};
    const store = new Store(plugin);
    await store.load();
    assert.equal(store.state.knowledge.supportLinks.gone, undefined);
    const change = store.state.knowledge.changes.find(item => item.entityId === "gone");
    assert.ok(change, "the review record survives in the audit log");
    assert.equal(change.before.rationale, "曾经的判断");
    assert.equal(change.after, null);
});

test("project PDF index is separate from main state and invalidates when PDF changes", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.attachments["pdf-1"] = {id: "pdf-1", path: "", fingerprint: "hash-a", fileName: "paper.pdf"};
    const index = {version: 1, attachmentId: "pdf-1", fingerprint: "hash-a", mtimeMs: 0,
        builtAt: 1, pages: [{page: 1, text: "The paper reports a sensor method."}]};
    await store.savePdfKnowledgeIndex(index);
    assert.ok(plugin.data["knowledge-index-pdf-1"]);
    assert.equal(plugin.data["state-v1"], undefined);
    assert.equal((await store.loadPdfKnowledgeIndex("pdf-1")).pages[0].text, index.pages[0].text);
    store.state.attachments["pdf-1"].fingerprint = "hash-b";
    assert.equal(await store.loadPdfKnowledgeIndex("pdf-1"), null);
});

test("legacy knowledge is backed up before migration and keeps its data", async () => {
    const plugin = fakePlugin();
    const legacyKnowledge = JSON.parse(fs.readFileSync(
        path.resolve("test-fixtures", "legacy", "knowledge-state-v0.json"), "utf8"));
    plugin.data["state-v1"] = {version: 6, knowledge: legacyKnowledge, books: {}, attachments: {},
        annotations: {}, qaThreads: {}, qaActiveThread: {}};
    const store = new Store(plugin);
    await store.load();
    const backup = parseData(plugin.data["knowledge-migration-backup-v1"]);
    assert.ok(backup, "the exact pre-migration knowledge snapshot is kept");
    assert.equal(backup.schema, undefined, "backup keeps the legacy shape untouched");
    assert.equal(Object.keys(backup.nodes).length, 4);
    assert.equal(store.state.knowledge.schema, 3, "the live state is migrated to the current schema");
    assert.equal(Object.keys(store.state.knowledge.nodes).length, 4, "migration does not drop nodes");
    assert.equal(store.state.knowledge.nodes["kn-locked"].locked, true);
    assert.ok(store.knowledgeMigration?.legacy, "the migration report records the legacy upgrade");

    // A second load must not overwrite the original pre-migration copy.
    backup.marker = "first";
    plugin.data["knowledge-migration-backup-v1"] = backup;
    await new Store(plugin).load();
    assert.equal(parseData(plugin.data["knowledge-migration-backup-v1"]).marker, "first");
});

test("a candidate that introduces dangling references is rejected without switching", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.knowledge.projects.p = {id: "p", name: "项目", description: "", attachmentIds: [], createdAt: 1, updatedAt: 1};
    store.state.knowledge.evidence.e = {id: "e", projectId: "p", origin: "user", quote: "原话", createdAt: 1};
    store.state.knowledge.nodes.n = {id: "n", projectId: "p", kind: "concept", title: "节点", body: "正文",
        status: "provisional", evidenceIds: ["e"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1};
    const expected = JSON.stringify(store.state.knowledge);
    const candidate = JSON.parse(expected);
    candidate.edges.bad = {id: "bad", projectId: "p", fromId: "n", toId: "ghost", relation: "supports",
        condition: "", evidenceIds: ["e"], createdBy: "user", createdAt: 1, updatedAt: 1};
    const originalError = console.error;
    console.error = () => {};
    try {
        assert.equal(await store.saveKnowledgeCandidate(expected, candidate), "invalid");
    } finally {
        console.error = originalError;
    }
    assert.equal(JSON.stringify(store.state.knowledge), expected, "live memory is untouched");
    assert.equal(plugin.data["state-v1"], undefined, "nothing invalid reaches the disk");
});

test("pre-existing legacy violations do not block unrelated edits", async () => {
    const plugin = fakePlugin();
    plugin.data["state-v1"] = {
        version: 6,
        knowledge: {
            schema: 1,
            projects: {p: {id: "p", name: "项目", description: "", attachmentIds: [], createdAt: 1, updatedAt: 1}},
            activeProjectByAttachment: {},
            evidence: {},
            supportLinks: {},
            maintenanceCandidates: {},
            nodes: {n: {id: "n", projectId: "p", kind: "concept", title: "节点", body: "正文",
                status: "provisional", evidenceIds: ["already-missing"], locked: false, createdBy: "user",
                createdAt: 1, updatedAt: 1}},
            edges: {},
            changes: [],
        },
        books: {}, attachments: {}, annotations: {}, qaThreads: {}, qaActiveThread: {},
    };
    const store = new Store(plugin);
    await store.load();
    const expected = JSON.stringify(store.state.knowledge);
    const candidate = JSON.parse(expected);
    candidate.projects.second = {id: "second", name: "第二项目", description: "", attachmentIds: [], createdAt: 2, updatedAt: 2};
    assert.equal(await store.saveKnowledgeCandidate(expected, candidate), "saved",
        "legacy debt recorded at load time is not re-reported as a new violation");
    assert.ok(store.state.knowledge.projects.second);
});

test("knowledge view state is stored separately and drops stale node references", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.knowledge.projects.p = {id: "p", name: "项目", description: "", attachmentIds: [], createdAt: 1, updatedAt: 1};
    store.state.knowledge.nodes.n = {id: "n", projectId: "p", kind: "concept", title: "节点", body: "正文",
        status: "provisional", evidenceIds: [], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1};
    const beforeState = JSON.stringify(store.state.knowledge);
    await store.saveKnowledgeView("p", {version: 1, mode: "compare", focusNodeId: "n", selectedNodeId: "missing",
        search: "DBA", showAll: false, box: {x: 0, y: 0, width: 900, height: 600}, updatedAt: 10});
    assert.equal(JSON.stringify(store.state.knowledge), beforeState, "view state never mutates knowledge");
    assert.equal(plugin.data["state-v1"], undefined, "view state does not rewrite the main state");
    assert.ok(plugin.data["knowledge-view-v1-p"]);
    const loaded = await store.loadKnowledgeView("p");
    assert.equal(loaded.mode, "compare");
    assert.equal(loaded.focusNodeId, "n");
    assert.equal(loaded.selectedNodeId, undefined, "a deleted node is not restored");
    assert.equal(loaded.search, "DBA");
    assert.deepEqual(loaded.box, {x: 0, y: 0, width: 900, height: 600});
    assert.equal(await store.loadKnowledgeView("missing-project"), null);
});

test("switching the active QA thread persists the derived project mapping transactionally", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.attachments["pdf-1"] = {id: "pdf-1", fingerprint: "hash", path: ""};
    store.state.knowledge.projects.p = {id: "p", name: "项目", description: "", attachmentIds: ["pdf-1"], createdAt: 1, updatedAt: 1};
    const first = store.qaCreateThread("pdf-1");
    const second = store.qaCreateThread("pdf-1");
    second.projectId = "p";
    assert.equal(await store.saveActiveQaThread("pdf-1", second.id), true);
    assert.equal(store.state.qaActiveThread["pdf-1"], second.id);
    assert.equal(store.state.knowledge.activeProjectByAttachment["pdf-1"], "p");
    const persisted = parseData(plugin.data["state-v1"]);
    assert.equal(persisted.qaActiveThread["pdf-1"], second.id);
    assert.equal(persisted.knowledge.activeProjectByAttachment["pdf-1"], "p");
    // Switching to a thread without a project removes the mapping, not leaves a stale one.
    assert.equal(await store.saveActiveQaThread("pdf-1", first.id), true);
    assert.equal(store.state.knowledge.activeProjectByAttachment["pdf-1"], undefined);
    assert.equal(await store.saveActiveQaThread("pdf-1", "missing-thread"), false);
    assert.equal(await store.saveActiveQaThread("other-pdf", second.id), false);
});

test("a rejected active-thread switch leaves both memory and disk untouched", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    store.state.attachments["pdf-1"] = {id: "pdf-1", fingerprint: "hash", path: ""};
    const thread = store.qaCreateThread("pdf-1");
    const before = JSON.stringify({qaActiveThread: store.state.qaActiveThread, knowledge: store.state.knowledge});
    plugin.saveData = async () => ({code: 500});
    const originalError = console.error;
    console.error = () => {};
    try {
        assert.equal(await store.saveActiveQaThread("pdf-1", thread.id), false);
    } finally {
        console.error = originalError;
    }
    assert.equal(JSON.stringify({qaActiveThread: store.state.qaActiveThread, knowledge: store.state.knowledge}), before);
    assert.equal(plugin.data["state-v1"], undefined);
});

test("page-level audit downgrades a quote that no longer exists on its page", async () => {
    const plugin = fakePlugin();
    const quote = "The bending deformation is localized near the anode layer.";
    plugin.data["state-v1"] = {
        version: 6,
        knowledge: {
            schema: 3,
            projects: {p: {id: "p", name: "项目", description: "", attachmentIds: ["pdf-a"], createdAt: 1, updatedAt: 1}},
            activeProjectByAttachment: {"pdf-a": "p"},
            evidence: {e: {id: "e", projectId: "p", origin: "pdf", attachmentId: "pdf-a", page: 2,
                fingerprint: "hash-a", quote, createdAt: 1}},
            supportLinks: {s: {id: "s", projectId: "p", nodeId: "n", evidenceId: "e", stance: "supports",
                reviewState: "reviewed", rationale: "原文明确报告", createdAt: 1, updatedAt: 1}},
            maintenanceCandidates: {}, decisions: {}, trails: {},
            nodes: {n: {id: "n", projectId: "p", kind: "finding", title: "结论", body: "正文",
                status: "grounded", evidenceIds: ["e"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1}},
            edges: {}, changes: [],
        },
        attachments: {"pdf-a": {id: "pdf-a", fingerprint: "hash-a", path: ""}},
        books: {}, annotations: {}, qaThreads: {}, qaActiveThread: {},
    };
    plugin.data["knowledge-index-pdf-a"] = {version: 1, attachmentId: "pdf-a", fingerprint: "hash-a",
        mtimeMs: 0, builtAt: 1, pages: [{page: 1, text: "Cover page."}, {page: 2, text: "This page now contains unrelated discussion."}]};
    const store = new Store(plugin);
    await store.load();
    assert.equal(store.state.knowledge.supportLinks.s.reviewState, "unreviewed",
        "a quote that vanished from its page loses its reviewed force");
    assert.equal(store.state.knowledge.evidence.e.quote.length > 0, true, "the original quote is retained");
    assert.ok(store.state.knowledge.changes.some(change => /PDF 来源已变化/.test(change.reason)));
});

test("page-level audit keeps a quote that still exists despite whitespace differences", async () => {
    const plugin = fakePlugin();
    const quote = "The bending deformation is localized near the anode layer.";
    plugin.data["state-v1"] = {
        version: 6,
        knowledge: {
            schema: 3,
            projects: {p: {id: "p", name: "项目", description: "", attachmentIds: ["pdf-a"], createdAt: 1, updatedAt: 1}},
            activeProjectByAttachment: {"pdf-a": "p"},
            evidence: {e: {id: "e", projectId: "p", origin: "pdf", attachmentId: "pdf-a", page: 2,
                fingerprint: "hash-a", quote, createdAt: 1}},
            supportLinks: {s: {id: "s", projectId: "p", nodeId: "n", evidenceId: "e", stance: "supports",
                reviewState: "reviewed", rationale: "原文明确报告", createdAt: 1, updatedAt: 1}},
            maintenanceCandidates: {}, decisions: {}, trails: {},
            nodes: {n: {id: "n", projectId: "p", kind: "finding", title: "结论", body: "正文",
                status: "grounded", evidenceIds: ["e"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1}},
            edges: {}, changes: [],
        },
        attachments: {"pdf-a": {id: "pdf-a", fingerprint: "hash-a", path: ""}},
        books: {}, annotations: {}, qaThreads: {}, qaActiveThread: {},
    };
    plugin.data["knowledge-index-pdf-a"] = {version: 1, attachmentId: "pdf-a", fingerprint: "hash-a",
        mtimeMs: 0, builtAt: 1, pages: [{page: 1, text: "Cover page."}, {page: 2, text: "The  bending   deformation is localized near the anode layer."}]};
    const store = new Store(plugin);
    await store.load();
    assert.equal(store.state.knowledge.supportLinks.s.reviewState, "reviewed");
    await store.auditKnowledgeFreshness();
    assert.equal(store.state.knowledge.supportLinks.s.reviewState, "reviewed");
});

test("page-level audit treats a removed page as stale", async () => {
    const plugin = fakePlugin();
    plugin.data["state-v1"] = {
        version: 6,
        knowledge: {
            schema: 3,
            projects: {p: {id: "p", name: "项目", description: "", attachmentIds: ["pdf-a"], createdAt: 1, updatedAt: 1}},
            activeProjectByAttachment: {"pdf-a": "p"},
            evidence: {e: {id: "e", projectId: "p", origin: "pdf", attachmentId: "pdf-a", page: 9,
                fingerprint: "hash-a", quote: "A quote that used to be on page nine.", createdAt: 1}},
            supportLinks: {s: {id: "s", projectId: "p", nodeId: "n", evidenceId: "e", stance: "supports",
                reviewState: "reviewed", rationale: "原文明确报告", createdAt: 1, updatedAt: 1}},
            maintenanceCandidates: {}, decisions: {}, trails: {},
            nodes: {n: {id: "n", projectId: "p", kind: "finding", title: "结论", body: "正文",
                status: "grounded", evidenceIds: ["e"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1}},
            edges: {}, changes: [],
        },
        attachments: {"pdf-a": {id: "pdf-a", fingerprint: "hash-a", path: ""}},
        books: {}, annotations: {}, qaThreads: {}, qaActiveThread: {},
    };
    plugin.data["knowledge-index-pdf-a"] = {version: 1, attachmentId: "pdf-a", fingerprint: "hash-a",
        mtimeMs: 0, builtAt: 1, pages: [{page: 1, text: "Cover page."}, {page: 2, text: "Page two text only."}]};
    const store = new Store(plugin);
    await store.load();
    assert.equal(store.state.knowledge.supportLinks.s.reviewState, "unreviewed");
});

test("project memory fingerprint lookup excludes a local PDF whose mtime changed", async () => {
    const plugin = fakePlugin();
    const store = new Store(plugin);
    const filePath = path.resolve("test-fixtures", "sample-paper.pdf");
    const actualMtime = fs.statSync(filePath).mtimeMs;
    store.state.attachments["pdf-1"] = {id: "pdf-1", path: filePath, fingerprint: "hash-a", mtimeMs: actualMtime};
    assert.deepEqual(await store.knowledgeFingerprints(["pdf-1"]), {"pdf-1": "hash-a"});
    store.state.attachments["pdf-1"].mtimeMs = actualMtime - 1000;
    assert.deepEqual(await store.knowledgeFingerprints(["pdf-1"]), {});
});

test("switching QA threads switches the active research project for future reading events", () => {
    const store = new Store(fakePlugin());
    store.state.attachments["pdf-1"] = {id: "pdf-1", fingerprint: "hash", path: ""};
    store.state.knowledge.projects.a = {id: "a", name: "A", attachmentIds: ["pdf-1"]};
    store.state.knowledge.projects.b = {id: "b", name: "B", attachmentIds: ["pdf-1"]};
    const a = store.qaCreateThread("pdf-1"); a.projectId = "a";
    const b = store.qaCreateThread("pdf-1"); b.projectId = "b";
    store.setActiveQaThread("pdf-1", a.id);
    assert.equal(store.state.knowledge.activeProjectByAttachment["pdf-1"], "a");
    store.setActiveQaThread("pdf-1", b.id);
    assert.equal(store.state.knowledge.activeProjectByAttachment["pdf-1"], "b");
    b.projectId = undefined;
    store.setActiveQaThread("pdf-1", b.id);
    assert.equal(store.state.knowledge.activeProjectByAttachment["pdf-1"], undefined);
});
