import type PdfZoteroPlugin from "./index";
import {requireNode} from "./runtime";
import {e2eFixturePath, e2eSleep as sleep} from "./e2e-utils";

/**
 * P4: right-click on a text selection, with the auto-translation popup open.
 *
 * Reproduces the reported bug exactly: select text, get the translation popup, then right-click the
 * selection. The old code treated the right press as an outside click, closed the popup and wiped
 * the selection, so no context menu appeared and the highlight vanished. It also checks that the
 * highlight is painted as non-overlapping per-line bands, because stacked translucent rects over
 * superscripts used to render as dark patches.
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

interface P4Report {
    ok: boolean;
    at: string;
    steps: Array<{name: string; at: string; data?: any}>;
    error?: string;
    resources?: {docIds: string[]; attachmentIds: string[]; bookIds: string[]};
}

function selectableSpans(page: HTMLElement): HTMLElement[] {
    return Array.from(page.querySelectorAll<HTMLElement>(".pz-text-layer span")).filter(span => {
        const node = Array.from(span.childNodes).find(item => item.nodeType === Node.TEXT_NODE);
        return Boolean(node && (node.textContent || "").trim().length > 4);
    });
}

/** Select two adjacent spans so the highlight spans a real multi-fragment line. */
function selectTwoSpans(spans: HTMLElement[]): Range {
    const first = spans[0];
    const second = spans[1] || spans[0];
    const firstNode = Array.from(first.childNodes).find(node => node.nodeType === Node.TEXT_NODE)!;
    const secondNode = Array.from(second.childNodes).find(node => node.nodeType === Node.TEXT_NODE)!;
    const range = document.createRange();
    range.setStart(firstNode, 0);
    range.setEnd(secondNode, Math.min(30, (secondNode.textContent || "").length));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return range;
}

export async function runP4E2E(
    plugin: PdfZoteroPlugin,
    onProgress?: (report: P4Report) => Promise<void>,
): Promise<P4Report> {
    const report: P4Report = {ok: false, at: new Date().toISOString(), steps: []};
    const step = (name: string, data?: any) => {
        report.steps.push({name, at: new Date().toISOString(), data});
        void onProgress?.(JSON.parse(JSON.stringify(report)) as P4Report);
    };
    const fsNode = requireNode("fs");
    const sourcePdf = e2eFixturePath("navigation.pdf");
    const uniquePdf = sourcePdf.replace(/\.pdf$/i, `-p4-${Date.now()}.pdf`);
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
        await waitFor(() => reader.querySelector('.pz-page[data-page="1"] .pz-text-layer span'), 20000);
        const page = await waitFor(() => reader.querySelector<HTMLElement>('.pz-page[data-page="1"]'), 8000);
        page.scrollIntoView({block: "center"});
        await sleep(300);
        const spans = selectableSpans(page);
        if (spans.length < 2) {
            throw new Error(`not enough text spans for the selection (${spans.length})`);
        }
        step("reader-ready", {spans: spans.length, attachmentId: attachment.id});

        // 1. Select text the way a user does: range + mouseup so the reader captures the anchor.
        const range = selectTwoSpans(spans);
        reader.querySelector<HTMLElement>(".pz-pages")?.dispatchEvent(new MouseEvent("mouseup", {bubbles: true, clientX: 120, clientY: 120}));
        const selectedText = range.toString();
        await sleep(250);
        step("selection-made", {
            textLength: selectedText.length,
            collapsed: window.getSelection()?.isCollapsed ?? true,
            bands: document.querySelectorAll(".pz-live-selection-rect").length,
        });
        if (!selectedText.trim()) {
            throw new Error("programmatic selection produced no text");
        }

        // 2. Put the reader into the state from the bug report: the popup is open.
        const readerInstance = Array.from(((plugin as any).readers as Set<any>) || [])
            .find((item: any) => item.attachmentId === attachment.id);
        if (!readerInstance?.showTranslationPopup) {
            throw new Error("reader instance not reachable; cannot stage the translation popup");
        }
        // Private method on purpose: staging the popup through the real UI would need the network.
        readerInstance.showTranslationPopup(selectedText, "译文占位（E2E）", "Bing Translator（免费）", false);
        await sleep(200);
        const popupOpen = Boolean(document.querySelector(".pz-translation-popup"));
        step("translation-popup", {popupOpen});
        if (!popupOpen) {
            throw new Error("translation popup fixture did not open");
        }
        // The outside-click handler is registered on a 0ms timer. Wait for it explicitly: without it
        // the right-press assertion below would pass for the wrong reason (no handler = nothing to
        // run), so the regression would not actually be exercised.
        await waitFor(() => (readerInstance.translationOutsideHandler ? true : null), 4000)
            .catch(() => {
                throw new Error("翻译弹窗的外部点击处理器未注册，无法验证右键回归");
            });
        step("translation-outside-handler", {registered: true});

        // 3. Right press on the selection must NOT be treated as an outside click.
        const box = spans[spans.length - 2].getBoundingClientRect();
        const clickX = Math.round(box.left + Math.min(20, box.width / 2));
        const clickY = Math.round(box.top + box.height / 2);
        page.dispatchEvent(new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            button: 2,
            buttons: 2,
            clientX: clickX,
            clientY: clickY,
            pointerType: "mouse",
        }));
        await sleep(180);
        const afterPointerDown = {
            collapsed: window.getSelection()?.isCollapsed ?? true,
            textLength: window.getSelection()?.toString().length || 0,
            popupOpen: Boolean(document.querySelector(".pz-translation-popup")),
        };
        step("rclick-pointerdown", afterPointerDown);
        if (afterPointerDown.collapsed) {
            throw new Error("右键清空了 PDF 选区（翻译弹窗把右键当成外部点击的回归）");
        }
        if (!afterPointerDown.popupOpen) {
            throw new Error("右键关闭了翻译弹窗（外部点击判定未排除右键）");
        }

        // 4. mousedown snapshot must capture the passage, because the browser collapses the
        //    native selection before contextmenu fires.
        page.dispatchEvent(new MouseEvent("mousedown", {bubbles: true, cancelable: true, button: 2, clientX: clickX, clientY: clickY}));
        await sleep(120);
        const probe = JSON.parse(reader.dataset.pzRightClickProbe || "{}");
        step("rclick-snapshot", {textLength: Number(probe.textLength) || 0, rects: Number(probe.rects) || 0});
        if (!(Number(probe.textLength) > 0)) {
            throw new Error("右键快照没有捕获到选区文本");
        }

        // 5. The selection menu must appear, with the rows that read the retained passage.
        page.dispatchEvent(new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            button: 2,
            clientX: clickX,
            clientY: clickY,
        }));
        let menu: HTMLElement | null = null;
        try {
            menu = await waitFor((): HTMLElement | null => document.querySelector<HTMLElement>(".pz-selection-menu"), 4000);
        } catch {
            menu = null;
        }
        if (!menu) {
            throw new Error("右键没有弹出选区菜单");
        }
        const rowTexts = Array.from(menu.querySelectorAll<HTMLElement>(".pz-selection-row")).map(row => (row.textContent || "").trim());
        step("rclick-menu", {
            rows: rowTexts.length,
            hasAiRows: rowTexts.some(text => text.includes("问 AI")),
            hasCopyText: rowTexts.some(text => text.includes("Copy selected text")),
            popupClosedByMenu: !document.querySelector(".pz-translation-popup"),
            selectionCollapsed: window.getSelection()?.isCollapsed ?? true,
        });
        if (!rowTexts.some(text => text.includes("问 AI"))) {
            throw new Error("选区菜单缺少 AI 行：菜单没有读到保留下来的选区文本");
        }
        if (window.getSelection()?.isCollapsed) {
            throw new Error("打开右键菜单时选区被清空");
        }

        // 6. The highlight must be one band per line, not stacked translucent rects.
        const bands = Array.from(document.querySelectorAll<HTMLElement>(".pz-live-selection-rect"))
            .map(element => element.getBoundingClientRect());
        let overlaps = 0;
        for (let left = 0; left < bands.length; left += 1) {
            for (let right = left + 1; right < bands.length; right += 1) {
                const vertical = Math.min(bands[left].bottom, bands[right].bottom) - Math.max(bands[left].top, bands[right].top);
                const horizontal = Math.min(bands[left].right, bands[right].right) - Math.max(bands[left].left, bands[right].left);
                if (vertical > 2 && horizontal > 2) overlaps += 1;
            }
        }
        step("rclick-highlight", {bands: bands.length, overlaps});
        if (!bands.length) {
            throw new Error("选区内没有绘制高亮层");
        }
        if (overlaps) {
            throw new Error(`高亮矩形互相重叠 ${overlaps} 处，会叠加成深浅不一的色块`);
        }

        // 7. Dismissing the menu must leave the still-selected passage highlighted. The menu's own
        //    outside-click closer is registered on a throttled 0ms timer, so drive the same dismiss
        //    path directly instead of racing it.
        document.querySelectorAll(".pz-selection-menu").forEach(element => element.remove());
        if (typeof readerInstance.unfreezeSelectionOverlay === "function") {
            readerInstance.unfreezeSelectionOverlay();
        }
        await sleep(350);
        const afterDismiss = {
            menuGone: !document.querySelector(".pz-selection-menu"),
            collapsed: window.getSelection()?.isCollapsed ?? true,
            bands: document.querySelectorAll(".pz-live-selection-rect").length,
        };
        step("selection-menu-dismiss", afterDismiss);
        if (!afterDismiss.collapsed && afterDismiss.bands === 0) {
            throw new Error("关闭菜单后仍处于选中状态，但高亮层消失了");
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
            window.getSelection()?.removeAllRanges();
        } catch {
            // best effort
        }
        document.querySelectorAll(".pz-selection-menu, .pz-translation-popup, .pz-float").forEach(element => element.remove());
        try {
            if (fsNode.existsSync(uniquePdf)) {
                fsNode.unlinkSync(uniquePdf);
            }
        } catch {
            // best effort
        }
    }
}
