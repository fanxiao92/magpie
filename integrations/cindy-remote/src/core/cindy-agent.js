import manifest from "../../package.json" with { type: "json" };
import { confirmedClose } from "../compact-checkpoints.js";
import { chunkSize, uploadChunks } from "../chunk-upload.js";
import { userMessage, toolContent } from "../images.js";
import { setTimeout as sleep } from "node:timers/promises";
import { gzip } from "node:zlib";
import { promisify, isDeepStrictEqual } from "node:util";
import { randomUUID, createHash } from "node:crypto";
import { REMOTE_AGENT_CHANNEL, parseRemoteAgentCaps, parseRemoteAgentPollResult, parseRemoteAgentStreamItem } from "./cindy-upstream/link.js";
import { classifyFailure, diagnosticError, clientError } from "../diagnostics.js";
import { createPollRecovery, describeOpenFailure, untilCancelled, validGroupSwitchToken } from "../recovery.js";
import { boundedOnAbort } from "../turn-deadline.js";

const compress = promisify(gzip);

// The guest envelope may redact the cause. REMOTE_AGENT_UNAVAILABLE
// includes revoked access. Never infer a transient error from its message.
function startupReason(code) {
  switch (code) {
    case "REMOTE_AGENT_BUSY": case "HOST_BUSY": case "SERVER_BUSY":
    case "TEMPORARILY_UNAVAILABLE": case "DIRECT_CAPACITY_FULL": case "DIRECT_QUEUE_FULL":
      return "start_busy";
    case "REMOTE_AGENT_PROVIDER_NOT_ALLOWED": case "REMOTE_AGENT_RESHARE_NOT_ALLOWED":
    case "REMOTE_AGENT_ACCOUNT_CHANGED": case "UNAUTHORIZED": case "ACCESS_REVOKED":
    case "FORBIDDEN": case "TOKEN_EXPIRED": return "start_denied";
    case "NO_SUBSCRIPTION": case "SUBSCRIPTION_REQUIRED": case "SUBSCRIPTION_EXPIRED":
      return "subscription_required";
    case "RATE_LIMITED": case "USAGE_LIMIT": return "start_limited";
    default: return "remote_start_failed";
  }
}

// Mirror Cindy runClient: send a reference only after all gzip chunks are acknowledged.
async function preparePayload(json, caps, invoke, signal, diagnostics, connection) {
  const text = JSON.stringify(json);
  if (Buffer.byteLength(text) <= 64 * 1024) return { json };
  signal?.throwIfAborted();
  const data = await compress(text);
  if (data.length > (caps.maxPayloadBytes ?? 64 * 1024 * 1024)) throw diagnosticError("payload_too_large");
  const size = chunkSize(data.length, caps.uploadChunkBytes);
  const chunks = Math.ceil(data.length / size);
  if (!Number.isSafeInteger(size) || size < 1 || chunks > 128) throw diagnosticError("payload_too_large");
  const uploadId = randomUUID();
  diagnostics?.mark({ upload_bytes: data.length, upload_chunks: chunks });
  await uploadChunks(connection, chunks, index => invoke({
    op: "upload", uploadId, index, data: data.subarray(index * size, (index + 1) * size).toString("base64"),
  }), signal, diagnostics);
  signal?.throwIfAborted();
  return { uploadId, chunks, bytes: data.length };
}

function rpcResult(id, result) { return { jsonrpc: "2.0", id, result }; }

export function clientOnlyReply(request, allowedModels = [], tools = [], textGuest = false) {
  if (request.type === "model-access") return { type: "callback", value: request.model ? allowedModels.includes(request.model) : allowedModels };
  if (request.type === "callback") return { type: "callback" };
  if (request.type !== "http") return { type: "error", error: { code: "PI_CLIENT_ONLY", message: "Only declared client tool requests are supported in this session" } };
  const response = (status, body) => ({ type: "http", status, headers: [["content-type", "application/json"]],
    ...(body === undefined ? {} : { body: Buffer.from(JSON.stringify(body)).toString("base64") }) });
  if (request.path === "/cindy/mcp-prewarm") return response(200, { servers: {} });
  // A text-only ACP guest has an empty controller MCP server. It has no
  // file, command, approval, or Pi tool implementation, even on a raw call.
  if (textGuest) tools = [];
  if (request.path.split("?")[0] !== (textGuest ? "/mcp/cindy_exec" : "/mcp/pi_client")) return response(403, { error: "Client-only session" });
  if (request.method === "GET") return response(405);
  if (request.method === "DELETE") return response(204);
  let message;
  try { message = JSON.parse(Buffer.from(request.body ?? "", "base64").toString("utf8")); }
  catch { return response(400, { error: "Invalid MCP request" }); }
  if (!message || typeof message !== "object" || Array.isArray(message)) return response(400, { error: "Invalid MCP request" });
  if (message.id === undefined) return response(204);
  if (message.method === "initialize") return response(200, rpcResult(message.id, {
    protocolVersion: message.params?.protocolVersion || "2025-03-26", capabilities: { tools: {} },
    serverInfo: { name: manifest.name, version: manifest.version },
  }));
  if (message.method === "tools/list") return response(200, rpcResult(message.id, { tools }));
  if (message.method === "tools/call") return response(200, rpcResult(message.id, {
    isError: true, content: [{ type: "text", text: "This tool is not available in the current client request" }],
  }));
  if (message.method === "ping") return response(200, rpcResult(message.id, {}));
  return response(200, { jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Unsupported client MCP method" } });
}

// Intercept only this application's declared MCP tools. The gateway never
// executes a tool. The OpenAI client owns approval and local execution.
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

function mcpResult(id, text, row) {
  const response = rpcResult(id, { content: toolContent(row, text) });
  return { type: "http", status: 200, headers: [["content-type", "application/json"]],
    body: Buffer.from(JSON.stringify(response)).toString("base64") };
}

function pendingRequest(request) {
  if (request.type === "http") {
    const { id: rpcId } = JSON.parse(Buffer.from(request.body, "base64").toString("utf8"));
    return { rpcId };
  }
  const inner = request.request;
  if (inner?.kind !== "permission" || typeof inner.requestId !== "string" || !inner.requestId ||
      inner.toolUseId !== inner.requestId || inner.unavailableHandoff || inner.forcePrompt) return;
  return { permissionId: inner.requestId };
}

// Poll reads by offset. Reuse the verified batch as the first normal poll.
// A missing row must refer to our exact run and contain no consumed bytes.
async function probeOpen(connection,runId,signal) {
  const timeout = AbortSignal.timeout(5000);
  const probe = signal ? AbortSignal.any([signal,timeout]) : timeout;
  try {
    await untilCancelled(() => connection.reconnect(),probe);
    const op = { op:"poll",runs:[{runId,cursor:0}],waitMs:0,maxBytes:256*1024 };
    const raw = await untilCancelled(() => connection.invoke(REMOTE_AGENT_CHANNEL,[op],5000),probe);
    probe.throwIfAborted();
    const batch = parseRemoteAgentPollResult(raw);
    const [run] = batch.runs;
    if (batch.runs.length !== 1 || run.runId !== runId || run.from || run.cursor !== Buffer.from(run.data ?? "","base64").length) return;
    if (run.missing) return run.cursor === 0 ? { state:"missing" } : undefined;
    if (raw.runs[0].missing != null && raw.runs[0].missing !== false) return;
    if (!run.done) return { state:"live",batch };
  } catch { /* Unknown status cannot authorize a new run. */ }
}

// A missing close receipt is not proof that work stopped. Once the
// original reader has exited, check only that run, at its last cursor.
// No result from this probe authorizes a second paid send.
async function summaryRunState(connection,runId,cursor) {
  try {
    const op = {op:"poll",runs:[{runId,cursor}],waitMs:0,maxBytes:256*1024};
    const raw = await untilCancelled(() => connection.invoke(REMOTE_AGENT_CHANNEL,[op],175),AbortSignal.timeout(175));
    const batch = parseRemoteAgentPollResult(raw);
    const [row] = batch.runs;
    if (batch.runs.length !== 1 || row.runId !== runId) return "unknown";
    if (row.missing) return !row.data && !row.done ? "missing" : "unknown";
    if ((row.from ?? cursor) !== cursor || row.cursor !== cursor + Buffer.from(row.data ?? "","base64").length) return "unknown";
    return row.done ? "done" : "live";
  } catch { return "unknown"; }
}

// Protocol v1 can append a stopped state or closed frame to the rejection.
// Unread output, a changed offer or even a partial record is ambiguous.
function passiveQuotaTail(pending, token) {
  if (!pending.length) return true;
  if (pending.at(-1) !== 10) return false;
  try {
    return pending.toString("utf8").trimEnd().split("\n").every(line => {
      const item = parseRemoteAgentStreamItem(line);
      if (item?.t === "closed") return !item.error;
      return item?.t === "state" && item.state.turnRunning === false &&
        (item.state.providerGroupSwitch === undefined || item.state.providerGroupSwitch === token);
    });
  } catch { return false; }
}

/** Existing remote-agent v1 protocol, isolated to client-declared tools.
 * An MCP call is a completion boundary. The next request carries the client's
 * actual result in its transcript; no ambiguous paid operation is replayed. */
export async function* askCindyShare(connection, { providerId, model, prompt, imageRows, instructions = "", signal,
  taskId, effort, thinkingEnabled, tools = [], agentKind = "pi", engineTools = false, applicationId = "pi-remote-providers", onStage = () => {}, diagnostics, recovery, pollRecovery, caps: cachedCaps, continuation, contextWindowBudget, history, openGate }) {
  const prior = continuation?.state;
  const runId = prior?.runId ?? randomUUID(), sessionId = prior?.nativeTask || history?.task || taskId || recovery?.sessionId || randomUUID(), callId = prior?.callId ?? randomUUID();
  diagnostics?.remoteRun?.(runId);
  let nativeId = prior?.nativeId;
  const remember = value => {
    if (typeof value === "string" && value.trim() && value.length <= 4096) nativeId = value;
  };
  let budgetCall, probeCall;
  let parked = false;
  // A switch offer belongs to one task. Only a foreground rejection on
  // a clean send may carry that task over to a fresh native session.
  let quotaRejected = false, offeredAfterSend = false;
  let quotaBlocked = !!(prior || history?.claim || history?.cancelled || recovery?.toolBoundary);
  // Keep only indexes into the verified transcript, never the tool results.
  const awaiting = prior?.awaiting ?? [];
  // A cancelled continuation needs a complete poll boundary, one
  // acknowledged delivery and its matching foreground echo or send result.
  const claimedTool = !!history?.claim && continuation?.transcript.at(-1)?.role === "tool";
  let eligible = !!(prior?.nativeId || claimedTool) && !awaiting.length;
  let delivered = false, observed = false, atBoundary = false, compactedTool;
  let originalNative = prior?.nativeId;
  if (prior?.permissionId) awaiting.push({ index: continuation.transcript.length - 1,
    permissionId: prior.permissionId, requestId: prior.requestId });
  let answeredId = prior?.requestId;
  diagnostics?.mark({ group_switch_requested: validGroupSwitchToken(recovery?.groupSwitchToken) });
  const reader = recovery?.pollRecovery || createPollRecovery({ signal, diagnostics, ...pollRecovery });
  // A group can cold-start Codex on another member before replying. Keep a
  // bounded startup/long-poll budget without replaying an ambiguous request.
  let cleaning = false, startup, opening, firstPoll, summaryTimedOut;
  const dispatch = async operation => {
    const cleanup = operation.op === "close" || operation.method === "abort";
    if (!cleanup) {
      diagnostics?.deadline?.check();
      signal?.throwIfAborted();
    }
    if (operation.op === "open") {
      // A failed upload is not a dispatched open. Once invoked, even a
      // timed-out open may need cleanup.
      if (agentKind === "pi" && recovery?.canRetryStart && !recovery.segmented && !recovery.sendDispatched) {
        opening = diagnostics?.deadline?.watchOpening?.(signal);
      }
      opened = true;
      diagnostics?.mark({ open_dispatched: true });
    }
    const timeout = operation.op === "open" ? 90_000 : operation.op === "poll" ? 60_000 : 30_000;
    const began = performance.now();
    if (operation.op === "poll") diagnostics?.beginPoll?.();
    let ok = false;
    try {
      const pending = connection.invoke(REMOTE_AGENT_CHANNEL, [operation], timeout);
      // Release the open gate even when an RPC ignores cancellation. Give
      // close a short chance to acknowledge a checkpoint before releasing.
      const watch = operation.op === "open" ? opening : startup;
      const result = await boundedOnAbort(pending, watch?.signal ?? signal, cleanup ? 750 : 0);
      if (operation.op === "open") watch?.check();
      ok = true;
      return result;
    }
    catch (error) {
      // Opening also includes local encoding and possible chunk uploads.
      // Only a failure of the actual open RPC can authorize an open retry.
      if (operation.op === "open" && agentKind === "pi" && recovery) {
        recovery.openFailure = describeOpenFailure(opening?.expired ? opening.signal.reason : error);
      }
      throw error;
    }
    finally {
      if (operation.op === "open") opening?.finish();
      if (!cleaning) diagnostics?.operation(operation.op === "call" ? operation.method : operation.op, performance.now() - began, timeout, ok);
    }
  };
  const invoke = async operation => {
    if (operation.payload?.json && (operation.op === "open" || operation.op === "reply")) {
      operation.payload = await preparePayload(operation.payload.json, caps, dispatch, signal, diagnostics, connection);
    }
    if (operation.op === "open" && openGate) {
      if (recovery) recovery.openBlocked = true;
      return openGate(() => {
        if (recovery) recovery.openBlocked = false;
        return dispatch(operation);
      }, bound);
    }
    return dispatch(operation);
  };
  // Cindy v1 consumes a pending request ID once. Match runClient.deliverReply:
  // even if only the ACK was lost, reuse the identical upload reference or
  // inline payload on the original peer. Never retry approval, open or send.
  let acknowledgedTool = false;
  const acknowledgeTool = ack => {
    if (agentKind !== "pi" || acknowledgedTool || !(ack === true || confirmedClose(ack))) return;
    acknowledgedTool = true;
    diagnostics?.mark({tool_result_acknowledged:true});
    diagnostics?.deadline?.toolReply?.();
  };
  const replyToTool = async (requestId, rpcId, result, row) => {
    const payload = await preparePayload(mcpResult(rpcId, result, row), caps, dispatch, signal, diagnostics, connection);
    const operation = { op: "reply", runId, requestId, payload };
    const ack = agentKind !== "pi" || !connection.reconnect || !recovery?.deliverResult
      ? await dispatch(operation)
      : await recovery.deliverResult(() => dispatch(operation), () => connection.reconnect());
    if (delivered || ack === false || ack?.ok === false || ack?.accepted === false) eligible = false;
    delivered = true;
    acknowledgeTool(ack);
    return ack;
  };
  const parse = (parser, value) => {
    try { return parser(value); } catch (cause) { throw diagnosticError("protocol_invalid", cause); }
  };
  diagnostics?.stage("capabilities");
  let caps = cachedCaps ?? parse(parseRemoteAgentCaps, await invoke({ op: "caps" }));
  const plugin = agentKind === "acp", textOnly = plugin && !engineTools;
  if (plugin ? (!caps.pluginEngines || !connection.prepareRun ||
       (textOnly ? tools.length || imageRows?.length : !caps.pluginEngineLocalApplication || !caps.localApplication)) :
      !["pi", "codex", "claude-code"].includes(agentKind)) throw diagnosticError("capability_unsupported");
  const payload = {
    sessionId, virtualWorkspace: true,
    ...(recovery ? { acceptsGroupSwitch: true,
      ...(validGroupSwitchToken(recovery.groupSwitchToken) ? { groupSwitchToken: recovery.groupSwitchToken } : {}) } : {}),
    options: { model, providerId, ...(history?.resume ? { resumeSessionId: history.resume } : {}), ...(contextWindowBudget ? { contextWindowBudget } : {}), ...(effort ? { effort } : {}), ...(typeof thinkingEnabled === "boolean" ? { thinkingEnabled } : {}), makerMemoryEnabled: false, ghostRosterSnapshot: "", permissionMode: "default",
      userPrompt: [instructions, ...(tools.length ? [
        "You are connected to a client tool bridge. Use the pi_client MCP tools for all requested file and command operations on the client's computer. The supplier's virtual workspace and sandbox describe the remote runtime, not the client's filesystem. The client enforces its own permissions when executing each tool. Use the actual client result when supplied by the bridge or in the next conversation transcript. Continue from completed tool results without repeating completed actions. Report a client permission failure only when a client tool result reports that failure.",
      ] : [])].filter(Boolean).join("\n\n"),
      ...(!textOnly && {localApplication: { mcpName: "pi_client", hostToolsOnly: true,
        storageKey: createHash("sha256").update(applicationId).digest("hex") } }) },
    workspace: { workingDir: process.platform === "win32" ? "C:\\pi-workspace" : "/pi-workspace",
      extraDirs: [], writableDirs: [], platform: process.platform, shell: process.platform === "win32" ? "powershell" : "sh", isGitRepo: false },
    projectFiles: [], ancestorFiles: [], personal: { files: [], managedSkills: [] }, mcpServers: textOnly ? [] : ["pi_client"],
  };
  let opened = !!prior, sent = !!prior, done = false, returned = prior?.returned ?? false, cursor = prior?.cursor ?? 0, receivedBytes = 0, pending = Buffer.alloc(0);
  const abort = () => { if (opened) void invoke({ op: "call", runId, callId: randomUUID(), method: "abort", payload: { json: [] } }).catch(() => {}); };
  let bound, mayClose = !connection.prepareRun, startSeen = false;
  try {
    if (connection.prepareRun) {
      // Allocation errors say nothing about the validity of saved history.
      // Keep a failed restore from spending another admission budget.
      if (recovery) recovery.admitting = true;
      bound = await connection.prepareRun({ runId, sessionId, model, agentKind, resume: !!prior, diagnostics, ...(plugin && {providerId,engineCaps:caps}),
        preferredExecutorDeviceId: history?.executorDeviceId });
      if (recovery) recovery.admitting = false;
      connection = bound;
      mayClose = true;
      signal = bound.signal;
      if (history?.liveFollowup && bound.executorDeviceId !== history.executorDeviceId) throw diagnosticError("session_missing");
      caps = bound.caps ?? caps;
      diagnostics?.mark({ guest_direct: plugin || !!bound.executorDeviceId, ...(plugin && {guest_acp:true, acp_text_only:textOnly}), guest_agent_net: bound.transport?.linked === true });
    }
    if (!caps.virtualWorkspace || (plugin ? !caps.pluginEngines : !caps.localApplication || !caps.agents.some(agent => agent.kind === agentKind && agent.available))) {
      throw diagnosticError("capability_unsupported");
    }
    signal?.addEventListener("abort", abort, { once: true });
    signal?.throwIfAborted();
    if (prior) {
      // A continuation can never trigger another model send or tool invocation.
      if (recovery) { recovery.resumed = true; recovery.sendDispatched = true; }
      diagnostics?.mark({ run_resumed: true });
      diagnostics?.stage("sending");
      // Only acknowledge the original pi_client handshake after receiving
      // the bound client's result. This never enables supplier tools.
      if (prior.permissionId) {
        const json = { type: "interaction", result: { kind: "permission", requestId: prior.permissionId, behavior: "allow" } };
        await invoke({ op: "reply", runId, requestId: prior.requestId, payload: { json } });
      } else await replyToTool(prior.requestId, prior.rpcId, continuation.result, continuation.transcript.at(-1));
      diagnostics?.stage("waiting_completion");
    } else {
      diagnostics?.stage("opening");
      onStage("opening");
      try {
        await invoke({ op: "open", runId, agentKind, payload: { json: payload } });
        diagnostics?.mark({ open_acknowledged: true });
      } catch (error) {
        const failure = recovery?.openFailure;
        const canProbe = recovery?.canRetryStart && !recovery.segmented && !recovery.sendDispatched &&
          failure?.detail === "transport" && ["timeout","connection_lost"].includes(failure.kind);
        const timedOut = opening?.expired, openLag = opening?.lag;
        opening = undefined;
        if (!canProbe || signal?.aborted) throw error;
        const result = await probeOpen(connection,runId,signal);
        diagnostics?.mark({open_run_state:result?.state ?? "unknown"});
        signal?.throwIfAborted();
        if (!result?.batch) {
          failure.missing = result?.state === "missing";
          if (timedOut && !result) diagnostics?.deadline?.failOpening(openLag);
          throw error;
        }
        firstPoll = result.batch;
        delete recovery.openFailure;
      }
      opening = undefined;
      if (agentKind === "pi" && recovery?.canRetryStart && !recovery.segmented && !recovery.sendDispatched) {
        startup = diagnostics?.deadline?.watchStartup?.(signal);
      }
      if (history) history.waitingStart = true;
      diagnostics?.stage("waiting_start");
    }
    let textBatches = 0;
    for (;;) {
      signal?.throwIfAborted();
      const pollAt = performance.now();
      let hasText = false, control = false, hasState = false;
      // Keep this read's run and cursor fixed across transient failures. Only
      // processing a received response below may advance the consumed cursor.
      const operation = { op: "poll", runs: [{ runId, cursor }], waitMs: 10_000, maxBytes: 256 * 1024 };
      const wasDelivered = delivered;
      const afterReply = acknowledgedTool;
      const polled = firstPoll ?? parse(parseRemoteAgentPollResult, await reader.read(() => invoke(operation),
        connection.reconnect ? () => connection.reconnect() : undefined, startup?.signal));
      firstPoll = undefined;
      startup?.check();
      atBoundary = false;
      let batchBytes = 0;
      for (const run of polled.runs) {
        if (run.runId !== runId) throw diagnosticError("protocol_invalid");
        if (run.missing) throw diagnosticError("session_missing");
        const from = run.from ?? cursor;
        if (from > cursor) throw diagnosticError("cursor_gap");
        const bytes = Buffer.from(run.data ?? "", "base64");
        const skip = cursor - from;
        if (skip < bytes.length) pending = Buffer.concat([pending, bytes.subarray(skip)]);
        cursor = Math.max(cursor, run.cursor);
        batchBytes += Math.max(0, bytes.length - skip);
        receivedBytes += Math.max(0, bytes.length - skip);
        diagnostics?.mark({ received_bytes: receivedBytes, cursor });
        if (pending.length > 64 * 1024 * 1024) throw diagnosticError("event_too_large");
        let newline;
        while ((newline = pending.indexOf(10)) >= 0) {
          const line = pending.subarray(0, newline).toString("utf8");
          pending = pending.subarray(newline + 1);
          const item = parse(parseRemoteAgentStreamItem, line);
          if (!item) continue;
          // A buffered frame following a request in the same poll predates
          // our reply. It cannot prove activity after that reply.
          if (afterReply) {
            const activity = diagnostics?.deadline?.observeTool?.(item);
            if (activity === "inactive" || (signal?.aborted && item.t !== "state")) eligible = false;
            // A matching foreground echo (or the claimed send's result)
            // must precede the boundary. A lower usage probe is insufficient.
            if (eligible && activity === "compacted" && (observed || (claimedTool && returned))) {
              const { preTokens, postTokens } = item.event.data;
              compactedTool = { preTokens, postTokens };
            }
          }
          // The host may append a handle snapshot after every text event.
          // Passive snapshots do not interrupt a text burst. A stop or
          // switch hint is still a control boundary, even mixed with text.
          if (item.t === "state") {
            hasState = true;
            bound?.report?.(item.state.turnRunning);
            if (item.state.turnRunning === false || item.state.providerGroupSwitch !== undefined) control = true;
          } else if (item.t === "event" && item.event?.type === "text") hasText = true;
          else if (item.t !== "event" || !["status", "thinking", "account_usage", "session_id"].includes(item.event?.type)) control = true;
          if (item.t === "started") {
            startSeen = true;
            startup?.check();
            startup?.finish();
            startup = undefined;
            if (history) history.waitingStart = false;
            if (history?.resume && item.handle?.id !== history.resume) throw diagnosticError("session_missing");
            remember(item.handle?.id);
            originalNative ??= nativeId;
          }
          if (item.t === "state") {
            remember(item.state?.id);
            if (originalNative && nativeId !== originalNative) eligible = false;
          }
          if (item.t === "state" && recovery && item.state.providerGroupSwitch !== undefined) {
            const token = item.state.providerGroupSwitch;
            recovery.nextGroupSwitchToken = validGroupSwitchToken(token) ? token : undefined;
            offeredAfterSend = sent && !!recovery.nextGroupSwitchToken;
            if (recovery.nextGroupSwitchToken) diagnostics?.mark({ group_switch_offered: true });
          }
          if (item.t === "start-failed") {
            const reason = startupReason(item.error.code);
            if (recovery) {
              recovery.startRejected = true;
              recovery.startBusy = reason === "start_busy" && !startSeen && !sent && !quotaBlocked &&
                !acknowledgedTool && !recovery.resumed && !signal?.aborted;
            }
            throw diagnosticError(reason, item.error);
          }
          if (item.t === "cancel" && item.requestId === answeredId) throw diagnosticError("session_closed");
          if (item.t === "request") {
            if (item.requestId === answeredId) throw diagnosticError("protocol_invalid");
            signal?.throwIfAborted();
            const toolCall = sent && clientToolCall(item.request, tools);
            if (toolCall || item.request.type === "interaction") quotaBlocked = true;
            if (awaiting.length && item.request.type === "interaction") {
              const next = toolCall && pendingRequest(item.request);
              if (!next || awaiting.length >= 16 || awaiting.some(entry =>
                  entry.permissionId === next.permissionId || entry.requestId === item.requestId))
                throw diagnosticError("protocol_invalid");
              // Do not block another permission on the first HTTP callback.
              // The supplier can wait for every permission before sending any.
              diagnostics?.mark({ permission_queued: true });
            }
            if (awaiting.length && item.request.type === "http" && item.request.method === "POST" &&
                item.request.path.split("?")[0] === "/mcp/pi_client") {
              const matches = awaiting.filter(({ index }) => {
                const call = continuation.transcript[index - 1].tool_calls[0];
                return toolCall && toolCall.name === call.name && isDeepStrictEqual(toolCall.arguments, call.arguments);
              });
              if (matches.length !== 1) throw diagnosticError("protocol_invalid");
              const [match] = matches;
              const { rpcId } = pendingRequest(item.request);
              awaiting.splice(awaiting.indexOf(match), 1);
              answeredId = item.requestId;
              await replyToTool(item.requestId, rpcId, continuation.transcript[match.index].text, continuation.transcript[match.index]);
              diagnostics?.mark({ permission_result_delivered: true });
              continue;
            }
            eligible = false;
            if (toolCall) {
              diagnostics?.mark({ tool_handoff: true });
              const event = { type: "client-tool-call", data: toolCall };
              const target = continuation && pendingRequest(item.request);
              // Poll acknowledges only the supplied cursor. Re-read any tail,
              // including a partial UTF-8 frame, on the next request.
              // Pi may acknowledge send before requesting a tool. Only done is terminal.
              if (target && !run.done && !done && polled.runs.length === 1 &&
                  cursor === from + bytes.length && cursor >= pending.length) {
                event.park = text => {
                  parked = continuation.park(toolCall, text, {
                    runId, callId, nativeId, nativeTask: sessionId, executorDeviceId: bound?.executorDeviceId, cursor: cursor - pending.length, returned,
                    requestId: item.requestId, awaiting, acknowledgedTool, ...target
                  });
                  diagnostics?.mark({ run_parked: parked });
                };
              }
              diagnostics?.pollBatch?.(batchBytes, 0, "tools", hasState);
              yield event;
              return;
            }
            await invoke({ op: "reply", runId, requestId: item.requestId,
              payload: { json: clientOnlyReply(item.request, [model], tools, textOnly) } });
          } else if (!sent && ((item.t === "started" && !budgetCall) ||
              (budgetCall && item.t === "result" && item.callId === budgetCall))) {
            signal?.throwIfAborted();
            if ((contextWindowBudget || history?.checkpoint || history?.followupTokens) && !budgetCall) {
              budgetCall = randomUUID();
              diagnostics?.stage("context_check");
              diagnostics?.mark({ requested_context: contextWindowBudget });
              await invoke({ op: "call", runId, callId: budgetCall, method: "getContextUsage", payload: { json: [] } });
              continue;
            }
            if (budgetCall) {
              const actual = item.ok && Number.isSafeInteger(item.value?.maxTokens) && item.value.maxTokens > 0
                ? item.value.maxTokens : 0;
              diagnostics?.mark({ verified_context: actual });
              if (history?.checkpoint && !item.ok) throw diagnosticError("remote_call_failed", item.error);
              if (history?.checkpoint && (!actual || !Number.isSafeInteger(item.value?.totalTokens) || item.value.totalTokens <= 0)) {
                throw diagnosticError("session_missing");
              }
              if (history?.cancelled && (nativeId !== history.resume || actual !== history.expectedWindow ||
                  item.value.totalTokens >= actual)) throw diagnosticError("session_missing");
              if (history?.compactedTool) {
                const { preTokens, postTokens } = history.compactedTool;
                if (actual !== continuation?.window || item.value.totalTokens < postTokens || item.value.totalTokens >= preTokens)
                  throw diagnosticError("session_missing");
              }
              if (history?.followupTokens && (!Number.isSafeInteger(item.value?.totalTokens) || item.value.totalTokens <= 0 || actual !== history.expectedWindow ||
                  item.value.totalTokens + history.followupTokens >= actual - Math.floor(actual / 10))) {
                throw diagnosticError("session_missing");
              }
              if (history?.checkpoint) {
                history.checkedTokens = item.value.totalTokens;
                history.checkedWindow = actual;
              }
              if (contextWindowBudget && actual < contextWindowBudget) {
                throw clientError("Requested context " + contextWindowBudget + ", supplier reported " +
                  (actual || "no verified window") + ". No inference sent. Use /magpie context default.", 422, "context_budget_unavailable");
              }
            }
            if (history?.resume) {
              recovery.resumed = true;
              diagnostics?.mark({ history_resumed: true });
              if (history.checkpoint) diagnostics?.mark({ checkpoint_restored: true });
              if (history.cancelled) diagnostics?.mark({ cancelled_checkpoint_restored: true });
              if (history.compactedTool) diagnostics?.mark({tool_compact_restored:true});
            }
            const sendPayload = await preparePayload([
                // Ordinary ACP guests have no local tools. The empty MCP
                // controller denies all calls. ACP's optional turn gate is
                // not part of the ordinary guest send contract.
                userMessage(prompt, imageRows), textOnly ? {} : { toolsDisabled: tools.length === 0 },
              ], caps, dispatch, signal, diagnostics, connection);
            diagnostics?.deadline?.check();
            signal?.throwIfAborted();
            diagnostics?.beforeSummarySend?.();
            history?.claim?.dispatch();
            sent = true;
            if (recovery) recovery.sendDispatched = true;
            diagnostics?.stage("sending");
            diagnostics?.mark({ send_attempted: true, send_dispatched: true });
            onStage("sending");
            try {
              const ack = await invoke({ op: "call", runId, callId, method: "send", payload: sendPayload });
              if (ack === false || ack?.ok === false || ack?.accepted === false) quotaBlocked = true;
              if (history?.claim || history?.liveFollowup) acknowledgeTool(ack);
              if (history?.liveFollowup && acknowledgedTool) diagnostics?.mark({tool_result_pending:false});
            } catch (error) {
              // Only this send's explicit transport receipt proves it never
              // reached the wire. A failed later poll cannot clear this flag.
              if (error?.code === "BACKPRESSURE" && error.inFlight === false) {
                if (recovery) recovery.sendDispatched = false;
                diagnostics?.mark({ send_dispatched: false });
              }
              throw error;
            }
            history?.claim?.consume();
            diagnostics?.mark({ send_acknowledged: true });
            diagnostics?.stage("waiting_completion");
          } else if (item.t === "event" && sent) {
            const event = item.event;
            diagnostics?.event(event?.type);
            if (["tool_use", "tool_result", "done", "compact_boundary"].includes(event?.type) ||
                (["thinking", "text"].includes(event?.type) && event.data?.text) ||
                (event?.type === "account_usage" && event.data?.usage)) quotaBlocked = true;
            if (eligible && event?.turnScope !== "background" && !event?.agentMeta?.parentUuid) {
              if (event?.type === "tool_result") {
                const ids = event.data?.toolUseIds ?? (event.data?.toolUseId ? [event.data.toolUseId] : []);
                if (!wasDelivered || !acknowledgedTool || observed || !Array.isArray(ids) || ids.length > 1 ||
                    (prior?.permissionId && ids.length && ids[0] !== prior.permissionId)) eligible = false;
                else observed = true;
              } else if (["text","tool_use","error","done"].includes(event?.type)) eligible = false;
            }
            if (awaiting.length && event?.type === "done" && event.turnContinuationId === undefined) throw diagnosticError("protocol_invalid");
            if (event?.type === "error" && event.data?.willRetry !== true && event.data?.isTerminal !== false) {
              const { code, message, reason, sdkError, codexErrorInfo, errorStatus, status, usageLimit } = event.data;
              const httpStatus = [errorStatus, status].find(n => Number.isInteger(n) && n >= 400 && n <= 599);
              if ([code, reason, sdkError, codexErrorInfo].some(v => typeof v === "string" &&
                  ["context_length_exceeded", "context_window_exceeded", "context_overflow", "contextwindowexceeded"].includes(v.toLowerCase())) ||
                  (typeof message === "string" && /\b(?:context_length_exceeded|context window exceeded|maximum context length (?:is|exceeded)|exceeds the context window)\b/i.test(message))) {
                throw clientError("Context window exceeded", 400, "context_length_exceeded");
              }
              // The relay's offer alone cannot prove the send outcome. A
              // partial frame or a conflicting access error also fails closed.
              if (usageLimit === true) {
                quotaRejected = offeredAfterSend && returned && !quotaBlocked &&
                  event.turnScope !== "background" && !event.agentMeta?.parentUuid && event.turnContinuationId === undefined &&
                  [undefined,true].includes(event.data.isTerminal) && [undefined,false].includes(event.data.willRetry) &&
                  ![errorStatus,status].some(n => n === 401 || n === 403) &&
                  !["UNAUTHORIZED","FORBIDDEN","ACCESS_REVOKED","TOKEN_EXPIRED"].includes(code) &&
                  passiveQuotaTail(pending,recovery.nextGroupSwitchToken);
              } else diagnostics?.remoteError?.(event.data);
              throw diagnosticError(usageLimit === true ? "usage_limit" : "remote_model_error", { code, status: httpStatus });
            }
            if (event?.type === "done" && event.turnContinuationId === undefined) done = true;
            if (done) {
              bound?.report?.(false);
              diagnostics?.mark({ terminal_seen: true });
            }
            yield awaiting.length && event?.type === "text" ? { ...event, standaloneText: true } : event;
          } else if (probeCall && item.t === "result" && item.callId === probeCall) {
            probeCall = undefined;
            const { totalTokens, maxTokens } = item.value ?? {};
            const window = prior?.pressure?.window ?? history?.expectedWindow ?? continuation?.window;
            const base = prior?.pressure?.tokens ?? history?.checkedTokens;
            if (diagnostics.deadline.toolProbeCurrent() && item.ok && maxTokens === window && Number.isSafeInteger(totalTokens) &&
                totalTokens > 0 && totalTokens <= window) {
              diagnostics.mark({tool_probe_status:"verified", tool_probe_tokens:totalTokens,
                tool_context_decreased:Number.isSafeInteger(base) ? totalTokens < base : undefined});
            }
          } else if (item.t === "result" && item.callId === callId) {
            if (!item.ok) throw diagnosticError("remote_call_failed", item.error);
            returned = true;
            diagnostics?.mark({ send_result_seen: true });
          } else if (item.t === "closed") {
            if (!done) throw diagnosticError("session_closed", item.error);
            diagnostics?.pollBatch?.(batchBytes, 0, "terminal", hasState);
            return;
          }
        }
        if (done && returned) {
          diagnostics?.pollBatch?.(batchBytes, 0, "terminal", hasState);
          return;
        }
        if (run.done && !done) throw diagnosticError("missing_completion");
      }
      // Publish eligibility only after the entire batch is consumed. Keep
      // it while the next poll is outstanding, including an idle timeout.
      atBoundary = eligible && !pending.length && !awaiting.length &&
        (observed || (claimedTool && returned && !!compactedTool));
      if (afterReply && !done && !pending.length && !awaiting.length && diagnostics?.deadline?.probeTool?.()) {
        // Best effort only. A stalled RPC must not block the next poll or
        // start a second reader. Only its correlated result verifies usage.
        probeCall = randomUUID();
        diagnostics.mark({tool_probe_status:"unavailable"});
        const op = {op:"call",runId,callId:probeCall,method:"getContextUsage",payload:{json:[]}};
        const watch = AbortSignal.timeout(500);
        void untilCancelled(() => connection.invoke(REMOTE_AGENT_CHANNEL,[op],500),watch).catch(() => {});
      }
      // Coalesce small text fragments already streaming from an independent
      // producer. Never delay startup, callbacks, backlog drains or idle reads.
      let reason;
      if (tools.length) reason = "tools";
      else if (control || done) reason = "control";
      else if (!batchBytes) reason = "idle";
      else if (pending.length) reason = "partial";
      else if (batchBytes >= 32768) reason = "backlog";
      else if (!hasText) reason = "metadata";
      // A standalone snapshot has no text to batch. Read again immediately
      // and keep the streak until a gap or control boundary.
      if (!reason) textBatches++;
      else if (reason !== "metadata") textBatches = 0;
      let delay = 0;
      if (!reason && textBatches < 8) reason = "warmup";
      if (!reason) {
        delay = Math.max(0, Math.floor(200 - (performance.now() - pollAt)));
        reason = delay ? "batched" : "slow";
      }
      diagnostics?.pollBatch?.(batchBytes, delay, reason, hasState);
      if (delay) await sleep(delay, undefined, { signal });

    }
  } catch (error) {
    summaryTimedOut = sent && diagnostics?.beforeSummarySend && classifyFailure(error).reason === "timeout";
    throw error;
  } finally {
    if (startup?.expired && !signal?.aborted && !sent) {
      recovery.startTimedOut = true;
      diagnostics?.mark({start_timed_out:true});
    }
    startup?.finish();
    // Cleanup must not replace the last failed operation in the diagnostic.
    cleaning = true;
    signal?.removeEventListener("abort", abort);
    if (opened && !parked && mayClose) {
      const began = performance.now();
      let runClosed = false;
      const toolTimedOut = acknowledgedTool && ["tool_first_content","tool_total"].includes(diagnostics?.deadline?.expired?.deadline_kind);
      try {
        const result = await invoke({ op: "close", runId, mode: "close", reason: "navigation" });
        const closed = confirmedClose(result);
        runClosed = closed;
        if (quotaRejected && closed && !signal?.aborted) recovery.quotaTask = sessionId;
        if (recovery?.openFailure) recovery.openFailure.closed = closed;
        if (recovery?.startTimedOut || recovery?.startRejected) recovery.startClosed = closed;
        if (closed && history) {
          history.closed = true;
          if (done && returned && nativeId) history.completed = { nativeId, task: sessionId, ...(bound?.executorDeviceId && { executorDeviceId: bound.executorDeviceId }) };
          if (atBoundary && !done && signal?.aborted && nativeId && nativeId === originalNative &&
              (prior?.nativeTask || claimedTool)) {
            continuation.saveCancelled?.({ nativeId, task: sessionId, compactedTool, executorDeviceId: bound?.executorDeviceId });
          }
          if (!done && toolTimedOut) {
            continuation?.saveTimeout?.();
          }
        }
      } catch { /* Preserve the original failure. A lost close receipt forbids speculative recovery. */ }
      if (toolTimedOut) {
        diagnostics.mark({tool_run_state:runClosed ? "closed" : "unknown"});
      }
      if (summaryTimedOut || (sent && diagnostics?.beforeSummarySend && diagnostics.deadline?.expired)) {
        diagnostics.summaryState(runClosed ? "closed" : await summaryRunState(connection,runId,cursor));
      }
      if (recovery?.startTimedOut || recovery?.startRejected) diagnostics?.mark({start_cleanup_ok:!!recovery.startClosed});
      if (recovery?.openFailure) {
        diagnostics?.mark({ open_failure_kind: recovery.openFailure.kind, open_failure_detail: recovery.openFailure.detail, open_cleanup_ok: recovery.openFailure.closed });
      }
      diagnostics?.mark({ cleanup_ms: Math.max(0, Math.round(performance.now() - began)) });
    }
    if (!parked) await bound?.finish();
  }
}
