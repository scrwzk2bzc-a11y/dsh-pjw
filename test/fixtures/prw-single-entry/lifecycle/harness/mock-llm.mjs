// Deterministic OpenAI-compatible mock LLM for isolated DSH spikes/QA.
// Speaks SSE chat.completions; records every request body (system prompt, tools, messages).
import http from "node:http";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sseChunk(res, base, delta, finishReason = null, extra = {}) {
  res.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta, finish_reason: finishReason }], ...extra })}\n\n`);
}

export async function startMockLlm({ host = "127.0.0.1", port = 0, script }) {
  const requests = [];
  let onRequest = null;
  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const raw = Buffer.concat(chunks).toString("utf8");
      if (req.method !== "POST" || !/\/chat\/completions$/.test(req.url ?? "")) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "mock-llm: only POST /v1/chat/completions is served" } }));
        return;
      }
      let body;
      try { body = JSON.parse(raw || "{}"); } catch { body = { _raw: raw }; }
      const index = requests.length;
      const entry = { index, receivedAt: Date.now(), url: req.url, model: body.model ?? null, stream: body.stream ?? null, headers: { "x-request-id": req.headers["x-request-id"] ?? null }, body };
      requests.push(entry);
      if (onRequest) { try { onRequest(entry); } catch { /* observer errors never affect the mock */ } }
      let decision;
      try { decision = await script({ index, body, entry, requests }); } catch (error) { decision = { error: String(error?.stack ?? error) }; }
      entry.decision = decision ?? { content: "" };
      if (decision?.delayMs) await sleep(decision.delayMs);
      if (decision?.httpError) {
        res.writeHead(decision.httpError.status ?? 500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: decision.httpError.message ?? "mock error", type: "mock_error" } }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive" });
      const id = `chatcmpl-mock-${index}`;
      const created = Math.floor(Date.now() / 1000);
      const model = body.model ?? "mock-1";
      const base = { id, object: "chat.completion.chunk", created, model };
      const delta0 = { role: "assistant" };
      if (decision?.reasoning) {
        sseChunk(res, base, { ...delta0, reasoning_content: decision.reasoning });
      }
      if (decision?.content) {
        sseChunk(res, base, { ...delta0, content: decision.content });
      }
      if (Array.isArray(decision?.toolCalls)) {
        for (let i = 0; i < decision.toolCalls.length; i += 1) {
          const call = decision.toolCalls[i];
          sseChunk(res, base, {
            ...delta0,
            tool_calls: [{
              index: i,
              id: call.id ?? `call_${index}_${i}`,
              type: "function",
              function: { name: call.name, arguments: typeof call.arguments === "string" ? call.arguments : JSON.stringify(call.arguments ?? {}) },
            }],
          });
        }
      }
      const finish = decision?.finish_reason ?? (decision?.toolCalls?.length ? "tool_calls" : "stop");
      sseChunk(res, base, {}, finish, { usage: { prompt_tokens: 1000, completion_tokens: 20, total_tokens: 1020 } });
      res.write("data: [DONE]\n\n");
      res.end();
    } catch (error) {
      try {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: String(error?.stack ?? error) } }));
      } catch { /* socket already closed */ }
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve());
  });
  const address = server.address();
  return {
    url: `http://${host}:${address.port}/v1`,
    port: address.port,
    requests,
    // Convenience: extract the model-visible view of one request.
    view(index) {
      const entry = requests[index];
      if (!entry) return null;
      const body = entry.body ?? {};
      const system = (body.messages ?? []).filter((m) => m.role === "system" || m.role === "developer").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
      const tools = (body.tools ?? []).map((t) => t?.function?.name ?? t?.name ?? null).filter(Boolean);
      return { index, system, tools, messages: body.messages ?? [], toolChoice: body.tool_choice ?? null };
    },
    onRequest(fn) { onRequest = fn; },
    close() { return new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); }); },
  };
}

export { sleep };
