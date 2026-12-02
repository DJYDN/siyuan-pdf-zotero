import test from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";

if (!globalThis.window || !globalThis.document) {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {url: "http://127.0.0.1:6806/", pretendToBeVisual: true});
    Object.defineProperty(globalThis, "window", {value: dom.window, configurable: true});
    Object.defineProperty(globalThis, "document", {value: dom.window.document, configurable: true});
    Object.defineProperty(globalThis, "DOMParser", {value: dom.window.DOMParser, configurable: true});
}

const {renderQaMarkdown} = await import("../../.test-build/qa-render.mjs");

test("dollar delimiters still render as typeset math", () => {
    const html = renderQaMarkdown("结果是 $$x^2+y^2$$ 且 $a\\neq b$。");
    assert.match(html, /class="katex"/);
    assert.ok(!html.includes("$$"), "display delimiters are consumed");
    assert.ok(!html.includes("$a\\neq b$"), "inline delimiters are consumed");
});

test("LaTeX bracket delimiters render instead of showing raw TeX", () => {
    // Models frequently emit \[ ... \] / \( ... \); Markdown would otherwise turn these into
    // literal brackets and the answer would display raw LaTeX.
    const html = renderQaMarkdown("给出复电模量：\\[\nM^*=\\frac{1}{\\varepsilon^*}\n\\]\n并讨论 \\(\\omega_m\\) 的物理意义。");
    assert.match(html, /class="katex"/, "math is typeset");
    // KaTeX keeps the source TeX in a MathML annotation, so inspect visible text rather than markup.
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("annotation").forEach(node => node.remove());
    const visible = doc.body.textContent || "";
    assert.ok(!visible.includes("\\frac"), "raw TeX does not leak into the visible answer");
    assert.ok(!visible.includes("\\["), "display delimiters are consumed");
    assert.ok(!visible.includes("\\("), "inline delimiters are consumed");
});

test("bracket math inside a list item still renders", () => {
    const html = renderQaMarkdown("- 复电模量定义：\\[M^*=M'+jM''\\]\n- 弛豫时间 \\(\\tau\\) 由峰值频率给出");
    assert.match(html, /class="katex"/);
    assert.ok(!html.includes("M^*=M'+jM''"), "the list item formula is not left as source");
});

test("math inside fenced and inline code is never typeset", () => {
    const html = renderQaMarkdown("```js\nconst tex = \"$$x^2$$\";\n```\n\n行内 `$y$` 保持代码。");
    assert.equal((html.match(/class="katex"/g) || []).length, 0, "code blocks are not math");
    assert.match(html, /<pre><code>/);
    assert.match(html, /\$\$x\^2\$\$/);
    assert.match(html, /<code>\$y\$<\/code>/);
});

test("currency and escaped dollars are not mistaken for math", () => {
    const html = renderQaMarkdown("价格 $5 and $6 美元；转义 \\$x\\$ 仍是文字。");
    assert.equal((html.match(/class="katex"/g) || []).length, 0);
    assert.match(html, /\$5 and \$6/);
    assert.match(html, /\$x\$/);
    assert.doesNotMatch(html, /\\\$/, "the escape marker does not leak");
});

test("explicit inline math and simple dollar math still render", () => {
    const html = renderQaMarkdown("行内 $x$、$E=mc^2$ 与 \\(a+b\\)。");
    assert.ok(((html.match(/class="katex"/g) || []).length) >= 3);
});

test("malicious markdown is sanitized", () => {
    const html = renderQaMarkdown("<script>alert(1)</script><img src=x onerror=alert(2)> [x](javascript:alert(3))");
    const doc = new DOMParser().parseFromString(html, "text/html");
    assert.equal(doc.querySelector("script"), null, "script tags never survive");
    for (const node of doc.querySelectorAll("*")) {
        for (const attr of Array.from(node.attributes)) {
            assert.doesNotMatch(attr.name, /^on/i, "event handler attributes are stripped");
            assert.doesNotMatch(attr.value, /javascript:/i, "javascript URLs are stripped");
        }
    }
});

test("oversized formulas fall back to literal code instead of freezing the UI", () => {
    const huge = "a".repeat(4500);
    const html = renderQaMarkdown(`$$${huge}$$`);
    assert.equal((html.match(/class="katex"/g) || []).length, 0);
    assert.match(html, /<pre><code>/);
});

test("invalid LaTeX never throws and never leaves raw TeX as the only output", () => {
    const html = renderQaMarkdown("$$\frac{$$ 以及 $x^2$");
    assert.equal(typeof html, "string");
    assert.ok(html.length > 0);
    assert.match(html, /katex/);
});

test("citations and plain brackets are not mistaken for math", () => {
    const html = renderQaMarkdown("这一段依据 [p.4~p.5]，另见 [图 3]。");
    assert.ok(!html.includes("katex"), "no math is produced");
    assert.match(html, /\[p\.4~p\.5\]/);
    assert.match(html, /图 3/);
});
