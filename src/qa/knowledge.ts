/** Project-scoped research memory. The event log, not the visible graph, is the audit trail. */
export type KnowledgeKind = "concept" | "method" | "finding" | "question" | "hypothesis" | "idea";
export type KnowledgeStatus = "provisional" | "grounded" | "contested" | "superseded";
export type KnowledgeRelation = "supports" | "contradicts" | "similar" | "improves" | "depends" | "transfers" | "inspires";
export type EvidenceOrigin = "pdf" | "user" | "dialogue";
/** A located passage is not, by itself, proof of a paraphrased claim. */
export type KnowledgeEvidenceStance = "mentions" | "supports" | "refutes";
export type KnowledgeReviewState = "unreviewed" | "reviewed";

export interface KnowledgeProject {
    id: string;
    name: string;
    description: string;
    attachmentIds: string[];
    createdAt: number;
    updatedAt: number;
}

export interface KnowledgeEvidence {
    id: string;
    projectId: string;
    origin: EvidenceOrigin;
    attachmentId?: string;
    page?: number;
    /** SHA-256 of the PDF content at the time this exact quote was checked. */
    fingerprint?: string;
    threadId?: string;
    messageId?: string;
    /** An exact extract, never an AI paraphrase presented as PDF evidence. */
    quote: string;
    createdAt: number;
}

export interface KnowledgeNode {
    id: string;
    projectId: string;
    kind: KnowledgeKind;
    title: string;
    /** Searchable names for the same reviewed identity, not separate graph nodes. */
    aliases?: string[];
    body: string;
    /** User-curated research question shared by claims across papers, not a source or a second identity. */
    researchQuestion?: string;
    /** Experimental/model boundary of this claim; absent on legacy nodes until reviewed. */
    conditions?: string;
    /** Manually transcribed structured content; it never becomes a verified PDF quotation by itself. */
    contentBlocks?: KnowledgeContentBlock[];
    status: KnowledgeStatus;
    evidenceIds: string[];
    locked: boolean;
    createdBy: "ai" | "user";
    createdAt: number;
    updatedAt: number;
}

export interface KnowledgeContentBlock {
    id: string;
    kind: "formula";
    latex: string;
    variables: string;
    /** Units for the variables, kept separate from prose so they are not silently lost. */
    units?: string;
    conditions: string;
    /** Optional located passage chosen by a human; semantic correspondence remains reviewable. */
    sourceEvidenceId?: string;
    provenance: "user-transcribed";
    /** `source-verified` is only set by an explicit human check against the located PDF passage. */
    verification?: "user-transcribed" | "source-verified";
    verifiedAt?: number;
    /** A later claim revision may invalidate this formula's relationship to the node. */
    needsReview?: boolean;
    createdAt: number;
    updatedAt: number;
}

export interface KnowledgeSupportLink {
    id: string;
    projectId: string;
    nodeId: string;
    evidenceId: string;
    stance: KnowledgeEvidenceStance;
    reviewState: KnowledgeReviewState;
    rationale: string;
    /** The boundary under which the reviewer judged this stance, if one was recorded. */
    condition?: string;
    reviewedBy?: "user";
    createdAt: number;
    updatedAt: number;
}

export interface KnowledgeEdge {
    id: string;
    projectId: string;
    fromId: string;
    toId: string;
    relation: KnowledgeRelation;
    condition: string;
    evidenceIds: string[];
    /** A synthesis compares two independently sourced claims; its citations do not directly prove the relation. */
    provenance?: "direct" | "cross-source-synthesis";
    /** Legacy edges can retain their references without claiming those references prove the relation. */
    validation?: "candidate" | "user-asserted" | "reviewed";
    /** A user's explanation of why the cited material establishes this relation. */
    reviewNote?: string;
    createdBy: "ai" | "user";
    createdAt: number;
    updatedAt: number;
}

/** Review actions a maintenance proposal can ask for. Legacy candidates are revisions. */
export type KnowledgeMaintenanceOperation = "attach_source" | "revise_assertion" | "refine_condition" | "record_dispute" | "create_candidate";

/** AI suggestions are held outside the graph until a user decides how they relate to existing knowledge. */
export interface KnowledgeMaintenanceCandidate {
    id: string;
    projectId: string;
    /** Empty for a proposed new identity that has not entered the graph. */
    targetNodeId: string;
    /** The node revision seen when the suggestion was created; prevents overwriting later edits. */
    targetRevisionAt?: number;
    proposedKind: KnowledgeKind;
    proposedTitle: string;
    proposedBody: string;
    proposedResearchQuestion?: string;
    proposedConditions?: string;
    /** Structured review action; absent means a plain assertion revision (legacy candidates). */
    operation?: KnowledgeMaintenanceOperation;
    /** For `record_dispute`: the stance the cited source takes towards the claim. */
    stance?: KnowledgeEvidenceStance | "unclear";
    /** Why the proposal exists; shown to the reviewer, never treated as evidence. */
    rationale?: string;
    uncertainty?: "low" | "medium" | "high";
    evidenceIds: string[];
    status: "pending" | "accepted" | "separate" | "dismissed";
    createdAt: number;
    updatedAt: number;
}

export interface KnowledgeChange {
    id: string;
    projectId: string;
    /** `decision` records a user decision (refusal/correction/coexistence) so it is auditable and undoable. */
    entity: "node" | "edge" | "support" | "candidate" | "decision";
    entityId: string;
    actor: "ai" | "user";
    before: KnowledgeNode | KnowledgeEdge | KnowledgeSupportLink | KnowledgeMaintenanceCandidate | KnowledgeDecision | null;
    after: KnowledgeNode | KnowledgeEdge | KnowledgeSupportLink | KnowledgeMaintenanceCandidate | KnowledgeDecision | null;
    reason: string;
    at: number;
    revertedBy?: string;
    /** Multi-entity manual operations can be undone as one verified transaction. */
    batchId?: string;
}

/**
 * Durable user decisions that later maintenance must respect. These are working preferences, not
 * scientific evidence: they change what may be proposed, never what a source is allowed to prove.
 */
export type KnowledgeDecisionKind = "revision-refused" | "term-corrected" | "coexist-conflict";
export interface KnowledgeDecision {
    id: string;
    projectId: string;
    kind: KnowledgeDecisionKind;
    /** The existing claim the decision is about. */
    subjectNodeId?: string;
    /** The parallel/counterpart claim when the user kept two claims side by side. */
    counterpartNodeId?: string;
    /** The wording that was refused or the old term that was corrected. */
    fromTitle?: string;
    /** The accepted term after a correction. */
    toTitle?: string;
    /** The boundary under which two claims conflict or agree. */
    condition?: string;
    note?: string;
    createdAt: number;
}

/**
 * Research path memory: what the user explored and in which order. This is a work log, not
 * evidence: prompts may use it to avoid re-asking, but citations and support judgements must
 * never come from trails.
 */
export type ResearchTrailEntryKind = "question" | "visit" | "decision";
export interface ResearchTrailEntry {
    id: string;
    at: number;
    kind: ResearchTrailEntryKind;
    text: string;
    /** Nodes the user looked at during this step; references only, never proof. */
    nodeIds?: string[];
    threadId?: string;
}
export interface ResearchTrail {
    id: string;
    projectId: string;
    name: string;
    entries: ResearchTrailEntry[];
    createdAt: number;
    updatedAt: number;
}

export interface KnowledgeState {
    /**
     * Persisted contract version. Legacy states have no `schema`; the loader migrates them
     * conservatively and must keep the old fields readable. Bump only when field meaning changes.
     */
    schema: number;
    projects: Record<string, KnowledgeProject>;
    activeProjectByAttachment: Record<string, string>;
    evidence: Record<string, KnowledgeEvidence>;
    supportLinks: Record<string, KnowledgeSupportLink>;
    maintenanceCandidates: Record<string, KnowledgeMaintenanceCandidate>;
    nodes: Record<string, KnowledgeNode>;
    edges: Record<string, KnowledgeEdge>;
    /** User decisions that later maintenance must respect (refusals, term corrections, coexistence). */
    decisions: Record<string, KnowledgeDecision>;
    /** Project-scoped research paths. Work log only; never a citation or support source. */
    trails: Record<string, ResearchTrail>;
    changes: KnowledgeChange[];
}

/** Version 0 = unversioned legacy; 1 = contract; 2 = user decisions; 3 = research paths. */
export const KNOWLEDGE_SCHEMA_VERSION = 3;

export interface KnowledgeInvariantViolation {
    code: string;
    entity: "project" | "mapping" | "evidence" | "node" | "edge" | "support" | "candidate" | "change";
    id: string;
    detail: string;
}

export interface KnowledgeMigrationReport {
    schemaBefore: number;
    schemaAfter: number;
    legacy: boolean;
    counts: {
        projects: number; evidence: number; nodes: number; edges: number;
        supportLinks: number; candidates: number; decisions: number; trails: number; changes: number; contentBlocks: number;
        legacyGroundedNodes: number;
    };
    repairs: string[];
    violations: KnowledgeInvariantViolation[];
}

export const emptyKnowledgeState = (): KnowledgeState => ({
    schema: KNOWLEDGE_SCHEMA_VERSION,
    projects: {}, activeProjectByAttachment: {}, evidence: {}, supportLinks: {}, maintenanceCandidates: {},
    nodes: {}, edges: {}, decisions: {}, trails: {}, changes: [],
});

const asString = (value: any): string => typeof value === "string" ? value : "";
const asNumber = (value: any, fallback = 0): number => Number.isFinite(value) ? Number(value) : fallback;
const asStringArray = (value: any): string[] => Array.isArray(value)
    ? [...new Set(value.filter((item): item is string => typeof item === "string" && Boolean(item)))]
    : [];

/**
 * Conservative normalization. It may fill missing defaults and remove obviously malformed
 * references, but it never deletes reviewable content: evidence, nodes, edges, support links,
 * candidates and change records are retained so a later user decision remains possible.
 */
function normalizeKnowledgeDraft(raw: any): {state: KnowledgeState; schemaBefore: number; repairs: string[]} {
    const repairs: string[] = [];
    const base = emptyKnowledgeState();
    if (!raw || typeof raw !== "object") {
        return {state: base, schemaBefore: 0, repairs: ["知识状态缺失或不是对象，按空状态起步"]};
    }
    const source = JSON.parse(JSON.stringify(raw));
    const record = (value: any): Record<string, any> => value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const schemaBefore = Number.isInteger(source.schema) && source.schema > 0 ? source.schema : 0;
    if (schemaBefore === 0) repairs.push("旧状态没有 schema 版本，按版本 0 保守迁移");

    const projects: Record<string, KnowledgeProject> = {};
    for (const [projectKey, value] of Object.entries(record(source.projects))) {
        const item = record(value);
        const projectId = asString(item.id) || projectKey;
        const attachmentIds = asStringArray(item.attachmentIds);
        if (attachmentIds.length !== (Array.isArray(item.attachmentIds) ? item.attachmentIds.length : 0)) {
            repairs.push(`项目 ${projectId} 的文献 ID 含重复或非字符串，已去重`);
        }
        projects[projectId] = {
            id: projectId,
            name: asString(item.name) || "未命名项目",
            description: asString(item.description),
            attachmentIds,
            createdAt: asNumber(item.createdAt),
            updatedAt: asNumber(item.updatedAt),
        };
    }

    const activeProjectByAttachment: Record<string, string> = {};
    for (const [attachmentId, projectId] of Object.entries(record(source.activeProjectByAttachment))) {
        if (typeof projectId === "string" && projects[projectId]) activeProjectByAttachment[attachmentId] = projectId;
        else repairs.push(`已删除项目的文献映射 ${attachmentId} 已剪除`);
    }

    const evidence: Record<string, KnowledgeEvidence> = {};
    for (const [evidenceKey, value] of Object.entries(record(source.evidence))) {
        const item = record(value);
        const evidenceId = asString(item.id) || evidenceKey;
        const origin = item.origin === "pdf" || item.origin === "user" ? item.origin : "dialogue";
        if (origin !== item.origin) repairs.push(`证据 ${evidenceId} 的来源类型非法，按对话证据保守处理`);
        evidence[evidenceId] = {
            id: evidenceId,
            projectId: asString(item.projectId),
            origin,
            ...(asString(item.attachmentId) ? {attachmentId: item.attachmentId} : {}),
            ...(Number.isFinite(item.page) ? {page: Number(item.page)} : {}),
            ...(asString(item.fingerprint) ? {fingerprint: item.fingerprint} : {}),
            ...(asString(item.threadId) ? {threadId: item.threadId} : {}),
            ...(asString(item.messageId) ? {messageId: item.messageId} : {}),
            // Quotes are exact extracts: keep them verbatim instead of trimming.
            quote: typeof item.quote === "string" ? item.quote : "",
            createdAt: asNumber(item.createdAt),
        };
    }

    const normalizeBlocks = (value: any): KnowledgeContentBlock[] | undefined => {
        if (!Array.isArray(value)) return undefined;
        const blocks: KnowledgeContentBlock[] = [];
        for (const blockValue of value) {
            const block = record(blockValue);
            if (typeof block.latex !== "string" || !block.latex.trim()) {
                repairs.push("丢弃了一条缺少 LaTeX 的旧公式块（无法渲染）");
                continue;
            }
            const sourceEvidenceId = asString(block.sourceEvidenceId) || undefined;
            const verification = block.verification === "source-verified" && sourceEvidenceId
                ? "source-verified" as const
                : "user-transcribed" as const;
            if (block.verification === "source-verified" && !sourceEvidenceId) {
                repairs.push("公式标记为原文核验但没有来源摘录，已降为人工转录");
            }
            blocks.push({
                id: asString(block.id) || id("kf"),
                kind: "formula",
                latex: block.latex,
                variables: asString(block.variables),
                ...(asString(block.units) ? {units: block.units} : {}),
                conditions: asString(block.conditions),
                ...(sourceEvidenceId ? {sourceEvidenceId} : {}),
                provenance: "user-transcribed",
                verification,
                ...(verification === "source-verified" && Number.isFinite(block.verifiedAt)
                    ? {verifiedAt: Number(block.verifiedAt)} : {}),
                ...(block.needsReview === true ? {needsReview: true} : {}),
                createdAt: asNumber(block.createdAt),
                updatedAt: asNumber(block.updatedAt),
            });
        }
        return blocks.length ? blocks : undefined;
    };

    const kinds = ["concept", "method", "finding", "question", "hypothesis", "idea"];
    const statuses = ["provisional", "grounded", "contested", "superseded"];
    const nodes: Record<string, KnowledgeNode> = {};
    for (const [nodeKey, value] of Object.entries(record(source.nodes))) {
        const item = record(value);
        const nodeId = asString(item.id) || nodeKey;
        const kind = kinds.includes(item.kind) ? item.kind : "concept";
        const status = statuses.includes(item.status) ? item.status : "provisional";
        if (kind !== item.kind) repairs.push(`节点 ${nodeId} 的类型非法，按概念保守处理`);
        if (status !== item.status) repairs.push(`节点 ${nodeId} 的状态非法，按待验证保守处理`);
        const title = asString(item.title) || "未命名知识";
        const aliases = [...new Set(asStringArray(item.aliases)
            .map(alias => clean(alias))
            .filter(alias => alias && key(alias) !== key(title)))];
        const contentBlocks = normalizeBlocks(item.contentBlocks);
        nodes[nodeId] = {
            id: nodeId,
            projectId: asString(item.projectId),
            kind,
            title,
            ...(aliases.length ? {aliases} : {}),
            body: typeof item.body === "string" ? item.body : "",
            ...(asString(item.researchQuestion) ? {researchQuestion: item.researchQuestion} : {}),
            ...(asString(item.conditions) ? {conditions: item.conditions} : {}),
            ...(contentBlocks ? {contentBlocks} : {}),
            // Legacy "grounded" only claimed a locatable excerpt; it is not upgraded here.
            status,
            evidenceIds: asStringArray(item.evidenceIds),
            locked: item.locked === true,
            createdBy: item.createdBy === "user" ? "user" : "ai",
            createdAt: asNumber(item.createdAt),
            updatedAt: asNumber(item.updatedAt),
        };
    }

    const relations = ["supports", "contradicts", "similar", "improves", "depends", "transfers", "inspires"];
    const edges: Record<string, KnowledgeEdge> = {};
    for (const [edgeKey, value] of Object.entries(record(source.edges))) {
        const item = record(value);
        const edgeId = asString(item.id) || edgeKey;
        const relation = relations.includes(item.relation) ? item.relation : "similar";
        if (relation !== item.relation) repairs.push(`关系 ${edgeId} 的类型非法，按“相似”保守处理`);
        const validation = item.validation === "candidate" || item.validation === "user-asserted" || item.validation === "reviewed"
            ? item.validation : undefined;
        if (item.validation !== undefined && validation === undefined) repairs.push(`关系 ${edgeId} 的审阅标记非法，已降为未审阅`);
        edges[edgeId] = {
            id: edgeId,
            projectId: asString(item.projectId),
            fromId: asString(item.fromId),
            toId: asString(item.toId),
            relation,
            condition: asString(item.condition),
            evidenceIds: asStringArray(item.evidenceIds),
            ...(validation ? {validation} : {}),
            ...(item.provenance === "direct" || item.provenance === "cross-source-synthesis" ? {provenance: item.provenance} : {}),
            ...(asString(item.reviewNote) ? {reviewNote: item.reviewNote} : {}),
            createdBy: item.createdBy === "user" ? "user" : "ai",
            createdAt: asNumber(item.createdAt),
            updatedAt: asNumber(item.updatedAt),
        };
    }

    const stances = ["mentions", "supports", "refutes"];
    const supportLinks: Record<string, KnowledgeSupportLink> = {};
    for (const [linkKey, value] of Object.entries(record(source.supportLinks))) {
        const item = record(value);
        const linkId = asString(item.id) || linkKey;
        const stance = stances.includes(item.stance) ? item.stance : "mentions";
        const reviewState = item.reviewState === "reviewed" ? "reviewed" : "unreviewed";
        if (stance !== item.stance || reviewState !== (item.reviewState || "unreviewed")) {
            repairs.push(`支持关系 ${linkId} 的立场或审阅状态非法，已保守下调`);
        }
        supportLinks[linkId] = {
            id: linkId,
            projectId: asString(item.projectId),
            nodeId: asString(item.nodeId),
            evidenceId: asString(item.evidenceId),
            stance,
            reviewState,
            rationale: asString(item.rationale),
            ...(typeof item.condition === "string" && item.condition ? {condition: item.condition} : {}),
            ...(item.reviewedBy === "user" ? {reviewedBy: "user" as const} : {}),
            createdAt: asNumber(item.createdAt),
            updatedAt: asNumber(item.updatedAt),
        };
    }

    const candidateStatuses = ["pending", "accepted", "separate", "dismissed"];
    const maintenanceCandidates: Record<string, KnowledgeMaintenanceCandidate> = {};
    for (const [candidateKey, value] of Object.entries(record(source.maintenanceCandidates))) {
        const item = record(value);
        const candidateId = asString(item.id) || candidateKey;
        const status = candidateStatuses.includes(item.status) ? item.status : "pending";
        if (status !== item.status) repairs.push(`维护候选 ${candidateId} 的状态非法，按待审阅处理`);
        const kind = kinds.includes(item.proposedKind) ? item.proposedKind : "concept";
        const candidateOperations = ["attach_source", "revise_assertion", "refine_condition", "record_dispute", "create_candidate"];
        const operation = candidateOperations.includes(item.operation) ? item.operation as KnowledgeMaintenanceOperation : undefined;
        const stances = ["mentions", "supports", "refutes", "unclear"];
        const stance = item.operation === "record_dispute" && stances.includes(item.stance)
            ? item.stance as KnowledgeEvidenceStance | "unclear" : undefined;
        const uncertainty = item.uncertainty === "low" || item.uncertainty === "medium" || item.uncertainty === "high"
            ? item.uncertainty as "low" | "medium" | "high" : undefined;
        maintenanceCandidates[candidateId] = {
            id: candidateId,
            projectId: asString(item.projectId),
            targetNodeId: asString(item.targetNodeId),
            ...(Number.isFinite(item.targetRevisionAt) ? {targetRevisionAt: Number(item.targetRevisionAt)} : {}),
            proposedKind: kind,
            proposedTitle: asString(item.proposedTitle),
            proposedBody: asString(item.proposedBody),
            ...(asString(item.proposedResearchQuestion) ? {proposedResearchQuestion: item.proposedResearchQuestion} : {}),
            ...(typeof item.proposedConditions === "string" ? {proposedConditions: item.proposedConditions} : {}),
            ...(operation ? {operation} : {}),
            ...(stance ? {stance} : {}),
            ...(asString(item.rationale) ? {rationale: item.rationale} : {}),
            ...(uncertainty ? {uncertainty} : {}),
            evidenceIds: asStringArray(item.evidenceIds),
            status,
            createdAt: asNumber(item.createdAt),
            updatedAt: asNumber(item.updatedAt),
        };
    }

    const decisionKinds = ["revision-refused", "term-corrected", "coexist-conflict"];
    const decisions: Record<string, KnowledgeDecision> = {};
    for (const [decisionKey, value] of Object.entries(record(source.decisions))) {
        const item = record(value);
        const decisionId = asString(item.id) || decisionKey;
        const kind = decisionKinds.includes(item.kind) ? item.kind as KnowledgeDecisionKind : null;
        if (!kind) {
            repairs.push(`用户决定 ${decisionId} 的类型非法，已忽略该条（不改动其他数据）`);
            continue;
        }
        decisions[decisionId] = {
            id: decisionId,
            projectId: asString(item.projectId),
            kind,
            ...(asString(item.subjectNodeId) ? {subjectNodeId: item.subjectNodeId} : {}),
            ...(asString(item.counterpartNodeId) ? {counterpartNodeId: item.counterpartNodeId} : {}),
            ...(asString(item.fromTitle) ? {fromTitle: item.fromTitle} : {}),
            ...(asString(item.toTitle) ? {toTitle: item.toTitle} : {}),
            ...(asString(item.condition) ? {condition: item.condition} : {}),
            ...(asString(item.note) ? {note: item.note} : {}),
            createdAt: asNumber(item.createdAt),
        };
    }

    const entities = ["node", "edge", "support", "candidate", "decision"];
    const changes: KnowledgeChange[] = Array.isArray(source.changes)
        ? source.changes.filter((change: any) => change && typeof change === "object" && entities.includes(change.entity))
        : [];

    const trailKinds = ["question", "visit", "decision"];
    const trails: Record<string, ResearchTrail> = {};
    for (const [trailKey, value] of Object.entries(record(source.trails))) {
        const item = record(value);
        const trailId = asString(item.id) || trailKey;
        if (!asString(item.projectId)) {
            repairs.push(`研究路径 ${trailId} 缺少项目归属，已忽略`);
            continue;
        }
        const entries: ResearchTrailEntry[] = (Array.isArray(item.entries) ? item.entries : [])
            .filter((entry: any) => entry && typeof entry === "object")
            .map((entry: any): ResearchTrailEntry | null => {
                const text = asString(entry.text);
                if (!text) return null;
                const kind = trailKinds.includes(entry.kind) ? entry.kind as ResearchTrailEntryKind : "visit";
                return {
                    id: asString(entry.id) || id("kte"),
                    at: asNumber(entry.at),
                    kind,
                    text,
                    ...(Array.isArray(entry.nodeIds) ? {nodeIds: asStringArray(entry.nodeIds)} : {}),
                    ...(asString(entry.threadId) ? {threadId: entry.threadId} : {}),
                };
            })
            .filter((entry): entry is ResearchTrailEntry => Boolean(entry));
        trails[trailId] = {id: trailId, projectId: asString(item.projectId),
            name: asString(item.name) || "研究路径", entries: entries.slice(-200),
            createdAt: asNumber(item.createdAt), updatedAt: asNumber(item.updatedAt)};
    }

    const state: KnowledgeState = {
        schema: Math.max(schemaBefore, KNOWLEDGE_SCHEMA_VERSION),
        projects,
        activeProjectByAttachment,
        evidence,
        supportLinks,
        maintenanceCandidates,
        nodes,
        edges,
        decisions,
        trails,
        changes,
    };
    if (state.schema !== schemaBefore) repairs.push(`知识 schema 由 ${schemaBefore} 升级为 ${state.schema}`);
    return {state, schemaBefore, repairs};
}

export function normalizeKnowledgeState(raw: any): KnowledgeState {
    return normalizeKnowledgeDraft(raw).state;
}

/**
 * Read-only migration preview: returns counts, conservative repairs and integrity violations
 * without mutating the caller's object. Storage writes the pre-migration backup separately.
 */
export function previewKnowledgeMigration(raw: any): KnowledgeMigrationReport {
    return migrateKnowledgeState(raw).report;
}

export function migrateKnowledgeState(raw: any): {state: KnowledgeState; report: KnowledgeMigrationReport} {
    const {state, schemaBefore, repairs} = normalizeKnowledgeDraft(raw);
    const countNodes = Object.values(state.nodes);
    const report: KnowledgeMigrationReport = {
        schemaBefore,
        schemaAfter: state.schema,
        legacy: schemaBefore < KNOWLEDGE_SCHEMA_VERSION,
        counts: {
            projects: Object.keys(state.projects).length,
            evidence: Object.keys(state.evidence).length,
            nodes: countNodes.length,
            edges: Object.keys(state.edges).length,
            supportLinks: Object.keys(state.supportLinks).length,
            candidates: Object.keys(state.maintenanceCandidates).length,
            decisions: Object.keys(state.decisions).length,
            trails: Object.keys(state.trails).length,
            changes: state.changes.length,
            contentBlocks: countNodes.reduce((sum, node) => sum + (node.contentBlocks?.length || 0), 0),
            legacyGroundedNodes: countNodes.filter(node => node.status === "grounded").length,
        },
        repairs,
        violations: knowledgeInvariantViolations(state),
    };
    return {state, report};
}

/**
 * Referential integrity of the persisted knowledge graph. These are structural errors only:
 * a locatable quote is not treated as proof, so "support" quality is deliberately not checked here.
 */
export function knowledgeInvariantViolations(state: KnowledgeState): KnowledgeInvariantViolation[] {
    const violations: KnowledgeInvariantViolation[] = [];
    const add = (code: string, entity: KnowledgeInvariantViolation["entity"], id: string, detail: string): void => {
        violations.push({code, entity, id, detail});
    };
    const projectIds = new Set(Object.keys(state.projects || {}));
    const evidenceById = state.evidence || {};
    const nodesById = state.nodes || {};
    for (const [attachmentId, projectId] of Object.entries(state.activeProjectByAttachment || {})) {
        if (!projectIds.has(projectId)) add("mapping-missing-project", "mapping", attachmentId, `文献映射指向不存在的项目 ${projectId}`);
    }
    for (const project of Object.values(state.projects || {})) {
        const seen = new Set<string>();
        for (const attachmentId of project.attachmentIds || []) {
            if (seen.has(attachmentId)) add("project-duplicate-attachment", "project", project.id, `文献 ${attachmentId} 重复加入项目`);
            seen.add(attachmentId);
        }
    }
    for (const evidence of Object.values(evidenceById)) {
        if (!projectIds.has(evidence.projectId)) add("evidence-missing-project", "evidence", evidence.id, `证据指向不存在的项目 ${evidence.projectId}`);
        if (!evidence.quote || !evidence.quote.trim()) add("evidence-empty-quote", "evidence", evidence.id, "证据没有原文摘录");
    }
    for (const node of Object.values(nodesById)) {
        if (!projectIds.has(node.projectId)) add("node-missing-project", "node", node.id, `节点指向不存在的项目 ${node.projectId}`);
        for (const evidenceId of node.evidenceIds || []) {
            const evidence = evidenceById[evidenceId];
            if (!evidence) add("node-dangling-evidence", "node", node.id, `引用了不存在的证据 ${evidenceId}`);
            else if (evidence.projectId !== node.projectId) add("node-cross-project-evidence", "node", node.id, `引用了其他项目的证据 ${evidenceId}`);
        }
        for (const block of node.contentBlocks || []) {
            if (block.sourceEvidenceId && !evidenceById[block.sourceEvidenceId]) {
                add("formula-dangling-source", "node", node.id, `公式引用了不存在的证据 ${block.sourceEvidenceId}`);
            }
        }
    }
    for (const edge of Object.values(state.edges || {})) {
        if (!projectIds.has(edge.projectId)) add("edge-missing-project", "edge", edge.id, `关系指向不存在的项目 ${edge.projectId}`);
        if (edge.fromId === edge.toId) add("edge-self-loop", "edge", edge.id, "关系的两端是同一个节点");
        for (const endpoint of [edge.fromId, edge.toId]) {
            const node = nodesById[endpoint];
            if (!node) add("edge-dangling-node", "edge", edge.id, `关系端点不存在 ${endpoint}`);
            else if (node.projectId !== edge.projectId) add("edge-cross-project-node", "edge", edge.id, `关系端点属于其他项目 ${endpoint}`);
        }
        for (const evidenceId of edge.evidenceIds || []) {
            const evidence = evidenceById[evidenceId];
            if (!evidence) add("edge-dangling-evidence", "edge", edge.id, `关系引用了不存在的证据 ${evidenceId}`);
            else if (evidence.projectId !== edge.projectId) add("edge-cross-project-evidence", "edge", edge.id, `关系引用了其他项目的证据 ${evidenceId}`);
        }
    }
    for (const link of Object.values(state.supportLinks || {})) {
        const node = nodesById[link.nodeId];
        const evidence = evidenceById[link.evidenceId];
        if (!node) add("support-missing-node", "support", link.id, `支持关系指向不存在的节点 ${link.nodeId}`);
        if (!evidence) add("support-missing-evidence", "support", link.id, `支持关系指向不存在的证据 ${link.evidenceId}`);
        if (node && evidence && node.projectId !== evidence.projectId) add("support-cross-project", "support", link.id, "支持关系跨越了项目边界");
        if (node && evidence && link.projectId !== node.projectId) add("support-project-mismatch", "support", link.id, "支持关系的项目与节点不一致");
        if (link.reviewState === "reviewed" && !link.rationale.trim()) add("support-reviewed-without-rationale", "support", link.id, "已审阅的支持关系缺少理由");
    }
    for (const candidate of Object.values(state.maintenanceCandidates || {})) {
        if (!projectIds.has(candidate.projectId)) add("candidate-missing-project", "candidate", candidate.id, "维护候选指向不存在的项目");
        for (const evidenceId of candidate.evidenceIds || []) {
            if (!evidenceById[evidenceId]) add("candidate-dangling-evidence", "candidate", candidate.id, `候选引用了不存在的证据 ${evidenceId}`);
        }
    }
    // Audit records may legitimately reference a deleted project: the event history must survive the
    // project itself. Structural violations for live entities are checked above.
    return violations;
}

/**
 * Legacy `grounded` means "a locatable excerpt exists". Keep that meaning explicit so callers do
 * not treat it as a reviewed semantic support judgement.
 */
export const LEGACY_GROUNDED_MEANING = "有原文摘录（可定位）；未代表已核验的语义支持";

export type KnowledgeEvidenceFreshness = "user" | "current" | "stale" | "unverified";

export interface KnowledgeFreshnessContext {
    /** Attachment fingerprints that are still current (mtime/fingerprint verified by the caller). */
    fingerprints?: Record<string, string>;
    /** Attachments the caller proved stale (for example a changed local file). */
    staleAttachmentIds?: string[];
    /** Evidence the caller proved invalid (page gone or the quote no longer exists on that page). */
    staleEvidenceIds?: string[];
}

/** Whether a PDF source can still be treated as evidence for the current file version. */
export function evidenceFreshness(state: KnowledgeState, evidence: KnowledgeEvidence,
    context: KnowledgeFreshnessContext = {}): KnowledgeEvidenceFreshness {
    if (evidence.origin !== "pdf") return "user";
    if (!evidence.attachmentId) return "unverified";
    if ((context.staleEvidenceIds || []).includes(evidence.id)) return "stale";
    const stale = new Set(context.staleAttachmentIds || []);
    if (stale.has(evidence.attachmentId)) return "stale";
    const project = state.projects[evidence.projectId];
    // Only treat a missing membership as stale when the project actually lists its PDFs; an empty
    // list can be legacy data, and mass-downgrading old projects would be worse than uncertain.
    if (project && project.attachmentIds.length && !project.attachmentIds.includes(evidence.attachmentId)) return "stale";
    const fingerprint = context.fingerprints?.[evidence.attachmentId];
    if (!fingerprint || !evidence.fingerprint) return "unverified";
    return fingerprint === evidence.fingerprint ? "current" : "stale";
}

export interface KnowledgeFreshnessAudit {
    staleEvidence: number;
    downgradedSupports: number;
    downgradedEdges: number;
    flaggedFormulas: number;
    retiredDanglingLinks: number;
}

/**
 * Downgrade what can no longer be trusted **without deleting sources or review history**:
 *
 * - reviewed support whose PDF source is stale becomes `unreviewed` (the old reviewed record is kept
 *   in the audit log's `before` payload);
 * - reviewed relations based on stale sources fall back to `candidate`;
 * - formulas whose source is stale are flagged `needsReview`;
 * - support links whose node or evidence disappeared are retired into the audit log (again, the
 *   review record is preserved as `before`), never silently discarded.
 *
 * Evidence, nodes, relations and the cited quotes themselves are never deleted by this function.
 */
export function downgradeStaleKnowledge(state: KnowledgeState, context: KnowledgeFreshnessContext = {},
    at = Date.now()): KnowledgeFreshnessAudit {
    const audit: KnowledgeFreshnessAudit = {
        staleEvidence: 0, downgradedSupports: 0, downgradedEdges: 0, flaggedFormulas: 0, retiredDanglingLinks: 0,
    };
    const batchId = id("kb");
    const staleEvidenceIds = new Set<string>();
    for (const evidence of Object.values(state.evidence)) {
        if (evidenceFreshness(state, evidence, context) === "stale") staleEvidenceIds.add(evidence.id);
    }
    audit.staleEvidence = staleEvidenceIds.size;
    const record = (change: Omit<KnowledgeChange, "id" | "at" | "batchId">): void => {
        state.changes.push({...change, id: id("kc"), at, batchId});
    };
    for (const link of Object.values(state.supportLinks)) {
        const node = state.nodes[link.nodeId];
        const evidence = state.evidence[link.evidenceId];
        if (!node || !evidence) {
            record({projectId: link.projectId, entity: "support", entityId: link.id, actor: "ai",
                before: clone(link), after: null, reason: "节点或证据已被移除，审阅记录保留在变更历史"});
            delete state.supportLinks[link.id];
            audit.retiredDanglingLinks += 1;
            continue;
        }
        if (link.reviewState === "reviewed" && staleEvidenceIds.has(link.evidenceId)) {
            const before = clone(link);
            const after: KnowledgeSupportLink = {...link, reviewState: "unreviewed", updatedAt: at};
            record({projectId: link.projectId, entity: "support", entityId: link.id, actor: "ai",
                before, after: clone(after), reason: "PDF 来源已变化，自动降为待复核"});
            Object.assign(link, after);
            audit.downgradedSupports += 1;
        }
    }
    for (const edge of Object.values(state.edges)) {
        if (edge.validation !== "reviewed") continue;
        if (!edge.evidenceIds.some(evidenceId => staleEvidenceIds.has(evidenceId))) continue;
        const before = clone(edge);
        const after: KnowledgeEdge = {...edge, validation: "candidate", updatedAt: at};
        record({projectId: edge.projectId, entity: "edge", entityId: edge.id, actor: "ai",
            before, after: clone(after), reason: "关系来源已变化，自动降为待复核"});
        Object.assign(edge, after);
        audit.downgradedEdges += 1;
    }
    for (const node of Object.values(state.nodes)) {
        const blocks = node.contentBlocks || [];
        if (!blocks.some(block => block.sourceEvidenceId && staleEvidenceIds.has(block.sourceEvidenceId) && !block.needsReview)) continue;
        const before = clone(node);
        node.contentBlocks = blocks.map(block => block.sourceEvidenceId && staleEvidenceIds.has(block.sourceEvidenceId)
            ? {...block, needsReview: true, updatedAt: at} : block);
        node.updatedAt = at;
        record({projectId: node.projectId, entity: "node", entityId: node.id, actor: "ai",
            before, after: clone(node), reason: "公式对应来源已变化，标为待复核"});
        audit.flaggedFormulas += 1;
    }
    return audit;
}

/** Old knowledge remains readable, but an old PDF quote is not retroactively judged supportive. */
export function supportAssessment(state: KnowledgeState, nodeId: string,
    evidenceUsable: (evidenceId: string) => boolean = () => true): "unreviewed" | "supported" | "refuted" | "mixed" {
    const links = Object.values(state.supportLinks || {}).filter(link => link.nodeId === nodeId
        && link.reviewState === "reviewed" && evidenceUsable(link.evidenceId));
    const supports = links.some(link => link.stance === "supports");
    const refutes = links.some(link => link.stance === "refutes");
    if (supports && refutes) return "mixed";
    if (supports) return "supported";
    if (refutes) return "refuted";
    return "unreviewed";
}

/** Only a user can approve the semantic relation between a claim and a source. */
export function reviewKnowledgeSupport(state: KnowledgeState, nodeId: string, evidenceId: string,
    stance: KnowledgeEvidenceStance, rationale = "", at = Date.now(), condition = ""): KnowledgeSupportLink | null {
    const node = state.nodes[nodeId];
    const evidence = state.evidence[evidenceId];
    if (!node || !evidence || node.projectId !== evidence.projectId || !node.evidenceIds.includes(evidenceId)
        || !["mentions", "supports", "refutes"].includes(stance)) return null;
    const prior = Object.values(state.supportLinks || {}).find(link => link.nodeId === nodeId && link.evidenceId === evidenceId);
    const reviewCondition = clean(condition).slice(0, 1000);
    const link: KnowledgeSupportLink = prior ? {...prior, stance, reviewState: "reviewed",
        rationale: clean(rationale).slice(0, 1000), condition: reviewCondition, reviewedBy: "user", updatedAt: at}
        : {id: id("ks"), projectId: node.projectId, nodeId, evidenceId, stance, reviewState: "reviewed",
            rationale: clean(rationale).slice(0, 1000), condition: reviewCondition, reviewedBy: "user", createdAt: at, updatedAt: at};
    state.supportLinks[link.id] = link;
    state.changes.push({id: id("kc"), projectId: node.projectId, entity: "support", entityId: link.id,
        actor: "user", before: prior ? clone(prior) : null, after: clone(link), reason: "人工核验论断与来源的关系", at});
    return link;
}

function syncNodeSupportLinks(state: KnowledgeState, nodeId: string, at = Date.now()): void {
    const node = state.nodes[nodeId];
    const validIds = new Set(node?.evidenceIds || []);
    for (const link of Object.values(state.supportLinks || {})) {
        if (link.nodeId === nodeId && !validIds.has(link.evidenceId)) delete state.supportLinks[link.id];
    }
    if (!node) return;
    for (const evidenceId of validIds) {
        if (Object.values(state.supportLinks || {}).some(link => link.nodeId === nodeId && link.evidenceId === evidenceId)) continue;
        const link: KnowledgeSupportLink = {id: id("ks"), projectId: node.projectId, nodeId, evidenceId,
            stance: "mentions", reviewState: "unreviewed", rationale: "", createdAt: at, updatedAt: at};
        state.supportLinks[link.id] = link;
    }
}

function id(prefix: string): string {
    const uuid = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    return `${prefix}-${uuid}`;
}

const clean = (value: string): string => String(value || "").replace(/\s+/g, " ").trim();
const key = (value: string): string => clean(value).toLocaleLowerCase();
/**
 * Distinguish "conditions were never assessed" (`undefined`) from "assessed as unconditional" (`""`).
 * Collapsing them would let a merge or revision silently erase a recorded boundary difference.
 */
const boundaryKey = (value?: string): string => value === undefined ? "\u0000unknown" : key(value);
const unique = (values: string[]): string[] => [...new Set(values.filter(Boolean))];
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export function createKnowledgeProject(state: KnowledgeState, name: string, description = "", at = Date.now()): KnowledgeProject {
    const project: KnowledgeProject = {
        id: id("kp"), name: clean(name) || "新研究项目", description: clean(description),
        attachmentIds: [], createdAt: at, updatedAt: at,
    };
    state.projects[project.id] = project;
    return project;
}

export function assignPdfToProject(state: KnowledgeState, projectId: string, attachmentId: string, at = Date.now()): boolean {
    const project = state.projects[projectId];
    if (!project || !attachmentId) return false;
    project.attachmentIds = unique([...(project.attachmentIds || []), attachmentId]);
    project.updatedAt = at;
    state.activeProjectByAttachment[attachmentId] = projectId;
    return true;
}

/** Detach a PDF from a project without deleting the file or historical evidence. */
export function removePdfFromProject(state: KnowledgeState, projectId: string, attachmentId: string, at = Date.now()): boolean {
    const project = state.projects[projectId];
    if (!project?.attachmentIds.includes(attachmentId)) return false;
    project.attachmentIds = project.attachmentIds.filter(id => id !== attachmentId);
    project.updatedAt = at;
    if (state.activeProjectByAttachment[attachmentId] === projectId) {
        const replacement = Object.values(state.projects).find(item => item.id !== projectId && item.attachmentIds.includes(attachmentId));
        if (replacement) state.activeProjectByAttachment[attachmentId] = replacement.id;
        else delete state.activeProjectByAttachment[attachmentId];
    }
    return true;
}

export function projectForPdf(state: KnowledgeState, attachmentId: string): KnowledgeProject | null {
    const preferred = state.projects[state.activeProjectByAttachment[attachmentId]];
    if (preferred?.attachmentIds?.includes(attachmentId)) return preferred;
    return Object.values(state.projects).find(project => project.attachmentIds?.includes(attachmentId)) || null;
}

/** PDF evidence must quote text actually found on its claimed page. */
export function verifiedPdfQuote(quote: string, pageText: string): string {
    const compact = (value: string) => String(value || "").normalize("NFKC").replace(/\s+/g, "").toLocaleLowerCase();
    const result = clean(quote).slice(0, 1200);
    if (compact(result).length < 12 || !compact(pageText).includes(compact(result))) return "";
    return result;
}

/** Legacy quotes without a recorded version remain visible but need manual revalidation. */
export function currentPdfEvidence(evidence: KnowledgeEvidence, fingerprints: Record<string, string>): boolean {
    if (evidence.origin !== "pdf") return true;
    return Boolean(evidence.attachmentId && evidence.fingerprint
        && fingerprints[evidence.attachmentId] === evidence.fingerprint);
}

export function recordEvidence(state: KnowledgeState, input: Omit<KnowledgeEvidence, "id" | "createdAt">, at = Date.now()): KnowledgeEvidence | null {
    const project = state.projects[input.projectId];
    if (!project) return null;
    const quote = clean(input.quote).slice(0, 1200);
    if (!quote) return null;
    if (input.origin === "pdf" && (!input.attachmentId || !project.attachmentIds.includes(input.attachmentId) || !Number.isInteger(input.page) || input.page < 1)) return null;
    if (input.origin !== "pdf" && (!input.threadId || !input.messageId)) return null;
    const existing = Object.values(state.evidence).find(item => item.projectId === input.projectId
        && item.origin === input.origin && item.attachmentId === input.attachmentId
        && item.page === input.page && item.messageId === input.messageId
        && (input.origin !== "pdf" || item.fingerprint === input.fingerprint)
        && key(item.quote) === key(quote));
    if (existing) return existing;
    const evidence: KnowledgeEvidence = {id: id("ke"), ...input, quote, createdAt: at};
    state.evidence[evidence.id] = evidence;
    return evidence;
}

/** Reading events belong only to the explicitly active project, even if a PDF has multiple memberships. */
export function recordProjectReadingEvidence(
    state: KnowledgeState, projectId: string, attachmentId: string, page: number,
    quote: string, fingerprint: string, at = Date.now(),
): KnowledgeEvidence | null {
    if (!projectId || !fingerprint || !state.projects[projectId]?.attachmentIds.includes(attachmentId)) return null;
    return recordEvidence(state, {projectId, origin: "pdf", attachmentId, page, quote, fingerprint}, at);
}

export interface NodeProposal {
    projectId: string;
    kind: KnowledgeKind;
    title: string;
    body: string;
    researchQuestion?: string;
    conditions?: string;
    evidenceIds: string[];
    actor: "ai" | "user";
    reason: string;
}

/** Exact-title reconciliation is intentionally conservative: semantic merging requires user review. */
export function upsertKnowledgeNode(state: KnowledgeState, proposal: NodeProposal, at = Date.now()): KnowledgeNode | null {
    if (!state.projects[proposal.projectId]) return null;
    const title = clean(proposal.title).slice(0, 160);
    const body = clean(proposal.body).slice(0, 4000);
    const conditions = proposal.conditions === undefined ? undefined : clean(proposal.conditions).slice(0, 1000);
    if (!title || !body) return null;
    const evidenceIds = unique(proposal.evidenceIds || []).filter(evidenceId => state.evidence[evidenceId]?.projectId === proposal.projectId);
    if (!evidenceIds.length) return null;
    const prior = Object.values(state.nodes).find(node => node.projectId === proposal.projectId
        && node.kind === proposal.kind && key(node.title) === key(title)
        && boundaryKey(node.conditions) === boundaryKey(proposal.conditions));
    // A superseded node was intentionally retired (often by a manual merge). Repeated AI
    // extraction must not silently revive it or attach fresh relationships to the old identity.
    if (prior?.status === "superseded" && proposal.actor === "ai") return null;
    // A locked claim is a user decision: AI may not append evidence or rewrite it.
    if (prior?.locked && proposal.actor === "ai") return prior;
    const before = prior ? clone(prior) : null;
    const nextEvidence = prior ? unique([...prior.evidenceIds, ...evidenceIds]) : evidenceIds;
    // A later dialogue turn may add context to an already sourced claim. Its new evidence alone
    // cannot demote the claim while the original PDF evidence remains attached.
    const status: KnowledgeStatus = nextEvidence.some(evidenceId => state.evidence[evidenceId]?.origin === "pdf")
        && proposal.kind !== "idea" && proposal.kind !== "hypothesis" ? "grounded" : "provisional";
    // A new model wording must not silently replace an existing research claim.
    // Proposed revisions are reviewed separately by the maintenance queue.
    const nextBody = !prior ? body : proposal.actor === "ai" ? prior.body : body;
    const nextStatus = prior?.locked && proposal.actor === "ai" || prior?.status === "contested" ? prior.status : status;
    if (prior && prior.body === nextBody && prior.status === nextStatus
        && JSON.stringify(prior.evidenceIds) === JSON.stringify(nextEvidence)) return prior;
    const node: KnowledgeNode = prior ? {
        ...prior, body: nextBody, evidenceIds: nextEvidence, status: nextStatus, updatedAt: at,
    } : {
        id: id("kn"), projectId: proposal.projectId, kind: proposal.kind, title, body,
        ...(proposal.researchQuestion ? {researchQuestion: clean(proposal.researchQuestion).slice(0, 120)} : {}),
        ...(conditions !== undefined ? {conditions} : {}),
        status, evidenceIds, locked: false, createdBy: proposal.actor, createdAt: at, updatedAt: at,
    };
    state.nodes[node.id] = node;
    syncNodeSupportLinks(state, node.id, at);
    state.changes.push({id: id("kc"), projectId: proposal.projectId, entity: "node", entityId: node.id,
        actor: proposal.actor, before, after: clone(node), reason: clean(proposal.reason), at});
    return node;
}

/** New AI identities stay outside the graph and retrieval until explicitly accepted. */
export function queueNewKnowledgeCandidate(state: KnowledgeState, input: {
    projectId: string; proposedKind: KnowledgeKind; proposedTitle: string; proposedBody: string;
    proposedConditions?: string; proposedResearchQuestion?: string; evidenceIds: string[]; rationale?: string;
}, at = Date.now()): KnowledgeMaintenanceCandidate | null {
    if (!state.projects[input.projectId]) return null;
    const proposedTitle = clean(input.proposedTitle).slice(0, 160);
    const proposedBody = clean(input.proposedBody).slice(0, 4000);
    const proposedConditions = input.proposedConditions === undefined ? undefined : clean(input.proposedConditions).slice(0, 1000);
    const evidenceIds = unique(input.evidenceIds).filter(eid => state.evidence[eid]?.projectId === input.projectId);
    if (!proposedTitle || !proposedBody || !evidenceIds.length) return null;
    const same = (item: KnowledgeMaintenanceCandidate) => item.projectId === input.projectId
        && !item.targetNodeId && item.operation === "create_candidate" && item.proposedKind === input.proposedKind
        && key(item.proposedTitle) === key(proposedTitle) && key(item.proposedBody) === key(proposedBody)
        && boundaryKey(item.proposedConditions) === boundaryKey(proposedConditions);
    if (Object.values(state.maintenanceCandidates || {}).some(item => same(item) && item.status === "dismissed")) return null;
    const prior = Object.values(state.maintenanceCandidates || {}).find(item => same(item) && item.status === "pending");
    if (prior) return prior;
    const candidate: KnowledgeMaintenanceCandidate = {
        id: id("km"), projectId: input.projectId, targetNodeId: "", proposedKind: input.proposedKind,
        proposedTitle, proposedBody, ...(proposedConditions !== undefined ? {proposedConditions} : {}),
        ...(input.proposedResearchQuestion ? {proposedResearchQuestion: clean(input.proposedResearchQuestion).slice(0, 120)} : {}),
        operation: "create_candidate", ...(input.rationale ? {rationale: clean(input.rationale).slice(0, 1000)} : {}),
        evidenceIds, status: "pending", createdAt: at, updatedAt: at,
    };
    state.maintenanceCandidates[candidate.id] = candidate;
    state.changes.push({id: id("kc"), projectId: input.projectId, entity: "candidate", entityId: candidate.id,
        actor: "ai", before: null, after: clone(candidate), reason: "新知识身份待人工审阅", at});
    return candidate;
}

export function queueKnowledgeMaintenanceCandidate(state: KnowledgeState, input: {
    projectId: string; targetNodeId: string; proposedKind: KnowledgeKind; proposedTitle: string;
    proposedBody: string; proposedConditions?: string; evidenceIds: string[];
    operation?: KnowledgeMaintenanceOperation; stance?: KnowledgeEvidenceStance | "unclear";
    rationale?: string; uncertainty?: "low" | "medium" | "high";
}, at = Date.now()): KnowledgeMaintenanceCandidate | null {
    const target = state.nodes[input.targetNodeId];
    if (!target || target.projectId !== input.projectId || target.status === "superseded"
        || target.kind !== input.proposedKind) return null;
    const operation: KnowledgeMaintenanceOperation = input.operation || "revise_assertion";
    const operations: KnowledgeMaintenanceOperation[] = ["attach_source", "revise_assertion", "refine_condition", "record_dispute", "create_candidate"];
    if (!operations.includes(operation)) return null;
    // A condition refinement must state the new boundary; a dispute must state its stance.
    if (operation === "refine_condition" && input.proposedConditions === undefined) return null;
    const stance = operation === "record_dispute"
        ? (input.stance === "supports" || input.stance === "refutes" || input.stance === "mentions" ? input.stance : "unclear")
        : undefined;
    const proposedTitle = clean(input.proposedTitle).slice(0, 160);
    const proposedBody = clean(input.proposedBody).slice(0, 4000);
    // Omission means "not assessed", not "remove the old boundary". A deliberate empty
    // string remains possible for a user-reviewed proposal and stays distinguishable from omission.
    const proposedConditions = input.proposedConditions === undefined
        ? (target.conditions === undefined ? undefined : clean(target.conditions).slice(0, 1000))
        : clean(input.proposedConditions).slice(0, 1000);
    const evidenceIds = unique(input.evidenceIds).filter(id => state.evidence[id]?.projectId === input.projectId);
    if (!proposedTitle || !proposedBody || !evidenceIds.length) return null;
    if (operation !== "record_dispute" && key(proposedTitle) === key(target.title) && key(proposedBody) === key(target.body)
        && boundaryKey(proposedConditions) === boundaryKey(target.conditions)) return null;
    // A dismissal is a durable decision about this exact proposed wording. New source passages
    // must not repeatedly re-open it; a substantively different proposal can still be reviewed.
    const dismissed = Object.values(state.maintenanceCandidates || {}).some(item => item.projectId === input.projectId
        && item.targetNodeId === target.id
        && item.proposedKind === input.proposedKind && item.status === "dismissed"
        && (item.operation || "revise_assertion") === operation
        && key(item.proposedTitle) === key(proposedTitle) && key(item.proposedBody) === key(proposedBody)
        && boundaryKey(item.proposedConditions) === boundaryKey(proposedConditions));
    if (dismissed) return null;
    const prior = Object.values(state.maintenanceCandidates || {}).find(item => item.projectId === input.projectId
        && item.targetNodeId === target.id && item.targetRevisionAt === target.updatedAt
        && item.proposedKind === input.proposedKind
        && (item.operation || "revise_assertion") === operation
        && key(item.proposedTitle) === key(proposedTitle) && key(item.proposedBody) === key(proposedBody)
        && boundaryKey(item.proposedConditions) === boundaryKey(proposedConditions)
        && JSON.stringify(item.evidenceIds) === JSON.stringify(evidenceIds));
    if (prior) return prior;
    const candidate: KnowledgeMaintenanceCandidate = {id: id("km"), projectId: input.projectId,
        targetNodeId: target.id, targetRevisionAt: target.updatedAt,
        proposedKind: input.proposedKind, proposedTitle, proposedBody, proposedConditions,
        operation,
        ...(stance ? {stance} : {}),
        ...(input.rationale ? {rationale: clean(input.rationale).slice(0, 1000)} : {}),
        ...(input.uncertainty === "low" || input.uncertainty === "medium" || input.uncertainty === "high"
            ? {uncertainty: input.uncertainty} : {}),
        evidenceIds, status: "pending", createdAt: at, updatedAt: at};
    state.maintenanceCandidates[candidate.id] = candidate;
    state.changes.push({id: id("kc"), projectId: input.projectId, entity: "candidate", entityId: candidate.id,
        actor: "ai", before: null, after: clone(candidate),
        reason: operation === "record_dispute" ? "发现与已有认识存在分歧，等待人工判断"
            : operation === "refine_condition" ? "发现已有认识的适用条件需要细化，等待人工判断"
            : "发现可能需要修订或合并的已有认识", at});
    return candidate;
}

export function decideKnowledgeMaintenanceCandidate(state: KnowledgeState, candidateId: string,
    decision: "accept" | "separate" | "dismiss", at = Date.now()): boolean {
    const candidate = state.maintenanceCandidates?.[candidateId];
    if (candidate && candidate.status === "pending" && candidate.operation === "create_candidate" && !candidate.targetNodeId) {
        if (decision === "separate") return false;
        const batchId = id("kb");
        if (decision === "accept") {
            const evidenceIds = unique(candidate.evidenceIds).filter(eid => state.evidence[eid]?.projectId === candidate.projectId);
            if (!evidenceIds.length) return false;
            // The user may have created/accepted the same identity while this proposal was pending.
            // Re-open identity review instead of publishing a duplicate from a stale proposal.
            if (Object.values(state.nodes).some(node => node.projectId === candidate.projectId
                && node.status !== "superseded" && node.kind === candidate.proposedKind
                && key(node.title) === key(candidate.proposedTitle)
                && boundaryKey(node.conditions) === boundaryKey(candidate.proposedConditions))) return false;
            const status: KnowledgeStatus = evidenceIds.some(eid => state.evidence[eid]?.origin === "pdf")
                && candidate.proposedKind !== "idea" && candidate.proposedKind !== "hypothesis" ? "grounded" : "provisional";
            const node: KnowledgeNode = {id: id("kn"), projectId: candidate.projectId, kind: candidate.proposedKind,
                title: candidate.proposedTitle, body: candidate.proposedBody,
                ...(candidate.proposedResearchQuestion ? {researchQuestion: candidate.proposedResearchQuestion} : {}),
                ...(candidate.proposedConditions !== undefined ? {conditions: candidate.proposedConditions} : {}),
                status, evidenceIds, locked: false, createdBy: "user", createdAt: at, updatedAt: at};
            state.nodes[node.id] = node;
            syncNodeSupportLinks(state, node.id, at);
            state.changes.push({id: id("kc"), projectId: candidate.projectId, entity: "node", entityId: node.id,
                actor: "user", before: null, after: clone(node), reason: "人工接受新知识身份；来源语义仍待审阅", at, batchId});
        }
        const before = clone(candidate);
        candidate.status = decision === "accept" ? "accepted" : "dismissed";
        candidate.updatedAt = at;
        state.changes.push({id: id("kc"), projectId: candidate.projectId, entity: "candidate", entityId: candidate.id,
            actor: "user", before, after: clone(candidate), reason: decision === "accept" ? "接受新知识候选" : "忽略新知识候选", at, batchId});
        return true;
    }
    const target = candidate && state.nodes[candidate.targetNodeId];
    if (!candidate || candidate.status !== "pending" || !target || target.projectId !== candidate.projectId
        || target.status === "superseded" || candidate.targetRevisionAt !== undefined
            && target.updatedAt !== candidate.targetRevisionAt) return false;
    const batchId = id("kb");
    const operation: KnowledgeMaintenanceOperation = candidate.operation || "revise_assertion";
    if (decision === "accept") {
        const before = clone(target);
        if (operation === "record_dispute") {
            // Recording a dispute never rewrites the claim: it marks disagreement, attaches the
            // disputed source and keeps the user's review reason on each support link.
            target.evidenceIds = unique([...target.evidenceIds, ...candidate.evidenceIds]);
            target.status = "contested";
            target.updatedAt = at;
            syncNodeSupportLinks(state, target.id, at);
            const stance: KnowledgeEvidenceStance = candidate.stance === "supports" ? "supports"
                : candidate.stance === "mentions" ? "mentions" : "refutes";
            for (const evidenceId of candidate.evidenceIds) {
                const link = reviewKnowledgeSupport(state, target.id, evidenceId, stance,
                    candidate.rationale || "人工确认存在分歧", at);
                const supportChange = link ? state.changes[state.changes.length - 1] : null;
                if (supportChange && supportChange.entity === "support" && supportChange.entityId === link!.id) {
                    supportChange.batchId = batchId;
                }
            }
            state.changes.push({id: id("kc"), projectId: target.projectId, entity: "node", entityId: target.id,
                actor: "user", before, after: clone(target), reason: "人工确认存在分歧，主张标为有争议", at, batchId});
        } else if (operation === "refine_condition") {
            if (candidate.proposedConditions === undefined) return false;
            if (key(candidate.proposedBody) !== key(target.body)) target.body = candidate.proposedBody;
            target.conditions = candidate.proposedConditions;
            if (target.contentBlocks?.length) {
                target.contentBlocks = target.contentBlocks.map(block => ({...block, needsReview: true}));
            }
            target.evidenceIds = unique([...target.evidenceIds, ...candidate.evidenceIds]);
            target.updatedAt = at;
            syncNodeSupportLinks(state, target.id, at);
            state.changes.push({id: id("kc"), projectId: target.projectId, entity: "node", entityId: target.id,
                actor: "user", before, after: clone(target), reason: "人工接受条件细化候选", at, batchId});
        } else {
            if ((key(target.body) !== key(candidate.proposedBody)
                || boundaryKey(target.conditions) !== boundaryKey(candidate.proposedConditions)) && target.contentBlocks?.length) {
                target.contentBlocks = target.contentBlocks.map(block => ({...block, needsReview: true}));
            }
            target.body = candidate.proposedBody;
            // An unassessed proposal must not erase an existing boundary; an explicit value replaces it.
            if (candidate.proposedConditions !== undefined) target.conditions = candidate.proposedConditions;
            target.evidenceIds = unique([...target.evidenceIds, ...candidate.evidenceIds]);
            if (key(candidate.proposedTitle) !== key(target.title)) {
                target.aliases = unique([...(target.aliases || []), candidate.proposedTitle]);
            }
            target.updatedAt = at;
            syncNodeSupportLinks(state, target.id, at);
            state.changes.push({id: id("kc"), projectId: target.projectId, entity: "node", entityId: target.id,
                actor: "user", before, after: clone(target), reason: "人工接受知识修订候选", at, batchId});
        }
    } else if (decision === "separate") {
        // A different experimental boundary can coexist with the original claim. Do not route
        // this through exact-title upsert, which would collapse a same-title parallel claim.
        const evidenceIds = unique(candidate.evidenceIds).filter(id => state.evidence[id]?.projectId === candidate.projectId);
        if (!evidenceIds.length) return false;
        const status: KnowledgeStatus = evidenceIds.some(evidenceId => state.evidence[evidenceId]?.origin === "pdf")
            && candidate.proposedKind !== "idea" && candidate.proposedKind !== "hypothesis" ? "grounded" : "provisional";
        const separate: KnowledgeNode = {id: id("kn"), projectId: candidate.projectId,
            kind: candidate.proposedKind, title: candidate.proposedTitle, body: candidate.proposedBody,
            ...(candidate.proposedConditions !== undefined ? {conditions: candidate.proposedConditions} : {}),
            evidenceIds, status, locked: false,
            createdBy: "user", createdAt: at, updatedAt: at};
        state.nodes[separate.id] = separate;
        syncNodeSupportLinks(state, separate.id, at);
        state.changes.push({id: id("kc"), projectId: separate.projectId, entity: "node", entityId: separate.id,
            actor: "user", before: null, after: clone(separate), reason: "人工保留条件不同的独立主张", at, batchId});
        // Make the coexistence explicit: which condition the two claims conflict/agree under.
        const conflict = operation === "record_dispute" || candidate.stance === "refutes";
        const relation: KnowledgeRelation = conflict ? "contradicts" : "similar";
        const beforeEdgeChanges = state.changes.length;
        const link = upsertKnowledgeEdge(state, {projectId: candidate.projectId, fromId: target.id, toId: separate.id,
            relation, condition: candidate.proposedConditions || candidate.rationale || "",
            evidenceIds, actor: "user",
            reason: conflict ? "记录不同条件下的相反结论" : "记录条件并存的相近主张"}, at);
        // Include the relation and any status change it caused in the same undoable batch.
        for (const change of state.changes.slice(beforeEdgeChanges)) change.batchId = batchId;
        if (link) {
            const edgeChange = state.changes.slice(beforeEdgeChanges)
                .find(change => change.entity === "edge" && change.entityId === link.id);
            if (edgeChange) edgeChange.batchId = batchId;
        }
        const decisionId = id("kd");
        state.decisions[decisionId] = {id: decisionId, projectId: candidate.projectId, kind: "coexist-conflict",
            subjectNodeId: target.id, counterpartNodeId: separate.id,
            ...(candidate.proposedConditions !== undefined ? {condition: candidate.proposedConditions} : {}),
            note: relation, createdAt: at};
        state.changes.push({id: id("kc"), projectId: candidate.projectId, entity: "decision", entityId: decisionId,
            actor: "user", before: null, after: clone(state.decisions[decisionId]),
            reason: conflict ? "记录条件并存/冲突决定" : "记录条件并存决定", at, batchId});
    }
    const beforeCandidate = clone(candidate);
    candidate.status = decision === "accept" ? "accepted" : decision === "separate" ? "separate" : "dismissed";
    candidate.updatedAt = at;
    if (decision === "dismiss") {
        // Remember the refusal so later maintenance respects the user's identity decision.
        const decisionId = id("kd");
        state.decisions[decisionId] = {id: decisionId, projectId: candidate.projectId, kind: "revision-refused",
            subjectNodeId: target.id, fromTitle: candidate.proposedTitle, note: operation,
            ...(candidate.proposedConditions !== undefined ? {condition: candidate.proposedConditions} : {}),
            createdAt: at};
        state.changes.push({id: id("kc"), projectId: candidate.projectId, entity: "decision", entityId: decisionId,
            actor: "user", before: null, after: clone(state.decisions[decisionId]),
            reason: "记录用户拒绝修订决定", at, batchId});
    }
    state.changes.push({id: id("kc"), projectId: candidate.projectId, entity: "candidate", entityId: candidate.id,
        actor: "user", before: beforeCandidate, after: clone(candidate),
        reason: decision === "accept" ? "接受知识修订候选" : decision === "separate" ? "保留为独立主张" : "忽略知识修订候选", at, batchId});
    return true;
}

export interface EdgeProposal {
    projectId: string;
    fromId: string;
    toId: string;
    relation: KnowledgeRelation;
    condition?: string;
    evidenceIds: string[];
    actor: "ai" | "user";
    reason: string;
    provenance?: "direct" | "cross-source-synthesis";
}

export function upsertKnowledgeEdge(state: KnowledgeState, proposal: EdgeProposal, at = Date.now()): KnowledgeEdge | null {
    const from = state.nodes[proposal.fromId];
    const to = state.nodes[proposal.toId];
    if (!from || !to || from.id === to.id || from.projectId !== proposal.projectId || to.projectId !== proposal.projectId) return null;
    if (from.status === "superseded" || to.status === "superseded") return null;
    const evidenceIds = unique(proposal.evidenceIds || []).filter(evidenceId => state.evidence[evidenceId]?.projectId === proposal.projectId);
    if (!evidenceIds.length) return null;
    const prior = Object.values(state.edges).find(edge => edge.projectId === proposal.projectId
        && edge.fromId === from.id && edge.toId === to.id && edge.relation === proposal.relation);
    // An AI suggestion cannot silently extend a reviewed judgement or change its evidence basis.
    if (prior && proposal.actor === "ai" && (prior.validation === "reviewed"
        || proposal.provenance && prior.provenance && proposal.provenance !== prior.provenance)) return prior;
    const before = prior ? clone(prior) : null;
    const nextEvidence = prior ? unique([...prior.evidenceIds, ...evidenceIds]) : evidenceIds;
    if (prior && JSON.stringify(prior.evidenceIds) === JSON.stringify(nextEvidence)) return prior;
    const edge: KnowledgeEdge = prior ? {
        ...prior, evidenceIds: nextEvidence, updatedAt: at,
    } : {
        id: id("kr"), projectId: proposal.projectId, fromId: from.id, toId: to.id,
        relation: proposal.relation, condition: clean(proposal.condition || "").slice(0, 500),
        evidenceIds, validation: proposal.actor === "ai" ? "candidate" : "user-asserted",
        ...(proposal.provenance ? {provenance: proposal.provenance} : {}),
        createdBy: proposal.actor, createdAt: at, updatedAt: at,
    };
    state.edges[edge.id] = edge;
    state.changes.push({id: id("kc"), projectId: proposal.projectId, entity: "edge", entityId: edge.id,
        actor: proposal.actor, before, after: clone(edge), reason: clean(proposal.reason), at});
    // An AI-generated disagreement is a review candidate, not a confirmed conflict.
    if (proposal.relation === "contradicts" && proposal.actor === "user") {
        for (const nodeId of [from.id, to.id]) {
            const node = state.nodes[nodeId];
            if (node.status === "contested") continue;
            const previous = clone(node);
            node.status = "contested";
            node.updatedAt = at;
            state.changes.push({id: id("kc"), projectId: proposal.projectId, entity: "node", entityId: nodeId,
                actor: proposal.actor, before: previous, after: clone(node), reason: "出现相反依据或判断", at});
        }
    }
    return edge;
}

export function reviewKnowledgeEdge(state: KnowledgeState, edgeId: string, rationale: string, at = Date.now(),
    condition?: string): KnowledgeEdge | null {
    const edge = state.edges[edgeId];
    const reviewNote = clean(rationale).slice(0, 1000);
    if (!edge || reviewNote.length < 8) return null;
    const nextCondition = condition === undefined ? edge.condition : clean(condition).slice(0, 1000);
    if (edge.validation === "reviewed" && edge.reviewNote === reviewNote && edge.condition === nextCondition) return edge;
    const before = clone(edge);
    const updated: KnowledgeEdge = {...edge, validation: "reviewed", reviewNote, condition: nextCondition, updatedAt: at};
    state.edges[edgeId] = updated;
    state.changes.push({id: id("kc"), projectId: edge.projectId, entity: "edge", entityId: edge.id,
        actor: "user", before, after: clone(updated), reason: "人工确认关系", at});
    if (edge.relation === "contradicts") {
        for (const nodeId of [edge.fromId, edge.toId]) {
            const node = state.nodes[nodeId];
            if (!node || node.locked || node.status === "contested") continue;
            const previous = clone(node);
            node.status = "contested";
            node.updatedAt = at;
            state.changes.push({id: id("kc"), projectId: edge.projectId, entity: "node", entityId: nodeId,
                actor: "user", before: previous, after: clone(node), reason: "人工确认相反关系", at});
        }
    }
    return updated;
}

export function removeKnowledgeEdge(state: KnowledgeState, edgeId: string, at = Date.now()): boolean {
    const edge = state.edges[edgeId];
    if (!edge) return false;
    delete state.edges[edgeId];
    state.changes.push({id: id("kc"), projectId: edge.projectId, entity: "edge", entityId: edgeId,
        actor: "user", before: clone(edge), after: null, reason: "用户删除关系", at});
    return true;
}

export function editKnowledgeNode(
    state: KnowledgeState, nodeId: string,
    patch: Partial<Pick<KnowledgeNode, "title" | "body" | "researchQuestion" | "conditions" | "status" | "locked">>,
    reason = "用户编辑", at = Date.now(),
): KnowledgeNode | null {
    const prior = state.nodes[nodeId];
    if (!prior) return null;
    const before = clone(prior);
    const title = patch.title === undefined ? prior.title : clean(patch.title).slice(0, 160);
    const body = patch.body === undefined ? prior.body : clean(patch.body).slice(0, 4000);
    const conditions = patch.conditions === undefined ? prior.conditions || "" : clean(patch.conditions).slice(0, 1000);
    if (!title || !body) return null;
    const allowed: KnowledgeStatus[] = ["provisional", "grounded", "contested", "superseded"];
    const status = patch.status && allowed.includes(patch.status) ? patch.status : prior.status;
    const contentBlocks = (body !== prior.body || conditions !== (prior.conditions || "")) && prior.contentBlocks?.length
        ? prior.contentBlocks.map(block => ({...block, needsReview: true})) : prior.contentBlocks;
    const researchQuestion = patch.researchQuestion === undefined ? prior.researchQuestion : clean(patch.researchQuestion).slice(0, 120);
    const updated = {...prior, title, body, ...(researchQuestion ? {researchQuestion} : {researchQuestion: undefined}),
        conditions, contentBlocks, status, locked: patch.locked ?? prior.locked, updatedAt: at};
    state.nodes[nodeId] = updated;
    if (key(title) !== key(prior.title)) {
        // Remember the corrected term so later maintenance can use it and stop proposing the old one.
        const decisionId = id("kd");
        state.decisions[decisionId] = {id: decisionId, projectId: prior.projectId, kind: "term-corrected",
            subjectNodeId: nodeId, fromTitle: prior.title, toTitle: title, note: clean(reason).slice(0, 200), createdAt: at};
        state.changes.push({id: id("kc"), projectId: prior.projectId, entity: "decision", entityId: decisionId,
            actor: "user", before: null, after: clone(state.decisions[decisionId]),
            reason: "记录用户术语纠正决定", at});
    }
    state.changes.push({id: id("kc"), projectId: prior.projectId, entity: "node", entityId: nodeId,
        actor: "user", before, after: clone(updated), reason: clean(reason), at});
    return updated;
}

export function addKnowledgeFormula(state: KnowledgeState, nodeId: string, input: {
    latex: string; variables?: string; units?: string; conditions?: string; sourceEvidenceId?: string;
}, at = Date.now()): KnowledgeContentBlock | null {
    const node = state.nodes[nodeId];
    const latex = clean(input.latex).slice(0, 2000);
    if (!node || !latex || node.status === "superseded") return null;
    const source = input.sourceEvidenceId ? state.evidence[input.sourceEvidenceId] : null;
    if (input.sourceEvidenceId && (!source || source.projectId !== node.projectId
        || source.origin !== "pdf" || !node.evidenceIds.includes(source.id))) return null;
    const before = clone(node);
    const block: KnowledgeContentBlock = {id: id("kf"), kind: "formula", latex,
        variables: clean(input.variables || "").slice(0, 1000),
        ...(clean(input.units || "") ? {units: clean(input.units).slice(0, 200)} : {}),
        conditions: clean(input.conditions || "").slice(0, 1000),
        ...(source ? {sourceEvidenceId: source.id} : {}),
        provenance: "user-transcribed", verification: "user-transcribed", createdAt: at, updatedAt: at};
    node.contentBlocks = [...(node.contentBlocks || []), block];
    node.updatedAt = at;
    state.changes.push({id: id("kc"), projectId: node.projectId, entity: "node", entityId: node.id,
        actor: "user", before, after: clone(node), reason: "人工补充公式与适用条件", at});
    return block;
}

export function editKnowledgeFormula(state: KnowledgeState, nodeId: string, blockId: string, input: {
    latex: string; variables?: string; units?: string; conditions?: string; sourceEvidenceId?: string;
}, at = Date.now()): KnowledgeContentBlock | null {
    const node = state.nodes[nodeId];
    const block = node?.contentBlocks?.find(item => item.id === blockId && item.kind === "formula");
    const latex = clean(input.latex).slice(0, 2000);
    if (!node || !block || !latex) return null;
    const source = input.sourceEvidenceId ? state.evidence[input.sourceEvidenceId] : null;
    if (input.sourceEvidenceId && (!source || source.projectId !== node.projectId
        || source.origin !== "pdf" || !node.evidenceIds.includes(source.id))) return null;
    const updated: KnowledgeContentBlock = {...block, latex,
        variables: clean(input.variables || "").slice(0, 1000),
        ...(clean(input.units || "") ? {units: clean(input.units).slice(0, 200)} : {units: undefined}),
        conditions: clean(input.conditions || "").slice(0, 1000),
        ...(source ? {sourceEvidenceId: source.id} : {sourceEvidenceId: undefined}),
        // Editing the formula text/source invalidates any earlier "source-verified" claim.
        provenance: "user-transcribed", verification: "user-transcribed", verifiedAt: undefined,
        needsReview: false, updatedAt: at};
    if (block.latex === updated.latex && block.variables === updated.variables
        && block.units === updated.units && block.conditions === updated.conditions
        && block.sourceEvidenceId === updated.sourceEvidenceId
        && block.verification === updated.verification && !block.needsReview) return null;
    const before = clone(node);
    node.contentBlocks = node.contentBlocks!.map(item => item.id === blockId ? updated : item);
    node.updatedAt = at;
    state.changes.push({id: id("kc"), projectId: node.projectId, entity: "node", entityId: node.id,
        actor: "user", before, after: clone(node), reason: "人工修订公式与适用条件", at});
    return updated;
}

/**
 * Only an explicit human check may mark a formula as matching the located PDF passage. A formula
 * without a located source stays "user-transcribed"; model knowledge can never become a verified
 * original equation by claiming it.
 */
export function verifyKnowledgeFormula(state: KnowledgeState, nodeId: string, blockId: string,
    at = Date.now()): KnowledgeContentBlock | null {
    const node = state.nodes[nodeId];
    const block = node?.contentBlocks?.find(item => item.id === blockId && item.kind === "formula");
    const evidence = block?.sourceEvidenceId ? state.evidence[block.sourceEvidenceId] : null;
    if (!node || !block || !evidence || evidence.origin !== "pdf" || evidence.projectId !== node.projectId
        || !node.evidenceIds.includes(evidence.id)) return null;
    if (block.verification === "source-verified" && !block.needsReview) return block;
    const before = clone(node);
    const updated: KnowledgeContentBlock = {...block, verification: "source-verified", verifiedAt: at,
        needsReview: false, updatedAt: at};
    node.contentBlocks = node.contentBlocks!.map(item => item.id === blockId ? updated : item);
    node.updatedAt = at;
    state.changes.push({id: id("kc"), projectId: node.projectId, entity: "node", entityId: node.id,
        actor: "user", before, after: clone(node), reason: "人工核验公式与原文摘录", at});
    return updated;
}

export function removeKnowledgeFormula(state: KnowledgeState, nodeId: string, blockId: string, at = Date.now()): boolean {
    const node = state.nodes[nodeId];
    if (!node?.contentBlocks?.some(block => block.id === blockId)) return false;
    const before = clone(node);
    node.contentBlocks = node.contentBlocks.filter(block => block.id !== blockId);
    node.updatedAt = at;
    state.changes.push({id: id("kc"), projectId: node.projectId, entity: "node", entityId: node.id,
        actor: "user", before, after: clone(node), reason: "移除人工整理的公式", at});
    return true;
}

export function editKnowledgeEdge(
    state: KnowledgeState, edgeId: string,
    patch: Partial<Pick<KnowledgeEdge, "relation" | "condition">>,
    reason = "用户编辑关系", at = Date.now(),
): KnowledgeEdge | null {
    const prior = state.edges[edgeId];
    if (!prior) return null;
    const before = clone(prior);
    const condition = patch.condition === undefined ? prior.condition : clean(patch.condition).slice(0, 500);
    const relation = patch.relation || prior.relation;
    if (condition === prior.condition && relation === prior.relation) return prior;
    let evidenceIds = prior.evidenceIds;
    if (patch.condition !== undefined && condition !== prior.condition) {
        // Preserve old evidence in the audit registry, but do not present the previous manual
        // condition as the current relation's supporting note after a user correction.
        evidenceIds = prior.evidenceIds.filter(id => {
            const evidence = state.evidence[id];
            return !(evidence?.origin === "user" && key(evidence.quote) === key(prior.condition));
        });
        if (condition) {
            const note = recordEvidence(state, {projectId: prior.projectId, origin: "user", threadId: "manual",
                messageId: id("manual"), quote: condition}, at);
            if (note) evidenceIds = unique([...evidenceIds, note.id]);
        }
    }
    if (!evidenceIds.length) return null;
    const updated = {...prior, relation, condition, evidenceIds, updatedAt: at};
    state.edges[edgeId] = updated;
    state.changes.push({id: id("kc"), projectId: prior.projectId, entity: "edge", entityId: edgeId,
        actor: "user", before, after: clone(updated), reason: clean(reason), at});
    return updated;
}

/** Consolidate a user-confirmed duplicate without discarding the source or its evidence. */
export interface CoexistingClaim {
    edgeId: string;
    relation: KnowledgeRelation;
    condition: string;
    node: KnowledgeNode;
    evidenceCount: number;
}

/** Claims the user kept side by side with this one, including the condition they differ under. */
export function coexistingClaims(state: KnowledgeState, nodeId: string): CoexistingClaim[] {
    return Object.values(state.edges)
        .filter(edge => edge.fromId === nodeId || edge.toId === nodeId)
        .map(edge => {
            const otherId = edge.fromId === nodeId ? edge.toId : edge.fromId;
            const node = state.nodes[otherId];
            if (!node || node.status === "superseded") return null;
            return {edgeId: edge.id, relation: edge.relation, condition: edge.condition,
                node, evidenceCount: (edge.evidenceIds || []).filter(id => state.evidence[id]).length};
        })
        .filter((item): item is CoexistingClaim => Boolean(item));
}

/**
 * Which memory scope a piece of state belongs to. Only `domain` can support claims; `path` is
 * navigation history and `preference` changes workflow, so neither may become a citation.
 */
export type KnowledgeMemoryScope = "domain" | "path" | "preference";
export const MEMORY_SCOPE_ROLE: Record<KnowledgeMemoryScope, "evidence" | "navigation" | "workflow"> = {
    domain: "evidence",
    path: "navigation",
    preference: "workflow",
};

/** Append one exploration step. Trails are project-scoped work logs, never evidence. */
export function recordResearchTrailEntry(state: KnowledgeState, projectId: string, input: {
    kind: ResearchTrailEntryKind; text: string; nodeIds?: string[]; threadId?: string;
}, at = Date.now()): ResearchTrailEntry | null {
    const project = state.projects[projectId];
    const text = clean(input.text).slice(0, 2000);
    if (!project || !text) return null;
    let trail = Object.values(state.trails).find(item => item.projectId === projectId);
    if (!trail) {
        trail = {id: id("kt"), projectId, name: "研究路径", entries: [], createdAt: at, updatedAt: at};
        state.trails[trail.id] = trail;
    }
    const nodeIds = unique((input.nodeIds || []).filter(nodeId => state.nodes[nodeId]?.projectId === projectId));
    const entry: ResearchTrailEntry = {id: id("kte"), at, kind: input.kind, text,
        ...(nodeIds.length ? {nodeIds} : {}),
        ...(input.threadId ? {threadId: input.threadId} : {})};
    trail.entries = [...trail.entries, entry].slice(-200);
    trail.updatedAt = at;
    return entry;
}

export function trailForProject(state: KnowledgeState, projectId: string): ResearchTrail | null {
    return Object.values(state.trails).find(trail => trail.projectId === projectId) || null;
}

/** Prompt hint for the exploration path; explicitly marked as non-evidence. */
export function researchPathHints(state: KnowledgeState, projectId: string, limit = 6): string {
    const trail = trailForProject(state, projectId);
    if (!trail?.entries.length) return "";
    return trail.entries.slice(-Math.max(1, Math.min(limit, 20)))
        .map(entry => `- ${new Date(entry.at).toLocaleDateString()} ${entry.kind === "question" ? "提问" : entry.kind === "decision" ? "决定" : "查看"}：${entry.text.slice(0, 160)}${entry.nodeIds?.length ? `（涉及 ${entry.nodeIds.length} 个节点）` : ""}`)
        .join("\n");
}

/**
 * Project isolation guard. Cross-project identity is only reachable when the caller explicitly
 * opts in; default retrieval and UI navigation stay inside the project.
 */
export function canAccessKnowledgeNode(state: KnowledgeState, projectId: string, nodeId: string,
    options: {explicitCrossProject?: boolean} = {}): boolean {
    const node = state.nodes[nodeId];
    if (!node) return false;
    if (node.projectId === projectId) return true;
    return options.explicitCrossProject === true && Boolean(state.projects[node.projectId]);
}

export function mergeKnowledgeNodes(state: KnowledgeState, sourceId: string, targetId: string, at = Date.now()): string | null {
    const source = state.nodes[sourceId];
    const target = state.nodes[targetId];
    if (!source || !target || source.id === target.id || source.projectId !== target.projectId || source.kind !== target.kind
        || source.status === "superseded" || target.status === "superseded"
        || boundaryKey(source.conditions) !== boundaryKey(target.conditions)) return null;
    const batchId = id("kb");
    const start = state.changes.length;
    const mergedEvidence = unique([...target.evidenceIds, ...source.evidenceIds]);
    const beforeTarget = clone(target);
    target.evidenceIds = mergedEvidence;
    target.contentBlocks = [...(target.contentBlocks || []), ...(source.contentBlocks || [])]
        .filter((block, index, blocks) => blocks.findIndex(other => other.id === block.id) === index);
    target.aliases = unique([...(target.aliases || []), source.title, ...(source.aliases || [])])
        .filter(alias => key(alias) !== key(target.title));
    syncNodeSupportLinks(state, target.id, at);
    if (target.status !== "contested" && source.status === "contested") target.status = "contested";
    else if (target.status === "provisional" && source.status === "grounded") target.status = "grounded";
    target.updatedAt = at;
    state.changes.push({id: id("kc"), projectId: target.projectId, entity: "node", entityId: target.id,
        actor: "user", before: beforeTarget, after: clone(target), reason: `合并「${source.title}」的证据`, at});
    for (const edge of Object.values(state.edges).filter(item => item.fromId === sourceId || item.toId === sourceId)) {
        const fromId = edge.fromId === sourceId ? targetId : edge.fromId;
        const toId = edge.toId === sourceId ? targetId : edge.toId;
        if (fromId !== toId) upsertKnowledgeEdge(state, {projectId: source.projectId, fromId, toId,
            relation: edge.relation, condition: edge.condition, evidenceIds: edge.evidenceIds,
            actor: "user", reason: `合并节点「${source.title}」时转移关系`}, at);
        removeKnowledgeEdge(state, edge.id, at);
    }
    const beforeSource = clone(source);
    source.status = "superseded";
    source.updatedAt = at;
    state.changes.push({id: id("kc"), projectId: source.projectId, entity: "node", entityId: source.id,
        actor: "user", before: beforeSource, after: clone(source), reason: `已合并到「${target.title}」`, at});
    for (const change of state.changes.slice(start)) change.batchId = batchId;
    return batchId;
}

export function undoKnowledgeBatch(state: KnowledgeState, batchId: string, at = Date.now()): boolean {
    const batch = state.changes.filter(change => change.batchId === batchId);
    // Never perform a partial rollback of a multi-entity merge.
    if (!batch.length || batch.some(change => change.revertedBy)) return false;
    const ids = batch.map(change => change.id);
    const trial = clone(state);
    for (const changeId of ids.reverse()) if (!undoKnowledgeChange(trial, changeId, at)) return false;
    state.nodes = trial.nodes;
    state.edges = trial.edges;
    state.supportLinks = trial.supportLinks;
    state.maintenanceCandidates = trial.maintenanceCandidates;
    state.decisions = trial.decisions;
    state.changes = trial.changes;
    return true;
}

/** Undo only if no later edit replaced the same entity; never erase the audit event. */
export function undoKnowledgeChange(state: KnowledgeState, changeId: string, at = Date.now()): boolean {
    const change = state.changes.find(item => item.id === changeId);
    if (!change || change.revertedBy) return false;
    const target = change.entity === "node" ? state.nodes : change.entity === "edge" ? state.edges
        : change.entity === "support" ? state.supportLinks
        : change.entity === "decision" ? state.decisions : state.maintenanceCandidates;
    const current = target[change.entityId];
    if (JSON.stringify(current || null) !== JSON.stringify(change.after)) return false;
    if (!change.before && change.entity === "node" && Object.values(state.edges).some(edge => edge.fromId === change.entityId || edge.toId === change.entityId)) return false;
    if (change.before) (target as Record<string, any>)[change.entityId] = clone(change.before);
    else delete (target as Record<string, any>)[change.entityId];
    if (change.entity === "node") syncNodeSupportLinks(state, change.entityId, at);
    const reversalId = id("kc");
    change.revertedBy = reversalId;
    state.changes.push({id: reversalId, projectId: change.projectId, entity: change.entity, entityId: change.entityId,
        actor: "user", before: clone(change.after), after: change.before ? clone(change.before) : null,
        reason: `撤销 ${change.id}`, at});
    return true;
}
