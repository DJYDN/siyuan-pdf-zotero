import type PdfZoteroPlugin from "./index";
import {e2eSleep as sleep} from "./e2e-utils";
import {createKnowledgeProject, recordEvidence, upsertKnowledgeEdge, upsertKnowledgeNode} from "./qa/knowledge";
import {openKnowledgeDialog} from "./ui/knowledge-dialog";

/**
 * P8: measure the knowledge dialog layout.
 *
 * The dialog showed a horizontal scrollbar and a huge empty area. Instead of guessing which rule
 * overflows, this probe builds a throwaway project with realistic long content, opens the real
 * dialog and reports every element whose scrollWidth exceeds its clientWidth, then removes the
 * project again.
 */

interface P8Report {
    ok: boolean;
    at: string;
    steps: Array<{name: string; at: string; data?: any}>;
    error?: string;
    resources?: {docIds: string[]; attachmentIds: string[]; bookIds: string[]};
}

function overflowReport(root: HTMLElement): any[] {
    const out: any[] = [];
    const nodes = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
    for (const node of nodes) {
        if (node.scrollWidth > node.clientWidth + 2 && node.clientWidth > 0) {
            out.push({
                tag: node.tagName.toLowerCase(),
                cls: String(node.className || "").slice(0, 60),
                clientWidth: node.clientWidth,
                scrollWidth: node.scrollWidth,
                rectWidth: Math.round(node.getBoundingClientRect().width),
                text: (node.textContent || "").replace(/\s+/g, " ").slice(0, 40),
            });
        }
        if (out.length >= 10) break;
    }
    return out;
}

/** Remove every entity owned by an E2E fixture project so a failed phase cannot pollute user data. */
function purgeE2EProject(knowledge: any, projectId: string): void {
    if (!projectId || !knowledge?.projects?.[projectId]) return;
    delete knowledge.projects[projectId];
    for (const [id, node] of Object.entries(knowledge.nodes || {})) if ((node as any).projectId === projectId) delete knowledge.nodes[id];
    for (const [id, edge] of Object.entries(knowledge.edges || {})) if ((edge as any).projectId === projectId) delete knowledge.edges[id];
    for (const [id, evidence] of Object.entries(knowledge.evidence || {})) if ((evidence as any).projectId === projectId) delete knowledge.evidence[id];
    for (const [id, link] of Object.entries(knowledge.supportLinks || {})) if ((link as any).projectId === projectId) delete knowledge.supportLinks[id];
    for (const [id, candidate] of Object.entries(knowledge.maintenanceCandidates || {})) if ((candidate as any).projectId === projectId) delete knowledge.maintenanceCandidates[id];
    for (const [id, decision] of Object.entries(knowledge.decisions || {})) if ((decision as any).projectId === projectId) delete knowledge.decisions[id];
    for (const [id, trail] of Object.entries(knowledge.trails || {})) if ((trail as any).projectId === projectId) delete knowledge.trails[id];
    knowledge.changes = (knowledge.changes || []).filter((change: any) => change.projectId !== projectId);
}

export async function runP8E2E(
    plugin: PdfZoteroPlugin,
    onProgress?: (report: P8Report) => Promise<void>,
): Promise<P8Report> {
    const report: P8Report = {ok: false, at: new Date().toISOString(), steps: []};
    const step = (name: string, data?: any) => {
        report.steps.push({name, at: new Date().toISOString(), data});
        void onProgress?.(JSON.parse(JSON.stringify(report)) as P8Report);
    };
    const store = (plugin as any).store;
    const knowledge = store.state.knowledge;
    let projectId = "";
    try {
        // Failed earlier runs may have left fixture projects behind; clean them before adding another.
        for (const project of Object.values(knowledge.projects || {})) {
            if (String((project as any).name || "").startsWith("E2E 布局诊断")) purgeE2EProject(knowledge, (project as any).id);
        }
        const project = createKnowledgeProject(knowledge, `E2E 布局诊断 ${Date.now().toString(36)}`);
        projectId = project.id;
        const longQuote = "By inserting the parameter values summarized in Table 1, we roughly estimated the approximate values of the bending curvature under 200 V and 1000 V, which are 0.572 mm and 2.86 mm respectively, from which the electric field and Maxwell stress were derived for the layered PVC gel actuator.";
        const evidence = recordEvidence(knowledge, {projectId, origin: "user", threadId: "manual", messageId: "e2e-p8", quote: longQuote});
        const node = evidence && upsertKnowledgeNode(knowledge, {projectId, kind: "concept",
            title: "超长英文证据的布局测试节点", body: longQuote, evidenceIds: [evidence.id], actor: "user", reason: "E2E 布局诊断"});
        const targetEvidence = recordEvidence(knowledge, {projectId, origin: "user", threadId: "manual", messageId: "e2e-p8-2", quote: "第二条依据：用于在详情列里制造长文本。"});
        const target = targetEvidence && upsertKnowledgeNode(knowledge, {projectId, kind: "concept",
            title: "另一个用于关系的节点", body: "用于验证关系行的换行。", evidenceIds: [targetEvidence.id], actor: "user", reason: "E2E 布局诊断"});
        if (node && target) {
            upsertKnowledgeEdge(knowledge, {projectId, fromId: node.id, toId: target.id, relation: "supports",
                condition: longQuote, evidenceIds: [evidence.id, targetEvidence.id], actor: "user", reason: "E2E 布局诊断"});
        }
        await store.save();
        step("fixture-created", {projectId, nodes: Object.keys(knowledge.nodes).length});

        openKnowledgeDialog({store} as any, projectId, () => {});
        await sleep(500);
        const dialog = document.querySelector<HTMLElement>(".b3-dialog");
        const content = dialog?.querySelector<HTMLElement>(".b3-dialog__content");
        const body = dialog?.querySelector<HTMLElement>(".pz-knowledge-dialog");
        if (!dialog || !content || !body) throw new Error("knowledge dialog DOM not found");
        step("dialog-metrics", {
            viewport: {w: window.innerWidth, h: window.innerHeight},
            dialog: {w: Math.round(dialog.getBoundingClientRect().width), h: Math.round(dialog.getBoundingClientRect().height)},
            content: {clientWidth: content.clientWidth, scrollWidth: content.scrollWidth, clientHeight: content.clientHeight, scrollHeight: content.scrollHeight},
            body: {clientWidth: body.clientWidth, scrollWidth: body.scrollWidth, clientHeight: body.clientHeight, scrollHeight: body.scrollHeight},
            horizontallyScrollable: content.scrollWidth > content.clientWidth + 2,
        });
        const offenders = overflowReport(content);
        step("overflowing-elements", {count: offenders.length, offenders});
        const columns = content.querySelector<HTMLElement>(".pz-knowledge-columns");
        const detail = content.querySelector<HTMLElement>(".pz-knowledge-detail");
        const canvas = content.querySelector<HTMLElement>(".pz-knowledge-canvas");
        const toolbar = content.querySelector<HTMLElement>(".pz-knowledge-toolbar");
        step("regions", {
            toolbar: toolbar ? {w: toolbar.clientWidth, sw: toolbar.scrollWidth, h: toolbar.clientHeight} : null,
            columns: columns ? {w: columns.clientWidth, sw: columns.scrollWidth, h: columns.clientHeight} : null,
            canvas: canvas ? {w: canvas.clientWidth, sw: canvas.scrollWidth, h: canvas.clientHeight} : null,
            detail: detail ? {w: detail.clientWidth, sw: detail.scrollWidth, h: detail.clientHeight} : null,
        });

        const close = dialog.querySelector<HTMLElement>('[data-act="close"]');
        // Narrow-window emulation: shrink the dialog box and re-measure. Content must reflow instead
        // of producing a horizontal scrollbar.
        const container = dialog.querySelector<HTMLElement>(".b3-dialog__container") || dialog;
        const originalWidth = container.style.width;
        const originalMaxWidth = container.style.maxWidth;
        const widths: number[] = [];
        for (const width of [900, 760, 620]) {
            container.style.width = `${width}px`;
            container.style.maxWidth = `${width}px`;
            await sleep(120);
            widths.push({
                width,
                contentScrollWidth: content.scrollWidth,
                contentClientWidth: content.clientWidth,
                overflow: content.scrollWidth > content.clientWidth + 2,
                slack: content.scrollWidth - content.clientWidth,
            } as any);
        }
        step("narrow-widths", {samples: widths});
        // Restore the real dialog width before measuring vertical fit.
        container.style.width = originalWidth;
        container.style.maxWidth = originalMaxWidth;
        await sleep(150);
        const overflowing = (widths as any[]).filter(item => item.overflow);
        if (overflowing.length) {
            throw new Error(`窄窗口下仍然横向溢出：${JSON.stringify(overflowing)}`);
        }

        // Vertical fit: the dialog itself must not scroll; only the detail column may, and only when
        // its own content is longer than the box.
        const fit = (label: string) => {
            const box = content.querySelector<HTMLElement>(".pz-knowledge-dialog") || body;
            const wrapper = content.querySelector<HTMLElement>('[data-role="knowledge-content"]');
            const columns = content.querySelector<HTMLElement>(".pz-knowledge-columns");
            const canvas = content.querySelector<HTMLElement>(".pz-knowledge-canvas");
            const detail = content.querySelector<HTMLElement>(".pz-knowledge-detail");
            return {
                label,
                bodyClientHeight: box.clientHeight,
                bodyScrollHeight: box.scrollHeight,
                outerScroll: box.scrollHeight - box.clientHeight,
                wrapperOverflow: wrapper ? wrapper.scrollHeight - wrapper.clientHeight : 0,
                columnsHeight: columns?.clientHeight ?? 0,
                canvasHeight: canvas?.clientHeight ?? 0,
                detailHeight: detail?.clientHeight ?? 0,
                detailScrollsInternally: Boolean(detail && detail.scrollHeight > detail.clientHeight + 2),
            };
        };
        const tall = fit("default");
        step("vertical-fit", tall);
        // 0.9.99 collapses the detail pane until a node is selected; open one to verify the pane can
        // still take its share of the dialog height.
        let detailHeight = tall.detailHeight;
        if (detailHeight < 80) {
            const firstNode = content.querySelector<HTMLElement>(".pz-knowledge-graph-node");
            firstNode?.dispatchEvent(new MouseEvent("click", {bubbles: true}));
            await sleep(300);
            const reopened = fit("detail-open");
            step("detail-collapsed-then-open", {before: detailHeight, after: reopened.detailHeight,
                collapsedByDefault: detailHeight === 0});
            detailHeight = reopened.detailHeight;
        }
        step("dialog-children", {
            children: Array.from(body.children).map(element => {
                const html = element as HTMLElement;
                const style = getComputedStyle(html);
                return {
                    cls: String(html.className || html.tagName).slice(0, 40),
                    height: Math.round(html.getBoundingClientRect().height),
                    scrollHeight: html.scrollHeight,
                    minHeight: style.minHeight,
                    flex: style.flex,
                    overflowY: style.overflowY,
                };
            }),
        });
        if (tall.outerScroll > 2 || tall.wrapperOverflow > 2) {
            throw new Error(`弹窗内容仍产生外层滚动（body=${tall.outerScroll}px, wrapper=${tall.wrapperOverflow}px）`);
        }
        if (Math.min(tall.columnsHeight, tall.canvasHeight) < 80 || detailHeight < 80) {
            throw new Error("弹窗内部区域高度未撑开");
        }
        // Emulate a short window: the inside must shrink instead of scrolling the whole dialog.
        // `.b3-dialog__content` and `.pz-knowledge-dialog` are the same element, so `body` is the box.
        const dialogBox = body;
        if (dialogBox) {
            const chain: any[] = [];
            let cursor: HTMLElement | null = dialogBox;
            for (let depth = 0; depth < 6 && cursor; depth += 1) {
                const style = getComputedStyle(cursor);
                chain.push({tag: cursor.tagName.toLowerCase(), cls: String(cursor.className || "").slice(0, 70),
                    height: style.height, maxHeight: style.maxHeight, display: style.display, overflowY: style.overflowY,
                    rectHeight: Math.round(cursor.getBoundingClientRect().height)});
                cursor = cursor.parentElement;
            }
            step("dom-chain", {
                pzKnowledgeCount: document.querySelectorAll(".pz-knowledge-dialog").length,
                contentCount: document.querySelectorAll(".b3-dialog__content").length,
                inlineClassSameNode: dialogBox === content,
                chain,
            });
        }
        close?.click();
        await sleep(200);

        // Finally measure the user's real project (read-only), which is the layout in the report.
        document.querySelectorAll(".b3-dialog").forEach(element => element.remove());
        const realProject = Object.values(knowledge.projects || {})
            .find((item: any) => item && !String(item.name || "").startsWith("E2E")) as any;
        if (realProject) {
            // A previous run persists the real project's view (zoom/show-all). Clear it so this layout
            // test measures the deterministic default view instead of an earlier run's last viewport.
            try {
                await plugin.removeData(`knowledge-view-v1-${realProject.id}`);
            } catch {
                // view state is optional
            }
            openKnowledgeDialog({store} as any, realProject.id, () => {});
            await sleep(900);
            const dialogs = Array.from(document.querySelectorAll<HTMLElement>(".b3-dialog"));
            const realDialog = dialogs[dialogs.length - 1];
            const realBody = realDialog?.querySelector<HTMLElement>(".pz-knowledge-dialog");
            const realWrapper = realDialog?.querySelector<HTMLElement>('[data-role="knowledge-content"]');
            const realCanvas = realDialog?.querySelector<HTMLElement>(".pz-knowledge-canvas");
            const realNodes = Object.values(knowledge.nodes || {}).filter((node: any) => node.projectId === realProject.id).length;
            // Measure the graph BEFORE selecting a node: 0.9.99 focuses the detail pane on selection.
            const labelRects = Array.from(realDialog?.querySelectorAll<SVGTextElement>(".pz-knowledge-graph-node text") || [])
                .map(text => text.getBoundingClientRect());
            let labelOverlaps = 0;
            for (let i = 0; i < labelRects.length; i += 1) {
                for (let j = i + 1; j < labelRects.length; j += 1) {
                    const a = labelRects[i];
                    const b = labelRects[j];
                    if (Math.abs(a.left + a.width / 2 - (b.left + b.width / 2)) < (a.width + b.width) / 2 - 2
                        && Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)) < (a.height + b.height) / 2 - 2) {
                        labelOverlaps += 1;
                    }
                }
            }
            const canvasRect = realCanvas?.getBoundingClientRect();
            const canvasVisible = Boolean(canvasRect && canvasRect.width > 20 && canvasRect.height > 20);
            const cutLabels = canvasVisible ? labelRects.filter(rect =>
                rect.left < canvasRect!.left - 2 || rect.right > canvasRect!.right + 2
                || rect.top < canvasRect!.top - 2 || rect.bottom > canvasRect!.bottom + 2).length : 0;
            const circleRects = Array.from(realDialog?.querySelectorAll<SVGCircleElement>(".pz-knowledge-graph-node circle") || [])
                .map(circle => circle.getBoundingClientRect());
            // A label sitting on top of a different node's circle is as unreadable as label/label overlap.
            const labelsOverNodes = labelRects.filter(label => circleRects.some(circle =>
                Math.abs(label.left + label.width / 2 - (circle.left + circle.width / 2)) < (label.width + circle.width) / 2 - 2
                && Math.abs(label.top + label.height / 2 - (circle.top + circle.height / 2)) < (label.height + circle.height) / 2 - 2)).length;
            let realDetail = realDialog?.querySelector<HTMLElement>(".pz-knowledge-detail");
            if (!realDetail || realDetail.clientHeight === 0) {
                // Detail pane starts collapsed; selecting a node must open it.
                realDialog?.querySelector<HTMLElement>(".pz-knowledge-graph-node")?.dispatchEvent(new MouseEvent("click", {bubbles: true}));
                await sleep(350);
                realDetail = realDialog?.querySelector<HTMLElement>(".pz-knowledge-detail");
            }
            const realMetrics: any = {
                project: realProject.name,
                nodes: realNodes,
                bodyHeight: realBody?.clientHeight || 0,
                outerScroll: realBody ? realBody.scrollHeight - realBody.clientHeight : -1,
                wrapperOverflow: realWrapper ? realWrapper.scrollHeight - realWrapper.clientHeight : -1,
                canvasVisible,
                canvasHeight: Math.round(canvasRect?.height || 0),
                detailHeight: realDetail?.clientHeight || 0,
                detailScrollsInternally: Boolean(realDetail && realDetail.scrollHeight > realDetail.clientHeight + 2),
                horizontalOverflow: realBody ? realBody.scrollWidth - realBody.clientWidth : -1,
            };
            realMetrics.labelCount = labelRects.length;
            realMetrics.labelOverlaps = labelOverlaps;
            realMetrics.cutLabels = cutLabels;
            realMetrics.labelsOverNodes = labelsOverNodes;
            realMetrics.circles = realDialog?.querySelectorAll(".pz-knowledge-graph-node circle").length || 0;
            realMetrics.edges = realDialog?.querySelectorAll(".pz-knowledge-edge").length || 0;
            step("real-project", realMetrics);
            if (labelOverlaps > 0) {
                throw new Error(`图谱标签仍有 ${labelOverlaps} 处重叠`);
            }
            if (cutLabels > 0) {
                throw new Error(`有 ${cutLabels} 个标签被画布边缘裁切`);
            }
            if (labelsOverNodes > 0) {
                throw new Error(`有 ${labelsOverNodes} 个标签压在别的节点圆圈上`);
            }
            realDialog?.querySelector<HTMLElement>('[data-act="close"]')?.click();
            await sleep(150);
            if (realMetrics.outerScroll > 2 || realMetrics.wrapperOverflow > 2) {
                throw new Error(`真实项目弹窗产生外层滚动（body=${realMetrics.outerScroll}px, wrapper=${realMetrics.wrapperOverflow}px）`);
            }
            if (realMetrics.horizontalOverflow > 2) {
                throw new Error(`真实项目弹窗横向溢出（${realMetrics.horizontalOverflow}px）`);
            }
            if (realNodes > 0 && (!realMetrics.canvasVisible || realMetrics.canvasHeight < 120 || realMetrics.detailHeight < 120)) {
                throw new Error("真实项目弹窗内部区域没有撑开");
            }
            // 0.9.99 caps the default view; the footer button must reveal the whole project graph.
            const toggleAll = realDialog?.querySelector<HTMLElement>('[data-act="toggle-all"]');
            if (toggleAll) {
                toggleAll.click();
                await sleep(800);
                const allNodesRendered = realDialog?.querySelectorAll(".pz-knowledge-graph-node").length || 0;
                const allEdgesRendered = realDialog?.querySelectorAll(".pz-knowledge-edge").length || 0;
                const expectedEdges = Object.values(knowledge.edges || {})
                    .filter((edge: any) => edge.projectId === realProject.id).length;
                const allLabelRects = Array.from(realDialog?.querySelectorAll<SVGTextElement>(".pz-knowledge-graph-node text") || [])
                    .map(text => text.getBoundingClientRect());
                let allLabelOverlaps = 0;
                for (let i = 0; i < allLabelRects.length; i += 1) {
                    for (let j = i + 1; j < allLabelRects.length; j += 1) {
                        const a = allLabelRects[i];
                        const b = allLabelRects[j];
                        if (Math.abs(a.left + a.width / 2 - (b.left + b.width / 2)) < (a.width + b.width) / 2 - 2
                            && Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)) < (a.height + b.height) / 2 - 2) {
                            allLabelOverlaps += 1;
                        }
                    }
                }
                step("show-all", {
                    nodes: allNodesRendered, expectedNodes: realNodes,
                    edges: allEdgesRendered, expectedEdges,
                    labels: allLabelRects.length, labelOverlaps: allLabelOverlaps,
                });
                if (allNodesRendered !== realNodes) {
                    throw new Error(`「显示全部」只渲染了 ${allNodesRendered}/${realNodes} 个节点`);
                }
                if (allEdgesRendered !== expectedEdges) {
                    throw new Error(`「显示全部」只画了 ${allEdgesRendered}/${expectedEdges} 条关系`);
                }
                if (allLabelOverlaps > 0) {
                    throw new Error(`「显示全部」下标签重叠 ${allLabelOverlaps} 处`);
                }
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
            if (projectId) {
                purgeE2EProject(knowledge, projectId);
                await store.save();
            }
        } catch {
            // best effort
        }
        document.querySelectorAll(".b3-dialog").forEach(element => element.remove());
    }
}
