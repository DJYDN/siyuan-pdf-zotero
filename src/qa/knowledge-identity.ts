/**
 * Local identity recall for research claims.
 *
 * The model still chooses an existing memory ID; this module only ranks *candidate* identities so a
 * truncated prompt index cannot hide an already-recorded claim. Similarity is never a merge
 * decision: verdicts are hints for the model and the user, and applying anything still goes through
 * the review queue.
 */
import type {KnowledgeKind, KnowledgeState} from "./knowledge";

export interface IdentityNodeLike {
    id: string;
    kind: KnowledgeKind;
    title: string;
    aliases?: string[];
    body: string;
    conditions?: string;
    updatedAt?: number;
}

export interface IdentityProposalLike {
    title?: string;
    body: string;
    conditions?: string;
    kind?: KnowledgeKind;
}

export type IdentityVerdict = "synonym" | "range-different" | "contradiction" | "related" | "unrelated";
export type ConditionsRelation = "same" | "different" | "unknown";

export interface IdentityMatch {
    id: string;
    score: number;
    verdict: IdentityVerdict;
    conditions: ConditionsRelation;
    reasons: string[];
}

const STOPWORDS = new Set(["的", "了", "和", "与", "及", "或", "在", "是", "为", "对", "把", "被", "由", "而", "也",
    "都", "并", "但", "就", "这", "那", "一个", "一种", "the", "and", "for", "with", "that", "this", "from", "are", "was", "were"]);

const POSITIVE_DIRECTION = ["增强", "上升", "提高", "增加", "增大", "变强", "升高"];
const NEGATIVE_DIRECTION = ["减弱", "下降", "降低", "减少", "减小", "抑制", "变弱"];
const NEGATION_CUES = ["不", "未", "无", "非", "并非", "没有", "不能", "不会", "相反"];

/** NFKC + lowercase, keeping CJK and alphanumerics so numbers/units stay comparable. */
export function normalizeIdentityText(text: string): string {
    return String(text || "").normalize("NFKC").toLocaleLowerCase();
}

/** Latin words/numbers plus CJK bi/trigrams; order-insensitive and cheap enough for local recall. */
export function identityTokens(text: string): string[] {
    const normalized = normalizeIdentityText(text);
    const tokens = new Set<string>();
    for (const word of normalized.match(/[a-z0-9]+(?:[.\-][a-z0-9]+)*/g) || []) {
        if (word.length >= 2 && !STOPWORDS.has(word)) tokens.add(word);
    }
    for (const run of normalized.match(/[\u3400-\u9fff]+/g) || []) {
        if (run.length <= 2) {
            if (!STOPWORDS.has(run)) tokens.add(run);
            continue;
        }
        for (let i = 0; i < run.length - 1; i += 1) {
            const bigram = run.slice(i, i + 2);
            if (!STOPWORDS.has(bigram)) tokens.add(bigram);
        }
        for (let i = 0; i < run.length - 2; i += 1) {
            const trigram = run.slice(i, i + 3);
            if (!STOPWORDS.has(trigram)) tokens.add(trigram);
        }
    }
    return [...tokens];
}

function jaccard(a: string[], b: string[]): number {
    if (!a.length || !b.length) return 0;
    const left = new Set(a);
    const right = new Set(b);
    let shared = 0;
    for (const token of left) if (right.has(token)) shared += 1;
    return shared / (left.size + right.size - shared);
}

/**
 * Claim similarity for short Chinese/English claims. Plain Jaccard is too harsh on reworded
 * sentences (shared content but different length), so it is blended with the overlap coefficient.
 */
function claimSimilarity(left: string[], right: string[]): number {
    if (!left.length || !right.length) return 0;
    const a = new Set(left);
    const b = new Set(right);
    let shared = 0;
    for (const token of a) if (b.has(token)) shared += 1;
    if (!shared) return 0;
    const jaccardScore = shared / (a.size + b.size - shared);
    const overlap = shared / Math.min(a.size, b.size);
    return 0.4 * jaccardScore + 0.6 * overlap;
}

/** Unknown boundary is not comparable with an assessed one. */
export function conditionsRelation(left?: string, right?: string): ConditionsRelation {
    if (left === undefined || right === undefined) return "unknown";
    const normalizedLeft = normalizeIdentityText(left).replace(/\s+/g, " ").trim();
    const normalizedRight = normalizeIdentityText(right).replace(/\s+/g, " ").trim();
    if (!normalizedLeft && !normalizedRight) return "same";
    return normalizedLeft === normalizedRight ? "same" : "different";
}

function directionConflict(left: string, right: string): boolean {
    const has = (text: string, words: string[]) => words.some(word => text.includes(word));
    const leftPositive = has(left, POSITIVE_DIRECTION);
    const rightPositive = has(right, POSITIVE_DIRECTION);
    const leftNegative = has(left, NEGATIVE_DIRECTION);
    const rightNegative = has(right, NEGATIVE_DIRECTION);
    return (leftPositive && rightNegative && !leftNegative) || (rightPositive && leftNegative && !rightNegative);
}

/** One side denies what the other asserts; only meaningful when the claims share content. */
function negationConflict(left: string, right: string): boolean {
    const has = (text: string) => NEGATION_CUES.some(word => text.includes(word));
    return has(left) !== has(right);
}

/** Compare one proposal against one existing node. Similarity only orders candidates. */
export function classifyIdentity(proposal: IdentityProposalLike, node: IdentityNodeLike): IdentityMatch {
    const bodySim = claimSimilarity(identityTokens(proposal.body || ""), identityTokens(node.body || ""));
    const titleSim = claimSimilarity(identityTokens(proposal.title || ""), identityTokens(node.title || ""));
    const aliasSim = Math.max(0, ...(node.aliases || []).map(alias => claimSimilarity(identityTokens(proposal.title || ""), identityTokens(alias))));
    const bestTitle = Math.max(titleSim, aliasSim);
    const conditions = conditionsRelation(proposal.conditions, node.conditions);
    const score = Number((0.4 * bestTitle + 0.5 * bodySim + 0.1 * (conditions === "same" ? 1 : conditions === "unknown" ? 0.5 : 0)).toFixed(4));
    const reasons: string[] = [
        `标题/别名重合 ${(bestTitle * 100).toFixed(0)}%`,
        `正文重合 ${(bodySim * 100).toFixed(0)}%`,
        conditions === "same" ? "适用条件相同" : conditions === "different" ? "适用条件不同" : "适用条件未评估（不可视为无条件）",
    ];
    const conflict = directionConflict(normalizeIdentityText(proposal.body || ""), normalizeIdentityText(node.body || ""))
        || (negationConflict(normalizeIdentityText(proposal.body || ""), normalizeIdentityText(node.body || "")) && bodySim >= 0.25);
    if (conflict) reasons.push("否定/方向词相反（可能互相矛盾）");
    let verdict: IdentityVerdict;
    if (score < 0.18) {
        verdict = "unrelated";
    } else if (conflict && bodySim >= 0.25) {
        verdict = "contradiction";
    } else if (conditions === "different" && bodySim >= 0.3) {
        verdict = "range-different";
    } else if (conditions !== "different" && ((bestTitle >= 0.35 && bodySim >= 0.1) || bodySim >= 0.35
        || bestTitle >= 0.6 || score >= 0.35 || (bestTitle >= 0.2 && bodySim >= 0.15 && score >= 0.22))) {
        verdict = "synonym";
    } else {
        verdict = "related";
    }
    return {id: node.id, score, verdict, conditions, reasons};
}

/** Rank candidate identities for a proposal; `unrelated` is filtered out. */
export function rankIdentityCandidates(proposal: IdentityProposalLike, nodes: IdentityNodeLike[], options: {
    limit?: number; minScore?: number; kinds?: KnowledgeKind[];
} = {}): IdentityMatch[] {
    const limit = Math.max(1, Math.min(20, options.limit || 6));
    const minScore = options.minScore ?? 0.12;
    const kinds = options.kinds ? new Set(options.kinds) : null;
    return nodes
        .filter(node => !kinds || kinds.has(node.kind))
        .map(node => classifyIdentity(proposal, node))
        .filter(match => match.verdict !== "unrelated" && match.score >= minScore)
        .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
        .slice(0, limit);
}

/**
 * Full-project fallback recall. The prompt catalog is character-capped, so this scans every
 * non-superseded node in the project instead of relying on the (possibly truncated) catalog.
 */
export function recallIdentityCandidates(state: KnowledgeState, projectId: string, proposal: IdentityProposalLike,
    options: {limit?: number; minScore?: number; kinds?: KnowledgeKind[]} = {}): IdentityMatch[] {
    const nodes: IdentityNodeLike[] = Object.values(state.nodes)
        .filter(node => node.projectId === projectId && node.status !== "superseded")
        .map(node => ({id: node.id, kind: node.kind, title: node.title, aliases: node.aliases,
            body: node.body, conditions: node.conditions, updatedAt: node.updatedAt}));
    return rankIdentityCandidates(proposal, nodes, options);
}

/**
 * Prompt-safe hint block for the current turn. It states explicitly that ranking is not evidence and
 * not a merge decision, so the model can prefer an existing ID without treating similarity as truth.
 */
export function identityHintsForTurn(state: KnowledgeState, projectId: string, text: string, limit = 5): string {
    const matches = recallIdentityCandidates(state, projectId, {body: text, title: ""}, {limit});
    if (!matches.length) return "";
    const byId = new Map(Object.values(state.nodes).map(node => [node.id, node]));
    const lines = matches.map(match => {
        const node = byId.get(match.id);
        if (!node) return "";
        return `${node.id} | ${node.kind} | ${node.title.slice(0, 80)}${node.conditions ? ` | 条件：${node.conditions.slice(0, 60)}` : ""} | 本地判定：${match.verdict} | 分数：${match.score}${match.reasons.length ? `（${match.reasons.join("；")}）` : ""}`;
    }).filter(Boolean);
    return `本地相近候选（仅为文本重合排序，不代表同义、已证实或应合并；引用前仍须人工审阅）：\n${lines.join("\n")}`;
}
