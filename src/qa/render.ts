import katex from "katex";
import {pluginAssetUrl} from "../runtime";

function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch] as string));
}

/** Render AI Markdown with SiYuan's own Lute engine so headings, lists,
 * tables, code and math look like normal note content. */
let katexCssLoaded = false;
function ensureKatexCss(): void {
    if (katexCssLoaded) return;
    katexCssLoaded = true;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = pluginAssetUrl("katex.min.css");
    document.head.append(link);
}

/**
 * Math delimiters models actually emit: `$$..$$` / `$..$` plus the LaTeX bracket forms `\[..\]`
 * (display) and `\(..\)` (inline). Without the bracket forms Markdown turns the delimiters into
 * literal `[ ]` / `( )` and the answer shows raw TeX.
 */
const MATH_PATTERN = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^$\n]+?)\$|\\\(([\s\S]+?)\\\)/g;
/** Fenced and inline code must be extracted before math, otherwise `$...$` inside code renders. */
const CODE_PATTERN = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g;
const ESCAPED_DOLLAR = "PZQAESCAPEDDOLLARPLACEHOLDER";
const MAX_MATH_CHARS = 4000;

/**
 * `$...$` is ambiguous (currency, prose). Only treat it as math when the content looks like TeX.
 * Explicit `\(...\)` / `\[...\]` delimiters are unambiguous and always rendered.
 */
function looksLikeInlineMath(tex: string): boolean {
    const value = tex.trim();
    if (!value) return false;
    if (/[\\^_{}=<>+\-*/]|[\u0370-\u03ff\u2190-\u22ff]/.test(value)) return true;
    // Pure numbers/currency or multi-word prose is not math.
    if (/\s/.test(value)) return false;
    return true;
}

function mathToken(index: number): string {
    return `PZQAMATH${index}TOKEN`;
}

function codeToken(index: number): string {
    return `PZQACODE${index}TOKEN`;
}

function escapeCode(raw: string): string {
    if (raw.startsWith("```") || raw.startsWith("~~~")) {
        const body = raw.replace(/^(```|~~~)[^\n]*\n?/, "").replace(/(```|~~~)\s*$/, "");
        return `<pre><code>${escapeHtml(body)}</code></pre>`;
    }
    return `<code>${escapeHtml(raw.slice(1, -1))}</code>`;
}

function renderMath(tex: string, display: boolean, raw: string): string {
    if (tex.length > MAX_MATH_CHARS) {
        // Oversized TeX is not worth a potential UI freeze; show it as literal code instead.
        return display ? `<pre><code>${escapeHtml(raw)}</code></pre>` : `<code>${escapeHtml(raw)}</code>`;
    }
    try {
        return katex.renderToString(tex, {displayMode: display, throwOnError: false, strict: false});
    } catch (error) {
        console.warn("[pdf-zotero] KaTeX failed", tex.slice(0, 120), error);
        return escapeHtml(raw);
    }
}

export function renderQaMarkdown(markdown: string): string {
    ensureKatexCss();
    // Literal `\$` must stay a dollar sign and must not open a math span.
    let text = String(markdown || "").replace(/\\\$/g, ESCAPED_DOLLAR);
    const codes: Array<{token: string; raw: string}> = [];
    text = text.replace(CODE_PATTERN, raw => {
        const token = codeToken(codes.length);
        codes.push({token, raw});
        return token;
    });
    const math: Array<{token: string; tex: string; display: boolean; raw: string}> = [];
    text = text.replace(MATH_PATTERN, (raw, displayTex, displayBracket, inlineTex, inlineParen) => {
        const explicitInline = inlineParen !== undefined;
        const display = displayTex !== undefined || displayBracket !== undefined;
        const tex = String(displayTex ?? displayBracket ?? inlineTex ?? inlineParen ?? "");
        if (!display && !explicitInline && !looksLikeInlineMath(tex)) return raw;
        const token = mathToken(math.length);
        math.push({token, tex, display, raw});
        return token;
    });
    const Lute = (window as any).Lute;
    let html = "";
    try {
        const lute = Lute?.New?.();
        if (lute?.Md2HTML) {
            html = String(lute.Md2HTML(text) || "");
        } else if (lute?.Md2BlockDOM) {
            html = String(lute.Md2BlockDOM(text) || "");
        }
    } catch {
        html = "";
    }
    if (!html) {
        html = `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`;
    }
    html = sanitize(html);
    for (const item of math) {
        html = html.split(item.token).join(renderMath(item.tex, item.display, item.raw));
    }
    // Final pass over dollar math that survived Lute; code tokens are still protected here, so
    // `$...$` inside code never becomes math. Explicit bracket math is always rendered.
    html = html.replace(MATH_PATTERN, (raw, displayTex, displayBracket, inlineTex, inlineParen) => {
        const display = displayTex !== undefined || displayBracket !== undefined;
        const tex = String(displayTex ?? displayBracket ?? inlineTex ?? inlineParen ?? "");
        if (!display && inlineParen === undefined && !looksLikeInlineMath(tex)) return raw;
        return renderMath(tex, display, raw);
    });
    for (const item of codes) {
        html = html.split(item.token).join(escapeCode(item.raw));
    }
    return html.split(ESCAPED_DOLLAR).join("$");
}

function sanitize(html: string): string {
    // DOMParser only exists in a browser/webview; unit tests and headless hosts get the raw markup.
    if (typeof DOMParser === "undefined") return html;
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("script,style,iframe,object,embed,link,meta").forEach(node => node.remove());
    doc.querySelectorAll("*").forEach(node => {
        for (const attr of Array.from(node.attributes)) {
            if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
            if ((attr.name === "href" || attr.name === "src") && /^\s*javascript:/i.test(attr.value)) {
                node.removeAttribute(attr.name);
            }
        }
    });
    return doc.body.innerHTML;
}
