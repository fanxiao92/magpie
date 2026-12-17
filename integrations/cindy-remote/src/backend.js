import { createMetadataCache } from "./metadata.js"
import { join } from "node:path"
import { createCindySessionBridge } from "./core/cindy-session.js"
import { createCindyAccount, loadCindyDevice, CINDY_CN } from "./core/cindy-account.js"
import { receivedShares, connectShare, closeSharedConnections } from "./core/cindy-shares.js"
import { askCindyShare } from "./core/cindy-agent.js"
import { sharedModels, shareRouteAliases, thinkingForModel } from "./catalog.js"
import { REMOTE_AGENT_CHANNEL, parseRemoteAgentCaps } from "./core/cindy-upstream/link.js"
import { diagnosticError } from "./diagnostics.js"

export async function createBackend(config, { directory, share, shareRegion }) {
  const bridge = createCindySessionBridge(config)
  try {
    const device = await loadCindyDevice(join(directory, "cindy-remote"))
    const account = createCindyAccount({ device: { ...device, name: "Magpie Cindy remote" }, sessionBridge: bridge,
      ...(bridge.region === "cn" ? { endpoints: CINDY_CN } : {}) })
    const region = shareRegion || bridge.region
    if (!["cn", "global"].includes(region)) throw new Error("shareRegion must be cn or global")
    return shareBackend({ bridge, account, region, share })
  } catch (error) { bridge.close(); throw error }
}

export function shareBackend({ bridge, account, region, share, list = receivedShares, connect = connectShare }) {
  const matches = row => row.status === "active" && (!share || row.shareId === share || row.owner?.displayName === share)
  const session = signal => list(account, null, { region, signal })
  const cache = createMetadataCache()
  let revision = 0
  const keyOf = row => JSON.stringify([region, row.shareId, row.hostDeviceId, row.providerId, row.owner?.displayName, row.providerLabel])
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
    recovery: {}, catalogRevision: () => revision,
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
      if (!row) { revision++; cache.clear(); throw diagnosticError("authorization_revoked") }
      diagnostics?.stage("share_connect")
      const connection = await connect(account, current, row, { signal, shared: true })
      try {
        diagnostics?.stage("model_lookup")
        const { caps, rows } = await discover(current, row, signal, diagnostics, !!recovery?.groupSwitchToken)
        const selected = rows.find(m => m.legacyId === route.legacyId && m.model === route.model && m.agentKind === route.agentKind)
        if (!selected) {
          throw diagnosticError("model_unavailable")
        }
        const thinking = thinkingForModel(selected, request.thinkingEnabled === false ? "none" : request.effort)
        yield* askCindyShare(connection, { providerId: row.providerId, model: route.model, agentKind: route.agentKind,
          prompt: request.prompt, instructions: request.instructions, tools: request.tools, ...thinking,
          signal, diagnostics, recovery, caps, applicationId: "magpie-cindy-remote" })
      } catch (error) {
        if (!signal?.aborted) { cache.invalidate(keyOf(row)); revision++ }
        throw error
      } finally { connection.close() }
    },
    close: () => { cache.clear(); closeSharedConnections(account); bridge.close() },
  }
}
