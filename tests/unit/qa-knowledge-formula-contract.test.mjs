import test from "node:test";
import assert from "node:assert/strict";

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const ai = await import("../../.test-build/qa-knowledge-ai.mjs");

function fixture() {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "公式契约");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 5, fingerprint: "hash-a", quote: "cos(theta) = cos(theta_0) + CV^2/(2*gamma)"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept",
        title: "电润湿模型", body: "接触角满足 \u0024\u0024\\cos\\theta=\\cos\\theta_0+\\frac{CV^2}{2\\gamma}\u0024\u0024 的关系。",
        evidenceIds: [source.id], actor: "user", reason: "初始"});
    return {state, project, source, node};
}

test("formula blocks carry units and start as user-transcribed", () => {
    const {state, source, node} = fixture();
    const block = knowledge.addKnowledgeFormula(state, node.id, {latex: "\\cos\\theta=\\cos\\theta_0+CV^2/(2\\gamma)",
        variables: "C 单位面积电容，V 电压", units: "C: F/m^2; V: V", conditions: "接触角饱和前",
        sourceEvidenceId: source.id});
    assert.ok(block);
    assert.equal(block.units, "C: F/m^2; V: V");
    assert.equal(block.verification, "user-transcribed");
    assert.equal(block.sourceEvidenceId, source.id);
    assert.equal(block.provenance, "user-transcribed");
});

test("only an explicit human check can mark a formula as matching the original equation", () => {
    const {state, source, node} = fixture();
    const withoutSource = knowledge.addKnowledgeFormula(state, node.id, {latex: "x^2", variables: "x"});
    assert.equal(knowledge.verifyKnowledgeFormula(state, node.id, withoutSource.id), null,
        "a transcription without a located passage cannot be verified");
    const withSource = knowledge.addKnowledgeFormula(state, node.id, {latex: "y^2", variables: "y",
        sourceEvidenceId: source.id});
    const verified = knowledge.verifyKnowledgeFormula(state, node.id, withSource.id);
    assert.ok(verified);
    assert.equal(verified.verification, "source-verified");
    assert.ok(verified.verifiedAt);
    assert.ok(state.changes.some(change => change.reason === "人工核验公式与原文摘录"));
});

test("editing a verified formula resets the verification claim", () => {
    const {state, source, node} = fixture();
    const block = knowledge.addKnowledgeFormula(state, node.id, {latex: "a^2", variables: "a",
        sourceEvidenceId: source.id});
    knowledge.verifyKnowledgeFormula(state, node.id, block.id);
    const edited = knowledge.editKnowledgeFormula(state, node.id, block.id, {latex: "b^2", variables: "b",
        units: "b: m", sourceEvidenceId: source.id});
    assert.ok(edited);
    assert.equal(edited.verification, "user-transcribed", "an edited equation is no longer the checked original");
    assert.equal(edited.verifiedAt, undefined, "stale verification timestamps are removed");
    assert.equal(edited.units, "b: m");
});

test("legacy formula blocks survive normalization without duplication and keep their fields", () => {
    const legacy = {
        schema: 1,
        projects: {p: {id: "p", name: "旧项目", attachmentIds: ["pdf-a"], createdAt: 1, updatedAt: 1}},
        activeProjectByAttachment: {},
        evidence: {e: {id: "e", projectId: "p", origin: "pdf", attachmentId: "pdf-a", page: 5,
            fingerprint: "h", quote: "original equation", createdAt: 1}},
        supportLinks: {}, maintenanceCandidates: {}, decisions: {}, edges: {}, changes: [],
        nodes: {n: {id: "n", projectId: "p", kind: "concept", title: "节点", body: "正文", status: "provisional",
            evidenceIds: ["e"], locked: false, createdBy: "user", createdAt: 1, updatedAt: 1,
            contentBlocks: [
                {id: "kf1", kind: "formula", latex: "x^2", variables: "x", units: "x: m", conditions: "线性区",
                    sourceEvidenceId: "e", provenance: "user-transcribed", createdAt: 1, updatedAt: 1},
                {id: "kf2", kind: "formula", latex: "y^2", variables: "y", conditions: "",
                    verification: "source-verified", createdAt: 1, updatedAt: 1},
            ]}},
    };
    const once = knowledge.normalizeKnowledgeState(JSON.parse(JSON.stringify(legacy)));
    const twice = knowledge.normalizeKnowledgeState(JSON.parse(JSON.stringify(once)));
    const blocks = twice.nodes.n.contentBlocks;
    assert.equal(blocks.length, 2, "normalization neither drops nor duplicates blocks");
    assert.equal(blocks.find(item => item.id === "kf1").units, "x: m");
    assert.equal(blocks.find(item => item.id === "kf2").verification, "user-transcribed",
        "a verified flag without a located source is downgraded, not trusted");
    assert.equal(blocks.find(item => item.id === "kf2").sourceEvidenceId, undefined);
});

test("merging two nodes dedupes identical formula blocks by id", () => {
    const {state, source, node} = fixture();
    knowledge.addKnowledgeFormula(state, node.id, {latex: "x^2", variables: "x", sourceEvidenceId: source.id});
    const other = knowledge.upsertKnowledgeNode(state, {projectId: node.projectId, kind: "concept",
        title: "另一个电润湿模型", body: "同一模型的不同表述。", conditions: node.conditions,
        evidenceIds: [source.id], actor: "user", reason: "并存"});
    const blockId = node.contentBlocks[0].id;
    other.contentBlocks = [{...node.contentBlocks[0], id: blockId}];
    const batch = knowledge.mergeKnowledgeNodes(state, other.id, node.id);
    assert.ok(batch);
    const ids = state.nodes[node.id].contentBlocks.map(item => item.id);
    assert.equal(ids.filter(id => id === blockId).length, 1, "the same block is not duplicated on merge");
});

test("project memory states formula units and verification status", () => {
    const {state, project, source, node} = fixture();
    const block = knowledge.addKnowledgeFormula(state, node.id, {latex: "\\cos\\theta=1-CV^2/(2\\gamma)",
        variables: "C 电容", units: "C: F", sourceEvidenceId: source.id});
    knowledge.verifyKnowledgeFormula(state, node.id, block.id);
    const memory = ai.retrieveProjectMemory(state, project.id, "接触角 电容 公式", "pdf-a");
    assert.match(memory, /单位：C: F/);
    assert.match(memory, /已与原文核对/);
});
