// A local scheduler delay can overlap a remote wait. Do not subtract it
// from a deadline or attribute the shared plugin process to a single turn.
const interval = 1000
function counter(fn) {
  try {
    const result = fn()
    if (Number.isFinite(result) && result >= 0) return result
  } catch { /* Unsupported process counters must not affect a reply. */ }
}

export function runtimeTiming(now, {
  cpu = () => process.cpuUsage(),
  rss = () => process.memoryUsage.rss?.() ?? process.memoryUsage().rss,
  every = setInterval, clear = clearInterval,
} = {}) {
  const cpuMs = () => counter(() => {
    const {user,system} = cpu()
    return (user + system) / 1000
  })
  const initial = cpuMs()
  let due = now()+interval, peak, active, longest = -1
  const stats = { loop_lag_ms:0, slow_polls:0 }
  function memory() {
    const bytes = counter(rss)
    if (bytes !== undefined) peak = Math.max(peak ?? 0, bytes)
  }
  function observe(at) {
    const lag = Math.max(0,Math.round(at-due))
    stats.loop_lag_ms = Math.max(stats.loop_lag_ms,lag)
    if (active) active.lag = Math.max(active.lag, Math.min(lag,Math.max(0,Math.round(at-active.start))))
  }
  memory()
  const timer = every(() => {
    const at = now()
    observe(at)
    due = at+interval
    memory()
  },interval)
  timer.unref?.()
  return {
    beginPoll() {
      active = {start:now(),cpu:cpuMs(),lag:0}
    },
    endPoll() {
      if (!active) return
      const at = now()
      observe(at)
      const elapsed = at-active.start
      if (elapsed >= 15_000) stats.slow_polls++
      if (elapsed > longest) {
        longest = elapsed
        stats.poll_max_lag_ms = active.lag
        const used = cpuMs()
        delete stats.poll_max_cpu_ms
        if (used >= active.cpu) stats.poll_max_cpu_ms = Math.round(used-active.cpu)
      }
      active = undefined
    },
    finish() {
      clear(timer)
      observe(now())
      memory()
      const used = cpuMs()
      if (used >= initial) stats.host_cpu_ms = Math.round(used-initial)
      if (peak !== undefined) stats.host_rss_peak_mib = Math.ceil(peak / 1048576)
      return stats
    },
  }
}
