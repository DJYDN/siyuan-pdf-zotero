import test from "node:test";
import assert from "node:assert/strict";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");

function baseState() {
    const state = knowledge.emptyKnowledgeState();
    state.projects.p = {id: "p", name: "项目", description: "", attachmentIds: ["pdf-a"], createdAt: 1, updatedAt: 1};
    state.evidence.e1 = {id: "e1", projectId: "p", origin: "pdf", attachmentId: "pdf-a", page: 2,
        fingerprint: "hash-old", quote: "A locatable quote", createdAt: 1};
    state.evidence.e2 = {id: "e2", projectId: "p", origin: "user", quote: "用户原话", createdAt: 1};
    state.nodes.n1 = {id: "n1", projectId: "p", kind: "finding", title: "结论", body: "正文",
        status: "grounded", evidenceIds: ["e1", "e2"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1};
    state.supportLinks.s1 = {id: "s1", projectId: "p", nodeId: "n1", evidenceId: "e1", stance: "supports",
        reviewState: "reviewed", rationale: "支持", reviewedBy: "user", createdAt: 1, updatedAt: 1};
    return state;
}

test("evidence freshness distinguishes current, stale, unverified and user evidence", () => {
    const state = baseState();
    assert.equal(knowledge.evidenceFreshness(state, state.evidence.e1, {fingerprints: {"pdf-a": "hash-old"}}), "current");
    assert.equal(knowledge.evidenceFreshness(state, state.evidence.e1, {fingerprints: {"pdf-a": "hash-new"}}), "stale");
    assert.equal(knowledge.evidenceFreshness(state, state.evidence.e1, {staleAttachmentIds: ["pdf-a"], fingerprints: {"pdf-a": "hash-old"}}), "stale");
    assert.equal(knowledge.evidenceFreshness(state, state.evidence.e1, {}), "unverified");
    assert.equal(knowledge.evidenceFreshness(state, state.evidence.e2), "user");
    state.projects.p.attachmentIds = ["pdf-b"];
    assert.equal(knowledge.evidenceFreshness(state, state.evidence.e1, {fingerprints: {"pdf-a": "hash-old"}}), "stale",
        "a PDF removed from the project makes its evidence stale");
});

test("forced stale evidence downgrades its reviewed support without deleting it", () => {
    const state = baseState();
    const audit = knowledge.downgradeStaleKnowledge(state, {fingerprints: {"pdf-a": "hash-old"},
        staleEvidenceIds: ["e1"]});
    assert.equal(audit.staleEvidence, 1);
    assert.equal(audit.downgradedSupports, 1);
    assert.equal(state.supportLinks.s1.reviewState, "unreviewed");
    assert.equal(state.evidence.e1.quote.length > 0, true, "the quote is retained");
});

test("stale sources downgrade reviews without deleting evidence or review history", () => {
    const state = baseState();
    state.edges.ed1 = {id: "ed1", projectId: "p", fromId: "n1", toId: "n1", relation: "supports",
        condition: "", evidenceIds: ["e1"], validation: "reviewed", reviewNote: "已核验", createdBy: "user",
        createdAt: 1, updatedAt: 1};
    state.nodes.n1.contentBlocks = [{id: "kf1", kind: "formula", latex: "x^2", variables: "x", conditions: "",
        sourceEvidenceId: "e1", provenance: "user-transcribed", createdAt: 1, updatedAt: 1}];
    const beforeEvidence = JSON.stringify(state.evidence);
    const audit = knowledge.downgradeStaleKnowledge(state, {fingerprints: {"pdf-a": "hash-new"}});
    assert.equal(audit.staleEvidence, 1);
    assert.equal(audit.downgradedSupports, 1);
    assert.equal(audit.downgradedEdges, 1);
    assert.equal(audit.flaggedFormulas, 1);
    assert.equal(state.supportLinks.s1.reviewState, "unreviewed");
    assert.equal(state.supportLinks.s1.rationale, "支持", "the review reason is kept");
    assert.equal(state.edges.ed1.validation, "candidate");
    assert.ok(state.nodes.n1.contentBlocks[0].needsReview);
    assert.equal(JSON.stringify(state.evidence), beforeEvidence, "evidence and quotes are never deleted");
    assert.equal(knowledge.supportAssessment(state, "n1"), "unreviewed");
    // Every automatic downgrade is auditable and keeps the previous reviewed payload.
    const supportChange = state.changes.find(change => change.entity === "support");
    assert.ok(supportChange, "support downgrade is recorded");
    assert.equal(supportChange.before.reviewState, "reviewed");
    assert.equal(supportChange.after.reviewState, "unreviewed");
    assert.ok(state.changes.some(change => change.entity === "edge"));
    assert.ok(state.changes.some(change => change.entity === "node" && /公式/.test(change.reason)));
});

test("dangling support links are retired into the audit log instead of vanishing", () => {
    const state = baseState();
    state.supportLinks.dangling = {id: "dangling", projectId: "p", nodeId: "kn-gone", evidenceId: "ke-gone",
        stance: "refutes", reviewState: "reviewed", rationale: "曾经的判断", reviewedBy: "user", createdAt: 1, updatedAt: 1};
    const audit = knowledge.downgradeStaleKnowledge(state, {fingerprints: {"pdf-a": "hash-old"}});
    assert.equal(audit.retiredDanglingLinks, 1);
    assert.equal(state.supportLinks.dangling, undefined);
    const change = state.changes.find(item => item.entityId === "dangling");
    assert.ok(change, "the retired link leaves an audit record");
    assert.equal(change.before.reviewState, "reviewed");
    assert.equal(change.before.rationale, "曾经的判断");
    assert.equal(change.after, null);
    // The valid reviewed link stays reviewed when its source is still current.
    assert.equal(state.supportLinks.s1.reviewState, "reviewed");
    assert.equal(Object.keys(state.evidence).length, 2);
});

test("current sources are left untouched by the freshness downgrade", () => {
    const state = baseState();
    const before = JSON.stringify(state);
    const audit = knowledge.downgradeStaleKnowledge(state, {fingerprints: {"pdf-a": "hash-old"}});
    assert.equal(audit.downgradedSupports + audit.downgradedEdges + audit.flaggedFormulas + audit.retiredDanglingLinks, 0);
    assert.equal(JSON.stringify(state), before);
});
