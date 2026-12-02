import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const fixturePath = path.resolve(import.meta.dirname, "..", "..", "test-fixtures", "legacy", "knowledge-state-v0.json");
const legacy = () => JSON.parse(fs.readFileSync(fixturePath, "utf8"));

test("knowledge contract declares an explicit schema version", () => {
    assert.equal(knowledge.emptyKnowledgeState().schema, knowledge.KNOWLEDGE_SCHEMA_VERSION);
    assert.match(knowledge.LEGACY_GROUNDED_MEANING, /可定位/);
    assert.match(knowledge.LEGACY_GROUNDED_MEANING, /未代表/);
});

test("legacy migration reports schema upgrade, keeps counts and infers no support", () => {
    const raw = legacy();
    const before = JSON.stringify(raw);
    const {state, report} = knowledge.migrateKnowledgeState(raw);
    assert.equal(report.schemaBefore, 0);
    assert.equal(report.schemaAfter, knowledge.KNOWLEDGE_SCHEMA_VERSION);
    assert.equal(report.legacy, true);
    assert.deepEqual(report.counts, {
        projects: 1, evidence: 2, nodes: 4, edges: 1, supportLinks: 0, candidates: 0, decisions: 0, trails: 0,
        changes: 1, contentBlocks: 1, legacyGroundedNodes: 1,
    });
    // Migration must not misuse old "grounded" or invent semantic support.
    assert.equal(state.nodes["kn-grounded"].status, "grounded");
    assert.deepEqual(state.supportLinks, {});
    assert.equal(knowledge.supportAssessment(state, "kn-grounded"), "unreviewed");
    assert.equal(state.nodes["kn-locked"].locked, true);
    assert.equal(state.nodes["kn-formula"].contentBlocks[0].provenance, "user-transcribed");
    // The caller's object is untouched: previews and migrations are pure.
    assert.equal(JSON.stringify(raw), before);
    assert.equal(JSON.stringify(knowledge.previewKnowledgeMigration(legacy())), JSON.stringify(report));
});

test("normalization repairs malformed legacy fields without deleting content", () => {
    const raw = {
        schema: 0,
        projects: {
            p: {id: "p", name: "项目", attachmentIds: ["pdf-a", "pdf-a", 42], createdAt: 1, updatedAt: 1},
            bad: {id: "bad", name: "无文献", attachmentIds: [], createdAt: 1, updatedAt: 1},
        },
        activeProjectByAttachment: {"pdf-a": "p", "pdf-gone": "deleted-project"},
        evidence: {
            e1: {id: "e1", projectId: "p", origin: "pdf", attachmentId: "pdf-a", page: 2, quote: "Exact quote", createdAt: 1},
            e2: {id: "e2", projectId: "p", origin: "weird-origin", quote: "对话", createdAt: 1},
        },
        supportLinks: {
            s1: {id: "s1", projectId: "p", nodeId: "n1", evidenceId: "e1", stance: "maybe", reviewState: "draft", rationale: "", createdAt: 1, updatedAt: 1},
            s2: {id: "s2", projectId: "p", nodeId: "n1", evidenceId: "e1", stance: "refutes", reviewState: "reviewed", rationale: "理由", createdAt: 1, updatedAt: 1},
        },
        nodes: {
            n1: {id: "n1", projectId: "p", kind: "finding", title: "结论", aliases: ["结论", " 别名 ", "别名", ""],
                body: "正文", status: "grounded", evidenceIds: ["e1", "e1"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1},
        },
        edges: {},
        changes: [],
    };
    const {state, report} = knowledge.migrateKnowledgeState(raw);
    assert.ok(report.repairs.length > 0, "repairs are reported");
    assert.deepEqual(state.projects.p.attachmentIds, ["pdf-a"]);
    assert.equal(Object.keys(state.projects).length, 2, "projects are never deleted by normalization");
    assert.equal(state.activeProjectByAttachment["pdf-gone"], undefined);
    assert.deepEqual(state.nodes.n1.aliases, ["别名"], "aliases dedupe and drop the title duplicate");
    assert.deepEqual(state.nodes.n1.evidenceIds, ["e1"]);
    assert.equal(state.nodes.n1.status, "grounded", "legacy status is preserved rather than upgraded");
    assert.equal(state.evidence.e2.origin, "dialogue", "unknown evidence origin is downgraded conservatively");
    assert.equal(state.supportLinks.s1.stance, "mentions");
    assert.equal(state.supportLinks.s1.reviewState, "unreviewed");
    assert.equal(state.supportLinks.s2.stance, "refutes", "reviewed support is preserved");
    assert.equal(Object.keys(state.evidence).length, 2, "evidence is never dropped");
});

test("audit records may reference deleted projects without becoming integrity errors", () => {
    const state = knowledge.emptyKnowledgeState();
    state.changes.push({id: "kc-old", projectId: "deleted-project", entity: "support", entityId: "s-old",
        actor: "ai", before: null, after: null, reason: "旧项目记录", at: 1});
    assert.deepEqual(knowledge.knowledgeInvariantViolations(state), [],
        "历史记录必须能在项目删除后保留，不能因此阻止写入");
});

test("invariant checks report structural breakage but not semantic uncertainty", () => {
    const state = knowledge.emptyKnowledgeState();
    state.projects.p = {id: "p", name: "项目", description: "", attachmentIds: ["pdf-a"], createdAt: 1, updatedAt: 1};
    state.projects.q = {id: "q", name: "另一项目", description: "", attachmentIds: [], createdAt: 1, updatedAt: 1};
    state.evidence.e1 = {id: "e1", projectId: "p", origin: "pdf", attachmentId: "pdf-a", page: 1,
        fingerprint: "h", quote: "A locatable quote", createdAt: 1};
    state.evidence.e2 = {id: "e2", projectId: "q", origin: "user", quote: "别处", createdAt: 1};
    state.nodes.n1 = {id: "n1", projectId: "p", kind: "finding", title: "结论", body: "正文",
        status: "grounded", evidenceIds: ["e1"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1};
    assert.deepEqual(knowledge.knowledgeInvariantViolations(state), [], "a consistent state has no violations");
    // Unreviewed support is a semantic state, not an integrity error.
    state.supportLinks.s1 = {id: "s1", projectId: "p", nodeId: "n1", evidenceId: "e1",
        stance: "mentions", reviewState: "unreviewed", rationale: "", createdAt: 1, updatedAt: 1};
    assert.deepEqual(knowledge.knowledgeInvariantViolations(state), []);

    state.nodes.n1.evidenceIds.push("missing");
    state.nodes.n1.evidenceIds.push("e2");
    state.edges.bad = {id: "bad", projectId: "p", fromId: "n1", toId: "n1", relation: "supports",
        condition: "", evidenceIds: ["missing"], createdBy: "ai", createdAt: 1, updatedAt: 1};
    state.activeProjectByAttachment["pdf-gone"] = "deleted";
    const codes = knowledge.knowledgeInvariantViolations(state).map(item => item.code);
    for (const expected of ["node-dangling-evidence", "node-cross-project-evidence", "edge-self-loop",
        "edge-dangling-evidence", "mapping-missing-project"]) {
        assert.ok(codes.includes(expected), `missing violation ${expected}`);
    }
});
