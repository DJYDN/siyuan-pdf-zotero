import test from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {url: "http://127.0.0.1:6806/", pretendToBeVisual: true});
globalThis.DOMParser = dom.window.DOMParser;

const {templateToMarkdown} = await import("../../.test-build/template-markdown.mjs");

const academicTemplate = `<!-- 标题 -->
<h1 style="color:#193c47; background-color:#eef9fd; padding:8px;">RoboMaster 步兵机器人</h1>

<!-- 元数据 -->
<table>
<tr><td><b>作者：</b>万为康; 胡瑢华</td></tr>
<tr><td><b>期刊：</b>机器人</td></tr>
<tr><td><b>年份：</b>2022</td></tr>
<tr><td><b>DOI：</b>10.27232/d.cnki.gnchu.2022.004014</td></tr>
</table>

<h2>研究核心</h2>
<blockquote>做了什么工作，解决了什么问题？</blockquote>
<h3>内容</h3><p></p>
<h3>创新点</h3><p></p>`;

test("academic HTML template becomes real SiYuan markdown", () => {
    const markdown = templateToMarkdown(academicTemplate);
    assert.ok(!/<\/?(h1|h2|h3|table|tr|td|blockquote|b)\b/i.test(markdown), `raw HTML left in:\n${markdown}`);
    assert.ok(!markdown.includes("<!--"), "HTML comments must be dropped");
    assert.match(markdown, /^# RoboMaster 步兵机器人$/m);
    assert.match(markdown, /^## 研究核心$/m);
    assert.match(markdown, /^### 内容$/m);
    assert.match(markdown, /^> 做了什么工作，解决了什么问题？$/m);
    assert.ok(markdown.includes("| 作者 | 万为康; 胡瑢华 |"));
    assert.ok(markdown.includes("| DOI | 10.27232/d.cnki.gnchu.2022.004014 |"));
    assert.ok(markdown.includes("| 项目 | 内容 |"), "single-cell rows become a label/value table");
});

test("empty template paragraphs are dropped", () => {
    const markdown = templateToMarkdown(academicTemplate);
    assert.ok(!/\n{3,}/.test(markdown), "no triple blank lines");
    assert.match(markdown, /### 内容\n\n### 创新点/);
});

test("multi column tables keep their header row", () => {
    const markdown = templateToMarkdown(`<table><thead><tr><th>指标</th><th>数值</th></tr></thead><tbody><tr><td>mAP</td><td>0.85</td></tr><tr><td>FPS</td><td>30</td></tr></tbody></table>`);
    assert.ok(markdown.includes("| 指标 | 数值 |"));
    assert.ok(markdown.includes("| mAP | 0.85 |"));
    assert.ok(markdown.includes("| FPS | 30 |"));
});

test("lists, inline styles and links are converted", () => {
    const markdown = templateToMarkdown(`<p>作者 <b>万为康</b>，<i>博士</i></p>
<ul><li>数据</li><li>方法<ul><li>随机森林</li></ul></li></ul>
<ol><li>第一步</li><li>第二步</li></ol>
<p><a href="https://example.org/paper">原文链接</a><br>第二行</p>`);
    assert.ok(markdown.includes("作者 **万为康**，*博士*"));
    assert.ok(markdown.includes("- 数据"));
    assert.ok(markdown.includes("- 方法\n  - 随机森林"));
    assert.ok(markdown.includes("1. 第一步"));
    assert.ok(markdown.includes("[原文链接](https://example.org/paper)\n第二行"));
});

test("pipe characters inside table cells are escaped", () => {
    const markdown = templateToMarkdown(`<table><tr><td><b>公式：</b>a | b</td></tr></table>`);
    assert.ok(markdown.includes("a \\| b"), markdown);
});

test("plain markdown templates pass through unchanged", () => {
    const source = "# 标题\n\n## 研究核心\n\n> 引用\n\n- 列表\n\n| 项目 | 内容 |\n| --- | --- |\n| 作者 | 万为康 |";
    assert.equal(templateToMarkdown(source), source);
});

test("markdown templates with inline HTML stay markdown", () => {
    const markdown = templateToMarkdown("## 标题\n\n**作者：** <i>万为康</i><br><b>年份：</b>2022");
    assert.ok(markdown.startsWith("## 标题\n\n"));
    assert.ok(markdown.includes("*万为康*"));
    assert.ok(markdown.includes("**年份：**2022"));
    assert.ok(!markdown.includes("<i>"));
});
