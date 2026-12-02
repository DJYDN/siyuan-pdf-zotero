import {showMessage} from "siyuan";
import {addAttrViewBlock, addAttrViewKey, getAttrView, setAttrViewBlockAttr} from "../api";
import {activeTranslationService} from "../translation/defaults";
import {translateText} from "../translation/service";
import type {PluginHost} from "../host";
import {buildGraph, expandFromNode, fetchPaperTopics, type SeedInput} from "../graph/openalex";
import {fetchSemanticScholar, type S2Paper} from "../graph/semanticscholar";
import {buildCollectColumns, cellValue, collectColumnSchema, isEmptyColumn} from "../graph/collect";
import {layoutGraph} from "../graph/layout";
import {findLocalTarget} from "../graph/local-match";
import {nodeColor} from "../graph/similarity";
import type {GraphData, GraphPaper} from "../graph/types";
import {newId} from "../storage";

const CANVAS_WIDTH = 1000;
const CANVAS_HEIGHT = 680;
/** Graphs are expensive (three OpenAlex calls + layout); keep recent ones in memory. */
const graphCache = new Map<string, GraphData>();
/** Semantic Scholar enrichment per work id; null means "asked and got nothing". */
const s2Cache = new Map<string, S2Paper | null>();

function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"}[ch] as string));
}

function shortTitle(title: string, max = 22): string {
    const text = String(title || "").replace(/\s+/g, " ").trim();
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Connected Papers labels nodes by first author + year, not by full title. */
function paperLabel(paper: {authors: string[]; year?: number; title: string}): string {
    const first = String(paper.authors?.[0] || "").replace(/\./g, "").trim();
    const surname = first ? first.split(/\s+/).pop() || "" : "";
    return surname ? `${surname} ${paper.year || ""}`.trim() : shortTitle(paper.title, 16);
}

function citationKey(paper: {authors: string[]; year?: number; title: string}): string {
    const first = String(paper.authors?.[0] || "").replace(/[^A-Za-z]/g, "").toLowerCase();
    return `${first || "ref"}${paper.year || ""}`;
}

function bibtexFor(paper: {title: string; authors: string[]; year?: number; venue?: string; doi?: string; citations: number}): string {
    const fields = [
        `  title = {${paper.title}}`,
        paper.authors.length ? `  author = {${paper.authors.join(" and ")}}` : "",
        paper.year ? `  year = {${paper.year}}` : "",
        paper.venue ? `  journal = {${paper.venue}}` : "",
        paper.doi ? `  doi = {${paper.doi}}` : "",
    ].filter(Boolean).join(",\n");
    return `@article{${citationKey(paper)},\n${fields}\n}`;
}

interface NodeView {
    group: SVGGElement;
    circle: SVGCircleElement;
    label: SVGTextElement | null;
    labelOffset: number;
}

interface EdgeView {
    line: SVGLineElement;
    from: string;
    to: string;
    kind: string;
}

export function openGraph(host: PluginHost, seed: SeedInput = {}): void {
    let data: GraphData | null = null;
    let selectedId = "";
    let hoverId = "";
    let highlight: "" | "prior" | "derivative" = "";
    let zoom = 1;
    let panX = 0;
    let panY = 0;
    let dragging = false;
    let dragMoved = false;
    let suppressNextClick = false;
    let pointerId: number | null = null;
    let dragNodeId = "";
    let dragStart = {x: 0, y: 0, panX: 0, panY: 0, nodeX: 0, nodeY: 0};
    let busy = false;
    let animation = 0;
    let zoomAnimation = 0;

    let svg: SVGSVGElement | null = null;
    let viewport: SVGGElement | null = null;
    let nodeLayer: SVGGElement | null = null;
    let edgeLayer: SVGGElement | null = null;
    const nodeViews = new Map<string, NodeView>();
    const edgeViews: EdgeView[] = [];

    document.querySelectorAll(".pz-graph-overlay").forEach(element => element.remove());
    const overlay = document.createElement("div");
    overlay.className = "pz-graph-overlay";
    overlay.innerHTML = `<div class="pz-graph-window">
  <header class="pz-graph-header">
    <div class="pz-graph-title">文献网络</div>
    <div class="pz-graph-seed" data-role="graph-seed">输入 DOI 或标题开始</div>
    <div class="pz-graph-actions">
      <button class="pz-graph-tab" data-act="graph-prior">Prior works</button>
      <button class="pz-graph-tab" data-act="graph-derivative">Derivative works</button>
      <button class="pz-graph-tool" data-act="graph-list-view">列表视图</button>
      <button class="pz-graph-tool" data-act="graph-filters">筛选</button>
      <button class="pz-graph-tool" data-act="graph-more">更多 ⋯</button>
    </div>
    <button class="pz-graph-close" data-act="graph-close" title="关闭">×</button>
  </header>
  <div class="pz-graph-filters" data-role="graph-filters" hidden>
    <label>年份 <input type="number" data-role="filter-year-from" placeholder="起始" /> – <input type="number" data-role="filter-year-to" placeholder="结束" /></label>
    <label>最少被引 <input type="number" min="0" data-role="filter-min-citations" placeholder="0" /></label>
    <label class="pz-graph-check"><input type="checkbox" data-role="filter-has-doi" /> 仅含 DOI</label>
    <div class="pz-graph-filter-actions">
      <button class="b3-button b3-button--text" data-act="graph-filter-apply">应用</button>
      <button class="b3-button b3-button--outline" data-act="graph-filter-reset">重置</button>
      <span class="pz-graph-filter-count" data-role="filter-count"></span>
    </div>
  </div>
  <div class="pz-graph-body">
    <aside class="pz-graph-left">
      <div class="pz-graph-side" data-role="graph-side" hidden></div>
      <div class="pz-graph-legend">
        <span>节点大小 = 被引次数</span><span>颜色 = 年份（越深越新）</span><span>距离 = 共被引相似度</span><span>悬停高亮 · 双击打开</span>
      </div>
    </aside>
    <div class="pz-graph-split" data-split="left" title="拖动调节左栏宽度"></div>
    <div class="pz-graph-canvas" data-role="graph-canvas">
      <div class="pz-graph-start-overlay">
        <div class="pz-graph-start" data-role="graph-start">
          <div class="pz-graph-start-title">从一篇论文开始</div>
          <div class="pz-graph-start-hint">输入 DOI、OpenAlex ID 或标题，例如 10.1038/nature14539</div>
          <div class="pz-graph-start-row"><input class="b3-text-field fn__block" data-role="graph-seed-input" placeholder="DOI / 标题" /><button class="pz-graph-generate" data-act="graph-start">生成网络</button></div>
        </div>
      </div>
      <div class="pz-graph-scale" data-role="graph-scale" hidden>
        <span data-role="scale-min"></span>
        <div class="pz-graph-scale-track" data-role="scale-track">
          <div class="pz-graph-scale-bar" data-role="scale-bar"></div>
          <div class="pz-graph-scale-mask" data-role="scale-mask-left"></div>
          <div class="pz-graph-scale-mask" data-role="scale-mask-right"></div>
          <button class="pz-graph-scale-handle" data-scale-handle="from" title="拖动调整起始年份"></button>
          <button class="pz-graph-scale-handle" data-scale-handle="to" title="拖动调整结束年份"></button>
        </div>
        <span data-role="scale-max"></span>
        <em>年份</em>
      </div>
      <div class="pz-graph-listview" data-role="graph-listview" hidden></div>
      <div class="pz-graph-zoom">
        <button data-act="graph-zoom-in" title="放大">＋</button>
        <button data-act="graph-zoom-out" title="缩小">－</button>
      </div>
      <div class="pz-graph-tip" data-role="graph-tip" hidden></div>
    </div>
    <div class="pz-graph-split" data-split="right" title="拖动调节右栏宽度"></div>
    <aside class="pz-graph-detail" data-role="graph-detail"><div class="pz-graph-hint">点击节点查看详情</div></aside>
  </div>
  <div class="pz-graph-resize" data-resize="n"></div>
  <div class="pz-graph-resize" data-resize="s"></div>
  <div class="pz-graph-resize" data-resize="e"></div>
  <div class="pz-graph-resize" data-resize="w"></div>
  <div class="pz-graph-resize" data-resize="ne"></div>
  <div class="pz-graph-resize" data-resize="nw"></div>
  <div class="pz-graph-resize" data-resize="se"></div>
  <div class="pz-graph-resize" data-resize="sw"></div>
</div>`;
    document.body.appendChild(overlay);

    const root = overlay.querySelector<HTMLElement>(".pz-graph-window")!;
    const windowEl = root;
    let resizeObserver: ResizeObserver | null = null;
    let selectionHandler: ((event: MouseEvent) => void) | null = null;
    let outsideDismissHandler: ((event: Event) => void) | null = null;
    const closeGraph = () => {
        document.querySelectorAll(".pz-graph-menu, .pz-graph-translate-pop").forEach(element => element.remove());
        if (viewportResizeHandler) window.removeEventListener("resize", viewportResizeHandler);
        if (selectionHandler) document.removeEventListener("mouseup", selectionHandler, true);
        if (outsideDismissHandler) {
            document.removeEventListener("keydown", outsideDismissHandler, true);
            root?.removeEventListener("wheel", outsideDismissHandler);
        }
        resizeObserver?.disconnect();
        overlay.remove();
        document.removeEventListener("keydown", handleWindowKey, true);
    };
    const handleWindowKey = (event: KeyboardEvent) => {
        if (event.key === "Escape") closeGraph();
    };
    document.addEventListener("keydown", handleWindowKey, true);
    overlay.addEventListener("mousedown", event => {
        if (event.target === overlay) closeGraph();
    });
    const seedEl = root.querySelector<HTMLElement>('[data-role="graph-seed"]')!;
    const startEl = root.querySelector<HTMLElement>('[data-role="graph-start"]')!;
    const canvasEl = root.querySelector<HTMLElement>('[data-role="graph-canvas"]')!;
    const detailEl = root.querySelector<HTMLElement>('[data-role="graph-detail"]')!;
    const leftEl = root.querySelector<HTMLElement>(".pz-graph-left")!;
    const sideEl = root.querySelector<HTMLElement>('[data-role="graph-side"]')!;
    const tipEl = root.querySelector<HTMLElement>('[data-role="graph-tip"]')!;
    const matrixButton = root.querySelector<HTMLButtonElement>('[data-act="graph-matrix"]');
    const priorButton = root.querySelector<HTMLButtonElement>('[data-act="graph-prior"]')!;
    const derivativeButton = root.querySelector<HTMLButtonElement>('[data-act="graph-derivative"]')!;
    const seedInput = root.querySelector<HTMLInputElement>('[data-role="graph-seed-input"]')!;
    const scaleEl = root.querySelector<HTMLElement>('[data-role="graph-scale"]')!;
    const scaleMinEl = root.querySelector<HTMLElement>('[data-role="scale-min"]')!;
    const scaleMaxEl = root.querySelector<HTMLElement>('[data-role="scale-max"]')!;
    const scaleBarEl = root.querySelector<HTMLElement>('[data-role="scale-bar"]')!;
    const scaleTrackEl = root.querySelector<HTMLElement>('[data-role="scale-track"]')!;
    const scaleMaskLeftEl = root.querySelector<HTMLElement>('[data-role="scale-mask-left"]')!;
    const scaleMaskRightEl = root.querySelector<HTMLElement>('[data-role="scale-mask-right"]')!;
    const scaleFromHandle = root.querySelector<HTMLElement>('[data-scale-handle="from"]')!;
    const scaleToHandle = root.querySelector<HTMLElement>('[data-scale-handle="to"]')!;
    const emptyEl = root.querySelector<HTMLElement>('[data-role="graph-empty"]');
    const mainEl = root.querySelector<HTMLElement>(".pz-graph-body")!;
    const listViewEl = root.querySelector<HTMLElement>('[data-role="graph-listview"]')!;
    const filtersEl = root.querySelector<HTMLElement>('[data-role="graph-filters"]')!;
    const filterYearFrom = root.querySelector<HTMLInputElement>('[data-role="filter-year-from"]')!;
    const filterYearTo = root.querySelector<HTMLInputElement>('[data-role="filter-year-to"]')!;
    const filterMinCitations = root.querySelector<HTMLInputElement>('[data-role="filter-min-citations"]')!;
    const filterHasDoi = root.querySelector<HTMLInputElement>('[data-role="filter-has-doi"]')!;
    const filterCountEl = root.querySelector<HTMLElement>('[data-role="filter-count"]')!;
    let listView = false;
    let filters = {from: 0, to: 0, minCitations: 0, hasDoi: false};
    const originIds = new Set<string>();
    const canvasSize = () => ({
        width: Math.max(480, Math.round(canvasEl.clientWidth || CANVAS_WIDTH)),
        height: Math.max(360, Math.round(canvasEl.clientHeight || CANVAS_HEIGHT)),
    });

    const MIN_W = 640;
    const MIN_H = 420;
    let resizeState: {dir: string; x: number; y: number; left: number; top: number; width: number; height: number} | null = null;
    let viewportResizeHandler: (() => void) | null = null;

    const applyDialogSize = (expanded: boolean) => {
        windowEl.classList.toggle("is-compact", !expanded);
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const width = Math.round(expanded ? Math.min(1200, vw - 48) : Math.min(460, vw - 32));
        windowEl.style.width = `${width}px`;
        windowEl.style.left = `${Math.max(8, (vw - width) / 2)}px`;
        if (expanded) {
            const height = Math.round(Math.min(760, vh - 48));
            windowEl.style.height = `${height}px`;
            windowEl.style.top = `${Math.max(8, (vh - height) / 2)}px`;
            window.setTimeout(() => {
                const rect = (element: Element | null) => {
                    if (!element) return null;
                    const box = element.getBoundingClientRect();
                    return {x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height)};
                };
                host.logDebug("graph.geometry", {
                    viewport: {w: vw, h: vh, dpr: window.devicePixelRatio},
                    window: rect(windowEl),
                    header: rect(windowEl.querySelector(".pz-graph-header")),
                    body: rect(mainEl),
                    left: rect(windowEl.querySelector(".pz-graph-left")),
                    canvas: rect(canvasEl),
                    detail: rect(windowEl.querySelector(".pz-graph-detail")),
                });
            }, 300);
        } else {
            windowEl.style.height = "auto";
            requestAnimationFrame(() => {
                const height = windowEl.offsetHeight;
                windowEl.style.top = `${Math.max(8, (vh - height) / 2)}px`;
            });
        }
    };
    applyDialogSize(false);

    for (const handle of Array.from(windowEl.querySelectorAll<HTMLElement>("[data-resize]"))) {
        const dir = handle.dataset.resize || "";
        handle.addEventListener("pointerdown", event => {
            event.preventDefault();
            event.stopPropagation();
            const rect = windowEl.getBoundingClientRect();
            resizeState = {dir, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, width: rect.width, height: rect.height};
            handle.setPointerCapture(event.pointerId);
        });
        handle.addEventListener("pointermove", event => {
            if (!resizeState) return;
            let {left, top, width, height} = resizeState;
            const dx = event.clientX - resizeState.x;
            const dy = event.clientY - resizeState.y;
            if (resizeState.dir.includes("e")) width = Math.max(MIN_W, width + dx);
            if (resizeState.dir.includes("s")) height = Math.max(MIN_H, height + dy);
            if (resizeState.dir.includes("w")) {
                width = Math.max(MIN_W, width - dx);
                left = resizeState.left + (resizeState.width - width);
            }
            if (resizeState.dir.includes("n")) {
                height = Math.max(MIN_H, height - dy);
                top = resizeState.top + (resizeState.height - height);
            }
            width = Math.min(width, window.innerWidth - 8);
            height = Math.min(height, window.innerHeight - 8);
            left = Math.max(4, Math.min(left, window.innerWidth - width - 4));
            top = Math.max(4, Math.min(top, window.innerHeight - height - 4));
            Object.assign(windowEl.style, {left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`});
            windowEl.classList.remove("is-compact");
        });
        const stop = () => {
            resizeState = null;
        };
        handle.addEventListener("pointerup", stop);
        handle.addEventListener("pointercancel", stop);
    }

    viewportResizeHandler = () => {
        if (!windowEl.isConnected) return;
        const rect = windowEl.getBoundingClientRect();
        const width = Math.min(rect.width, window.innerWidth - 16);
        const height = Math.min(rect.height, window.innerHeight - 16);
        const left = Math.max(4, Math.min(rect.left, window.innerWidth - width - 4));
        const top = Math.max(4, Math.min(rect.top, window.innerHeight - height - 4));
        Object.assign(windowEl.style, {left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`});
    };
    window.addEventListener("resize", viewportResizeHandler);

    // Column widths are user-resizable: drag the divider between the list / canvas and between
    // the canvas / detail panel. Widths live in CSS custom properties so the flex bases follow.
    const MIN_COL = 180;
    for (const split of Array.from(windowEl.querySelectorAll<HTMLElement>(".pz-graph-split"))) {
        const side = split.dataset.split === "left" ? "left" : "right";
        let splitState: {x: number; width: number} | null = null;
        split.addEventListener("pointerdown", event => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            const target = side === "left" ? leftEl : detailEl;
            splitState = {x: event.clientX, width: target.getBoundingClientRect().width};
            split.classList.add("is-active");
            split.setPointerCapture(event.pointerId);
        });
        split.addEventListener("pointermove", event => {
            if (!splitState) return;
            const dx = event.clientX - splitState.x;
            const next = side === "left" ? splitState.width + dx : splitState.width - dx;
            const max = Math.max(MIN_COL, windowEl.clientWidth - 320);
            const width = Math.round(Math.max(MIN_COL, Math.min(next, max)));
            windowEl.style.setProperty(side === "left" ? "--pz-graph-left-w" : "--pz-graph-detail-w", `${width}px`);
        });
        const stopSplit = () => {
            splitState = null;
            split.classList.remove("is-active");
        };
        split.addEventListener("pointerup", stopSplit);
        split.addEventListener("pointercancel", stopSplit);
    }

    // Drag the whole window by its header. The header is the only free surface: buttons and the
    // seed text live there too, so anything interactive must opt out or the click is swallowed.
    const headerEl = windowEl.querySelector<HTMLElement>(".pz-graph-header");
    if (headerEl) {
        let moveState: {x: number; y: number; left: number; top: number} | null = null;
        headerEl.addEventListener("pointerdown", event => {
            if (event.button !== 0) return;
            const target = event.target as HTMLElement | null;
            if (target?.closest("button, a, input, select, textarea, [data-act]")) return;
            const rect = windowEl.getBoundingClientRect();
            moveState = {x: event.clientX, y: event.clientY, left: rect.left, top: rect.top};
            headerEl.classList.add("is-moving");
            headerEl.setPointerCapture(event.pointerId);
        });
        headerEl.addEventListener("pointermove", event => {
            if (!moveState) return;
            const w = windowEl.offsetWidth;
            const h = windowEl.offsetHeight;
            const left = Math.max(4, Math.min(moveState.left + (event.clientX - moveState.x), window.innerWidth - w - 4));
            const top = Math.max(4, Math.min(moveState.top + (event.clientY - moveState.y), window.innerHeight - h - 4));
            Object.assign(windowEl.style, {left: `${left}px`, top: `${top}px`});
        });
        const stopMove = () => {
            moveState = null;
            headerEl.classList.remove("is-moving");
        };
        headerEl.addEventListener("pointerup", stopMove);
        headerEl.addEventListener("pointercancel", stopMove);
    }

    const nodeById = (id: string): GraphPaper | undefined => data?.nodes.find(node => node.id === id);

    const openOriginal = async (node: GraphPaper) => {
        const local = findLocalTarget(host.store.state, node);
        if (local?.kind === "zotero") {
            await host.openZoteroItem(local.id);
            return;
        }
        if (local?.kind === "attachment") {
            const attachment = host.store.getAttachment(local.id);
            if (attachment) {
                host.openAttachment(attachment);
                return;
            }
        }
        if (node.doi) {
            window.open(`https://doi.org/${node.doi}`, "_blank");
            return;
        }
        showMessage("本地没有这篇 PDF，OpenAlex 也没有 DOI", 3500);
    };

    const years = () => (data ? data.nodes.map(node => node.year || 0).filter(Boolean) : []);
    const minYear = () => (years().length ? Math.min(...years()) : 2000);
    const maxYear = () => (years().length ? Math.max(...years()) : 2024);

    const neighbourIds = (id: string): Set<string> => {
        const set = new Set<string>([id]);
        if (!data) return set;
        for (const edge of data.edges) {
            if (edge.from === id) set.add(edge.to);
            if (edge.to === id) set.add(edge.from);
        }
        return set;
    };

    const highlightIds = (): Set<string> | null => {
        if (!data) return null;
        if (highlight === "prior") return new Set(data.prior.map(paper => paper.id));
        if (highlight === "derivative") return new Set(data.derivative.map(paper => paper.id));
        // Hover takes precedence while the pointer is on a node; a selected node stays lit (with
        // its neighbours) after the pointer leaves, which is what Connected Papers does.
        const anchor = hoverId || selectedId;
        if (!anchor) return null;
        return neighbourIds(anchor);
    };

    // ---- rendering -------------------------------------------------------

    const applyTransform = () => {
        viewport?.setAttribute("transform", `translate(${panX.toFixed(2)} ${panY.toFixed(2)}) scale(${zoom.toFixed(3)})`);
    };

    const syncNodePosition = (node: GraphPaper) => {
        const view = nodeViews.get(node.id);
        if (!view) return;
        const x = (node.x || 0).toFixed(1);
        const y = (node.y || 0).toFixed(1);
        view.circle.setAttribute("cx", x);
        view.circle.setAttribute("cy", y);
        if (view.label) {
            view.label.setAttribute("x", x);
            view.label.setAttribute("y", (Number(y) + view.labelOffset).toFixed(1));
        }
        for (const edge of edgeViews) {
            if (edge.from === node.id) {
                edge.line.setAttribute("x1", x);
                edge.line.setAttribute("y1", y);
            }
            if (edge.to === node.id) {
                edge.line.setAttribute("x2", x);
                edge.line.setAttribute("y2", y);
            }
        }
    };

    const syncAllPositions = () => {
        if (!data) return;
        for (const node of data.nodes) syncNodePosition(node);
    };

    const applyFocus = () => {
        if (!data) return;
        const focus = highlightIds();
        for (const node of data.nodes) {
            const view = nodeViews.get(node.id);
            if (!view) continue;
            const active = !focus || focus.has(node.id);
            view.group.classList.toggle("is-dim", !active);
            view.group.classList.toggle("is-hover", node.id === hoverId);
            view.group.classList.toggle("is-selected", node.id === selectedId);
        }
        for (const edge of edgeViews) {
            if (!focus) {
                edge.line.classList.remove("is-lit", "is-dim");
                continue;
            }
            const active = focus.has(edge.from) && focus.has(edge.to);
            edge.line.classList.toggle("is-lit", active);
            edge.line.classList.toggle("is-dim", !active);
        }
    };

    /**
     * Connected Papers reads `getHoverPaper() || getSelectedPaper() || origin`. A click always
     * arrives with the pointer on that node, so both agree; here the scene is re-rendered on
     * selection and pointerover may not fire again, so the click handler pins hoverId to the
     * clicked node explicitly. That keeps "click X shows X" true without breaking hover preview.
     */
    const renderDetailForFocus = () => {
        const hover = hoverId ? nodeById(hoverId) : undefined;
        const selected = selectedId ? nodeById(selectedId) : undefined;
        renderDetail(hover ?? selected ?? data?.seed);
    };

    const buildScene = () => {
        if (!data) return;
        canvasEl.querySelector("svg")?.remove();
        nodeViews.clear();
        edgeViews.length = 0;

        svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        const size = canvasSize();
        svg.setAttribute("viewBox", `0 0 ${size.width} ${size.height}`);
        svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
        svg.classList.add("pz-graph-svg");

        viewport = document.createElementNS("http://www.w3.org/2000/svg", "g");
        viewport.classList.add("pz-graph-viewport");
        edgeLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
        nodeLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
        viewport.appendChild(edgeLayer);
        viewport.appendChild(nodeLayer);
        svg.appendChild(viewport);

        const low = minYear();
        const high = maxYear();
        const labels = new Set<string>();
        for (const node of data.nodes) labels.add(node.id);

        for (const edge of data.edges) {
            const from = nodeById(edge.from);
            const to = nodeById(edge.to);
            if (!from || !to) continue;
            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute("x1", (from.x || 0).toFixed(1));
            line.setAttribute("y1", (from.y || 0).toFixed(1));
            line.setAttribute("x2", (to.x || 0).toFixed(1));
            line.setAttribute("y2", (to.y || 0).toFixed(1));
            line.setAttribute("vector-effect", "non-scaling-stroke");
            line.classList.add("pz-graph-edge", `is-${edge.kind}`);
            if (edge.kind !== "similar") line.classList.add("is-structural");
            if (edge.kind === "similar") line.style.strokeWidth = `${(0.7 + edge.weight * 1.4).toFixed(2)}px`;
            edgeLayer.appendChild(line);
            edgeViews.push({line, from: edge.from, to: edge.to, kind: edge.kind});
        }

        for (const node of data.nodes) {
            const radius = (node.radius || 8) + (node.relation === "seed" ? 3 : 0);
            const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
            group.classList.add("pz-graph-node");
            group.dataset.node = node.id;
            if (node.relation === "seed") group.classList.add("is-seed");
            if (originIds.has(node.id) || node.relation === "origin") group.classList.add("is-origin");
            if (node.id === selectedId) group.classList.add("is-selected");
            group.style.animationDelay = `${Math.min(240, nodeViews.size * 8)}ms`;
            group.classList.add("is-entering");

            const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            circle.setAttribute("cx", (node.x || 0).toFixed(1));
            circle.setAttribute("cy", (node.y || 0).toFixed(1));
            circle.setAttribute("r", radius.toFixed(1));
            circle.setAttribute("fill", nodeColor(node.year, low, high));
            group.appendChild(circle);

            let label: SVGTextElement | null = null;
            if (labels.has(node.id)) {
                label = document.createElementNS("http://www.w3.org/2000/svg", "text");
                label.setAttribute("x", (node.x || 0).toFixed(1));
                label.setAttribute("y", ((node.y || 0) + radius + 12).toFixed(1));
                label.setAttribute("text-anchor", "middle");
                label.classList.add("pz-graph-label");
                label.textContent = paperLabel(node);
                group.appendChild(label);
            }
            nodeLayer.appendChild(group);
            nodeViews.set(node.id, {group, circle, label, labelOffset: radius + 12});
        }

        canvasEl.appendChild(svg);
        applyTransform();
        requestAnimationFrame(() => {
            for (const view of nodeViews.values()) view.group.classList.remove("is-entering");
        });
        applyFocus();
    };

    const animatePositions = (
        starts: Map<string, {x: number; y: number}>,
        targets: Map<string, {x: number; y: number}>,
        duration = 420,
    ) => {
        if (!data) return;
        cancelAnimationFrame(animation);
        const startTime = performance.now();
        const tick = (now: number) => {
            const raw = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - raw, 3);
            for (const node of data!.nodes) {
                const from = starts.get(node.id);
                const to = targets.get(node.id);
                if (!from || !to) continue;
                node.x = from.x + (to.x - from.x) * eased;
                node.y = from.y + (to.y - from.y) * eased;
            }
            syncAllPositions();
            if (raw < 1) animation = requestAnimationFrame(tick);
        };
        animation = requestAnimationFrame(tick);
    };

    const animateTransform = (targetZoom: number, targetPanX: number, targetPanY: number, duration = 200) => {
        cancelAnimationFrame(zoomAnimation);
        wheelTarget = targetZoom;
        const startZoom = zoom;
        const startX = panX;
        const startY = panY;
        const startTime = performance.now();
        const tick = (now: number) => {
            const raw = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - raw, 3);
            zoom = startZoom + (targetZoom - startZoom) * eased;
            panX = startX + (targetPanX - startX) * eased;
            panY = startY + (targetPanY - startY) * eased;
            applyTransform();
            if (raw < 1) zoomAnimation = requestAnimationFrame(tick);
        };
        zoomAnimation = requestAnimationFrame(tick);
    };

    const fitView = () => {
        if (!data?.nodes.length) return;
        const xs = data.nodes.map(node => node.x || 0);
        const ys = data.nodes.map(node => node.y || 0);
        const pad = 60;
        const minX = Math.min(...xs) - pad;
        const maxX = Math.max(...xs) + pad;
        const minY = Math.min(...ys) - pad;
        const maxY = Math.max(...ys) + pad;
        const size = canvasSize();
        const nextZoom = Math.min(3, Math.max(0.4, Math.min(size.width / (maxX - minX), size.height / (maxY - minY))));
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        animateTransform(nextZoom, size.width / 2 - cx * nextZoom, size.height / 2 - cy * nextZoom);
    };

    const renderSeedLine = () => {
        seedEl.innerHTML = data
            ? `<strong>${escapeHtml(shortTitle(data.seed.title, 64))}</strong><span>${data.seed.year || "?"} · 被引 ${data.seed.citations} · ${data.nodes.length} 个节点 · ${data.edges.length} 条连线</span>`
            : "";
    };

    const renderDetail = (node: GraphPaper | undefined) => {
        if (!node) {
            detailEl.innerHTML = `<div class="pz-graph-hint">点击节点查看详情</div>`;
            if (matrixButton) matrixButton.disabled = true;
            return;
        }
        if (matrixButton) matrixButton.disabled = false;
        const openIn: Array<{label: string; title?: string; href: string}> = [];
        if (node.doi) openIn.push({label: "DOI", href: `https://doi.org/${node.doi}`});
        if (node.title) {
            openIn.push({label: "S2", title: "Semantic Scholar", href: `https://www.semanticscholar.org/search?q=${encodeURIComponent(node.title)}`});
            openIn.push({label: "GS", title: "Google Scholar", href: `https://scholar.google.com/scholar?q=${encodeURIComponent(node.title)}`});
        }
        if (node.id) openIn.push({label: "OpenAlex", href: `https://openalex.org/${node.id}`});
        detailEl.innerHTML = `
  <div class="pz-graph-detail-head">
    <div class="pz-graph-detail-title">${escapeHtml(node.title)}</div>
    <button class="pz-graph-dots" data-act="graph-detail-more" title="更多">⋯</button>
  </div>
  <div class="pz-graph-detail-meta">${escapeHtml(node.authors.join("; ") || "未知作者")}</div>
  <div class="pz-graph-detail-meta">${node.year || ""}${node.venue ? `${node.year ? ", " : ""}${escapeHtml(node.venue)}` : ""}</div>
  <div class="pz-graph-detail-stat-row">
    <span class="pz-graph-detail-stat">${node.citations.toLocaleString()} Citations</span>
    <button class="pz-graph-save" data-act="graph-matrix" title="保存到文献矩阵">🔖 保存</button>
  </div>
  <div class="pz-graph-openin"><span class="pz-graph-openin-label">Open in:</span><span class="pz-graph-openin-links">${openIn.map(link => `<a href="#" data-act="graph-external" data-href="${escapeHtml(link.href)}"${link.title ? ` title="${escapeHtml(link.title)}"` : ""}>${escapeHtml(link.label)}</a>`).join("")}</span></div>
  <div class="pz-graph-enrich" data-role="graph-enrich" hidden></div>
  ${node.abstract ? `<div class="pz-graph-abstract" data-role="graph-abstract">${escapeHtml(node.abstract)}</div>` : ""}
  <div class="pz-graph-detail-actions">
    <button class="pz-graph-linkbtn" data-act="graph-reseed" data-id="${escapeHtml(node.id)}">🕸 Open graph</button>
    <button class="pz-graph-linkbtn" data-act="graph-add-origin" data-id="${escapeHtml(node.id)}">＋ Add origin</button>
    <button class="pz-graph-linkbtn pz-graph-collect" data-act="graph-collect" data-id="${escapeHtml(node.id)}" title="把这篇文献收藏进思源">⭐ 收藏到思源</button>
  </div>`;
        void enrichDetail(node);
    };

    /**
     * Fill the TLDR / open-access PDF area from Semantic Scholar. Cached per paper so moving the
     * pointer across nodes does not hammer the (heavily throttled) anonymous pool, and every
     * failure is silent: the panel simply keeps OpenAlex's own abstract.
     */
    const enrichDetail = async (node: GraphPaper) => {
        const box = detailEl.querySelector<HTMLElement>('[data-role="graph-enrich"]');
        if (!box) return;
        const cached = s2Cache.get(node.id);
        const apply = (paper: S2Paper | null) => {
            if (!paper) return;
            const parts: string[] = [];
            if (paper.tldr) parts.push(`<div class="pz-graph-tldr"><b>TLDR</b> ${escapeHtml(paper.tldr)}</div>`);
            if (paper.pdfUrl) {
                parts.push(`<a class="pz-graph-pdf" href="#" data-act="graph-external" data-href="${escapeHtml(paper.pdfUrl)}" title="开放获取 PDF">📄 下载 PDF</a>`);
            }
            if (!parts.length) return;
            box.innerHTML = parts.join("");
            box.hidden = false;
        };
        if (cached !== undefined) {
            apply(cached);
            return;
        }
        const paper = await fetchSemanticScholar(host.store.state.settings, {
            doi: node.doi,
            title: node.title,
            year: node.year,
        });
        s2Cache.set(node.id, paper);
        // The panel may have been re-rendered for another node while this was in flight.
        if (detailEl.querySelector('[data-role="graph-enrich"]') === box) apply(paper);
    };

    // Translate any selection made inside the detail panel (capture phase: the panel's own
    // handlers call preventDefault, which would otherwise hide the selection before we read it).
    // A mouseup without a usable selection means the user clicked elsewhere: dismiss the popover
    // rather than leaving a stale translation pinned on screen.
    selectionHandler = event => {
        const target = event.target as HTMLElement | null;
        if (target?.closest?.(".pz-graph-translate-pop")) return;
        const selection = window.getSelection();
        const text = selection?.toString().trim() || "";
        const inDetail = Boolean(target?.closest?.(".pz-graph-detail"));
        const anchorInDetail = Boolean(selection?.rangeCount &&
            selection.getRangeAt(0).commonAncestorContainer.parentElement?.closest(".pz-graph-detail"));
        if (!inDetail || !text || !anchorInDetail) {
            closeSelectionPopover();
            return;
        }
        showSelectionPopover(selection!);
    };
    document.addEventListener("mouseup", selectionHandler, true);

    // Closing on click is not enough on its own: Escape and scrolling should dismiss it too, and a
    // popover left behind after the graph re-renders would point at text that no longer exists.
    const dismissHandler = (event: Event) => {
        if (event instanceof KeyboardEvent && event.key !== "Escape") return;
        if (!document.querySelector(".pz-graph-translate-pop")) return;
        closeSelectionPopover();
    };
    document.addEventListener("keydown", dismissHandler, true);
    root.addEventListener("wheel", dismissHandler, {passive: true});
    outsideDismissHandler = dismissHandler;

    const renderSide = () => {
        if (!data) {
            sideEl.hidden = true;
            sideEl.innerHTML = "";
            return;
        }
        sideEl.hidden = false;
        const seed = data.seed;
        const rows = highlight === "prior"
            ? data.prior
            : highlight === "derivative"
                ? data.derivative
                : [...data.nodes]
                    .filter(node => node.relation !== "seed")
                    .sort((a, b) => b.citations - a.citations);
        sideEl.innerHTML = `
  <div class="pz-graph-list">
    <div class="pz-graph-origin${selectedId === seed.id ? " is-active" : ""}" data-node="${escapeHtml(seed.id)}">
      <div class="pz-graph-origin-label">Origin paper</div>
      <div class="pz-graph-origin-title">${escapeHtml(seed.title)}</div>
      <div class="pz-graph-origin-meta"><span>${escapeHtml(seed.authors.join(", ") || "")}</span><em>${seed.year || ""}</em></div>
    </div>
    ${rows.map(paper => `<div class="pz-graph-row${selectedId === paper.id ? " is-active" : ""}" data-node="${escapeHtml(paper.id)}">
      <div class="pz-graph-row-title">${escapeHtml(paper.title)}</div>
      <div class="pz-graph-row-meta"><span>${escapeHtml(paper.authors.slice(0, 3).join(", "))}</span><em>${paper.year || ""}</em></div>
    </div>`).join("")}
  </div>`;
    };

    const revealSelectedRow = () => {
        const row = sideEl.querySelector<HTMLElement>(`[data-node="${CSS.escape(selectedId)}"]`);
        if (!row) return;
        for (const previous of Array.from(sideEl.querySelectorAll(".is-active"))) previous.classList.remove("is-active");
        row.classList.add("is-active");
        row.scrollIntoView({block: "nearest"});
    };

    const syncSelection = () => {
        for (const [id, view] of nodeViews) view.group.classList.toggle("is-selected", id === selectedId);
        renderDetail(selectedId ? nodeById(selectedId) : undefined);
        revealSelectedRow();
    };

    const nodePassesFilter = (node: GraphPaper): boolean => {
        if (filters.from && (node.year || 0) < filters.from) return false;
        if (filters.to && (node.year || 0) > filters.to) return false;
        if (filters.minCitations && node.citations < filters.minCitations) return false;
        if (filters.hasDoi && !node.doi) return false;
        return true;
    };

    const relationRows = (): GraphPaper[] => {
        if (!data) return [];
        const rows = highlight === "prior"
            ? data.prior
            : highlight === "derivative"
                ? data.derivative
                : [...data.nodes].filter(node => node.relation !== "seed");
        return rows.filter(nodePassesFilter).sort((a, b) => b.citations - a.citations);
    };

    const applyGraphVisibility = () => {
        if (!data) return;
        const visible = new Set(relationRows().map(node => node.id));
        const filteredIds = new Set<string>();
        for (const [id, view] of nodeViews) {
            const node = nodeById(id);
            if (!node) continue;
            const filtered = !nodePassesFilter(node);
            const relationFiltered = Boolean(highlight) && !visible.has(id) && id !== data.seed.id;
            if (filtered || relationFiltered) filteredIds.add(id);
            view.group.classList.toggle("is-filtered", filtered || relationFiltered);
        }
        // An edge is only as good as its weaker end: dim it as soon as either endpoint is filtered,
        // otherwise stray lines keep the filtered nodes looking connected.
        for (const edge of edgeViews) {
            const dim = filteredIds.has(edge.from) || filteredIds.has(edge.to);
            edge.line.classList.toggle("is-filtered", dim);
        }
        filterCountEl.textContent = `${relationRows().length} / ${Math.max(0, data.nodes.length - 1)} 篇`;
    };

    // ---- year scale: draggable two-handle range filter -------------------------------
    // The handles write into the same `filters.from` / `filters.to` the filter panel uses, so the
    // two controls stay in sync and out-of-range nodes just dim (is-filtered) instead of hiding.

    /** Fraction (0..1) of a year along the whole [low, high] axis. */
    const yearToRatio = (year: number, low: number, high: number): number => {
        if (high <= low) return 0;
        return Math.min(1, Math.max(0, (year - low) / (high - low)));
    };

    const renderScaleHandles = () => {
        if (!data) return;
        const low = minYear();
        const high = maxYear();
        const fromYear = filters.from || low;
        const toYear = filters.to || high;
        const fromRatio = yearToRatio(fromYear, low, high);
        const toRatio = yearToRatio(toYear, low, high);
        scaleFromHandle.style.left = `${(fromRatio * 100).toFixed(2)}%`;
        scaleToHandle.style.left = `${(toRatio * 100).toFixed(2)}%`;
        // Dim the parts of the bar that are outside the selected range.
        scaleMaskLeftEl.style.width = `${(fromRatio * 100).toFixed(2)}%`;
        scaleMaskRightEl.style.width = `${((1 - toRatio) * 100).toFixed(2)}%`;
        scaleFromHandle.title = `起始年份 ${fromYear}`;
        scaleToHandle.title = `结束年份 ${toYear}`;
        scaleFromHandle.dataset.value = String(fromYear);
        scaleToHandle.dataset.value = String(toYear);
    };

    const yearAtClientX = (clientX: number): number => {
        const rect = scaleTrackEl.getBoundingClientRect();
        const low = minYear();
        const high = maxYear();
        if (rect.width <= 0 || high <= low) return low;
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        return Math.round(low + ratio * (high - low));
    };

    let scaleDrag: "from" | "to" | null = null;
    const applyYearRange = (from: number, to: number) => {
        const low = minYear();
        const high = maxYear();
        const nextFrom = Math.min(from, to);
        const nextTo = Math.max(from, to);
        // Clearing when the range covers everything keeps the graph fully lit and the panel blank.
        filters.from = nextFrom <= low ? 0 : nextFrom;
        filters.to = nextTo >= high ? 0 : nextTo;
        filterYearFrom.value = filters.from ? String(filters.from) : "";
        filterYearTo.value = filters.to ? String(filters.to) : "";
        applyGraphVisibility();
        renderScaleHandles();
    };

    for (const [handle, side] of [[scaleFromHandle, "from"], [scaleToHandle, "to"]] as const) {
        handle.addEventListener("pointerdown", event => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            scaleDrag = side;
            handle.classList.add("is-active");
            handle.setPointerCapture(event.pointerId);
        });
        handle.addEventListener("pointermove", event => {
            if (scaleDrag !== side) return;
            const year = yearAtClientX(event.clientX);
            if (side === "from") applyYearRange(year, filters.to || maxYear());
            else applyYearRange(filters.from || minYear(), year);
        });
        const endDrag = () => {
            if (scaleDrag !== side) return;
            scaleDrag = null;
            handle.classList.remove("is-active");
            // Remember the range in the left list / detail, which depend on the filter.
            renderAll();
        };
        handle.addEventListener("pointerup", endDrag);
        handle.addEventListener("pointercancel", endDrag);
    }

    let listSort: {key: "title" | "authors" | "year" | "citations" | "references" | "similarity"; dir: 1 | -1} = {key: "similarity", dir: -1};

    const renderListView = () => {
        if (!data) {
            listViewEl.hidden = true;
            return;
        }
        listViewEl.hidden = !listView;
        if (!listView) return;
        const seed = data.seed;
        const similarity = (node: GraphPaper): number => {
            if (node.id === seed.id) return 100;
            const edge = data!.edges.find(item => (item.from === seed.id && item.to === node.id) || (item.to === seed.id && item.from === node.id));
            return edge ? Math.round(edge.weight * 1000) / 10 : 0;
        };
        const rows = [seed, ...relationRows()].filter(nodePassesFilter);
        const value = (node: GraphPaper): string | number => {
            switch (listSort.key) {
                case "title": return node.title.toLowerCase();
                case "authors": return node.authors.join(", ").toLowerCase();
                case "year": return node.year || 0;
                case "citations": return node.citations;
                case "references": return node.refIds.length;
                default: return similarity(node);
            }
        };
        rows.sort((a, b) => {
            const av = value(a);
            const bv = value(b);
            return (av < bv ? -1 : av > bv ? 1 : 0) * listSort.dir;
        });
        const arrow = (key: string) => listSort.key === key ? (listSort.dir === 1 ? " ▲" : " ▼") : "";
        const th = (key: typeof listSort.key, label: string) => `<th data-sort="${key}">${escapeHtml(label)}${arrow(key)}</th>`;
        listViewEl.innerHTML = `<div class="pz-graph-listview-head">
  <div class="pz-graph-listview-title">List view</div>
  <button class="pz-graph-listview-btn" data-act="graph-list-download" title="下载 CSV">⭳ Download</button>
  <button class="pz-graph-listview-btn" data-act="graph-list-close" title="关闭列表视图">✕</button>
</div>
<table class="pz-graph-table">
  <thead><tr>${th("title", "Title")}${th("authors", "Authors")}${th("year", "Year")}${th("citations", "Citations")}${th("references", "References")}${th("similarity", "Similarity to origin")}</tr></thead>
  <tbody>${rows.map(node => `<tr data-node="${escapeHtml(node.id)}" class="${node.id === selectedId ? "is-active" : ""}">
    <td class="pz-graph-table-title">${escapeHtml(node.title)}</td>
    <td class="pz-graph-table-authors">${escapeHtml(node.authors.join(", "))}</td>
    <td class="pz-graph-table-num">${node.year || ""}</td>
    <td class="pz-graph-table-num">${node.citations}</td>
    <td class="pz-graph-table-num">${node.refIds.length}</td>
    <td class="pz-graph-table-num">${similarity(node) || ""}</td>
  </tr>`).join("")}</tbody>
</table>`;
    };
    const renderAll = () => {
        renderSeedLine();
        canvasEl.classList.toggle("has-data", Boolean(data));
        mainEl.classList.toggle("is-empty", !data);
        canvasEl.classList.toggle("is-list", listView && Boolean(data));
        windowEl.classList.toggle("is-list", listView && Boolean(data));
        priorButton.classList.toggle("is-active", highlight === "prior");
        derivativeButton.classList.toggle("is-active", highlight === "derivative");
        renderSide();
        renderListView();
        applyGraphVisibility();
        renderDetailForFocus();
        if (data) {
            const low = minYear();
            const high = maxYear();
            scaleEl.hidden = false;
            scaleMinEl.textContent = String(low);
            scaleMaxEl.textContent = String(high);
            scaleBarEl.style.background = `linear-gradient(90deg, ${nodeColor(low, low, high)}, ${nodeColor(high, low, high)})`;
            renderScaleHandles();
        } else {
            scaleEl.hidden = true;
        }
    };

    // ---- data loading ----------------------------------------------------

    const load = async (input: SeedInput) => {
        renderSeedLine();
        seedEl.textContent = "正在向 OpenAlex 请求文献网络…";
        data = null;
        selectedId = "";
        hoverId = "";
        tipEl.hidden = true;
        canvasEl.querySelector("svg")?.remove();
        canvasEl.classList.remove("has-data");
        mainEl.classList.add("is-empty");
        if (emptyEl) emptyEl.hidden = true;
        nodeViews.clear();
        edgeViews.length = 0;
        const cacheKey = `${(input.doi || "").toLowerCase()}|${(input.title || "").trim().toLowerCase()}`;
        const cachedGraph = graphCache.get(cacheKey);
        if (cachedGraph) {
            data = cachedGraph;
            selectedId = data.seed.id;
            zoom = 1;
            panX = 0;
            panY = 0;
            applyDialogSize(true);
            buildScene();
            renderAll();
            requestAnimationFrame(() => fitView());
            return;
        }
        const loading = document.createElement("div");
        loading.className = "pz-graph-loading";
        loading.textContent = "正在获取参考文献与引用关系…";
        canvasEl.appendChild(loading);
        try {
            data = await buildGraph(host.store.state.settings, input, canvasSize());
            graphCache.set(cacheKey, data);
            loading.remove();
            applyDialogSize(true);
            selectedId = data.seed.id;
            zoom = 1;
            panX = 0;
            panY = 0;
            buildScene();
            renderAll();
            requestAnimationFrame(() => fitView());
        } catch (error: any) {
            loading.className = "pz-graph-error";
            loading.textContent = error?.message || String(error);
            seedEl.textContent = "建立失败";
        }
    };

    const startForm = () => {
        data = null;
        selectedId = "";
        hoverId = "";
        highlight = "";
        canvasEl.classList.remove("has-data");
        canvasEl.querySelector("svg")?.remove();
        canvasEl.querySelector(".pz-graph-loading, .pz-graph-error")?.remove();
        seedEl.textContent = "输入 DOI 或标题开始";
        sideEl.hidden = true;
        mainEl.classList.add("is-empty");
        applyDialogSize(false);
        if (emptyEl) emptyEl.hidden = false;
        renderDetail(undefined);
        seedInput.focus();
    };

    const startFromInput = () => {
        const value = seedInput.value.trim();
        if (!value) {
            seedInput.focus();
            return;
        }
        const input: SeedInput = /^10\.\d{4,9}\//.test(value) || /^https?:\/\//.test(value) ? {doi: value} : {title: value};
        void load(input);
    };

    // Re-run the force layout when the dialog/canvas is resized, so the graph fills the space.
    let resizeTimer = 0;
    resizeObserver = new ResizeObserver(() => {
        if (!data) return;
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => {
            if (!data) return;
            const size = canvasSize();
            layoutGraph(data.nodes, data.edges, size);
            buildScene();
            applyTransform();
            fitView();
        }, 220);
    });
    resizeObserver.observe(canvasEl);


    const reseed = (node: GraphPaper) => {
        void load({doi: node.doi, title: node.title});
    };

    const expand = async (node: GraphPaper) => {
        if (!data || busy) return;
        busy = true;
        renderDetail(node);
        const starts = new Map<string, {x: number; y: number}>();
        for (const paper of data.nodes) starts.set(paper.id, {x: paper.x || 0, y: paper.y || 0});
        const result = await expandFromNode(host.store.state.settings, node);
        busy = false;
        if (result.error) {
            showMessage(`展开失败：${result.error}`, 4500, "error");
            renderDetail(node);
            return;
        }
        const existing = new Set(data.nodes.map(paper => paper.id));
        const fresh = result.papers.filter(paper => !existing.has(paper.id));
        if (!fresh.length) {
            showMessage("没有更多可展开的邻居", 2500);
            renderDetail(node);
            return;
        }
        const origin = starts.get(node.id) || {x: node.x || 0, y: node.y || 0};
        for (const paper of fresh) {
            paper.x = origin.x;
            paper.y = origin.y;
            starts.set(paper.id, {x: origin.x, y: origin.y});
        }
        for (const edge of result.edges) {
            if (existing.has(edge.from) && existing.has(edge.to)) continue;
            data.edges.push(edge);
        }
        data.nodes.push(...fresh);

        // Compute the new layout, remember where everything should end up, then put
        // the graph back where it was so buildScene() can animate into place.
        layoutGraph(data.nodes, data.edges, canvasSize());
        const targets = new Map<string, {x: number; y: number}>();
        for (const paper of data.nodes) targets.set(paper.id, {x: paper.x || 0, y: paper.y || 0});
        for (const paper of data.nodes) {
            const start = starts.get(paper.id);
            if (start) {
                paper.x = start.x;
                paper.y = start.y;
            }
        }
        buildScene();
        renderAll();
        animatePositions(starts, targets, 460);
        showMessage(`展开 ${fresh.length} 篇`, 2200);
    };

    const addToMatrix = () => {
        const node = nodeById(hoverId || selectedId);
        if (!node) return;
        const projects = host.store.state.matrixProjects;
        if (!projects.length) {
            showMessage("还没有文献矩阵项目，先打开文献矩阵新建一个", 3500);
            return;
        }
        const project = projects.find(item => item.id === host.store.state.matrixActiveProjectId) || projects[0];
        if (project.rows.some(row => row.itemKey === `openalex:${node.id}`)) {
            showMessage("这篇文献已经在矩阵里了", 2500);
            return;
        }
        project.rows.push({
            id: newId("mxrow"),
            libraryId: 0,
            itemKey: `openalex:${node.id}`,
            values: {
                title: node.title,
                authors: node.authors.join("; "),
                year: node.year ? String(node.year) : "",
                venue: node.venue || "",
                doi: node.doi || "",
            },
            lastZoteroSyncAt: Date.now(),
        });
        project.updatedAt = Date.now();
        void host.store.save();
        showMessage(`已加入「${project.name}」`, 2500);
    };

    /**
     * Collect a graph node into a SiYuan database (attribute view). The kernel has no API to create
     * a database, so the user creates one once and pastes its block id into the settings; this
     * appends one row and fills the columns by name, tolerating whatever subset of columns exists.
     */
    const collectToSiYuan = async (node: GraphPaper) => {
        const blockId = String(host.store.state.settings.graphCollectDatabaseBlockId || "").trim();
        if (!blockId) {
            showMessage("还没有设置收藏数据库：请在 设置 › 高级 里填入数据库块 ID", 5000, "error");
            return;
        }
        try {
            let info = await getAttrView(blockId);
            const avId = info.avId;
            if (!avId) {
                showMessage("收藏失败：找不到该数据库块，请检查块 ID", 4000, "error");
                return;
            }
            // Columns the collect writes. A missing one is created once so the user does not have
            // to hand-build the schema before the first collect.
            // Column schema is owned by collect.ts; derive it so the two cannot drift apart.
            const wanted = collectColumnSchema();
            const missing = wanted.filter(([name]) => !info.fields.some(field => field.name.trim() === name));
            if (missing.length) {
                // Append after the existing last column; an empty previousKeyID would put new
                // columns at the very front, which pushes the primary key out of view.
                let anchor = info.fields[info.fields.length - 1]?.id || "";
                for (const [name, type] of missing) {
                    try {
                        await addAttrViewKey(avId, name, type, anchor);
                    } catch (error) {
                        console.warn(`[pdf-zotero] 新建列「${name}」失败`, error);
                    }
                }
                info = await getAttrView(blockId);
            }
            const title = (node.title || node.id).slice(0, 200);
            // De-duplicate on the primary column's text so repeated collects do not pile up.
            const primary = info.fields.find(field => field.type === "block") ?? info.fields[0];
            const cellText = (row: {cells: Record<string, any>}) => {
                const value = row.cells[primary?.id ?? ""];
                return String(value?.block?.content ?? value?.text?.content ?? value ?? "").trim();
            };
            if (info.rows.some(row => cellText(row) === title)) {
                showMessage("这篇文献已经收藏过了", 2500);
                return;
            }
            const beforeIds = new Set(info.rows.map(row => row.id));
            await addAttrViewBlock(avId, blockId, title);
            // addAttributeViewBlocks returns null, so the new row must be discovered by diffing
            // ids. Matching on the primary text is unreliable: the kernel stores a shortened
            // display string, and a mismatch here used to silently fall back to an unrelated row.
            const after = await getAttrView(blockId);
            const row = after.rows.find(candidate => !beforeIds.has(candidate.id))
                ?? after.rows.find(candidate => cellText(candidate) === title);
            if (!row?.id) {
                showMessage("收藏失败：找不到新建的条目", 4000, "error");
                return;
            }
            const byName = (name: string) => after.fields.find(field => field.name.trim() === name);

            // Enrichment is best-effort: OpenAlex supplies topics, Semantic Scholar supplies the
            // tldr / open-access PDF. Which sources answered is up to the data, not this call.
            showMessage("正在获取关键词、分类与 TLDR…", 2500);
            const settings = host.store.state.settings;
            const [topics, s2] = await Promise.all([
                fetchPaperTopics(settings, node.id),
                fetchSemanticScholar(settings, {doi: node.doi, title: node.title, year: node.year}),
            ]);

            // All fallback chains live in buildCollectColumns, so a future source change only
            // needs editing there rather than in this handler.
            const columns = buildCollectColumns({paper: node, s2, keywords: topics.keywords, category: topics.category});
            for (const columnValue of columns) {
                if (isEmptyColumn(columnValue)) continue;
                const column = byName(columnValue.name);
                if (!column || column.type === "block") continue;
                try {
                    await setAttrViewBlockAttr(avId, blockId, row.id, column.id, cellValue(columnValue));
                } catch (error) {
                    // One mismatched column must not abort the whole collect.
                    console.warn(`[pdf-zotero] 写入列「${columnValue.name}」失败`, error);
                }
            }
            const filledCount = columns.filter(columnValue => !isEmptyColumn(columnValue)).length;
            showMessage(`已收藏到数据库：${title.slice(0, 30)}（${filledCount} 列）`, 3000);
        } catch (error: any) {
            showMessage(`收藏失败：${error?.message || error}`, 4000, "error");
        }
    };

    /**
     * Selection translation inside the abstract. Drag-select any text in the detail panel and a
     * small popover appears with the translation; the service comes from the plugin settings so it
     * follows whatever the user configured for selection translation.
     */
    const translateSelection = async (text: string, popover: HTMLElement) => {
        const service = activeTranslationService(host.store.state.settings);
        if (!service) {
            popover.textContent = "尚未配置翻译服务，请先到设置 › 翻译 添加一个";
            return;
        }
        popover.textContent = "翻译中…";
        try {
            const result = await translateText(service, text, host.store.state.settings.translationDefaultTargetLang || "zh-CN");
            popover.textContent = result.text || "（无译文）";
        } catch (error: any) {
            popover.textContent = `翻译失败：${error?.message || error}`;
        }
    };

    const closeSelectionPopover = () => {
        document.querySelectorAll(".pz-graph-translate-pop").forEach(element => element.remove());
    };

    const showSelectionPopover = (selection: Selection) => {
        closeSelectionPopover();
        const rect = selection.getRangeAt(0).getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const popover = document.createElement("div");
        popover.className = "pz-graph-translate-pop";
        popover.style.left = `${Math.min(window.innerWidth - 320, Math.max(8, rect.left))}px`;
        popover.style.top = `${Math.min(window.innerHeight - 160, Math.max(8, rect.bottom + 8))}px`;
        popover.innerHTML = `<button class="pz-graph-translate-pop-close" title="关闭">×</button><div class="pz-graph-translate-pop-body">翻译中…</div>`;
        const bodyEl = popover.querySelector<HTMLElement>(".pz-graph-translate-pop-body")!;
        popover.querySelector<HTMLElement>(".pz-graph-translate-pop-close")?.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            closeSelectionPopover();
        });
        document.body.appendChild(popover);
        void translateSelection(selection.toString().trim(), bodyEl);
    };

    const downloadFile = (name: string, text: string, mime = "text/plain") => {
        const blob = new Blob([text], {type: `${mime};charset=utf-8`});
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = name;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };

    const exportBibtex = () => {
        if (!data) return;
        downloadFile(`${citationKey(data.seed)}.bib`, data.nodes.map(node => bibtexFor(node)).join("\n\n"));
    };

    const exportCsv = () => {
        if (!data) return;
        const header = "title,authors,year,venue,citations,doi\n";
        const rows = data.nodes.map(node => [node.title, node.authors.join("; "), node.year || "", node.venue || "", node.citations, node.doi || ""]
            .map(value => `"${String(value).replace(/"/g, '""')}"`).join(","));
        downloadFile(`${citationKey(data.seed)}.csv`, header + rows.join("\n"), "text/csv");
    };

    const addOrigin = async (node: GraphPaper) => {
        if (!data || busy || originIds.has(node.id) || node.relation === "seed") return;
        originIds.add(node.id);
        node.relation = "origin";
        await expand(node);
        buildScene();
        renderAll();
        showMessage("已加入 origin", 1800);
    };

    const showMoreMenu = (x: number, y: number) => {
        openGraphMenu(x, y, [
            {label: "适应窗口", disabled: !data, action: () => fitView()},
            {label: "换一篇", action: () => startForm()},
            {label: "刷新图谱", disabled: !data, action: () => {
                if (data) void load({doi: data.seed.doi, title: data.seed.title});
            }},
            {label: "-"},
            {label: "导出 BibTeX", disabled: !data, action: exportBibtex},
            {label: "导出 CSV", disabled: !data, action: exportCsv},
            {label: "复制种子 DOI", disabled: !data?.seed.doi, action: () => {
                if (data?.seed.doi) void copyText(data.seed.doi, " DOI");
            }},
            {label: "在 Connected Papers 打开", disabled: !data?.seed.doi && !data?.seed.title, action: () => {
                if (!data) return;
                const query = data.seed.doi || data.seed.title;
                window.open(`https://www.connectedpapers.com/search?q=${encodeURIComponent(query)}`, "_blank");
            }},
        ]);
    };

    const showDetailMenu = (x: number, y: number, node: GraphPaper) => {
        openGraphMenu(x, y, [
            {label: "打开原文", action: () => void openOriginal(node)},
            {label: "展开邻居", action: () => void expand(node)},
            {label: "以此为种子", action: () => reseed(node)},
            {label: "Add origin", disabled: originIds.has(node.id) || node.relation === "seed", action: () => void addOrigin(node)},
            {label: "-"},
            {label: "复制", children: [
                {label: "复制标题", action: () => void copyText(node.title, "标题")},
                {label: "复制 DOI", disabled: !node.doi, action: () => void copyText(node.doi || "", " DOI")},
                {label: "复制作者", action: () => void copyText(node.authors.join("; "), "作者")},
                {label: "复制 BibTeX", action: () => void copyText(bibtexFor(node), " BibTeX")},
            ]},
        ]);
    };

    // ---- interaction -----------------------------------------------------

    const moveTip = (event: PointerEvent, node: GraphPaper) => {
        const rect = canvasEl.getBoundingClientRect();
        tipEl.innerHTML = `<strong>${escapeHtml(shortTitle(node.title, 46))}</strong><span>${node.year || "?"} · 被引 ${node.citations}${node.venue ? ` · ${escapeHtml(node.venue)}` : ""}</span>`;
        const x = event.clientX - rect.left + 14;
        const y = event.clientY - rect.top + 14;
        tipEl.style.transform = `translate(${Math.min(rect.width - 240, Math.max(8, x))}px, ${Math.min(rect.height - 70, Math.max(8, y))}px)`;
        tipEl.hidden = false;
    };

    const copyText = async (text: string, label: string) => {
        try {
            await navigator.clipboard.writeText(text);
            showMessage(`已复制${label}`, 1500);
        } catch {
            showMessage("复制失败", 2500, "error");
        }
    };

    const closeGraphMenu = () => document.querySelectorAll(".pz-graph-menu").forEach(element => element.remove());

    interface GraphMenuItem {
        label: string;
        action?: () => void;
        disabled?: boolean;
        children?: GraphMenuItem[];
    }

    const openGraphMenu = (x: number, y: number, items: GraphMenuItem[]) => {
        closeGraphMenu();
        const menu = document.createElement("div");
        menu.className = "pz-graph-menu";
        const renderItems = (list: GraphMenuItem[], parentPath: string): string => list.map((item, index) => {
            const path = parentPath ? `${parentPath}.${index}` : String(index);
            if (item.label === "-") return `<div class="pz-graph-menu-sep"></div>`;
            if (item.children?.length) {
                return `<div class="pz-graph-menu-item"><button data-graph-menu-path="${path}">${escapeHtml(item.label)} ▸</button><div class="pz-graph-submenu">${renderItems(item.children, path)}</div></div>`;
            }
            return `<button data-graph-menu-path="${path}" ${item.disabled ? "disabled" : ""}>${escapeHtml(item.label)}</button>`;
        }).join("");
        const resolve = (path: string): GraphMenuItem | undefined => {
            let list = items;
            let found: GraphMenuItem | undefined;
            for (const part of path.split(".")) {
                found = list[Number(part)];
                if (!found) return undefined;
                list = found.children || [];
            }
            return found;
        };
        menu.innerHTML = renderItems(items, "");
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;
        document.body.appendChild(menu);
        const rect = menu.getBoundingClientRect();
        menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - rect.width - 8))}px`;
        menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - rect.height - 8))}px`;
        menu.addEventListener("click", event => {
            const button = (event.target as HTMLElement).closest<HTMLElement>("[data-graph-menu-path]");
            if (!button) return;
            const item = resolve(button.dataset.graphMenuPath || "");
            if (!item || item.children?.length) return;
            closeGraphMenu();
            item.action?.();
        });
        const onPointerDown = (event: PointerEvent) => {
            if ((event.target as HTMLElement)?.closest?.(".pz-graph-menu")) return;
            closeGraphMenu();
            document.removeEventListener("pointerdown", onPointerDown, true);
        };
        window.setTimeout(() => document.addEventListener("pointerdown", onPointerDown, true), 0);
    };
    const showGraphMenu = (x: number, y: number, node: GraphPaper) => {
        openGraphMenu(x, y, [
            {label: "在右侧查看详情", action: () => {
                selectedId = node.id;
                syncSelection();
                applyFocus();
            }},
            {label: "打开原文", action: () => void openOriginal(node)},
            {label: "展开邻居", action: () => void expand(node)},
            {label: "以此为种子", action: () => reseed(node)},
            {label: originIds.has(node.id) ? "已是 origin" : "Add origin", disabled: originIds.has(node.id) || node.relation === "seed", action: () => void addOrigin(node)},
            {label: "-"},
            {label: "复制", children: [
                {label: "复制标题", action: () => void copyText(node.title, "标题")},
                {label: "复制 DOI", disabled: !node.doi, action: () => void copyText(node.doi || "", " DOI")},
                {label: "复制作者", action: () => void copyText(node.authors.join("; "), "作者")},
                {label: "复制 BibTeX", action: () => void copyText(bibtexFor(node), " BibTeX")},
            ]},
        ]);
    };

    let graphMenuAt = 0;
    const handleGraphContextMenu = (event: MouseEvent): void => {
        if (!root.isConnected) return;
        const targetEl = event.target as HTMLElement;
        if (!targetEl || !root.contains(targetEl)) return;
        const nodeEl = targetEl.closest<HTMLElement>("[data-node]");
        const node = nodeEl ? nodeById(nodeEl.dataset.node || "") : undefined;
        if (!node) return;
        if (Date.now() - graphMenuAt < 200) return;
        graphMenuAt = Date.now();
        event.preventDefault();
        event.stopPropagation();
        showGraphMenu(event.clientX, event.clientY, node);
    };
    window.addEventListener("contextmenu", handleGraphContextMenu, true);
    window.addEventListener("mousedown", event => {
        if (event.button === 2) handleGraphContextMenu(event);
    }, true);
    sideEl.addEventListener("dblclick", event => {
        const row = (event.target as HTMLElement).closest<HTMLElement>("[data-node]");
        const node = row ? nodeById(row.dataset.node || "") : undefined;
        if (node) void openOriginal(node);
    });
    listViewEl.addEventListener("click", event => {
        const header = (event.target as HTMLElement).closest<HTMLElement>("th[data-sort]");
        if (header) {
            const key = header.dataset.sort as typeof listSort.key;
            listSort = {key, dir: listSort.key === key ? (listSort.dir === 1 ? -1 : 1) : (key === "title" || key === "authors" ? 1 : -1)};
            renderListView();
            return;
        }
        const row = (event.target as HTMLElement).closest<HTMLElement>("tr[data-node]");
        if (!row) return;
        selectedId = row.dataset.node || "";
        syncSelection();
        for (const previous of Array.from(listViewEl.querySelectorAll(".is-active"))) previous.classList.remove("is-active");
        row.classList.add("is-active");
    });
    listViewEl.addEventListener("dblclick", event => {
        const row = (event.target as HTMLElement).closest<HTMLElement>("tr[data-node]");
        const node = row ? nodeById(row.dataset.node || "") : undefined;
        if (node) void openOriginal(node);
    });
    sideEl.addEventListener("pointerover", event => {
        const row = (event.target as HTMLElement).closest<HTMLElement>("[data-node]");
        if (!row) return;
        if (row.dataset.node === hoverId) return;
        hoverId = row.dataset.node || "";
        applyFocus();
    });
    sideEl.addEventListener("pointerout", event => {
        const row = (event.target as HTMLElement).closest<HTMLElement>("[data-node]");
        if (!row) return;
        if ((event.relatedTarget as HTMLElement)?.closest?.("[data-node]") === row) return;
        if (hoverId === row.dataset.node) {
            hoverId = "";
            applyFocus();
        }
    });
    listViewEl.addEventListener("pointerover", event => {
        const row = (event.target as HTMLElement).closest<HTMLElement>("tr[data-node]");
        if (!row || row.dataset.node === hoverId) return;
        hoverId = row.dataset.node || "";
        applyFocus();
    });
    listViewEl.addEventListener("pointerout", event => {
        const row = (event.target as HTMLElement).closest<HTMLElement>("tr[data-node]");
        if (!row) return;
        if ((event.relatedTarget as HTMLElement)?.closest?.("tr[data-node]") === row) return;
        if (hoverId === row.dataset.node) {
            hoverId = "";
            applyFocus();
        }
    });
    seedInput.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            startFromInput();
        }
    });

    root.addEventListener("click", async event => {
        if (dragMoved || suppressNextClick) {
            dragMoved = false;
            suppressNextClick = false;
            return;
        }
        const target = event.target as HTMLElement;
        const action = target.closest<HTMLElement>("[data-act]")?.dataset.act;
        if (action === "graph-close") {
            closeGraph();
            return;
        }
        if (action === "graph-list-close") {
            listView = false;
            renderAll();
            return;
        }
        if (action === "graph-list-download") {
            exportCsv();
            return;
        }
        if (action === "graph-start") {
            startFromInput();
            return;
        }
        if (action === "graph-new-seed") {
            startForm();
            return;
        }
        if (action === "graph-list-view") {
            listView = !listView;
            renderAll();
            return;
        }
        if (action === "graph-filters") {
            filtersEl.hidden = !filtersEl.hidden;
            filterYearFrom.value = filters.from ? String(filters.from) : "";
            filterYearTo.value = filters.to ? String(filters.to) : "";
            filterMinCitations.value = filters.minCitations ? String(filters.minCitations) : "";
            filterHasDoi.checked = filters.hasDoi;
            return;
        }
        if (action === "graph-more") {
            showMoreMenu(event.clientX, event.clientY);
            return;
        }
        if (action === "graph-filter-apply") {
            filters = {
                from: Number(filterYearFrom.value) || 0,
                to: Number(filterYearTo.value) || 0,
                minCitations: Math.max(0, Number(filterMinCitations.value) || 0),
                hasDoi: filterHasDoi.checked,
            };
            filtersEl.hidden = true;
            renderAll();
            return;
        }
        if (action === "graph-filter-reset") {
            filters = {from: 0, to: 0, minCitations: 0, hasDoi: false};
            filterYearFrom.value = "";
            filterYearTo.value = "";
            filterMinCitations.value = "";
            filterHasDoi.checked = false;
            renderAll();
            return;
        }
        if (action === "graph-add-origin") {
            const node = nodeById(target.closest<HTMLElement>("[data-id]")?.dataset.id || selectedId);
            if (node) void addOrigin(node);
            return;
        }
        if (action === "graph-detail-more") {
            const node = nodeById(selectedId);
            if (node) showDetailMenu(event.clientX, event.clientY, node);
            return;
        }
        if (action === "graph-external") {
            event.preventDefault();
            const href = target.closest<HTMLElement>("[data-href]")?.dataset.href || "";
            if (href) window.open(href, "_blank");
            return;
        }
        if (action === "graph-prior" || action === "graph-derivative") {
            const next = action === "graph-prior" ? "prior" : "derivative";
            highlight = highlight === next ? "" : next;
            selectedId = "";
            renderAll();
            applyFocus();
            return;
        }
        if (action === "graph-fit") {
            fitView();
            return;
        }
        if (action === "graph-zoom-in" || action === "graph-zoom-out") {
            const factor = action === "graph-zoom-in" ? 1.25 : 0.8;
            animateTransform(Math.min(3, Math.max(0.4, zoom * factor)), panX, panY);
            return;
        }
        if (action === "graph-matrix") {
            addToMatrix();
            return;
        }
        if (action === "graph-collect") {
            const node = nodeById(target.closest<HTMLElement>("[data-id]")?.dataset.id || "");
            if (node) await collectToSiYuan(node);
            return;
        }
        if (action === "graph-open") {
            const node = nodeById(target.closest<HTMLElement>("[data-id]")?.dataset.id || "");
            if (node) await openOriginal(node);
            return;
        }
        if (action === "graph-open-doi") {
            const doi = target.closest<HTMLElement>("[data-doi]")?.dataset.doi || "";
            if (doi) window.open(`https://doi.org/${doi}`, "_blank");
            return;
        }
        if (action === "graph-reseed") {
            const node = nodeById(target.closest<HTMLElement>("[data-id]")?.dataset.id || "");
            if (node) reseed(node);
            return;
        }
        if (action === "graph-expand") {
            const node = nodeById(target.closest<HTMLElement>("[data-id]")?.dataset.id || "");
            if (node) void expand(node);
            return;
        }
        const sideRow = target.closest<HTMLElement>(".pz-graph-row[data-node], .pz-graph-origin[data-node]");
        if (sideRow) {
            selectedId = sideRow.dataset.node || "";
            hoverId = selectedId;
            syncSelection();
            applyFocus();
            renderDetailForFocus();
            return;
        }
        const nodeEl = target.closest<SVGGElement>(".pz-graph-node[data-node]");
        if (nodeEl) {
            // Selection already happened in pointerup (the captured pointer retargets clicks to
            // the canvas, so it cannot be trusted here); just make sure the panel is in sync.
            selectedId = nodeEl.dataset.node || selectedId;
            syncSelection();
            applyFocus();
            renderDetailForFocus();
            return;
        }
        // Clicking empty canvas clears the selection, like Connected Papers. Scoped to the canvas:
        // the listener is on the window root, so a click on the detail panel or header must not
        // wipe the very selection the user is reading.
        if (!target.closest(".pz-graph-canvas")) return;
        if (target.closest(".pz-graph-start-overlay, .pz-graph-listview, .pz-graph-zoom, .pz-graph-scale")) return;
        if (!selectedId) return;
        selectedId = "";
        hoverId = "";
        syncSelection();
        applyFocus();
        renderDetailForFocus();
    });

    root.addEventListener("dblclick", event => {
        const nodeEl = (event.target as HTMLElement).closest<SVGGElement>(".pz-graph-node[data-node]");
        const node = nodeEl ? nodeById(nodeEl.dataset.node || "") : undefined;
        if (node) void openOriginal(node);
    });

    canvasEl.addEventListener("pointerover", event => {
        const nodeEl = (event.target as HTMLElement).closest<SVGGElement>(".pz-graph-node[data-node]");
        const id = nodeEl?.dataset.node || "";
        if (id === hoverId) return;
        hoverId = id;
        const node = id ? nodeById(id) : undefined;
        if (!node) {
            tipEl.hidden = true;
            applyFocus();
            renderDetailForFocus();
            return;
        }
        moveTip(event, node);
        applyFocus();
        renderDetailForFocus();
    });

    canvasEl.addEventListener("pointermove", event => {
        if (dragNodeId) {
            // Only a real drag counts: a 1px jitter while pressing should still be a click, or the
            // node can never be selected on a trackpad or a shaky hand.
            if (!dragMoved) {
                const dx = event.clientX - dragStart.x;
                const dy = event.clientY - dragStart.y;
                if (Math.hypot(dx, dy) < 4) return;
                dragMoved = true;
                if (pointerId !== null) {
                    try {
                        canvasEl.setPointerCapture(pointerId);
                    } catch {
                        // Capture is a nicety for leaving the window mid-drag; ignore failures.
                    }
                }
            }
            const node = nodeById(dragNodeId);
            if (node) {
                const scale = zoom || 1;
                node.x = dragStart.nodeX + (event.clientX - dragStart.x) / scale;
                node.y = dragStart.nodeY + (event.clientY - dragStart.y) / scale;
                syncNodePosition(node);
            }
            return;
        }
        if (dragging) {
            if (!dragMoved) {
                const dx = event.clientX - dragStart.x;
                const dy = event.clientY - dragStart.y;
                if (Math.hypot(dx, dy) < 4) return;
                dragMoved = true;
                if (pointerId !== null) {
                    try {
                        canvasEl.setPointerCapture(pointerId);
                    } catch {
                        // Ignore: panning still works without capture.
                    }
                }
            }
            panX = dragStart.panX + (event.clientX - dragStart.x);
            panY = dragStart.panY + (event.clientY - dragStart.y);
            applyTransform();
            return;
        }
        if (hoverId) {
            const node = nodeById(hoverId);
            if (node) moveTip(event, node);
        }
    });

    canvasEl.addEventListener("pointerout", event => {
        if ((event.relatedTarget as HTMLElement)?.closest?.(".pz-graph-node[data-node]")) return;
        if (!(event.target as HTMLElement).closest?.(".pz-graph-node[data-node]")) return;
        hoverId = "";
        tipEl.hidden = true;
        applyFocus();
        renderDetailForFocus();
    });

    canvasEl.addEventListener("mouseleave", () => {
        hoverId = "";
        tipEl.hidden = true;
        applyFocus();
        renderDetailForFocus();
    });

    canvasEl.addEventListener("pointerdown", event => {
        // The start card / list view are UI, not canvas surface: never treat them as a pan drag,
        // otherwise a 1px mouse move swallows the click and the button appears dead.
        const target = event.target as HTMLElement;
        if (target.closest(".pz-graph-start-overlay, .pz-graph-listview, .pz-graph-zoom, .pz-graph-scale")) return;
        const nodeEl = (event.target as HTMLElement).closest<SVGGElement>(".pz-graph-node[data-node]");
        if (nodeEl) {
            const node = nodeById(nodeEl.dataset.node || "");
            if (!node) return;
            dragNodeId = node.id;
            dragMoved = false;
            pointerId = event.pointerId;
            dragStart = {x: event.clientX, y: event.clientY, panX, panY, nodeX: node.x || 0, nodeY: node.y || 0};
            // Deliberately no setPointerCapture here: capturing retargets the following `click`
            // to the canvas, and the click handler would then fail to see the node, so a plain
            // click on a node could never select it. Capture is applied once a drag actually starts.
            return;
        }
        dragging = true;
        dragMoved = false;
        pointerId = event.pointerId;
        dragStart = {x: event.clientX, y: event.clientY, panX, panY, nodeX: 0, nodeY: 0};
        canvasEl.classList.add("is-panning");
    });

    canvasEl.addEventListener("pointerup", () => {
        // A pan drag also fires a click; remember that so the click handler does not clear the
        // selection the user did not mean to drop.
        if (dragging && dragMoved) suppressNextClick = true;
        // Select on pointerup rather than relying on the click target: once the pointer is
        // captured the click retargets to the canvas, so `closest('.pz-graph-node')` fails and a
        // plain click on a node would never select it.
        if (dragNodeId && !dragMoved) {
            selectedId = dragNodeId;
            hoverId = dragNodeId;
            syncSelection();
            applyFocus();
            renderDetailForFocus();
            suppressNextClick = true;
        }
        dragging = false;
        dragNodeId = "";
        if (pointerId !== null) {
            try {
                canvasEl.releasePointerCapture(pointerId);
            } catch {
                // The pointer may already be released; nothing to do.
            }
            pointerId = null;
        }
        canvasEl.classList.remove("is-panning");
    });

    let wheelTarget = 1;
    let wheelFrame = 0;
    const wheelAnchor = {x: 0, y: 0};
    const tickWheelZoom = () => {
        const diff = wheelTarget - zoom;
        if (Math.abs(diff) < 0.0015) {
            zoom = wheelTarget;
            applyTransform();
            wheelFrame = 0;
            return;
        }
        const previous = zoom;
        zoom += diff * 0.28;
        const ratio = zoom / previous;
        panX = wheelAnchor.x - (wheelAnchor.x - panX) * ratio;
        panY = wheelAnchor.y - (wheelAnchor.y - panY) * ratio;
        applyTransform();
        wheelFrame = requestAnimationFrame(tickWheelZoom);
    };
    canvasEl.addEventListener("wheel", event => {
        // The list view lives inside the canvas element but scrolls on its own; let it keep the wheel.
        if ((event.target as HTMLElement)?.closest?.(".pz-graph-listview")) return;
        event.preventDefault();
        const rect = canvasEl.getBoundingClientRect();
        wheelAnchor.x = event.clientX - rect.left;
        wheelAnchor.y = event.clientY - rect.top;
        const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
        wheelTarget = Math.min(3, Math.max(0.4, wheelTarget * Math.exp(-delta * 0.0018)));
        if (!wheelFrame) wheelFrame = requestAnimationFrame(tickWheelZoom);
    }, {passive: false});

    if (seed.doi || seed.title) void load(seed);
    else startForm();

}
