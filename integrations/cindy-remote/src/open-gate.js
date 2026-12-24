import { diagnosticError } from "./diagnostics.js"
import { describeOpenFailure } from "./recovery.js"

// Scope is one backend (account) and remote host. Only the open RPC takes a
// slot. Long-lived runs, permissions, results and polls never wait here.
const maxPeers = 128, maxWaiting = 64, maxWait = 20_000, streakWindow = 30_000
const pauses = [5000, 10_000, 15_000]

function pressuresPeer(error) {
  const {kind,detail} = describeOpenFailure(error)
  return ["capacity","temporary","rate_limit","transport","generic"].includes(detail) ||
    (kind === "other_rejection" && ["unknown_code","wrapped_error","named_error"].includes(detail))
}

export function createOpenGate({now = () => performance.now(), schedule = setTimeout, clear = clearTimeout} = {}) {
  // Retain only successful peer IDs, independently of the active queues.
  // A rebuilt backend starts cold. Never create a synthetic model run.
  const peers = new Map(), warm = new Set()
  let closed = false

  function drain(p) {
    if (p.wakeup !== undefined) { clear(p.wakeup); p.wakeup = undefined }
    while (!closed && p.queue.length && !p.probing) {
      const item = p.queue[0]
      if (p.active >= (p.ready ? item.limit : 1)) return
      const wait = p.until - now()
      if (wait > 0) {
        item.diagnostics?.mark({open_cooldown:true})
        p.wakeup = schedule(() => drain(p),Math.ceil(wait))
        return
      }
      const probe = p.until > 0
      if (probe && p.active) return
      p.queue.shift()
      item.detach()
      p.probing = probe
      p.active++
      item.resolve(probe)
    }
  }

  function enter(p, {signal, diagnostics, maxRuns}) {
    if (p.queue.length >= maxWaiting) throw diagnosticError("open_queue_full")
    diagnostics?.mark({open_queue_depth:p.queue.length, open_inflight:p.active})
    return new Promise((resolve,reject)=>{
      const item = {limit:maxRuns === 1 ? 1 : 2, diagnostics, resolve, detach, cancel}
      const abort = () => cancel(signal.reason)
      function detach() {
        signal?.removeEventListener("abort",abort)
        clear(timeout)
      }
      function cancel(error) {
        const index = p.queue.indexOf(item)
        if (index < 0) return
        p.queue.splice(index,1)
        detach()
        reject(error)
        drain(p)
      }
      const timeout = schedule(()=>cancel(diagnosticError("open_wait_timeout")),maxWait)
      signal?.addEventListener("abort",abort,{once:true})
      p.queue.push(item)
      drain(p)
    })
  }

  async function run(key, options, open) {
    const {signal,diagnostics} = options
    signal?.throwIfAborted()
    if (closed) throw diagnosticError("session_closed")
    const start = now()
    // No long-lived eviction timer or retained request after a burst.
    for (const [id,p] of peers) {
      if (!p.active && !p.queue.length && start-p.last >= streakWindow) peers.delete(id)
    }
    if (!peers.has(key)) {
      if (peers.size >= maxPeers) throw diagnosticError("open_queue_full")
      peers.set(key,{ready:warm.has(key),active:0,queue:[],failures:0,last:-Infinity,until:0,probing:false})
    }
    const p = peers.get(key)
    diagnostics?.stage("open_wait")
    let probe
    try {
      probe = await enter(p,options)
    } finally {
      diagnostics?.mark({open_queue_wait_ms:Math.max(0,Math.round(now()-start))})
    }
    try {
      signal?.throwIfAborted()
      if (closed) throw diagnosticError("session_closed")
      diagnostics?.stage("opening")
      if (probe) diagnostics?.mark({open_probe:true})
      if (!p.ready) diagnostics?.mark({open_warmup:true})
      try {
        const result = await open()
        if (!closed && !signal?.aborted) {
          p.ready = true
          warm.delete(key)
          if (warm.size >= maxPeers) warm.delete(warm.values().next().value)
          warm.add(key)
        }
        p.failures = p.until = 0
        return result
      } catch (error) {
        if (!signal?.aborted && pressuresPeer(error)) {
          const at = now()
          p.failures = at-p.last >= streakWindow ? 1 : p.failures+1
          p.last = at
          if (p.failures >= 2) {
            const ms = pauses[Math.min(p.failures-2,pauses.length-1)]
            p.until = at+ms
            diagnostics?.mark({open_cooldown_ms:ms})
          }
        } else if (!signal?.aborted) p.failures = p.until = 0
        throw error
      }
    } finally {
      p.active--
      if (probe) p.probing = false
      drain(p)
      if (!p.failures && !p.active && !p.queue.length) peers.delete(key)
    }
  }

  function close() {
    closed = true
    for (const p of peers.values()) {
      for (const item of [...p.queue]) item.cancel(diagnosticError("session_closed"))
    }
    peers.clear()
    warm.clear()
  }
  return {run, close}
}
