import type PdfZoteroPlugin from "./index";
import {requireNode} from "./runtime";
import {e2eFixturePath, e2eSleep as sleep} from "./e2e-utils";

/**
 * P6: create a research project from the Q&A panel.
 *
 * Regression for "clicking 新建项目 does nothing": the flow used `window.prompt`, which Electron does
 * not implement (returns null without a dialog), so the handler bailed out silently and the 知识图谱
 * button stayed disabled forever. This probe drives the real UI: click ＋, fill SiYuan's dialog,
 * confirm, then assert the project exists, the thread is bound to it, the graph button is enabled and
 * the graph dialog actually opens.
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

interface P6Report {
    ok: boolean;
    at: string;
    steps: Array<{name: string; at: string; data?: any}>;
    error?: string;
    resources?: {docIds: string[]; attachmentIds: string[]; bookIds: string[]};
}

export async function runP6E2E(
    plugin: PdfZoteroPlugin,
    onProgress?: (report: P6Report) => Promise<void>,
): Promise<P6Report> {
    const report: P6Report = {ok: false, at: new Date().toISOString(), steps: []};
    const step = (name: string, data?: any) => {
        report.steps.push({name, at: new Date().toISOString(), data});
        void onProgress?.(JSON.parse(JSON.stringify(report)) as P6Report);
    };
    const fsNode = requireNode("fs");
    const sourcePdf = e2eFixturePath("navigation.pdf");
    const uniquePdf = sourcePdf.replace(/\.pdf$/i, `-p6-${Date.now()}.pdf`);
    const projectName = `E2E 研究项目 ${Date.now().toString(36)}`;
    const store = (plugin as any).store;
    let projectId = "";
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
        await sleep(500);
        reader.querySelector<HTMLElement>('[data-act="qa"]')?.click();
        await sleep(400);
        const panel = await waitFor(() => reader.querySelector<HTMLElement>('[data-role="qa"]'), 5000);
        const graphButton = panel.querySelector<HTMLButtonElement>('[data-qa-act="knowledge-graph"]');
        if (!graphButton) {
            throw new Error("knowledge-graph button missing");
        }
        step("panel-open", {graphDisabled: graphButton.disabled, projects: Object.keys(store.state.knowledge.projects || {}).length});
        if (!graphButton.disabled) {
            throw new Error("expected the graph button to start disabled without a project");
        }

        // 1. The ＋ button must open a real dialog instead of silently doing nothing.
        const newProject = panel.querySelector<HTMLElement>('[data-qa-act="new-project"]');
        if (!newProject) {
            throw new Error("new-project button missing");
        }
        newProject.click();
        let promptDialog: HTMLElement | null = null;
        try {
            promptDialog = await waitFor((): HTMLElement | null => document.querySelector<HTMLElement>("[data-pz-prompt='1']"), 4000);
        } catch {
            promptDialog = null;
        }
        step("prompt-dialog", {opened: Boolean(promptDialog), fallbackPrompt: String(window.prompt).includes("native code")});
        if (!promptDialog) {
            throw new Error("点＋没有打开输入对话框（window.prompt 回退仍在使用？）");
        }
        const input = promptDialog.querySelector<HTMLInputElement>("[data-role='pz-prompt-input']");
        if (!input) {
            throw new Error("prompt dialog has no input");
        }
        input.value = projectName;
        promptDialog.querySelector<HTMLElement>("[data-act='ok']")?.click();
        await sleep(400);

        const created = Object.values(store.state.knowledge.projects || {})
            .find((item: any) => item.name === projectName) as any;
        step("project-created", {
            created: Boolean(created),
            attached: created?.attachmentIds?.includes(attachment.id) || false,
            dialogClosed: !document.querySelector("[data-pz-prompt='1']"),
        });
        if (!created) {
            throw new Error("确认后没有创建研究项目");
        }
        projectId = created.id;
        if (!created.attachmentIds.includes(attachment.id)) {
            throw new Error("新建项目没有把当前 PDF 加入项目");
        }
        const thread = store.qaThread(store.state.qaActiveThread[attachment.id]);
        step("thread-bound", {projectId: thread?.projectId || "", expected: created.id});
        if (thread?.projectId !== created.id) {
            throw new Error("问答线程没有绑定到新建项目");
        }
        const enabledButton = reader.querySelector<HTMLButtonElement>('[data-role="qa"] [data-qa-act="knowledge-graph"]');
        step("graph-enabled", {disabled: Boolean(enabledButton?.disabled)});
        if (enabledButton?.disabled) {
            throw new Error("创建项目后知识图谱按钮仍然是灰的");
        }

        // 2. The graph dialog must open for the new project.
        enabledButton?.click();
        let graphDialog: HTMLElement | null = null;
        try {
            graphDialog = await waitFor((): HTMLElement | null => Array.from(document.querySelectorAll<HTMLElement>(".b3-dialog"))
                .find(element => (element.textContent || "").includes("知识图谱")) || null, 5000);
        } catch {
            graphDialog = null;
        }
        step("graph-dialog", {opened: Boolean(graphDialog), title: (graphDialog?.textContent || "").slice(0, 60)});
        if (!graphDialog) {
            throw new Error("点击知识图谱没有打开图谱弹窗");
        }
        graphDialog.querySelector<HTMLElement>('[data-act="close"]')?.click();
        await sleep(200);

        report.ok = true;
        step("done");
        return report;
    } catch (error: any) {
        report.error = error?.stack || error?.message || String(error);
        step("error", {message: error?.message || String(error)});
        return report;
    } finally {
        document.querySelectorAll("[data-pz-prompt='1'], .b3-dialog").forEach(element => element.remove());
        try {
            // Remove the project created by this probe so the user's workspace is left clean.
            const knowledge = store?.state?.knowledge;
            if (projectId && knowledge?.projects?.[projectId]) {
                const threadId = store.state.qaActiveThread?.[report.resources?.attachmentIds?.[0] || ""];
                if (threadId && store.state.qaThreads?.[threadId]?.projectId === projectId) {
                    store.state.qaThreads[threadId].projectId = undefined;
                }
                delete knowledge.projects[projectId];
                for (const [attachmentId, mapped] of Object.entries(knowledge.activeProjectByAttachment || {})) {
                    if (mapped === projectId) delete knowledge.activeProjectByAttachment[attachmentId];
                }
                for (const [id, node] of Object.entries(knowledge.nodes || {})) {
                    if ((node as any).projectId === projectId) delete knowledge.nodes[id];
                }
                for (const [id, edge] of Object.entries(knowledge.edges || {})) {
                    if ((edge as any).projectId === projectId) delete knowledge.edges[id];
                }
                for (const [id, evidence] of Object.entries(knowledge.evidence || {})) {
                    if ((evidence as any).projectId === projectId) delete knowledge.evidence[id];
                }
                knowledge.changes = (knowledge.changes || []).filter((change: any) => change.projectId !== projectId);
                await store.save();
            }
        } catch {
            // best effort
        }
        try {
            if (fsNode.existsSync(uniquePdf)) {
                fsNode.unlinkSync(uniquePdf);
            }
        } catch {
            // best effort
        }
    }
}
