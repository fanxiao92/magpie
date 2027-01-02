import { createHash } from "node:crypto"
import { classifyFailure } from "./diagnostics.js"

export const transcriptKey = transcript => createHash("sha256").update(JSON.stringify(transcript)).digest("hex")
export const continuationKey = (scope, prefixHash, call, text) =>
  transcriptKey([scope, prefixHash, call.id, call.name, call.arguments, text])

const longReplyMs = 20 * 60_000
const renewalMs = 5 * 60_000
const maxReplyMs = 60 * 60_000
const shortReplyMs = 90_000
const holdIntervalMs = 60_000

// Each backend owns its pending tool replies. A successful take transfers
// cleanup responsibility to the new request before it can perform any I/O.
export function createContinuations({ now = () => performance.now(), schedule = setTimeout, cancel = clearTimeout,
  capacity = 24, holdReload } = {}) {
  const parked = new Map()
  function remove(id, entry, outcome) {
    if (parked.get(id) !== entry) return
    parked.delete(id)
    try { entry.releaseReload?.() } catch {}
    cancel(entry.timer)
    if (entry.pulse) cancel(entry.pulse)
    entry.controller?.abort()
    if (entry.onEnd && (outcome !== "claimed" || entry.holds || now() - entry.started >= shortReplyMs)) {
      try { entry.onEnd(outcome, Math.round(now() - entry.started), entry.holds, entry.failures, entry.lastFailure) } catch {}
    }
    if (outcome === "claimed") return entry.state
    try { Promise.resolve(entry.cleanup(entry.state)).catch(() => {}) } catch {}
  }
  return {
    park(id, fingerprint, state, cleanup, hold, onEnd) {
      if (!id || !fingerprint || !state || typeof cleanup !== "function" || parked.has(id)) return false
      const replyTimeoutMs = hold ? longReplyMs : shortReplyMs
      const started = now()
      const entry = { fingerprint, state, cleanup, started, expires: started + replyTimeoutMs,
        onEnd: hold && onEnd, holds: 0, failures: 0 }
      const expire = () => {
        if (parked.get(id) !== entry) return
        const left = entry.expires - now()
        if (left <= 0) return remove(id, entry, "expired")
        entry.timer = schedule(expire, left)
        entry.timer.unref?.()
      }
      entry.timer = schedule(expire, replyTimeoutMs)
      entry.timer.unref?.()
      try { entry.releaseReload = holdReload?.() } catch {}
      parked.set(id, entry)
      if (parked.size > capacity) remove(...parked.entries().next().value, "evicted")
      if (hold) {
        entry.controller = new AbortController()
        // The host drops unread runs after three minutes. A failed heartbeat
        // is not proof of a lost run; never reply, reopen or move the cursor.
        let retryAvailable = true
        const arm = (delay = holdIntervalMs) => {
          if (parked.get(id) !== entry || now() + delay >= entry.expires) return
          entry.pulse = schedule(async () => {
            if (parked.get(id) !== entry || now() >= entry.expires) return
            entry.holds++
            try {
              const live = await hold(state, entry.controller.signal)
              if (parked.get(id) !== entry) return
              const at = now()
              if (at >= entry.expires) return remove(id, entry, "expired")
              if (live === false) return remove(id, entry, "unavailable")
              // Only an explicit live response buys time. The existing timer
              // rechecks this deadline, even when callbacks were suspended.
              if (live === true) entry.expires = Math.min(started + maxReplyMs, Math.max(entry.expires, at + renewalMs))
              retryAvailable = true
            } catch (error) {
              entry.failures++
              entry.lastFailure = classifyFailure(error,false)
              // Leave room for another read before the host expires the run.
              // Only one early retry per outage, never overlapping a hold.
              if (retryAvailable) {
                retryAvailable = false
                return arm(15_000)
              }
            }
            arm()
          }, delay)
          entry.pulse.unref?.()
        }
        arm()
      }
      return true
    },
    take(id, fingerprint) {
      const entry = parked.get(id)
      if (!entry) return
      if (now() >= entry.expires) return remove(id, entry, "expired")
      // Another branch can reuse a call ID. It has no authority to
      // release the active guest writer or invalidate its pending result.
      if (entry.state.executorDeviceId && entry.fingerprint !== fingerprint) return
      return remove(id, entry, entry.fingerprint === fingerprint ? "claimed" : "mismatch")
    },
    // A direct guest cannot open a second writer while this tool is parked.
    // Return only the native binding. The caller must spend the receipt and
    // detach this exact entry synchronously before attempting a close.
    guestFollowup(id, fingerprint, task) {
      const entry = parked.get(id)
      if (!task || !entry || entry.fingerprint !== fingerprint || now() >= entry.expires) return
      const state = entry.state
      if (state.checkpoint || state.nativeTask !== task || !state.nativeId || !state.executorDeviceId) return
      const {runId, nativeId, executorDeviceId, context, branchRef, awaiting} = state
      return {liveFollowup:true, runId, nativeId, task, executorDeviceId, context, branchRef,
        pending:awaiting.map(row=>row.index)}
    },
    // Observing a follow-up is not a claim. Keep the old tool live until
    // its exact successor finishes. Concurrent claims and reuse of an ID
    // invalidate this ticket even when the replacement has the same digest.
    replacement(id, fingerprint) {
      const entry = parked.get(id)
      if (!entry || entry.fingerprint !== fingerprint || entry.state.checkpoint) return
      return () => {
        if (parked.get(id) !== entry) return false
        remove(id, entry, "superseded")
        return true
      }
    },
    releaseCheckpoint(id, fingerprint, runId) {
      const entry = parked.get(id)
      if (entry?.fingerprint !== fingerprint || entry.state.runId !== runId) return
      remove(id, entry, "claimed").release()
    },
    clear() {
      for (const [id, entry] of parked) remove(id, entry, "cleared")
    }
  }
}
