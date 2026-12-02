/**
 * Semantic Scholar Graph API (free tier).
 *
 * Used as a supplement to OpenAlex, never as the primary graph source:
 *  - `tldr` gives a one-sentence AI summary, which is what the database "摘要" column is best fed
 *    with instead of a truncated abstract;
 *  - `openAccessPdf` is a direct, legally-hosted PDF link when one exists.
 *
 * The unauthenticated pool is shared per IP (heavily throttled, frequent 429), so every call here
 * is best-effort: failures return null and the caller keeps whatever it already had.
 */
import {apiPost} from "../api";
import type {Settings} from "../types";

const BASE = "https://api.semanticscholar.org/graph/v1";
const FIELDS = "title,year,citationCount,tldr,openAccessPdf,externalIds,abstract,venue,authors,fieldsOfStudy";

export interface S2Paper {
    title: string;
    year?: number;
    citationCount?: number;
    tldr?: string;
    abstract?: string;
    venue?: string;
    pdfUrl?: string;
    doi?: string;
    /** Used as a keyword/category fallback when OpenAlex has no topics for the paper. */
    fieldsOfStudy?: string[];
    authors?: string[];
}

async function request(path: string, settings: Settings): Promise<any | null> {
    const url = `${BASE}${path}`;
    const headers: Array<{key: string; value: string}> = [];
    if (settings.semanticScholarApiKey) {
        headers.push({key: "x-api-key", value: settings.semanticScholarApiKey});
    }
    try {
        const data = await apiPost<any>("/network/forwardProxy", {
            url,
            method: "GET",
            timeout: 15000,
            contentType: "application/json",
            headers,
            payload: "",
        });
        // The proxy wraps the upstream payload: the JSON text lives in `body`.
        const body = data?.body ?? data?.data?.body ?? data;
        if (typeof body === "string") {
            const text = body.trim();
            if (!text.startsWith("{")) return null;
            const parsed = JSON.parse(text);
            // 429 / 404 arrive as `{error}` or `{message}`; treat them as "no data".
            return parsed?.error || parsed?.message ? null : parsed;
        }
        if (body && !body.error && !body.message) return body;
        return null;
    } catch {
        return null;
    }
}

function toPaper(raw: any): S2Paper | null {
    if (!raw || !raw.title) return null;
    const authors = Array.isArray(raw.authors)
        ? raw.authors.map((entry: any) => String(entry?.name || "").trim()).filter(Boolean)
        : [];
    const fields = Array.isArray(raw.fieldsOfStudy)
        ? raw.fieldsOfStudy.map((entry: any) => String(entry || "").trim()).filter(Boolean)
        : [];
    return {
        title: String(raw.title),
        year: Number(raw.year) || undefined,
        citationCount: Number(raw.citationCount) || undefined,
        tldr: String(raw.tldr?.text || "").trim() || undefined,
        abstract: String(raw.abstract || "").trim() || undefined,
        venue: String(raw.venue || "").trim() || undefined,
        pdfUrl: String(raw.openAccessPdf?.url || "").trim() || undefined,
        doi: String(raw.externalIds?.DOI || "").trim() || undefined,
        fieldsOfStudy: fields.length ? fields : undefined,
        authors: authors.length ? authors : undefined,
    };
}

/** Look a paper up by DOI; the most precise route when the node has one. */
export async function fetchByDoi(settings: Settings, doi: string): Promise<S2Paper | null> {
    const clean = String(doi || "").replace(/^https?:\/\/doi\.org\//i, "").trim();
    if (!clean) return null;
    return toPaper(await request(`/paper/DOI:${encodeURIComponent(clean)}?fields=${FIELDS}`, settings));
}

/** Fall back to a title search and accept only a close match, so a wrong paper is not attached. */
export async function fetchByTitle(settings: Settings, title: string, year?: number): Promise<S2Paper | null> {
    const query = String(title || "").trim();
    if (!query) return null;
    const data = await request(
        `/paper/search?query=${encodeURIComponent(query)}&limit=3&fields=${FIELDS}`,
        settings,
    );
    const results: any[] = Array.isArray(data?.data) ? data.data : [];
    const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const wanted = normalize(query);
    for (const candidate of results) {
        const got = normalize(String(candidate?.title || ""));
        if (!got) continue;
        // Require a near-identical title: search matches loosely and a same-topic paper is worse
        // than no enrichment at all.
        const similar = got === wanted || got.includes(wanted) || wanted.includes(got);
        const yearOk = !year || !candidate?.year || Math.abs(Number(candidate.year) - year) <= 1;
        if (similar && yearOk) return toPaper(candidate);
    }
    return null;
}

/** DOI first (exact), title second (guarded). Returns null when neither resolves. */
export async function fetchSemanticScholar(
    settings: Settings,
    paper: {doi?: string; title?: string; year?: number},
): Promise<S2Paper | null> {
    if (paper.doi) {
        const byDoi = await fetchByDoi(settings, paper.doi);
        if (byDoi) return byDoi;
    }
    return fetchByTitle(settings, paper.title || "", paper.year);
}
