import type PdfZoteroPlugin from "./index";
import {requireNode} from "./runtime";
import {e2eFixturePath, e2eSleep as sleep} from "./e2e-utils";

/**
 * P5: layering diagnostic for the floating Q&A panel.
 *
 * The panel is `position:absolute` inside `.pz-body`, so it should be trapped in the reader's
 * stacking context. This probe records where it actually lands, which ancestor establishes the
 * stacking context, and whether it paints outside the reader box. It is read-only apart from
 * toggling the panel open/floating once.
 */

async function waitFor<T>(fn: () => T | Promise<T>, timeoutMs = 15000, interval = 120): Promise<T> {
    const start = Date.now();
    let lastError: any;
    while (Date.now() - start < timeoutMs) {
        try {
            const value = await fn();
            if (value) {
                return value;
            }
        } catch (error) {
            lastError = error;
        }
        await sleep(interval);
    }
    throw new Error(`等待超时（${timeoutMs}ms）${lastError ? `：${lastError.message || lastError}` : ""}`);
}

interface LayerReport {
    ok: boolean;
    at: string;
    steps: Array<{name: string; at: string; data?: any}>;
    error?: string;
    resources?: {docIds: string[]; attachmentIds: string[]; bookIds: string[]};
}

function describeChain(element: Element | null, stop: Element = document.body): any[] {
    const chain: any[] = [];
    let node: Element | null = element;
    let depth = 0;
    while (node && depth < 12) {
        const style = getComputedStyle(node);
        chain.push({
            tag: node.tagName.toLowerCase(),
            cls: String((node as HTMLElement).className || "").slice(0, 80),
            position: style.position,
            zIndex: style.zIndex,
            transform: style.transform === "none" ? "" : style.transform.slice(0, 40),
            overflow: style.overflow,
            fixedLike: `${style.position}:${style.zIndex}:${style.transform !== "none"}`,
        });
        if (node === stop) break;
        node = node.parentElement;
        depth += 1;
    }
    return chain;
}

function rectOf(element: Element | null): any {
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        right: Math.round(rect.right),
        bottom: Math.round(rect.bottom),
    };
}

export async function runP5E2E(
    plugin: PdfZoteroPlugin,
    onProgress?: (report: LayerReport) => Promise<void>,
): Promise<LayerReport> {
    const report: LayerReport = {ok: false, at: new Date().toISOString(), steps: []};
    const step = (name: string, data?: any) => {
        report.steps.push({name, at: new Date().toISOString(), data});
        void onProgress?.(JSON.parse(JSON.stringify(report)));
    };
    const fsNode = requireNode("fs");
    const sourcePdf = e2eFixturePath("navigation.pdf");
    const uniquePdf = sourcePdf.replace(/\.pdf$/i, `-p5-${Date.now()}.pdf`);
    try {
        fsNode.copyFileSync(sourcePdf, uniquePdf);
        const attachment = await plugin.importLocalPath(uniquePdf);
        if (!attachment) {
            throw new Error("failed to import navigation.pdf");
        }
        report.resources = {docIds: [], attachmentIds: [attachment.id], bookIds: [attachment.bookId]};
        await plugin.openAttachmentAsync(attachment, 1);
        const reader = await waitFor(() => Array.from(document.querySelectorAll<HTMLElement>(".pz-reader"))
            .reverse()
            .find(element => element.dataset.attachmentId === attachment.id && element.getBoundingClientRect().width > 0), 15000);
        await waitFor(() => reader.querySelector('.pz-page[data-page="1"]'), 15000);
        await sleep(600);

        // Open the panel through its own toolbar button, then switch it to floating.
        const qaButton = reader.querySelector<HTMLElement>('[data-act="qa"]');
        if (!qaButton) {
            throw new Error("QA toolbar button missing");
        }
        qaButton.click();
        await sleep(400);
        const panel = reader.querySelector<HTMLElement>('[data-role="qa"]');
        if (!panel) {
            throw new Error("QA panel missing");
        }
        step("docked", {
            hidden: panel.hidden,
            rect: rectOf(panel),
            reader: rectOf(reader),
            chain: describeChain(panel),
            insideReader: reader.contains(panel),
        });

        const floatButton = panel.querySelector<HTMLElement>('[data-qa-act="float"]');
        if (!floatButton) {
            throw new Error("float toggle missing");
        }
        floatButton.click();
        await sleep(400);
        const floatingRect = rectOf(panel);
        const readerRect = rectOf(reader);
        const centerX = Math.round((floatingRect.left + floatingRect.right) / 2);
        const centerY = Math.round((floatingRect.top + floatingRect.bottom) / 2);
        const hit = document.elementFromPoint(centerX, centerY);
        step("floating", {
            rect: floatingRect,
            reader: readerRect,
            panelClass: panel.className,
            // The panel must stay inside the reader box; anything outside escapes into global UI.
            insideReaderBox: Boolean(readerRect
                && floatingRect.left >= readerRect.left - 1
                && floatingRect.top >= readerRect.top - 1
                && floatingRect.right <= readerRect.right + 1
                && floatingRect.bottom <= readerRect.bottom + 1),
            chain: describeChain(panel),
            hitTag: hit?.tagName?.toLowerCase() || "",
            hitInPanel: Boolean(hit && panel.contains(hit)),
            hitInReader: Boolean(hit && reader.contains(hit)),
            viewportCenter: {x: centerX, y: centerY},
        });

        // Stacking containment: the panel must be scoped to the reader, not to the root context.
        const bodyElement = reader.querySelector<HTMLElement>(".pz-body");
        const isolation = bodyElement ? getComputedStyle(bodyElement).isolation : "";
        const panelZIndex = Number.parseInt(getComputedStyle(panel).zIndex || "0", 10) || 0;
        const readerZIndex = Number.parseInt(getComputedStyle(reader).zIndex || "0", 10) || 0;
        step("stacking", {bodyIsolation: isolation, panelZIndex, readerZIndex});
        if (isolation !== "isolate") {
            throw new Error("`.pz-body` 没有隔离层叠上下文，浮层会逃逸到根上下文并压过思源界面");
        }
        if (panelZIndex > 30) {
            throw new Error(`Q&A 面板 z-index 过高（${panelZIndex}），会压过思源自身界面`);
        }

        // What sits at the very top of the window: if a plugin overlay outranks SiYuan's own UI,
        // this is where it shows up.
        const topOverlays = Array.from(document.body.children)
            .map(child => {
                const style = getComputedStyle(child as HTMLElement);
                if (style.position !== "fixed" && style.position !== "absolute") return null;
                return {
                    cls: String((child as HTMLElement).className || "").slice(0, 60),
                    zIndex: style.zIndex,
                    visible: (child as HTMLElement).offsetWidth > 0,
                };
            })
            .filter(Boolean)
            .filter((item: any) => Number(item.zIndex) > 900);
        step("body-overlays", {count: topOverlays.length, overlays: topOverlays.slice(-12)});

        // Return to docked so the reader is left in a sane state.
        floatButton.click();
        await sleep(250);
        qaButton.click();
        step("restored", {hidden: panel.hidden, className: panel.className});

        report.ok = true;
        step("done");
        return report;
    } catch (error: any) {
        report.error = error?.stack || error?.message || String(error);
        step("error", {message: error?.message || String(error)});
        return report;
    } finally {
        try {
            if (fsNode.existsSync(uniquePdf)) {
                fsNode.unlinkSync(uniquePdf);
            }
        } catch {
            // best effort
        }
    }
}
