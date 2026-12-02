/**
 * Fields written into the SiYuan database when collecting a paper.
 *
 * Every column is produced by one resolver with an explicit fallback chain, so a paper collected
 * later (different vocabulary, no TLDR, no open-access copy) still fills as much as it can instead
 * of leaving blank cells. The chain is data-driven from whatever the sources returned; nothing here
 * is special-cased per paper.
 */
import type {GraphPaper} from "./types";
import type {S2Paper} from "./semanticscholar";

/** Column definition: name, SiYuan key type, and the value to write (empty string = skip). */
export interface CollectColumn {
    name: string;
    type: "text" | "number" | "url" | "select" | "mSelect";
    value: string | number;
}

/**
 * The column names and types the collector expects. Used to auto-create missing columns, so the
 * schema lives next to the fallback logic instead of being duplicated in the dialog.
 */
export function collectColumnSchema(): Array<[string, string]> {
    return [
        ["作者", "text"],
        ["年份", "number"],
        ["来源", "text"],
        ["被引", "number"],
        ["DOI", "url"],
        ["OpenAlex", "url"],
        ["PDF", "url"],
        ["关键词", "text"],
        ["分类", "text"],
        ["等级", "text"],
        ["TLDR", "text"],
        ["摘要", "text"],
    ];
}

/** Reduce an abstract to a readable one-sentence stand-in for the TLDR column. */
export function firstSentence(text: string, limit = 220): string {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    // Cut at the first sentence end, but only when it leaves a usable amount of text.
    const match = /^(.{40,}?[.!?。！？])\s/.exec(clean);
    const sentence = match ? match[1] : clean;
    return sentence.length > limit ? `${sentence.slice(0, limit - 1)}…` : sentence;
}

/**
 * Citation tier. Bands are absolute counts rather than percentiles so the label is stable across
 * fields with very different citation densities; the numbers are documented in the settings help.
 */
export function citationTier(citations: number): string {
    const n = Number(citations) || 0;
    if (n >= 1000) return "S";
    if (n >= 300) return "A";
    if (n >= 100) return "B";
    if (n >= 30) return "C";
    return "D";
}

const normalizeDoi = (value: string | undefined): string =>
    String(value || "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").trim();

/**
 * Build every column for one paper.
 *
 * Fallback chains:
 *  - TLDR    : Semantic Scholar tldr → first sentence of the abstract → skipped
 *  - 摘要     : Semantic Scholar abstract → OpenAlex abstract → skipped
 *  - PDF     : S2 open-access PDF → DOI landing page (so the cell is never empty when a DOI exists)
 *  - 关键词   : OpenAlex keywords → S2 fieldsOfStudy → skipped
 *  - 分类     : OpenAlex primary topic → S2 fieldsOfStudy[0] → skipped
 *  - 等级     : citation tier computed from whichever citation count is available
 */
export function buildCollectColumns(input: {
    paper: GraphPaper;
    s2: S2Paper | null;
    keywords: string;
    category: string;
}): CollectColumn[] {
    const {paper, s2} = input;
    const keywordText = String(input.keywords || "").trim() || (s2?.fieldsOfStudy || []).join("; ");
    const categoryText = String(input.category || "").trim() || String(s2?.fieldsOfStudy?.[0] || "").trim();
    const doi = normalizeDoi(paper.doi || s2?.doi);
    const citations = Number(paper.citations) || Number(s2?.citationCount) || 0;
    const year = Number(paper.year) || Number(s2?.year) || 0;
    const authors = (paper.authors?.length ? paper.authors : s2?.authors || []).join("; ");
    const venue = paper.venue || s2?.venue || "";
    const abstractText = String(s2?.abstract || "").trim() || String(paper.abstract || "").trim();
    const tldr = String(s2?.tldr || "").trim() || firstSentence(abstractText);
    const pdf = String(s2?.pdfUrl || "").trim() || (doi ? `https://doi.org/${doi}` : "");

    return [
        {name: "作者", type: "text", value: authors},
        {name: "年份", type: "number", value: year},
        {name: "来源", type: "text", value: venue},
        {name: "被引", type: "number", value: citations},
        {name: "DOI", type: "url", value: doi ? `https://doi.org/${doi}` : ""},
        {name: "OpenAlex", type: "url", value: paper.id ? `https://openalex.org/${paper.id}` : ""},
        {name: "PDF", type: "url", value: pdf},
        {name: "关键词", type: "text", value: keywordText},
        {name: "分类", type: "text", value: categoryText},
        {name: "等级", type: "text", value: citationTier(citations)},
        {name: "TLDR", type: "text", value: tldr},
        {name: "摘要", type: "text", value: abstractText},
    ];
}

/** Payload shape the kernel expects for one cell, by column type. */
export function cellValue(column: CollectColumn): Record<string, any> {
    if (column.type === "number") {
        const value = Number(column.value) || 0;
        return {number: {content: value, isNotEmpty: value !== 0}};
    }
    if (column.type === "url") return {url: {content: String(column.value || "")}};
    return {text: {content: String(column.value ?? "")}};
}

/** True when the column has nothing worth writing (an empty cell should stay untouched). */
export function isEmptyColumn(column: CollectColumn): boolean {
    if (column.type === "number") return !Number(column.value);
    return !String(column.value ?? "").trim();
}
