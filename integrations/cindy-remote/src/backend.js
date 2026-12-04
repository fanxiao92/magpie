import { join } from "node:path"
import { createCindySessionBridge } from "./core/cindy-session.js"
import { createCindyAccount, loadCindyDevice, CINDY_CN } from "./core/cindy-account.js"
import { receivedShares, connectShare } from "./core/cindy-shares.js"
import { askCindyShare } from "./core/cindy-agent.js"

export async function createBackend(config, { directory, share, shareRegion }) {
  const bridge = createCindySessionBridge(config)
  try {
    const device = await loadCindyDevice(join(directory, "cindy-remote"))
    const account = createCindyAccount({ device: { ...device, name: "Magpie Cindy remote" }, sessionBridge: bridge,
      ...(bridge.region === "cn" ? { endpoints: CINDY_CN } : {}) })
    const region = shareRegion || bridge.region
    if (!["cn", "global"].includes(region)) throw new Error("shareRegion must be cn or global")
    const matches = row => row.status === "active" && (!share || row.shareId === share || row.owner?.displayName === share)
    const modelsOf = (catalog, row) => (catalog.providers?.find(p => p.id === row.providerId)?.models?.pi ?? [])
      .filter(m => !m.disabled && m.defaultEnabled !== false && Number.isFinite(m.contextWindow) && Number.isFinite(m.maxOutput))
    const session = signal => receivedShares(account, null, { region, signal })
    return {
      metadata: { profile: bridge.profile, sourceDeviceId: bridge.sourceDeviceId, accountKey: bridge.accountKey },
      authorize: signal => bridge.getAccessToken({ signal }),
      async catalog(signal) {
        const current = await session(signal)
        const result = []
        for (const row of current.shares.filter(matches)) {
          const connection = await connectShare(account, current, row, { signal })
          try {
            for (const model of modelsOf(await connection.invoke("maker:provider:list", []), row)) {
              result.push({ id: `${row.shareId}/${model.id}`, model: model.id, shareId: row.shareId,
                name: `${row.providerLabel} · ${row.owner?.displayName || "Shared"} · ${model.name || model.id}`,
                context: model.contextWindowOverride ?? model.contextWindow, output: model.maxOutput })
            }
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
          if (!modelsOf(await connection.invoke("maker:provider:list", []), row).some(m => m.id === route.model)) {
            throw new Error("This model is no longer available in the authorized share")
          }
          yield* askCindyShare(connection, { providerId: row.providerId, model: route.model,
            prompt: request.prompt, instructions: request.instructions, effort: request.effort,
            signal, applicationId: "magpie-cindy-remote" })
        } finally { connection.close() }
      },
      close: () => bridge.close(),
    }
  } catch (error) { bridge.close(); throw error }
}
