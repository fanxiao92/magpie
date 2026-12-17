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
        entry = { force }
        entries.set(key, entry)
        if (entries.size > 64) entries.delete(entries.keys().next().value)
        // Completion only mutates this entry, never re-inserts a superseded
        // or invalidated value. An obsolete failure cannot evict a newer one.
        entry.pending = Promise.resolve().then(load).then(({ caps, rows }) => {
          entry.value = { caps, rows }
          entry.expires = now() + 120_000
          return entry.value
        }).finally(() => {
          delete entry.pending
          if (!entry.value && entries.get(key) === entry) entries.delete(key)
        })
      }
      if (!signal) return entry.pending
      let abort
      try {
        const cancelled = new Promise((_, reject) => {
          abort = () => reject(signal.reason)
          signal.addEventListener("abort", abort, { once: true })
        })
        return await Promise.race([entry.pending, cancelled])
      } finally { signal.removeEventListener("abort", abort) }
    }
  }
}
