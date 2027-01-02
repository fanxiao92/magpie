import { createHash } from "node:crypto"
import { REMOTE_AGENT_CHANNEL, parseRemoteAgentCaps, providerShareHostPeer } from "./core/cindy-upstream/link.js"
import { classifyFailure, diagnosticError } from "./diagnostics.js"
import { untilCancelled } from "./recovery.js"

const maxLease = 30 * 60_000
const unsupported = error => ["REMOTE_AGENT_PEER_TOO_OLD", "UNSUPPORTED_OPERATION", "UNKNOWN_OPERATION"].includes(error?.code)
const transient = error => ["NOT_CONNECTED","TIMEOUT","INVOKE_TIMEOUT","LINK_NOT_OPEN","ECONNRESET"].includes(error?.code)
const expired = () => diagnosticError("authorization_revoked")
const invalid = () => diagnosticError("protocol_invalid")
const stopped = () => diagnosticError("session_closed")
const ignore = () => {}
const generationId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

// UUIDv8, scoped to this installation, share and caller (including subagent).
// Do not disclose the Pi session header or derive identity from message text.
export function guestTaskId(deviceId, region, shareId, sessionKey) {
  if (!sessionKey) return
  const bytes = createHash("sha256").update(JSON.stringify(["magpie-guest-v1", deviceId, region, shareId, sessionKey])).digest()
  bytes[6] = (bytes[6] & 15) | 0x80
  bytes[8] = (bytes[8] & 63) | 0x80
  return bytes.subarray(0, 16).toString("hex").replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5")
}

// The owner and every executor share one authenticated Agent-Net transport.
// A run can survive HTTP/tool boundaries but never changes transports.
export function createGuestRouter({ rpc, ready, now = () => performance.now(), wall = Date.now,
  schedule = setTimeout, clear = clearTimeout, random = Math.random }) {
  const runs = new Map(), tasks = new Map(), pending = new Set()
  const shutdown = new AbortController()
  let closing = false
  const batches = new Map()
  function flush(owner, transport) {
    const statuses = batches.get(transport)
    if (!statuses) return
    batches.delete(transport)
    void rpc(owner, { op:"direct-status-batch", statuses }, 5000, transport).catch(ignore)
  }
  function enqueueStatus(owner, status, transport) {
    let list = batches.get(transport)
    if (list && (list.length >= 32 || list.some(item => item.sessionId === status.sessionId))) {
      flush(owner, transport)
      list = undefined
    }
    if (!list) {
      list = []
      batches.set(transport, list)
      queueMicrotask(() => flush(owner, transport))
    }
    list.push(status)
  }
  function track(promise) {
    pending.add(promise)
    const done = () => pending.delete(promise)
    promise.then(done, done)
    return promise
  }
  function timer(fn, ms) {
    const id = schedule(fn, Math.max(1, Math.ceil(ms)))
    id.unref?.()
    return id
  }
  function pause(ms, signal) {
    signal.throwIfAborted()
    return new Promise((resolve, reject) => {
      const id = schedule(() => {
        signal.removeEventListener("abort", abort)
        resolve()
      }, ms)
      function abort() {
        clear(id)
        reject(signal.reason)
      }
      signal.addEventListener("abort", abort, { once:true })
    })
  }
  function createRun(owner, shareId, { runId, sessionId, model, agentKind, preferredExecutorDeviceId, ownerTransport, diagnostics }) {
    if (ownerTransport?.linked !== true) throw diagnosticError("agent_net_required")
    const task = JSON.stringify([owner, sessionId])
    const taskBusy = tasks.has(task), runBusy = runs.has(runId)
    if (taskBusy || runBusy) {
      diagnostics?.mark({guest_task_busy:taskBusy,guest_run_busy:runBusy})
      throw diagnosticError(runBusy ? "guest_run_busy" : "guest_task_busy")
    }
    // One writer per owner/task. A follower can wait for a failed admission
    // or a closing writer, but must never borrow a live grant or tool run.
    const slot = { phase:"authorizing" }
    tasks.set(task, slot)
    function dropSlot() {
      tasks.delete(task)
      slot.wake?.()
    }
    const life = new AbortController()
    const transport = ownerTransport
    let grant, peer, caps, ending, renewTimer, deadlineTimer, heartbeat
    let running = false, opened = false, closeSent = false, allocating = false, ended = false
    const elapsed = start => Math.max(now() - start.monotonic, wall() - start.wall)
    const remaining = () => grant ? grant.duration - elapsed(grant) : Infinity
    const ownerRpc = (op, timeout = 30_000, options) => rpc(owner, op, timeout, ownerTransport, options)
    async function release(row) {
      flush(owner, ownerTransport)
      const op = { op: "direct-release", sessionId, generation: row.generation }
      try { await ownerRpc(op, 3000) }
      catch (error) {
        // Reconnect only the owner, independently of a cancelled HTTP caller.
        // A generation-scoped release is idempotent. Never retry a model RPC.
        if (!closing && transient(error)) {
          const timeout = AbortSignal.timeout(2000)
          try { await ready(owner, timeout, false, ownerTransport); await ownerRpc(op, 2000) } catch { /* bounded by server TTL */ }
        }
      }
    }
    function report(value, force = false) {
      if (!grant || typeof value !== "boolean" || (!force && value === running)) return
      running = value
      const status = { sessionId, running, generation: grant.generation }
      if (grant.batch) enqueueStatus(owner, status, ownerTransport)
      else void ownerRpc({ op: "direct-status", ...status }, 5000).catch(ignore)
    }
    function finish(reason) {
      if (ending) return ending
      slot.phase = "closing"
      clear(renewTimer)
      clear(deadlineTimer)
      clear(heartbeat)
      // Mark as closing before abort listeners can call back into this run.
      ending = Promise.resolve().then(async () => {
        let close
        if (opened && !closeSent) {
          closeSent = true
          close = rpc(peer, { op: "close", runId, mode: "close", reason: "navigation" }, 3000, transport).catch(ignore)
        }
        if (grant) {
          report(false)
          await release(grant)
        }
        await close
      }).finally(() => {
        runs.delete(runId)
        ended = true
        if (!allocating) dropSlot()
      })
      if (reason) life.abort(reason)
      return track(ending)
    }
    function check() {
      if (!ending && remaining() <= 0) void finish(expired())
      life.signal.throwIfAborted()
      if (ending || closing) throw stopped()
    }
    function beat() {
      if (ending || !grant) return
      if (remaining() <= 0) return void finish(expired())
      report(running, true)
      heartbeat = timer(beat, 30_000)
    }
    function arm(row) {
      clear(renewTimer)
      clear(deadlineTimer)
      grant = row
      check()
      deadlineTimer = timer(() => void finish(expired()), remaining())
      const due=Math.min(20 * 60_000,row.duration * 2 / 3)
      const phase=row.batch ? createHash("sha256").update(sessionId).digest().readUInt32BE(0) % 60_000 : 0
      const stagger=phase/60_000 * Math.min(60_000,(row.duration-due)/2)
      renewTimer = timer(() => track(renew()), due + stagger - elapsed(row))
      if (!heartbeat) heartbeat = timer(beat, 30_000)
      report(running, true)
    }
    async function allocate(preferred, signal) {
      // A cancelled HTTP waiter is free to leave immediately. Keep the task
      // reserved until a late allocate result is known and cleaned up.
      allocating = true
      try {
        // A successful RPC with no assignment has no generation to release.
        // Retry just this readmission, never the caller's open or tool loop.
        for (let attempt = 0; ; attempt++) {
          const row = await requestGrant(preferred, signal)
          if (row) return row
          diagnostics?.mark({grant_missing:true})
          if (grant || attempt >= 2) throw diagnosticError("grant_unavailable")
          const ms = Math.round((1000 << attempt) * (1 + random() * 0.25))
          diagnostics?.mark({grant_retries:attempt + 1, grant_backoff_ms:ms})
          await pause(ms, signal)
          check()
        }
      }
      finally {
        allocating = false
        if (ended) dropSlot()
      }
    }
    async function requestGrant(preferred, signal) {
      await ready(owner, signal, false, ownerTransport)
      check()
      signal.throwIfAborted()
      const start = { monotonic: now(), wall: wall() }
      const result = await ownerRpc({ op: "allocate", agentKind, model, sessionId, ...(!ownerTransport.nativeShare && {linkedShareExecutor:true}),
        ...(preferred && { preferredExecutorDeviceId: preferred }) }, 30_000,
        {preSend:()=>{check();signal.throwIfAborted();ownerTransport.assertCurrent?.()}})
      if (result === null) return null
      if (!result || typeof result !== "object" || Array.isArray(result)) throw invalid()
      const { deviceId, generation, leaseDurationMs = maxLease } = result
      try {
        check()
        signal.throwIfAborted()
        if (typeof generation !== "string" || !generationId.test(generation) ||
            !Number.isSafeInteger(leaseDurationMs) || leaseDurationMs <= 0 ||
            (result.linkedShareExecutor !== undefined && typeof result.linkedShareExecutor !== "boolean")) throw invalid()
        if (!ownerTransport.nativeShare && result.linkedShareExecutor !== true) {
          diagnostics?.mark({grant_link_missing:true})
          throw diagnosticError("agent_net_required")
        }
        const target = providerShareHostPeer(shareId, deviceId)
        const duration = Math.min(maxLease, leaseDurationMs)
        if (elapsed(start) >= duration) throw expired()
        return { ...start, duration, deviceId, generation, target,
          batch: result.directStatusBatch === true }
      } catch (error) {
        // A cancelled caller may have stopped waiting before the grant arrived.
        if (typeof generation === "string" && generationId.test(generation)) await release(result)
        throw error
      }
    }
    let emptyRenewals = 0
    async function renew() {
      if (ending) return
      const previous = grant
      let next
      try {
        next = await allocate(previous.deviceId, life.signal)
      } catch (error) {
        if (ending) return
        const empty = classifyFailure(error).reason === "grant_unavailable"
        // Keep the existing deadline and executor while the owner recovers.
        if (remaining() > 1000 && (transient(error) || error?.status === 429 || (empty && ++emptyRenewals <= 2))) {
          const retryAfter=Number.isFinite(error.retryAt) ? error.retryAt-wall() : 0
          renewTimer = timer(() => track(renew()), Math.max(retryAfter,Math.min(10_000, remaining() / 2)))
          return
        }
        return finish(expired())
      }
      try {
        check()
        if (next.target !== peer) throw expired()
        await ready(peer, life.signal, true, transport)
        check()
        emptyRenewals = 0
        arm(next)
      } catch {
        const end = finish(expired())
        if (next && grant !== next && next.generation !== grant?.generation) await release(next)
        await end
      }
    }
    async function authorize(signal) {
      try {
        const row = await allocate(preferredExecutorDeviceId, signal)
        if (ending || closing) { await release(row); throw stopped() }
        grant = row
        peer = row.target
        check()
        signal.throwIfAborted()
        // The original authorization deadline also covers executor discovery.
        deadlineTimer = timer(() => void finish(expired()), remaining())
        await ready(peer, signal, true, transport)
        check()
        signal.throwIfAborted()
        const raw = await rpc(peer, { op: "caps" }, 20_000, transport)
        check()
        signal.throwIfAborted()
        caps = parseRemoteAgentCaps(raw)
        if (!caps.agents.some(a => a.kind === agentKind && a.available)) throw diagnosticError("capability_unsupported")
        if (typeof raw.directGuestExecution !== "boolean") throw invalid()
        if (!caps.directGuestExecution) { diagnostics?.mark({executor_direct_missing:true}); throw diagnosticError("agent_net_required") }
        arm(row)
        slot.phase = "active"
        slot.wake?.()
      } catch (error) {
        if (unsupported(error)) { diagnostics?.mark({guest_rpc_unsupported:true}); throw diagnosticError("agent_net_required", error) }
        throw error
      }
    }
    function bind(parent) {
      check()
      if (!grant || !caps) throw stopped()
      const signal = parent ? AbortSignal.any([parent, life.signal]) : life.signal
      async function invoke(channel, [op], timeout = 30_000) {
        if (channel !== REMOTE_AGENT_CHANNEL || (op.runId && op.runId !== runId) ||
            op.runs?.some(item => item.runId !== runId)) throw invalid()
        const cleanup = op.op === "close" || (op.op === "call" && op.method === "abort")
        if (!cleanup) { check(); signal.throwIfAborted() }
        else if (ending) throw stopped()
        if (op.op === "close") closeSent = true
        if (op.op === "open") opened = true
        if (op.op === "call" && op.method === "send") report(true)
        const result = await rpc(peer, op, timeout, transport)
        // A suspended machine can deliver a poll before its overdue timer.
        if (!cleanup) { check(); signal.throwIfAborted() }
        return result
      }
      return { invoke, signal, caps, report, finish, executorDeviceId:grant.deviceId, peer, transport,
        reconnect: async () => { check(); await ready(peer, signal, false, transport); check() } }
    }
    const run = { owner, ownerTransport, sessionId, agentKind, model, authorize, bind, finish, life }
    runs.set(runId, run)
    return run
  }

  return {
    async prepare(owner, shareId, options) {
      if (closing) throw stopped()
      const { runId, sessionId, agentKind, model, signal, resume } = options
      signal?.throwIfAborted()
      if (resume) {
        const run = runs.get(runId)
        if (!run || run.owner !== owner || run.ownerTransport !== options.ownerTransport || run.sessionId !== sessionId || run.agentKind !== agentKind || run.model !== model) throw stopped()
        return run.bind(signal)
      }
      const slot = tasks.get(JSON.stringify([owner, sessionId]))
      if (slot && slot.phase !== "active" && !slot.wake && !runs.has(runId)) {
        const active = signal ? AbortSignal.any([signal, shutdown.signal]) : shutdown.signal
        const start = now()
        try {
          await new Promise((resolve, reject) => {
            const abort = () => { clear(id); reject(active.reason) }
            const done = () => { active.removeEventListener("abort", abort); resolve() }
            const id = schedule(done, 2000)
            slot.wake = () => { clear(id); done() }
            active.addEventListener("abort", abort, { once:true })
          })
        } finally {
          delete slot.wake
          options.diagnostics?.mark({guest_wait_ms:Math.round(now() - start)})
        }
        active.throwIfAborted()
      }
      // Recheck both keys atomically with reservation, also after a timeout.
      const run = createRun(owner, shareId, options)
      const active = signal ? AbortSignal.any([signal, run.life.signal]) : run.life.signal
      try {
        await untilCancelled(() => track(run.authorize(active)), active)
        active.throwIfAborted()
        return run.bind(signal)
      } catch (error) {
        await run.finish(error)
        throw error
      }
    },
    // Hold polls and deferred closes can arrive on another HTTP checkout.
    async dispatch(owner, op, timeout, signal) {
      const id = op.runId ?? op.runs?.[0]?.runId
      const run = runs.get(id)
      if (!run || run.owner !== owner) throw stopped()
      const bound = run.bind(signal)
      try { return await bound.invoke(REMOTE_AGENT_CHANNEL, [op], timeout) }
      finally { if (op.op === "close") await bound.finish() }
    },
    using: transport => Array.from(runs.values()).some(run => run.ownerTransport === transport),
    has: runId => runs.has(runId),
    abandon(owner, runId) {
      const run = runs.get(runId)
      if (run?.owner === owner) return run.finish(stopped())
    },
    stop() {
      closing = true
      shutdown.abort(stopped())
      for (const run of runs.values()) void run.finish(stopped())
      if (pending.size) return Promise.allSettled([...pending])
    }
  }
}
