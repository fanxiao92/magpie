import { runSummaryParts } from "./summary-parts.js"
import { remoteContext } from "./remote-context.js"
import { createHistory } from "./session-history.js"
import { checkRebuild } from "./rebuild.js"
import { createMetadataCache } from "./metadata.js"
import { createContinuations, continuationKey, transcriptKey } from "./continuations.js"
import { join } from "node:path"
import { createCindySessionBridge } from "./core/cindy-session.js"
import { createCindyAccount, loadCindyDevice, CINDY_CN } from "./core/cindy-account.js"
import { receivedShares, connectShare, closeSharedConnections } from "./core/cindy-shares.js"
import { askCindyShare } from "./core/cindy-agent.js"
import { sharedModels, shareRouteAliases, thinkingForModel } from "./catalog.js"
import { REMOTE_AGENT_CHANNEL, parseRemoteAgentCaps, parseRemoteAgentPollResult } from "./core/cindy-upstream/link.js"
import { diagnosticError } from "./diagnostics.js"

export async function createBackend(config, { directory, share, shareRegion, holdReload }) {
  const bridge = createCindySessionBridge(config)
  try {
    const device = await loadCindyDevice(join(directory, "cindy-remote"))
    const account = createCindyAccount({ device: { ...device, name: "Magpie Cindy remote" }, sessionBridge: bridge,
      ...(bridge.region === "cn" ? { endpoints: CINDY_CN } : {}) })
    const region = shareRegion || bridge.region
    if (!["cn", "global"].includes(region)) throw new Error("shareRegion must be cn or global")
    return shareBackend({ bridge, account, region, share, holdReload })
  } catch (error) { bridge.close(); throw error }
}

export function shareBackend({ bridge, account, region, share, holdReload, list = receivedShares, connect = connectShare }) {
  const matches = row => row.status === "active" && (!share || row.shareId === share || row.owner?.displayName === share)
  const session = signal => list(account, null, { region, signal })
  const cache = createMetadataCache(), parked = createContinuations({ holdReload }), sessions = createHistory()
  let revision = 0
  const keyOf = row => JSON.stringify([region, row.shareId, row.hostDeviceId, row.providerId, row.owner?.displayName, row.providerLabel])
  // Keep only a share key, never the completed HTTP request or its transcript.
  const holdFor = key => async ({ runId, cursor }, signal) => {
    const current = await session(signal)
    const row = current.shares.find(item => matches(item) && keyOf(item) === key)
    if (!row) return false
    const lease = await connect(account, current, row, { shared: true, signal })
    try {
      signal.throwIfAborted()
      // Poll is a read by byte offset, not an acknowledgement. The client
      // must still consume the entire buffered tail when the tool returns.
      const result = await lease.invoke(REMOTE_AGENT_CHANNEL,
        [{ op: "poll", runs: [{ runId, cursor, hold: true }], waitMs: 0, maxBytes: 64 * 1024 }], 10_000)
      const run = parseRemoteAgentPollResult(result).runs.find(item => item.runId === runId)
      return run && !run.missing && !run.done
    } finally { lease.close() }
  }
  const discover = (current, row, signal, diagnostics, force = false) => cache.get(keyOf(row), async () => {
    // This short-lived lease belongs to discovery, not its first waiter.
    const link = await connect(account, current, row, { shared: true })
    try {
      const [raw, catalog] = await Promise.all([
        link.invoke(REMOTE_AGENT_CHANNEL, [{ op: "caps" }]), link.invoke("maker:provider:list", [])
      ])
      const caps = parseRemoteAgentCaps(raw)
      const rows = sharedModels(catalog, row, caps.agents.filter(a => a.available).map(a => a.kind))
      return { caps, rows }
    } finally { link.close() }
  }, { signal, diagnostics, force })
  return {
    recovery: {}, continuations: true, catalogRevision: () => revision,
    metadata: { profile: bridge.profile, sourceDeviceId: bridge.sourceDeviceId, accountKey: bridge.accountKey },
    authorize: signal => bridge.getAccessToken({ signal }),
    async catalog(signal, diagnostics, force) {
      diagnostics?.stage("authorization")
      const current = await session(signal)
      const result = []
      const shares = current.shares.filter(matches), aliases = shareRouteAliases(shares)
      for (const row of shares) {
        diagnostics?.stage("catalog_lookup")
        const { rows } = await discover(current, row, signal, diagnostics, force)
        for (const model of rows) result.push({ ...model, id: aliases.get(row.shareId) + model.id.slice(model.id.indexOf("/")) })
      }
      return result
    },
    async *stream(route, request, signal, diagnostics, recovery) {
      diagnostics?.stage("authorization")
      const current = await session(signal)
      diagnostics?.stage("share_lookup")
      const row = current.shares.find(s => s.shareId === route.shareId && matches(s))
      if (!row) { revision++; cache.clear(); parked.clear(); sessions.clear(); throw diagnosticError("authorization_revoked") }
      diagnostics?.stage("share_connect")
      const connection = await connect(account, current, row, { signal, shared: true })
      let retained = false
      try {
        diagnostics?.stage("model_lookup")
        // Another request can refill the cache while this one backs off.
        // Require a live capabilities/catalog round trip on an open retry.
        const { caps, rows } = await discover(current, row, signal, diagnostics, !!(recovery?.groupSwitchToken || recovery?.retryOpen))
        const selected = rows.find(m => m.legacyId === route.legacyId && m.model === route.model && m.agentKind === route.agentKind)
        if (!selected) {
          throw diagnosticError("model_unavailable")
        }
        if (recovery?.retryOpen) {
          // Discovery has its own lease. Recheck this peer on the shared
          // relay after discovery and restore only a missing handshake.
          diagnostics?.stage("share_connect")
          signal?.throwIfAborted()
          diagnostics?.mark({ open_retry_peer_ready: false })
          await connection.reconnect()
          signal?.throwIfAborted()
          diagnostics?.mark({ open_retry_peer_ready: true })
          diagnostics?.stage("model_lookup")
        }
        const thinking = thinkingForModel(selected, request.thinkingEnabled === false ? "none" : request.effort)
        const transcript = request.transcript
        let continuation
        if (transcript && recovery && route.agentKind === "pi" && !recovery.groupSwitchToken) {
          const scope = [keyOf(row), route.legacyId, thinking, request.instructions, request.tools, request.sessionKey]
          const assistant = transcript.at(-2), result = transcript.at(-1)
          const call = assistant?.tool_calls?.[0]
          const state = !recovery.retryOpen && result.role === "tool" && assistant?.tool_calls?.length === 1 && call.id === result.tool_call_id
            ? parked.take(call.id, continuationKey(scope, transcriptKey(transcript.slice(0, -2)), call, assistant.text)) : undefined
          state?.release()
          continuation = { state, transcript, result: result.text, park(call, text, pending) {
            if (signal?.aborted) return false
            const hold = /^(bash|batch|codemode)$/i.test(call.name) ? holdFor(keyOf(row)) : undefined
            retained = parked.park(call.id, continuationKey(scope, transcriptKey(transcript), call, text),
              { ...pending, context: remoteContext(request.remoteContext), release: connection.close }, releaseParked(connection, pending.runId),
              hold, hold && diagnostics?.handoffEnd)
            return retained
          } }
        }
        const key = request.sessionKey && continuation && transcriptKey([request.sessionKey, keyOf(row),
          route.legacyId, selected.contextWindowBudget, thinking, request.instructions, request.tools])
        diagnostics?.mark({ session_scoped: !!key })
        // A native binding is single-use. An open retry must keep its own
        // binding and must never claim a newer history or parked tool.
        if (recovery?.retryOpen && request.retryBinding && request.retryBinding.key !== key) throw diagnosticError("authorization_revoked")
        const binding = recovery?.retryOpen ? request.retryBinding?.binding : sessions.take(key, transcript)
        delete request.retryBinding
        let history = binding ? {task:binding.task, resume:binding.nativeId} : {}
        if (route.agentKind === "pi") {
          request.remoteContext = remoteContext(continuation?.state?.context ?? binding?.context)
        }
        const run = (prompt, attempt = recovery) => askCindyShare(connection, { providerId: row.providerId, model: route.model,
          agentKind: route.agentKind, contextWindowBudget: selected.contextWindowBudget,
          prompt, instructions: request.instructions, tools: request.tools, ...thinking,
          signal, diagnostics, recovery: attempt, caps, continuation, history, applicationId: "magpie-cindy-remote" })
        const rebuild = async () => {
          request.rebuildTokens = await checkRebuild(selected, request, continuation, diagnostics)
        }
        request.rebuildTokens = undefined
        request.saveSession = undefined
        if (binding) {
          try {
            yield* run(transcript.at(-1).text)
          } catch (error) {
            // No second paid operation, even if the send receipt was lost.
            if (signal?.aborted || recovery.sendDispatched || recovery.resumed || recovery.retryOpen || error.status === 422) throw error
            if (recovery.openFailure) {
              request.retryBinding = { key, binding }
              throw error
            }
            diagnostics?.mark({history_fallback:true})
            history = {}
            request.remoteContext = remoteContext()
            delete recovery.nextGroupSwitchToken
            await rebuild()
            yield* run(request.prompt)
          }
        } else {
          if (!continuation?.state && ((transcript?.length ?? request.messageCount) > 1 ||
              Buffer.byteLength(request.prompt) + Buffer.byteLength(request.instructions || "") > selected.context)) await rebuild()
          if (request.summaryPlan) {
            const reauthorize = async () => {
              const live = await session(signal)
              if (!live.shares.some(item => matches(item) && keyOf(item) === keyOf(row))) throw diagnosticError("authorization_revoked")
            }
            yield* runSummaryParts(request.summaryPlan, request, run, reauthorize, recovery, signal, diagnostics)
          } else yield* run(request.prompt)
        }
        if (key && history.completed && !signal?.aborted) {
          request.saveSession = text => {
            const cached = sessions.save(key, transcript, text, {...history.completed, context:remoteContext(request.remoteContext)})
            diagnostics?.mark({history_cached:cached})
            if (cached) request.rebuildTokens = undefined
          }
        }
      } catch (error) {
        if (!signal?.aborted) { cache.invalidate(keyOf(row)); revision++ }
        throw error
      } finally { if (!retained) connection.close() }
    },
    close: () => { parked.clear(); sessions.clear(); cache.clear(); closeSharedConnections(account); bridge.close() },
  }
}

function releaseParked(connection, runId) {
  return async () => {
    try { await connection.invoke(REMOTE_AGENT_CHANNEL, [{ op: "close", runId, mode: "close", reason: "navigation" }]) }
    finally { connection.close() }
  }
}
