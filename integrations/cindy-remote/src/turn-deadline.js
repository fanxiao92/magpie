// One clock for the whole request, including retries. Only visible output
// ends the first-content guard. A later open gets its own stage limit.
const limits = { validation: 20_000, authorization: 20_000, catalog_lookup: 30_000, share_connect: 30_000,
  model_lookup: 30_000, capabilities: 30_000, opening: 90_000, waiting_start: 60_000,
  context_check: 30_000, sending: 30_000, first_content: 150_000 }

export function turnDeadline(client, overrides, now = () => performance.now()) {
  const budgets = { ...limits, ...overrides }
  const controller = new AbortController()
  const signal = client ? AbortSignal.any([client, controller.signal]) : controller.signal
  let startup
  const start = now()
  let firstDue = start + budgets.first_content, due = Infinity, timer, kind, budget, expired, stopped
  const clear = () => { clearTimeout(timer); timer = undefined }
  function check() {
    if (stopped || signal.aborted || due === Infinity) return
    const lag = now() - due
    if (lag < 0) return
    expired = { deadline_kind: kind, deadline_ms: budget, deadline_lag_ms: Math.round(lag) }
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
    const ms = startup && name === "waiting_start" ? undefined : budgets[name]
    const end = ms ? now() + ms : Infinity
    due = Math.min(end, firstDue)
    kind = due === firstDue ? "first_content" : name
    budget = budgets[kind]
    schedule()
  }
  // An initial Pi start may time out without cancelling the whole turn.
  // Keep the original first-output deadline running across backoff and
  // reauthorization. Poll retries cannot renew this run's startup budget.
  function watchStartup(parent) {
    check()
    const ms = budgets.waiting_start
    if (!ms || stopped || signal.aborted || now()+ms >= firstDue) return
    const local = new AbortController(), end = now()+ms
    const combined = AbortSignal.any([parent ?? signal,local.signal])
    const expire = () => local.abort(new DOMException("Pi startup timed out","TimeoutError"))
    const timer = setTimeout(expire,ms)
    startup = {
      signal:combined,
      check() {
        check()
        if (now() >= end) expire()
        combined.throwIfAborted()
      },
      get expired() { return local.signal.aborted && combined.reason === local.signal.reason },
      finish() { clearTimeout(timer); startup = undefined },
    }
    return startup
  }
  function finish() {
    startup?.finish()
    stopped = true
    clear()
    signal.removeEventListener("abort", clear)
  }
  signal.addEventListener("abort", clear, { once: true })
  stage("authorization")
  return {
    signal, stage, finish, watchStartup, firstBudget: budgets.first_content, get expired() { return expired },
    check() { check(); signal.throwIfAborted() },
    content() {
      check()
      signal.throwIfAborted()
      firstDue = due = Infinity
      clear()
    },
    // A segmented Pi summary intentionally hides intermediate checkpoints.
    // Renew only on a complete, validated checkpoint, never a poll or retry.
    checkpoint() {
      check()
      signal.throwIfAborted()
      firstDue = now() + budgets.first_content
      stage("authorization")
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
