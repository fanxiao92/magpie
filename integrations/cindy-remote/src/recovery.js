import { randomUUID } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"
import { classifyFailure } from "./diagnostics.js"

// Cindy's controller uses this same bounded relay-key shape. The credential
// comes only from the authenticated run's state, never from the HTTP body.
export const validGroupSwitchToken = value => typeof value === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(value)

function modeFor(error, recovery, exposed, signal) {
  if (signal?.aborted || exposed) return undefined
  const failure = classifyFailure(error, false)
  if (["cancelled", "request_invalid", "payload_too_large", "authorization_revoked", "authentication_failed",
    "model_unavailable", "capability_unsupported", "protocol_invalid", "text_prefix_changed"].includes(failure.reason)) return undefined
  // O issues this only for a machine-scoped failure with another authorized
  // member. Reopening keeps the task id so O can exclude failed members.
  if (validGroupSwitchToken(recovery.nextGroupSwitchToken)) return "group_switch"
  if (!recovery.sendDispatched && ["timeout", "connection_lost", "transport_busy"].includes(failure.reason)) return "reconnect"
  if (failure.reason === "remote_model_error" && (failure.upstream_status === 429 || failure.upstream_status >= 500)) return "transient_retry"
  // A send timeout is ambiguous; an unknown model error may be a bad request.
  // Neither becomes a paid replay without an authoritative switch offer.
  return undefined
}

export async function* recoveryEvents(stream, { signal, diagnostics, maxAttempts = 3, wait } = {}) {
  const budget = Number.isInteger(maxAttempts) ? Math.max(1, Math.min(3, maxAttempts)) : 3
  const sessionId = randomUUID()
  let nextToken, mode = "initial"
  for (let attempt = 1; attempt <= budget; attempt++) {
    signal?.throwIfAborted()
    diagnostics?.beginAttempt(attempt, budget, mode)
    const recovery = { sessionId, sendDispatched: false, ...(nextToken ? { groupSwitchToken: nextToken } : {}) }
    let exposed = false
    try {
      for await (const event of stream(recovery)) {
        if ((event.type === "text" && typeof event.data?.text === "string" && event.data.text.length > 0)
          || event.type === "client-tool-call" || event.type === "done") exposed = true
        yield event
      }
      return
    } catch (error) {
      const nextMode = attempt < budget ? modeFor(error, recovery, exposed, signal) : undefined
      if (!nextMode) throw error
      diagnostics?.retry(error, nextMode)
      // A transport retry of a handoff keeps O's still-valid exclusions.
      nextToken = nextMode === "group_switch" ? recovery.nextGroupSwitchToken : recovery.groupSwitchToken
      mode = nextMode
      const ms = attempt * 1000
      if (wait) await wait(ms, { signal })
      else await delay(ms, undefined, { signal })
      signal?.throwIfAborted()
    }
  }
}
