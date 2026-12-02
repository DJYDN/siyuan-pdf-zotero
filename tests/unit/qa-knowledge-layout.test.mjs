import test from "node:test";
import assert from "node:assert/strict";

const {layoutKnowledgeGraph, selectKnowledgeView, truncateLabel, estimateLabelWidth} = await import("../../.test-build/ui-knowledge-layout.mjs");

function graph(count, edges = []) {
    return {
        nodes: Array.from({length: count}, (_, index) => ({id: `n${index}`, title: `知识节点标题第${index}号用于布局验证`})),
        edges,
    };
}

test("truncateLabel keeps short titles and ellipsizes long ones", () => {
    assert.equal(truncateLabel("短标题"), "短标题");
    const long = truncateLabel("这是一个很长很长的知识节点标题需要截断");
    assert.equal(long.length, 13);
    assert.ok(long.endsWith("…"));
    assert.equal(truncateLabel("  a   b  "), "a b");
});

test("estimateLabelWidth counts CJK wider than latin", () => {
    assert.ok(estimateLabelWidth("知识图谱") > estimateLabelWidth("graph"));
});

test("layout is deterministic", () => {
    const {nodes, edges} = graph(14, [{fromId: "n0", toId: "n3"}, {fromId: "n3", toId: "n7", relation: "supports"}]);
    const first = layoutKnowledgeGraph(nodes, edges);
    const second = layoutKnowledgeGraph(nodes, edges);
    assert.deepEqual(first.nodes, second.nodes);
    assert.equal(first.width, 900);
    assert.equal(first.height, 600);
});

test("circles never overlap for a dense graph", () => {
    const edges = Array.from({length: 24}, (_, index) => ({fromId: `n${index % 16}`, toId: `n${(index * 3 + 1) % 16}`}));
    const {nodes} = graph(16, edges);
    const {nodes: placed} = layoutKnowledgeGraph(nodes, edges);
    assert.equal(placed.length, 16);
    for (let i = 0; i < placed.length; i += 1) {
        for (let j = i + 1; j < placed.length; j += 1) {
            const distance = Math.hypot(placed[i].x - placed[j].x, placed[i].y - placed[j].y);
            assert.ok(distance >= placed[i].r + placed[j].r, `nodes ${placed[i].id}/${placed[j].id} overlap (${distance.toFixed(1)})`);
        }
    }
});

test("labels stay inside the viewBox and do not overlap each other", () => {
    const {nodes, edges} = graph(16, Array.from({length: 12}, (_, index) => ({fromId: "n0", toId: `n${index + 1}`})));
    const layout = layoutKnowledgeGraph(nodes, edges);
    const boxes = layout.nodes.map(node => ({
        id: node.id, x: node.labelX, y: node.labelY - 6, w: node.labelWidth, h: 14,
    }));
    for (const box of boxes) {
        assert.ok(box.x - box.w / 2 >= 0 && box.x + box.w / 2 <= layout.width, `${box.id} label leaves horizontally`);
        assert.ok(box.y >= 0 && box.y + box.h <= layout.height, `${box.id} label leaves vertically`);
    }
    for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
            const overlapX = Math.abs(boxes[i].x - boxes[j].x) < (boxes[i].w + boxes[j].w) / 2 - 1;
            const overlapY = Math.abs(boxes[i].y - boxes[j].y) < (boxes[i].h + boxes[j].h) / 2 - 1;
            assert.ok(!(overlapX && overlapY), `labels ${boxes[i].id}/${boxes[j].id} overlap`);
        }
    }
});

test("layout handles a single node and an empty graph", () => {
    const single = layoutKnowledgeGraph([{id: "only", title: "唯一节点"}], []);
    assert.equal(single.nodes.length, 1);
    assert.ok(single.nodes[0].x > 0 && single.nodes[0].x < single.width);
    assert.ok(single.nodes[0].y > 0 && single.nodes[0].y < single.height);
    const empty = layoutKnowledgeGraph([], []);
    assert.deepEqual(empty.nodes, []);
});

test("layout ignores edges that point outside the visible node set", () => {
    const layout = layoutKnowledgeGraph(
        [{id: "a", title: "甲"}, {id: "b", title: "乙"}],
        [{fromId: "a", toId: "ghost"}, {fromId: "a", toId: "a"}],
    );
    assert.equal(layout.nodes.length, 2);
    assert.equal(layout.width, 900);
});

test("large projects start with a bounded overview and focus reveals two-hop neighbours", () => {
    const nodes = Array.from({length: 40}, (_, index) => ({id: `n${index}`, title: `主题 ${index}`, updatedAt: index}));
    const edges = [{fromId: "n39", toId: "n1"}, {fromId: "n1", toId: "n0"}];
    const overview = selectKnowledgeView(nodes, edges, {limit: 24});
    assert.ok(overview.includes("n39"));
    assert.ok(overview.length <= 24);
    assert.equal(selectKnowledgeView(nodes.slice(0, 20), [], {limit: 24}).length, 12,
        "even medium projects should not fill the canvas with unrelated nodes");
    const focused = selectKnowledgeView(nodes, edges, {focusId: "n39", limit: 24});
    assert.deepEqual(focused, ["n39", "n1", "n0"]);
    assert.ok(!focused.includes("n38"), "unrelated recent memories should not fill a focused view");
});

test("overview prefers connected nodes so relationships stay visible", () => {
    const nodes = Array.from({length: 40}, (_, index) => ({id: `n${index}`, title: `节点 ${index}`, updatedAt: index}));
    const edges = [{fromId: "n2", toId: "n7"}, {fromId: "n7", toId: "n20"}];
    const view = selectKnowledgeView(nodes, edges, {limit: 24});
    const visible = new Set(view);
    const shownEdges = edges.filter(edge => visible.has(edge.fromId) && visible.has(edge.toId));
    assert.ok(shownEdges.length >= 1, "overview must include at least one relationship, not only isolated dots");
});

test("search can enter through an alias and reveals its immediate context", () => {
    const nodes = [{id: "a", title: "标准术语", aliases: ["别名入口"], updatedAt: 1},
        {id: "b", title: "相关方法", updatedAt: 2}, {id: "c", title: "无关内容", updatedAt: 3}];
    assert.deepEqual(selectKnowledgeView(nodes, [{fromId: "a", toId: "b"}], {query: "别名入口"}), ["a", "b"]);
});

test("a 120-node project lays out within a practical time budget", () => {
    const nodes = Array.from({length: 120}, (_, index) => ({id: `n${index}`, title: `节点 ${index}`}));
    const edges = Array.from({length: 119}, (_, index) => ({fromId: `n${index}`, toId: `n${index + 1}`, relation: "supports"}));
    const started = performance.now();
    const layout = layoutKnowledgeGraph(nodes, edges, {width: 2400, height: 1600, labelChars: 8});
    const duration = performance.now() - started;
    assert.equal(layout.nodes.length, 120);
    assert.ok(layout.nodes.every(node => Number.isFinite(node.x) && Number.isFinite(node.y) && node.r > 0));
    assert.ok(duration < 3000, `layout took ${duration.toFixed(0)}ms`);
    assert.ok(layout.width >= 2400 && layout.height >= 1600);
});

test("expanding a local view keeps existing node coordinates stable", () => {
    const nodes = [{id: "a", title: "甲"}, {id: "b", title: "乙"}, {id: "c", title: "丙"}];
    const first = layoutKnowledgeGraph(nodes, [{fromId: "a", toId: "b"}]);
    const previous = Object.fromEntries(first.nodes.map(node => [node.id, {x: node.x, y: node.y}]));
    const second = layoutKnowledgeGraph([...nodes, {id: "d", title: "丁"}],
        [{fromId: "a", toId: "b"}, {fromId: "b", toId: "d"}], {previous});
    for (const node of first.nodes) {
        const after = second.nodes.find(item => item.id === node.id);
        assert.equal(after.x, node.x);
        assert.equal(after.y, node.y);
    }
});
