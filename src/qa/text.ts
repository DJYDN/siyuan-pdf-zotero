/**
 * Page-text reconstruction for PDF Q&A.
 *
 * pdf.js returns text as a flat stream of positioned fragments. Joining them with a single space
 * (the old behaviour) destroyed every line boundary, which broke section detection — headings are
 * matched at line starts — and made citations look like they pointed at walls of text. This module
 * rebuilds lines from the item geometry so downstream code sees something close to the real page.
 */

export interface PdfTextItemLike {
    str?: string;
    hasEOL?: boolean;
    /** pdf.js text matrix; index 5 is the baseline y in device space. */
    transform?: number[];
}

/** Below this vertical delta two fragments sit on the same line. */
const LINE_TOLERANCE = 1.5;

function needsSpace(left: string, right: string): boolean {
    // Latin words must not be glued together; CJK never needs the padding and would look wrong.
    if (/[A-Za-z0-9]$/.test(left) && /^[A-Za-z0-9]/.test(right)) return true;
    // pdf.js sometimes splits right after a mark: "results," + "which" would otherwise become
    // "results,which" and hide a word boundary from retrieval and from copied text.
    return /[,;:.!?)\]]$/.test(left) && /^[A-Za-z0-9]/.test(right);
}

/**
 * Rebuild page text with real line breaks. Fragments sharing a baseline are joined into one line;
 * a y change or an explicit `hasEOL` starts a new one.
 */
export function pageTextFromItems(items: PdfTextItemLike[] | undefined | null): string {
    const lines: string[] = [];
    let current = "";
    let lastY: number | null = null;
    const flush = () => {
        const line = current.replace(/[ \t\u00a0]+/g, " ").trim();
        if (line) lines.push(line);
        current = "";
    };
    for (const item of items || []) {
        const str = String(item?.str ?? "");
        const rawY = Array.isArray(item?.transform) ? Number(item.transform[5]) : NaN;
        const y = Number.isFinite(rawY) ? rawY : null;
        if (y !== null && lastY !== null && Math.abs(y - lastY) > LINE_TOLERANCE) {
            flush();
            lastY = null;
        }
        if (y !== null) lastY = y;
        if (str) current = current && needsSpace(current, str) ? `${current} ${str}` : `${current}${str}`;
        if (item?.hasEOL) {
            flush();
            lastY = null;
        }
    }
    flush();
    return lines.join("\n");
}

/** Collapse whitespace in a captured selection so duplicates and snippets stay comparable. */
export function normalizeSelectionText(text: string): string {
    return String(text || "").replace(/\s+/g, " ").trim();
}

/** Short single-line preview of a passage, for the attachment banner. */
export function selectionSnippet(text: string, max = 140): string {
    const flat = normalizeSelectionText(text);
    return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}
