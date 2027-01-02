import { runtimeTiming } from "./runtime-timing.js"
import { safeOpenDetail } from "./open-failure.js"
import { randomUUID, createHash } from "node:crypto"

// All emitted strings except the generated id are closed vocabularies. Never
// serialize an error, remote event, request, account selector, or tool payload.
const stages = new Set(["accepted", "validation", "authorization", "catalog_lookup", "share_lookup", "share_connect",
  "context_check", "model_lookup", "capabilities", "open_wait", "opening", "waiting_start", "sending", "waiting_completion", "retry_wait", "poll_resume_wait", "reply_resume_wait", "completed", "unknown"])
const operations = new Set(["caps", "upload", "open", "poll", "reply", "send", "abort", "close", "provider_catalog", "getContextUsage"])
const reasons = new Set(["grant_unavailable", "agent_net_required", "authorization_rejected", "authorization_unavailable", "upstream_unavailable", "guest_task_busy", "guest_run_busy", "open_peer_limit", "open_queue_full", "open_wait_timeout", "context_length_exceeded", "timeout", "connection_lost", "transport_busy", "authentication_failed", "authorization_revoked", "rate_limited",
  "payload_too_large", "capability_unsupported", "model_unavailable", "remote_start_failed", "start_busy", "start_denied", "subscription_required", "start_limited", "remote_call_failed",
  "usage_limit", "remote_model_error", "session_missing", "session_closed", "checkpoint_duplicate", "cursor_gap", "protocol_invalid", "event_too_large",
  "summary_incomplete", "missing_completion", "text_prefix_changed", "cancelled", "request_invalid", "unknown"])
export const safeReason = reason => reasons.has(reason) ? reason : "unknown"
const sourceCodes = new Set(["DIRECT_CAPACITY_FULL", "DIRECT_QUEUE_FULL", "ACCESS_REVOKED", "REMOTE_AGENT_INVALID",
  "LINK_OPEN_LOST", "PEER_RESET", "IPC_ERROR", "PLATFORM_UNSUPPORTED", "TOO_MANY_RUNS", "MAX_RUNS_EXCEEDED",
  "CONCURRENCY_LIMIT_EXCEEDED", "SERVER_BUSY", "HOST_BUSY", "TEMPORARILY_UNAVAILABLE", "SERVICE_UNAVAILABLE",
  "INVOKE_TIMEOUT", "TIMEOUT", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT",
  "ECONNRESET", "ECONNREFUSED", "EPIPE", "ENOTFOUND", "EAI_AGAIN", "NOT_CONNECTED", "DEVICE_OFFLINE", "LINK_NOT_OPEN",
  "BACKPRESSURE", "BAD_REQUEST", "CHANNEL_NOT_ALLOWED", "INTERNAL", "PAYLOAD_TOO_LARGE", "REMOTE_DISABLED", "VERSION_MISMATCH",
  "UNAUTHORIZED", "FORBIDDEN", "TOKEN_EXPIRED", "RATE_LIMITED", "ABORT_ERR"])
const numbers = new Set(["guest_wait_ms", "grant_retries", "grant_backoff_ms", "catalog_backoff_ms", "summary_appended", "tool_catalog_added", "tool_probe_tokens", "summary_completed", "summary_splits", "summary_last_ms", "tool_base_tokens", "tool_prior_result_tokens", "tool_result_tokens", "tool_projected_tokens", "tool_pressure_tokens", "summary_hidden_sends", "segments_reused", "upload_peak", "upload_wall_ms", "followup_messages", "branch_parts", "branch_part", "branch_input_tokens", "branch_summary_sends", "rebuild_threshold", "open_queue_wait_ms", "open_queue_depth", "open_inflight", "open_cooldown_ms", "local_rebuild_tokens", "local_rebuild_limit", "handoff_estimate", "summary_parts", "summary_part", "summary_target_tokens", "summary_output_tokens", "remote_epoch", "remote_context_tokens", "remote_window", "remote_pre_tokens", "remote_post_tokens", "remote_compact_at", "rebuild_estimate", "rebuild_limit", "rebuild_saved_tokens", "upload_bytes", "upload_chunks", "requested_context", "verified_context", "prompt_bytes", "instruction_bytes", "tool_count", "message_count", "output_bytes", "poll_count",
  "event_count", "received_bytes", "cursor", "cleanup_ms", "poll_resume_count", "poll_resume_successes"])
const lifecycle = new Set(["tool_result_acknowledged", "checkpoint_claimed", "checkpoint_dispatched", "checkpoint_consumed", "checkpoint_released", "start_timed_out", "start_cleanup_ok"])
const flags = new Set(["guest_acp","acp_text_only","guest_task_busy","guest_run_busy","grant_missing","grant_link_missing","executor_direct_missing","guest_rpc_unsupported","catalog_circuit_open", "guest_agent_net", "guest_direct", "tool_compact_saved", "tool_compact_restored", "tool_recovery_restored", "tool_recovery_saved", "tool_context_decreased", "summary_duplicate", "summary_pending", "open_warmup", "superseded_run_released", "tool_result_pending", "authorization_recovered", "followup_checkpoint_hit", "followup_live_hit", "branch_compacted", "cancelled_checkpoint_saved", "cancelled_checkpoint_restored", "rebuild_blocked", "open_cooldown", "open_probe", "local_rebuild_error", "handoff_estimate_error", "checkpoint_saved", "checkpoint_restored", "checkpoint_duplicate", "checkpoint_error", "open_cleanup_ok", "pi_text_block_join", "pi_text_message_boundary", "text_conflict_anonymous",
  "summary_over_target", "pi_summary", "remote_compacted", "remote_auto", "history_resumed", "history_fallback", "history_cached", "session_scoped", "open_dispatched", "open_acknowledged", "send_attempted", "send_dispatched", "send_acknowledged", "terminal_seen", "send_result_seen", "tool_handoff", "group_switch_offered", "group_switch_requested", "catalog_cache_hit", "metadata_cache_hit", "metadata_coalesced", "run_parked", "run_resumed", "permission_result_delivered", "permission_queued"])
const eventTypes = new Set(["compact_boundary", "text", "done", "error", "status", "tool_use", "tool_result", "thinking", "session_id", "account_usage"])
const summaryEfforts = new Set(["none", "default", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"])
const pollReasons = new Set(["warmup", "batched", "slow", "metadata", "control", "tools", "idle", "partial", "backlog", "terminal"])
// Only the category crosses the diagnostic boundary. Arbitrary remote text,
// SDK objects, request IDs and raw run identifiers stay out of the log.
function remoteClass(data) {
  const status = [data?.errorStatus, data?.status].find(n => Number.isInteger(n) && n >= 400 && n <= 599)
  if (status === 401 || status === 403) return "access"
  if (status === 429) return "rate_limit"
  if (status === 408 || status === 504) return "timeout"
  if (status >= 500) return "upstream_5xx"
  if (status >= 400) return "upstream_4xx"
  for (const key of ["code", "reason", "sdkError", "codexErrorInfo"]) {
    const value = data?.[key]
    if (typeof value !== "string" || value.length > 64) continue
    switch (value.toLowerCase()) {
      case "rate_limited": case "rate_limit_exceeded": return "rate_limit"
      case "unauthorized": case "forbidden": case "authentication_error": return "access"
      case "timeout": case "etimedout": case "request_timeout": return "timeout"
      case "overloaded": case "overloaded_error": case "server_overloaded": return "overloaded"
      case "econnreset": case "connection_lost": case "stream_disconnected": return "transport"
    }
  }
  return "unknown"
}

const details = new WeakMap()

export function diagnosticError(reason, cause) {
  const message = reason === "capability_unsupported" ? "The shared supplier does not support the selected isolated agent engine" : "Cindy remote operation failed"
  const error = new Error(message, cause ? { cause } : undefined)
  details.set(error, { reason: reasons.has(reason) ? reason : "unknown" })
  return error
}

export function clientError(message, status, code) {
  const error = Object.assign(new Error(message), { status, code })
  details.set(error, { public: true })
  return error
}
export const publicError = error => details.get(error)?.public === true

export function classifyFailure(error, aborted) {
  let reason = details.get(error)?.reason, source_code, upstream_status, failed_rpc_in_flight
  for (let value = error, depth = 0; value && depth < 4; value = value.cause, depth++) {
    const code = sourceCodes.has(value.code) ? value.code : undefined
    source_code ||= code
    if (code && typeof value.inFlight === "boolean") failed_rpc_in_flight ??= value.inFlight
    const status = value.upstreamStatus ?? value.status ?? value.statusCode
    if (Number.isInteger(status) && status >= 400 && status <= 599) upstream_status ??= status
    if (code === "ACCESS_REVOKED" && (!reason || ["connection_lost","unknown"].includes(reason))) {
      source_code = code
      reason = "authorization_revoked"
    }
    if (reason && reason !== "unknown") continue
    if (value.name === "AbortError" || code === "ABORT_ERR") reason = "cancelled"
    else if (value.name === "TimeoutError" || ["INVOKE_TIMEOUT", "TIMEOUT", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT"].includes(code)) reason = "timeout"
    else if (["ECONNRESET", "ECONNREFUSED", "EPIPE", "ENOTFOUND", "EAI_AGAIN", "NOT_CONNECTED", "DEVICE_OFFLINE", "LINK_NOT_OPEN"].includes(code)) reason = "connection_lost"
    else if (code === "BACKPRESSURE") reason = "transport_busy"
    else if (code === "PAYLOAD_TOO_LARGE") reason = "payload_too_large"
    else if (publicError(value) && value.code === "context_length_exceeded") reason = value.code
    else if (status === 401 || ["UNAUTHORIZED", "TOKEN_EXPIRED"].includes(code)) reason = "authentication_failed"
    else if (status === 403 || code === "FORBIDDEN") reason = "authorization_revoked"
    else if (status === 408 || status === 504) reason = "timeout"
    else if (status === 429 || code === "RATE_LIMITED") reason = "rate_limited"
    else if (["unsupported_request", "invalid_json", "unsupported_reasoning_effort", "context_budget_unavailable"].includes(value.code)) reason = "request_invalid"
    else if (value.code === "not_signed_in") reason = "authentication_failed"
    else if (value.code === "remote_text_prefix_changed") reason = "text_prefix_changed"
  }
  return { reason: aborted ? "cancelled" : reason || "unknown", ...(source_code ? { source_code } : {}),
    ...(upstream_status ? { upstream_status } : {}), ...(failed_rpc_in_flight === undefined ? {} : { failed_rpc_in_flight }) }
}

// A parked tool outlives the HTTP request. Keep only the sink and generated
// correlation fields, never the request, its signal or the diagnostic snapshot.
const handoffOutcomes = new Set(["claimed", "superseded", "expired", "evicted", "mismatch", "unavailable", "cleared"])
function handoffReporter(write, diagnostic_id, started_at_ms) {
  return (outcome, waitMs, holds, failures, last) => {
    if (!handoffOutcomes.has(outcome) || ![waitMs, holds, failures].every(n => Number.isSafeInteger(n) && n >= 0)) return
    write("[cindy-remote] " + JSON.stringify({ schema: 1, diagnostic_id, started_at_ms, event: "handoff_end",
      handoff_outcome: outcome, handoff_wait_ms: waitMs, hold_count: holds, hold_failures: failures,
      ...(failures && last && safeReason(last.reason) !== "unknown" && { hold_failure_reason:safeReason(last.reason) }),
      ...(failures && Number.isInteger(last?.upstream_status) && last.upstream_status >= 400 && last.upstream_status <= 599 &&
        { hold_failure_status:last.upstream_status }) }))
  }
}

export function createDiagnostics({ write = line => console.error(line), now = () => performance.now(), wallNow = Date.now, signal, deadline, runtime } = {}) {
  const timing = deadline || runtime ? runtimeTiming(now,runtime) : undefined
  const diagnostic_id = "cr_" + randomUUID(), began = now(), started_at_ms = wallNow()
  // A retry may reconnect without sending. Count distinct outer attempts
  // that reached send, excluding an explicit not-in-flight receipt. Summary
  // segments on the same attempt are separate work, never replays.
  let priorSends = 0
  const sends = () => priorSends + Number(state.send_dispatched)
  let stage = "accepted", stageAt = began, finished, activeSignal = signal
  const history = [], rpc = [], meta = {}, stageTotals = {}, rpcTotals = {}, milestones = {}
  const elapsed = () => Math.max(0, Math.round(now() - began))
  let state = { open_dispatched: false, send_dispatched: false, terminal_seen: false }
  const authTimes = {}
  let phase, phaseAt
  function authPhase(next) {
    if (finished || (next && !["credential","refresh","share_list","backoff"].includes(next))) return
    const at = now()
    if (phase) {
      const key = "auth_" + phase + "_ms"
      authTimes[key] = (authTimes[key] || 0) + Math.max(0, Math.round(at - phaseAt))
    }
    if (!next) delete state.authorization_step
    phase = next
    phaseAt = at
  }
  function authSnapshot() {
    if (!phase) return authTimes
    const key = "auth_" + phase + "_ms"
    return { ...authTimes, authorization_step:phase,
      [key]:(authTimes[key] || 0) + Math.max(0, Math.round(now() - phaseAt)) }
  }
  const snapshot = () => ({ schema: 1, diagnostic_id, started_at_ms, stage, elapsed_ms: elapsed(),
    ...(deadline && { first_content_budget_ms: deadline.firstBudget, ...deadline.toolMetrics?.(), ...deadline.summaryMetrics?.() }),
    stage_elapsed_ms: Math.max(0, Math.round(now() - stageAt)), ...meta, ...state, ...milestones, ...authSnapshot(),
    ...(state.poll_batch_reasons ? { poll_batch_reasons: { ...state.poll_batch_reasons } } : {}),
    stage_ms: { ...stageTotals, [stage]: (stageTotals[stage] || 0) + Math.max(0, Math.round(now() - stageAt)) },
    rpc_totals: Object.fromEntries(Object.entries(rpcTotals).map(([key, value]) => [key, { ...value }])),
    stages: history.slice(-16), operations: rpc.slice(-8), model_send_attempts: sends(),
    replayed: sends() > 1, same_run_recovery: !!(state.run_resumed || state.poll_resume_count || state.reply_resume_count) })
  const emit = record => { try { write("[cindy-remote] " + JSON.stringify(record)) } catch { /* Logging cannot fail or replay a model request. */ } }
  let streamStarted = false
  const finish = (event, error, aborted = false) => {
    if (finished) return finished
    deadline?.finish()
    finished = { ...snapshot(), ...timing?.finish(), event, ...(event === "failure" ? classifyFailure(error, aborted || activeSignal?.aborted) : {}) }
    if (deadline?.expired) Object.assign(finished, deadline.expired, { reason: "timeout", event: "failure" })
    // Explain pressure on the actual fresh send, never turn an opaque
    // provider error into a confirmed overflow or a retriable response.
    const { rebuild_estimate: used, rebuild_limit: limit } = finished
    if (finished.engine === "pi" && finished.stage === "waiting_completion" &&
        finished.reason === "remote_model_error" && finished.send_dispatched && finished.send_acknowledged &&
        !finished.history_resumed && !finished.run_resumed && !finished.pi_summary && !finished.remote_compacted &&
        used > 0 && used <= limit && limit <= 2147483647) {
      finished.rebuild_headroom = limit - used
      finished.rebuild_permille = Math.round(1000 * used / limit)
      finished.rebuild_pressure = used * 10 >= limit * 9
      finished.rebuild_hint = finished.rebuild_pressure && !finished.upstream_status && !finished.source_code
    }
    if (streamStarted) {
      finished.stream_http_status = 200
      finished.stream_outcome = finished.reason === "cancelled" ? "cancelled" : event
    }
    emit(finished)
    return finished
  }
  emit({ schema: 1, diagnostic_id, started_at_ms, event: "start", stage, replayed: false })
  return {
    id: diagnostic_id,
    deadline,
    get handoffEnd() { return handoffReporter(write, diagnostic_id, started_at_ms) },
    remoteRun(id) {
      if (finished) return
      delete state.run_ref
      delete state.remote_error_class
      if (typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
        state.run_ref = createHash("sha256").update("magpie:run:v1:" + id.toLowerCase()).digest("hex").slice(0, 24)
      }
    },
    remoteError(data) {
      if (!finished) state.remote_error_class = remoteClass(data)
    },
    milestone(name) {
      if (!finished && ["first_remote_event_ms", "first_content_ms"].includes(name)) milestones[name] ??= elapsed()
    },
    beginAttempt(attempt, max, mode) {
      if (finished) return
      if (attempt > 1) {
        priorSends = sends()
        if (mode === "open_retry" || mode === "start_retry" || mode === "reconnect") meta.connection_retries = (meta.connection_retries || 0) + 1
        state = { ...Object.fromEntries(["summary_completed", "summary_splits", "summary_last_ms", "summary_peak_ms",
          "tool_base_tokens", "tool_prior_result_tokens", "tool_result_tokens", "tool_projected_tokens", "tool_pressure_tokens", "segments_reused", "branch_compacted", "branch_parts", "branch_part",
          "branch_input_tokens", "branch_summary_sends", "summary_parts", "summary_part", "summary_hidden_sends",
          "pi_summary", "summary_kind", "summary_effort", "summary_target_tokens", "prompt_bytes", "instruction_bytes", "tool_count", "message_count", "poll_resume_count", "poll_resume_successes", "reply_resume_count", "reply_resume_successes"].filter(k => state[k] !== undefined).map(k => [k, state[k]])),
          open_dispatched: false, send_dispatched: false, terminal_seen: false }
        history.length = 0; rpc.length = 0
      }
      if (mode === "start_retry") meta.start_retry_started = true
      if (mode === "open_retry") meta.open_retry_started = true
      meta.attempt = attempt; meta.max_attempts = max; meta.retry_count = attempt - 1
      meta.recovery_mode = ["initial", "reconnect", "open_retry", "start_retry", "group_switch", "transient_retry"].includes(mode) ? mode : "initial"
    },
    retry(error, mode, delayMs) {
      if (finished) return
      if (!["reconnect", "open_retry", "start_retry", "group_switch", "transient_retry"].includes(mode)) return
      if (mode === "start_retry") meta.start_retry_scheduled = true
      if (mode === "open_retry") meta.open_retry_scheduled = true
      emit({ ...snapshot(), event: "retry", ...classifyFailure(error, false), next_attempt: (meta.attempt || 1) + 1,
        recovery_mode: mode, ...(Number.isSafeInteger(delayMs) && delayMs >= 0 ? { retry_delay_ms: delayMs } : {}) })
    },
    authPhase,
    get authorizationStep() { return phase },
    authRetry(error, ms) {
      if (finished || !Number.isSafeInteger(ms) || ms < 0 || ms > 5000) return
      meta.authorization_retries = (meta.authorization_retries || 0) + 1
      emit({ ...snapshot(), event:"authorization_retry", ...classifyFailure(error,false), retry_delay_ms:ms })
    },
    replyRetry(error, count, delayMs) {
      if (finished || !Number.isInteger(count) || count < 1 || count > 3 || !Number.isSafeInteger(delayMs) || delayMs < 0) return
      state.reply_resume_count = count
      emit({ ...snapshot(), event: "reply_retry", ...classifyFailure(error, false), reply_retry_delay_ms: delayMs })
      return stage
    },
    replyResumed() {
      if (finished) return
      state.reply_resume_successes = (state.reply_resume_successes || 0) + 1
      emit({ ...snapshot(), event: "reply_resumed" })
    },
    pollRetry(error, count, delayMs) {
      if (finished || !Number.isInteger(count) || count < 1 || count > 3 || !Number.isSafeInteger(delayMs) || delayMs < 0) return
      state.poll_resume_count = count
      emit({ ...snapshot(), event: "poll_retry", ...classifyFailure(error, false), read_recovery: "same_run", poll_retry_delay_ms: delayMs })
      return stage
    },
    pollResumed() {
      if (finished) return
      state.poll_resume_successes = (state.poll_resume_successes || 0) + 1
      emit({ ...snapshot(), event: "poll_resumed", read_recovery: "same_run" })
    },
    stage(value) {
      if (finished) return
      const next = stages.has(value) ? value : "unknown"
      if (next === stage) return
      deadline?.stage(next)
      if (deadline?.expired) return
      const at = now()
      stageTotals[stage] = (stageTotals[stage] || 0) + Math.max(0, Math.round(at - stageAt))
      stage = next; stageAt = at
      history.push({ stage, at_ms: Math.max(0, Math.round(stageAt - began)) })
      if (history.length > 16) history.shift()
    },
    route(route) {
      meta.engine = ["pi", "codex", "claude-code", "acp"].includes(route?.agentKind) ? route.agentKind : "unknown"
      if (typeof route?.model === "string") meta.model_ref = createHash("sha256").update(route.model).digest("hex").slice(0, 16)
    },
    streamStarted() { streamStarted = true },
    signal(value) { activeSignal = value },
    mark(values) {
      if (finished) return
      for (const [key, value] of Object.entries(values)) {
        if (numbers.has(key) && Number.isSafeInteger(value) && value >= 0) {
          state[key] = value
          if (key === "summary_last_ms") state.summary_peak_ms = Math.max(state.summary_peak_ms ?? 0,value)
        }
        else if (flags.has(key) && typeof value === "boolean") {
          state[key] = value
          if (key === "open_acknowledged" && value && meta.recovery_mode === "open_retry") meta.open_retry_acknowledged = true
        }
        else if (lifecycle.has(key) && typeof value === "boolean") meta[key] = value
        else if (key === "authorization_step" && ["credential","refresh","share_list","share_session"].includes(value)) state[key] = value
        else if (key === "open_retry_peer_ready" && typeof value === "boolean") meta.open_retry_peer_ready = value
        else if (key === "open_run_state" && ["live","missing","unknown"].includes(value)) meta.open_run_state = value
        else if (key === "open_failure_detail") state[key] = safeOpenDetail(value)
        else if (key === "open_failure_kind") {
          state[key] = ["unclassified", "remote_error", "http_rejection", "other_rejection"].includes(value) ? value : safeReason(value)
        }
        else if (key === "text_conflict" && ["snapshot","final_snapshot","completion"].includes(value)) state[key] = value
        else if (key === "tool_probe_status" && ["verified","unavailable"].includes(value)) state[key] = value
        else if (key === "tool_run_state" && ["closed","unknown"].includes(value)) state[key] = value
        else if (key === "summary_run_state" && ["closed","missing","live","done","unknown"].includes(value)) state[key] = value
        else if (key === "summary_kind" && (value === "history" || value === "turn_prefix")) state[key] = value
        else if (key === "summary_effort" && summaryEfforts.has(value)) state[key] = value
      }
    },
    pollBatch(bytes, delay, reason, hasState) {
      if (finished) return
      const key = bytes ? "data_polls" : "empty_polls"
      state[key] = (state[key] || 0) + 1
      if (hasState) state.poll_state_batches = (state.poll_state_batches || 0) + 1
      const counts = state.poll_batch_reasons ||= {}
      const outcome = pollReasons.has(reason) ? reason : "other"
      counts[outcome] = (counts[outcome] || 0) + 1
      if (Number.isSafeInteger(delay) && delay > 0) state.poll_batch_wait_ms = (state.poll_batch_wait_ms || 0) + delay
    },
    event(type) {
      if (finished) return
      const at = elapsed()
      milestones.first_remote_event_ms ??= at
      if (state.last_remote_event_ms !== undefined)
        state.max_event_gap_ms = Math.max(state.max_event_gap_ms || 0, at - state.last_remote_event_ms)
      state.last_remote_event_ms = at
      if (type === "thinking") state.first_thinking_ms ??= at
      if (type === "compact_boundary") state.compact_boundary_ms = at
      if (type === "text") {
        state.first_text_event_ms ??= at
        state.last_text_event_ms = at
        state.text_events = (state.text_events || 0) + 1
      }
      state.event_count = (state.event_count || 0) + 1
      state.last_event = eventTypes.has(type) ? type : "other"
    },
    beginPoll() { if (!finished) timing?.beginPoll() },
    operation(name, ms, timeout, ok) {
      if (finished) return
      if (name === "poll") timing?.endPoll()
      const operation = operations.has(name) ? name : "other"
      const duration = Math.max(0, Math.round(ms))
      const total = rpcTotals[operation] ||= { count: 0, ms: 0, max_ms: 0, failures: 0 }
      total.count++; total.ms += duration; total.max_ms = Math.max(total.max_ms, duration)
      if (ok !== true) total.failures++
      state.last_operation = operation
      if (operation === "poll") state.poll_count = (state.poll_count || 0) + 1
      rpc.push({ operation, ms: duration, timeout_ms: timeout, ok: ok === true })
      if (rpc.length > 8) rpc.shift()
    },
    fail: error => finish("failure", error),
    cancel: () => finish("failure", undefined, true),
    complete() { this.stage("completed"); return finish("complete") },
  }
}
