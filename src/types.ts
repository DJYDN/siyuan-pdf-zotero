export type PdfSourceKind = "local" | "zotero";

/** Local OCR sidecar engines. One directory hosts one service process. */
export type OcrEngineId = "pix2text" | "unimernet" | "texo";

export interface OcrEngineConfig {
    enabled: boolean;
    /** Service directory (contains service.py / pz_ocr_server.py and optional runtime/). */
    dir: string;
    port: number;
    autoStart: boolean;
}

export type OcrEngineMap = Record<OcrEngineId, OcrEngineConfig>;

export interface ZoteroIdentity {
    libraryId: number;
    itemKey: string;
    attachmentKey: string;
    attachmentTitle?: string;
    itemTitle?: string;
}

export interface Book {
    id: string;
    title: string;
    authors: string[];
    year?: string;
    source: PdfSourceKind;
    zoteroKey?: string;
    createdAt: number;
    updatedAt: number;
}

export interface PdfAttachment {
    id: string;
    bookId: string;
    /** Absolute path to the original PDF. P0 never copies or writes the source file. */
    path: string;
    source: PdfSourceKind;
    /** SHA-256 of the PDF bytes, used to detect content changes. */
    fingerprint: string;
    fileName: string;
    size: number;
    mtimeMs: number;
    isPrimary: boolean;
    zotero?: ZoteroIdentity;
    lastOpenedAt?: number;
    pinned?: boolean;
    /** Last reading position, restored when no explicit page/annotation is supplied. */
    lastPage?: number;
    /** 0..1 scroll position within the page, useful for long pages. */
    scrollRatio?: number;
}

/** Normalized page coordinates, 0..1 relative to the unscaled PDF page box. */
export interface NormalizedRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Annotation {
    id: string;
    attachmentId: string;
    page: number;
    rects: NormalizedRect[];
    text: string;
    color: string;
    /** Page geometry at capture time, for diagnostics and future re-anchoring. */
    pageWidth: number;
    pageHeight: number;
    rotation: number;
    /** Optional translation attached to this annotation. */
    translation?: string;
    createdAt: number;
    updatedAt: number;
}

export interface NoteLink {
    id: string;
    annotationId: string;
    siyuanBlockId: string;
    siyuanDocId: string;
    createdAt: number;
}

export interface ScreenshotRegion {
    id: string;
    attachmentId: string;
    page: number;
    /** Normalized top-left page coordinates. */
    rect: NormalizedRect;
    /** Hex fill color used in the PDF reader. */
    color: string;
    colorId: string;
    assetPath: string;
    noteBlockId: string;
    noteDocId: string;
    label: string;
    createdAt: number;
}

export interface ZoteroCollection {
    key: string;
    name: string;
    parent?: string;
}

export interface ZoteroCacheItem {
    key: string;
    title: string;
    creators: string[];
    year: string;
    itemType: string;
    doi?: string;
    abstract?: string;
    collections: string[];
    /** Full CSL-JSON item, used by the citation engine. */
    csl?: Record<string, any>;
}

export interface ZoteroCachedAttachment {
    parentItemKey: string;
    attachmentKey: string;
    attachmentTitle: string;
    filename: string;
    rawPath: string;
    contentType: string;
    enclosureHref?: string;
}

export interface ZoteroCache {
    libraryId: number;
    dataDir: string;
    updatedAt: number;
    lastError: string;
    items: ZoteroCacheItem[];
    collections: ZoteroCollection[];
    /** Cached PDF attachment locations for offline opening. */
    attachments: ZoteroCachedAttachment[];
}

export type CitationStyle = string;

export interface CitationItemRef {
    libraryId: number;
    itemKey: string;
    csl: Record<string, any>;
}

export interface CitationOptions {
    locator?: string;
    prefix?: string;
    suffix?: string;
    suppressAuthor?: boolean;
}

export interface CitationRecord {
    id: string;
    siyuanDocId: string;
    siyuanBlockId: string;
    items: CitationItemRef[];
    style: CitationStyle;
    options: CitationOptions;
    visibleHtml: string;
    createdAt: number;
    updatedAt: number;
}

export interface ReferencesBlock {
    docId: string;
    headingBlockId: string;
    listBlockId: string;
    /** All block ids created by the markdown list (container + items), for clean refresh. */
    listBlockIds?: string[];
    style: CitationStyle;
    updatedAt: number;
}

export type PreviewTrigger = "hover" | "alt";

export type LinkCopyFormat = "quote" | "link" | "embed" | "callout" | "quote-callout" | "custom";
export type DisplayTextFormat = "title-page" | "page" | "text" | "emoji" | "none" | "custom";

export interface Settings {
    zoteroDataDir: string;
    zoteroBaseUrl: string;
    zoteroLibraryId: number;
    /** When Zotero is not running, read zotero.sqlite/fulltext.sqlite read-only for offline access. */
    zoteroOfflineSqlite: boolean;
    directFsRead: boolean;
    /** Hover preview trigger: direct hover, or Alt+hover. */
    previewTrigger: PreviewTrigger;
    /** Visible excerpt template. Supports {text}, {page}, {title}; the href stays structured. */
    excerptTemplate: string;
    defaultCitationStyle: CitationStyle;
    /** PDF++-style copy format: link, embed, callout, quote-in-callout. */
    linkCopyFormat: LinkCopyFormat;
    /** PDF++-style display text: page, text, emoji, none, custom. */
    displayTextFormat: DisplayTextFormat;
    displayTextTemplate: string;
    linkCopyTemplate: string;
    /** PDF++ pencil toggle. Disabled by default because it changes the source PDF. */
    writePdfAnnotations: boolean;
    /** Selection translation. */
    translationEnabled: boolean;
    translationAuto: boolean;
    translationMinChars: number;
    translationTargetLang: string;
    /** Shared default target language for every translation entry point. */
    translationDefaultTargetLang: string;
    /**
     * Block id of a SiYuan database the graph view appends collected papers to.
     * The kernel has no "create database" API, so the database is created by hand once and
     * this points at it.
     */
    graphCollectDatabaseBlockId: string;
    /** Optional Semantic Scholar key; without it the shared anonymous pool throttles hard. */
    semanticScholarApiKey: string;
    translationShowOriginal: boolean;
    translationActiveServiceId: string;
    translationServices: TranslationServiceConfig[];
    /** Whole-document PDF translation through a local PDF2zh server. */
    pdf2zhBaseUrl: string;
    /** Optional portable server folder; used to auto-start PDF2zh. */
    pdf2zhServerPath: string;
    pdf2zhEngine: "pdf2zh" | "pdf2zh_next";
    pdf2zhService: string;
    pdf2zhSourceLang: string;
    pdf2zhTargetLang: string;
    pdf2zhOutputMode: "mono" | "dual";
    pdf2zhDualMode: "LR" | "TB";
    /** Whole-document translation provider. */
    wholeTranslationProvider: "pdf2zh" | "doc2x";
    /** Doc2X CLI, authenticated by the user's own Doc2X account. */
    doc2xCommand: string;
    doc2xAuthMode: "oauth" | "client";
    doc2xConfigured: boolean;
    doc2xTargetLang: string;
    doc2xModel: string;
    /** dualPdf = 对照翻译, translatedPdf = 纯译文（重排）。 */
    doc2xOutputMode: "dualPdf" | "translatedPdf";
    /** 对照翻译的类型：md = 文档型（Markdown），pdf = 固定排版双栏 PDF。 */
    doc2xTranslateType: "md" | "pdf";
    /** PDF 解析使用的图片 OCR 模型。 */
    doc2xParseImageModel: "doc2x" | "mathpix";
    /** Max number of Doc2X parse results kept in the parse library. */
    doc2xParseHistoryLimit: number;
    /** Max total size (MB) of the parse library before the oldest records are removed. */
    doc2xParseHistoryMaxMB: number;
    /** PDF 解析使用的视觉模型 ID（来自 doc2x models list）。 */
    doc2xVisionModel: string;
    doc2xTermId: string;
    doc2xFontColor: boolean;
    doc2xFontStrategy: "global-consistent" | "page-optimal";
    doc2xIgnoreTypes: string[];
    doc2xContextual: boolean;
    /** Empty means plugin data translations directory. */
    translationOutputDir: string;
    /** Local Pix2Text OCR sidecar. */
    ocrServerPath: string;
    ocrPort: number;
    ocrAutoStart: boolean;
    ocrStartCommand: string;
    ocrLanguages: string[];
    ocrDefaultMode: "auto" | "formula" | "text";
    ocrFormulaFormat: "inline" | "display";
    ocrDefaultAction: "insert" | "replace" | "copy" | "append";
    ocrHistoryLimit: number;
    ocrPreview: boolean;
    /** Prewarm the preferred OCR engines in the background after the plugin loads. */
    ocrPrewarm: boolean;
    /** Downscale very large screenshots before OCR (long edge in px; 0 = disabled). */
    ocrMaxImageEdge: number;
    ocrDevice: "auto" | "cpu" | "cuda";
    ocrEnableTable: boolean;
    ocrEnableSpellChecker: boolean;
    ocrMfdModel: string;
    ocrMfrModel: string;
    ocrMfdStaticShape: string;
    ocrMfrContext: string;
    ocrTimeoutMs: number;
    /** Legacy single-engine selector; kept for backwards compatibility. */
    ocrEngine: "pix2text" | "unimernet";
    /** Legacy UniMERNet model directory (used by the shared legacy service). */
    unimernetPath: string;
    unimernetConfigPath: string;
    unimernetDevice: "auto" | "cpu" | "cuda";
    /** Per-engine local sidecar configuration (one directory == one service). */
    ocrEngines: OcrEngineMap;
    /** Optional shared Python runtime used by every engine that has no bundled runtime. */
    ocrSharedRuntimeDir: string;
    /** Formula engine priority; defaults to Texo > UniMERNet > Pix2Text. */
    ocrFormulaOrder: OcrEngineId[];
    /** Engine used for text / mixed recognition. */
    ocrTextEngine: OcrEngineId;
    /** Formula preview renderer inside the OCR result dialog. */
    ocrPreviewRenderer: "katex" | "mathlive";
    /** Copy the recognized LaTeX to the clipboard as soon as recognition finishes. */
    ocrAutoCopy: boolean;
    /** Copy/insert flavour: raw LaTeX, wrappers ($...$, $$...$$, \(...\), \[...\], align, equation) or converted Typst/MathML. */
    ocrAutoCopyFormat: "latex" | "typst" | "mathml" | "inline" | "display" | "paren" | "bracket" | "align" | "equation";
    noteTemplateActiveId: string;
    noteTemplateNotebookId: string;
    noteTemplateFolder: string;
    noteTitlePattern: string;
    /** PDF Q&A. */
    qaTitle: string;
    qaModelId: string;
    qaContextPages: number;
    /**
     * Rough context window of the configured model, in tokens. Used to budget how much of the PDF
     * is sent: unknown windows cannot be queried from the API, so the user picks a tier.
     */
    qaContextWindow: number;
    /**
     * Optional plugin-owned AI provider. When base URL + model + key are all set the QA panel uses
     * it instead of SiYuan's global AI configuration.
     */
    pluginAiBaseUrl: string;
    pluginAiApiKey: string;
    pluginAiModel: string;
    pluginAiProtocol: "openai" | "openai-responses" | "anthropic";
    qaHistoryDays: number;
    qaKnowledgeMode: "auto" | "pdf";
    qaSessionListPlacement: "panel" | "drawer";
    qaMaxThreadsPerPdf: number;
    qaBlockRadius: number;
    qaBlockBorderColor: string;
    qaBlockBackground: string;
    qaTitleColor: string;
    qaQuestionColor: string;
    qaAnswerColor: string;
    qaFontFamily: string;
    qaQuestionFontSize: number;
    qaAnswerFontSize: number;
    qaPanelWidth: number;
    qaPanelHeight: number;
    /** Hidden notebook automation: summarize new docs and maintain an index table. */
    automationEnabled: boolean;
    automationNotebookId: string;
    automationIndexTitle: string;
    automationBackfill: boolean;
    /** Empty means use SiYuan's currently selected AI model. */
    automationModelId: string;
    automationMaxChars: number;
    automationDebug: boolean;
    /** Reading statistics (dwell-time tracking). */
    readingTrackEnabled: boolean;
    /** Seconds of inactivity before the tracker stops counting as reading. */
    readingIdleSeconds: number;
    /** Ratio of visited pages that marks a PDF as finished. */
    readingDoneRatio: number;
    /** easyScholar open API key for journal tags; empty disables the feature. */
    journalApiKey: string;
    /** easyScholar fields to display, e.g. "sci,sciif,ccf". */
    journalFields: string;
    /** Display mapping, same syntax as Zotero Style: "SCIIF(5)=IF(5), SCI=,". */
    journalMap: string;
    /** OpenAlex API key; empty falls back to the shared polite pool. */
    openAlexApiKey: string;
}

/** Per-PDF reading statistics. Keyed by attachment id. */
export interface ReadingStat {
    /** Total pages when the PDF was last opened. */
    pages: number;
    /** Page number (1-based) -> accumulated seconds. */
    dwell: Record<string, number>;
    /** 1-based page numbers that have been reached, sorted ascending. */
    visited: number[];
    lastPage: number;
    lastReadAt: number;
    /** Sum of dwell values; kept for cheap sorting. */
    totalSeconds: number;
    /** Manual override; wins over the derived status. */
    manualStatus?: ReadingStatus;
    /** Per-day accumulated seconds, key "YYYY-MM-DD", used by the reading panel. */
    days: Record<string, number>;
}

export type ReadingStatus = "unread" | "reading" | "done";

/** Rating and one-line remark for an item (Zotero item key, or attachment id for local PDFs). */
export interface ItemMeta {
    rating?: number;
    remark?: string;
    updatedAt: number;
}

/** Cached easyScholar lookup for one journal name. */
export interface JournalEntry {
    fields: Record<string, string>;
    at: number;
}

/** Persisted gallery preferences (global, not per matrix project). */
export interface GalleryPrefs {
    mode: "items" | "notes" | "annotations";
    layout: "vertical" | "horizontal";
    fields: string[];
    sortColumn: string;
    sortDirection: "asc" | "desc";
    colorFilter: string;
    groupBy: "itemType" | "year" | "venue" | "rating" | "readStatus";
    scope: "library" | "project";
    covers: boolean;
}

export type TranslationServiceType =
    | "siyuan-ai"
    | "openai"
    | "deepl"
    | "google"
    | "bing"
    | "mymemory"
    | "baidu"
    | "youdao"
    | "tencent"
    | "aliyun"
    | "azure"
    | "caiyun";

export interface TranslationServiceConfig {
    id: string;
    type: TranslationServiceType;
    name: string;
    enabled: boolean;
    baseURL: string;
    apiKey: string;
    model: string;
}

export interface OcrHistoryEntry {
    id: string;
    kind: "formula" | "text" | "mixed";
    latex: string;
    text: string;
    markdown: string;
    source: "pdf-region" | "clipboard";
    attachmentId?: string;
    page?: number;
    favorite: boolean;
    createdAt: number;
}

export interface TranslationOutput {
    id: string;
    path: string;
    fileName: string;
    provider: "doc2x" | "pdf2zh" | "unknown";
    mode: string;
    targetLang: string;
    sourceAttachmentId?: string;
    sourceTitle?: string;
    createdAt: number;
}

export interface QaAttachment {
    id: string;
    name: string;
    path: string;
    mime: string;
    size: number;
}

export interface QaMessage {
    id: string;
    role: "user" | "assistant";
    text: string;
    createdAt: number;
    sources: number[];
    /**
     * Pages the model cited that were never part of the prompt (or are out of range). They are kept
     * for display but must never become clickable citations.
     */
    unverifiedSources?: number[];
    /** Verified citations to other PDFs within the bound research project. */
    projectSources?: Array<{attachmentId: string; page: number}>;
    unverifiedProjectSources?: Array<{attachmentId: string; page: number}>;
    attachments: QaAttachment[];
    /** A question whose turn produced no answer; kept in the transcript so it can be retried. */
    failed?: boolean;
    /** Failure message shown next to a failed question. */
    error?: string;
}

export interface QaThread {
    id: string;
    attachmentId: string;
    /** Frozen on the first question; a conversation never silently changes research project. */
    projectId?: string;
    fingerprint: string;
    title: string;
    pinned?: boolean;
    createdAt: number;
    updatedAt: number;
    messages: QaMessage[];
}

export interface QaConversation {
    attachmentId: string;
    fingerprint?: string;
    updatedAt: number;
    messages: QaMessage[];
}

export interface ReaderSessionState {
    /** Whether at least one PDF reader tab was open when the workspace snapshot was saved. */
    open: boolean;
    activeAttachmentId: string;
    readerAttachmentIds: string[];
}

export interface NoteTemplate {
    id: string;
    name: string;
    content: string;
    builtin: boolean;
    trusted: boolean;
    createdAt: number;
    updatedAt: number;
}

export interface TemplateNoteBlock {
    id: string;
    content: string;
    markdown: string;
}

export interface TemplateNoteLink {
    itemKey: string;
    docId: string;
    templateId: string;
    updatedAt: number;
    snapshot?: string;
    blocks?: TemplateNoteBlock[];
}

export type MatrixColumnType = "text" | "longtext" | "number" | "rating" | "select" | "multiselect" | "date" | "checkbox" | "url" | "relation" | "formula";

export interface MatrixColumn {
    id: string;
    name: string;
    type: MatrixColumnType;
    options?: string[];
    formula?: string;
    width?: number;
    visible: boolean;
    system: boolean;
    source: "zotero" | "custom" | "research";
}

export interface MatrixRow {
    id: string;
    libraryId: number;
    itemKey: string;
    values: Record<string, unknown>;
    noteDocId?: string;
    lastZoteroSyncAt?: number;
}

export type MatrixViewKind = "table" | "kanban" | "canvas" | "gallery";

export type MatrixCanvasNodeKind = "row" | "pdf" | "note" | "text" | "tag" | "group" | "image";

export interface MatrixCanvasNode {
    id: string;
    kind: MatrixCanvasNodeKind;
    rowId?: string;
    docId?: string;
    blockId?: string;
    attachmentId?: string;
    thumbnailPath?: string;
    thumbnail?: string;
    text?: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    color?: string;
    collapsed?: boolean;
}

export type MatrixEdgeKind = "citation" | "contrast" | "method" | "conclusion" | "data" | "other" | "custom";

export interface MatrixCanvasEdge {
    id: string;
    from: string;
    to: string;
    kind: MatrixEdgeKind;
    label?: string;
    directed: boolean;
    auto?: boolean;
}

export interface MatrixCanvasState {
    nodes: MatrixCanvasNode[];
    edges: MatrixCanvasEdge[];
    zoom?: number;
    panX?: number;
    panY?: number;
}

export interface MatrixFilterCondition {
    id: string;
    columnId: string;
    operator: "contains" | "equals" | "not-empty" | "gt" | "lt";
    value: string;
}

export interface MatrixView {
    id: string;
    name: string;
    filter: string;
    sortColumn: string;
    sortDirection: "asc" | "desc";
    groupColumn?: string;
    filterColumn?: string;
    filterOperator?: "contains" | "equals" | "not-empty" | "gt" | "lt";
    filterValue?: string;
    filters?: MatrixFilterCondition[];
    filterLogic?: "and" | "or";
    kind?: MatrixViewKind;
    groupColumns?: string[];
    kanbanMode?: "field" | "custom";
    customColumns?: string[];
    customColumnByRow?: Record<string, string>;
    canvas?: MatrixCanvasState;
}

export interface MatrixProject {
    id: string;
    name: string;
    collectionKeys: string[];
    columns: MatrixColumn[];
    rows: MatrixRow[];
    views?: MatrixView[];
    schemaVersion?: number;
    schemaReviewed?: boolean;
    createdAt: number;
    updatedAt: number;
}

export interface PersistedState {
    version: number;
    books: Record<string, Book>;
    attachments: Record<string, PdfAttachment>;
    annotations: Record<string, Annotation>;
    noteLinks: Record<string, NoteLink>;
    screenshotRegions: Record<string, ScreenshotRegion>;
    recentAttachmentIds: string[];
    zotero: ZoteroCache;
    translationOutputs: Record<string, TranslationOutput>;
    ocrHistory: OcrHistoryEntry[];
    matrixProjects: MatrixProject[];
    matrixActiveProjectId: string;
    noteTemplates: NoteTemplate[];
    templateNotes: Record<string, TemplateNoteLink>;
    pinnedZoteroKeys: string[];
    qaConversations: Record<string, QaConversation>;
    qaThreads: Record<string, QaThread>;
    qaActiveThread: Record<string, string>;
    /** Project-scoped, provenance-backed research knowledge; separate from PDF chat transcripts. */
    knowledge: import("./qa/knowledge").KnowledgeState;
    settings: Settings;
    citations: Record<string, CitationRecord>;
    references: Record<string, ReferencesBlock>;
    /** Last PDF opened; used for the recent list, not for automatic startup. */
    lastReaderAttachmentId: string;
    /** Exact open-PDF tabs at the last workspace snapshot. */
    readerSession: ReaderSessionState;
    /** Reading statistics keyed by attachment id. */
    reading: Record<string, ReadingStat>;
    /** Rating / remark keyed by Zotero item key or attachment id. */
    itemMeta: Record<string, ItemMeta>;
    /** Journal tag cache keyed by normalized journal name. */
    journalCache: Record<string, JournalEntry>;
    /** Global gallery preferences; undefined until migrated/created. */
    gallery?: GalleryPrefs;
    /** Cover crop position (0-100) keyed by Zotero item key. */
    coverCrop?: Record<string, number>;
}

export interface OpenAnnotationPayload {
    attachmentId: string;
    page?: number;
    annotationId?: string;
}

export interface ReaderOpenData extends OpenAnnotationPayload {
    title?: string;
    /** PDF-space x1,y1,x2,y2 used for transient screenshot back-jump highlighting. */
    targetRect?: [number, number, number, number];
    targetColor?: string;
    targetRegionId?: string;
}

export interface SelectionAnchor {
    page: number;
    rects: NormalizedRect[];
    text: string;
    pageWidth: number;
    pageHeight: number;
    rotation: number;
}

export interface ZoteroItemRecord {
    key: string;
    version: number;
    data: Record<string, any>;
    meta?: Record<string, any>;
    links?: Record<string, any>;
}
