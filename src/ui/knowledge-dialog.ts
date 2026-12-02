import {Dialog, showMessage} from "siyuan";
import type {PluginHost} from "../host";
import {newId} from "../storage";
import {
    currentPdfEvidence, coexistingClaims, decideKnowledgeMaintenanceCandidate, editKnowledgeEdge, editKnowledgeNode, mergeKnowledgeNodes, recordEvidence, recordResearchTrailEntry, removeKnowledgeEdge, removePdfFromProject, reviewKnowledgeEdge, reviewKnowledgeSupport, supportAssessment, undoKnowledgeBatch, undoKnowledgeChange, upsertKnowledgeEdge, upsertKnowledgeNode, verifyKnowledgeFormula,
    type KnowledgeEvidenceStance, type KnowledgeKind, type KnowledgeNode, type KnowledgeRelation, type KnowledgeState, type KnowledgeStatus,
} from "../qa/knowledge";
import {buildPdfKnowledgeIndex} from "../qa/project-index";
import {type KnowledgeViewMode} from "../qa/knowledge-view";
import {promptText} from "./prompt-dialog";
import {renderQaMarkdown} from "../qa/render";
import {layoutKnowledgeGraph, selectKnowledgeView} from "./knowledge-layout";

const KIND_LABEL: Record<KnowledgeKind, string> = {
    concept: "概念", method: "方法", finding: "结论", question: "问题", hypothesis: "假设", idea: "灵感",
};
const KIND_COLOR: Record<KnowledgeKind, string> = {
    concept: "#79b9a2", method: "#7fb2d6", finding: "#5c9fd3", question: "#9aa7b5", hypothesis: "#e8aa58", idea: "#be84db",
};
const STATUS_LABEL: Record<KnowledgeStatus, string> = {
    provisional: "待验证", grounded: "有原文摘录", contested: "有争议", superseded: "已过时",
};
const RELATION_LABEL: Record<KnowledgeRelation, string> = {
    supports: "支持", contradicts: "反驳", similar: "相似", improves: "改进", depends: "依赖", transfers: "可迁移到", inspires: "启发",
};
const RELATION_COLOR: Record<KnowledgeRelation, string> = {
    supports: "#5c9fd3", contradicts: "#dd655e", similar: "#aab3bd", improves: "#66b07a",
    depends: "#8f86c9", transfers: "#c69a4b", inspires: "#c07bb8",
};
const OPERATION_LABEL: Record<string, string> = {
    attach_source: "补充来源", revise_assertion: "修订主张", refine_condition: "细化条件",
    record_dispute: "记录分歧", create_candidate: "新认识",
};
const STANCE_LABEL: Record<string, string> = {supports: "支持", refutes: "反对", mentions: "仅提及", unclear: "不确定"};
const UNCERTAINTY_LABEL: Record<string, string> = {low: "低", medium: "中", high: "高"};
const escapeHtml = (value: string): string => String(value || "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch] as string));

/** Read-only knowledge is typeset; raw Markdown/TeX belongs only in edit controls. */
const renderReadOnly = (value: string): string => renderQaMarkdown(String(value || ""));
const renderReadOnlyInline = (value: string): string => renderReadOnly(value)
    .replace(/<\/?p\b[^>]*>/gi, " ").trim();


export interface KnowledgeDialogOptions {
    /** Open focused on one existing claim (entry from a PDF excerpt or search result). */
    focusNodeId?: string;
    /** Prefill the search box (entry from the current question or a path). */
    query?: string;
    viewMode?: KnowledgeViewMode;
}

/** Visible, editable projection of project memory. The underlying evidence and audit log stay intact. */
export function openKnowledgeDialog(host: PluginHost, projectId: string, openPdf: (attachmentId: string, page: number) => void,
    onProjectChanged?: () => void, options: KnowledgeDialogOptions = {}): void {
    const state = host.store.state.knowledge;
    let project = state.projects[projectId];
    if (!project) { showMessage("研究项目不存在", 3000, "error"); return; }
    const dialog = new Dialog({
        title: `知识图谱 · ${project.name}`,
        // Never wider than the window: a fixed 1120px dialog overflowed narrow windows and produced
        // a page-wide horizontal scrollbar.
        width: "min(1120px, 94vw)",
        // SiYuan writes the height as an inline style on .b3-dialog__container. A CSS-only height
        // loses to that inline height:auto, leaving the flex content collapsed to an empty strip.
        height: "min(800px, 90vh)",
        content: `<div class="b3-dialog__content pz-knowledge-dialog"><div data-role="knowledge-content"></div></div>
<div class="b3-dialog__action"><button class="b3-button b3-button--cancel" data-act="close">关闭</button></div>`,
    });
    // SiYuan sizes the outer container from its contents by default. Pin that shell so selecting
    // a node or expanding the review area changes only the inner regions, never the window frame.
    dialog.element.classList.add("pz-knowledge-shell");
    let indexAbort: AbortController | null = null;
    dialog.element.querySelector('[data-act="close"]')?.addEventListener("click", () => {
        indexAbort?.abort(); dialog.destroy();
    });
    const root = dialog.element.querySelector<HTMLElement>('[data-role="knowledge-content"]')!;
    let selectedId = options.focusNodeId && state.nodes[options.focusNodeId]?.projectId === projectId
        ? options.focusNodeId : "";
    let search = String(options.query || "").slice(0, 120);
    let researchQuestionFilter = "";
    /** Task-focused projections over the same graph: never duplicate nodes per question. */
    let viewMode: KnowledgeViewMode = options.viewMode || "explore";
    let indexProgress = "";
    let fingerprints: Record<string, string> = {};
    let fingerprintsLoaded = false;
    const graphSize = {width: 900, height: 600};
    let layoutSize = {width: 900, height: 600};
    /** Overview vs. whole project: the bounded local view is a default, not a hard cap. */
    let showAll = false;
    let lastViewSignature = "";
    let graphView = {x: 0, y: 0, width: graphSize.width, height: graphSize.height};
    let lastNodeClick = {id: "", at: 0};
    let knowledgeSaveError = "";
    let candidatesOpen = false;
    let focusId = "";
    const focusHistory = [""];
    let focusCursor = 0;
    const layoutPositions = new Map<string, {x: number; y: number}>();
    // View state is persisted separately from knowledge: it is navigation, not truth, and must not
    // generate audit records or evidence.
    let suppressViewPersist = false;
    let viewSaveTimer: ReturnType<typeof setTimeout> | null = null;
    const persistView = (immediate = false): void => {
        if (suppressViewPersist) return;
        const save = (): void => {
            void host.store.saveKnowledgeView?.(projectId, {
                version: 1,
                mode: viewMode,
                ...(focusId ? {focusNodeId: focusId} : {}),
                ...(selectedId ? {selectedNodeId: selectedId} : {}),
                ...(search ? {search} : {}),
                ...(showAll ? {showAll} : {}),
                box: {x: graphView.x, y: graphView.y, width: graphView.width, height: graphView.height},
                updatedAt: Date.now(),
            });
        };
        if (immediate) {
            if (viewSaveTimer) clearTimeout(viewSaveTimer);
            viewSaveTimer = null;
            save();
            return;
        }
        if (viewSaveTimer) clearTimeout(viewSaveTimer);
        viewSaveTimer = setTimeout(save, 250);
    };

    const zoomGraph = (factor: number, centerX = graphView.x + graphView.width / 2,
        centerY = graphView.y + graphView.height / 2): void => {
        const width = Math.max(180, Math.min(layoutSize.width * 2, graphView.width * factor));
        const height = width * graphSize.height / graphSize.width;
        graphView = {x: centerX - (centerX - graphView.x) * width / graphView.width,
            y: centerY - (centerY - graphView.y) * height / graphView.height, width, height};
        const svg = root.querySelector<SVGSVGElement>('[data-role="graph"]');
        svg?.setAttribute("viewBox", `${graphView.x} ${graphView.y} ${graphView.width} ${graphView.height}`);
    };

    const fitFocusView = (): void => {
        if (!focusId) {
            graphView = {x: 0, y: 0, width: graphSize.width, height: graphSize.height};
        } else {
            const nodes = Object.values(state.nodes).filter(node => node.projectId === projectId);
            const edges = Object.values(state.edges).filter(edge => edge.projectId === projectId);
            const points = selectKnowledgeView(nodes, edges, {focusId, limit: 24})
                .map(id => layoutPositions.get(id)).filter((point): point is {x: number; y: number} => Boolean(point));
            const xs = points.map(point => point.x);
            const ys = points.map(point => point.y);
            const minX = Math.min(...xs), maxX = Math.max(...xs);
            const minY = Math.min(...ys), maxY = Math.max(...ys);
            const width = points.length ? Math.max(300, maxX - minX + 160, (maxY - minY + 120) * graphSize.width / graphSize.height) : 500;
            const height = width * graphSize.height / graphSize.width;
            const x = points.length ? (minX + maxX) / 2 : graphSize.width / 2;
            const y = points.length ? (minY + maxY) / 2 : graphSize.height / 2;
            graphView = {x: x - width / 2, y: y - height / 2, width, height};
        }
        root.querySelector<SVGSVGElement>('[data-role="graph"]')?.setAttribute("viewBox",
            `${graphView.x} ${graphView.y} ${graphView.width} ${graphView.height}`);
    };

    const focusGraphNode = (nodeId: string): void => {
        if (focusId !== nodeId) {
            focusHistory.splice(focusCursor + 1);
            focusHistory.push(nodeId);
            focusCursor = focusHistory.length - 1;
        }
        focusId = nodeId;
        search = "";
        selectedId = nodeId;
        render();
        fitFocusView();
    };

    let knowledgeWritePending = false;
    const saveKnowledge = async (): Promise<boolean> => {
        if (knowledgeWritePending) return false;
        knowledgeWritePending = true;
        try {
            let saved = false;
            try {
                saved = (await host.store.save()) !== false;
            } catch (error) {
                console.warn("[pdf-zotero] knowledge save failed", error);
            }
            if (!saved) {
                showMessage("知识图谱保存失败；请检查思源存储后重试", 6000, "error");
                return false;
            }
            return true;
        } finally {
            knowledgeWritePending = false;
        }
    };

    const reportKnowledgeSaveError = (message: string): void => {
        knowledgeSaveError = message;
        const banner = root.querySelector<HTMLElement>('[data-role="knowledge-save-error"]');
        if (banner) banner.textContent = message;
        showMessage(message, 6000, "error");
    };
    const commitKnowledge = async <T>(mutate: (candidate: KnowledgeState) => T | null | false): Promise<T | null> => {
        if (knowledgeWritePending) return null;
        knowledgeWritePending = true;
        try {
            const expected = JSON.stringify(state);
            const candidate = JSON.parse(expected) as KnowledgeState;
            const result = mutate(candidate);
            if (!result) return null;
            const saved = await host.store.saveKnowledgeCandidate(expected, candidate);
            if (saved === "saved") {
                project = state.projects[projectId];
                knowledgeSaveError = "";
                return result;
            }
            reportKnowledgeSaveError(saved === "failed"
                ? "知识图谱保存失败；本次编辑未提交，请检查思源存储后重试"
                : saved === "invalid"
                    ? "知识数据未通过一致性校验（存在失效引用或跨项目引用）；本次编辑未提交"
                    : "知识图谱已被其他操作更新；本次编辑未提交，请查看最新内容后重试");
            return null;
        } finally {
            knowledgeWritePending = false;
        }
    };

    const choiceLabel = (node: KnowledgeNode): string => `${node.title} · ${KIND_LABEL[node.kind]} · ${node.id.slice(-6)}`;
    const resolveChoice = (value: string, candidates: KnowledgeNode[]): string => {
        const direct = candidates.find(node => node.id === value);
        if (direct) return direct.id;
        return candidates.find(node => choiceLabel(node) === value)?.id || "";
    };

    const render = (): void => {
        const projectNodes = Object.values(state.nodes).filter(node => node.projectId === projectId);
        const researchQuestions = [...new Set(projectNodes.map(node => node.researchQuestion).filter((value): value is string => Boolean(value)))].sort();
        const allNodes = researchQuestionFilter ? projectNodes.filter(node => node.researchQuestion === researchQuestionFilter) : projectNodes;
        const topicNodeIds = new Set(allNodes.map(node => node.id));
        const projectEdges = Object.values(state.edges).filter(edge => edge.projectId === projectId
            && (!researchQuestionFilter || topicNodeIds.has(edge.fromId) && topicNodeIds.has(edge.toId)));
        const evidenceUsable = (evidenceId: string): boolean => {
            const item = state.evidence[evidenceId];
            return Boolean(item && (item.origin !== "pdf" || (fingerprintsLoaded && currentPdfEvidence(item, fingerprints))));
        };
        const withSelected = (ids: string[], cap: number): string[] => {
            const set = new Set(ids);
            // Keep the selected claim visible in focused projections so its detail pane can be used.
            if (selectedId && state.nodes[selectedId]?.projectId === projectId) set.add(selectedId);
            return [...set].slice(0, cap);
        };
        let visibleIds: string[];
        if (viewMode === "evidence") {
            visibleIds = withSelected(allNodes
                .filter(node => node.status !== "superseded" && node.evidenceIds.some(evidenceUsable))
                .sort((a, b) => b.evidenceIds.filter(evidenceUsable).length - a.evidenceIds.filter(evidenceUsable).length
                    || b.updatedAt - a.updatedAt)
                .map(node => node.id), 30);
        } else if (viewMode === "compare") {
            const compareRelations = new Set(["contradicts", "similar", "improves", "depends"]);
            const ids: string[] = [];
            for (const edge of projectEdges.filter(item => compareRelations.has(item.relation))) {
                if (state.nodes[edge.fromId] && state.nodes[edge.toId]) ids.push(edge.fromId, edge.toId);
            }
            visibleIds = withSelected([...new Set(ids)], 30);
        } else {
            const base = showAll && !search && !focusId
                ? allNodes.map(node => node.id)
                : selectKnowledgeView(allNodes, projectEdges, {focusId, query: search, limit: 24});
            // An explicit entry claim stays visible even when the search text would filter it out.
            visibleIds = withSelected(base, 60);
        }
        const visibleSet = new Set(visibleIds);
        const visible = visibleIds.map(id => state.nodes[id]).filter(Boolean);
        const selected = visibleSet.has(selectedId) ? state.nodes[selectedId] : undefined;
        const edges = projectEdges.filter(edge => visibleSet.has(edge.fromId) && visibleSet.has(edge.toId));
        // A larger view needs a larger virtual canvas, otherwise 50+ nodes and their labels collide.
        const layoutScale = Math.max(1, Math.sqrt(Math.max(1, visible.length) / 12));
        layoutSize = {width: Math.round(900 * layoutScale), height: Math.round(600 * layoutScale)};
        const viewSignature = `${visible.length}|${focusId}|${search}|${showAll}|${viewMode}`;
        if (!focusId && viewSignature !== lastViewSignature) {
            // Reset to the full drawing when the visible set changes (overview / show-all / search).
            graphView = {x: 0, y: 0, width: layoutSize.width, height: layoutSize.height};
            lastViewSignature = viewSignature;
        }
        // Force-directed layout with collision + label avoidance. Without it, a dozen nodes packed
        // their labels on top of each other and the straight edges cut through both text and circles.
        const layout = layoutKnowledgeGraph(
            visible.map(node => ({id: node.id, title: node.title})),
            edges.map(edge => ({fromId: edge.fromId, toId: edge.toId, relation: edge.relation})),
            {width: layoutSize.width, height: layoutSize.height,
                labelChars: visible.length > 40 ? 8 : visible.length > 12 ? 10 : 12,
                previous: Object.fromEntries(layoutPositions)},
        );
        for (const point of layout.nodes) layoutPositions.set(point.id, {x: point.x, y: point.y});
        const positions = new Map(layout.nodes.map(node => [node.id, node]));
        const relationReviewCurrent = (edge: typeof state.edges[string]): boolean => edge.validation === "reviewed"
            && edge.evidenceIds.every(id => {
                const item = state.evidence[id];
                return Boolean(item && (item.origin !== "pdf" || (fingerprintsLoaded && currentPdfEvidence(item, fingerprints))));
            });
        const svgEdges = edges.map((edge, index) => {
            const a = positions.get(edge.fromId)!;
            const b = positions.get(edge.toId)!;
            const color = RELATION_COLOR[edge.relation] || "#9aa7b5";
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const length = Math.max(1, Math.hypot(dx, dy));
            const ux = dx / length;
            const uy = dy / length;
            const startX = a.x + ux * (a.r + 2);
            const startY = a.y + uy * (a.r + 2);
            const endX = b.x - ux * (b.r + 7);
            const endY = b.y - uy * (b.r + 7);
            // Bow each edge a little and alternate the side, so parallel/reverse relations stay apart.
            const bow = Math.min(30, length * 0.14) * (index % 2 === 0 ? 1 : -1);
            const controlX = (startX + endX) / 2 - uy * bow;
            const controlY = (startY + endY) / 2 + ux * bow;
            const active = Boolean(selected && (edge.fromId === selected.id || edge.toId === selected.id));
            const candidate = !relationReviewCurrent(edge);
            return `<path class="pz-knowledge-edge${active ? " is-active" : ""}${candidate ? " is-candidate" : ""}" d="M${startX} ${startY} Q${controlX} ${controlY} ${endX} ${endY}" stroke="${color}" marker-end="url(#pz-arrow-${edge.relation})"><title>${escapeHtml(RELATION_LABEL[edge.relation])}${candidate ? " · 待审阅" : " · 人工已审阅"}${edge.condition ? `：${escapeHtml(edge.condition.slice(0, 60))}` : ""}</title></path>`;
        }).join("");
        const defs = Object.entries(RELATION_COLOR).map(([relation, color]) =>
            `<marker id="pz-arrow-${relation}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${color}"/></marker>`).join("");
        const svgNodes = layout.nodes.map(placed => {
            const node = state.nodes[placed.id];
            if (!node) return "";
            const color = KIND_COLOR[node.kind] || "#79b9a2";
            const isSelected = node.id === selectedId;
            const radius = isSelected ? placed.r + 3 : placed.r;
            return `<g data-node-id="${escapeHtml(node.id)}" class="pz-knowledge-graph-node${isSelected ? " is-selected" : ""}" tabindex="0" role="button" aria-selected="${isSelected}" aria-label="${escapeHtml(node.title)} · ${KIND_LABEL[node.kind]}；按 Enter 选中，再次按 Enter 展开邻域">
<circle cx="${placed.x}" cy="${placed.y}" r="${radius}" fill="${color}" stroke="${isSelected ? "var(--b3-theme-primary)" : "#fff"}" stroke-width="2"/>
<text x="${placed.labelX}" y="${placed.labelY}" text-anchor="middle">${escapeHtml(placed.label)}</text>
<title>${escapeHtml(node.title)} · ${KIND_LABEL[node.kind]} · ${STATUS_LABEL[node.status]}</title></g>`;
        }).join("");
        const related = selected ? Object.values(state.edges).filter(edge => edge.projectId === projectId && (edge.fromId === selected.id || edge.toId === selected.id)) : [];
        const comparisons = viewMode === "compare" && selected ? coexistingClaims(state, selected.id) : [];
        const pendingCandidates = Object.values(state.maintenanceCandidates || {}).filter(item => item.projectId === projectId && item.status === "pending")
            .sort((a, b) => b.createdAt - a.createdAt);
        const evidence = selected ? selected.evidenceIds.map(id => state.evidence[id]).filter(Boolean) : [];
        const evidenceHtml = (item: typeof state.evidence[string]): string => item.origin === "pdf"
            ? `<button data-pdf="${escapeHtml(item.attachmentId || "")}" data-page="${item.page}">PDF p.${item.page} · ${renderReadOnlyInline(item.quote.slice(0, 125))}${!fingerprintsLoaded ? " · 校验中" : currentPdfEvidence(item, fingerprints) ? "" : " · 待复核（PDF 版本已变化或旧证据）"}</button>`
            : `<div>${item.origin === "user" ? "用户" : "问答"} · ${renderReadOnlyInline(item.quote.slice(0, 125))}</div>`;
        const seenBatches = new Set<string>();
        const changes = state.changes.filter(change => change.projectId === projectId).slice().reverse()
            .filter(change => {
                if (!change.batchId) return true;
                if (seenBatches.has(change.batchId)) return false;
                seenBatches.add(change.batchId);
                return true;
            }).slice(0, 10);
        // Knowledge content is rendered (Markdown + LaTeX) instead of showing raw source. Formulas
        // live inside the content text; legacy formula blocks are folded into the same rendered area
        // so nothing becomes invisible after the separate formula module was removed.
        const legacyFormulas = (selected?.contentBlocks || []).filter(block => block.kind === "formula");
        const renderedBody = [
            renderQaMarkdown(selected?.body || ""),
            ...legacyFormulas.map(block => {
                const source = block.sourceEvidenceId ? state.evidence[block.sourceEvidenceId] : null;
                const verified = block.verification === "source-verified";
                return `<div class="pz-knowledge-legacy-formula">${renderQaMarkdown(`$$${block.latex}$$`)}
${block.variables ? `<div class="pz-muted pz-knowledge-readonly">变量：${renderReadOnlyInline(block.variables)}</div>` : ""}
${block.units ? `<div class="pz-muted pz-knowledge-readonly">单位：${renderReadOnlyInline(block.units)}</div>` : ""}
${block.conditions ? `<div class="pz-muted pz-knowledge-readonly">适用条件：${renderReadOnlyInline(block.conditions)}</div>` : ""}
<p class="pz-muted">${verified ? "原文已核验" : "人工转录；未与 PDF 原式核对"}${block.needsReview ? " · 待复核" : ""}${source?.origin === "pdf" ? ` · 来源 PDF p.${source.page}` : ""}</p>
${source?.origin === "pdf" ? `<button data-pdf="${escapeHtml(source.attachmentId || "")}" data-page="${source.page}">查看对应 PDF p.${source.page}</button>` : ""}
${source?.origin === "pdf" && !verified ? `<button data-verify-formula="${escapeHtml(block.id)}">核验与原文一致</button>` : ""}</div>`;
            }),
        ].join("");
        root.innerHTML = `
<div class="pz-knowledge-toolbar"><input class="b3-text-field" data-role="search" placeholder="搜索概念、方法、灵感" value="${escapeHtml(search)}">
<select class="b3-select" data-field="research-question-filter" aria-label="按研究问题聚焦"><option value="">全部研究问题</option>${researchQuestions.map(question => `<option value="${escapeHtml(question)}" ${researchQuestionFilter === question ? "selected" : ""}>${escapeHtml(question)} · ${projectNodes.filter(node => node.researchQuestion === question).length}</option>`).join("")}</select>
<select class="b3-select" data-field="view-mode" aria-label="知识视角">${([["explore", "探索"], ["evidence", "证据"], ["compare", "比较"]] as Array<[KnowledgeViewMode, string]>).map(([value, name]) => `<option value="${value}" ${viewMode === value ? "selected" : ""}>视角：${name}</option>`).join("")}</select>
<select class="b3-select" data-field="new-kind" aria-label="新知识类型">${Object.entries(KIND_LABEL).map(([value, name]) => `<option value="${value}" ${value === "idea" ? "selected" : ""}>${name}</option>`).join("")}</select>
<button class="b3-button" data-act="new-node">＋ 新建知识</button>
<button class="b3-button b3-button--text" data-act="index" ${indexAbort ? "disabled" : ""}>建立/更新全文索引</button>
${indexAbort ? `<button class="b3-button b3-button--text" data-act="cancel-index">取消</button>` : ""}
<span data-role="index-progress">${escapeHtml(indexProgress)}</span>
<span class="pz-knowledge-save-error" data-role="knowledge-save-error" role="alert">${escapeHtml(knowledgeSaveError)}</span>
<span>${allNodes.length} 个节点 · ${Object.values(state.edges).filter(edge => edge.projectId === projectId).length} 条关系</span></div>
<details class="pz-knowledge-members"><summary>项目文献（${project.attachmentIds.length}）</summary>
${project.attachmentIds.map(id => `<div><span>${escapeHtml(host.store.getAttachment(id)?.fileName || id)}</span><button data-remove-pdf="${escapeHtml(id)}" ${indexAbort ? "disabled" : ""}>移出项目</button></div>`).join("") || "暂无文献"}
</details>
${pendingCandidates.length ? `<details class="pz-knowledge-candidates" data-role="maintenance-candidates" ${candidatesOpen ? "open" : ""}><summary>待审阅的知识变更（${pendingCandidates.length}）</summary>
${pendingCandidates.slice(0, 12).map(item => {
    const target = state.nodes[item.targetNodeId];
    const isNew = !item.targetNodeId && item.operation === "create_candidate";
    const outdated = !isNew && (!target || item.targetRevisionAt !== undefined && target.updatedAt !== item.targetRevisionAt);
    const sourcePending = item.evidenceIds.some(id => {
        const evidence = state.evidence[id];
        return !evidence || evidence.origin === "pdf" && (!fingerprintsLoaded || !currentPdfEvidence(evidence, fingerprints));
    });
    const sources = item.evidenceIds.map(id => state.evidence[id]).filter(Boolean);
    const operation = item.operation || "revise_assertion";
    const operationLabel = OPERATION_LABEL[operation] || operation;
    const isDispute = operation === "record_dispute";
    const isRefine = operation === "refine_condition";
    return `<div class="pz-knowledge-candidate"><div><strong>${escapeHtml(operationLabel)}：${escapeHtml(item.proposedTitle)}</strong>${isNew ? " · 尚未入图" : ` → ${escapeHtml(target?.title || "已移除的节点")}`}</div>
${item.rationale && !isDispute ? `<div class="pz-knowledge-readonly">${renderReadOnly(item.rationale)}</div>` : ""}
${item.proposedResearchQuestion ? `<small>建议归入研究问题：${renderReadOnlyInline(item.proposedResearchQuestion)}</small>` : ""}
${isDispute ? `<div class="pz-knowledge-candidate-meta"><small>立场：${STANCE_LABEL[item.stance || "unclear"]}${item.uncertainty ? ` · 不确定性：${UNCERTAINTY_LABEL[item.uncertainty] || item.uncertainty}` : ""}</small>
${item.rationale ? `<div class="pz-knowledge-readonly">${renderReadOnly(item.rationale)}</div>` : ""}</div>` : ""}
${isRefine || !isDispute ? `<div class="pz-knowledge-candidate-compare"><div><small>${isNew ? "新知识身份" : isRefine ? "当前正文（不改写）" : "当前内容（将被替换）"}</small><div class="pz-knowledge-readonly">${renderReadOnly(isNew ? "尚未写入知识网络" : target?.body || "节点已移除")}</div></div>
<div><small>${isRefine ? "正文保持不变" : "建议内容（未经核验）"}</small><div class="pz-knowledge-readonly">${renderReadOnly(isRefine ? "条件细化不修改主张正文" : item.proposedBody)}</div></div></div>` : ""}
<div class="pz-knowledge-candidate-compare"><div><small>当前适用条件</small><div class="pz-knowledge-readonly">${renderReadOnly(target?.conditions || "未记录")}</div></div>
<div><small>建议适用条件</small><div class="pz-knowledge-readonly">${renderReadOnly(item.proposedConditions || "未记录；不表示无条件适用")}</div></div></div>
<details><summary>查看 ${sources.length} 条来源原文与定位</summary><div class="pz-knowledge-candidate-sources">${sources.map(evidenceHtml).join("") || "来源已丢失"}</div></details>
${target?.contentBlocks?.length && !isDispute ? `<small>原节点有 ${target.contentBlocks.length} 条公式；接受后相关公式将标为待复核，暂不用于问答。</small>` : ""}
<small>${outdated ? "目标已变化，不能直接应用" : sourcePending ? "来源待版本复核" : isDispute ? "摘录可定位不等于已证明分歧成立，请核对后确认" : "摘录可定位不等于支持建议内容，请核对后应用"}</small>
<div><button data-candidate-accept="${escapeHtml(item.id)}" ${outdated || sourcePending ? "disabled" : ""}>${isNew ? "确认加入" : operation === "create_candidate" ? "归入已有知识" : isDispute ? "记录分歧" : isRefine ? "应用条件细化" : "应用修订"}</button>${isNew ? "" : `<button data-candidate-separate="${escapeHtml(item.id)}" ${outdated || sourcePending ? "disabled" : ""}>保留为独立主张</button>`}<button data-candidate-dismiss="${escapeHtml(item.id)}">忽略</button></div></div>`;
}).join("")}${pendingCandidates.length > 12 ? `<small>还有 ${pendingCandidates.length - 12} 条；处理当前候选后继续显示。</small>` : ""}</details>` : ""}
<div class="pz-knowledge-columns${selected ? "" : " is-canvas-only"}"><div class="pz-knowledge-canvas" tabindex="0" aria-label="知识图谱画布；滚轮缩放，拖动平移，双击节点聚焦，按 0 复位">
<svg data-role="graph" viewBox="${graphView.x} ${graphView.y} ${graphView.width} ${graphView.height}" role="img" aria-label="${escapeHtml(project.name)} 知识图谱"><defs>${defs}</defs>${svgEdges}${svgNodes}</svg>
${!visible.length ? `<small class="pz-muted">${viewMode === "compare" ? "暂无条件并存/冲突关系；可在详情中添加关系，或用“保留为独立主张”建立对照。" : viewMode === "evidence" ? "当前没有带可用来源的节点。" : "当前视角没有匹配的知识。"}</small>` : ""}
${allNodes.length > visible.length || focusId || showAll ? `<small>${focusId ? `焦点：${escapeHtml(state.nodes[focusId]?.title || "已移除")} · ` : ""}${viewMode === "evidence" ? "证据视角 · " : viewMode === "compare" ? "比较视角 · " : ""}${showAll && !focusId && !search ? `显示全部 ${visible.length} 个节点` : `显示 ${visible.length}/${allNodes.length} 个节点`} <button class="pz-knowledge-toggle-all" data-act="toggle-all">${showAll ? "只看局部" : `显示全部（${allNodes.length}）`}</button>${focusId ? " · 双击节点展开邻域，Alt+←/→ 返回/前进" : ""}</small>` : ""}
</div><div class="pz-knowledge-detail">${selected ? `
<div class="pz-knowledge-fields"><div class="pz-knowledge-identity"><span class="pz-knowledge-kind" aria-label="知识类型">${KIND_LABEL[selected.kind]}</span><input class="b3-text-field" data-field="title" aria-label="知识标题" value="${escapeHtml(selected.title)}"></div>
${selected.aliases?.length ? `<small>别名：${escapeHtml(selected.aliases.join("、"))}</small>` : ""}
<label>所属研究问题 <input class="b3-text-field" data-field="research-question" list="pz-research-questions" value="${escapeHtml(selected.researchQuestion || "")}" placeholder="例如：PVC Gel 如何变形？；留空表示未归类"><datalist id="pz-research-questions">${researchQuestions.map(question => `<option value="${escapeHtml(question)}"></option>`).join("")}</datalist></label>
<label>内容<div class="pz-knowledge-body" data-role="body-view">
<div class="pz-knowledge-body-rendered" data-role="body-rendered" tabindex="0" role="button" aria-label="知识内容">${selected.body ? renderedBody : `<span class="pz-muted">暂无内容</span>`}</div>
<textarea class="b3-text-field pz-knowledge-body-source" data-field="body" data-role="body-source" rows="6" hidden>${escapeHtml(selected.body)}</textarea>
</div></label>
${(selected.conditions || "").trim()
    ? `<label>适用条件与边界 <div class="pz-knowledge-body"><div class="pz-knowledge-body-rendered" data-role="conditions-rendered" tabindex="0" role="button" aria-label="适用条件与边界">${renderReadOnly(selected.conditions)}</div><textarea class="b3-text-field pz-knowledge-body-source" data-field="conditions" data-role="conditions-source" rows="2" placeholder="实验设置、模型假设；未记录不等于普遍适用" hidden>${escapeHtml(selected.conditions)}</textarea></div></label>`
    : `<div class="pz-knowledge-conditions-add"><button type="button" class="b3-button b3-button--text" data-act="add-conditions">＋ 适用条件</button></div>`}
<label>状态 <select class="b3-select" data-field="status">${Object.entries(STATUS_LABEL).map(([value, name]) => `<option value="${value}" ${selected.status === value ? "selected" : ""}>${name}</option>`).join("")}</select></label>
<small>来源语义核验：${{unreviewed: "未核验；摘录出现不等于支持主张", supported: "已人工标记支持", refuted: "已人工标记反对", mixed: "支持与反对依据并存"}[supportAssessment(state, selected.id,
    id => !fingerprintsLoaded ? state.evidence[id]?.origin !== "pdf" : Boolean(state.evidence[id] && currentPdfEvidence(state.evidence[id], fingerprints)))]}</small>
<label><input type="checkbox" data-field="locked" ${selected.locked ? "checked" : ""}> 锁定，禁止 AI 自动改写</label>
<button class="b3-button b3-button--text" data-act="save-node">保存修改</button></div>
${selected.status !== "superseded" && allNodes.some(node => node.id !== selected.id && node.kind === selected.kind && node.status !== "superseded") ? `<div class="pz-knowledge-link"><input class="b3-text-field" data-field="merge-target" list="pz-knowledge-merge-options" placeholder="搜索同类节点以合并" autocomplete="off"><datalist id="pz-knowledge-merge-options"></datalist><button class="b3-button b3-button--text" data-act="merge-node">合并到此节点</button></div>` : ""}
<h4>来源</h4><div class="pz-knowledge-evidence">${evidence.map(item => {
    const link = Object.values(state.supportLinks || {}).find(value => value.nodeId === selected.id && value.evidenceId === item.id);
    const stale = item.origin === "pdf" && (!fingerprintsLoaded || !currentPdfEvidence(item, fingerprints));
    return `<div class="pz-knowledge-source-item">${evidenceHtml(item)}<details><summary>判断此来源与主张的关系${link?.reviewState === "reviewed" ? ` · ${link.stance === "supports" ? "支持" : link.stance === "refutes" ? "反对" : "仅提及"}${link.condition ? ` · 条件：${escapeHtml(link.condition)}` : ""}` : " · 未核验"}</summary>
<input class="b3-text-field" data-support-condition="${escapeHtml(item.id)}" placeholder="审阅条件（可留空，例如：仅 30 wt% 以下）" value="${escapeHtml(link?.condition || "")}">
<select class="b3-select" data-support-review="${escapeHtml(item.id)}" aria-label="判断来源与主张的关系" ${stale ? "disabled" : ""}>
<option value="">选择判断…</option><option value="mentions">仅提及</option><option value="supports">支持</option><option value="refutes">反对</option></select>
${stale ? "<small>PDF 来源尚未通过版本核验，暂不能审阅。</small>" : ""}</details></div>`;
}).join("") || "暂无来源"}</div>
<h4>关联</h4>${viewMode === "compare" ? `<h4>条件下对照</h4>${comparisons.length ? `<table class="pz-knowledge-compare"><thead><tr><th>对方主张</th><th>关系</th><th>对方条件</th><th>当前条件</th><th>来源</th></tr></thead><tbody>${comparisons.map(item => `<tr><td><button class="pz-knowledge-link-node" data-focus-node="${escapeHtml(item.node.id)}">${escapeHtml(item.node.title)}</button></td><td>${escapeHtml(RELATION_LABEL[item.relation] || item.relation)}</td><td>${renderReadOnlyInline(item.node.conditions ?? "未记录")}</td><td>${renderReadOnlyInline(selected.conditions ?? "未记录")}</td><td>${item.evidenceCount} 条</td></tr>`).join("")}</tbody></table>` : `<p class="pz-muted">该主张暂无并存/冲突关系。</p>`}` : ""}<div>${related.map(edge => {
    const otherId = edge.fromId === selected.id ? edge.toId : edge.fromId;
    const other = state.nodes[otherId];
    const hasOwnCondition = Boolean(selected.conditions?.trim());
    const hasOtherCondition = Boolean(other?.conditions?.trim());
    const boundaryCompare = hasOwnCondition || hasOtherCondition
        ? `<div class="pz-knowledge-relation-boundary"><span>条件对照</span><span>本主张「${renderReadOnlyInline(selected.conditions || "未记录")}」 · 对方「${renderReadOnlyInline(other?.conditions || "未记录")}」</span></div>` : "";
    const reviewStatus = relationReviewCurrent(edge) ? "人工已审阅" : edge.validation === "reviewed"
        ? "来源待复核，审阅暂不生效" : "待审阅；端点来源不证明关系";
    const statusShort = relationReviewCurrent(edge) ? "已审阅" : edge.validation === "reviewed" ? "待复核" : "待审阅";
    return `<div class="pz-knowledge-relation"><div class="pz-knowledge-relation-head"><span class="pz-knowledge-relation-type">${escapeHtml(RELATION_LABEL[edge.relation])}</span><button class="pz-knowledge-link-node" data-focus-node="${escapeHtml(otherId)}" title="${escapeHtml(other?.title || "已移除")}">${escapeHtml(other?.title || "已移除")}</button><span class="pz-knowledge-relation-state" title="${escapeHtml(reviewStatus)}">${statusShort}</span></div>
${edge.condition ? `<div class="pz-knowledge-relation-condition"><span>条件</span><span class="pz-knowledge-relation-condition-text" title="${escapeHtml(edge.condition)}">${renderReadOnlyInline(edge.condition)}</span></div>` : ""}
${boundaryCompare}
<details><summary>${edge.createdBy === "ai" ? "综合推断所用来源" : "关联依据"}（${edge.evidenceIds.length}）</summary><div class="pz-knowledge-relation-detail"><small>${edge.provenance === "cross-source-synthesis" ? "跨文献综合推断 · " : ""}${reviewStatus}</small>${edge.condition ? `<div class="pz-knowledge-readonly">完整条件：${renderReadOnlyInline(edge.condition)}</div>` : ""}<div class="pz-knowledge-evidence">${edge.evidenceIds.map(id => state.evidence[id]).filter(Boolean).map(evidenceHtml).join("") || "暂无依据"}</div>
${edge.reviewNote ? `<div class="pz-knowledge-readonly">审阅理由：${renderReadOnlyInline(edge.reviewNote)}</div>${edge.condition ? `<div class="pz-knowledge-readonly">审阅条件：${renderReadOnlyInline(edge.condition)}</div>` : ""}` : `<input class="b3-text-field" data-edge-condition="${escapeHtml(edge.id)}" placeholder="审阅条件（可留空）" value="${escapeHtml(edge.condition || "")}"><button data-edge-review="${escapeHtml(edge.id)}" ${edge.evidenceIds.some(id => {
    const item = state.evidence[id];
    return item?.origin === "pdf" && (!fingerprintsLoaded || !currentPdfEvidence(item, fingerprints));
}) ? "disabled title=\"PDF 来源待版本复核\"" : ""}>审阅此关系</button>`}<div class="pz-knowledge-relation-actions"><button data-edge-edit="${escapeHtml(edge.id)}">编辑</button><button data-edge-remove="${escapeHtml(edge.id)}">删除</button></div></div></details></div>`;
}).join("") || "暂无关联"}</div>
${selected.status !== "superseded" ? `<div class="pz-knowledge-link"><input class="b3-text-field" data-field="target" list="pz-knowledge-target-options" placeholder="搜索关联目标" autocomplete="off"><datalist id="pz-knowledge-target-options"></datalist>
<select class="b3-select" data-field="relation">${Object.entries(RELATION_LABEL).map(([value, name]) => `<option value="${value}">${name}</option>`).join("")}</select>
<button class="b3-button" data-act="add-edge" ${allNodes.some(node => node.id !== selected.id && node.status !== "superseded") ? "" : "disabled"}>添加关系</button></div>` : ""}` : "选择一个节点查看和维护知识"}</div></div>
<details class="pz-knowledge-history"><summary>最近变更（可撤销）</summary>${changes.map(change => `<div>${new Date(change.at).toLocaleString()} · ${change.actor === "ai" ? "AI" : "用户"} · ${renderReadOnlyInline(change.reason)}
<button ${change.batchId ? `data-undo-batch="${escapeHtml(change.batchId)}"` : `data-undo="${escapeHtml(change.id)}"`} ${change.revertedBy ? "disabled" : ""}>撤销</button></div>`).join("") || "暂无变更"}</details>`;

        const searchInput = root.querySelector<HTMLInputElement>('[data-role="search"]');
        root.querySelector<HTMLSelectElement>('[data-field="research-question-filter"]')?.addEventListener("change", event => {
            researchQuestionFilter = (event.target as HTMLSelectElement).value;
            selectedId = "";
            focusId = "";
            render();
            fitFocusView();
        });
        // Rebuilding the dialog replaces this input. Doing that while an IME composition is active
        // destroys the composition, so the Chinese candidate window vanished mid-typing. Skip the
        // rebuild until the composition commits, then apply the filter once.
        let composing = false;
        const applySearch = (value: string, caretHint?: number): void => {
            search = value;
            const caret = caretHint ?? search.length;
            render();
            const next = root.querySelector<HTMLInputElement>('[data-role="search"]');
            if (!next) return;
            next.focus();
            try {
                next.setSelectionRange(caret, caret);
            } catch {
                // Some input types reject setSelectionRange; focus alone is enough.
            }
        };
        searchInput?.addEventListener("compositionstart", () => {
            composing = true;
        });
        searchInput?.addEventListener("compositionend", event => {
            composing = false;
            const input = event.target as HTMLInputElement;
            applySearch(input.value, input.selectionStart ?? input.value.length);
        });
        searchInput?.addEventListener("input", event => {
            if (composing || (event as InputEvent).isComposing) return;
            const input = event.target as HTMLInputElement;
            applySearch(input.value, input.selectionStart ?? input.value.length);
        });
        const wireNodePicker = (field: string, optionsId: string, candidates: KnowledgeNode[]): void => {
            const input = root.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
            const options = root.querySelector<HTMLDataListElement>(`#${optionsId}`);
            if (!input || !options) return;
            const update = (): void => {
                const query = input.value.toLocaleLowerCase().trim();
                options.innerHTML = candidates.filter(node => !query || `${node.title} ${node.body}`.toLocaleLowerCase().includes(query))
                    .slice(0, 8).map(node => `<option value="${escapeHtml(choiceLabel(node))}"></option>`).join("");
            };
            input.addEventListener("input", update);
            update();
        };
        wireNodePicker("merge-target", "pz-knowledge-merge-options",
            allNodes.filter(node => node.id !== selectedId && node.kind === selected?.kind && node.status !== "superseded"));
        wireNodePicker("target", "pz-knowledge-target-options",
            allNodes.filter(node => node.id !== selectedId && node.status !== "superseded"));
        root.querySelector<HTMLDetailsElement>('[data-role="maintenance-candidates"]')?.addEventListener("toggle", event => {
            candidatesOpen = (event.currentTarget as HTMLDetailsElement).open;
        });
        root.querySelectorAll<HTMLButtonElement>('[data-candidate-accept], [data-candidate-separate]').forEach(button => button.addEventListener("click", async () => {
            const candidateId = button.dataset.candidateAccept || button.dataset.candidateSeparate || "";
            const decision = button.dataset.candidateSeparate ? "separate" : "accept";
            const item = state.maintenanceCandidates[candidateId];
            if (!item) return;
            const current = await host.store.knowledgeFingerprints(project.attachmentIds);
            if (item.evidenceIds.some(id => {
                const evidence = state.evidence[id];
                return !evidence || !currentPdfEvidence(evidence, current);
            })) {
                showMessage("候选来源已变化，请先复核 PDF", 5000, "error"); return;
            }
            if (!await commitKnowledge(candidate => decideKnowledgeMaintenanceCandidate(candidate, candidateId, decision))) {
                showMessage("候选未应用；目标知识可能已变化，请查看后重试", 5000, "error"); return;
            }
            render();
        }));
        root.querySelectorAll<HTMLButtonElement>('[data-candidate-dismiss]').forEach(button => button.addEventListener("click", async () => {
            if (await commitKnowledge(candidate => decideKnowledgeMaintenanceCandidate(candidate,
                button.dataset.candidateDismiss || "", "dismiss"))) render();
        }));
        // Coexisting claims are navigable: comparing a parallel claim must return to the original.
        root.querySelectorAll<HTMLElement>("[data-focus-node]").forEach(button => button.addEventListener("click", () => {
            const nodeId = button.dataset.focusNode || "";
            if (!state.nodes[nodeId]) return;
            selectedId = nodeId;
            render();
        }));
        root.querySelector('[data-act="cancel-index"]')?.addEventListener("click", () => indexAbort?.abort());
        // An empty boundary field is hidden instead of leaving a blank placeholder box. The field is
        // revealed in place only when the user asks to record one.
        root.querySelector('[data-act="add-conditions"]')?.addEventListener("click", () => {
            const placeholderHost = root.querySelector<HTMLElement>(".pz-knowledge-conditions-add");
            if (!placeholderHost) return;
            const label = document.createElement("label");
            label.innerHTML = `适用条件与边界 <textarea class="b3-text-field" data-field="conditions" rows="2" placeholder="实验设置、模型假设；未记录不等于普遍适用"></textarea>`;
            placeholderHost.replaceWith(label);
            label.querySelector("textarea")?.focus();
        });
        root.querySelector('[data-act="toggle-all"]')?.addEventListener("click", () => {
            showAll = !showAll;
            // Leaving a focused neighbourhood returns to the project view.
            focusId = "";
            selectedId = "";
            render();
        });
        root.querySelector('[data-field="view-mode"]')?.addEventListener("change", (event: Event) => {
            const value = (event.target as HTMLSelectElement).value;
            if (value !== "explore" && value !== "evidence" && value !== "compare") return;
            viewMode = value;
            focusId = "";
            showAll = false;
            render();
        });
        root.querySelectorAll<HTMLButtonElement>('[data-remove-pdf]').forEach(button => button.addEventListener("click", async () => {
            const attachmentId = button.dataset.removePdf || "";
            const name = host.store.getAttachment(attachmentId)?.fileName || attachmentId;
            if (!window.confirm(`将「${name}」移出研究项目？原始 PDF、历史问答和已有证据不会删除；该 PDF 不再参与本项目检索。`)) return;
            if (!await commitKnowledge(candidate => removePdfFromProject(candidate, projectId, attachmentId))) return;
            fingerprints = await host.store.knowledgeFingerprints(project.attachmentIds);
            fingerprintsLoaded = true;
            onProjectChanged?.();
            render();
        }));
        root.querySelector('[data-act="index"]')?.addEventListener("click", async () => {
            if (indexAbort) return;
            const ids = [...project.attachmentIds];
            if (!ids.length) { showMessage("请先把 PDF 加入研究项目", 3000, "error"); return; }
            if (!window.confirm(`将读取并索引项目中的 ${ids.length} 篇 PDF 全文。扫描件若没有文字层则无法检索；此操作可能需要几分钟。继续吗？`)) return;
            const controller = new AbortController();
            indexAbort = controller;
            let completed = 0;
            let failed = 0;
            const update = (message: string) => {
                indexProgress = message;
                const label = root.querySelector<HTMLElement>('[data-role="index-progress"]');
                if (label) label.textContent = message;
            };
            render();
            try {
                for (const id of ids) {
                    if (controller.signal.aborted) break;
                    const attachment = host.store.getAttachment(id);
                    if (!attachment) { failed++; continue; }
                    update(`索引 ${completed + failed + 1}/${ids.length}：${attachment.fileName}`);
                    try {
                        const index = await buildPdfKnowledgeIndex(attachment, (done, total) => {
                            update(`索引 ${completed + failed + 1}/${ids.length}：${attachment.fileName}，${done}/${total} 页`);
                        }, controller.signal);
                        if (controller.signal.aborted) break;
                        await host.store.savePdfKnowledgeIndex(index);
                        if (attachment.fingerprint !== index.fingerprint) {
                            const oldFingerprint = attachment.fingerprint;
                            const oldMtimeMs = attachment.mtimeMs;
                            attachment.fingerprint = index.fingerprint;
                            attachment.mtimeMs = index.mtimeMs;
                            if (!await saveKnowledge()) {
                                attachment.fingerprint = oldFingerprint;
                                attachment.mtimeMs = oldMtimeMs;
                                failed++;
                                continue;
                            }
                            showMessage(`${attachment.fileName} 内容已变化，旧标注位置可能偏移`, 5000, "error");
                        }
                        completed++;
                    } catch (error) {
                        if (controller.signal.aborted) break;
                        failed++;
                        console.warn("[pdf-zotero] project index failed", id, error);
                    }
                }
                indexProgress = controller.signal.aborted
                    ? `已取消；完成 ${completed} 篇，失败 ${failed} 篇`
                    : `索引完成 ${completed}/${ids.length} 篇${failed ? `，失败 ${failed} 篇（详见控制台）` : ""}`;
            } finally {
                indexAbort = null;
                fingerprints = await host.store.knowledgeFingerprints(project.attachmentIds);
                fingerprintsLoaded = true;
                render();
            }
        });
        const canvas = root.querySelector<HTMLElement>(".pz-knowledge-canvas");
        const graph = root.querySelector<SVGSVGElement>('[data-role="graph"]');
        graph?.addEventListener("wheel", event => {
            event.preventDefault();
            const rect = graph.getBoundingClientRect();
            const px = rect.width ? (event.clientX - rect.left) / rect.width : 0.5;
            const py = rect.height ? (event.clientY - rect.top) / rect.height : 0.5;
            zoomGraph(event.deltaY < 0 ? 0.84 : 1.19,
                graphView.x + px * graphView.width, graphView.y + py * graphView.height);
        }, {passive: false});
        let pan: {x: number; y: number; viewX: number; viewY: number} | null = null;
        graph?.addEventListener("pointerdown", event => {
            if ((event.target as Element).closest('[data-node-id]')) return;
            pan = {x: event.clientX, y: event.clientY, viewX: graphView.x, viewY: graphView.y};
            graph.setPointerCapture?.(event.pointerId);
        });
        graph?.addEventListener("pointermove", event => {
            if (!pan) return;
            const rect = graph.getBoundingClientRect();
            graphView.x = pan.viewX - (event.clientX - pan.x) * graphView.width / Math.max(rect.width, 1);
            graphView.y = pan.viewY - (event.clientY - pan.y) * graphView.height / Math.max(rect.height, 1);
            graph.setAttribute("viewBox", `${graphView.x} ${graphView.y} ${graphView.width} ${graphView.height}`);
        });
        graph?.addEventListener("pointerup", () => { pan = null; });
        graph?.addEventListener("pointercancel", () => { pan = null; });
        canvas?.addEventListener("keydown", event => {
            if (event.altKey) return; // Alt+←/→ is the focus history, handled at dialog level.
            if (event.key === "0") {
                // Reset to the whole current drawing (not the fixed 900x600 canvas).
                graphView = {x: 0, y: 0, width: layoutSize.width, height: layoutSize.height};
                graph?.setAttribute("viewBox", `0 0 ${layoutSize.width} ${layoutSize.height}`);
            } else if (event.key === "+" || event.key === "=") zoomGraph(0.84);
            else if (event.key === "-") zoomGraph(1.19);
            else if (event.key === "Escape") {
                selectedId = "";
                render();
                root.querySelector<HTMLElement>(".pz-knowledge-canvas")?.focus();
            } else if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) {
                const ids = visible.map(node => node.id);
                if (!ids.length) return;
                const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
                const current = selectedId ? ids.indexOf(selectedId) : -1;
                const next = ((current + direction) % ids.length + ids.length) % ids.length;
                selectedId = ids[next];
                render();
                root.querySelector<HTMLElement>(".pz-knowledge-canvas")?.focus();
            } else if (event.key === "Enter" && selectedId) {
                focusGraphNode(selectedId);
            } else return;
            event.preventDefault();
        });
        root.querySelectorAll<SVGGElement>('[data-node-id]').forEach(item => item.addEventListener("keydown", (event: KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.stopPropagation();
            const nodeId = (event.currentTarget as SVGGElement).dataset.nodeId || "";
            if (!nodeId) return;
            if (selectedId === nodeId) focusGraphNode(nodeId);
            else {
                selectedId = nodeId;
                render();
                root.querySelector<HTMLElement>(`[data-node-id="${nodeId}"]`)?.focus();
            }
        }));
        root.querySelectorAll<SVGGElement>('[data-node-id]').forEach(item => item.addEventListener("click", () => {
            const nodeId = item.dataset.nodeId || "";
            const now = Date.now();
            if (lastNodeClick.id === nodeId && now - lastNodeClick.at < 350) {
                if (positions.has(nodeId)) focusGraphNode(nodeId);
                lastNodeClick = {id: "", at: 0};
            } else {
                lastNodeClick = {id: nodeId, at: now};
                selectedId = nodeId;
                render();
            }
        }));
        root.querySelectorAll<HTMLButtonElement>('[data-pdf]').forEach(button => button.addEventListener("click", () => {
            openPdf(button.dataset.pdf || "", Number(button.dataset.page || 1));
        }));
        root.querySelectorAll<HTMLButtonElement>("[data-verify-formula]").forEach(button => button.addEventListener("click", async () => {
            if (!selected) return;
            const blockId = button.dataset.verifyFormula || "";
            if (!await commitKnowledge(candidate => verifyKnowledgeFormula(candidate, selected.id, blockId))) {
                showMessage("核验失败：公式缺少可定位的 PDF 来源", 5000, "error");
                return;
            }
            render();
        }));
        root.querySelectorAll<HTMLSelectElement>('[data-support-review]').forEach(input => input.addEventListener("change", async () => {
            if (!selected || !["mentions", "supports", "refutes"].includes(input.value)) return;
            const stance = input.value as KnowledgeEvidenceStance;
            const rationale = stance === "mentions" ? "人工核对：仅提及相关主题" :
                (await promptText({title: stance === "supports" ? "该来源如何支持主张？" : "该来源如何反对主张？",
                    multiline: true, placeholder: "说明原文、条件与主张之间的具体关系"}))?.trim();
            if (!rationale) { input.value = ""; return; }
            const condition = root.querySelector<HTMLInputElement>(`[data-support-condition="${input.dataset.supportReview}"]`)?.value || "";
            await commitKnowledge(candidate => reviewKnowledgeSupport(candidate, selected.id,
                input.dataset.supportReview || "", stance, rationale, Date.now(), condition));
            render();
        }));
        root.querySelector('[data-act="new-node"]')?.addEventListener("click", async () => {
            const kind = root.querySelector<HTMLSelectElement>('[data-field="new-kind"]')?.value as KnowledgeKind;
            if (!Object.hasOwn(KIND_LABEL, kind)) return;
            const title = (await promptText({title: "新知识的标题", placeholder: "例如：介电弹性体的 Maxwell 应力模型"}))?.trim();
            if (!title) return;
            const body = (await promptText({title: "内容或待验证的想法", multiline: true, placeholder: "支撑这个知识点的结论、条件或疑问"}))?.trim();
            if (!body) return;
            const node = await commitKnowledge(candidate => {
                const evidence = recordEvidence(candidate, {projectId, origin: "user", threadId: "manual",
                    messageId: newId("manual"), quote: body});
                return evidence && upsertKnowledgeNode(candidate, {projectId, kind, title, body,
                    evidenceIds: [evidence.id], actor: "user", reason: "用户手动新增"});
            });
            if (node) {
                focusGraphNode(node.id);
            }
        });
        root.querySelector('[data-act="save-node"]')?.addEventListener("click", async () => {
            if (!selected) return;
            const patch = {
                title: root.querySelector<HTMLInputElement>('[data-field="title"]')?.value || "",
                researchQuestion: root.querySelector<HTMLInputElement>('[data-field="research-question"]')?.value || "",
                body: root.querySelector<HTMLTextAreaElement>('[data-field="body"]')?.value || "",
                conditions: root.querySelector<HTMLTextAreaElement>('[data-field="conditions"]')?.value || "",
                status: root.querySelector<HTMLSelectElement>('[data-field="status"]')?.value as KnowledgeStatus,
                locked: Boolean(root.querySelector<HTMLInputElement>('[data-field="locked"]')?.checked),
            };
            await commitKnowledge(candidate => editKnowledgeNode(candidate, selected.id, patch));
            if (researchQuestionFilter && researchQuestionFilter !== patch.researchQuestion) researchQuestionFilter = patch.researchQuestion;
            render();
        });
        // Content is read in rendered form and edited in place: clicking it swaps the typeset view for
        // the Markdown/LaTeX source, leaving the editor (blur / Ctrl+Enter) saves and re-renders.
        const bodyRendered = root.querySelector<HTMLElement>('[data-role="body-rendered"]');
        const bodySource = root.querySelector<HTMLTextAreaElement>('[data-role="body-source"]');
        let savingBody = false;
        const showBodyRendered = (): void => {
            if (!bodyRendered || !bodySource) return;
            bodySource.hidden = true;
            bodyRendered.hidden = false;
        };
        const enterBodyEdit = (): void => {
            if (!bodyRendered || !bodySource) return;
            bodyRendered.hidden = true;
            bodySource.hidden = false;
            bodySource.focus();
            const length = bodySource.value.length;
            try {
                bodySource.setSelectionRange(length, length);
            } catch {
                // Some environments reject setSelectionRange; focus is enough.
            }
        };
        const saveBody = async (): Promise<void> => {
            if (!selected || !bodySource || savingBody) return;
            const next = bodySource.value;
            if (next === (state.nodes[selected.id]?.body || "")) {
                showBodyRendered();
                return;
            }
            savingBody = true;
            try {
                const committed = await commitKnowledge(candidate => editKnowledgeNode(candidate, selected.id, {body: next}));
                if (committed) render();
                else showBodyRendered();
            } finally {
                savingBody = false;
            }
        };
        bodyRendered?.addEventListener("click", enterBodyEdit);
        bodyRendered?.addEventListener("keydown", (event: KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            enterBodyEdit();
        });
        bodySource?.addEventListener("keydown", (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                bodySource.value = state.nodes[selected.id]?.body || "";
                showBodyRendered();
                return;
            }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void saveBody();
            }
        });
        bodySource?.addEventListener("blur", (event: FocusEvent) => {
            // The save button reads the textarea itself; saving here too would race that commit.
            const next = event.relatedTarget as HTMLElement | null;
            if (next?.closest?.('[data-act="save-node"]')) return;
            void saveBody();
        });
        const conditionsRendered = root.querySelector<HTMLElement>('[data-role="conditions-rendered"]');
        const conditionsSource = root.querySelector<HTMLTextAreaElement>('[data-role="conditions-source"]');
        const enterConditionsEdit = (): void => {
            if (!conditionsRendered || !conditionsSource) return;
            conditionsRendered.hidden = true;
            conditionsSource.hidden = false;
            conditionsSource.focus();
        };
        const saveConditions = async (): Promise<void> => {
            if (!selected || !conditionsRendered || !conditionsSource) return;
            const next = conditionsSource.value;
            if (next === (state.nodes[selected.id]?.conditions || "")) {
                conditionsSource.hidden = true;
                conditionsRendered.hidden = false;
                return;
            }
            const committed = await commitKnowledge(candidate => editKnowledgeNode(candidate, selected.id, {conditions: next}));
            if (committed) render();
            else {
                conditionsSource.hidden = true;
                conditionsRendered.hidden = false;
            }
        };
        conditionsRendered?.addEventListener("click", enterConditionsEdit);
        conditionsRendered?.addEventListener("keydown", (event: KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            enterConditionsEdit();
        });
        conditionsSource?.addEventListener("keydown", (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                conditionsSource.value = state.nodes[selected!.id]?.conditions || "";
                conditionsSource.hidden = true;
                conditionsRendered!.hidden = false;
            } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void saveConditions();
            }
        });
        conditionsSource?.addEventListener("blur", (event: FocusEvent) => {
            if ((event.relatedTarget as HTMLElement | null)?.closest?.('[data-act="save-node"]')) return;
            void saveConditions();
        });
        root.querySelector('[data-act="merge-node"]')?.addEventListener("click", async () => {
            if (!selected) return;
            const targetId = resolveChoice(root.querySelector<HTMLInputElement>('[data-field="merge-target"]')?.value || "",
                allNodes.filter(node => node.id !== selected.id && node.kind === selected.kind && node.status !== "superseded"));
            const target = state.nodes[targetId];
            if (!target || !window.confirm(`将「${selected.title}」并入「${target.title}」：合并证据、转移关联，原节点保留为“已过时”，可在变更记录中撤销。继续吗？`)) return;
            if (!await commitKnowledge(candidate => mergeKnowledgeNodes(candidate, selected.id, targetId))) return;
            focusGraphNode(targetId);
        });
        root.querySelector('[data-act="add-edge"]')?.addEventListener("click", async () => {
            if (!selected) return;
            const targetId = resolveChoice(root.querySelector<HTMLInputElement>('[data-field="target"]')?.value || "",
                allNodes.filter(node => node.id !== selected.id && node.status !== "superseded"));
            const relation = root.querySelector<HTMLSelectElement>('[data-field="relation"]')?.value as KnowledgeRelation;
            const target = state.nodes[targetId];
            if (!target) return;
            const note = (await promptText({title: "关联依据或适用条件", multiline: true,
                value: `${selected.title} ${RELATION_LABEL[relation]} ${target.title}`}))?.trim();
            if (!note) return;
            await commitKnowledge(candidate => {
                const evidence = recordEvidence(candidate, {projectId, origin: "user", threadId: "manual",
                    messageId: newId("manual"), quote: note});
                return evidence && upsertKnowledgeEdge(candidate, {projectId, fromId: selected.id, toId: targetId,
                    relation, condition: note, evidenceIds: [evidence.id], actor: "user", reason: "用户手动建立关系"});
            });
            render();
        });
        root.querySelectorAll<HTMLButtonElement>('[data-edge-edit]').forEach(button => button.addEventListener("click", async () => {
            const edge = state.edges[button.dataset.edgeEdit || ""];
            if (!edge) return;
            const condition = await promptText({title: "修改关联依据或适用条件", multiline: true, value: edge.condition});
            if (condition === null) return;
            if (!await commitKnowledge(candidate => editKnowledgeEdge(candidate, edge.id, {condition}))) {
                showMessage("关系未修改；请核对依据或重试", 3500, "error"); return;
            }
            render();
        }));
        root.querySelectorAll<HTMLButtonElement>('[data-edge-review]').forEach(button => button.addEventListener("click", async () => {
            const edge = state.edges[button.dataset.edgeReview || ""];
            if (!edge) return;
            const note = (await promptText({title: "审阅此关系", multiline: true,
                placeholder: "说明为什么来源支持这条关系；若只是两端分别有来源，请取消并保持待审阅"}))?.trim();
            if (!note) return;
            const condition = root.querySelector<HTMLInputElement>(`[data-edge-condition="${edge.id}"]`)?.value || "";
            await commitKnowledge(candidate => reviewKnowledgeEdge(candidate, edge.id, note, Date.now(), condition));
            render();
        }));
        root.querySelectorAll<HTMLButtonElement>('[data-edge-remove]').forEach(button => button.addEventListener("click", async () => {
            await commitKnowledge(candidate => removeKnowledgeEdge(candidate, button.dataset.edgeRemove || ""));
            render();
        }));
        root.querySelectorAll<HTMLButtonElement>('[data-undo]').forEach(button => button.addEventListener("click", async () => {
            if (!await commitKnowledge(candidate => undoKnowledgeChange(candidate, button.dataset.undo || ""))) {
                showMessage("该变更之后已有其他修改或关联，无法直接撤销", 3500, "error"); return;
            }
            render();
        }));
        root.querySelectorAll<HTMLButtonElement>('[data-undo-batch]').forEach(button => button.addEventListener("click", async () => {
            if (!await commitKnowledge(candidate => undoKnowledgeBatch(candidate, button.dataset.undoBatch || ""))) {
                showMessage("合并后已有其他修改，无法整体撤销", 3500, "error"); return;
            }
            render();
        }));
        persistView();
    };
    dialog.element.addEventListener("keydown", event => {
        if (!event.altKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault();
        const next = focusCursor + (event.key === "ArrowLeft" ? -1 : 1);
        if (next < 0 || next >= focusHistory.length) return;
        focusCursor = next;
        focusId = focusHistory[focusCursor];
        search = "";
        selectedId = focusId;
        render();
        fitFocusView();
    });
    render();
    dialog.element.querySelector('[data-act="close"]')?.addEventListener("click", () => persistView(true));
    // Restore navigation, but never reopen with a previous search or Q&A question.
    // A search is a transient filter; persisting it made an ordinary graph open look empty.
    void (async () => {
        let stored: any = null;
        try {
            stored = (await host.store.loadKnowledgeView?.(projectId)) || null;
        } catch {
            stored = null;
        }
        if (!stored) return;
        suppressViewPersist = true;
        try {
            if (!options.viewMode) viewMode = stored.mode;
            if (!options.focusNodeId && !options.query) {
                showAll = stored.showAll === true;
                if (stored.selectedNodeId && state.nodes[stored.selectedNodeId]?.projectId === projectId) {
                    selectedId = stored.selectedNodeId;
                }
                if (stored.focusNodeId && state.nodes[stored.focusNodeId]?.projectId === projectId) {
                    focusId = stored.focusNodeId;
                }
            }
            render();
            // A restored search/focus can legitimately match nothing after the graph changed. Do not
            // leave the user on a blank canvas that looks like "all knowledge is gone": fall back to
            // the project overview and repair the stored view.
            const renderedNodes = root.querySelectorAll('[data-role="graph"] [data-node-id]').length;
            let fellBackToOverview = false;
            if (!renderedNodes && !options.viewMode && !options.focusNodeId && !options.query) {
                fellBackToOverview = true;
                viewMode = "explore";
                search = "";
                focusId = "";
                showAll = false;
                render();
                graphView = {x: 0, y: 0, width: layoutSize.width, height: layoutSize.height};
                root.querySelector<SVGSVGElement>('[data-role="graph"]')?.setAttribute("viewBox",
                    `${graphView.x} ${graphView.y} ${graphView.width} ${graphView.height}`);
            }
            if (focusId) {
                fitFocusView();
            } else if (stored.box && !stored.search && !fellBackToOverview) {
                graphView = {...stored.box};
                root.querySelector<SVGSVGElement>('[data-role="graph"]')?.setAttribute("viewBox",
                    `${graphView.x} ${graphView.y} ${graphView.width} ${graphView.height}`);
            }
        } finally {
            suppressViewPersist = false;
        }
    })();
    // A question entry also becomes a research-path step (work log only; never evidence).
    if (options.query) {
        void commitKnowledge(candidate => recordResearchTrailEntry(candidate, projectId,
            {kind: "question", text: String(options.query)}, Date.now()));
    }
    void host.store.knowledgeFingerprints(project.attachmentIds).then(current => {
        fingerprints = current;
        fingerprintsLoaded = true;
        if (dialog.element.isConnected) render();
    }).catch(error => console.warn("[pdf-zotero] knowledge evidence version check failed", error));
}
