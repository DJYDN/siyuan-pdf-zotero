/**
 * Persisted UI view state for the knowledge graph. This is navigation state, not knowledge:
 * it never enters the audit log, never becomes evidence and never promotes a path to a relation.
 */

export type KnowledgeViewMode = "explore" | "evidence" | "compare";

export interface KnowledgeViewBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface KnowledgeViewState {
    version: 1;
    mode: KnowledgeViewMode;
    focusNodeId?: string;
    selectedNodeId?: string;
    search?: string;
    showAll?: boolean;
    box?: KnowledgeViewBox;
    updatedAt: number;
}

export const KNOWLEDGE_VIEW_KEY_PREFIX = "knowledge-view-v1-";

export function knowledgeViewKey(projectId: string): string {
    return `${KNOWLEDGE_VIEW_KEY_PREFIX}${projectId}`;
}

/** Conservative normalization: drop unknown values instead of trusting stored UI state. */
export function normalizeKnowledgeViewState(raw: any): KnowledgeViewState | null {
    if (!raw || typeof raw !== "object") return null;
    const mode: KnowledgeViewMode = raw.mode === "evidence" || raw.mode === "compare" ? raw.mode : "explore";
    const state: KnowledgeViewState = {
        version: 1,
        mode,
        updatedAt: Number.isFinite(raw.updatedAt) ? Number(raw.updatedAt) : 0,
    };
    if (typeof raw.focusNodeId === "string" && raw.focusNodeId) state.focusNodeId = raw.focusNodeId;
    if (typeof raw.selectedNodeId === "string" && raw.selectedNodeId) state.selectedNodeId = raw.selectedNodeId;
    if (typeof raw.search === "string" && raw.search) state.search = raw.search.slice(0, 120);
    if (raw.showAll === true) state.showAll = true;
    const box = raw.box;
    if (box && typeof box === "object"
        && [box.x, box.y, box.width, box.height].every((value: unknown) => Number.isFinite(value))
        && Number(box.width) > 0 && Number(box.height) > 0) {
        state.box = {x: Number(box.x), y: Number(box.y), width: Number(box.width), height: Number(box.height)};
    }
    return state;
}
