import { shareReadFailed } from "./share-access.js"
import { randomUUID } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"
import { openDetail } from "./open-failure.js"
import { classifyFailure } from "./diagnostics.js"

// Application recovery floors, not TCP retransmission timers. Positive jitter
// spreads clients out without retrying earlier than the configured cool-down.
const retryDelaysMs = [5000, 10000, 30000]
const maxRecoveryAttempts = retryDelaysMs.length + 1

// Cindy's controller uses this same bounded relay-key shape. The credential
// comes only from the authenticated run's state, never from the HTTP body.
export const validGroupSwitchToken = value => typeof value === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(value)

export function untilCancelled(operation, signal) {
  signal?.throwIfAborted()
  if (!signal) return Promise.resolve().then(operation)
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener("abort", abort, { once: true })
    Promise.resolve().then(() => { signal.throwIfAborted(); return operation() }).then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort))
  })
}

// Polls use the same buffered cursor. A Pi tool result uses the same
// request ID and prepared payload. Neither operation may open a new run.
// Separate budgets span all attempts of this logical HTTP request.
function retryOnLink({ signal, diagnostics, wait, random = Math.random }, kind) {
  const result = kind === "tool_result"
  let used = 0
  const parent = signal
  return async (operation, reconnect, signal = parent) => {
    let resuming = false
    for (;;) {
      signal?.throwIfAborted()
      try {
        if (resuming && reconnect) await untilCancelled(reconnect, signal)
        const value = await untilCancelled(operation, signal)
        signal?.throwIfAborted()
        if (resuming) {
          if (result) diagnostics?.replyResumed()
          else diagnostics?.pollResumed()
        }
        return value
      } catch (error) {
        signal?.throwIfAborted()
        const failure = classifyFailure(error, false)
        // A timeout alone is not evidence of a broken result link. Never
        // redeliver after a supplier error, cancellation or loss of access.
        const recoverable = result
          ? reconnect && !failure.upstream_status && ["connection_lost", "transport_busy"].includes(failure.reason)
          : ![401, 403].includes(failure.upstream_status) && ["timeout", "connection_lost", "transport_busy"].includes(failure.reason)
        if (!recoverable || used >= retryDelaysMs.length) throw error
        const baseMs = retryDelaysMs[used++]
        const ms = baseMs + Math.round(baseMs * 0.2 * random())
        const prior = result ? diagnostics?.replyRetry(error, used, ms) : diagnostics?.pollRetry(error, used, ms)
        diagnostics?.stage(result ? "reply_resume_wait" : "poll_resume_wait")
        try {
          await untilCancelled(() => wait ? wait(ms, { signal }) : delay(ms, undefined, { signal }), signal)
        } finally { if (prior) diagnostics?.stage(prior) }
        resuming = true
      }
    }
  }
}

export function createPollRecovery(options = {}) {
  return { read:retryOnLink(options, "poll") }
}

// Only a rejected open RPC may use this exception. Unknown codes can be
// policy or input errors. Never infer a transport fault from the error text.
export function describeOpenFailure(error) {
  const failure = classifyFailure(error, false)
  return { kind: openFailureKind(error, failure), detail: openDetail(error, failure), closed:false }
}

function openFailureKind(error, failure) {
  if (failure.reason !== "unknown") return failure.reason
  if (failure.upstream_status) return "http_rejection"
  if (failure.source_code || error?.cause || error?.name !== "Error") return "other_rejection"
  if (error.code === "REMOTE_ERROR") return "remote_error"
  return error.code == null ? "unclassified" : "other_rejection"
}

function modeFor(error, recovery, exposed, signal) {
  if (signal?.aborted || exposed || shareReadFailed(error)) return undefined
  const failure = classifyFailure(error, false)
  if (["context_length_exceeded", "cancelled", "request_invalid", "payload_too_large", "authorization_revoked", "authentication_failed",
    "model_unavailable", "capability_unsupported", "protocol_invalid", "checkpoint_duplicate", "text_prefix_changed"].includes(failure.reason)) return undefined
  // A resumed send has one exception to the no-replay rule. The protocol
  // reader must have seen the quota rejection and confirmed the close.
  if (failure.reason === "usage_limit") {
    return recovery.quotaTask && validGroupSwitchToken(recovery.nextGroupSwitchToken) ? "group_switch" : undefined
  }
  if (recovery.quotaSwitch && recovery.sendDispatched) return undefined
  // A generic Pi startup error gets one chance on the initial, unsent
  // request. It cannot extend another retry chain or borrow a send receipt.
  if (recovery.retryOpen && !recovery.sendDispatched) return undefined
  if (recovery.startRejected) {
    return recovery.startBusy && recovery.startClosed && recovery.canRetryStart &&
      !recovery.sendDispatched && !recovery.resumed && !recovery.toolBoundary &&
      failure.reason === "start_busy" ? "start_retry" : undefined
  }
  if (recovery.startTimedOut) {
    if (recovery.startClosed && !recovery.sendDispatched && recovery.canRetryStart) return "start_retry"
    return undefined
  }
  const rejected = recovery.openFailure
  if (rejected && (!rejected.closed || recovery.sendDispatched || ["policy","request","rate_limit","ambiguous"].includes(rejected.detail))) return undefined
  // A lost open acknowledgement is special. Only a same-run absence
  // receipt followed by a confirmed close permits one new run.
  if (rejected && ["timeout","connection_lost"].includes(rejected.kind)) {
    return rejected.missing && recovery.canRetryStart ? "open_retry" : undefined
  }
  if (failure.reason === "unknown" && rejected?.closed &&
      (["capacity","temporary"].includes(rejected.detail) ||
        (rejected.detail === "generic" && ["unclassified","remote_error"].includes(rejected.kind)))) return "open_retry"
  // O issues this only for a machine-scoped failure with another authorized
  // member. Reopening keeps the task id so O can exclude failed members.
  if (validGroupSwitchToken(recovery.nextGroupSwitchToken)) return "group_switch"
  if (!recovery.sendDispatched && ["timeout", "connection_lost", "transport_busy"].includes(failure.reason)) return "reconnect"
  if (failure.reason === "remote_model_error" && (failure.upstream_status === 429 || failure.upstream_status >= 500)) return "transient_retry"
  // A send timeout is ambiguous; an unknown model error may be a bad request.
  // Neither becomes a paid replay without an authoritative switch offer.
  return undefined
}

export async function* recoveryEvents(stream, { signal, diagnostics, maxAttempts = maxRecoveryAttempts, wait, random = Math.random } = {}) {
  const budget = Number.isInteger(maxAttempts) ? Math.max(1, Math.min(maxRecoveryAttempts, maxAttempts)) : maxRecoveryAttempts
  let sessionId = randomUUID(), quotaSwitch = false
  const pollRecovery = createPollRecovery({ signal, diagnostics, wait, random })
  const deliverResult = retryOnLink({ signal, diagnostics, wait, random }, "tool_result")
  async function backoff(error, mode, attempt) {
    const baseMs = retryDelaysMs[attempt-1]
    const ms = baseMs + Math.round(baseMs * 0.2 * random())
    diagnostics?.retry(error, mode, ms)
    diagnostics?.stage("retry_wait")
    await untilCancelled(() => wait ? wait(ms, { signal }) : delay(ms, undefined, { signal }), signal)
    signal?.throwIfAborted()
  }
  let nextToken, mode = "initial"
  for (let attempt = 1; attempt <= budget; attempt++) {
    signal?.throwIfAborted()
    diagnostics?.beginAttempt(attempt, budget, mode)
    const recovery = { sessionId, quotaSwitch, sendDispatched: false, canRetryStart: attempt === 1 && attempt < budget,
      retryOpen: mode === "open_retry" || mode === "start_retry", pollRecovery, deliverResult, ...(nextToken ? { groupSwitchToken: nextToken } : {}) }
    // Keep the caller's loop and prepared prompt alive. This one startup
    // allowance is shared by all hidden parts and the final visible run.
    recovery.segment = async function* (task, run, refresh) {
      // Only the visible branch run shares the caller's task and offer.
      // Hidden summary tasks must never receive or export that capability.
      const foreground = task === sessionId
      const base = { sessionId:task, pollRecovery,
        ...(foreground && {groupSwitchToken:recovery.groupSwitchToken, toolBoundary:recovery.toolBoundary}) }
      async function* execute(part) {
        try {
          yield* run(part)
        } finally {
          if (foreground && part.quotaTask) {
            recovery.quotaTask = part.quotaTask
            recovery.nextGroupSwitchToken = part.nextGroupSwitchToken
          }
        }
      }
      const part = {...base,canRetryStart:recovery.canRetryStart}
      try {
        yield* execute(part)
      } catch (error) {
        if (!part.canRetryStart || part.sendDispatched || part.resumed) throw error
        const retry = modeFor(error,part,false,signal)
        if (retry !== "open_retry" && retry !== "start_retry") throw error
        recovery.canRetryStart = false
        await backoff(error,retry,attempt)
        attempt++
        diagnostics?.beginAttempt(attempt,budget,retry)
        await refresh()
        signal?.throwIfAborted()
        yield* execute({...base,retryOpen:true})
      }
    }
    let exposed = false
    try {
      for await (const event of stream(recovery)) {
        if ((event.type === "text" && typeof event.data?.text === "string" && event.data.text.length > 0)
          || event.type === "client-tool-call" || event.type === "done") exposed = true
        yield event
      }
      return
    } catch (error) {
      const eligible = !!recovery.quotaTask || (!recovery.segmented && !recovery.resumed)
      const nextMode = eligible && attempt < budget ? modeFor(error, recovery, exposed, signal) : undefined
      if (!nextMode || (nextMode === "open_retry" && attempt !== 1)) throw error
      if (recovery.quotaTask) {
        sessionId = recovery.quotaTask
        quotaSwitch = true
      }
      await backoff(error,nextMode,attempt)
      // A transport retry of a handoff keeps O's still-valid exclusions.
      nextToken = nextMode === "group_switch" ? recovery.nextGroupSwitchToken : recovery.groupSwitchToken
      mode = nextMode
    }
  }
}
