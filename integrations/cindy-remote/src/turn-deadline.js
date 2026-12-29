// One clock for the whole request, including retries. Only visible output
// ends the first-content guard. A later open gets its own stage limit.
const limits = { validation: 20_000, authorization: 20_000, catalog_lookup: 30_000, share_connect: 30_000,
  model_lookup: 30_000, capabilities: 30_000, opening: 90_000, waiting_start: 60_000,
  context_check: 30_000, sending: 30_000, first_content: 150_000 }

export function turnDeadline(client, overrides, now = () => performance.now()) {
  const budgets = { ...limits, ...overrides }
  budgets.tool_first_content ??= budgets.first_content
  budgets.tool_total ??= 360_000
  budgets.summary_idle ??= budgets.first_content
  budgets.summary_total ??= 360_000
  budgets.summary_batch_total ??= 1_200_000
  const controller = new AbortController()
  const signal = client ? AbortSignal.any([client, controller.signal]) : controller.signal
  let startup, opening, tool, phase, summary, toolCap = Infinity
  let batch
  const start = now()
  let firstDue = start + budgets.first_content, due = Infinity, timer, kind, budget, expired, stopped
  const clear = () => { clearTimeout(timer); timer = undefined }
  function check() {
    if (stopped || signal.aborted || due === Infinity) return
    const at = now(), lag = at - due
    if (lag < 0) return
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
    firstDue = Math.min(firstDue,toolCap)
    const batchDue = batch?.active ? batch.due : Infinity
    due = Math.min(end, firstDue, batchDue)
    kind = due !== Infinity && due === batchDue ? "summary_batch"
      : due !== firstDue ? name : due !== Infinity && due === toolCap ? "tool_total"
      : summary ? (firstDue === summary.cap ? "summary_total" : "summary_idle")
      : tool ? "tool_first_content" : "first_content"
    budget = kind === "summary_batch" ? batch.due-batch.at : budgets[kind]
    schedule()
  }
  // Only the selected, bounded segment plan can pause the foreground
  // clock. Never mint a new tool budget on a retry or on a progress event.
  function startBatch(remaining) {
    check()
    signal.throwIfAborted()
    if (batch || tool || stopped || firstDue === Infinity || !remaining) return
    const at = now()
    batch = {at,active:true,toolRemaining:toolCap-at,peak:0}
    toolCap = Infinity
    updateBatch(remaining)
  }
  function updateBatch(remaining, elapsed = 0) {
    if (!batch?.active) return
    check()
    signal.throwIfAborted()
    const at = now()
    batch.peak = Math.max(batch.peak, elapsed)
    if (remaining > 0) {
      // Reserve one complete part and allow for setup and slow past parts.
      // Only a validated checkpoint can re-estimate the unsent tail.
      const perPart = Math.max(budgets.summary_idle, Math.ceil(batch.peak*1.5))
      const estimate = Math.max(budgets.summary_total, remaining*perPart) + budgets.model_lookup
      batch.due = Math.min(batch.at+budgets.summary_batch_total, at+estimate)
    } else {
      batch.active = false
      batch.end = at
      toolCap = at + batch.toolRemaining
    }
    stage(phase)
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
    const timing = batch && {summary_batch_budget_ms:Math.round(batch.due-batch.at),
      summary_batch_ms:Math.round((batch.end ?? summary?.end ?? now())-batch.at)}
    if (!summary) return timing
    const at = summary.end ?? now()
    return {...timing,summary_idle_budget_ms:budgets.summary_idle,summary_total_budget_ms:budgets.summary_total,
      summary_wait_ms:Math.round(at-summary.at),summary_idle_ms:Math.round(at-summary.last),
      summary_progress_events:summary.text+summary.thinking,summary_text_events:summary.text}
  }
  // Setup, authorization and retries spend the original foreground budget.
  // Only time in an explicit private summary batch is charged separately.
  function toolRequest() {
    if (batch?.active || toolCap !== Infinity || stopped || firstDue === Infinity || signal.aborted) return
    check()
    if (signal.aborted) return
    toolCap = start + budgets.tool_total
    firstDue = Math.min(firstDue,toolCap)
    // Binding a shorter total may reduce an active stage, never restart it.
    if (toolCap <= due) {
      due = toolCap
      kind = "tool_total"
      budget = budgets.tool_total
      schedule()
    }
  }
  function toolReply() {
    check()
    signal.throwIfAborted()
    if (tool || stopped || firstDue === Infinity) return
    toolRequest()
    signal.throwIfAborted()
    const at = now()
    firstDue = Math.min(toolCap,at+budgets.tool_first_content)
    tool = {at, initialDue:firstDue, last:at, progress:0, renewals:0, extended:0}
    stage("waiting_completion")
  }
  function observeTool(item) {
    if (!tool || tool.end !== undefined || signal.aborted || stopped) return
    // Check the old deadline before admitting a possibly delayed frame.
    check()
    const event = item.event, at = now()
    if (item.t === "state") {
      const {currentTurnId,turnRunning} = item.state
      if (typeof currentTurnId === "string" && currentTurnId) {
        tool.turn ??= currentTurnId
        if (tool.turn !== currentTurnId) tool.changedTurn = true
      }
      if (turnRunning === false || item.state.providerGroupSwitch !== undefined) tool.stopped = true
      // A late snapshot can disqualify a handle, never earn more time.
      if (!signal.aborted) {
        tool.running = typeof turnRunning === "boolean" ? turnRunning : undefined
        tool.stateAt = at
      }
      if (tool.changedTurn || tool.stopped) return "inactive"
      return
    }
    if (signal.aborted || phase !== "waiting_completion" || tool.changedTurn || tool.stopped ||
        item.t !== "event" || event?.turnScope === "background" || event?.agentMeta?.parentUuid) return
    const data = event?.data
    // A measured reduction is its own evidence. A repeated snapshot of
    // that boundary must never reset idle time. Thinking also needs a
    // recent running snapshot from this reader, never a background agent.
    const compact = event?.type === "compact_boundary" && tool.compactAt === undefined &&
      ["manual","auto"].includes(data?.trigger) && Number.isSafeInteger(data.preTokens) &&
      Number.isSafeInteger(data.postTokens) && data.preTokens <= 2147483647 &&
      data.preTokens > data.postTokens && data.postTokens > 0
    const thinking = event?.type === "thinking" && data?.stage === "delta" &&
      data.isFullText !== true && typeof data.text === "string" && data.text.trim() &&
      tool.running === true && at-tool.stateAt <= 10_000
    if (!compact && !thinking) return
    if (compact) tool.compactAt = at
    tool.progress++
    tool.last = at
    const next = Math.min(toolCap,at+budgets.tool_first_content)
    if (next > firstDue) {
      tool.renewals++
      firstDue = next
      tool.extended = firstDue - tool.initialDue
      stage("waiting_completion")
    }
    if (compact) return "compacted"
  }
  // A read-only query shares the foreground cursor. It never counts as
  // progress, even if the supplier reports a smaller context.
  function probeTool() {
    if (!tool || tool.probed || tool.end !== undefined || signal.aborted || stopped ||
        tool.changedTurn || tool.stopped || phase !== "waiting_completion") return false
    const at = now()
    if (at >= due || at-tool.last < 120_000 ||
        tool.running !== true || at-tool.stateAt > 10_000) return false
    tool.probed = true
    return true
  }
  function toolProbeCurrent() {
    return tool?.probed && !tool.changedTurn && !tool.stopped && !signal.aborted && !stopped && tool.end === undefined
  }
  function toolMetrics() {
    if (!tool) return
    const at = tool.end ?? now()
    const age = time => time === undefined ? undefined : Math.max(0,Math.round(at-time))
    return {tool_first_content_budget_ms:budgets.tool_first_content,
      tool_wait_ms:age(tool.at), tool_extension_ms:Math.round(tool.extended),
      tool_total_budget_ms:budgets.tool_total, tool_renewals:tool.renewals,
      tool_idle_ms:age(tool.last), tool_after_compact_ms:age(tool.compactAt),
      tool_state_age_ms:age(tool.stateAt), tool_progress_age_ms:tool.progress ? age(tool.last) : undefined,
      tool_running:tool.running, tool_progress_events:tool.progress,
      tool_compacted:tool.compactAt !== undefined, tool_turn_changed:!!tool.changedTurn}
  }

  // Keep the request clock alive long enough to verify a lost open ACK.
  // Retain the actual stage deadline, including time spent preparing payloads.
  function watchOpening(parent) {
    check()
    if (stopped || signal.aborted || kind !== "opening" || due >= firstDue) return
    const end = due
    due = batch?.active ? Math.min(firstDue,batch.due) : firstDue
    kind = batch?.active && due === batch.due ? "summary_batch" : "first_content"
    budget = kind === "summary_batch" ? batch.due-batch.at : budgets.first_content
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
    toolRequest, toolReply, observeTool, probeTool, toolProbeCurrent, toolMetrics, startBatch, updateBatch, startSummary, summaryProgress, summaryMetrics,
    signal, stage, finish, watchStartup, watchOpening, failOpening, firstBudget: budgets.first_content, get expired() { return expired },
    check() { check(); signal.throwIfAborted() },
    content() {
      check()
      signal.throwIfAborted()
      if (tool) tool.end ??= now()
      firstDue = due = toolCap = Infinity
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
