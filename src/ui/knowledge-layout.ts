/**
 * Deterministic layout for the project knowledge graph.
 *
 * The previous rendering placed nodes on a fixed spiral with a constant radius and put the label
 * directly under each circle, so with a dozen nodes the labels overlapped each other and the edges
 * cut straight through both circles and text. This module gives every node a size, reserves room for
 * its label, runs a small force-directed relaxation with collision constraints, and picks a
 * label side that does not collide with a neighbouring circle or label.
 */

export interface GraphNodeInput {
    id: string;
    title: string;
}

export interface GraphEdgeInput {
    fromId: string;
    toId: string;
    relation?: string;
}

export interface ViewNodeInput extends GraphNodeInput {
    body?: string;
    aliases?: string[];
    updatedAt: number;
}

/** Choose a bounded task-local view; a focus reveals its neighbours, not the whole project. */
export function selectKnowledgeView(nodes: ViewNodeInput[], edges: GraphEdgeInput[], options: {
    focusId?: string; query?: string; limit?: number;
} = {}): string[] {
    const limit = Math.max(1, Math.min(60, options.limit || 24));
    const ordered = [...nodes].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
    if (ordered.length <= Math.min(limit, 12) && !options.query && !options.focusId) return ordered.map(node => node.id);
    const byId = new Map(ordered.map(node => [node.id, node]));
    const neighbours = new Map<string, Set<string>>();
    for (const edge of edges) {
        if (!byId.has(edge.fromId) || !byId.has(edge.toId)) continue;
        if (!neighbours.has(edge.fromId)) neighbours.set(edge.fromId, new Set());
        if (!neighbours.has(edge.toId)) neighbours.set(edge.toId, new Set());
        neighbours.get(edge.fromId)!.add(edge.toId);
        neighbours.get(edge.toId)!.add(edge.fromId);
    }
    const query = String(options.query || "").trim().toLocaleLowerCase();
    // Prefer well-connected seeds: seeding by recency alone produced overviews with no edges at all,
    // because the newest memories were unrelated to each other.
    const byConnectivity = [...ordered].sort((a, b) => {
        const degreeA = neighbours.get(a.id)?.size || 0;
        const degreeB = neighbours.get(b.id)?.size || 0;
        return degreeB - degreeA || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);
    });
    const seeds = query ? ordered.filter(node => `${node.title} ${(node.aliases || []).join(" ")} ${node.body || ""}`
        .toLocaleLowerCase().includes(query)).slice(0, 8).map(node => node.id)
        : options.focusId && byId.has(options.focusId) ? [options.focusId] : byConnectivity.slice(0, 3).map(node => node.id);
    const seen = new Set<string>();
    let frontier = seeds;
    const depth = query ? 1 : options.focusId ? 2 : 1;
    for (let step = 0; step <= depth && frontier.length && seen.size < limit; step++) {
        const next: string[] = [];
        for (const id of frontier) {
            if (seen.has(id) || seen.size >= limit) continue;
            seen.add(id);
            next.push(...[...(neighbours.get(id) || [])]
                .sort((a, b) => (byId.get(b)?.updatedAt || 0) - (byId.get(a)?.updatedAt || 0)));
        }
        frontier = next;
    }
    // With no chosen question, do not show an almost empty graph just because recent
    // memories have no explicit relationships yet. This is a compact overview, not a dump.
    // Padding still prefers connected nodes so the overview is not a set of isolated dots.
    if (!query && !options.focusId) for (const node of byConnectivity) {
        if (seen.size >= Math.min(limit, 12)) break;
        seen.add(node.id);
    }
    return [...seen];
}

export interface PlacedNode {
    id: string;
    /** Circle centre. */
    x: number;
    y: number;
    r: number;
    /** Truncated label actually rendered. */
    label: string;
    labelX: number;
    /** Text baseline for the label (below or above the circle). */
    labelY: number;
    labelWidth: number;
    above: boolean;
}

export interface LayoutResult {
    width: number;
    height: number;
    nodes: PlacedNode[];
}

export interface LayoutOptions {
    width?: number;
    height?: number;
    labelChars?: number;
    previous?: Record<string, {x: number; y: number}>;
}

const LABEL_FONT = 11;
const LABEL_HEIGHT = 14;
const MARGIN_X = 34;
const MARGIN_TOP = 26;
const MARGIN_BOTTOM = 40;
const ITERATIONS = 320;
const RELAX_ITERATIONS = 80;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Rough text width: CJK glyphs are square, latin glyphs are about 0.56em. */
export function estimateLabelWidth(text: string, font = LABEL_FONT): number {
    let width = 0;
    for (const ch of String(text || "")) {
        width += /[\u0000-\u00ff]/.test(ch) ? font * 0.56 : font;
    }
    return Math.round(width);
}

export function truncateLabel(title: string, chars = 12): string {
    const text = String(title || "").replace(/\s+/g, " ").trim();
    if (text.length <= chars) return text;
    return `${text.slice(0, chars)}…`;
}

interface MutableNode extends PlacedNode {
    degree: number;
    /** Spacing radius that also accounts for the label half-width. */
    effective: number;
}

function boxesOverlap(a: {x: number; y: number; w: number; h: number}, b: {x: number; y: number; w: number; h: number}): boolean {
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 1;
}

/**
 * Lay the graph out inside a `width x height` viewBox.
 *
 * Deterministic by design: the same nodes and edges always produce the same picture, which keeps
 * clicks, tests and screenshots stable.
 */
export function layoutKnowledgeGraph(
    nodes: GraphNodeInput[],
    edges: GraphEdgeInput[],
    options: LayoutOptions = {},
): LayoutResult {
    const width = clamp(Math.round(options.width || 900), 320, 2400);
    const height = clamp(Math.round(options.height || 600), 240, 1600);
    const labelChars = Math.max(6, Math.min(24, options.labelChars || 12));
    const ids = new Set(nodes.map(node => node.id));
    const usableEdges = (edges || []).filter(edge => edge && ids.has(edge.fromId) && ids.has(edge.toId) && edge.fromId !== edge.toId);
    const degree = new Map<string, number>();
    for (const edge of usableEdges) {
        degree.set(edge.fromId, (degree.get(edge.fromId) || 0) + 1);
        degree.set(edge.toId, (degree.get(edge.toId) || 0) + 1);
    }

    const centerX = width / 2;
    const centerY = height / 2;
    const previous = options.previous || {};
    const anchored = new Set(nodes.filter(node => Number.isFinite(previous[node.id]?.x)
        && Number.isFinite(previous[node.id]?.y)).map(node => node.id));
    const placed: MutableNode[] = nodes.map((node, index) => {
        const label = truncateLabel(node.title, labelChars);
        const r = 12 + Math.min(7, (degree.get(node.id) || 0) * 2);
        const labelWidth = estimateLabelWidth(label);
        const angle = index * Math.PI * (3 - Math.sqrt(5));
        const radius = Math.min(width, height) * 0.32;
        const neighbours = usableEdges.filter(edge => edge.fromId === node.id || edge.toId === node.id)
            .map(edge => previous[edge.fromId === node.id ? edge.toId : edge.fromId])
            .filter((point): point is {x: number; y: number} => Boolean(point && Number.isFinite(point.x) && Number.isFinite(point.y)));
        const origin = previous[node.id] || (neighbours.length ? {
            x: neighbours.reduce((sum, point) => sum + point.x, 0) / neighbours.length + Math.cos(angle) * 55,
            y: neighbours.reduce((sum, point) => sum + point.y, 0) / neighbours.length + Math.sin(angle) * 55,
        } : {x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius});
        return {
            id: node.id,
            x: clamp(origin.x, MARGIN_X + (labelWidth / 2), width - MARGIN_X - (labelWidth / 2)),
            y: clamp(origin.y, MARGIN_TOP + r, height - MARGIN_BOTTOM - r),
            r,
            label,
            labelX: 0,
            labelY: 0,
            labelWidth,
            above: false,
            degree: degree.get(node.id) || 0,
            effective: Math.max(r + 6, labelWidth / 2 + 4),
        };
    });
    const byId = new Map(placed.map(node => [node.id, node]));

    const repulse = (a: MutableNode, b: MutableNode, strength: number): void => {
        if (anchored.has(a.id) && anchored.has(b.id)) return;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        const minDistance = a.effective + b.effective + 6;
        if (distance < 0.001) {
            // Deterministic nudge for coincident nodes.
            dx = (a.id < b.id ? 1 : -1) * 0.7;
            dy = (a.id < b.id ? 1 : -1) * 0.7;
            distance = Math.hypot(dx, dy);
        }
        if (distance >= minDistance) return;
        const push = ((minDistance - distance) / distance) * 0.5 * strength;
        if (!anchored.has(a.id)) { a.x -= dx * push * (anchored.has(b.id) ? 2 : 1); a.y -= dy * push * (anchored.has(b.id) ? 2 : 1); }
        if (!anchored.has(b.id)) { b.x += dx * push * (anchored.has(a.id) ? 2 : 1); b.y += dy * push * (anchored.has(a.id) ? 2 : 1); }
    };

    const clampNode = (node: MutableNode): void => {
        const halfLabel = node.labelWidth / 2;
        node.x = clamp(node.x, MARGIN_X + halfLabel, width - MARGIN_X - halfLabel);
        node.y = clamp(node.y, MARGIN_TOP + node.r, height - MARGIN_BOTTOM - node.r);
    };

    for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
        const progress = 1 - iteration / ITERATIONS;
        for (let i = 0; i < placed.length; i += 1) {
            for (let j = i + 1; j < placed.length; j += 1) {
                repulse(placed[i], placed[j], 0.5 + progress * 0.5);
            }
        }
        for (const edge of usableEdges) {
            const a = byId.get(edge.fromId);
            const b = byId.get(edge.toId);
            if (!a || !b) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distance = Math.max(0.001, Math.hypot(dx, dy));
            // Spring: treat connected nodes as slightly closer than the collision distance.
            const target = (a.effective + b.effective) * 0.72 + 10;
            const force = ((distance - target) / distance) * 0.012 * progress;
            if (!anchored.has(a.id)) { a.x += dx * force; a.y += dy * force; }
            if (!anchored.has(b.id)) { b.x -= dx * force; b.y -= dy * force; }
        }
        for (const node of placed) {
            if (anchored.has(node.id)) continue;
            // Gentle gravity keeps the drawing centred instead of drifting to the edges.
            node.x += (centerX - node.x) * 0.004 * progress;
            node.y += (centerY - node.y) * 0.004 * progress;
            clampNode(node);
        }
    }
    // Final hard separation pass: guarantee non-overlapping circles even if a spring pulled them in.
    for (let pass = 0; pass < RELAX_ITERATIONS; pass += 1) {
        let moved = false;
        for (let i = 0; i < placed.length; i += 1) {
            for (let j = i + 1; j < placed.length; j += 1) {
                const a = placed[i];
                const b = placed[j];
                if (anchored.has(a.id) && anchored.has(b.id)) continue;
                const minDistance = a.r + b.r + 5;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const distance = Math.hypot(dx, dy);
                if (distance >= minDistance || distance < 0.001) continue;
                const push = (minDistance - distance) / distance * 0.5;
                if (!anchored.has(a.id)) { a.x -= dx * push * (anchored.has(b.id) ? 2 : 1); a.y -= dy * push * (anchored.has(b.id) ? 2 : 1); }
                if (!anchored.has(b.id)) { b.x += dx * push * (anchored.has(a.id) ? 2 : 1); b.y += dy * push * (anchored.has(a.id) ? 2 : 1); }
                clampNode(a);
                clampNode(b);
                moved = true;
            }
        }
        if (!moved) break;
    }

    // Label placement: below by default, above when below would hit a circle or an earlier label.
    const labelBoxes: Array<{x: number; y: number; w: number; h: number}> = [];
    const circles = placed.map(node => ({x: node.x, y: node.y, r: node.r, id: node.id}));
    const order = [...placed].sort((a, b) => a.y - b.y || a.x - b.x);
    for (const node of order) {
        const half = node.labelWidth / 2;
        const x = clamp(node.x, MARGIN_X + half, width - MARGIN_X - half);
        const below = {x, y: node.y + node.r + 10 + LABEL_HEIGHT / 2, w: node.labelWidth, h: LABEL_HEIGHT};
        const above = {x, y: node.y - node.r - 10 - LABEL_HEIGHT / 2, w: node.labelWidth, h: LABEL_HEIGHT};
        const hitsCircle = (box: {x: number; y: number; w: number; h: number}) => circles.some(circle =>
            circle.id !== node.id
            && Math.abs(circle.x - box.x) < box.w / 2 + circle.r
            && Math.abs(circle.y - box.y) < box.h / 2 + circle.r);
        const hitsLabel = (box: {x: number; y: number; w: number; h: number}) => labelBoxes.some(other => boxesOverlap(box, other));
        const belowOK = !hitsCircle(below) && !hitsLabel(below) && below.y + LABEL_HEIGHT / 2 <= height - 4;
        const aboveOK = !hitsCircle(above) && !hitsLabel(above) && above.y - LABEL_HEIGHT / 2 >= 2;
        const box = belowOK || !aboveOK ? below : above;
        node.above = box === above;
        node.labelX = box.x;
        node.labelY = box.y + LABEL_HEIGHT / 2 - 1;
        labelBoxes.push(box);
    }

    return {
        width,
        height,
        nodes: placed.map(node => ({
            id: node.id, x: Math.round(node.x * 10) / 10, y: Math.round(node.y * 10) / 10, r: node.r,
            label: node.label, labelX: Math.round(node.labelX * 10) / 10, labelY: Math.round(node.labelY * 10) / 10,
            labelWidth: node.labelWidth, above: node.above,
        })),
    };
}
