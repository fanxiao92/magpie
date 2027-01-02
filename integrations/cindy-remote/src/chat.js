import { readContent, imageAllowance } from "./images.js"
import { observeRebuild, renderHistory } from "./rebuild-budget.js"
import { estimateHandoff } from "./handoff-context.js"
import { observeContext, remoteContext } from "./remote-context.js"
import { randomUUID } from "node:crypto"
import { thinkingForModel } from "./catalog.js"
import { applySummaryPolicy } from "./summary.js"
import { clientError, createDiagnostics, diagnosticError, publicError } from "./diagnostics.js"
import { recoveryEvents } from "./recovery.js"
import { boundedOnAbort } from "./turn-deadline.js"

export { renderHistory }

const fail = message => { throw clientError(message, 400, "unsupported_request") }
const encoder = new TextEncoder()
const object = value => value && typeof value === "object" && !Array.isArray(value)
const toolName = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value)

function readTools(body) {
  if (body.functions !== undefined || body.function_call !== undefined) fail("Use tools and tool_choice instead of legacy functions")
  if (body.tool_choice !== undefined && !["auto", "none"].includes(body.tool_choice)) fail("Only auto and none tool_choice are supported")
  if (body.tools !== undefined && !Array.isArray(body.tools)) fail("tools must be an array")
  const seen = new Set()
  const tools = (body.tools || []).map(tool => {
    const fn = tool?.function
    if (tool?.type !== "function" || !toolName(fn?.name) || seen.has(fn.name) ||
        (fn.description !== undefined && typeof fn.description !== "string") ||
        (fn.parameters !== undefined && (!object(fn.parameters) || fn.parameters.type !== "object"))) fail("Invalid or duplicate function tool")
    seen.add(fn.name)
    return { name: fn.name, description: fn.description || "", inputSchema: fn.parameters || { type: "object", properties: {} } }
  })
  return body.tool_choice === "none" ? [] : tools
}

export function readChat(body, capture) {
  if (!body || !Array.isArray(body.messages) || !body.messages.length) fail("messages must be a nonempty array")
  const tools = readTools(body)
  if (body.response_format && body.response_format.type !== "text") fail("Structured output is not supported by the Cindy remote adapter")
  const images = {count:0, bytes:0}
  const instructions = [], transcript = [], pending = new Set(), used = new Set()
  for (const message of body.messages) {
    if (!message || !["system", "developer", "user", "assistant", "tool"].includes(message.role) || message.function_call) fail("Unsupported conversation message")
    if (message.tool_calls !== undefined && (message.role !== "assistant" || !Array.isArray(message.tool_calls))) fail("tool_calls must belong to an assistant message")
    const blocks = typeof message.content === "string" ? [{ type: "text", text: message.content }] :
      message.role === "assistant" && message.tool_calls?.length && message.content == null ? [] : message.content
    const row = readContent(message.role, blocks, images, message.tool_call_id)
    if (message.role === "system" || message.role === "developer") { instructions.push(row.text); continue }
    if (message.role === "tool") {
      if (!pending.delete(message.tool_call_id)) fail("Tool result has no matching pending call")
      transcript.push(row)
      continue
    }
    if (pending.size) fail("Every tool call needs a result before the conversation continues")
    if (message.tool_calls?.length) row.tool_calls = message.tool_calls.map(call => {
      if (call?.type !== "function" || typeof call.id !== "string" || !call.id || used.has(call.id) || !toolName(call.function?.name)) fail("Invalid assistant tool call")
      let args
      try { args = JSON.parse(call.function.arguments) } catch { fail("Tool arguments must be JSON") }
      if (!object(args)) fail("Tool arguments must be an object")
      used.add(call.id); pending.add(call.id)
      return { id: call.id, name: call.function.name, arguments: args }
    })
    transcript.push(row)
  }
  if (pending.size || !transcript.length || !["user", "tool"].includes(transcript.at(-1).role)) fail("The conversation must end with a user message or completed tool results")
  capture?.(transcript)
  const prompt = renderHistory(transcript)
  const effort = body.reasoning_effort
  if (effort !== undefined && !["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"].includes(effort)) fail("Unsupported reasoning_effort")
  return { prompt, instructions: instructions.join("\n\n"), ...(tools.length ? { tools } : {}), ...(effort !== undefined ? { effort } : {}) }
}

const admissionConflicts = new Map([
  ["guest_task_busy", "同一会话已有任务占用，可能正在等待工具结果。请核对原任务进度，勿重复执行工具。"],
  ["guest_run_busy", "远端运行标识已被占用。请核对原任务进度，勿重复提交。"],
  ["open_peer_limit", "同时打开连接的远端主机数已达上限。请先核对原任务进度。"],
  ["open_queue_full", "目标主机的连接等待队列已满。请先核对原任务进度。"],
])

function errorBody(error, started, diagnostics) {
  const record = diagnostics?.fail(error)
  // Pi also classifies the serialized error text. Keep timing details
  // in diagnostics and use an unambiguous terminal reason on the wire.
  const accessLost = record?.source_code === "ACCESS_REVOKED" && record.reason === "authorization_revoked"
  const unavailable = ["catalog_lookup","share_connect"].includes(record?.stage) &&
    ["connection_lost","authorization_revoked"].includes(record.reason)
  if (admissionConflicts.has(record?.reason)) {
    const {reason, diagnostic_id, stage} = record
    return {message:admissionConflicts.get(reason) + " [diagnostic_id=" + diagnostic_id + " stage=" + stage + " reason=" + reason + "]",
      type:"invalid_request_error", code:reason, reason, retryable:false, diagnostic_id, stage}
  }
  const allocation = record?.reason === "grant_unavailable"
  // Retry-After belongs to the downstream caller. Once work may be live
  // (including an earlier hidden summary), never advertise an HTTP replay.
  if (allocation || (unavailable && record.reason === "connection_lost")) {
    const {reason, diagnostic_id, stage} = record
    const safe = !record.open_dispatched && !record.model_send_attempts && !record.run_resumed &&
      !record.tool_result_pending && !record.tool_result_acknowledged && !record.checkpoint_dispatched &&
      !record.summary_pending && !record.summary_hidden_sends && !record.branch_summary_sends &&
      !record.failed_rpc_in_flight && ![401,403].includes(record.upstream_status)
    if (safe) {
      const seconds = Math.max(5, Math.ceil((record.catalog_backoff_ms || 0) / 1000))
      const message = allocation ? "组主机暂未分配执行机，请稍后重试。若持续失败请核对分享授权。" : "Agent-Net 连接暂不可用，请稍后重试。"
      return {message:message + " [diagnostic_id=" + diagnostic_id + " stage=" + stage + " reason=" + reason + "]",
        type:"api_error", code:reason, reason, retryable:true, retry_after:seconds, diagnostic_id, stage}
    }
    return {message:"请先核对原会话进度并保留已有结果，勿重新执行工具。 [diagnostic_id=" + diagnostic_id + " stage=" + stage + " reason=" + reason + "]",
      type:"invalid_request_error", code:reason, reason, retryable:false, diagnostic_id, stage}
  }
  if (accessLost || unavailable) {
    const { reason, diagnostic_id, stage } = record
    const message = "分享连接的授权已失效，请核对原任务进度和分享权限。已停止自动重试。"
    const detail = record.open_failure_detail ? " open_detail=" + record.open_failure_detail : ""
    return { message: message + " [diagnostic_id=" + diagnostic_id + " stage=" + stage + " reason=" + reason + detail + "]",
      type:"invalid_request_error", code:reason, reason, retryable:false, diagnostic_id, stage }
  }
  if (["start_denied","subscription_required","start_limited"].includes(record?.reason)) {
    const { reason, diagnostic_id, stage } = record
    const message = reason === "subscription_required" ? "远端启动失败，请分享方核对该模型的订阅。"
      : reason === "start_limited" ? "远端启动受限，请核对模型额度或限流状态。" : "远端启动被拒绝，请核对分享权限。"
    return {message:message + " [diagnostic_id=" + diagnostic_id + " stage=" + stage + " reason=" + reason + "]",
      type:"invalid_request_error", code:reason, reason, retryable:false, diagnostic_id, stage}
  }
  if (record?.reason === "agent_net_required") {
    const reason = record.reason
    return { message: "当前分享需要支持 Agent-Net 直连的组主机和执行机。请检查分享关联及执行机授权。" +
      " [diagnostic_id=" + record.diagnostic_id + " stage=" + record.stage + " reason=" + reason + "]",
      type:"invalid_request_error", code:reason, reason, retryable:false,
      diagnostic_id:record.diagnostic_id, stage:record.stage }
  }
  if (record?.reason === "usage_limit") {
    const reason = "usage_limit"
    return { message: "Cindy Remote 上游额度已受限，已停止自动重试。请核对本轮进度，待额度恢复或选择其他可用账号后继续。" +
      " [diagnostic_id=" + record.diagnostic_id + " stage=" + record.stage + " reason=" + reason + "]",
      type:"invalid_request_error", code:reason, reason, retryable:false,
      diagnostic_id:record.diagnostic_id, stage:record.stage }
  }
  if (record?.reason === "summary_incomplete" || (record?.summary_pending && record.reason === "timeout")) {
    const reason = "summary_incomplete"
    const part = record.branch_part ?? record.summary_part
    const parts = record.branch_parts ?? record.summary_parts
    const label = part && parts ? "第 " + part + "/" + parts + " 段" : "分段"
    return { message: label + "历史摘要未确认完成。已拦截该段重复发送，其他会话可正常使用。原分支若仍在运行，请等待结束。若已报错停止，请核对进度，用 /compact 整理后再发新指令，勿重做已完成的工具操作。" +
      " [diagnostic_id=" + record.diagnostic_id + " stage=" + record.stage + " reason=" + reason + "]",
      type:"invalid_request_error", code:reason, reason, retryable:false,
      diagnostic_id:record.diagnostic_id, stage:record.stage }
  }
  if (record?.tool_result_acknowledged && record.reason === "timeout") {
    const reason = "tool_reply_incomplete"
    return { message: "工具结果已回传，尚未确认任务完成。请先核对任务进度，再在原分支发送新指令，勿重复执行工具。" +
      " [diagnostic_id=" + record.diagnostic_id + " stage=" + record.stage + " reason=" + reason + "]",
      type:"invalid_request_error", code:reason, reason, retryable:false,
      diagnostic_id:record.diagnostic_id, stage:record.stage }
  }
  const knownCode = ["not_signed_in", "invalid_json", "unsupported_request", "unsupported_reasoning_effort", "remote_text_prefix_changed", "context_budget_unavailable", "context_length_exceeded"].includes(error?.code) ? error.code : undefined
  const duplicate = record?.reason === "checkpoint_duplicate"
  const message = duplicate
    ? "此工具检查点已被领取，当前请求未发送。请先核对原任务进度，保留已有结果，不要重复执行工具。确认原任务已结束后，在当前分支新发一条跟进消息。"
    : record?.deadline_kind ? (record.deadline_kind === "first_content"
    ? "Timed out waiting for the first visible Cindy reply. Check the turn before continuing."
    : "Cindy Remote timed out during " + record.deadline_kind + ".") : publicError(error) ? error.message : started
    ? record?.retry_count ? `The Cindy remote turn did not complete after ${record.attempt} attempts.` : "The Cindy remote turn did not complete. No replay was attempted."
    : "Cannot reach the authorized Cindy remote share"
  const openDetail = record?.open_failure_detail ? " open_detail=" + record.open_failure_detail : ""
  const auth = record?.authorization_step && record.stage === "authorization"
  const detail = auth ? " auth_step=" + record.authorization_step +
    (record.upstream_status ? " upstream_http=" + record.upstream_status : "") : ""
  const pending = record?.checkpoint_released
    ? " 检查点已保留，可在当前分支继续，勿重新执行工具。"
    : record?.tool_result_pending && !record.model_send_attempts && !duplicate
    ? " 工具结果尚未回传，请保留当前分支和已有结果，避免重复执行工具。" : ""
  const hint = record?.rebuild_hint
    ? " 本次历史重建估算 " + record.rebuild_estimate + " / " + record.rebuild_limit +
      " tokens（" + (record.rebuild_permille / 10).toFixed(1) + "%），仅余 " + record.rebuild_headroom +
      " tokens。远端未确认超限，可先用 /compact 压缩当前分支再继续。"
    : ""
  return { message: message + hint + pending + (record ? ` [diagnostic_id=${record.diagnostic_id} stage=${record.stage} reason=${record.reason}${openDetail}${detail}]` : ""),
    ...(auth && record.upstream_status ? { upstream_status:record.upstream_status } : {}),
    type: "invalid_request_error", code: duplicate ? "checkpoint_duplicate" : knownCode || (started ? "remote_turn_incomplete" : "remote_unavailable"),
    ...(duplicate ? {retryable:false} : {}),
    ...(record ? { diagnostic_id: record.diagnostic_id, stage: record.stage, reason: record.reason } : {}) }
}

export function errorResponse(error, started = false, diagnostics) {
  const body = errorBody(error, started, diagnostics)
  if (body.retryable === true) {
    return Response.json({error:body},{status:503,headers:{"retry-after":String(body.retry_after)}})
  }
  if (body.retryable === false) {
    const status = admissionConflicts.has(body.reason) ? 409 : 422
    return Response.json({error:body},{status,headers:{"x-should-retry":"false"}})
  }
  const status = diagnostics?.deadline?.expired ? (started ? 409 : 504)
    : Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : started ? 409 : 502
  return Response.json({ error: body }, { status })
}

// One gateway response can span several inferences. Pi needs the last
// prompt (including cache hits), not the sum billed across the run.
function measuredUsage(usage) {
  const receipt = Array.isArray(usage?.receipts) ? usage.receipts.at(-1) : usage
  if (!object(receipt)) return
  const { inputTokens, outputTokens, cacheReadTokens = 0, cacheCreateTokens = receipt.cacheCreationTokens ?? 0 } = receipt
  if (![inputTokens, outputTokens, cacheReadTokens, cacheCreateTokens].every(n => Number.isSafeInteger(n) && n >= 0)) return
  const prompt = inputTokens + cacheReadTokens + cacheCreateTokens
  if (!prompt || !Number.isSafeInteger(prompt + outputTokens)) return
  return { prompt_tokens: prompt, completion_tokens: outputTokens, total_tokens: prompt + outputTokens,
    prompt_tokens_details: { cached_tokens: cacheReadTokens } }
}

// Pi streams text blocks back to back. At message_end it joins the same
// blocks with blank lines. Only accept exact inserted pairs between blocks.
// The already emitted bytes remain the client transcript and session key.
function joinedPiBlocks(previous, snapshot) {
  const added = snapshot.length - previous.length
  if (added <= 0 || added % 2) return false
  let i = 0, j = 0
  while (i < previous.length) {
    if (previous[i] === snapshot[j]) { i++; j++; continue }
    if (!i || !snapshot.startsWith("\n\n", j) || /[\r\uD800-\uDBFF]/.test(previous[i - 1])) return false
    if (snapshot[j + 2] !== previous[i]) return false
    j += 2
  }
  return j === snapshot.length
}

async function* completionDeltas(events, tools = [], diagnostics, result, request, agentKind, onReply) {
  // Full-text snapshots belong to an agentMessageId, not the whole turn.
  // Codex can stream a progress message and then a separate final answer.
  const messages = new Map()
  let outputBytes = 0
  const content = value => {
    if (value.trim()) {
      diagnostics?.deadline?.content()
      diagnostics?.milestone("first_content_ms")
    }
    outputBytes += Buffer.byteLength(value)
    diagnostics?.mark({ output_bytes: outputBytes })
    return { content: value }
  }
  let active = Symbol("anonymous"), lastOutput, text = "", done = false, generation = 0
  let closedPiMessage
  function append(key, value, full, origin = "completion", piFinal = false) {
    const previous = messages.get(key) || ""
    const next = full ? value : previous + value
    if (full && !next.startsWith(previous)) {
      if (piFinal && joinedPiBlocks(previous, next)) {
        // done.result can repeat the joined snapshot or add a final suffix.
        messages.set(key, next)
        diagnostics?.mark({ pi_text_block_join:true })
        return ""
      }
      diagnostics?.mark({ text_conflict:origin, text_conflict_anonymous:typeof key === "symbol" })
      throw clientError("The remote reply changed after partial output. Verify completed actions before continuing. No replay was attempted.",
        409, "remote_text_prefix_changed")
    }
    messages.set(key, next)
    const delta = next.slice(previous.length)
    if (!delta) return ""
    const output = (text && lastOutput !== key ? "\n\n" : "") + delta
    lastOutput = key
    text += output
    return output
  }
  function finish(value) {
    const current = messages.get(active) || ""
    // Different engines report the last message or an aggregate at done.
    // In either case only a suffix may be added; emitted text is immutable.
    if (text && value.startsWith(text)) return append(active, current + value.slice(text.length), true)
    const aggregate = [...messages.values()].join("")
    if (aggregate && value.startsWith(aggregate)) return append(active, current + value.slice(aggregate.length), true)
    return append(active, value, true)
  }
  for await (const event of events) {
    const ctx = request.remoteContext
    observeContext(ctx, event, diagnostics)
    if (event.type === "account_usage") {
      if (event.turnScope === "background") continue
      result.usage = measuredUsage(event.data?.usage)
      if (ctx && result.usage) ctx.tokens = result.usage.total_tokens
    } else if (event.type === "text" && typeof event.data?.text === "string") {
      const id = event.data.agentMessageId
      let key = typeof id === "string" && id ? `${generation}:${id}` : active
      const full = event.data.isFullText === true
      const pi = agentKind === "pi" && !event.standaloneText && event.turnScope !== "background" && !event.agentMeta?.parentUuid
      const piFinal = pi && full && event.data.isFinal === true
      if (event.standaloneText && key === active) key = Symbol("standalone")
      // Pi does not assign message IDs. An explicit new delta after the
      // previous message_end starts a fresh prefix. A second snapshot alone
      // must still agree with the first, even after an intervening status.
      const newPiMessage = pi && active === closedPiMessage && !full && event.data.isFinal === false && event.data.text.length > 0
      if (newPiMessage && key === active) key = Symbol("pi-message")
      // Some older senders only attach the id to the final snapshot. Bind
      // that first id to the anonymous prefix rather than duplicating it.
      if (!newPiMessage && !event.standaloneText && typeof active === "symbol" && messages.has(active) && typeof key === "string" && !messages.has(key)) {
        messages.set(key, messages.get(active)); messages.delete(active)
        if (lastOutput === active) lastOutput = key
        active = key
      }
      const known = messages.has(key)
      const delta = append(key, event.data.text, full, event.data.isFinal === true ? "final_snapshot" : "snapshot", piFinal)
      if (newPiMessage && !known) diagnostics?.mark({ pi_text_message_boundary:true })
      if (piFinal && typeof key === "symbol") closedPiMessage = key
      if (!event.standaloneText && !known) active = key
      if (delta) yield content(delta)
    } else if (event.type === "client-tool-call") {
      const call = event.data
      if (!tools.some(tool => tool.name === call?.name) || !object(call.arguments) || typeof call.id !== "string" || !call.id) throw new Error("Invalid remote client tool call")
      if (request.handoff && ctx?.tokens === undefined) await estimateHandoff(request, text, call, diagnostics)
      diagnostics?.deadline?.content()
      diagnostics?.milestone("first_content_ms")
      event.park?.(text)
      diagnostics?.mark({ tool_handoff: true })
      yield { tool_calls: [{ index: 0, id: call.id, type: "function", function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] }
      await onReply?.(text, call)
      return
    } else if (event.type === "done") {
      if (typeof event.data?.result === "string") {
        const delta = finish(event.data.result)
        if (delta) yield content(delta)
      }
      if (event.turnContinuationId === undefined) { done = true; diagnostics?.mark({ terminal_seen: true }) }
      else { generation++; active = Symbol("continuation") }
    }
  }
  if (!done) throw diagnosticError("missing_completion")
  await onReply?.(text)
}

// Consume internal checkpoints through the same snapshot and terminal
// validation as a visible reply, without publishing their text or usage.
export async function readCheckpoint(events, deadline) {
  async function* foreground() {
    for await (const event of events) {
      deadline?.check()
      if (event.turnScope === "background" || event.agentMeta?.parentUuid) continue
      if (event.type === "thinking" && event.data?.stage === "delta" &&
          typeof event.data.text === "string" && event.data.text.trim()) deadline?.summaryProgress("thinking")
      yield event
    }
  }
  let text = ""
  for await (const delta of completionDeltas(foreground(), [], undefined, {}, { remoteContext: remoteContext() }, "pi")) {
    if (delta.content?.trim()) deadline?.summaryProgress("text")
    text += delta.content || ""
  }
  return text
}

/** The upstream is an isolated Agent turn, not a raw model API. Unknown
 * token usage is left out rather than presenting invented zero counts. */
export function parseChat(body) {
  let transcript
  const parsed = readChat(body, rows => { transcript = rows })
  return { parsed, transcript }
}

export async function chatResponse(body, route, backend, signal, diagnostics, sessionKey, options = {}, input = parseChat(body)) {
  if (backend.recovery && !diagnostics) diagnostics = createDiagnostics({ signal })
  const { transcript, parsed: { effort, ...parsed } } = input
  const request = { ...parsed, ...thinkingForModel(route, effort) }
  const imageTokens = imageAllowance(transcript)
  if (imageTokens) {
    if (!route.supportsImageInput) fail("The selected Cindy model does not accept images")
    request.imageTokens = imageTokens
    request.transcript = transcript
  }
  // Pi's segmented summarizer only understands text. Never split a caption
  // away from an attachment or send every image with each segment.
  const summary = !imageTokens && applySummaryPolicy(body, route, request, options, diagnostics)
  if (route.agentKind === "pi") {
    request.remoteContext = remoteContext()
    request.messageCount = transcript.length
    if (!summary && transcript.at(-1).role === "tool") diagnostics?.deadline?.toolRequest?.()
    if (transcript.findLast(row=>row.role !== "user")?.role === "tool") request.toolBoundary = true
    request.rebuildLimit = route.context
  }
  if (!summary && sessionKey) request.guestSession = sessionKey
  if (summary && sessionKey) request.summarySession = sessionKey
  if (!summary && sessionKey && route.agentKind === "pi") request.sessionKey = sessionKey
  if (request.sessionKey || (backend.continuations && request.tools?.length)) request.transcript = transcript
  const id = "chatcmpl-" + (diagnostics?.id || randomUUID()), created = Math.floor(Date.now() / 1000)
  const base = { id, created, model: body.model }
  const ctl = new AbortController()
  const activeSignal = signal ? AbortSignal.any([signal, ctl.signal]) : ctl.signal
  diagnostics?.signal(activeSignal)
  diagnostics?.deadline?.stage("waiting_completion")
  activeSignal.throwIfAborted()
  diagnostics?.route(route)
  diagnostics?.mark({ prompt_bytes: Buffer.byteLength(parsed.prompt), instruction_bytes: Buffer.byteLength(parsed.instructions),
    tool_count: parsed.tools?.length || 0, message_count: body.messages.length })
  const events = backend.recovery ? recoveryEvents(recovery => backend.stream(route, request, activeSignal, diagnostics, recovery),
    { signal: activeSignal, diagnostics, ...backend.recovery }) : backend.stream(route, request, activeSignal, diagnostics)
  const result = {}
  const onReply = request.remoteContext && !summary ? (text, call) => {
    if (!activeSignal.aborted) return observeRebuild(backend, request, transcript, text, call, diagnostics)
  } : undefined
  const hint = () => {
    if (summary && result.usage) {
      const tokens = result.usage.completion_tokens
      diagnostics?.mark({ summary_output_tokens: tokens, summary_over_target: tokens > summary.target })
    }
    const ctx = request.remoteContext
    if (ctx) diagnostics?.mark({remote_epoch:ctx.epoch, remote_context_tokens:ctx.tokens, remote_window:ctx.window})
    return { ...(ctx ? {cindy_context:ctx} : {}),
      ...(request.rebuildTokens ? {cindy_rebuild_tokens:request.rebuildTokens} : {}) }
  }
  const headers = () => request.rebuildTokens ? { "X-Cindy-Rebuild-Tokens": String(request.rebuildTokens) } : {}
  const iterator = completionDeltas(events, request.tools, diagnostics, result, request, route.agentKind, onReply)[Symbol.asyncIterator]()
  async function next() {
    try {
      const step = await boundedOnAbort(iterator.next(), activeSignal)
      diagnostics?.deadline?.check()
      activeSignal.throwIfAborted()
      return step
    } catch (error) {
      if (activeSignal.aborted) void iterator.return().catch(() => {})
      throw error
    }
  }
  if (!body.stream) {
    let text = "", toolCalls
    try {
      for (;;) {
        const { value: delta, done } = await next()
        if (done) break
        text += delta.content || ""
        if (delta.tool_calls) toolCalls = delta.tool_calls.map(({ index, ...call }) => call)
      }
      if (!toolCalls) request.saveSession?.(text)
      const metadata = hint()
      const response = Response.json({ ...base, ...metadata, ...result, object: "chat.completion", choices: [{ index: 0,
        message: { role: "assistant", content: text || (toolCalls ? null : ""), ...(toolCalls ? { tool_calls: toolCalls } : {}) }, finish_reason: toolCalls ? "tool_calls" : "stop" }] }, { headers: headers() })
      request.retireSuperseded?.(!!toolCalls)
      diagnostics?.complete()
      return response
    } catch (error) { return errorResponse(error, true, diagnostics) }
  }
  let first
  try { first = await next() }
  catch (error) { return errorResponse(error, true, diagnostics) }
  let step = first, initial = true, ended = false, finishReason = "stop"
  let answer = ""
  const sse = value => encoder.encode("data: " + JSON.stringify(value) + "\n\n")
  const streamError = error => {
    const body = errorBody(error, true, diagnostics)
    return sse({ error: body.retryable === false ? body : { ...body, type:"server_error" } })
  }
  const chunk = (delta, finish_reason = null) => ({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] })
  let streamController
  const abandon = () => {
    if (ended) return
    ended = true
    if (diagnostics?.deadline?.expired) {
      streamController.enqueue(streamError(activeSignal.reason))
      streamController.close()
    } else {
      diagnostics?.fail(activeSignal.reason)
      streamController.error(activeSignal.reason)
    }
    void iterator.return().catch(() => {})
  }
  const detach = () => signal?.removeEventListener("abort", abandon)
  const stream = new ReadableStream({
    start(controller) {
      streamController = controller
      // A reader may stop pulling without ever calling reader.cancel().
      signal?.addEventListener("abort", abandon, { once: true })
      if (signal?.aborted) abandon()
    },
    async pull(controller) {
      if (ended) return
      try {
        if (initial) { initial = false; controller.enqueue(sse(chunk({ role: "assistant" }))); return }
        if (!step.done) {
          if (request.sessionKey && step.value.content) answer += step.value.content
          if (step.value.tool_calls) finishReason = "tool_calls"
          controller.enqueue(sse(chunk(step.value)))
          step = await next()
          return
        }
        if (finishReason === "stop") request.saveSession?.(answer)
        const metadata = hint()
        ended = true
        detach()
        controller.enqueue(sse({ ...chunk({}, finishReason), ...metadata, ...result }))
        controller.enqueue(encoder.encode("data: [DONE]\n\n"))
        controller.close()
        request.retireSuperseded?.(finishReason === "tool_calls")
        diagnostics?.complete()
      } catch (error) {
        if (ended) return
        ended = true
        detach()
        controller.enqueue(streamError(error))
        controller.close()
      }
    },
    async cancel() {
      ended = true
      detach()
      diagnostics?.cancel()
      ctl.abort()
      await boundedOnAbort(iterator.return(), activeSignal).catch(() => {})
    },
  })
  diagnostics?.streamStarted?.()
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", ...headers() } })
}
