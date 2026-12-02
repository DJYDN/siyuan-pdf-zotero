/**
 * Selection attachment state for PDF Q&A.
 *
 * The old implementation kept one mutable `qaPendingSelection` string on the reader instance. That
 * made the passage leak across threads, made the banner's × unable to actually remove it (the send
 * path fell back to `this.selection`), and made it stick to every later question forever. This
 * module turns the passage into an explicit per-thread attachment with a resolution rule that the
 * reader can apply once per send, so what the banner shows is exactly what the model receives.
 */

import {normalizeSelectionText} from "./text";

export interface QaSelectionAttachment {
    /** Verbatim captured text; normalized only for comparisons. */
    text: string;
    /** 1-based page the passage came from, or 0 when unknown. */
    page: number;
    /** Keep sending it with every question in the thread instead of consuming it after one send. */
    pinned: boolean;
    createdAt: number;
}

export interface QaSelectionResolution {
    text: string;
    /** Always >= 1, so a chunk is never labelled `[p.0]`. */
    page: number;
    /** Where the passage came from, for the banner label. */
    origin: "live" | "stored" | "none";
    /** True when the stored attachment must be dropped after a successful send. */
    consume: boolean;
}

export interface ResolveQaSelectionInput {
    /** Attachment stored for the thread the question is being sent to. */
    stored?: QaSelectionAttachment | null;
    /**
     * True when the user explicitly cancelled the attachment. It must suppress the live-selection
     * fallback too, otherwise clicking × looks like it worked but the next send still carries text.
     */
    muted: boolean;
    /** Text of the PDF selection that exists right now, if any. */
    liveText?: string;
    /** Page of that live selection. */
    livePage?: number;
    /** Page to attribute an unattributed passage to (the page the user is reading). */
    fallbackPage: number;
    /**
     * Key of the live selection that was already spent on a previous question. The DOM selection
     * survives a send, so without this a one-shot passage would be re-sent with every later turn.
     */
    consumedKey?: string;
}

/** Stable identity for a passage, used to tell a spent selection from a newly made one. */
export function selectionKey(text: string, page: number): string {
    return `${pageOr(page, 1)}|${normalizeSelectionText(text)}`;
}

function pageOr(value: unknown, fallback: number): number {
    const page = Math.floor(Number(value));
    if (Number.isFinite(page) && page >= 1) return page;
    const back = Math.floor(Number(fallback));
    return Number.isFinite(back) && back >= 1 ? back : 1;
}

/**
 * Decide which passage, if any, belongs in the next prompt.
 *
 * Precedence: cancelled → nothing; a live selection → the freshest passage (a new highlight must
 * replace the stored one, not lose to it); otherwise the stored attachment for this thread.
 */
export function resolveQaSelection(input: ResolveQaSelectionInput): QaSelectionResolution {
    const fallbackPage = pageOr(input.fallbackPage, 1);
    if (input.muted) return {text: "", page: fallbackPage, origin: "none", consume: false};

    const live = normalizeSelectionText(input.liveText || "");
    if (live) {
        const livePage = pageOr(input.livePage, fallbackPage);
        // A selection that was already spent on an earlier question does not count again; a new
        // highlight produces a different key (the reader resets the key on every new selection).
        const spent = Boolean(input.consumedKey) && input.consumedKey === selectionKey(input.liveText || "", livePage);
        if (!spent) {
            return {
                text: input.liveText || "",
                page: livePage,
                origin: "live",
                consume: false,
            };
        }
    }

    const stored = input.stored;
    const storedText = normalizeSelectionText(stored?.text || "");
    if (!stored || !storedText) return {text: "", page: fallbackPage, origin: "none", consume: false};
    return {
        text: stored.text,
        page: pageOr(stored.page, fallbackPage),
        origin: "stored",
        // A pinned passage is part of the thread context; an unpinned one is one-shot so it cannot
        // silently ride along with every later question.
        consume: !stored.pinned,
    };
}

/** Build an attachment record from a captured passage. */
export function makeSelectionAttachment(text: string, page: number, pinned: boolean, now = Date.now()): QaSelectionAttachment {
    return {text: String(text || ""), page: pageOr(page, 1), pinned: Boolean(pinned), createdAt: now};
}

/** True when two attachments hold the same passage from the same page. */
export function sameSelectionAttachment(a: QaSelectionAttachment | null | undefined, b: QaSelectionAttachment | null | undefined): boolean {
    if (!a || !b) return !a && !b;
    return pageOr(a.page, 1) === pageOr(b.page, 1) && normalizeSelectionText(a.text) === normalizeSelectionText(b.text);
}
