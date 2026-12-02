import type PdfZoteroPlugin from "./index";
import {requireNode} from "./runtime";
import {e2eFixturePath, e2eSleep as sleep} from "./e2e-utils";
import {assignPdfToProject, createKnowledgeProject} from "./qa/knowledge";
import {buildPdfKnowledgeIndex} from "./qa/project-index";
import {maintainKnowledgeAfterTurn} from "./qa/knowledge-ai";

/**
 * P7: why does a Q&A turn leave the knowledge graph empty?
 *
 * Runs the real background maintainer against an isolated copy of the live knowledge state, with a
 * fetch tap that records the exact request/response of the maintainer call. Nothing is written to
 * the user's data: the state passed in is a throwaway clone.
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

interface P7Report {
    ok: boolean;
    at: string;
    steps: Array<{name: string; at: string; data?: any}>;
    error?: string;
    resources?: {docIds: string[]; attachmentIds: string[]; bookIds: string[]};
}

export async function runP7E2E(
    plugin: PdfZoteroPlugin,
    onProgress?: (report: P7Report) => Promise<void>,
): Promise<P7Report> {
    const report: P7Report = {ok: false, at: new Date().toISOString(), steps: []};
    const step = (name: string, data?: any) => {
        report.steps.push({name, at: new Date().toISOString(), data});
        void onProgress?.(JSON.parse(JSON.stringify(report)) as P7Report);
    };
    const fsNode = requireNode("fs");
    const sourcePdf = e2eFixturePath("navigation.pdf");
    const uniquePdf = sourcePdf.replace(/\.pdf$/i, `-p7-${Date.now()}.pdf`);
    const store = (plugin as any).store;
    let restoredFetch: (() => void) | null = null;
    try {
        fsNode.copyFileSync(sourcePdf, uniquePdf);
        const attachment = await plugin.importLocalPath(uniquePdf);
        if (!attachment) throw new Error("failed to import navigation.pdf");
        report.resources = {docIds: [], attachmentIds: [attachment.id], bookIds: [attachment.bookId]};

        // Prefer a real project-bound turn from the user's data (read-only clone), so the diagnosis
        // reflects real papers instead of the table-of-contents fixture.
        const threads = Object.values(store.state.qaThreads || {})
            .filter((thread: any) => thread?.projectId && (thread.messages || []).length >= 2
                && store.state.attachments?.[thread.attachmentId])
            .sort((a: any, b: any) => (b.updatedAt || 0) - (a.updatedAt || 0)) as any[];
        const chosen = threads[0];
        const attachmentId = chosen?.attachmentId || attachment.id;
        const realised = store.state.attachments?.[attachmentId] || attachment;
        const messages: any[] = chosen?.messages || [];
        const question = String(messages[messages.length - 2]?.text || "").slice(0, 800);
        const answer = String(messages[messages.length - 1]?.text || "").slice(0, 3000);
        step("turn-source", {
            fromUserData: Boolean(chosen),
            threadId: chosen?.id || report.resources?.attachmentIds?.[0] || "",
            attachmentId,
            fileName: String(realised.fileName || "").slice(0, 60),
            questionLength: question.length,
            answerLength: answer.length,
        });

        // Isolated clone: the maintainer writes here, never into the user's state.
        const state = JSON.parse(JSON.stringify(store.state.knowledge));
        const project = chosen
            ? state.projects[chosen.projectId]
            : createKnowledgeProject(state, `E2E 记忆诊断 ${Date.now().toString(36)}`);
        if (!project) throw new Error("project of the chosen turn is missing in the state clone");
        if (!chosen) assignPdfToProject(state, project.id, attachment.id);

        const index = await buildPdfKnowledgeIndex(realised);
        const pageText = async (page: number) => index.pages.find(item => item.page === page)?.text || "";
        const sentPages = index.pages.slice(0, 6).map(item => item.page);
        // Same excerpt budget the maintainer uses, so quote checks below mirror production.
        const pageTextsForCheck = new Map<number, string>();
        for (const page of sentPages) pageTextsForCheck.set(page, (await pageText(page)).slice(0, 2500));
        step("fixture-ready", {
            pages: index.pages.length, sentPages,
            page1: (await pageText(sentPages[0])).slice(0, 160),
        });

        // Tap the maintainer's HTTP call so the raw answer is visible.
        const captured: Array<{url: string; status: number; body: string}> = [];
        const warnings: string[] = [];
        const originalFetch = window.fetch.bind(window);
        const originalWarn = console.warn;
        window.fetch = (async (input: any, init?: any) => {
            const response = await originalFetch(input, init);
            try {
                const url = String(typeof input === "string" ? input : input?.url || "");
                const body = String(init?.body || "");
                if (body.includes("科研记忆整理器")) {
                    const text = await response.clone().text();
                    captured.push({url: url.slice(0, 120), status: response.status, body: text.slice(0, 200000)});
                }
            } catch {
                // ignore tap failures
            }
            return response;
        }) as typeof window.fetch;
        console.warn = (...args: any[]) => {
            warnings.push(args.map(item => String(item)).join(" ").slice(0, 300));
            originalWarn(...args);
        };
        restoredFetch = () => {
            window.fetch = originalFetch;
            console.warn = originalWarn;
        };

        const turn = {
            projectId: project.id,
            attachmentId,
            threadId: chosen?.id || "e2e-p7-thread",
            userMessageId: "e2e-p7-user",
            assistantMessageId: "e2e-p7-assistant",
            question: question || "这篇文章的主要结论是什么？用了什么方法？",
            answer: answer || "（E2E 占位回答）",
            sentPages,
            pageText,
            projectPages: [] as Array<{attachmentId: string; fingerprint: string; page: number; text: string}>,
            currentFingerprint: String(realised.fingerprint || ""),
            fingerprints: {[attachmentId]: String(realised.fingerprint || "")},
        };
        const count = await maintainKnowledgeAfterTurn(state, turn, store.state.settings.qaModelId || "", store.state.settings);
        step("maintainer-result", {
            committedChanges: count,
            nodes: Object.keys(state.nodes || {}).length,
            evidence: Object.keys(state.evidence || {}).length,
            changes: (state.changes || []).length,
            fetchCalls: captured.length,
            warnings: warnings.slice(0, 5),
        });
        const first = captured[0];
        if (first) {
            let payload: any = null;
            try {
                payload = JSON.parse(first.body);
            } catch {
                payload = null;
            }
            const choice = payload?.choices?.[0];
            const content = String(choice?.message?.content || "");
            const reasoning = String(choice?.message?.reasoning_content || "");
            let draft: any = {};
            let parsedOK = false;
            try {
                draft = JSON.parse(content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1));
                parsedOK = true;
            } catch {
                draft = {};
            }
            const draftNodes: any[] = Array.isArray(draft?.nodes) ? draft.nodes : [];
            const diagnostics = [] as any[];
            for (const node of draftNodes.slice(0, 8)) {
                const quotes = (Array.isArray(node?.pdfEvidence) ? node.pdfEvidence : []).slice(0, 3).map((cited: any) => {
                    const page = Number(cited?.page);
                    const original = pageTextsForCheck.get(page) || "";
                    const normalized = (value: string) => String(value || "").normalize("NFKC").replace(/\s+/g, "").toLocaleLowerCase();
                    const quote = String(cited?.quote || "").trim();
                    return {page, quoteLength: quote.length, pageProvided: Boolean(original),
                        exactMatch: Boolean(original) && normalized(original).includes(normalized(quote))};
                });
                diagnostics.push({kind: node?.kind, title: String(node?.title || "").slice(0, 40), quotes});
            }
            step("model-response", {
                status: first.status,
                httpBodyLength: first.body.length,
                model: String(payload?.model || ""),
                finishReason: String(choice?.finish_reason || ""),
                contentLength: content.length,
                reasoningLength: reasoning.length,
                contentParses: parsedOK,
                proposedNodes: draftNodes.length,
                proposedRelations: Array.isArray(draft?.relations) ? draft.relations.length : 0,
                contentHead: content.slice(0, 500),
                contentTail: content.slice(-300),
                diagnostics,
            });
        } else {
            step("model-response", {captured: false});
        }
        report.ok = true;
        step("done");
        return report;
    } catch (error: any) {
        report.error = error?.stack || error?.message || String(error);
        step("error", {message: error?.message || String(error)});
        return report;
    } finally {
        restoredFetch?.();
        try {
            if (fsNode.existsSync(uniquePdf)) fsNode.unlinkSync(uniquePdf);
        } catch {
            // best effort
        }
    }
}
