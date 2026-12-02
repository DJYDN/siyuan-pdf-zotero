/**
 * Note template body conversion.
 *
 * Templates are authored as HTML (Zotero / Better Notes style), but SiYuan's
 * `createDocWithMd` only understands Markdown plus a small whitelist of inline
 * HTML tags. Feeding it raw block HTML makes Lute escape everything, so the note
 * body ends up as literal `<h1>...` text. This module converts the rendered
 * template body to SiYuan Markdown before it is written into a document.
 */

const BLOCK_TAGS = new Set([
    "address", "article", "aside", "blockquote", "dd", "div", "dl", "dt", "fieldset",
    "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
    "header", "hr", "li", "main", "nav", "ol", "p", "pre", "section", "table",
    "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
]);

const BLOCK_HTML_RE = /<(h[1-6]|p|div|section|article|table|thead|tbody|tr|td|th|blockquote|ul|ol|li|pre|hr)\b[^>]*>/i;

/** Placeholder for `<br>` so whitespace collapsing does not eat manual line breaks. */
const HARD_BREAK = "\uE000";

function escapeCell(value: string): string {
    return value.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
}

function wrapInline(content: string, open: string, close = open): string {
    if (!content.trim()) return content;
    const lead = content.match(/^\s*/)?.[0] || "";
    const trail = content.match(/\s*$/)?.[0] || "";
    return `${lead}${open}${content.trim()}${close}${trail}`;
}

function collapseWhitespace(value: string): string {
    return value.replace(/[ \t\r\n\f\v]+/g, " ");
}

function finalizeInline(value: string): string {
    return value
        .split(HARD_BREAK)
        .map(line => line.replace(/[ \t\f\v]+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

function isBlockTag(tag: string): boolean {
    return BLOCK_TAGS.has(tag);
}

function inlineNodes(nodes: ArrayLike<Node>): string {
    let out = "";
    for (const node of Array.from(nodes)) out += inlineNode(node);
    return out;
}

function inlineNode(node: Node): string {
    if (node.nodeType === 3) return collapseWhitespace(String(node.nodeValue || ""));
    if (node.nodeType !== 1) return "";
    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    switch (tag) {
        case "br":
            return HARD_BREAK;
        case "b":
        case "strong":
            return wrapInline(inlineNodes(element.childNodes), "**");
        case "i":
        case "em":
        case "cite":
            return wrapInline(inlineNodes(element.childNodes), "*");
        case "s":
        case "del":
        case "strike":
            return wrapInline(inlineNodes(element.childNodes), "~~");
        case "u":
            return wrapInline(inlineNodes(element.childNodes), "<u>", "</u>");
        case "mark":
            return wrapInline(inlineNodes(element.childNodes), "<mark>", "</mark>");
        case "sub":
            return wrapInline(inlineNodes(element.childNodes), "<sub>", "</sub>");
        case "sup":
            return wrapInline(inlineNodes(element.childNodes), "<sup>", "</sup>");
        case "code": {
            const text = element.textContent || "";
            if (!text.trim()) return "";
            return text.includes("`") ? `\`\`${text}\`\`` : `\`${text}\``;
        }
        case "a": {
            const href = element.getAttribute("href") || "";
            const text = finalizeInline(inlineNodes(element.childNodes)).replace(/\n/g, " ") || href;
            return href ? `[${text}](${href})` : text;
        }
        case "img": {
            const src = element.getAttribute("src") || "";
            const alt = element.getAttribute("alt") || "";
            return src ? `![${alt}](${src})` : "";
        }
        case "script":
        case "style":
        case "template":
            return "";
        default:
            return inlineNodes(element.childNodes);
    }
}

function renderList(element: HTMLElement, ordered: boolean, depth: number): string[] {
    const lines: string[] = [];
    const items = Array.from(element.children).filter(child => child.tagName.toLowerCase() === "li");
    items.forEach((item, index) => {
        let buffer = "";
        const nested: HTMLElement[] = [];
        for (const child of Array.from(item.childNodes)) {
            if (child.nodeType === 1) {
                const tag = (child as HTMLElement).tagName.toLowerCase();
                if (tag === "ul" || tag === "ol") {
                    nested.push(child as HTMLElement);
                    continue;
                }
                if (isBlockTag(tag)) {
                    buffer += ` ${blockText(child as HTMLElement)}`;
                    continue;
                }
            }
            buffer += inlineNode(child);
        }
        const text = finalizeInline(buffer).replace(/\n/g, " ").trim();
        const marker = ordered ? `${index + 1}.` : "-";
        const indent = "  ".repeat(depth);
        lines.push(text ? `${indent}${marker} ${text}` : `${indent}${marker}`);
        for (const child of nested) {
            lines.push(...renderList(child, child.tagName.toLowerCase() === "ol", depth + 1));
        }
    });
    return lines;
}

function renderTable(table: HTMLElement): string[] {
    const rows = Array.from(table.querySelectorAll("tr"))
        .map(row => Array.from(row.children).filter(cell => /^(TD|TH)$/.test(cell.tagName.toUpperCase())))
        .filter(cells => cells.length > 0);
    if (!rows.length) return [];
    const cellsFor = (cells: Element[]): string[] => cells.map(cell => escapeCell(finalizeInline(inlineNodes(cell.childNodes))));

    // A table whose rows all carry a single cell is the common Zotero metadata
    // layout (`<tr><td><b>作者：</b>...</td></tr>`); turn it into a two column
    // label/value table instead of an invalid one column Markdown table.
    if (rows.every(cells => cells.length === 1)) {
        const data = rows.map(cells => {
            // Label/value tables are metadata, so strip inline markup and split on
            // the first full-width or ASCII colon (`作者：万为康`).
            const raw = String((cells[0] as HTMLElement).textContent || "").replace(/\s+/g, " ").trim();
            const match = raw.match(/^([^：:]{1,24})[：:]\s*(.*)$/);
            if (!match) return ["", escapeCell(raw)];
            return [escapeCell(match[1]), escapeCell(match[2])];
        });
        return tableMarkdown(["项目", "内容"], data);
    }

    const width = Math.max(...rows.map(cells => cells.length));
    const normalized = rows.map(cells => {
        const values = cellsFor(cells);
        while (values.length < width) values.push("");
        return values.slice(0, width);
    });
    return tableMarkdown(normalized[0], normalized.slice(1));
}

function tableMarkdown(header: string[], body: string[][]): string[] {
    const width = Math.max(header.length, ...body.map(row => row.length), 1);
    const fill = (row: string[]): string[] => {
        const values = row.slice(0, width);
        while (values.length < width) values.push("");
        return values.map(value => value || " ");
    };
    const lines = [
        `| ${fill(header).join(" | ")} |`,
        `| ${new Array(width).fill("---").join(" | ")} |`,
        ...body.map(row => `| ${fill(row).join(" | ")} |`),
    ];
    return [lines.join("\n")];
}

function blockText(element: HTMLElement): string {
    return finalizeInline(inlineNodes(element.childNodes)).replace(/\n/g, " ");
}

function renderBlock(element: HTMLElement): string[] {
    const tag = element.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag.slice(1));
        const text = blockText(element);
        return text ? [`${"#".repeat(level)} ${text}`] : [];
    }
    switch (tag) {
        case "hr":
            return ["---"];
        case "pre": {
            const code = (element.textContent || "").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
            if (!code.trim()) return [];
            const className = `${element.className || ""} ${element.querySelector("code")?.className || ""}`;
            const language = className.match(/language-([\w+#-]+)/)?.[1] || "";
            return ["```" + language + "\n" + code + "\n```"];
        }
        case "blockquote": {
            const inner = renderChildren(element).join("\n\n");
            if (!inner.trim()) return [];
            return [inner.split("\n").map(line => (line ? `> ${line}` : ">")).join("\n")];
        }
        case "ul":
        case "ol": {
            const lines = renderList(element, tag === "ol", 0);
            return lines.length ? [lines.join("\n")] : [];
        }
        case "table":
            return renderTable(element);
        case "p": {
            const text = finalizeInline(inlineNodes(element.childNodes));
            return text ? [text] : [];
        }
        default:
            return renderChildren(element);
    }
}

function renderChildren(element: Element): string[] {
    const blocks: string[] = [];
    let pending = "";
    const flush = (): void => {
        const text = finalizeInline(pending);
        if (text) blocks.push(text);
        pending = "";
    };
    for (const node of Array.from(element.childNodes)) {
        if (node.nodeType === 1) {
            const child = node as HTMLElement;
            const tag = child.tagName.toLowerCase();
            if (isBlockTag(tag)) {
                flush();
                blocks.push(...renderBlock(child));
                continue;
            }
        }
        pending += inlineNode(node);
    }
    flush();
    return blocks.filter(block => block.trim().length > 0);
}

function convertWithDom(source: string): string {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<!doctype html><html><body>${source}</body></html>`, "text/html");
    const blocks = renderChildren(doc.body);
    return blocks.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Markdown templates may contain inline HTML only; convert just those tags. */
function convertInlineOnly(source: string): string {
    return source
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<(b|strong)>(.*?)<\/\1>/gis, (_, __, inner: string) => wrapInline(inner, "**"))
        .replace(/<(i|em|cite)>(.*?)<\/\1>/gis, (_, __, inner: string) => wrapInline(inner, "*"))
        .replace(/<(s|del|strike)>(.*?)<\/\1>/gis, (_, __, inner: string) => wrapInline(inner, "~~"))
        .replace(/<code>(.*?)<\/code>/gis, (_, inner: string) => (inner.includes("`") ? `\`\`${inner}\`\`` : `\`${inner}\``))
        .trim();
}

function stripTags(source: string): string {
    return source
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<\/(p|div|h[1-6]|tr|blockquote|li)>/gi, "\n\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

/**
 * Convert a rendered template body to SiYuan Markdown.
 * Pure Markdown input (no block HTML) is returned untouched so hand-written
 * Markdown templates keep working.
 */
export function templateToMarkdown(content: string): string {
    const source = String(content || "").trim();
    if (!source) return "";
    if (!BLOCK_HTML_RE.test(source)) return convertInlineOnly(source);
    if (typeof DOMParser === "undefined") return stripTags(source);
    return convertWithDom(source);
}
