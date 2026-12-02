import {Dialog} from "siyuan";

/**
 * Text prompt built on SiYuan's own dialog.
 *
 * `window.prompt` is not supported in Electron: it returns `null` without showing anything, so every
 * flow that asked for a name silently did nothing (new research project, new knowledge node, matrix
 * column labels…). SiYuan's `Dialog` renders inside the app and behaves like the rest of the UI.
 */

export interface PromptTextOptions {
    title: string;
    value?: string;
    placeholder?: string;
    /** Render a textarea instead of a single-line input. */
    multiline?: boolean;
    confirmText?: string;
}

function escapeHtml(text: string): string {
    return String(text || "").replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch] as string));
}

/** Resolves with the typed text, or null when cancelled/dismissed. */
export function promptText(options: PromptTextOptions): Promise<string | null> {
    const multiline = Boolean(options.multiline);
    const inputHtml = multiline
        ? `<textarea class="b3-text-field fn__block" data-role="pz-prompt-input" rows="4" placeholder="${escapeHtml(options.placeholder || "")}"></textarea>`
        : `<input class="b3-text-field fn__block" data-role="pz-prompt-input" placeholder="${escapeHtml(options.placeholder || "")}">`;
    return new Promise<string | null>(resolve => {
        let finished = false;
        let dialog: Dialog | null = null;
        const finish = (value: string | null): void => {
            if (finished) return;
            finished = true;
            dialog?.destroy?.();
            // SiYuan tears the dialog down through its own animation; removing the node as well
            // guarantees a cancelled prompt never leaves a stray input box behind.
            dialog?.element?.remove?.();
            resolve(value);
        };
        dialog = new Dialog({
            title: escapeHtml(options.title),
            width: "440px",
            content: `<div class="b3-dialog__content">${inputHtml}</div>
<div class="b3-dialog__action"><button class="b3-button b3-button--cancel" data-act="cancel">取消</button><button class="b3-button b3-button--text" data-act="ok">${escapeHtml(options.confirmText || "确定")}</button></div>`,
            destroyCallback: () => finish(null),
        });
        dialog.element.dataset.pzPrompt = "1";
        const input = dialog.element.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-role="pz-prompt-input"]');
        if (!input) {
            finish(null);
            return;
        }
        input.value = String(options.value ?? "");
        const accept = (): void => finish(input.value);
        dialog.element.querySelector('[data-act="ok"]')?.addEventListener("click", accept);
        dialog.element.querySelector('[data-act="cancel"]')?.addEventListener("click", () => finish(null));
        input.addEventListener("keydown", (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                finish(null);
                return;
            }
            // Enter confirms a single line; a textarea keeps Enter for line breaks and uses Ctrl/⌘+Enter.
            if (event.key === "Enter" && (!multiline || event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                accept();
            }
        });
        input.focus();
        input.select?.();
    });
}
