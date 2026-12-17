import { join } from "node:path"
import { createCindySessionBridge } from "./core/cindy-session.js"
import { createCindyAccount, loadCindyDevice, CINDY_CN } from "./core/cindy-account.js"
import { receivedShares, connectShare } from "./core/cindy-shares.js"
import { askCindyShare } from "./core/cindy-agent.js"
import { sharedModels, shareRouteAliases, thinkingForModel } from "./catalog.js"
import { REMOTE_AGENT_CHANNEL } from "./core/cindy-upstream/link.js"

export async function createBackend(config, { directory, share, shareRegion }) {
  const bridge = createCindySessionBridge(config)
  try {
    const device = await loadCindyDevice(join(directory, "cindy-remote"))
    const account = createCindyAccount({ device: { ...device, name: "Magpie Cindy remote" }, sessionBridge: bridge,
      ...(bridge.region === "cn" ? { endpoints: CINDY_CN } : {}) })
    const region = shareRegion || bridge.region
    if (!["cn", "global"].includes(region)) throw new Error("shareRegion must be cn or global")
    const matches = row => row.status === "active" && (!share || row.shareId === share || row.owner?.displayName === share)
    const session = signal => receivedShares(account, null, { region, signal })
    return {
      metadata: { profile: bridge.profile, sourceDeviceId: bridge.sourceDeviceId, accountKey: bridge.accountKey },
      authorize: signal => bridge.getAccessToken({ signal }),
      async catalog(signal) {
        const current = await session(signal)
        const result = []
        const shares = current.shares.filter(matches), aliases = shareRouteAliases(shares)
        for (const row of shares) {
          const connection = await connectShare(account, current, row, { signal })
          try {
            const caps = await connection.invoke(REMOTE_AGENT_CHANNEL, [{ op: "caps" }])
            const agents = (caps.agents || []).filter(a => a.available).map(a => a.kind)
            result.push(...sharedModels(await connection.invoke("maker:provider:list", []), row, agents, aliases.get(row.shareId)))
          } finally { connection.close() }
        }
        return result
      },
      async *stream(route, request, signal) {
        const current = await session(signal)
        const row = current.shares.find(s => s.shareId === route.shareId && matches(s))
        if (!row) throw new Error("This Cindy share is no longer authorized")
        const connection = await connectShare(account, current, row, { signal })
        try {
          const selected = sharedModels(await connection.invoke("maker:provider:list", []), row).find(m => m.legacyId === route.legacyId && m.model === route.model && m.agentKind === route.agentKind)
          if (!selected) {
            throw new Error("This model is no longer available in the authorized share")
          }
          const thinking = thinkingForModel(selected, request.thinkingEnabled === false ? "none" : request.effort)
          yield* askCindyShare(connection, { providerId: row.providerId, model: route.model, agentKind: route.agentKind,
            prompt: request.prompt, instructions: request.instructions, tools: request.tools, ...thinking,
            signal, applicationId: "magpie-cindy-remote" })
        } finally { connection.close() }
      },
      close: () => bridge.close(),
    }
  } catch (error) { bridge.close(); throw error }
}
