#!/usr/bin/env node
/**
 * T16 quality baseline: deterministic, offline evaluation over labelled fixtures.
 *
 * This deliberately does NOT call the answer model. It measures the parts we can verify locally:
 * citation locatability, abstention markers, reviewed support precision, counterexample recall,
 * condition fidelity and false-duplicate classification. Model generation quality still needs the
 * real SiYuan evaluation in T22/T23.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const fixtures = path.join(root, "test-fixtures");
const qualityPath = path.join(fixtures, "quality", "qa-quality-cases.json");
const identityPath = path.join(fixtures, "knowledge", "identity-pairs.json");
const outPath = path.join(root, "docs", "quality-baseline-2026-11-29.json");
const label = process.argv.find(item => item.startsWith("--label="))?.slice("--label=".length) || "0.9.99";

for (const file of ["qa-knowledge", "qa-knowledge-ai", "qa-knowledge-identity"]) {
    const built = path.join(root, ".test-build", `${file}.mjs`);
    if (!fs.existsSync(built)) {
        console.error(`[quality] missing ${built}; run: node scripts/build-tests.mjs`);
        process.exit(2);
    }
}
const knowledge = await import(pathToFileURL(path.join(root, ".test-build", "qa-knowledge.mjs")));
const ai = await import(pathToFileURL(path.join(root, ".test-build", "qa-knowledge-ai.mjs")));
const identity = await import(pathToFileURL(path.join(root, ".test-build", "qa-knowledge-identity.mjs")));

function pathToFileURL(file) {
    return new URL(`file://${file.replace(/\\/g, "/")}`);
}

function buildKnowledge(spec) {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "质量基线");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidenceByKey = {};
    for (const [key, item] of Object.entries(spec.evidence || {})) {
        evidenceByKey[key] = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf",
            attachmentId: "pdf-a", page: item.page || 1, fingerprint: "hash-a", quote: item.quote});
    }
    const nodes = {};
    for (const item of spec.nodes || []) {
        const evidenceIds = (item.supports || []).map(link => evidenceByKey[link.evidence]?.id).filter(Boolean);
        const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: item.kind || "finding",
            title: item.title, body: item.body, ...(item.conditions !== undefined ? {conditions: item.conditions} : {}),
            evidenceIds: evidenceIds.length ? evidenceIds : Object.values(evidenceByKey).map(evidence => evidence.id).slice(0, 1),
            actor: "user", reason: "质量基线"});
        if (!node) throw new Error(`failed to build node ${item.title}`);
        nodes[item.key] = node;
        for (const link of item.supports || []) {
            knowledge.reviewKnowledgeSupport(state, node.id, evidenceByKey[link.evidence].id, link.stance,
                link.rationale || "质量基线", 100, link.condition || "");
        }
    }
    return {state, project, nodes, evidenceByKey};
}

function parseCitations(answer) {
    const pages = [...String(answer).matchAll(/\[p\.(\d+)\]/g)].map(match => Number(match[1]));
    const docs = [...String(answer).matchAll(/\[doc:([^:\]]+):p\.(\d+)\]/g)]
        .map(match => ({attachmentId: match[1], page: Number(match[2])}));
    return {pages, docs};
}

function detectsAbstention(answer) {
    return /文中未提及|未提及|证据不足|无法确定|没有足够|通用知识/.test(String(answer));
}

const quality = JSON.parse(fs.readFileSync(qualityPath, "utf8"));
const report = {label, generatedAt: new Date().toISOString(), metrics: {}, cases: [], errors: []};

// 1. Citation locatability and abstention marker correctness.
let citationTotal = 0;
let citationFound = 0;
let abstentionCorrect = 0;
let fabricatedExpected = 0;
let fabricatedDetected = 0;
let citationCasesPassed = 0;
for (const item of quality.citationCases || []) {
    const citations = parseCitations(item.sampleAnswer);
    const allowedPages = new Set(item.allowedPages || []);
    const allowedDocs = new Set((item.allowedProjectSources || []).map(source => `${source.attachmentId}:${source.page}`));
    let found = 0;
    const unverified = [];
    for (const page of citations.pages) {
        if (allowedPages.has(page)) found += 1;
        else unverified.push(`p.${page}`);
    }
    for (const doc of citations.docs) {
        if (allowedDocs.has(`${doc.attachmentId}:${doc.page}`)) found += 1;
        else unverified.push(`doc:${doc.attachmentId}:p.${doc.page}`);
    }
    citationTotal += citations.pages.length + citations.docs.length;
    citationFound += found;
    const abstained = detectsAbstention(item.sampleAnswer);
    const abstentionOk = abstained === Boolean(item.shouldAbstain);
    if (abstentionOk) abstentionCorrect += 1;
    if (item.expectedUnverified !== undefined) {
        fabricatedExpected += 1;
        if (unverified.length === item.expectedUnverified) fabricatedDetected += 1;
    }
    const unverifiedOk = item.expectedUnverified === undefined || unverified.length === item.expectedUnverified;
    const status = unverifiedOk && abstentionOk ? "pass" : "fail";
    if (status === "pass") citationCasesPassed += 1;
    report.cases.push({id: item.id, metric: "citation/abstention", status,
        details: {citations: citations.pages.length + citations.docs.length, found, unverified, abstained, shouldAbstain: item.shouldAbstain}});
    if (status === "fail") report.errors.push({id: item.id, category: item.category, unverified, abstained, shouldAbstain: item.shouldAbstain});
}
report.metrics.citationLocatability = citationTotal ? round(citationFound / citationTotal) : null;
report.metrics.fabricatedCitationDetection = fabricatedExpected ? round(fabricatedDetected / fabricatedExpected) : null;
report.metrics.abstentionCorrectness = round(abstentionCorrect / Math.max(1, (quality.citationCases || []).length));
report.metrics.citationCasePassRate = round(citationCasesPassed / Math.max(1, (quality.citationCases || []).length));

// 2. Reviewed support precision.
let supportTotal = 0;
let supportCorrect = 0;
for (const item of quality.knowledgeCases || []) {
    if (!item.expectedAssessment) continue;
    const built = buildKnowledge(item.knowledge);
    const firstNodeId = built.nodes[Object.keys(built.nodes)[0]]?.id;
    const assessment = knowledge.supportAssessment(built.state, firstNodeId);
    supportTotal += 1;
    const ok = assessment === item.expectedAssessment;
    if (ok) supportCorrect += 1;
    report.cases.push({id: item.id, metric: "support-precision", status: ok ? "pass" : "fail",
        details: {expected: item.expectedAssessment, actual: assessment}});
    if (!ok) report.errors.push({id: item.id, category: item.category, expected: item.expectedAssessment, actual: assessment});
}
report.metrics.supportPrecision = supportTotal ? round(supportCorrect / supportTotal) : null;

// 3. Counterexample recall + condition fidelity.
let counterTotal = 0;
let counterFound = 0;
let conditionTotal = 0;
let conditionFound = 0;
for (const item of quality.knowledgeCases || []) {
    if (!item.query) continue;
    const built = buildKnowledge(item.knowledge);
    const memory = ai.retrieveProjectMemoryContext(built.state, built.project.id, item.query, "pdf-a", 6, {"pdf-a": "hash-a"});
    if (item.expectedCounterexampleTitle) {
        counterTotal += 1;
        const ok = memory.text.includes(item.expectedCounterexampleTitle);
        if (ok) counterFound += 1;
        report.cases.push({id: item.id, metric: "counterexample-recall", status: ok ? "pass" : "fail",
            details: {expected: item.expectedCounterexampleTitle, selection: memory.selection}});
        if (!ok) report.errors.push({id: item.id, category: item.category, expected: item.expectedCounterexampleTitle});
    }
    if (item.expectedCondition) {
        conditionTotal += 1;
        const ok = memory.text.includes(item.expectedCondition);
        if (ok) conditionFound += 1;
        report.cases.push({id: item.id, metric: "condition-fidelity", status: ok ? "pass" : "fail",
            details: {expected: item.expectedCondition}});
        if (!ok) report.errors.push({id: item.id, category: item.category, expectedCondition: item.expectedCondition});
    }
}
report.metrics.counterexampleRecall = counterTotal ? round(counterFound / counterTotal) : null;
report.metrics.conditionFidelity = conditionTotal ? round(conditionFound / conditionTotal) : null;

// 4. False-duplicate rate + classifier accuracy on labelled identity pairs.
let pairTotal = 0;
let pairCorrect = 0;
let negativeTotal = 0;
let falseDuplicates = 0;
for (const pair of JSON.parse(fs.readFileSync(identityPath, "utf8")).pairs || []) {
    const match = identity.classifyIdentity(pair.proposal, pair.node);
    pairTotal += 1;
    if (match.verdict === pair.expected) pairCorrect += 1;
    if (pair.expected === "unrelated" || pair.expected === "contradiction") {
        negativeTotal += 1;
        if (match.verdict === "synonym") falseDuplicates += 1;
    }
}
report.metrics.identityAccuracy = pairTotal ? round(pairCorrect / pairTotal) : null;
report.metrics.falseDuplicateRate = negativeTotal ? round(falseDuplicates / negativeTotal) : null;

const previous = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : null;
if (previous?.metrics) {
    report.delta = Object.fromEntries(Object.entries(report.metrics).map(([key, value]) =>
        [key, typeof value === "number" && typeof previous.metrics[key] === "number"
            ? round(value - previous.metrics[key]) : null]));
}
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

console.log(`[quality] label=${label} metrics=${JSON.stringify(report.metrics)}`);
if (report.delta) console.log(`[quality] delta=${JSON.stringify(report.delta)}`);
for (const error of report.errors) console.log(`[quality] error ${error.id}: ${JSON.stringify(error)}`);
console.log(`[quality] report: ${outPath}`);

function round(value) {
    return Math.round(value * 1000) / 1000;
}
