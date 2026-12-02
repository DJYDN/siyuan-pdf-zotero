/**
 * Context budgeting for PDF Q&A (A-4).
 *
 * A model's context window cannot be read from the API, so the user picks a tier and this module
 * turns it into a character budget. Rough sizing: 1 token ≈ 2.5 Latin chars ≈ 1.1 CJK chars, and
 * we deliberately under-use the window to leave room for the answer and the conversation history.
 */

/** Tokens kept free for the reply, the question and previous turns. */
const ANSWER_RESERVE_RATIO = 0.35;

/** Chinese text packs far more tokens per character than Latin, so detect and size accordingly. */
function charsPerToken(text: string): number {
    const sample = text.slice(0, 4000);
    if (!sample) return 2.5;
    const cjk = (sample.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/g) || []).length;
    const ratio = cjk / sample.length;
    // Blend: pure Latin ≈ 2.5 chars/token, pure CJK ≈ 1.1 chars/token.
    return 2.5 - ratio * 1.4;
}

/**
 * Character budget for the PDF context, given the model's window.
 * The window is in tokens; the reserve keeps enough room to answer.
 */
export function contextCharBudget(windowTokens: number, sampleText = ""): number {
    const window = Math.max(2000, Math.min(400_000, Number(windowTokens) || 32000));
    const usableTokens = window * (1 - ANSWER_RESERVE_RATIO);
    const perToken = charsPerToken(sampleText);
    return Math.max(1200, Math.round(usableTokens * perToken));
}

/** Estimate the token count of a text, for reporting how much of the window is used. */
export function estimateTokens(text: string): number {
    const perToken = charsPerToken(text);
    return Math.round(String(text || "").length / perToken);
}

/** Question words that carry no retrieval signal on their own. */
const CJK_STOP_TERMS = new Set([
    "请问", "什么", "怎么", "如何", "是否", "可以", "这个", "那个", "这些", "那些",
    "文中", "本文", "一下", "为什", "么样", "哪些", "以及", "或者", "如果", "那么",
]);

const LATIN_STOP_TERMS = new Set([
    "the", "and", "for", "with", "that", "this", "what", "how", "why", "does", "did",
    "was", "were", "are", "from", "into", "about", "which", "there", "their", "have",
]);

/**
 * Retrieval terms for a question.
 *
 * The previous implementation split on whitespace and punctuation, which turns a Chinese question
 * into one long token that never occurs verbatim in a PDF — every score collapsed to the section
 * weight and body pages could never win. CJK runs are therefore also cut into overlapping
 * bigrams ("损失函数" → 损失/失函/函数), which is what character-level retrieval needs without a
 * segmenter. Latin words and numbers are kept whole.
 */
export function queryTerms(question: string, limit = 64): string[] {
    const text = String(question || "").toLowerCase();
    const terms: string[] = [];
    const seen = new Set<string>();
    const push = (term: string, stop: Set<string>) => {
        if (!term || term.length < 2 || stop.has(term) || seen.has(term)) return;
        seen.add(term);
        terms.push(term);
    };
    for (const match of text.matchAll(/[a-z][a-z0-9_-]{1,30}|\d+(?:\.\d+)?/g)) push(match[0], LATIN_STOP_TERMS);
    for (const match of text.matchAll(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g)) {
        const run = match[0];
        if (run.length < 2) continue;
        for (let index = 0; index + 1 < run.length; index += 1) push(run.slice(index, index + 2), CJK_STOP_TERMS);
    }
    return terms.slice(0, limit);
}

/**
 * Inverse document frequency per term over the collected pages.
 *
 * Without this every page mentioning "方法" ties with the one page that actually discusses the
 * question's rare term, so ranking stayed arbitrarily close to page order.
 */
export function termIdf(texts: string[], terms: string[]): Map<string, number> {
    const idf = new Map<string, number>();
    const total = Math.max(1, texts.length);
    const lowered = texts.map(text => String(text || "").toLowerCase());
    for (const term of terms) {
        let df = 0;
        for (const text of lowered) if (text.includes(term)) df += 1;
        // A term that appears nowhere keeps a high weight (it may still match an uncollected page);
        // one that appears everywhere is discounted towards zero.
        idf.set(term, Math.log(1 + total / Math.max(1, df)));
    }
    return idf;
}

/** Weighted keyword score for one chunk against the question's idf-weighted terms. */
export function scoreText(text: string, terms: string[], idf: Map<string, number>): number {
    const lowered = String(text || "").toLowerCase();
    let hits = 0;
    let score = 0;
    for (const term of terms) {
        if (!lowered.includes(term)) continue;
        hits += 1;
        score += idf.get(term) ?? 1;
    }
    // Hits drive the ranking; the sum breaks ties between pages that match equally often.
    return hits * 10 + score;
}

/** Page numbers cited as `[p.12]`, split into pages we actually sent and pages we did not. */
export interface CitationCheck {
    /** Cited pages that were part of the prompt and inside the document. */
    pages: number[];
    /** Cited pages that were never sent (or are out of range), so no link should be built. */
    unverified: number[];
}

/**
 * Validate the model's `[p.N]` markers against the pages that were actually in the prompt.
 *
 * The old code turned every marker into a link, so a hallucinated page number (or one beyond the
 * document) became a clickable citation to nowhere. Only pages that were sent and exist can be
 * linked; the rest are reported separately instead of being silently dropped.
 */
export function verifyCitations(answer: string, sentPages: Iterable<number>, numPages: number): CitationCheck {
    const limit = Number.isFinite(numPages) ? Math.max(0, Math.floor(numPages)) : 0;
    const allowed = new Set<number>();
    for (const page of sentPages) {
        const value = Math.floor(Number(page));
        if (Number.isFinite(value) && value >= 1 && value <= limit) allowed.add(value);
    }
    const cited = new Set<number>();
    for (const match of String(answer || "").matchAll(/\[p\.?\s*(\d+)\]/gi)) {
        const value = Math.floor(Number(match[1]));
        if (Number.isFinite(value) && value > 0) cited.add(value);
    }
    const pages: number[] = [];
    const unverified: number[] = [];
    for (const page of cited) {
        if (allowed.has(page)) pages.push(page);
        else unverified.push(page);
    }
    pages.sort((a, b) => a - b);
    unverified.sort((a, b) => a - b);
    return {pages, unverified};
}

/** A chunk of the document with the page it came from. */
export interface ContextChunk {
    page: number;
    text: string;
    /** Relevance score; higher wins when the budget is tight. */
    score: number;
}

/**
 * Pack chunks into the budget, highest score first, but emit them in page order so the model sees
 * the document sequentially. A chunk that would overflow is truncated rather than dropped when
 * nothing better fits, so a single long chapter still contributes.
 */
export function packContext(chunks: ContextChunk[], budget: number): {
    context: string;
    pages: number[];
    /** Exact page passages emitted to the answer model, after budget truncation. */
    passages: Array<{page: number; text: string}>;
} {
    const ranked = [...chunks].sort((a, b) => b.score - a.score || a.page - b.page);
    const kept: ContextChunk[] = [];
    let used = 0;
    for (const chunk of ranked) {
        const part = `\n\n[p.${chunk.page}]\n${chunk.text}`;
        if (used + part.length > budget) {
            const room = budget - used - `\n\n[p.${chunk.page}]\n`.length;
            if (room > 400) {
                kept.push({...chunk, text: `${chunk.text.slice(0, room)}…`});
                used = budget;
            }
            break;
        }
        kept.push(chunk);
        used += part.length;
    }
    kept.sort((a, b) => a.page - b.page);
    const context = kept.map(chunk => `\n\n[p.${chunk.page}]\n${chunk.text}`).join("");
    return {context: context.trim(), pages: [...new Set(kept.map(chunk => chunk.page))].sort((a, b) => a - b),
        passages: kept.map(chunk => ({page: chunk.page, text: chunk.text}))};
}
