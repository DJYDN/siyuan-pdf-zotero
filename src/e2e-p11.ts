import type PdfZoteroPlugin from "./index";
import {e2eSleep as sleep} from "./e2e-utils";
import {renderQaMarkdown} from "./qa/render";

/**
 * P11: math rendering in Q&A answers, through the real Lute + KaTeX pipeline.
 *
 * Models emit `$...$`, `$$...$$`, `\(...\)` and `\[...\]`. The bracket forms used to survive Markdown
 * as literal brackets and show raw TeX in the answer, so this renders sample answers in the live
 * renderer and checks the typeset output.
 */

interface P11Report {
    ok: boolean;
    at: string;
    steps: Array<{name: string; at: string; data?: any}>;
    error?: string;
}

export async function runP11E2E(
    plugin: PdfZoteroPlugin,
    onProgress?: (report: P11Report) => Promise<void>,
): Promise<P11Report> {
    const report: P11Report = {ok: false, at: new Date().toISOString(), steps: []};
    const step = (name: string, data?: any) => {
        report.steps.push({name, at: new Date().toISOString(), data});
        void onProgress?.(JSON.parse(JSON.stringify(report)) as P11Report);
    };
    const host = document.createElement("div");
    host.style.position = "fixed";
    host.style.left = "-10000px";
    document.body.append(host);
    try {
        const samples: Array<{name: string; markdown: string; expectMin: number}> = [
            {
                name: "bracket-display-and-inline",
                markdown: "给出复电模量：\\[\nM^*=\\frac{1}{\\varepsilon^*}=M'+jM''\n\\]\n并讨论 \\(\\omega_m\\) 与弛豫时间 \\(\\tau\\) 的关系。",
                expectMin: 3,
            },
            {
                name: "dollar-forms",
                markdown: "结果 $$x^2+y^2$$ 与 $a\\neq b$。",
                expectMin: 2,
            },
            {
                name: "list-item-math",
                markdown: "- 复电模量定义：\\[M^*=M'+jM''\\]\n- 峰值频率 \\(\\omega_m\\) 给出弛豫时间",
                expectMin: 2,
            },
        ];
        const results: any[] = [];
        for (const sample of samples) {
            host.innerHTML = renderQaMarkdown(sample.markdown);
            await sleep(60);
            const katexCount = host.querySelectorAll(".katex").length;
            const visible = (host.textContent || "").replace(/\s+/g, " ");
            results.push({
                sample: sample.name,
                katexCount,
                visibleHead: visible.slice(0, 100),
                rawDisplayDelimiter: visible.includes("\\[") || visible.includes("\\]"),
                rawInlineDelimiter: visible.includes("\\(") || visible.includes("\\)"),
                rawFracLeak: visible.includes("\\frac"),
            });
            if (katexCount < sample.expectMin) {
                throw new Error(`${sample.name}: 只渲染了 ${katexCount} 个公式（期望 ≥${sample.expectMin}）`);
            }
            if (visible.includes("\\[") || visible.includes("\\]") || visible.includes("\\(") || visible.includes("\\)")) {
                throw new Error(`${sample.name}: 定界符仍以原文出现`);
            }
        }
        step("samples", {results});
        // Citation brackets must keep working: they are not math.
        host.innerHTML = renderQaMarkdown("依据 [p.4~p.5] 与 [图 3]，这里没有公式。");
        await sleep(60);
        const citationText = host.textContent || "";
        step("citations", {katexCount: host.querySelectorAll(".katex").length, text: citationText.slice(0, 80)});
        if (host.querySelectorAll(".katex").length !== 0) {
            throw new Error("引用方括号被误当成公式");
        }
        if (!citationText.includes("[p.4~p.5]")) {
            throw new Error("引用页码被破坏");
        }
        report.ok = true;
        step("done");
        return report;
    } catch (error: any) {
        report.error = error?.stack || error?.message || String(error);
        step("error", {message: error?.message || String(error)});
        return report;
    } finally {
        host.remove();
    }
}
