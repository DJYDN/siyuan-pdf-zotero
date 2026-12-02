import {chatWithSiyuanAI, type PluginAiSettings} from "../automation/provider";
import {
    currentPdfEvidence, queueKnowledgeMaintenanceCandidate, queueNewKnowledgeCandidate, recordEvidence, researchPathHints, supportAssessment, upsertKnowledgeEdge, upsertKnowledgeNode, verifiedPdfQuote,
    type KnowledgeKind, type KnowledgeRelation, type KnowledgeState,
} from "./knowledge";
import {identityHintsForTurn, recallIdentityCandidates} from "./knowledge-identity";

const KINDS = new Set<KnowledgeKind>(["concept", "method", "finding", "question", "hypothesis", "idea"]);
const RELATIONS = new Set<KnowledgeRelation>(["supports", "contradicts", "similar", "improves", "depends", "transfers", "inspires"]);
const MEMORY_MAX_PAGES = 8;
const MEMORY_PAGE_CHARS = 2500;
const MEMORY_MAX_PROJECT_PASSAGES = 4;
const MEMORY_PROJECT_CHARS = 1200;

interface DraftEvidence {attachmentId?: string; page: number; quote: string}
interface DraftNode {kind: KnowledgeKind; title: string; body: string; researchQuestion?: string; conditions?: string; operation?: "attach_source" | "revise_assertion" | "refine_condition" | "record_dispute" | "create_candidate"; existingNodeId?: string; stance?: "supports" | "refutes" | "mentions" | "unclear"; rationale?: string; uncertainty?: "low" | "medium" | "high"; pdfEvidence?: DraftEvidence[]; origin?: "user" | "assistant"; userEvidence?: string}
interface DraftRelation {fromTitle: string; toTitle: string; relation: KnowledgeRelation; condition?: string; basis?: "direct" | "synthesis"; rationale?: string; pdfEvidence?: DraftEvidence[]}
export interface KnowledgeDraft {operation?: "no_change" | "maintain"; nodes?: DraftNode[]; relations?: DraftRelation[]}

export interface MemoryTurn {
    projectId: string;
    attachmentId: string;
    threadId: string;
    userMessageId: string;
    assistantMessageId: string;
    question: string;
    answer: string;
    /** Only pages the answer was actually allowed to cite. */
    sentPages: number[];
    /** Exact, budget-limited excerpts sent to the answer model, not the complete PDF page. */
    pageText: (page: number) => Promise<string>;
    /** Exact snippets actually supplied to the answer model from other project PDFs. */
    projectPages?: Array<{attachmentId: string; fingerprint: string; page: number; text: string}>;
    currentFingerprint?: string;
    fingerprints?: Record<string, string>;
}

/** Fixed JSON budget: a reasoning model can spend most of the output limit before emitting JSON. */
const MEMORY_OUTPUT_TOKENS = 6000;
const MEMORY_RETRY_TOKENS = 16000;

function parseDraft(text: string): {draft: KnowledgeDraft; ok: boolean} {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end < start) return {draft: {}, ok: false};
    try {
        return {draft: JSON.parse(text.slice(start, end + 1)), ok: true};
    } catch {
        return {draft: {}, ok: false};
    }
}

export interface MemoryReference {attachmentId: string; page: number}
export interface RetrievedProjectMemory {
    text: string;
    sources: MemoryReference[];
    /** Explainable retrieval trace: which channels ranked each candidate and why it was dropped. */
    selection?: RetrievedMemorySelection[];
}

/** A title-only identity index complements lexical retrieval without treating titles as evidence. */
export function projectIdentityCatalog(state: KnowledgeState, projectId: string, maxChars = 6500): string {
    const nodes = Object.values(state.nodes).filter(node => node.projectId === projectId && node.status !== "superseded")
        .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
    const lines: string[] = [];
    let size = 0;
    for (const node of nodes) {
        const line = `${node.id} | ${node.kind} | ${node.title.slice(0, 100)}${node.researchQuestion ? ` | 研究问题：${node.researchQuestion.slice(0, 100)}` : ""}${node.conditions ? ` | 条件：${node.conditions.slice(0, 100)}` : ""}${node.aliases?.length ? ` | 别名：${node.aliases.slice(0, 3).join("、").slice(0, 100)}` : ""}`;
        if (size + line.length > maxChars) break;
        lines.push(line);
        size += line.length + 1;
    }
    if (lines.length < nodes.length) lines.push(`（仅列出 ${lines.length}/${nodes.length} 项；未列出不代表没有相近知识）`);
    return lines.join("\n");
}

export interface RetrievedMemorySelection {
    nodeId: string;
    title: string;
    score: number;
    channels: string[];
    included: boolean;
    reason: string;
}

/** A compact project context. It is guidance, never a replacement for cited PDF text. */
export function retrieveProjectMemoryContext(
    state: KnowledgeState, projectId: string, query: string, attachmentId = "", limit = 6,
    fingerprints?: Record<string, string>, budgetChars = 4500,
): RetrievedProjectMemory {
    if (!state.projects[projectId]) return {text: "", sources: []};
    const normalized = String(query || "").toLocaleLowerCase();
    const latin = normalized.match(/[a-z0-9]{3,}/g) || [];
    const han = normalized.match(/[\u3400-\u9fff]{2,}/g) || [];
    const terms = [...new Set([...latin, ...han.flatMap(word => word.length <= 4 ? [word] : Array.from({length: word.length - 1}, (_, i) => word.slice(i, i + 2)))])].slice(0, 24);
    if (!terms.length) return {text: "", sources: []};
    const usable = (evidenceId: string) => {
        const evidence = state.evidence[evidenceId];
        return Boolean(evidence && (!fingerprints || currentPdfEvidence(evidence, fingerprints)));
    };
    const eligible = (node: typeof state.nodes[string]) => {
        if (node.projectId !== projectId || node.status === "superseded") return false;
        const valid = node.evidenceIds.filter(usable).map(id => state.evidence[id]);
        if (["concept", "method", "finding"].includes(node.kind)) return valid.some(e => e.origin === "pdf");
        return valid.length > 0;
    };
    // Multi-channel recall: lexical terms, local identity candidates (synonyms), condition/number
    // matches and human-reviewed counterexamples. Similarity only ranks; it never becomes evidence.
    const identityMatches = new Map(recallIdentityCandidates(state, projectId, {title: "", body: query}, {limit: 12})
        .map(match => [match.id, match]));
    const scored = Object.values(state.nodes).filter(eligible).map(node => {
        const formulas = (node.contentBlocks || []).filter(block => !block.needsReview
            && (!block.sourceEvidenceId || usable(block.sourceEvidenceId)))
            .map(block => `${block.latex} ${block.variables} ${block.units || ""} ${block.conditions}`).join(" ");
        const hay = `${node.title} ${(node.aliases || []).join(" ")} ${node.body} ${node.conditions || ""} ${node.researchQuestion || ""} ${formulas}`.toLocaleLowerCase();
        const hits = terms.filter(term => hay.includes(term)).length;
        const lexical = hits / terms.length;
        const conditionHits = terms.filter(term => `${node.conditions || ""} ${formulas}`.toLocaleLowerCase().includes(term)).length;
        const topicHits = terms.filter(term => (node.researchQuestion || "").toLocaleLowerCase().includes(term)).length;
        const condition = conditionHits / terms.length;
        const identity = identityMatches.get(node.id);
        const assessment = supportAssessment(state, node.id, usable);
        const counter = assessment === "mixed" || assessment === "refuted";
        const currentPdf = node.evidenceIds.some(eid => usable(eid) && state.evidence[eid]?.attachmentId === attachmentId);
        const channels: string[] = [];
        if (hits) channels.push(`词面 ${hits}/${terms.length}`);
        if (identity) channels.push(`语义候选 ${identity.verdict}`);
        if (conditionHits) channels.push(`条件命中 ${conditionHits}`);
        if (topicHits) channels.push(`研究问题命中 ${topicHits}`);
        if (assessment === "refuted") channels.push("人工反对依据");
        else if (assessment === "mixed") channels.push("支持与反对并存");
        else if (assessment === "supported") channels.push("人工支持依据");
        if (currentPdf) channels.push("当前 PDF");
        const score = lexical * 1.0 + (identity?.score || 0) * 1.2 + condition * 0.6 + topicHits / terms.length * 0.4
            + (counter ? 0.2 : assessment === "supported" ? 0.05 : 0) + (currentPdf ? 0.2 : 0);
        return {node, score, channels, counter, assessment};
    }).filter(item => item.score > 0.05).sort((a, b) => b.score - a.score || b.node.updatedAt - a.node.updatedAt);
    // A counterexample must not disappear just because its wording differs: reserve one slot when the
    // lexical ranking would otherwise drop every refuted/mixed claim.
    const capacity = Math.max(1, Math.min(limit, 12));
    let chosen = scored.slice(0, capacity);
    if (chosen.length && !chosen.some(item => item.counter)) {
        const counterexample = scored.find(item => item.counter && !chosen.includes(item));
        if (counterexample) chosen = [...chosen.slice(0, capacity - 1), counterexample];
    }
    const sources: MemoryReference[] = [];
    const entryText = (node: typeof state.nodes[string]): string => {
        const sourceText = node.evidenceIds.filter(usable).map(eid => state.evidence[eid]).slice(0, 4)
            .map(e => {
                if (e.origin === "pdf" && e.attachmentId && e.page) {
                    sources.push({attachmentId: e.attachmentId, page: e.page});
                    return `PDF ${e.attachmentId} p.${e.page}「${e.quote.slice(0, 100)}」`;
                }
                return `${e.origin} ${e.threadId}/${e.messageId}`;
            })
            .join("；");
        const assessment = supportAssessment(state, node.id, usable);
        const evidenceCaveat = assessment === "unreviewed" ? "摘录仅核对了位置，尚未确认其支持该表述" :
            assessment === "mixed" ? "有人工标记的支持及反对依据" :
            assessment === "refuted" ? "有人工标记的反对依据" : "有人工标记的支持依据";
        const statusLabel = node.status === "grounded" ? "原文可定位" : node.status;
        const formulas = (node.contentBlocks || []).filter(block => block.kind === "formula" && !block.needsReview
            && (!block.sourceEvidenceId || usable(block.sourceEvidenceId))).slice(0, 2).map(block => {
            const source = block.sourceEvidenceId ? state.evidence[block.sourceEvidenceId] : null;
            const sourceStatus = source?.origin === "pdf" && usable(source.id)
                ? `人工对应 PDF ${source.attachmentId} p.${source.page}，尚未核验为论文原式`
                : source ? "对应来源失效，待复核" : "未关联 PDF 原文";
            return `人工转录公式 $${block.latex.slice(0, 200)}$（${sourceStatus}；变量：${block.variables.slice(0, 170) || "未记录"}${block.units ? `；单位：${block.units.slice(0, 80)}` : ""}；适用条件：${block.conditions.slice(0, 170) || "未记录"}；核验：${block.verification === "source-verified" ? "已与原文核对" : "未核对原式"}）`;
        }).join("；");
        return `- [${node.kind}/${statusLabel}；${evidenceCaveat}] ${node.title}${node.aliases?.length ? `（别名：${node.aliases.slice(0, 3).join("、")}）` : ""}：${node.body.slice(0, 350)}${node.researchQuestion ? `；研究问题：${node.researchQuestion}` : ""}${node.conditions ? `；适用条件：${node.conditions.slice(0, 250)}` : ""}${formulas ? `；${formulas}` : ""}（记忆ID ${node.id}；来源：${sourceText}）`;
    };
    const nodeTextParts: string[] = [];
    let usedChars = 0;
    const includedIds = new Set<string>();
    for (const item of chosen) {
        const entry = entryText(item.node);
        if (usedChars + entry.length > budgetChars) continue;
        nodeTextParts.push(entry);
        includedIds.add(item.node.id);
        usedChars += entry.length + 1;
    }
    const selection: RetrievedMemorySelection[] = scored.map(item => ({
        nodeId: item.node.id,
        title: item.node.title,
        score: Number(item.score.toFixed(3)),
        channels: item.channels,
        included: includedIds.has(item.node.id),
        reason: includedIds.has(item.node.id) ? "included"
            : chosen.includes(item) ? "budget" : "rank-limit",
    }));
    const nodeText = nodeTextParts.join("\n");
    const chosenIds = includedIds;
    const relationText = Object.values(state.edges)
        .filter(edge => edge.projectId === projectId && chosenIds.has(edge.fromId) && chosenIds.has(edge.toId)
            && edge.evidenceIds.some(usable))
        .slice(0, 8)
        .map(edge => {
            const from = state.nodes[edge.fromId];
            const to = state.nodes[edge.toId];
            if (!from || !to) return "";
            const references = edge.evidenceIds.filter(usable).map(id => state.evidence[id]).slice(0, 2)
                .map(e => {
                    if (e.origin !== "pdf" || !e.attachmentId || !e.page) return `${e.origin}讨论`;
                    sources.push({attachmentId: e.attachmentId, page: e.page});
                    return `PDF ${e.attachmentId} p.${e.page}`;
                }).join("、");
            const validation = edge.validation === "reviewed" && edge.evidenceIds.every(usable) ? "人工已审阅" :
                edge.validation === "reviewed" ? "审阅所用来源有失效项，需复核" :
                edge.validation === "user-asserted" ? "用户建立、未核验" : "待核验推断；端点来源不证明此关系";
            return `- [关系/${edge.provenance === "cross-source-synthesis" ? "跨文献综合推断；" : ""}${validation}] ${from.title} --${edge.relation}--> ${to.title}${edge.condition ? `；条件：${edge.condition}` : ""}（关联来源：${references}）`;
        }).filter(Boolean).join("\n");
    const linkedEvidence = new Set([
        ...Object.values(state.nodes).filter(node => node.projectId === projectId).flatMap(node => node.evidenceIds),
        ...Object.values(state.edges).filter(edge => edge.projectId === projectId).flatMap(edge => edge.evidenceIds),
    ]);
    const highlightText = Object.values(state.evidence)
        .filter(e => e.projectId === projectId && e.origin === "pdf" && !linkedEvidence.has(e.id)
            && (!fingerprints || currentPdfEvidence(e, fingerprints)))
        .map(e => ({e, score: terms.reduce((sum, term) => sum + (e.quote.toLocaleLowerCase().includes(term) ? 1 : 0), 0)}))
        .filter(item => item.score > 0)
        .sort((a, b) => b.score - a.score || b.e.createdAt - a.e.createdAt)
        .slice(0, 3)
        .map(({e}) => {
            sources.push({attachmentId: e.attachmentId!, page: e.page!});
            return `- [阅读高亮/尚未整理] PDF ${e.attachmentId} p.${e.page}「${e.quote.slice(0, 250)}」`;
        }).join("\n");
    const text = [nodeText, relationText, highlightText].filter(Boolean).join("\n").slice(0, budgetChars);
    // The context is capped; a source that was trimmed out must not become a valid citation.
    const visible = sources.filter(source => text.includes(`PDF ${source.attachmentId} p.${source.page}`));
    return {text, sources: [...new Map(visible.map(source => [`${source.attachmentId}:${source.page}`, source])).values()],
        selection};
}

export function retrieveProjectMemory(state: KnowledgeState, projectId: string, query: string, attachmentId = "", limit = 6): string {
    return retrieveProjectMemoryContext(state, projectId, query, attachmentId, limit).text;
}

export function verifyProjectMemoryCitations(answer: string, allowed: MemoryReference[]): {
    valid: MemoryReference[];
    unverified: MemoryReference[];
} {
    const allowedKeys = new Set(allowed.map(source => `${source.attachmentId}:${source.page}`));
    const valid = new Map<string, MemoryReference>();
    const unverified = new Map<string, MemoryReference>();
    for (const match of String(answer || "").matchAll(/\[doc:([^:\]\s]+):p\.(\d+)\]/gi)) {
        const source = {attachmentId: match[1], page: Number(match[2])};
        const key = `${source.attachmentId}:${source.page}`;
        (allowedKeys.has(key) ? valid : unverified).set(key, source);
    }
    return {valid: [...valid.values()], unverified: [...unverified.values()]};
}

/** Validates every proposed PDF quote before changing the graph. Returns committed node count. */
export async function applyKnowledgeDraft(state: KnowledgeState, turn: MemoryTurn, draft: KnowledgeDraft): Promise<number> {
    const project = state.projects[turn.projectId];
    if (!project?.attachmentIds.includes(turn.attachmentId) || draft.operation === "no_change") return 0;
    // The maintenance prompt has tighter limits than the answer prompt. A quote may be accepted
    // only from the exact excerpts visible to both prompts, never from an entire cached page.
    const validPages = new Set(turn.sentPages.slice(0, MEMORY_MAX_PAGES));
    // Resolve external reads before mutating memory. A failed page fetch cannot leave half a draft
    // in the graph; after this point application is synchronous within one JS turn.
    const pageTexts = new Map<number, string>();
    await Promise.all([...validPages].map(async page => pageTexts.set(page, (await turn.pageText(page)).slice(0, MEMORY_PAGE_CHARS))));
    const projectTexts = new Map((turn.projectPages || []).slice(0, MEMORY_MAX_PROJECT_PASSAGES)
        .filter(item => project.attachmentIds.includes(item.attachmentId) && item.attachmentId !== turn.attachmentId)
        .map(item => [`${item.attachmentId}:${item.page}`, {...item, text: item.text.slice(0, MEMORY_PROJECT_CHARS)}] as const));
    const titleToId = new Map<string, string>();
    let changed = 0;
    for (const candidate of (Array.isArray(draft.nodes) ? draft.nodes : []).slice(0, 8)) {
        if (!candidate || !KINDS.has(candidate.kind) || !String(candidate.title || "").trim() || !String(candidate.body || "").trim()) continue;
        if (candidate.existingNodeId) {
            const named = state.nodes[candidate.existingNodeId];
            if (!named || named.projectId !== turn.projectId || named.kind !== candidate.kind
                || named.status === "superseded") continue;
        }
        const evidenceIds: string[] = [];
        for (const cited of (Array.isArray(candidate.pdfEvidence) ? candidate.pdfEvidence : []).slice(0, 3)) {
            const page = Number(cited?.page);
            const attachmentId = String(cited?.attachmentId || turn.attachmentId);
            if (!Number.isInteger(page) || page < 1) continue;
            const original = attachmentId === turn.attachmentId
                ? (validPages.has(page) ? pageTexts.get(page) || "" : "")
                : projectTexts.get(`${attachmentId}:${page}`)?.text || "";
            const quote = verifiedPdfQuote(String(cited?.quote || ""), original);
            if (!quote) continue;
            const fingerprint = attachmentId === turn.attachmentId
                ? turn.currentFingerprint || "" : projectTexts.get(`${attachmentId}:${page}`)?.fingerprint || "";
            if (!fingerprint) continue;
            const evidence = recordEvidence(state, {projectId: turn.projectId, origin: "pdf", attachmentId, page, quote, fingerprint});
            if (evidence) evidenceIds.push(evidence.id);
        }
        // A question or new idea may originate in the dialogue. It remains provisional; the AI's
        // words can never be relabelled as a paper finding, method, or concept without PDF evidence.
        if (!evidenceIds.length && ["question", "hypothesis", "idea"].includes(candidate.kind)) {
            // Model-declared attribution is not proof: require a verbatim excerpt of this turn's
            // user question before recording the idea as the user's own contribution.
            const userQuote = candidate.origin === "user"
                ? verifiedPdfQuote(String(candidate.userEvidence || ""), turn.question) : "";
            const userOrigin = Boolean(userQuote);
            const evidence = recordEvidence(state, {projectId: turn.projectId, origin: userOrigin ? "user" : "dialogue", threadId: turn.threadId,
                messageId: userOrigin ? turn.userMessageId : turn.assistantMessageId,
                quote: (userOrigin ? userQuote : turn.answer).slice(0, 1000)});
            if (evidence) evidenceIds.push(evidence.id);
        }
        if (!evidenceIds.length) continue;
        const beforeChanges = state.changes.length;
        const normalized = (value: string) => String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase();
        // Unknown boundary is not the same as an explicitly unconditional claim.
        const normalizedBoundary = (value?: string) => value === undefined ? "\u0000unknown" : normalized(value);
        if (candidate.operation === "refine_condition" || candidate.operation === "record_dispute") {
            const target = (candidate.existingNodeId && state.nodes[candidate.existingNodeId])
                || Object.values(state.nodes).find(node => node.projectId === turn.projectId
                    && node.status !== "superseded" && node.kind === candidate.kind
                    && (normalized(node.title) === normalized(candidate.title)
                        || (node.aliases || []).some(alias => normalized(alias) === normalized(candidate.title))));
            if (!target || target.status === "superseded" || target.kind !== candidate.kind) continue;
            if (candidate.operation === "refine_condition") {
                // A refinement must actually change the boundary; it never rewrites the claim body.
                if (candidate.conditions === undefined
                    || normalizedBoundary(candidate.conditions) === normalizedBoundary(target.conditions)) continue;
                const candidateEvidence = evidenceIds.length ? evidenceIds
                    : target.evidenceIds.filter(id => state.evidence[id]?.projectId === turn.projectId);
                queueKnowledgeMaintenanceCandidate(state, {projectId: turn.projectId, targetNodeId: target.id,
                    proposedKind: target.kind, proposedTitle: target.title, proposedBody: target.body,
                    proposedConditions: candidate.conditions, evidenceIds: candidateEvidence,
                    operation: "refine_condition", rationale: candidate.rationale, uncertainty: candidate.uncertainty});
            } else {
                if (!candidate.stance || !["supports", "refutes", "mentions", "unclear"].includes(candidate.stance)) continue;
                // A dispute needs its own located passage; endpoint evidence cannot stand in for it.
                if (!evidenceIds.length) continue;
                queueKnowledgeMaintenanceCandidate(state, {projectId: turn.projectId, targetNodeId: target.id,
                    proposedKind: target.kind, proposedTitle: target.title, proposedBody: target.body,
                    proposedConditions: target.conditions, evidenceIds,
                    operation: "record_dispute", stance: candidate.stance,
                    rationale: candidate.rationale || candidate.body, uncertainty: candidate.uncertainty});
            }
            if (state.changes.length > beforeChanges) changed++;
            continue;
        }
        if (candidate.operation === "attach_source") {
            const target = candidate.existingNodeId && state.nodes[candidate.existingNodeId];
            if (!target || target.locked || target.kind !== candidate.kind) continue;
            const node = upsertKnowledgeNode(state, {projectId: turn.projectId, kind: target.kind,
                title: target.title, body: target.body, conditions: target.conditions,
                evidenceIds, actor: "ai", reason: "问答后补充来源；语义支持仍待审阅"});
            if (node) {
                titleToId.set(candidate.title.toLocaleLowerCase(), node.id);
                if (state.changes.length > beforeChanges) changed++;
            }
            continue;
        }
        if (candidate.operation === "revise_assertion" && !candidate.existingNodeId) continue;
        // A manually retired title is an explicit identity decision. Its appearance as an
        // alias on the surviving node must not let a later extraction reconnect that title.
        if (Object.values(state.nodes).some(node => node.projectId === turn.projectId
            && node.kind === candidate.kind && node.status === "superseded"
            && normalized(node.title) === normalized(candidate.title))) continue;
        const target = Object.values(state.nodes).find(node => node.projectId === turn.projectId
            && node.status !== "superseded" && node.kind === candidate.kind
            && (node.id === candidate.existingNodeId || normalized(node.title) === normalized(candidate.title)
                || (node.aliases || []).some(alias => normalized(alias) === normalized(candidate.title))
                || normalized(node.body) === normalized(candidate.body)));
        if (target && (normalized(target.body) !== normalized(candidate.body)
            || normalized(target.title) !== normalized(candidate.title)
            || normalizedBoundary(target.conditions) !== normalizedBoundary(candidate.conditions))) {
            queueKnowledgeMaintenanceCandidate(state, {projectId: turn.projectId, targetNodeId: target.id,
                proposedKind: candidate.kind, proposedTitle: candidate.title, proposedBody: candidate.body,
                proposedConditions: candidate.conditions,
                evidenceIds});
            if (state.changes.length > beforeChanges) changed++;
            continue;
        }
        if (target) {
            // Identical wording can add a located source, but does not imply semantic support.
            const node = upsertKnowledgeNode(state, {projectId: turn.projectId, kind: candidate.kind,
                title: target.title, body: target.body, conditions: target.conditions,
                evidenceIds, actor: "ai", reason: "相同主张补充可定位来源；语义支持待审阅"});
            if (node) titleToId.set(candidate.title.toLocaleLowerCase(), node.id);
        } else {
            const existingQuestions = new Map(Object.values(state.nodes)
                .filter(node => node.projectId === turn.projectId && node.researchQuestion)
                .map(node => [node.researchQuestion!.normalize("NFKC").trim().toLocaleLowerCase(), node.researchQuestion!]));
            const proposedResearchQuestion = existingQuestions.get(String(candidate.researchQuestion || "")
                .normalize("NFKC").trim().toLocaleLowerCase());
            const similar = recallIdentityCandidates(state, turn.projectId,
                {title: candidate.title, body: candidate.body, conditions: candidate.conditions, kind: candidate.kind},
                {limit: 1, kinds: [candidate.kind]})[0];
            if (similar && ["synonym", "range-different", "contradiction"].includes(similar.verdict)) {
                queueKnowledgeMaintenanceCandidate(state, {projectId: turn.projectId, targetNodeId: similar.id,
                    proposedKind: candidate.kind, proposedTitle: candidate.title, proposedBody: candidate.body,
                    proposedConditions: candidate.conditions, evidenceIds, operation: "create_candidate",
                    rationale: `可能与已有知识重合或条件不同（${similar.verdict}；仅作身份提示，不可自动合并）`});
            } else {
                queueNewKnowledgeCandidate(state, {projectId: turn.projectId, proposedKind: candidate.kind,
                    proposedTitle: candidate.title, proposedBody: candidate.body,
                    proposedConditions: candidate.conditions, proposedResearchQuestion, evidenceIds,
                    rationale: similar ? `与已有知识可能有关（${similar.verdict}），请核对是否应归入现有主题` : "请核对价值、表述及适用边界"});
            }
        }
        if (state.changes.length > beforeChanges) changed++;
    }
    for (const relation of (Array.isArray(draft.relations) ? draft.relations : []).slice(0, 10)) {
        if (!relation || !RELATIONS.has(relation.relation)) continue;
        const lookup = (title: string) => titleToId.get(String(title || "").trim().toLocaleLowerCase())
            || Object.values(state.nodes).find(node => node.projectId === turn.projectId && node.status !== "superseded"
                && node.title.toLocaleLowerCase() === String(title || "").trim().toLocaleLowerCase())?.id;
        const fromId = lookup(relation.fromTitle);
        const toId = lookup(relation.toTitle);
        if (!fromId || !toId) continue;
        const directEvidenceIds: string[] = [];
        for (const cited of (Array.isArray(relation.pdfEvidence) ? relation.pdfEvidence : []).slice(0, 3)) {
            const page = Number(cited?.page);
            const attachmentId = String(cited?.attachmentId || turn.attachmentId);
            if (!Number.isInteger(page) || page < 1) continue;
            const original = attachmentId === turn.attachmentId
                ? (validPages.has(page) ? pageTexts.get(page) || "" : "")
                : projectTexts.get(`${attachmentId}:${page}`)?.text || "";
            const quote = verifiedPdfQuote(String(cited?.quote || ""), original);
            const fingerprint = attachmentId === turn.attachmentId
                ? turn.currentFingerprint || "" : projectTexts.get(`${attachmentId}:${page}`)?.fingerprint || "";
            if (!quote || !fingerprint) continue;
            const evidence = recordEvidence(state, {projectId: turn.projectId, origin: "pdf", attachmentId, page, quote, fingerprint});
            if (evidence) directEvidenceIds.push(evidence.id);
        }
        // Synthesis is a hypothesis about two independently sourced claims, never a direct citation.
        // It requires two distinct PDF attachments and remains a candidate until human review.
        const isSynthesis = relation.basis === "synthesis";
        const visibleEndpointEvidence = (eid: string): boolean => {
            const source = state.evidence[eid];
            if (!source || source.origin !== "pdf" || !source.attachmentId || !source.page) return false;
            const seen = source.attachmentId === turn.attachmentId
                ? pageTexts.get(source.page) : projectTexts.get(`${source.attachmentId}:${source.page}`)?.text;
            const fingerprint = source.attachmentId === turn.attachmentId
                ? turn.currentFingerprint : projectTexts.get(`${source.attachmentId}:${source.page}`)?.fingerprint;
            return Boolean(seen && fingerprint && source.fingerprint === fingerprint
                && verifiedPdfQuote(source.quote, seen));
        };
        const endpointEvidence = isSynthesis ? [...state.nodes[fromId].evidenceIds, ...state.nodes[toId].evidenceIds]
            .filter(visibleEndpointEvidence) : [];
        const evidenceIds = [...new Set(isSynthesis ? endpointEvidence : directEvidenceIds)];
        if (isSynthesis) {
            if (!String(relation.rationale || "").trim()
                || !state.nodes[fromId].evidenceIds.some(visibleEndpointEvidence)
                || !state.nodes[toId].evidenceIds.some(visibleEndpointEvidence)
                || new Set(evidenceIds.map(eid => state.evidence[eid].attachmentId)).size < 2) continue;
        } else if (!directEvidenceIds.length) continue;
        const beforeChanges = state.changes.length;
        upsertKnowledgeEdge(state, {projectId: turn.projectId, fromId, toId, relation: relation.relation,
            condition: relation.condition || "", evidenceIds, actor: "ai",
            provenance: isSynthesis ? "cross-source-synthesis" : "direct",
            reason: isSynthesis ? `跨文献综合候选：${String(relation.rationale).slice(0, 250)}` : "问答后提取直接关系候选"});
        if (state.changes.length > beforeChanges) changed++;
    }
    return changed;
}

/** Durable user decisions the maintenance prompt must respect. */
export function projectDecisionHints(state: KnowledgeState, projectId: string, limit = 8): string {
    const decisions = Object.values(state.decisions || {})
        .filter(decision => decision.projectId === projectId)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, Math.max(1, Math.min(limit, 20)));
    if (!decisions.length) return "";
    return decisions.map(decision => {
        const subject = decision.subjectNodeId ? state.nodes[decision.subjectNodeId]?.title || "" : "";
        if (decision.kind === "revision-refused") {
            return `- 用户已拒绝：不要再次提出对「${subject}」的「${decision.fromTitle || ""}」这类修订或分歧`;
        }
        if (decision.kind === "term-corrected") {
            return `- 术语纠正：「${decision.fromTitle || ""}」应写作「${decision.toTitle || ""}」，不要用旧术语新建节点`;
        }
        const counterpart = decision.counterpartNodeId ? state.nodes[decision.counterpartNodeId]?.title || "" : "";
        return `- 条件并存：「${subject}」与「${counterpart}」在「${decision.condition || "未记录条件"}」下${decision.note === "contradicts" ? "相反/冲突" : "相近"}，不要合并`;
    }).join("\n");
}

/** Generate a proposed maintenance change without mutating project knowledge. */
export function isLowValueTurn(question: string, answer: string): boolean {
    const normalizedQuestion = String(question || "").replace(/\s+/g, "");
    const normalizedAnswer = String(answer || "").replace(/\s+/g, "");
    if (!normalizedAnswer) return true;
    const greeting = /^(好的|好|谢谢|多谢|收到|明白|知道了|嗯|哦|ok|okay|thanks|thankyou|先这样|再见|稍等|继续)[。！!.~～,，、\s]*$/i
        .test(normalizedQuestion);
    if (greeting) return true;
    const hasMath = /\$|\\\(|\\\[/.test(answer);
    return normalizedAnswer.length < 20 && !hasMath;
}

export async function proposeKnowledgeAfterTurn(
    state: KnowledgeState, turn: MemoryTurn, modelId: string, aiSettings: PluginAiSettings,
): Promise<KnowledgeDraft> {
    if (!state.projects[turn.projectId]?.attachmentIds.includes(turn.attachmentId)) return {};
    // A blank or purely conversational turn must not trigger extraction or node creation.
    if (isLowValueTurn(turn.question, turn.answer)) return {};
    const existingKnowledge = retrieveProjectMemoryContext(state, turn.projectId, `${turn.question} ${turn.answer.slice(0, 500)}`, turn.attachmentId, 8, turn.fingerprints).text;
    const identityCatalog = projectIdentityCatalog(state, turn.projectId);
    // The catalog is character-capped; local recall scans the whole project and surfaces candidates
    // that would otherwise be hidden by truncation. It only orders identities, never merges them.
    const localIdentityHints = identityHintsForTurn(state, turn.projectId,
        `${turn.question}\n${turn.answer}`, 6);
    const decisionHints = projectDecisionHints(state, turn.projectId);
    // Research paths are navigation history only; label them so the model never treats them as sources.
    const pathHints = researchPathHints(state, turn.projectId);
    const researchQuestions = [...new Set(Object.values(state.nodes)
        .filter(node => node.projectId === turn.projectId && node.researchQuestion)
        .map(node => node.researchQuestion!))].slice(0, 30);
    const prompt = [
        "从这一轮科研问答中提炼最多 4 项值得长期保留的项目知识。闲聊或没有新增信息时返回空数组。",
        "只输出 JSON，不要输出任何解释、前后缀或推理过程。",
        "JSON 结构：{\"nodes\":[{\"kind\":\"concept|method|finding|question|hypothesis|idea\",\"title\":\"稳定的研究概念/问题，不要用论文标题或本轮问句\",\"body\":\"准确说明主张、必要条件/限制；核心方程确实出现在来源时写入方程及变量解释，最多约 600 字\",\"existingNodeId\":\"若是已有认识的补充、修订、条件细化或质疑，填写下方记忆ID；否则留空\",\"operation\":\"attach_source|revise_assertion|refine_condition|record_dispute|create_candidate\",\"conditions\":\"适用条件；来源未给出时省略该字段\",\"stance\":\"仅 record_dispute：supports|refutes|mentions|unclear\",\"rationale\":\"为何值得长期保留/提出该分歧\",\"uncertainty\":\"low|medium|high\",\"origin\":\"user|assistant\",\"userEvidence\":\"若 origin=user，填写本轮用户问题中逐字出现的连续原话；否则留空\",\"pdfEvidence\":[{\"attachmentId\":\"当前PDF可省略；其他PDF必须填写附件ID\",\"page\":1,\"quote\":\"与 PDF 原文连续一致的短摘录\"}]}],\"relations\":[{\"fromTitle\":\"\",\"toTitle\":\"\",\"relation\":\"supports|contradicts|similar|improves|depends|transfers|inspires\",\"basis\":\"direct|synthesis\",\"rationale\":\"synthesis 时说明推理及不确定性\",\"condition\":\"\",\"pdfEvidence\":[{\"attachmentId\":\"\",\"page\":1,\"quote\":\"direct 时直接说明关系的原文\"}]}]}。",
        "finding/method/concept 必须给出确实出现在下列 PDF 原文中的短摘录；不能把 AI 回答编成 PDF 证据。摘录出现仅表示可定位，不代表支持改写后的主张；无法明确对应时不要提取。",
        "正文中的公式必须用 $...$ 或 $$...$$ 包裹成 LaTeX（例如 $C=\\varepsilon_0\\varepsilon_r A/d$），不要写成 C=ε0εrA/d 这类纯文本。",
        "idea/hypothesis/question 可以来自讨论，但必须写成待验证；用户明确提出的观点 origin=user，并附上本轮用户原话 userEvidence；找不到原话就标为 origin=assistant。不要声称论文已证明，也不要因为词相似就强行合并不同概念。关系若有直接原文则 basis=direct；跨论文迁移/对比只能以 basis=synthesis 输出推理候选，必须两端来自不同论文、写清 rationale，绝不能称为原文证明。",
        "新材料若只是已有认识的补证、别名或有条件修订，优先填写既有记忆ID，交由用户审阅；不要用论文标题或本轮问句给同一认识反复新建节点。不同实验条件下的相反结论应保留差异，不要强行合并。已有节点索引只用于身份比对，不能充当论文证据。",
        "每个新节点可选 researchQuestion 字段，只能逐字选择下方已有的研究问题；没有合适问题就省略，不要为了分类虚构新主题。该字段仅为导航，不是论文证据。",
        researchQuestions.length ? `已有用户维护的研究问题：${researchQuestions.join("；")}` : "当前没有用户维护的研究问题；省略 researchQuestion 字段。",
        "每个 nodes 项可填 conditions 字符串，独立记录可核对的实验设置、模型假设和失效边界；来源没有给出时省略该字段（不要写成空字符串），也不能编造。相同标题但条件不同应提出 revise_assertion 候选供用户选择修订或并存，不要直接合并证据。",
        "若无值得保留的变化，返回 {\"operation\":\"no_change\",\"nodes\":[],\"relations\":[]}。空白、寒暄、道谢或没有新增信息的回答必须返回 no_change，不要为了产出而新建节点。否则顶层 operation=maintain；每个节点写 operation=attach_source|revise_assertion|refine_condition|record_dispute|create_candidate：attach_source 必须填已有记忆ID，只增加经核对的来源且不改旧主张；revise_assertion 必须填已有记忆ID，改正文/条件并进入人工审阅；refine_condition 只细化适用条件，必须填已有记忆ID、给出新的 conditions，且不要改写正文；record_dispute 表示来源与已有主张冲突，必须填已有记忆ID、stance=supports|refutes|mentions|unclear、rationale 说明冲突，并提供独立的关系摘录；create_candidate 仅用于确属新认识。",
        `问题：${turn.question.slice(0, 1500)}`,
        `回答：${turn.answer.slice(0, 4500)}`,
        existingKnowledge ? `已有项目知识（用于补充证据、修订或建立跨论文关联；不要当作当前 PDF 原文）：\n${existingKnowledge}` : "",
        localIdentityHints ? `本地文本重合相近节点（仅为身份比对排序，不代表同义、已证实或应合并；需要时优先引用这里的 ID，仍须人工审阅）：\n${localIdentityHints}` : "",
        decisionHints ? `用户已作出的决定（必须尊重；这些是工作偏好，不是论文证据）：\n${decisionHints}` : "",
        pathHints ? `研究路径记录（仅表示用户探索过什么；不能当作证据、引用来源或已证结论）：\n${pathHints}` : "",
        identityCatalog ? `已有节点索引（仅供识别旧认识，不是事实依据；列表可能截断）：\n${identityCatalog}` : "",
        "本轮实际提供的 PDF 页：",
    ];
    for (const page of turn.sentPages.slice(0, MEMORY_MAX_PAGES)) prompt.push(`[p.${page}] ${(await turn.pageText(page)).slice(0, MEMORY_PAGE_CHARS)}`);
    for (const source of (turn.projectPages || []).slice(0, MEMORY_MAX_PROJECT_PASSAGES)) {
        prompt.push(`[doc:${source.attachmentId}:p.${source.page}] ${source.text.slice(0, MEMORY_PROJECT_CHARS)}`);
    }
    const messages = [
        {role: "system" as const, content: "你是科研记忆整理器，只抽取可追溯且值得长期保留的知识；严格输出 JSON。"},
        {role: "user" as const, content: prompt.join("\n\n")},
    ];
    // Reasoning models spend output budget on `reasoning_content` first; with the old 2400-token cap
    // the JSON was truncated or empty, and the failure was swallowed as "no new knowledge". Retry
    // once with a larger budget before surfacing an error.
    let parsed: ReturnType<typeof parseDraft> = {draft: {}, ok: false};
    try {
        parsed = parseDraft(await chatWithSiyuanAI(messages, modelId, aiSettings, {maxTokens: MEMORY_OUTPUT_TOKENS}));
    } catch (error) {
        // An empty reply with finish_reason=length means the model used the whole allowance on
        // hidden reasoning. It is retryable; authentication, network and provider errors are not.
        if (!String(error).includes("AI 返回空内容")) throw error;
    }
    if (!parsed.ok) {
        parsed = parseDraft(await chatWithSiyuanAI(messages, modelId, aiSettings, {maxTokens: MEMORY_RETRY_TOKENS}));
    }
    if (!parsed.ok) {
        throw new Error("记忆整理返回的不是有效 JSON（输出可能被推理过程截断）");
    }
    return parsed.draft;
}

/** Compatibility path for callers that manage their own persistence transaction. */
export async function maintainKnowledgeAfterTurn(
    state: KnowledgeState, turn: MemoryTurn, modelId: string, aiSettings: PluginAiSettings,
): Promise<number> {
    const draft = await proposeKnowledgeAfterTurn(state, turn, modelId, aiSettings);
    return applyKnowledgeDraft(state, turn, draft);
}
