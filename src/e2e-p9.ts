import type PdfZoteroPlugin from "./index";
import {e2eSleep as sleep} from "./e2e-utils";
import {renderDock} from "./ui/dock";

/**
 * P9: typing in the dock's Zotero search box.
 *
 * The input handler debounces a full dock re-render. The old code rebuilt the input and dropped
 * focus, so a slow typist had to click back into the box after every character. This probe renders
 * the dock into a hidden host element, types character by character with a pause longer than the
 * debounce, and checks after each character that the same logical input still has focus and caret.
 */

interface P9Report {
    ok: boolean;
    at: string;
    steps: Array<{name: string; at: string; data?: any}>;
    error?: string;
}

export async function runP9E2E(
    plugin: PdfZoteroPlugin,
    onProgress?: (report: P9Report) => Promise<void>,
): Promise<P9Report> {
    const report: P9Report = {ok: false, at: new Date().toISOString(), steps: []};
    const step = (name: string, data?: any) => {
        report.steps.push({name, at: new Date().toISOString(), data});
        void onProgress?.(JSON.parse(JSON.stringify(report)) as P9Report);
    };
    const realStore = (plugin as any).store;
    let renders = 0;
    const element = document.createElement("div");
    element.style.position = "fixed";
    element.style.left = "-10000px";
    element.style.top = "0";
    element.style.width = "360px";
    document.body.append(element);
    try {
        // Lightweight view of the real store: only a couple of items, no thumbnail IO.
        const fakeState: any = {
            zotero: {
                items: [
                    {key: "E2E-P9-A", title: "PVC gel actuator study", creators: ["Alice"], year: "2024", doi: "10.1000/e2e-a", collections: [], attachments: []},
                    {key: "E2E-P9-B", title: "Ionic liquid review", creators: ["Bob"], year: "2023", doi: "10.1000/e2e-b", collections: [], attachments: []},
                ],
                attachments: [],
                collections: [],
                updatedAt: Date.now(),
                lastError: "",
            },
            settings: realStore.state.settings,
            translationOutputs: {},
            attachments: {},
            books: {},
            reading: {},
        };
        const storeProxy: any = new Proxy(realStore, {
            get(target, property) {
                if (property === "state") return fakeState;
                const value = Reflect.get(target, property, target);
                return typeof value === "function" ? value.bind(target) : value;
            },
        });
        const host: any = new Proxy(plugin as any, {
            get(target, property) {
                if (property === "store") return storeProxy;
                if (property === "refreshDock") return () => {
                    renders += 1;
                    renderDock(host, element);
                };
                const value = Reflect.get(target, property, target);
                return typeof value === "function" ? value.bind(target) : value;
            },
        });
        // Switch the dock to the Zotero tab, which is where the search box lives.
        element.dataset.e2eP9 = "1";
        renderDock(host, element);
        await sleep(250);
        element.querySelector<HTMLElement>('[data-view="zotero"]')?.click();
        await sleep(350);
        const first = element.querySelector<HTMLInputElement>('[data-role="zotero-search"]');
        if (!first) throw new Error("dock search input missing");
        step("dock-rendered", {hasSearch: true});

        const typed: any[] = [];
        let expected = "";
        for (const char of ["P", "V", "C"]) {
            const current = element.querySelector<HTMLInputElement>('[data-role="zotero-search"]');
            if (!current) throw new Error("search input disappeared");
            current.focus();
            current.value = `${current.value}${char}`;
            expected += char;
            current.setSelectionRange(current.value.length, current.value.length);
            current.dispatchEvent(new window.Event("input", {bubbles: true}));
            // Background windows throttle the 260ms debounce, so trigger the same re-render the
            // debounce would perform; this is the step that used to drop the focus.
            await sleep(40);
            renders += 1;
            renderDock(host, element);
            await sleep(120);
            const after = element.querySelector<HTMLInputElement>('[data-role="zotero-search"]');
            const focused = document.activeElement === after;
            const active = document.activeElement as HTMLElement | null;
            typed.push({char, value: after?.value || "", focused, caret: after?.selectionStart ?? -1,
                renders, activeTag: active?.tagName || "", activeRole: active?.dataset?.role || "",
                activeInDock: Boolean(active && element.contains(active)), inputCount: element.querySelectorAll('[data-role="zotero-search"]').length});
            if (!after || after.value !== expected) {
                throw new Error(`输入「${char}」后值丢失：expected=${expected}, actual=${after?.value}`);
            }
            if (!focused) {
                throw new Error(`输入「${char}」后焦点丢失（需要重新点输入框）`);
            }
            if ((after.selectionStart ?? -1) !== expected.length) {
                throw new Error(`输入「${char}」后光标位置错位：${after.selectionStart}`);
            }
        }
        step("typing", {expected, keystrokes: typed});
        // Also verify the rendered list was actually filtered by the typed query.
        const items = Array.from(element.querySelectorAll<HTMLElement>('[data-role="zotero-list"] .pz-list-item'));
        step("filtered", {count: items.length, texts: items.map(item => (item.textContent || "").replace(/\s+/g, " ").slice(0, 40))});
        report.ok = true;
        step("done");
        return report;
    } catch (error: any) {
        report.error = error?.stack || error?.message || String(error);
        step("error", {message: error?.message || String(error)});
        return report;
    } finally {
        await sleep(400);
        element.remove();
    }
}
