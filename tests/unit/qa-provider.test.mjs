import test from "node:test";
import assert from "node:assert/strict";

test("Q&A retries an empty reasoning stream with enough output budget for an answer", async () => {
    const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const oldFetch = globalThis.fetch;
    const requests = [];
    Object.defineProperty(globalThis, "window", {configurable: true, value: {
        setTimeout,
        clearTimeout,
        siyuan: {config: {ai: {
            agent: {modelId: "reasoning-model"},
            providers: [{enabled: true, baseURL: "https://example.invalid", protocol: "openai",
                models: [{id: "reasoning-model", name: "deepseek-flash"}]}],
        }}},
    }});
    globalThis.fetch = async (_url, options) => {
        const body = JSON.parse(options.body);
        requests.push(body);
        if (body.stream) {
            return new Response('data: {"choices":[{"delta":{"reasoning_content":"thinking"},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
                {headers: {"Content-Type": "text/event-stream"}});
        }
        return new Response(JSON.stringify({choices: [{message: {content: "这是回答。"}}]}),
            {headers: {"Content-Type": "application/json"}});
    };
    try {
        const {chatWithSiyuanAIStream} = await import("../../.test-build/automation-provider.mjs");
        const deltas = [];
        const answer = await chatWithSiyuanAIStream([{role: "user", content: "如果是电阻信号？"}], "",
            (_delta, full) => deltas.push(full));
        assert.equal(answer, "这是回答。");
        assert.equal(deltas.at(-1), answer);
        assert.deepEqual(requests.map(request => request.max_tokens), [8192, 8192]);
    } finally {
        if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
        else delete globalThis.window;
        globalThis.fetch = oldFetch;
    }
});
