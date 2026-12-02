import {openPdfDocument} from "../pdf/pdfjs";
import {loadAttachmentBytes} from "../pdf/source";
import type {PdfAttachment} from "../types";
import {extractPdfPageTexts, type PdfKnowledgeIndex} from "./project-search";

/** Rebuildable search data, stored separately from the authoritative knowledge graph. */
export async function buildPdfKnowledgeIndex(
    attachment: PdfAttachment, onProgress?: (done: number, total: number) => void,
    signal?: AbortSignal,
): Promise<PdfKnowledgeIndex> {
    if (signal?.aborted) throw new Error("已取消全文索引");
    const loaded = await loadAttachmentBytes(attachment);
    const opened = await openPdfDocument(loaded.bytes);
    try {
        const pages = await extractPdfPageTexts(opened.pdf, onProgress, signal);
        return {version: 1, attachmentId: attachment.id, fingerprint: loaded.fingerprint,
            mtimeMs: loaded.mtimeMs, builtAt: Date.now(), pages};
    } finally {
        await opened.destroy();
    }
}

