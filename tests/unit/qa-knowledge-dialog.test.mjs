import test from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";

if (!globalThis.window || !globalThis.document) {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {url: "http://127.0.0.1:6806/", pretendToBeVisual: true});
    Object.defineProperty(globalThis, "window", {value: dom.window, configurable: true});
    Object.defineProperty(globalThis, "document", {value: dom.window.document, configurable: true});
    // The rendered knowledge content sanitizes SVG/HTML with DOMParser.
    Object.defineProperty(globalThis, "DOMParser", {value: dom.window.DOMParser, configurable: true});
    // The knowledge dialog pulls in the pdf worker helpers, which install a rAF fallback on import.
    if (typeof dom.window.requestAnimationFrame !== "function") {
        Object.defineProperty(dom.window, "requestAnimationFrame", {
            value: callback => dom.window.setTimeout(() => callback(Date.now()), 16),
            configurable: true,
        });
    }
}

const knowledge = await import("../../.test-build/qa-knowledge.mjs");
const {openKnowledgeDialog: openDialog} = await import("../../.test-build/ui-knowledge-dialog.mjs");
const styles = await import("../../.test-build/ui-styles.mjs");
function openKnowledgeDialog(host, ...args) {
    // The dialog tests use a tiny store mock; model the production candidate-save contract.
    host.store.saveKnowledgeCandidate ??= async (expected, candidate) => {
        if (JSON.stringify(host.store.state.knowledge) !== expected) return "stale";
        if ((await host.store.save()) === false) return "failed";
        Object.assign(host.store.state.knowledge, candidate);
        return "saved";
    };
    return openDialog(host, ...args);
}

test("knowledge dialog never commits an edit when persistence rejects it", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "保存失败回滚");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "原始内容"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "原始标题", body: "原始内容",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const before = JSON.stringify(state);
    const host = {store: {state: {knowledge: state}, save: async () => false, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        document.querySelector('[data-field="title"]').value = "未保存的新标题";
        document.querySelector('[data-act="save-node"]').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(JSON.stringify(state), before);
        assert.equal(document.querySelector('[data-field="title"]').value, "原始标题");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge dialog does not interleave two edits while a save is pending", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "并发保存");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "初始"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "初始", body: "初始",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const before = JSON.stringify(state);
    let finishSave;
    let saves = 0;
    const host = {store: {state: {knowledge: state}, save: () => { saves++; return new Promise(resolve => { finishSave = resolve; }); },
        getAttachment: () => null, knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        document.querySelector('[data-field="title"]').value = "第一次";
        document.querySelector('[data-act="save-node"]').click();
        document.querySelector('[data-field="title"]').value = "第二次";
        document.querySelector('[data-act="save-node"]').click();
        assert.equal(saves, 1);
        assert.equal(state.nodes[node.id].title, "初始", "pending candidate must not change live memory");
        finishSave(false);
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(JSON.stringify(state), before);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge dialog does not overwrite a concurrent node edit", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "编辑冲突");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "初始"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "初始", body: "初始",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({}), saveKnowledgeCandidate: async () => {
            state.nodes[node.id].title = "其他操作的新标题";
            return "stale";
        }}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        document.querySelector('[data-field="title"]').value = "我输入的标题";
        document.querySelector('[data-act="save-node"]').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[node.id].title, "其他操作的新标题");
        assert.match(document.querySelector('[data-role="knowledge-save-error"]').textContent, /未提交/);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge maintenance review compares old and new text, exposes source, and commits only on acceptance", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "候选审阅");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const original = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m",
        quote: "原始研究记录"});
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a", page: 4,
        quote: "The paper states a narrower condition for the observed effect", fingerprint: "hash-a"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "原主张", body: "原条件下成立",
        evidenceIds: [original.id], actor: "user", reason: "测试"});
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: "更窄条件的主张", proposedBody: "仅在较窄的实验条件下成立", evidenceIds: [source.id]});
    let opened = null;
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash-a"})}};
    try {
        openKnowledgeDialog(host, project.id, (attachmentId, page) => { opened = [attachmentId, page]; });
        await new Promise(resolve => setTimeout(resolve, 0));
        const panel = document.querySelector('[data-role="maintenance-candidates"]');
        assert.ok(panel);
        panel.open = true;
        assert.match(panel.textContent, /原条件下成立/);
        assert.match(panel.textContent, /仅在较窄的实验条件下成立/);
        assert.match(panel.textContent, /The paper states a narrower condition/);
        assert.equal(state.nodes[node.id].body, "原条件下成立", "a proposal cannot edit memory before review");
        panel.querySelector('[data-pdf="pdf-a"]').click();
        assert.deepEqual(opened, ["pdf-a", 4]);
        panel.querySelector(`[data-candidate-accept="${candidate.id}"]`).click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[node.id].body, "仅在较窄的实验条件下成立");
        assert.ok(state.nodes[node.id].aliases.includes("更窄条件的主张"));
        assert.equal(state.maintenanceCandidates[candidate.id].status, "accepted");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("maintenance review typesets formulas in proposed and current knowledge", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "公式审阅");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "模型关系 $R=1/G$"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "method", title: "阻抗模型",
        body: "当前模型 $R=1/G$", conditions: "电压 $U>0$", evidenceIds: [evidence.id],
        actor: "user", reason: "测试"});
    knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "method", proposedTitle: "阻抗模型修订", proposedBody: "建议用 $G=1/R$ 建模",
        proposedConditions: "频率 $f>1$", evidenceIds: [evidence.id]});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        const panel = document.querySelector('[data-role="maintenance-candidates"]');
        assert.ok(panel.querySelectorAll(".pz-knowledge-candidate-compare .katex").length >= 4);
        assert.doesNotMatch(panel.querySelector(".pz-knowledge-candidate-compare").textContent, /\$R=1\/G\$/);
        panel.open = true;
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        assert.ok(document.querySelector('[data-role="conditions-rendered"] .katex'));
        assert.equal(document.querySelector('[data-role="conditions-source"]').hidden, true);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge maintenance candidate stays pending after a rejected save", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "候选保存失败");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m",
        quote: "用户的原话"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "idea", title: "旧想法", body: "旧内容",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "idea", proposedTitle: "新想法", proposedBody: "新内容", evidenceIds: [evidence.id]});
    const before = JSON.stringify(state);
    const host = {store: {state: {knowledge: state}, save: async () => false, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        document.querySelector(`[data-candidate-accept="${candidate.id}"]`).click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(JSON.stringify(state), before);
        assert.equal(state.maintenanceCandidates[candidate.id].status, "pending");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("hidden content editor stays hidden despite its display rule", () => {
    // Regression: `display:block` on the source editor outranked `[hidden]`, so reading mode showed
    // the rendered content AND the raw source beneath it.
    const css = String(styles.CSS || "");
    assert.match(css, /\.pz-knowledge-body-source\[hidden\][^{]*\{[^}]*display\s*:\s*none\s*!important/);
    assert.match(css, /\.pz-knowledge-body-rendered\[hidden\][^{]*\{[^}]*display\s*:\s*none\s*!important/);
});

test("knowledge content is read rendered and edited in place", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "就地编辑");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "就地编辑依据"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "就地编辑节点",
        body: "原内容 $a^2$", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        const rendered = document.querySelector("[data-role='body-rendered']");
        const source = document.querySelector("[data-role='body-source']");
        assert.equal(rendered.hidden, false);
        assert.equal(source.hidden, true, "source is hidden in reading mode");
        assert.ok(rendered.querySelector(".katex"), "formula is typeset in reading mode");

        rendered.click();
        assert.equal(rendered.hidden, true, "clicking content opens the source editor");
        assert.equal(source.hidden, false);
        assert.equal(document.activeElement, source);
        source.value = "改后的内容 $$b^2$$";
        // Leaving the editor (blur) saves and returns to the rendered view.
        source.dispatchEvent(new window.Event("blur"));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[node.id].body, "改后的内容 $$b^2$$", "blur commits the edit");
        const after = document.querySelector("[data-role='body-rendered']");
        assert.equal(after.hidden, false, "returns to reading mode");
        assert.ok(after.querySelector(".katex"), "the new formula is typeset");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge formulas live in the content and render after saving", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "公式详情");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a", page: 5,
        quote: "The source discusses a voltage-dependent equation", fingerprint: "hash-a"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "电润湿模型",
        body: "需记录方程和边界", evidenceIds: [source.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash-a"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        // Formulas belong to the content itself: edit the content, save, and the formula typesets.
        const editor = document.querySelector('textarea[data-field="body"]');
        editor.value = "接触角满足 $$\\cos\\theta=\\cos\\theta_0+CV^2/(2\\gamma)$$；C 为单位面积电容，接触角饱和前适用。";
        document.querySelector('[data-act="save-node"]').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.match(state.nodes[node.id].body, /\$\$\\cos\\theta/, "the formula is stored inside the content body");
        const rendered = document.querySelector('[data-role="body-rendered"]');
        assert.ok(rendered?.querySelector(".katex"), "the saved formula renders as typeset math");
        assert.ok(!/公式与适用条件/.test(document.querySelector("[data-test-dialog='1']").textContent || ""), "no separate formula module");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge dialog exposes index and merges duplicate nodes with undo", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "测试项目");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "同一概念的两种名称"});
    const make = title => knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title, body: title,
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const older = make("旧称");
    const newer = make("新称");
    const host = {store: {state: {knowledge: state}, save: async () => {}, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    const originalConfirm = window.confirm;
    window.confirm = () => true;
    try {
        openKnowledgeDialog(host, project.id, () => {});
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.ok(dialog);
        assert.match(dialog.textContent, /建立\/更新全文索引/);
        dialog.querySelector(`[data-node-id='${older.id}']`).dispatchEvent(new window.Event("click"));
        const target = dialog.querySelector("[data-field='merge-target']");
        target.value = newer.id;
        dialog.querySelector("[data-act='merge-node']").click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[older.id].status, "superseded");
        dialog.querySelector("[data-undo-batch]").click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[older.id].status, "provisional");
    } finally {
        window.confirm = originalConfirm;
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge dialog marks outdated PDF evidence for manual review", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "版本提示");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 3, quote: "An exact quote from the original PDF", fingerprint: "old-hash"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "旧结论", body: "原文结论",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => {}, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "new-hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        assert.match(document.querySelector("[data-test-dialog='1']").textContent, /待复核（PDF 版本已变化或旧证据）/);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("reviewed relation reverts to pending display when its PDF source changes", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "关系版本复核");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 2, quote: "The two concepts are explicitly related in this paper", fingerprint: "old-hash"});
    const make = title => knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title, body: title,
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const a = make("概念甲");
    const b = make("概念乙");
    const edge = knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: a.id, toId: b.id,
        relation: "supports", evidenceIds: [evidence.id], actor: "ai", reason: "测试"});
    knowledge.reviewKnowledgeEdge(state, edge.id, "人工核对了原文中的两者关系");
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "new-hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        document.querySelector(`[data-node-id='${a.id}']`).dispatchEvent(new window.Event("click"));
        assert.match(document.querySelector("[data-test-dialog='1']").textContent, /来源待复核，审阅暂不生效/);
        assert.ok(document.querySelector(".pz-knowledge-edge.is-candidate"));
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge dialog can remove a PDF from the project without deleting evidence", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "成员维护");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, quote: "Some evidence from this PDF", fingerprint: "hash-a"});
    let changed = 0;
    const host = {store: {state: {knowledge: state}, save: async () => {},
        getAttachment: () => ({fileName: "paper.pdf"}), knowledgeFingerprints: async () => ({})}};
    const originalConfirm = window.confirm;
    window.confirm = () => true;
    try {
        openKnowledgeDialog(host, project.id, () => {}, () => { changed++; });
        document.querySelector("[data-remove-pdf='pdf-a']").click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(state.projects[project.id].attachmentIds, []);
        assert.ok(state.evidence[evidence.id]);
        assert.equal(changed, 1);
    } finally {
        window.confirm = originalConfirm;
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge dialog lets users choose a node type and inspect relation sources", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "手动维护");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 2, quote: "The source paper describes a reusable method", fingerprint: "hash-a"});
    const make = title => knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title,
        body: title, evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const a = make("概念 A");
    const b = make("概念 B");
    knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: a.id, toId: b.id,
        relation: "inspires", evidenceIds: [evidence.id], actor: "ai", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => {}, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash-a"})}};
    const originalPrompt = window.prompt;
    window.prompt = () => null;
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));
    const answerPrompt = async value => {
        const prompt = document.querySelector("[data-pz-prompt='1']");
        assert.ok(prompt, "prompt dialog should open");
        prompt.querySelector("[data-role='pz-prompt-input']").value = value;
        prompt.querySelector("[data-act='ok']").click();
        await tick();
    };
    try {
        openKnowledgeDialog(host, project.id, () => {});
        const dialog = document.querySelector("[data-test-dialog='1']");
        dialog.querySelector(`[data-node-id='${a.id}']`).dispatchEvent(new window.Event("click"));
        const relationSources = dialog.querySelector(".pz-knowledge-relation details .pz-knowledge-evidence");
        assert.match(relationSources?.textContent || "", /The source paper describes a reusable method/);
        assert.match(dialog.textContent, /综合推断所用来源/);
        const kind = dialog.querySelector("[data-field='new-kind']");
        kind.value = "method";
        dialog.querySelector("[data-act='new-node']").click();
        await tick();
        // SiYuan's Electron has no window.prompt, so the flow must collect input through a real dialog.
        await answerPrompt("手动方法");
        await answerPrompt("待验证的方法想法");
        const created = Object.values(state.nodes).find(node => node.title === "手动方法");
        assert.equal(created?.kind, "method");
        assert.equal(created?.status, "provisional", "manual method without PDF proof stays provisional");
    } finally {
        window.prompt = originalPrompt;
        document.querySelectorAll("[data-test-dialog='1'], [data-pz-prompt='1']").forEach(item => item.remove());
    }
});

test("knowledge dialog search survives an IME composition", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "输入法");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "中文输入法测试依据"});
    knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "中文节点", body: "中文内容",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => {}, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        const dialog = document.querySelector("[data-test-dialog='1']");
        const input = dialog.querySelector('[data-role="search"]');
        input.focus();
        input.dispatchEvent(new window.Event("compositionstart", {bubbles: true}));
        input.value = "zhong";
        input.dispatchEvent(new window.Event("input", {bubbles: true}));
        // Rebuilding the dialog here would destroy the IME composition / candidate window.
        assert.equal(dialog.querySelector('[data-role="search"]'), input, "composition must not re-render the dialog");
        input.value = "中文";
        input.dispatchEvent(new window.Event("compositionend", {bubbles: true}));
        await new Promise(resolve => setTimeout(resolve, 0));
        const next = dialog.querySelector('[data-role="search"]');
        assert.notEqual(next, input, "after the composition commits the dialog re-renders once");
        assert.equal(next.value, "中文", "the committed text is preserved");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});


test("show-all reveals every node and its relationships", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "全部节点");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "全部节点依据"});
    const nodes = Array.from({length: 16}, (_, index) => knowledge.upsertKnowledgeNode(state, {
        projectId: project.id, kind: "concept", title: `节点 ${index}`, body: "内容",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"}));
    const edgePairs = [[0, 1], [1, 2], [3, 4], [5, 6], [7, 8]];
    for (const [from, to] of edgePairs) {
        knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: nodes[from].id, toId: nodes[to].id,
            relation: "supports", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    }
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        const before = dialog.querySelectorAll(".pz-knowledge-graph-node").length;
        assert.ok(before < 16, "the default view is bounded");
        dialog.querySelector('[data-act="toggle-all"]').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(dialog.querySelectorAll(".pz-knowledge-graph-node").length, 16, "all nodes are shown");
        assert.equal(dialog.querySelectorAll(".pz-knowledge-edge").length, edgePairs.length, "all relationships are drawn");
        assert.match(dialog.textContent, /显示全部 16 个节点/);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("empty boundary field is hidden until the user adds one", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "条件折叠");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "条件折叠依据"});
    const bare = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "无条件节点",
        body: "内容", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const fenced = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "有条件节点",
        body: "内容", conditions: "仅限 1000 V 以下", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        dialog.querySelector(`[data-node-id='${bare.id}']`).dispatchEvent(new window.Event("click"));
        // No empty placeholder box for a node without conditions.
        assert.equal(dialog.querySelector('[data-field="conditions"]'), null);
        const add = dialog.querySelector('[data-act="add-conditions"]');
        assert.ok(add, "there is a way to record conditions");
        add.click();
        const field = dialog.querySelector('textarea[data-field="conditions"]');
        assert.ok(field, "the field appears in place when requested");
        assert.equal(document.activeElement, field);
        field.value = "仅在室温下";
        dialog.querySelector('[data-act="save-node"]').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[bare.id].conditions, "仅在室温下");
        // Existing boundaries are typeset for reading; the source appears only on edit.
        dialog.querySelector(`[data-node-id='${fenced.id}']`).dispatchEvent(new window.Event("click"));
        assert.equal(dialog.querySelector('[data-role="conditions-rendered"]').textContent, "仅限 1000 V 以下");
        assert.equal(dialog.querySelector('textarea[data-field="conditions"]').hidden, true);
        dialog.querySelector('[data-role="conditions-rendered"]').click();
        assert.equal(dialog.querySelector('textarea[data-field="conditions"]').hidden, false);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("candidate accept applies a revision from the dialog", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "候选接受");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "边界实验记录"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "DBA 提高增强驱动力",
        body: "DBA 提高时驱动力上升。", conditions: "DBA ≤ 30 wt%", evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: "DBA 提高先增强、超阈值后减弱。",
        proposedConditions: "≤30 wt% 增强，>40 wt% 减弱", evidenceIds: [evidence.id]});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const button = document.querySelector("[data-candidate-accept]");
        assert.ok(button, "accept button is rendered");
        button.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[node.id].body, "DBA 提高先增强、超阈值后减弱。");
        assert.match(state.nodes[node.id].conditions, />40 wt%/);
        assert.equal(state.maintenanceCandidates[candidate.id].status, "accepted");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("candidate separate keeps the original and adds a conditional claim", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "候选并存");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "高含量实验"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "DBA 提高增强驱动力",
        body: "DBA 提高时驱动力上升。", conditions: "DBA ≤ 30 wt%", evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    const candidate = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id, targetNodeId: node.id,
        proposedKind: "finding", proposedTitle: node.title, proposedBody: "高含量时驱动力下降。",
        proposedConditions: "DBA > 40 wt%", evidenceIds: [evidence.id]});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const button = document.querySelector("[data-candidate-separate]");
        assert.ok(button, "separate button is rendered");
        button.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[node.id].body, "DBA 提高时驱动力上升。", "the original claim is untouched");
        const parallel = Object.values(state.nodes).find(item => item.id !== node.id && item.title === node.title);
        assert.ok(parallel, "the parallel claim exists");
        assert.equal(parallel.conditions, "DBA > 40 wt%");
        assert.equal(state.maintenanceCandidates[candidate.id].status, "separate");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("dispute and refinement candidates show structured review actions", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "结构化候选");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "高含量下输出力下降"});
    const disputed = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "DBA 提高增强驱动力", body: "驱动力随 DBA 含量提高。", evidenceIds: [evidence.id],
        actor: "user", reason: "初始"});
    const refineNode = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "接触角随电压下降", body: "电压升高时接触角减小。", conditions: "低压区",
        evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    const dispute = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id,
        targetNodeId: disputed.id, proposedKind: "finding", proposedTitle: disputed.title, proposedBody: disputed.body,
        evidenceIds: [evidence.id], operation: "record_dispute", stance: "refutes",
        rationale: "高含量区间结果相反", uncertainty: "high"});
    const refine = knowledge.queueKnowledgeMaintenanceCandidate(state, {projectId: project.id,
        targetNodeId: refineNode.id, proposedKind: "finding", proposedTitle: refineNode.title,
        proposedBody: refineNode.body, proposedConditions: "电压 < 1000 V",
        evidenceIds: [evidence.id], operation: "refine_condition", rationale: "边界更窄"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.match(dialog.textContent, /记录分歧/);
        assert.match(dialog.textContent, /立场：反对/);
        assert.match(dialog.textContent, /不确定性：高/);
        assert.match(dialog.textContent, /应用条件细化/);
        // Apply the dispute: the claim becomes contested, body untouched.
        const acceptDispute = dialog.querySelector(`[data-candidate-accept="${dispute.id}"]`);
        assert.ok(acceptDispute);
        acceptDispute.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[disputed.id].status, "contested");
        assert.equal(state.nodes[disputed.id].body, "驱动力随 DBA 含量提高。");
        // Apply the refinement through the dialog: conditions only.
        const acceptRefine = dialog.querySelector(`[data-candidate-accept="${refine.id}"]`);
        assert.ok(acceptRefine);
        acceptRefine.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[refineNode.id].conditions, "电压 < 1000 V");
        assert.equal(state.nodes[refineNode.id].body, "电压升高时接触角减小。");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("coexisting claims show their condition comparison and can navigate to the counterpart", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "条件对照");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "条件对照依据"});
    const first = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "低含量增强驱动力", body: "DBA 低含量时驱动力增强。", conditions: "DBA ≤ 30 wt%",
        evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    const second = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "高含量削弱驱动力", body: "DBA 高含量时驱动力下降。", conditions: "DBA > 40 wt%",
        evidenceIds: [evidence.id], actor: "user", reason: "并存"});
    knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: first.id, toId: second.id,
        relation: "contradicts", condition: "DBA > 40 wt%", evidenceIds: [evidence.id],
        actor: "user", reason: "记录条件下相反"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        dialog.querySelector(`[data-node-id='${first.id}']`).dispatchEvent(new window.Event("click"));
        assert.match(dialog.textContent, /条件对照/);
        assert.match(dialog.textContent, /对方「DBA > 40 wt%」/);
        const navigate = dialog.querySelector(`[data-focus-node='${second.id}']`);
        assert.ok(navigate, "the counterpart is a navigable link");
        navigate.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(dialog.querySelector('[data-field="title"]').value, "高含量削弱驱动力");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("relation card separates object, condition and review status without empty boundaries", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "关系排版");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "关系依据"});
    const first = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept",
        title: "综述范围", body: "研究背景", evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    const second = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept",
        title: "IL/聚合物致动器的应用与功能", body: "应用", evidenceIds: [evidence.id], actor: "user", reason: "初始"});
    knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: first.id, toId: second.id,
        relation: "supports", condition: "综述范围将应用场景作为研究背景", evidenceIds: [evidence.id],
        actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        const dialog = document.querySelector("[data-test-dialog='1']");
        dialog.querySelector(`[data-node-id='${first.id}']`).dispatchEvent(new window.Event("click"));
        const relation = dialog.querySelector(".pz-knowledge-relation");
        assert.equal(relation.querySelector(".pz-knowledge-relation-head .pz-knowledge-link-node").textContent,
            "IL/聚合物致动器的应用与功能");
        assert.equal(relation.querySelector(".pz-knowledge-relation-type").textContent, "支持");
        assert.equal(relation.querySelector(".pz-knowledge-relation-condition-text").textContent,
            "综述范围将应用场景作为研究背景");
        assert.equal(relation.querySelector(".pz-knowledge-relation-boundary"), null);
        assert.equal(relation.querySelector("[data-edge-edit]").closest("details").open, false,
            "rare edit actions stay out of the reading row");
        assert.match(styles.CSS, /\.pz-knowledge-relation-condition[^}]*white-space:nowrap/);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("support review records its condition and shows support vs refute separately", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "语义审阅");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const support = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 2, fingerprint: "hash", quote: "Blocking force rises with DBA below 30 wt%."});
    const against = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 3, fingerprint: "hash", quote: "Blocking force falls above 40 wt% DBA."});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "DBA 与驱动力",
        body: "驱动力随 DBA 变化", evidenceIds: [support.id, against.id], actor: "user", reason: "初始"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        document.querySelector(`[data-support-condition='${support.id}']`).value = "DBA ≤ 30 wt%";
        const input = document.querySelector(`[data-support-review='${support.id}']`);
        input.value = "supports";
        input.dispatchEvent(new window.Event("change", {bubbles: true}));
        await new Promise(resolve => setTimeout(resolve, 0));
        const prompt = document.querySelector("[data-pz-prompt='1']");
        prompt.querySelector("[data-role='pz-prompt-input']").value = "原文明确报告低含量区间力上升";
        prompt.querySelector("[data-act='ok']").click();
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 0));
        const link = Object.values(state.supportLinks).find(item => item.evidenceId === support.id);
        assert.equal(link.condition, "DBA ≤ 30 wt%");
        assert.equal(link.stance, "supports");
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.match(dialog.textContent, /支持 · 条件：DBA ≤ 30 wt%/);
        assert.equal(knowledge.supportAssessment(state, node.id), "supported");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("legacy formula blocks show transcription status and can be verified against the source", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "公式核验");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 5, fingerprint: "hash", quote: "cos(theta) = cos(theta_0) + CV^2/(2*gamma)"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept",
        title: "电润湿模型", body: "正文", evidenceIds: [source.id], actor: "user", reason: "初始"});
    const block = knowledge.addKnowledgeFormula(state, node.id, {latex: "\\cos\\theta=\\cos\\theta_0+CV^2/(2\\gamma)",
        variables: "C 电容", units: "C: F", sourceEvidenceId: source.id});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.match(dialog.textContent, /人工转录；未与 PDF 原式核对/);
        assert.match(dialog.textContent, /单位：C: F/);
        const verify = dialog.querySelector(`[data-verify-formula='${block.id}']`);
        assert.ok(verify, "a located formula offers an explicit verification action");
        verify.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.nodes[node.id].contentBlocks[0].verification, "source-verified");
        assert.match(dialog.textContent, /原文已核验/);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("view modes project the same graph without duplicating nodes", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "视角");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash", quote: "视角证据"});
    const make = (title, conditions) => knowledge.upsertKnowledgeNode(state, {projectId: project.id,
        kind: "finding", title, body: title, conditions, evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const first = make("低含量增强", "DBA ≤ 30 wt%");
    const second = make("高含量相反", "DBA > 40 wt%");
    const noEvidence = make("未附来源的旧认识", undefined);
    noEvidence.evidenceIds = [];
    knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: first.id, toId: second.id,
        relation: "contradicts", condition: "DBA > 40 wt%", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        const nodeIds = () => Array.from(dialog.querySelectorAll(".pz-knowledge-graph-node"))
            .map(node => node.getAttribute("data-node-id"));
        assert.equal(nodeIds().length, 3, "explore view shows all three claims");
        assert.equal(new Set(nodeIds()).size, nodeIds().length, "no duplicate nodes");
        // Evidence view: only claims with usable sources.
        let mode = dialog.querySelector('[data-field="view-mode"]');
        mode.value = "evidence";
        mode.dispatchEvent(new window.Event("change", {bubbles: true}));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(new Set(nodeIds()), new Set([first.id, second.id]));
        assert.equal(new Set(nodeIds()).size, nodeIds().length, "no duplicate nodes in evidence view");
        // Compare view: only the conflicting pair, same node identities.
        mode = dialog.querySelector('[data-field="view-mode"]');
        mode.value = "compare";
        mode.dispatchEvent(new window.Event("change", {bubbles: true}));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(new Set(nodeIds()), new Set([first.id, second.id]));
        assert.match(dialog.textContent, /比较视角/);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("compare view shows the condition table and navigates to the counterpart", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "条件比较");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash", quote: "条件比较证据"});
    const first = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "低含量增强", body: "低含量时增强。", conditions: "DBA ≤ 30 wt%",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const second = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "高含量相反", body: "高含量时下降。", conditions: "DBA > 40 wt%",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: first.id, toId: second.id,
        relation: "contradicts", condition: "DBA > 40 wt%", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {}, undefined, {viewMode: "compare", focusNodeId: first.id});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.match(dialog.textContent, /条件下对照/);
        assert.match(dialog.textContent, /DBA > 40 wt%/);
        assert.match(dialog.textContent, /DBA ≤ 30 wt%/);
        const navigate = dialog.querySelector(`[data-focus-node='${second.id}']`);
        assert.ok(navigate, "the counterpart is navigable");
        navigate.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(dialog.querySelector('[data-field="title"]').value, "高含量相反");
        assert.equal(dialog.querySelector('[data-field="view-mode"]').value, "compare", "navigation keeps the view");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("opening from a question prefills search and selects the entry claim", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "问题入口");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash", quote: "入口证据"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "阳极薄层驱动弯曲", body: "弯曲集中在阳极薄层。", evidenceIds: [evidence.id],
        actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {}, undefined,
            {focusNodeId: node.id, query: "阳极薄层为什么先形变"});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.equal(dialog.querySelector('[data-role="search"]').value, "阳极薄层为什么先形变");
        assert.equal(dialog.querySelector('[data-field="title"]').value, "阳极薄层驱动弯曲");
        assert.equal(dialog.querySelectorAll(".pz-knowledge-graph-node").length, 1, "entry keeps a single graph node");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge view mode and selection are persisted for the project", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "视角保存");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash", quote: "视角保存证据"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "视角保存节点", body: "正文", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const saved = [];
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"}),
        loadKnowledgeView: async () => null,
        saveKnowledgeView: async (projectId, view) => { saved.push({projectId, view}); }}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 320));
        const dialog = document.querySelector("[data-test-dialog='1']");
        const mode = dialog.querySelector('[data-field="view-mode"]');
        mode.value = "evidence";
        mode.dispatchEvent(new window.Event("change", {bubbles: true}));
        await new Promise(resolve => setTimeout(resolve, 320));
        dialog.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        await new Promise(resolve => setTimeout(resolve, 320));
        const last = saved[saved.length - 1];
        assert.equal(last.projectId, project.id);
        assert.equal(last.view.mode, "evidence");
        assert.equal(last.view.selectedNodeId, node.id);
        assert.ok(last.view.box && last.view.box.width > 0, "zoom box is persisted");
        assert.equal(JSON.stringify(state).includes("knowledge-view"), false, "view state is not knowledge");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("reopening restores the last view without an explicit entry", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "视角恢复");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash", quote: "视角恢复证据"});
    const first = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "低含量增强", body: "低含量时增强。", conditions: "DBA ≤ 30 wt%",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const second = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "高含量相反", body: "高含量时下降。", conditions: "DBA > 40 wt%",
        evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: first.id, toId: second.id,
        relation: "contradicts", condition: "DBA > 40 wt%", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"}),
        loadKnowledgeView: async () => ({version: 1, mode: "compare", selectedNodeId: second.id,
            box: {x: 5, y: 6, width: 700, height: 500}, updatedAt: 1}),
        saveKnowledgeView: async () => {}}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 30));
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.equal(dialog.querySelector('[data-field="view-mode"]').value, "compare");
        assert.equal(dialog.querySelector('[data-field="title"]').value, "高含量相反");
        assert.equal(dialog.querySelector('[data-role="graph"]').getAttribute("viewBox"), "5 6 700 500");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("ordinary graph open starts without the previous search filter", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "搜索不继承");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user",
        threadId: "test", messageId: "one", quote: "PVC Gel 变形机理"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept",
        title: "PVC Gel 变形机理", body: "可检索的节点", evidenceIds: [evidence.id],
        actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({}),
        loadKnowledgeView: async () => ({version: 1, mode: "explore", search: "上一轮不相关的长问题", updatedAt: 1}),
        saveKnowledgeView: async () => {}}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 30));
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.equal(dialog.querySelector('[data-role="search"]').value, "");
        assert.ok(dialog.querySelector(`[data-node-id='${node.id}']`), "unfiltered graph remains visible");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("an explicit question entry overrides the stored view and records a path step", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "问题覆盖");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash", quote: "问题覆盖证据"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title: "阳极薄层驱动弯曲", body: "弯曲集中在阳极薄层。", evidenceIds: [evidence.id],
        actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"}),
        loadKnowledgeView: async () => ({version: 1, mode: "compare", showAll: true, updatedAt: 1}),
        saveKnowledgeView: async () => {}}};
    try {
        openKnowledgeDialog(host, project.id, () => {}, undefined,
            {viewMode: "evidence", query: "阳极薄层为什么先形变"});
        await new Promise(resolve => setTimeout(resolve, 30));
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.equal(dialog.querySelector('[data-field="view-mode"]').value, "evidence");
        assert.equal(dialog.querySelector('[data-role="search"]').value, "阳极薄层为什么先形变");
        const trail = knowledge.trailForProject(state, project.id);
        assert.ok(trail, "a question entry records a research path step");
        assert.equal(trail.entries[trail.entries.length - 1].kind, "question");
        assert.match(trail.entries[trail.entries.length - 1].text, /阳极薄层为什么先形变/);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("graph supports keyboard selection, focus, reset and escaping the detail pane", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "键盘导航");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash", quote: "键盘导航证据"});
    const make = title => knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding",
        title, body: `${title} 的正文。`, evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    make("甲节点");
    make("乙节点");
    make("丙节点");
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.ok(dialog.querySelector(".pz-knowledge-columns").classList.contains("is-canvas-only"),
            "no selection means no empty detail pane taking space");
        let canvas = dialog.querySelector(".pz-knowledge-canvas");
        canvas.focus();
        canvas.dispatchEvent(new window.KeyboardEvent("keydown", {key: "ArrowRight", bubbles: true}));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(dialog.querySelector(".pz-knowledge-columns").classList.contains("is-canvas-only"), false,
            "arrow keys select a node and open its detail");
        assert.ok(dialog.querySelector('[data-field="title"]')?.value, "a claim is selected");
        assert.equal(dialog.querySelector(".pz-knowledge-graph-node[aria-selected='true']") !== null, true);
        // Reset zoom returns to the whole drawing, not the old fixed canvas size.
        canvas = dialog.querySelector(".pz-knowledge-canvas");
        canvas.focus();
        canvas.dispatchEvent(new window.KeyboardEvent("keydown", {key: "+", bubbles: true}));
        canvas.dispatchEvent(new window.KeyboardEvent("keydown", {key: "0", bubbles: true}));
        const box = dialog.querySelector('[data-role="graph"]').getAttribute("viewBox").split(" ").map(Number);
        assert.equal(box[0], 0);
        assert.equal(box[1], 0);
        assert.ok(box[2] >= 900, `reset uses the current layout width, got ${box[2]}`);
        // Enter focuses the selected claim; Escape clears the detail pane.
        canvas.focus();
        canvas.dispatchEvent(new window.KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        await new Promise(resolve => setTimeout(resolve, 0));
        const footer = dialog.textContent;
        assert.match(footer, /焦点：/);
        const newCanvas = dialog.querySelector(".pz-knowledge-canvas");
        newCanvas.focus();
        newCanvas.dispatchEvent(new window.KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(dialog.querySelector(".pz-knowledge-columns").classList.contains("is-canvas-only"), true,
            "Escape closes the detail pane instead of leaving an empty column");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("long titles are truncated visually but remain available to assistive tech", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "长标题");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash", quote: "长标题证据"});
    const longTitle = "这是一个非常长的知识标题用于检验图谱标签截断与无障碍名称是否仍然完整可读并且不会挤占其它节点";
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: longTitle,
        body: "正文", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        const label = dialog.querySelector(`[data-node-id='${node.id}'] text`);
        assert.ok(label.textContent.length < longTitle.length, "the visible label is truncated");
        assert.equal(label.textContent.endsWith("…"), true);
        assert.match(dialog.querySelector(`[data-node-id='${node.id}']`).getAttribute("aria-label"), /这是一个非常长的知识标题/);
        assert.match(dialog.querySelector(`[data-node-id='${node.id}'] title`).textContent, /这是一个非常长的知识标题/);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("a restored view that matches nothing falls back to the project overview", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "恢复空视图");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, fingerprint: "hash", quote: "恢复空视图证据"});
    for (const title of ["甲主张", "乙主张", "丙主张"]) {
        knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title,
            body: `${title} 的正文。`, evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    }
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"}),
        loadKnowledgeView: async () => ({version: 1, mode: "explore", search: "完全不存在的词",
            selectedNodeId: "deleted-node", box: {x: 9, y: 9, width: 120, height: 90}, updatedAt: 1}),
        saveKnowledgeView: async () => {}}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 30));
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.equal(dialog.querySelectorAll(".pz-knowledge-graph-node").length, 3,
            "a blank restored filter is replaced by the project overview");
        assert.equal(dialog.querySelector('[data-role="search"]').value, "", "the stale filter is cleared");
        const box = dialog.querySelector('[data-role="graph"]').getAttribute("viewBox").split(" ").map(Number);
        assert.equal(box[0], 0);
        assert.ok(box[2] >= 900, "the stale zoom box is dropped");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge dialog cannot target superseded nodes for new relations", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "关系维护");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "两个概念需要合并"});
    const make = title => knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title,
        body: title, evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const retired = make("旧称");
    const current = make("统一称谓");
    make("另一概念");
    knowledge.mergeKnowledgeNodes(state, retired.id, current.id);
    const host = {store: {state: {knowledge: state}, save: async () => {}, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        const dialog = document.querySelector("[data-test-dialog='1']");
        dialog.querySelector(`[data-node-id='${retired.id}']`).dispatchEvent(new window.Event("click"));
        assert.equal(dialog.querySelector("[data-act='add-edge']"), null);
        dialog.querySelector(`[data-node-id='${current.id}']`).dispatchEvent(new window.Event("click"));
        assert.equal(dialog.querySelector(`[data-field='target'] option[value='${retired.id}']`), null);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge canvas starts full-width and supports zoom, focus and reset without resizing the dialog", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "自由探索");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "从任意概念进入研究网络"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title: "任意入口",
        body: "测试画布交互", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => {}, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        const dialog = document.querySelector("[data-test-dialog='1']");
        assert.ok(dialog.classList.contains("pz-knowledge-shell"), "the outer dialog shell has a stable-size hook");
        assert.equal(dialog.querySelector(".b3-dialog__container").dataset.dialogHeight, "min(800px, 90vh)",
            "the fixed height must reach SiYuan's inline-styled dialog container");
        const css = String(styles.CSS || "");
        assert.match(css, /\.pz-knowledge-shell \.b3-dialog__container \{[^}]*height:min\(800px, 90vh\)/);
        assert.match(css, /\.pz-knowledge-shell \.b3-dialog__body \{[^}]*min-height:0/);
        assert.match(css, /\.pz-knowledge-graph-node:focus-visible \{ outline:none !important; \}/);
        assert.ok(dialog.querySelector(".pz-knowledge-columns.is-canvas-only"));
        const svg = dialog.querySelector('[data-role="graph"]');
        assert.equal(svg.getAttribute("viewBox"), "0 0 900 600");
        svg.dispatchEvent(new window.WheelEvent("wheel", {deltaY: -100, bubbles: true, cancelable: true}));
        assert.notEqual(svg.getAttribute("viewBox"), "0 0 900 600");
        dialog.querySelector(".pz-knowledge-canvas").dispatchEvent(new window.KeyboardEvent("keydown", {key: "0", bubbles: true}));
        assert.equal(svg.getAttribute("viewBox"), "0 0 900 600");
        dialog.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        assert.equal(dialog.querySelector(".pz-knowledge-columns.is-canvas-only"), null);
        const selected = dialog.querySelector(`[data-node-id='${node.id}']`);
        assert.ok(selected.classList.contains("is-selected"));
        assert.ok(selected.querySelector("circle"), "selection keeps a circular node");
        assert.equal(selected.querySelector("rect"), null, "selection does not draw a square box");
        dialog.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        const focused = dialog.querySelector('[data-role="graph"]').getAttribute("viewBox").split(" ").map(Number);
        assert.ok(focused[2] < 900, "a second click focuses the selected node");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("a large knowledge graph opens compactly and supports focus history", () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "局部探索");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "用于局部探索的笔记"});
    const nodes = Array.from({length: 32}, (_, index) => knowledge.upsertKnowledgeNode(state, {projectId: project.id,
        kind: "concept", title: `节点 ${index}`, body: `内容 ${index}`, evidenceIds: [evidence.id], actor: "user",
        reason: "测试"}, index + 1));
    knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: nodes[31].id, toId: nodes[0].id,
        relation: "similar", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: nodes[0].id, toId: nodes[1].id,
        relation: "similar", evidenceIds: [evidence.id], actor: "user", reason: "测试"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        const dialog = document.querySelector("[data-test-dialog='1']");
        const overviewCount = dialog.querySelectorAll("[data-node-id]").length;
        assert.ok(overviewCount <= 24 && overviewCount >= 12);
        dialog.querySelector(`[data-node-id='${nodes[31].id}']`).dispatchEvent(new window.Event("click"));
        dialog.querySelector(`[data-node-id='${nodes[31].id}']`).dispatchEvent(new window.Event("click"));
        assert.equal(dialog.querySelectorAll("[data-node-id]").length, 3);
        assert.ok(dialog.querySelector(`[data-node-id='${nodes[1].id}']`), "the second-hop node is available");
        dialog.dispatchEvent(new window.KeyboardEvent("keydown", {key: "ArrowLeft", altKey: true, bubbles: true,
            cancelable: true}));
        assert.equal(dialog.querySelectorAll("[data-node-id]").length, overviewCount);
        dialog.dispatchEvent(new window.KeyboardEvent("keydown", {key: "ArrowRight", altKey: true, bubbles: true,
            cancelable: true}));
        assert.equal(dialog.querySelectorAll("[data-node-id]").length, 3);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge source can be reviewed as merely mentioning a claim", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "证据审阅");
    knowledge.assignPdfToProject(state, project.id, "pdf-a");
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: "pdf-a",
        page: 1, quote: "This passage mentions the topic without proving the proposed claim", fingerprint: "hash"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: "待核验主张",
        body: "该论断仍待核对", evidenceIds: [source.id], actor: "ai", reason: "候选"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        const input = document.querySelector(`[data-support-review='${source.id}']`);
        input.value = "mentions";
        input.dispatchEvent(new window.Event("change", {bubbles: true}));
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(knowledge.supportAssessment(state, node.id), "unreviewed", "a mention cannot certify support");
        assert.ok(Object.values(state.supportLinks).some(link => link.nodeId === node.id
            && link.evidenceId === source.id && link.reviewState === "reviewed" && link.stance === "mentions"));
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("a relation stays a candidate until the user records an explicit review reason", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "关系审阅");
    const source = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t",
        messageId: "m", quote: "用户记录了一条需要核查的关系"});
    const make = title => knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "concept", title,
        body: title, evidenceIds: [source.id], actor: "user", reason: "测试"});
    const a = make("节点甲");
    const b = make("节点乙");
    const edge = knowledge.upsertKnowledgeEdge(state, {projectId: project.id, fromId: a.id, toId: b.id,
        relation: "similar", evidenceIds: [source.id], actor: "ai", reason: "候选"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        document.querySelector(`[data-node-id='${a.id}']`).dispatchEvent(new window.Event("click"));
        document.querySelector(`[data-edge-review='${edge.id}']`).click();
        await new Promise(resolve => setTimeout(resolve, 0));
        const prompt = document.querySelector("[data-pz-prompt='1']");
        assert.ok(prompt);
        prompt.querySelector("[data-role='pz-prompt-input']").value = "用户对照原始材料后认为两者定义一致";
        prompt.querySelector("[data-act='ok']").click();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(state.edges[edge.id].validation, "reviewed");
        assert.match(state.edges[edge.id].reviewNote, /原始材料/);
    } finally {
        document.querySelectorAll("[data-test-dialog='1'], [data-pz-prompt='1']").forEach(item => item.remove());
    }
});

test("research-question filter groups claims across PDFs without changing their identities", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "主题视图");
    for (const pdf of ["pdf-a", "pdf-b"]) knowledge.assignPdfToProject(state, project.id, pdf);
    const nodes = ["pdf-a", "pdf-b"].map((pdf, i) => {
        const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "pdf", attachmentId: pdf,
            page: i + 1, fingerprint: `hash-${i}`, quote: `source ${i}`});
        return knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "finding", title: `不同论文主张 ${i}`,
            body: `不同来源 ${i}`, researchQuestion: "PVC Gel 如何变形？", evidenceIds: [evidence.id], actor: "user", reason: "test"});
    });
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "其他主题"});
    knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "idea", title: "其他主题", body: "其他主题",
        evidenceIds: [evidence.id], actor: "user", reason: "test"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({"pdf-a": "hash-0", "pdf-b": "hash-1"})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        await new Promise(resolve => setTimeout(resolve, 0));
        const dialog = document.querySelector("[data-test-dialog='1']");
        const filter = dialog.querySelector('[data-field="research-question-filter"]');
        assert.ok([...filter.options].some(option => option.value === "PVC Gel 如何变形？"));
        filter.value = "PVC Gel 如何变形？";
        filter.dispatchEvent(new window.Event("change", {bubbles: true}));
        assert.equal(dialog.querySelectorAll(".pz-knowledge-graph-node").length, 2);
        assert.ok(nodes.every(node => dialog.querySelector(`[data-node-id='${node.id}']`)));
        assert.equal(Object.keys(state.nodes).length, 3, "a view never duplicates or rewrites graph nodes");
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});

test("knowledge type and editable title share one compact identity row", async () => {
    const state = knowledge.emptyKnowledgeState();
    const project = knowledge.createKnowledgeProject(state, "紧凑详情");
    const evidence = knowledge.recordEvidence(state, {projectId: project.id, origin: "user", threadId: "t", messageId: "m", quote: "材料方法"});
    const node = knowledge.upsertKnowledgeNode(state, {projectId: project.id, kind: "method", title: "材料方法",
        body: "材料方法", evidenceIds: [evidence.id], actor: "user", reason: "test"});
    const host = {store: {state: {knowledge: state}, save: async () => true, getAttachment: () => null,
        knowledgeFingerprints: async () => ({})}};
    try {
        openKnowledgeDialog(host, project.id, () => {});
        document.querySelector(`[data-node-id='${node.id}']`).dispatchEvent(new window.Event("click"));
        const row = document.querySelector(".pz-knowledge-identity");
        assert.equal(row.querySelector(".pz-knowledge-kind").textContent, "方法");
        assert.equal(row.querySelector('[data-field="title"]').value, "材料方法");
        assert.equal(row.querySelector('[data-field="title"]').getAttribute("aria-label"), "知识标题");
        assert.equal([...document.querySelectorAll(".pz-knowledge-fields > label")].some(label =>
            /^类型|^标题/.test(label.textContent.trim())), false);
    } finally {
        document.querySelectorAll("[data-test-dialog='1']").forEach(item => item.remove());
    }
});
