import { createHash } from "node:crypto"

export const transcriptKey = transcript => createHash("sha256").update(JSON.stringify(transcript)).digest("hex")
export const continuationKey = (scope, prefixHash, call, text) =>
  transcriptKey([scope, prefixHash, call.id, call.name, call.arguments, text])

// Each backend owns its pending tool replies. A successful take transfers
// cleanup responsibility to the new request before it can perform any I/O.
export function createContinuations({ now = () => performance.now(), schedule = setTimeout, cancel = clearTimeout } = {}) {
  const replyTimeoutMs = 90_000
  const parked = new Map()
  function remove(id, entry, dispose) {
    if (parked.get(id) !== entry) return
    parked.delete(id)
    cancel(entry.timer)
    if (!dispose) return entry.state
    try { Promise.resolve(entry.cleanup(entry.state)).catch(() => {}) } catch {}
  }
  return {
    park(id, fingerprint, state, cleanup) {
      if (!id || !fingerprint || !state || typeof cleanup !== "function" || parked.has(id)) return false
      const entry = { fingerprint, state, cleanup, expires: now() + replyTimeoutMs }
      entry.timer = schedule(() => remove(id, entry, true), replyTimeoutMs)
      entry.timer.unref?.()
      parked.set(id, entry)
      if (parked.size > 4) remove(...parked.entries().next().value, true)
      return true
    },
    take(id, fingerprint) {
      const entry = parked.get(id)
      if (entry) return remove(id, entry, entry.fingerprint !== fingerprint || now() >= entry.expires)
    },
    clear() {
      for (const [id, entry] of parked) remove(id, entry, true)
    }
  }
}
