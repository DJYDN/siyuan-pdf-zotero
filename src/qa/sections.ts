/**
 * Section detection for PDF Q&A (A-3).
 *
 * Academic PDFs follow a small set of heading conventions, so a regex over line starts is enough to
 * find the boundaries. Detected sections let the context builder weight abstract and conclusion
 * above body text when the budget is tight, instead of truncating whatever happens to come first.
 */
export type SectionKind = "abstract" | "introduction" | "method" | "result" | "discussion" | "conclusion" | "references" | "appendix" | "body";

export interface SectionSpan {
    kind: SectionKind;
    /** 1-based page where the heading was found. */
    page: number;
    /** Character offset within that page's text. */
    offset: number;
}

interface HeadingPattern {
    kind: SectionKind;
    pattern: RegExp;
}

/**
 * Patterns are anchored at line start and allow the usual numbering prefixes (`1.`, `II.`, `2.1`)
 * and casing. English headings dominate in PDFs even for Chinese papers, so both are covered.
 */
const HEADINGS: HeadingPattern[] = [
    {kind: "abstract", pattern: /^\s*(?:\d{1,2}[.)]?\s*)?(abstract|摘\s*要)\s*$/i},
    {kind: "introduction", pattern: /^\s*(?:\d{1,2}[.)]?\s*)?(introduction|引\s*言|前\s*言|绪\s*论)\s*$/i},
    {kind: "method", pattern: /^\s*(?:\d{1,2}(?:\.\d{1,2})*[.)]?\s*)?(materials? and methods?|methods?|methodology|experimental(?: section)?|approach|方\s*法|实\s*验)\s*$/i},
    {kind: "result", pattern: /^\s*(?:\d{1,2}(?:\.\d{1,2})*[.)]?\s*)?(results?(?: and discussion)?|findings|结\s*果)\s*$/i},
    {kind: "discussion", pattern: /^\s*(?:\d{1,2}(?:\.\d{1,2})*[.)]?\s*)?(discussion|讨\s*论)\s*$/i},
    {kind: "conclusion", pattern: /^\s*(?:\d{1,2}(?:\.\d{1,2})*[.)]?\s*)?(conclusions?(?: and future work)?|summary and conclusions?|结\s*论|总\s*结)\s*$/i},
    {kind: "references", pattern: /^\s*(?:\d{1,2}[.)]?\s*)?(references|bibliography|参考文献|引用文献)\s*$/i},
    // The trailing boundary cannot be `\b`: JS word boundaries are ASCII-only, so `附\s*录\b` can
    // never match a Chinese "附录" heading (录 is a non-word char even at end of line).
    {kind: "appendix", pattern: /^\s*(appendix|supplementary|附\s*录)(?:\s*[A-Z])?(?=\s|$)/i},
];

/**
 * Find section headings on one page. Returns spans in document order; a page may contain several
 * (for example a conclusion that starts at the bottom of a page).
 */
export function detectSections(page: number, text: string): SectionSpan[] {
    const spans: SectionSpan[] = [];
    if (!text) return spans;
    let offset = 0;
    for (const line of text.split("\n")) {
        const trimmed = line.trim();
        // A heading line is short; a long line that merely starts with the word is body text.
        if (trimmed.length > 0 && trimmed.length <= 48) {
            for (const {kind, pattern} of HEADINGS) {
                if (pattern.test(trimmed)) {
                    spans.push({kind, page, offset});
                    break;
                }
            }
        }
        offset += line.length + 1;
    }
    return spans;
}

/** Weight applied to a chunk, by the section it belongs to. */
export function sectionWeight(kind: SectionKind): number {
    switch (kind) {
        case "abstract": return 10;
        case "conclusion": return 9;
        case "introduction": return 6;
        case "discussion": return 6;
        case "result": return 5;
        case "method": return 4;
        case "body": return 3;
        case "appendix": return 1;
        case "references": return 0;
        default: return 3;
    }
}

/**
 * Resolve which section a page belongs to, given all headings in document order.
 * Pages before the first heading are treated as the title/abstract area, which is usually right.
 */
export function sectionForPage(spans: SectionSpan[], page: number): SectionKind {
    let kind: SectionKind = "body";
    for (const span of spans) {
        // A heading opens its section on the page it sits on, so `<=` is correct here: the old
        // `<` skipped exactly the page where "2. Methods" started, which is the page users ask about.
        if (span.page <= page) kind = span.kind;
        else break;
    }
    // Pages preceding every heading carry the title block and abstract.
    if (spans.length && page < spans[0].page) return "abstract";
    return kind;
}
