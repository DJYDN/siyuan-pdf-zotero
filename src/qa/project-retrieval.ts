import {queryTerms, scoreText, termIdf} from "./context";
import {searchProjectIndexes, type IndexedPassage, type PdfKnowledgeIndex} from "./project-search";

/** Bounded project search: never load every full-text PDF into memory at once. */
export async function retrieveProjectPassages(
    attachmentIds: string[], currentAttachmentId: string, query: string,
    loadIndex: (attachmentId: string) => Promise<PdfKnowledgeIndex | null>, limit = 4,
    onProgress?: (done: number, total: number) => void,
): Promise<IndexedPassage[]> {
    const ids = [...new Set(attachmentIds)].filter(id => id && id !== currentAttachmentId);
    const candidates: IndexedPassage[] = [];
    let next = 0;
    let done = 0;
    const worker = async () => {
        while (next < ids.length) {
            const attachmentId = ids[next++];
            try {
                const index = await loadIndex(attachmentId);
                if (index) candidates.push(...searchProjectIndexes([index], query, currentAttachmentId, 2));
            } catch (error) {
                console.warn("[pdf-zotero] project index lookup failed", attachmentId, error);
            } finally {
                onProgress?.(++done, ids.length);
            }
        }
    };
    await Promise.all(Array.from({length: Math.min(2, ids.length)}, worker));
    const terms = queryTerms(query);
    const idf = termIdf(candidates.map(item => item.text), terms);
    return candidates.map(item => ({...item, score: scoreText(item.text, terms, idf)}))
        .sort((a, b) => b.score - a.score || a.attachmentId.localeCompare(b.attachmentId) || a.page - b.page)
        .slice(0, Math.max(1, Math.min(10, limit)));
}
