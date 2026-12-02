import type PdfZoteroPlugin from "./index";
import {requireNode} from "./runtime";
import {e2eFixturePath, e2eSleep as sleep} from "./e2e-utils";

/**
 * P10: page sizing consistency.
 *
 * Opens a fixture whose two pages have different intrinsic sizes (A4 portrait + a wide short page)
 * and records how wide each page renders in every view mode. "Fit width" must give both pages the
 * same CSS width even when their PDF sizes differ; "fit page" may legitimately differ, which this
 * probe records rather than fails.
 */

async function waitFor<T>(fn: () => T | Promise<T>, timeoutMs = 15000, interval = 120): Promise<T> {
    const start = Date.now();
    let lastError: any;
    while (Date.now() - start < timeoutMs) {
        try {
            const value = await fn();
            if (value) return value;
        } catch (error) {
            lastError = error;
        }
        await sleep(interval);
    }
    throw new Error(`等待超时（${timeoutMs}ms）${lastError ? `：${lastError.message || lastError}` : ""}`);
}

interface P10Report {
    ok: boolean;
    at: string;
    steps: Array<{name: string; at: string; data?: any}>;
    error?: string;
    resources?: {docIds: string[]; attachmentIds: string[]; bookIds: string[]};
}

function measure(reader: any): any {
    // Ground truth is the DOM, not the reader's cached page objects: a mid-flight re-render can
    // leave those pointing at a detached node.
    const nodes = (Array.from(reader.rootElement?.querySelectorAll(".pz-page") || []) as HTMLElement[]).slice(0, 6);
    const rows: any[] = nodes.map(element => {
        const rect = element.getBoundingClientRect();
        return {
            page: Number(element.dataset.page || 0),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            baseWidth: Math.round(Number(element.dataset.baseWidth || 0)),
            baseHeight: Math.round(Number(element.dataset.baseHeight || 0)),
            layoutScale: Number(Number(element.dataset.layoutScale || 0).toFixed(3)),
            rendered: Boolean(element.querySelector(".pz-canvas")),
        };
    });
    return {
        viewMode: reader.viewMode,
        containerWidth: reader.pagesElement?.clientWidth || 0,
        rows,
        distinctWidths: [...new Set(rows.filter((row: any) => row.rendered).map((row: any) => row.width as number))].sort((a: number, b: number) => a - b),
        distinctScales: [...new Set(rows.filter((row: any) => row.rendered).map((row: any) => row.layoutScale))],
    };
}

export async function runP10E2E(
    plugin: PdfZoteroPlugin,
    onProgress?: (report: P10Report) => Promise<void>,
): Promise<P10Report> {
    const report: P10Report = {ok: false, at: new Date().toISOString(), steps: []};
    const step = (name: string, data?: any) => {
        report.steps.push({name, at: new Date().toISOString(), data});
        void onProgress?.(JSON.parse(JSON.stringify(report)) as P10Report);
    };
    const fsNode = requireNode("fs");
    const sourcePdf = e2eFixturePath("mixed-page-sizes.pdf");
    const uniquePdf = sourcePdf.replace(/\.pdf$/i, `-p10-${Date.now()}.pdf`);
    try {
        fsNode.copyFileSync(sourcePdf, uniquePdf);
        const attachment = await plugin.importLocalPath(uniquePdf);
        if (!attachment) throw new Error("failed to import mixed-page-sizes.pdf");
        report.resources = {docIds: [], attachmentIds: [attachment.id], bookIds: [attachment.bookId]};
        await plugin.openAttachmentAsync(attachment, 1);
        const reader = await waitFor(() => Array.from(document.querySelectorAll<HTMLElement>(".pz-reader"))
            .reverse()
            .find(element => element.dataset.attachmentId === attachment.id && element.getBoundingClientRect().width > 0), 15000);
        const instance: any = Array.from(((plugin as any).readers as Set<any>) || [])
            .find((item: any) => item?.attachmentId === attachment.id);
        if (!instance) throw new Error("reader instance not reachable");
        await sleep(800);
        step("reader-state", {
            readerError: instance.rootElement?.dataset?.pzReaderError || "",
            renderStage: instance.element?.dataset?.pzRenderStage || "",
            numPages: instance.pdf?.numPages ?? 0,
            pages: (instance.pages || []).slice(0, 4).map((info: any) => ({
                page: info.pageNumber,
                placeholder: info.element.classList.contains("pz-page-placeholder"),
                canvas: Boolean(info.element.querySelector(".pz-canvas")),
                width: Math.round(info.element.getBoundingClientRect().width),
            })),
        });
        // Background windows throttle the progressive queue; render page 2 explicitly.
        await instance.renderProgressivePage?.(2, instance.renderGeneration);
        await waitFor((): boolean => {
            const nodes = (Array.from(instance.rootElement?.querySelectorAll(".pz-page") || []) as HTMLElement[]);
            return nodes.length >= 2 && nodes.slice(0, 2).every(node => Boolean(node.querySelector(".pz-canvas")));
        }, 20000).catch((): boolean => false);
        // Give the layout normalizer time to run after the last page appears.
        await sleep(1200);
        await sleep(400);
        step("width-mode", measure(instance));
        // Width mode is the default; both pages must be equally wide even though their PDF sizes differ.
        const widthMode = measure(instance);
        if (widthMode.distinctWidths.length > 1) {
            const spread = widthMode.distinctWidths[widthMode.distinctWidths.length - 1] - widthMode.distinctWidths[0];
            if (spread > 2) {
                throw new Error(`「适合宽度」下两页宽度不一致（spread=${spread}px）`);
            }
        }
        // Switch to "fit page": different aspect ratios may now legitimately differ; just record it.
        instance.viewMode = "page";
        await instance.applyViewMode?.(false);
        await sleep(700);
        step("page-mode", measure(instance));
        // And back to width mode: pages must become equal again, including pages rendered at another scale.
        instance.viewMode = "width";
        await instance.applyViewMode?.(false);
        await sleep(700);
        const restored = measure(instance);
        step("width-mode-restored", restored);
        if (restored.distinctWidths.length > 1) {
            const spread = restored.distinctWidths[restored.distinctWidths.length - 1] - restored.distinctWidths[0];
            if (spread > 2) {
                throw new Error(`切回「适合宽度」后两页宽度不一致（spread=${spread}px）`);
            }
        }
        report.ok = true;
        step("done");
        return report;
    } catch (error: any) {
        report.error = error?.stack || error?.message || String(error);
        step("error", {message: error?.message || String(error)});
        return report;
    } finally {
        try {
            if (fsNode.existsSync(uniquePdf)) fsNode.unlinkSync(uniquePdf);
        } catch {
            // best effort
        }
    }
}
