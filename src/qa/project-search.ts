import {queryTerms, scoreText, termIdf} from "./context";
import {pageTextFromItems} from "./text";

/** Rebuildable full-text cache, separate from authoritative knowledge. */
export interface PdfKnowledgeIndex {
    version: 1;
    attachmentId: string;
    fingerprint: string;
    mtimeMs: number;
    builtAt: number;
    pages: Array<{page: number; text: string}>;
}

export interface IndexedPassage {
    attachmentId: string;
    fingerprint: string;
    page: number;
    text: string;
    score: number;
}

export interface PdfTextSource {
    numPages: number;
    getPage: (page: number) => Promise<{getTextContent: () => Promise<{items: any[]}>}>;
}

/** Extract every page before committing an index; failures never yield partial data. */
export async function extractPdfPageTexts(
    pdf: PdfTextSource, onProgress?: (done: number, total: number) => void, signal?: AbortSignal,
): Promise<PdfKnowledgeIndex["pages"]> {
    const total = pdf.numPages;
    if (!Number.isInteger(total) || total < 1) throw new Error("PDF 没有可索引的页面");
    const pages: PdfKnowledgeIndex["pages"] = [];
    let next = 1;
    let done = 0;
    let totalChars = 0;
    const worker = async () => {
        while (next <= total) {
            if (signal?.aborted) throw new Error("已取消全文索引");
            const pageNumber = next++;
            const page = await pdf.getPage(pageNumber);
            const content = await page.getTextContent();
            if (signal?.aborted) throw new Error("已取消全文索引");
            const text = pageTextFromItems(content.items);
            totalChars += text.length;
            if (totalChars > 10_000_000) throw new Error("PDF 文本超过 1000 万字符，未保存不完整索引");
            pages.push({page: pageNumber, text});
            onProgress?.(++done, total);
        }
    };
    // Wait for all workers even if one fails: the caller must not destroy the PDF mid-read.
    const outcomes = await Promise.allSettled(Array.from({length: Math.min(total, 4)}, worker));
    const failure = outcomes.find((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected");
    if (failure) throw failure.reason;
    if (signal?.aborted) throw new Error("已取消全文索引");
    pages.sort((a, b) => a.page - b.page);
    if (pages.length !== total) throw new Error("PDF 页面提取不完整，未保存索引");
    return pages;
}

export function normalizePdfKnowledgeIndex(raw: any): PdfKnowledgeIndex | null {
    if (!raw || raw.version !== 1 || typeof raw.attachmentId !== "string" || !raw.attachmentId
        || typeof raw.fingerprint !== "string" || !raw.fingerprint
        || !Array.isArray(raw.pages)) return null;
    const pages = raw.pages.filter((item: any) => Number.isInteger(item?.page) && item.page > 0 && typeof item?.text === "string");
    if (pages.length !== raw.pages.length || pages.reduce((sum: number, item: any) => sum + item.text.length, 0) > 10_000_000
        || pages.some((item: any, index: number) => item.page !== index + 1)) return null;
    return {version: 1, attachmentId: raw.attachmentId, fingerprint: raw.fingerprint,
        mtimeMs: Number(raw.mtimeMs) || 0, builtAt: Number(raw.builtAt) || 0, pages};
}

function passageAroundTerms(text: string, terms: string[], maxLength = 1200): string {
    const normalized = text.toLocaleLowerCase();
    const positions = terms.map(term => normalized.indexOf(term)).filter(position => position >= 0);
    const center = positions.length ? Math.min(...positions) : 0;
    const start = Math.max(0, center - Math.round(maxLength * .25));
    const slice = text.slice(start, start + maxLength).trim();
    return `${start ? "…" : ""}${slice}${start + maxLength < text.length ? "…" : ""}`;
}

/** Search only project members; snippets retain PDF identity and physical page number. */
export function searchProjectIndexes(indexes: PdfKnowledgeIndex[], query: string, currentAttachmentId = "", limit = 5): IndexedPassage[] {
    const terms = queryTerms(query);
    if (!terms.length) return [];
    const entries = indexes.filter(index => index.attachmentId !== currentAttachmentId)
        .flatMap(index => index.pages.map(page => ({attachmentId: index.attachmentId, fingerprint: index.fingerprint, ...page})))
        .filter(page => page.text.trim());
    const idf = termIdf(entries.map(item => item.text), terms);
    const ranked = entries.map(item => ({...item, score: scoreText(item.text, terms, idf)}))
        .filter(item => item.score > 0)
        .sort((a, b) => b.score - a.score || a.attachmentId.localeCompare(b.attachmentId) || a.page - b.page);
    const selected: typeof ranked = [];
    const perPdf = new Map<string, number>();
    for (const item of ranked) {
        if ((perPdf.get(item.attachmentId) || 0) >= 2) continue;
        selected.push(item);
        perPdf.set(item.attachmentId, (perPdf.get(item.attachmentId) || 0) + 1);
        if (selected.length >= Math.max(1, Math.min(10, limit))) break;
    }
    return selected
        .map(item => ({attachmentId: item.attachmentId, fingerprint: item.fingerprint, page: item.page,
            text: passageAroundTerms(item.text, terms), score: item.score}));
}
