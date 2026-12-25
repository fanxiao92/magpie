// One clock for the whole request, including retries. Only visible output
// ends the first-content guard. A later open gets its own stage limit.
const limits = { validation: 20_000, authorization: 20_000, catalog_lookup: 30_000, share_connect: 30_000,
  model_lookup: 30_000, capabilities: 30_000, opening: 90_000, waiting_start: 60_000,
  context_check: 30_000, sending: 30_000, first_content: 150_000 }

export function turnDeadline(client, overrides, now = () => performance.now()) {
  const budgets = { ...limits, ...overrides }
  budgets.tool_first_content ??= budgets.first_content
  budgets.summary_idle ??= budgets.first_content
  budgets.summary_total ??= 360_000
  const controller = new AbortController()
  const signal = client ? AbortSignal.any([client, controller.signal]) : controller.signal
  let startup, opening, tool, phase, summary
  const start = now()
  let firstDue = start + budgets.first_content, due = Infinity, timer, kind, budget, expired, stopped
  const clear = () => { clearTimeout(timer); timer = undefined }
  function check() {
    if (stopped || signal.aborted || due === Infinity) return
    const at = now(), lag = at - due
    if (lag < 0) return
    // Use the same cursor reader's latest state. A competing poll could
    // race a tool callback. Heartbeats alone cannot move this deadline.
    if (kind === "tool_first_content" && !tool.extended && phase === "waiting_completion" &&
        tool.running === true && !tool.changedTurn && at-tool.stateAt <= 10_000 && at-tool.progressAt <= 30_000) {
      const next = Math.min(tool.cap,firstDue+20_000)
      if (next > at) {
        tool.extended = next-firstDue
        due = firstDue = next
        budget = next-tool.at
        return
      }
    }
    if (tool) tool.end ??= at
    if (summary) summary.end = at
    expired = { deadline_kind: kind, deadline_ms: Math.round(budget), deadline_lag_ms: Math.round(lag) }
    controller.abort(new DOMException("Cindy Remote deadline exceeded", "TimeoutError"))
  }
  function schedule() {
    clear()
    check()
    if (signal.aborted || stopped || due === Infinity) return
    timer = setTimeout(schedule, Math.max(1, Math.ceil(due - now())))
  }
  function stage(name) {
    // A delayed event loop can deliver a resolved promise before a timer.
    check()
    if (signal.aborted || stopped) return
    phase = name
    const ms = startup && name === "waiting_start" ? undefined : budgets[name]
    const end = ms ? now() + ms : Infinity
    due = Math.min(end, firstDue)
    kind = due !== firstDue ? name : summary ? (firstDue === summary.cap ? "summary_total" : "summary_idle")
      : tool ? "tool_first_content" : "first_content"
    budget = kind === "tool_first_content" ? firstDue-tool.at : budgets[kind]
    schedule()
  }
  // A hidden run has no visible first byte. Start its own bounded wait
  // only after send acknowledgement. Polls and retries never renew it.
  function startSummary() {
    check()
    signal.throwIfAborted()
    if (summary || tool || stopped || firstDue === Infinity) return
    const at = now()
    summary = {at, last:at, cap:at+budgets.summary_total, text:0, thinking:0}
    firstDue = Math.min(summary.cap,at+budgets.summary_idle)
    stage("waiting_completion")
  }
  function summaryProgress(type) {
    check()
    signal.throwIfAborted()
    if (!summary || stopped || (type !== "text" && type !== "thinking")) return
    summary[type]++
    summary.last = now()
    firstDue = Math.min(summary.cap,summary.last+budgets.summary_idle)
    stage("waiting_completion")
  }
  function summaryMetrics() {
    if (!summary) return
    const at = summary.end ?? now()
    return {summary_idle_budget_ms:budgets.summary_idle,summary_total_budget_ms:budgets.summary_total,
      summary_wait_ms:Math.round(at-summary.at),summary_idle_ms:Math.round(at-summary.last),
      summary_progress_events:summary.text+summary.thinking,summary_text_events:summary.text}
  }
  // An MCP result can follow an approval, an upload and a reconnect.
  // Start once, after the result RPC returns. A permission alone never
  // earns more time. Poll retries still use this absolute deadline.
  function toolReply() {
    check()
    signal.throwIfAborted()
    if (tool || stopped || firstDue === Infinity) return
    tool = {at:now(), progress:0, extended:0, cap:firstDue+20_000}
    due = firstDue = Math.min(tool.cap,tool.at+budgets.tool_first_content)
    kind = "tool_first_content"
    budget = firstDue-tool.at
    schedule()
  }
  function observeTool(item) {
    if (!tool || tool.end !== undefined || signal.aborted || stopped) return
    // A delayed event loop can deliver late frames before the timer runs.
    check()
    if (signal.aborted) return
    const event = item.event
    if (item.t === "state") {
      const {currentTurnId,turnRunning} = item.state
      if (typeof currentTurnId === "string" && currentTurnId) {
        tool.turn ??= currentTurnId
        if (tool.turn !== currentTurnId) tool.changedTurn = true
      }
      tool.running = typeof turnRunning === "boolean" ? turnRunning : undefined
      tool.stateAt = now()
    }
    if (item.t !== "event" || event?.turnScope === "background" || event?.agentMeta?.parentUuid) return
    const data = event?.data
    if ((event?.type === "thinking" && data?.stage === "delta" && typeof data.text === "string" && data.text.trim()) ||
        (event?.type === "compact_boundary" && ["manual","auto"].includes(data?.trigger) &&
          Number.isSafeInteger(data.preTokens) && Number.isSafeInteger(data.postTokens) &&
          data.preTokens > data.postTokens && data.postTokens >= 0)) {
      tool.progress++
      tool.progressAt = now()
    }
  }
  function toolMetrics() {
    if (!tool) return
    const at = tool.end ?? now()
    const age = time => time === undefined ? undefined : Math.max(0,Math.round(at-time))
    return {tool_first_content_budget_ms:budgets.tool_first_content,
      tool_wait_ms:age(tool.at), tool_extension_ms:Math.round(tool.extended),
      tool_state_age_ms:age(tool.stateAt), tool_progress_age_ms:age(tool.progressAt),
      tool_running:tool.running, tool_progress_events:tool.progress}
  }

  // Keep the request clock alive long enough to verify a lost open ACK.
  // Retain the actual stage deadline, including time spent preparing payloads.
  function watchOpening(parent) {
    check()
    if (stopped || signal.aborted || kind !== "opening" || due >= firstDue) return
    const end = due
    due = firstDue
    kind = "first_content"
    budget = budgets.first_content
    schedule()
    return opening = watch(parent,end,"Pi open timed out",()=>{ opening = undefined })
  }
  function failOpening(lag) {
    check()
    if (stopped || signal.aborted) return
    expired = { deadline_kind:"opening", deadline_ms:budgets.opening, deadline_lag_ms:lag }
    controller.abort(new DOMException("Pi open timed out","TimeoutError"))
  }

  // An initial Pi start may time out without cancelling the whole turn.
  // Keep the original first-output deadline running across backoff and
  // reauthorization. Poll retries cannot renew this run's startup budget.
  function watchStartup(parent) {
    check()
    const ms = budgets.waiting_start
    if (!ms || stopped || signal.aborted || now()+ms >= firstDue) return
    return startup = watch(parent,now()+ms,"Pi startup timed out",()=>{ startup = undefined })
  }
  function watch(parent,end,message,release) {
    const local = new AbortController()
    const combined = AbortSignal.any([parent ?? signal,local.signal])
    let lag
    const expire = () => {
      lag ??= Math.max(0,Math.round(now()-end))
      local.abort(new DOMException(message,"TimeoutError"))
    }
    const timer = setTimeout(expire,Math.max(1,Math.ceil(end-now())))
    return {
      signal:combined,
      check() {
        check()
        if (now() >= end) expire()
        combined.throwIfAborted()
      },
      get expired() { return local.signal.aborted && combined.reason === local.signal.reason },
      get lag() { return lag },
      finish() { clearTimeout(timer); release() },
    }
  }
  function finish() {
    opening?.finish()
    startup?.finish()
    stopped = true
    clear()
    signal.removeEventListener("abort", clear)
  }
  signal.addEventListener("abort", clear, { once: true })
  stage("authorization")
  return {
    toolReply, observeTool, toolMetrics, startSummary, summaryProgress, summaryMetrics,
    signal, stage, finish, watchStartup, watchOpening, failOpening, firstBudget: budgets.first_content, get expired() { return expired },
    check() { check(); signal.throwIfAborted() },
    content() {
      check()
      signal.throwIfAborted()
      if (tool) tool.end ??= now()
      firstDue = due = Infinity
      clear()
    },
    // A segmented Pi summary intentionally hides intermediate checkpoints.
    // Renew only on a complete, validated checkpoint, never a poll or retry.
    checkpoint() {
      check()
      signal.throwIfAborted()
      const elapsed = summaryMetrics()?.summary_wait_ms
      summary = undefined
      firstDue = now() + budgets.first_content
      stage("authorization")
      return elapsed
    },
  }
}

// Give cooperative iterators time to close and persist a verified boundary.
// An RPC that ignores abort must not keep the HTTP request or lease forever.
export function boundedOnAbort(pending, signal, grace = 1000) {
  if (!signal) return pending
  return new Promise((resolve, reject) => {
    let timer
    const abort = () => { timer = setTimeout(() => reject(signal.reason), grace) }
    if (signal.aborted) abort()
    else signal.addEventListener("abort", abort, { once: true })
    Promise.resolve(pending).then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", abort)
      clearTimeout(timer)
    })
  })
}
