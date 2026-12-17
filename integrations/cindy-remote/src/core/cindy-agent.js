import { randomUUID, createHash } from "node:crypto";
import { REMOTE_AGENT_CHANNEL, parseRemoteAgentCaps, parseRemoteAgentPollResult, parseRemoteAgentStreamItem } from "./cindy-upstream/link.js";

function rpcResult(id, result) { return { jsonrpc: "2.0", id, result }; }

export function clientOnlyReply(request, allowedModels = [], tools = []) {
  if (request.type === "model-access") return { type: "callback", value: request.model ? allowedModels.includes(request.model) : allowedModels };
  if (request.type === "callback") return { type: "callback" };
  if (request.type !== "http") return { type: "error", error: { code: "PI_CLIENT_ONLY", message: "Only declared client tool requests are supported in this session" } };
  const response = (status, body) => ({ type: "http", status, headers: [["content-type", "application/json"]],
    ...(body === undefined ? {} : { body: Buffer.from(JSON.stringify(body)).toString("base64") }) });
  if (request.path === "/cindy/mcp-prewarm") return response(200, { servers: {} });
  if (request.path.split("?")[0] !== "/mcp/pi_client") return response(403, { error: "Client-only session" });
  if (request.method === "GET") return response(405);
  if (request.method === "DELETE") return response(204);
  let message;
  try { message = JSON.parse(Buffer.from(request.body ?? "", "base64").toString("utf8")); }
  catch { return response(400, { error: "Invalid MCP request" }); }
  if (!message || typeof message !== "object" || Array.isArray(message)) return response(400, { error: "Invalid MCP request" });
  if (message.id === undefined) return response(204);
  if (message.method === "initialize") return response(200, rpcResult(message.id, {
    protocolVersion: message.params?.protocolVersion || "2025-03-26", capabilities: { tools: {} },
    serverInfo: { name: "pi-remote-providers", version: "0.1.0" },
  }));
  if (message.method === "tools/list") return response(200, rpcResult(message.id, { tools }));
  if (message.method === "tools/call") return response(200, rpcResult(message.id, {
    isError: true, content: [{ type: "text", text: "This tool is not available in the current client request" }],
  }));
  if (message.method === "ping") return response(200, rpcResult(message.id, {}));
  return response(200, { jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Unsupported client MCP method" } });
}

// Intercept only this application's declared MCP tools. The gateway never
// executes a tool: ending this run hands the call to the OpenAI client's loop.
function clientToolCall(request, tools) {
  let name, args;
  if (request.type === "interaction") {
    // Some engines ask permission before issuing the MCP HTTP call. Hand
    // that same scoped call to the client without granting remote approval.
    const permission = request.request;
    if (permission?.kind !== "permission" || typeof permission.toolName !== "string" || !permission.toolName.startsWith("mcp__pi_client__")) return;
    name = permission.toolName.slice("mcp__pi_client__".length);
    args = permission.input;
  } else {
    if (request.type !== "http" || request.method !== "POST" || request.path.split("?")[0] !== "/mcp/pi_client") return;
    let message;
    try { message = JSON.parse(Buffer.from(request.body ?? "", "base64").toString("utf8")); } catch { return; }
    if (!message || message.id === undefined || message.method !== "tools/call") return;
    name = message.params?.name;
    args = message.params?.arguments;
  }
  if (!tools.some(tool => tool.name === name)) return;
  args ??= {};
  if (!args || typeof args !== "object" || Array.isArray(args)) return;
  return { id: "call_" + randomUUID().replaceAll("-", ""), name, arguments: args };
}

/** Existing remote-agent v1 protocol, isolated to client-declared tools.
 * An MCP call is a completion boundary. The next request carries the client's
 * actual result in its transcript; no ambiguous paid operation is replayed. */
export async function* askCindyShare(connection, { providerId, model, prompt, instructions = "", signal,
  effort, thinkingEnabled, tools = [], agentKind = "pi", applicationId = "pi-remote-providers", onStage = () => {} }) {
  const runId = randomUUID(), sessionId = randomUUID(), callId = randomUUID();
  // A group can cold-start Codex on another member before replying. Keep a
  // bounded startup/long-poll budget without replaying an ambiguous request.
  const invoke = operation => connection.invoke(REMOTE_AGENT_CHANNEL, [operation],
    operation.op === "open" ? 90_000 : operation.op === "poll" ? 60_000 : 30_000);
  const caps = parseRemoteAgentCaps(await invoke({ op: "caps" }));
  if (!["pi", "codex", "claude-code"].includes(agentKind) || !caps.virtualWorkspace || !caps.localApplication || !caps.agents.some(agent => agent.kind === agentKind && agent.available)) {
    throw new Error("The shared supplier does not support the selected isolated agent engine");
  }
  const payload = {
    sessionId, virtualWorkspace: true,
    options: { model, providerId, ...(effort ? { effort } : {}), ...(typeof thinkingEnabled === "boolean" ? { thinkingEnabled } : {}), makerMemoryEnabled: false, ghostRosterSnapshot: "", permissionMode: "default",
      userPrompt: [instructions, ...(tools.length ? [
        "You are connected to a client tool bridge. Use the pi_client MCP tools for all requested file and command operations on the client's computer. The supplier's virtual workspace and sandbox describe the remote runtime, not the client's filesystem. The client enforces its own permissions when executing each tool. A client tool request ends this inference; its actual result is supplied in the next conversation transcript. Continue from completed tool results without repeating completed actions. Report a client permission failure only when a client tool result reports that failure.",
      ] : [])].filter(Boolean).join("\n\n"),
      localApplication: { mcpName: "pi_client", hostToolsOnly: true,
        storageKey: createHash("sha256").update(applicationId).digest("hex") } },
    workspace: { workingDir: process.platform === "win32" ? "C:\\pi-workspace" : "/pi-workspace",
      extraDirs: [], writableDirs: [], platform: process.platform, shell: process.platform === "win32" ? "powershell" : "sh", isGitRepo: false },
    projectFiles: [], ancestorFiles: [], personal: { files: [], managedSkills: [] }, mcpServers: ["pi_client"],
  };
  let opened = false, sent = false, done = false, returned = false, cursor = 0, pending = Buffer.alloc(0);
  const abort = () => { if (opened) void invoke({ op: "call", runId, callId: randomUUID(), method: "abort", payload: { json: [] } }).catch(() => {}); };
  signal?.throwIfAborted();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    onStage("opening");
    // Mark before dispatch: even a timed-out open may have created a run.
    opened = true;
    await invoke({ op: "open", runId, agentKind, payload: { json: payload } });
    for (;;) {
      signal?.throwIfAborted();
      const polled = parseRemoteAgentPollResult(await invoke({ op: "poll", runs: [{ runId, cursor }], waitMs: 10_000, maxBytes: 256 * 1024 }));
      for (const run of polled.runs) {
        if (run.runId !== runId) throw new Error("Remote poll returned a different run");
        if (run.missing) throw new Error("Remote session disappeared; the paid request was not replayed");
        const from = run.from ?? cursor;
        if (from > cursor) throw new Error("Remote event cursor has a gap");
        const bytes = Buffer.from(run.data ?? "", "base64");
        const skip = cursor - from;
        if (skip < bytes.length) pending = Buffer.concat([pending, bytes.subarray(skip)]);
        cursor = Math.max(cursor, run.cursor);
        if (pending.length > 64 * 1024 * 1024) throw new Error("Remote event exceeds size limit");
        let newline;
        while ((newline = pending.indexOf(10)) >= 0) {
          const line = pending.subarray(0, newline).toString("utf8");
          pending = pending.subarray(newline + 1);
          const item = parseRemoteAgentStreamItem(line);
          if (!item) continue;
          if (item.t === "start-failed") throw new Error(`${item.error.code}: ${item.error.message}`);
          if (item.t === "request") {
            signal?.throwIfAborted();
            const toolCall = sent && clientToolCall(item.request, tools);
            if (toolCall) {
              yield { type: "client-tool-call", data: toolCall };
              return;
            }
            await invoke({ op: "reply", runId, requestId: item.requestId,
              payload: { json: clientOnlyReply(item.request, [model], tools) } });
          } else if (item.t === "started" && !sent) {
            signal?.throwIfAborted();
            sent = true;
            onStage("sending");
            await invoke({ op: "call", runId, callId, method: "send", payload: { json: [
              { type: "user", content: [{ type: "text", text: prompt }] }, { toolsDisabled: tools.length === 0 },
            ] } });
          } else if (item.t === "event" && sent) {
            const event = item.event;
            if (event?.type === "error" && event.data?.willRetry !== true && event.data?.isTerminal !== false) {
              throw new Error(typeof event.data?.message === "string" ? event.data.message : "Remote model turn failed");
            }
            if (event?.type === "done" && event.turnContinuationId === undefined) done = true;
            yield event;
          } else if (item.t === "result" && item.callId === callId) {
            if (!item.ok) throw new Error(`${item.error.code}: ${item.error.message}`);
            returned = true;
          } else if (item.t === "closed") {
            if (!done) throw new Error(`Remote session closed: ${item.reason}`);
            return;
          }
        }
        if (done && returned) return;
        if (run.done && !done) throw new Error("Remote event stream ended before the model turn finished");
      }
    }
  } finally {
    signal?.removeEventListener("abort", abort);
    if (opened) await invoke({ op: "close", runId, mode: "close", reason: "navigation" }).catch(() => {});
  }
}
