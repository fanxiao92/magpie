// One cache per backend. The loader owns the discovery lease and returns
// only public capabilities and normalized model rows, never a live session.
export function createMetadataCache(now = Date.now) {
  const entries = new Map()
  return {
    clear() { entries.clear() },
    invalidate(key) { entries.delete(key) },
    async get(key, load, { signal, force = false, diagnostics } = {}) {
      signal?.throwIfAborted()
      let entry = entries.get(key)
      const hit = !!entry?.value && !force && now() < entry.expires
      const joined = !!entry?.pending && (!force || entry.force)
      diagnostics?.mark({ metadata_cache_hit: hit, metadata_coalesced: joined })
      if (hit || joined) {
        entries.delete(key)
        entries.set(key, entry)
        if (hit) return entry.value
      } else {
        entry = { force, waiters: 0, controller: new AbortController() }
        entries.set(key, entry)
        if (entries.size > 64) entries.delete(entries.keys().next().value)
        // Completion only mutates this entry, never re-inserts a superseded
        // or invalidated value. An obsolete failure cannot evict a newer one.
        entry.pending = Promise.resolve().then(() => load(entry.controller.signal)).then(({ caps, rows }) => {
          entry.value = { caps, rows }
          entry.expires = now() + 120_000
          return entry.value
        }).finally(() => {
          delete entry.pending
          if (!entry.value && entries.get(key) === entry) entries.delete(key)
        })
      }
      entry.waiters++
      let abort
      try {
        if (!signal) return await entry.pending
        const cancelled = new Promise((_, reject) => {
          abort = () => reject(signal.reason)
          signal.addEventListener("abort", abort, { once: true })
        })
        return await Promise.race([entry.pending, cancelled])
      } finally {
        if (abort) signal.removeEventListener("abort", abort)
        if (--entry.waiters === 0 && entry.pending) {
          if (entries.get(key) === entry) entries.delete(key)
          entry.controller.abort()
        }
      }
    }
  }
}
