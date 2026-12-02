/**
 * Answer policy for PDF Q&A: what counts as evidence this turn, how to label provenance, and when
 * to abstain. Kept as a pure module so the rules are testable without spinning up the reader.
 */

export type QaKnowledgeMode = "pdf" | "auto";

export interface QaAnswerPolicyOptions {
    knowledgeMode: QaKnowledgeMode;
    /** Project memory (reviewed claims) was supplied to the model. */
    hasProjectMemory?: boolean;
    /** Passages from other PDFs in the project were supplied to the model. */
    hasIndexedPassages?: boolean;
}

/**
 * Provenance labels the answer must use. These are labels, not evidence levels: a labelled
 * synthesis is still not a quotation, and a labelled speculation is still not a finding.
 */
export const QA_PROVENANCE_LABELS = [
    "作者原话：本轮 PDF 原文的转述，必须带 [p.N] 或 [doc:附件:p.N] 引用",
    "跨文献综合：比较/合并了多篇来源，必须逐条列出所用来源，不能只标一个页码",
    "用户假设：用户提出的推测或想法，标明“用户假设”，不能写成论文结论",
    "模型推测：没有直接来源的推理，标明“推测”",
    "未知：证据不足或来源冲突未决，明确说明无法确定",
] as const;

/** Prompt rules for this answer turn. */
export function qaAnswerPolicy(options: QaAnswerPolicyOptions): string[] {
    const rules: string[] = [];
    if (options.knowledgeMode === "pdf") {
        rules.push("只依据下面当前 PDF 及项目中其他 PDF 的原文片段回答；不要使用未经原文核实的项目记忆或通用知识。");
        rules.push("如果上下文中没有足够依据，明确说“文中未提及”，不要编造。");
    } else {
        rules.push("PDF 上下文只是参考资料，不是必须使用的限制。");
        rules.push("问题与 PDF 有关且有依据时，优先使用 PDF 内容并标注页码。");
        rules.push("如果 PDF 未提及该问题，或问题本身属于通用知识，可以直接用通用知识回答；但必须先说明“文中未提及”或“以下为通用知识，非 PDF 原文”，不要编造 PDF 页码。");
        rules.push("如果问题中的术语疑似错别字、音译不统一或指向另一个常见术语，先说明你理解的正确术语，再回答；不要因为 PDF 里没有这个错词就拒绝。");
    }
    rules.push("涉及文章内容时，在句末用 [p.页码] 标注来源，只标注实际引用的页；引用项目中其他 PDF 时用 [doc:附件ID:p.页码]，附件ID必须与下方依据完全一致。");
    rules.push("本轮只能把实际提供的 PDF 页、项目原文片段与已给出的项目记忆当作依据；记忆中的“人工转录公式”未在本轮原文核对时不得称为论文原式。");
    rules.push("必须区分证据等级，并按以下方式标注：" + QA_PROVENANCE_LABELS.join("；") + "。");
    rules.push("历史对话（包括你之前的回答）只是对话上下文，不是证据；不得用上一轮回答证明本轮结论，也不得因为上一轮说过就当作已核实。");
    rules.push("如果本轮提供的原文不足以支持回答：先明确说明证据不足/无法确定，再只在必要时给出标注为推测的方向，不要编造引用或页码。");
    return rules;
}

export interface QaHistoryMessage {
    role: "user" | "assistant";
    text: string;
    failed?: boolean;
}

/**
 * Format prior turns for the prompt. Failed turns never enter context, and previous assistant
 * answers are explicitly marked as non-evidence so they cannot be quoted back as proof.
 */
export function formatQaHistory(messages: QaHistoryMessage[], limit = 8): string {
    return (messages || [])
        .filter(message => !message.failed)
        .slice(-Math.max(1, limit))
        .map(message => message.role === "user"
            ? `用户：${message.text}`
            : `AI（历史回答，仅对话上下文，不是证据）：${message.text}`)
        .join("\n");
}
