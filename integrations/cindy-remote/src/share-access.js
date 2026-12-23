import { setTimeout as sleep } from "node:timers/promises"
import { classifyFailure, diagnosticError } from "./diagnostics.js"

// Only the authenticated, read-only listing can be repeated. In particular
// a failed credential exchange must never become a retry of a POST or turn.
const failed = new WeakSet()
export const shareReadFailed = error => failed.has(error)
const delays = [1000, 3000]

export function accessFailure(error, step, diagnostics) {
  if (failed.has(error)) return error
  const { reason, upstream_status: status } = classifyFailure(error, false)
  const kind = reason !== "unknown" ? reason :
    status >= 500 ? "upstream_unavailable" : status ? "authorization_rejected" : "authorization_unavailable"
  const failure = diagnosticError(kind, error)
  diagnostics?.mark({ authorization_step:step })
  failed.add(failure)
  return failure
}

export async function readShares(operation, { signal, diagnostics, wait = sleep } = {}) {
  for (let i = 0; ; i++) {
    signal?.throwIfAborted()
    diagnostics?.deadline?.check?.()
    try {
      const value = await operation()
      signal?.throwIfAborted()
      if (i) diagnostics?.mark({ authorization_recovered:true })
      return value
    } catch (error) {
      signal?.throwIfAborted()
      if (failed.has(error)) throw error
      const failure = accessFailure(error, "share_list", diagnostics)
      const { reason, upstream_status: status } = classifyFailure(failure, false)
      const transient = status ? [408, 429, 500, 502, 503, 504].includes(status) :
        ["timeout", "connection_lost", "transport_busy"].includes(reason)
      // Do not shorten a server's explicit minimum wait or keep the
      // admission path blocked for a long rate-limit period.
      const ms = Math.max(delays[i] || 0, error?.retryAfterMs || 0)
      if (!transient || i >= delays.length || ms > 5000) throw failure
      diagnostics?.authRetry?.(failure, ms)
      diagnostics?.authPhase?.("backoff")
      await wait(ms, undefined, {signal})
    }
  }
}
