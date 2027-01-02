import { createHash } from "node:crypto"
// The supplier publishes a separate model directory for each engine. Pi's
// native directory can be much smaller than the picker shown by Cindy.
const effortNames = new Set(["minimal", "low", "medium", "high", "xhigh", "max", "ultra"])
const readablePart = value => Array.from(String(value || "").normalize("NFKC").toLowerCase()
  .replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[._-]+|[._-]+$/g, "")).slice(0, 64).join("")
const ownerAlias = share => readablePart(share.owner?.displayName) || "shared"

export function shareRouteAliases(shares) {
  const counts = new Map(), used = new Set(), aliases = new Map()
  for (const share of shares) counts.set(ownerAlias(share), (counts.get(ownerAlias(share)) || 0) + 1)
  for (const share of shares) {
    const owner = ownerAlias(share)
    const alias = counts.get(owner) > 1 ? `${owner}/${readablePart(share.providerLabel) || "provider"}` : owner
    if (used.has(alias)) throw new Error("Shared provider names collide; select one share in the Magpie plugin options")
    used.add(alias)
    aliases.set(share.shareId, alias)
  }
  return aliases
}

export function sharedModels(catalog, share, agents = ["pi", "codex", "claude-code"], alias = ownerAlias(share)) {
  const provider = catalog.providers?.find(p => p.id === share.providerId)
  const seen = new Set(), rows = []
  for (const agentKind of ["pi", "codex", "claude-code"]) {
    if (!agents.includes(agentKind)) continue
    for (const model of provider?.models?.[agentKind] || []) {
      if (!model || typeof model.id !== "string" || !model.id || model.disabled || (model.mode && model.mode !== "chat")) continue
      // The tunnel already applies the owner's visibility overrides. A false
      // defaultEnabled is not a denial when that override made the row visible.
      // ChatGPT's Pi names add this namespace to the same native Codex model.
      const identity = model.id.replace(/^chatgpt\//, "")
      // Match the public path: identical names in different engines are distinct routes.
      const key = agentKind + "/" + (agentKind === "pi" ? identity : model.id)
      if (seen.has(key)) continue
      seen.add(key)
      const context = model.contextWindowOverride ?? model.contextWindow
      const output = model.maxOutput
      const efforts = [...new Set((Array.isArray(model.efforts) ? model.efforts : []).filter(e => effortNames.has(e)))]
      const canDisableThinking = model.thinkingToggle === true && model.reasoningRequired !== true
      rows.push({ id: `${alias}/${agentKind}/${agentKind === "pi" ? identity : model.id}`,
        legacyId: `${share.shareId}/${agentKind === "pi" ? model.id : `${agentKind}/${model.id}`}`,
        model: model.id, shareId: share.shareId, agentKind,
        // A supplier override wins over the default modality list for this engine.
        supportsImageInput: typeof model.supportsImageInput === "boolean" ? model.supportsImageInput :
          Array.isArray(model.modalities?.input) && model.modalities.input.includes("image"),
        efforts, canDisableThinking,
        defaultEffort: efforts.includes(model.defaultEffort) || (canDisableThinking && model.defaultEffort === "none") ? model.defaultEffort : undefined,
        name: `${share.providerLabel} · ${share.owner?.displayName || "Shared"} · ${model.name || model.id}`,
        context: Number.isFinite(context) && context > 0 ? context : 32768,
        output: Number.isFinite(output) && output > 0 ? output : 4096 })
    }
  }
  // Label only actual engine alternatives, before expanding Pi window tiers.
  for (const row of rows) {
    if (row.agentKind !== "pi" && row.agentKind !== "codex") continue
    const id = row.model.replace(/^chatgpt\//, "")
    if (seen.has("pi/" + id) && seen.has("codex/" + id)) {
      row.name += row.agentKind === "pi" ? " [Pi]" : " [Codex]"
    }
  }
  const reserved = new Set(rows.flatMap(row => [row.id, row.legacyId]))
  const tiers = []
  for (const row of rows) {
    if (row.agentKind !== "pi") continue
    const native = provider.models.pi.find(m => m?.id === row.model)
    const base = native.contextWindow, max = native.contextWindowMax
    if (native.contextWindowOverride != null || !Number.isSafeInteger(base) || base <= 0 ||
        !Number.isSafeInteger(max) || max <= base) continue
    // Cindy buildContextWindowBudgetOptions: only the expansion branch.
    const half = Math.round(max / 2)
    const mid = half >= Math.round(base * 1.5) ? half : max >= base * 2 ? Math.round((base + max) / 2) : 0
    for (const budget of [mid, max]) {
      if (budget < 200000 || budget <= base) continue
      const suffix = "-ctx-" + budget
      const id = row.id + suffix, legacyId = row.legacyId + suffix
      if (reserved.has(id) || reserved.has(legacyId)) continue
      reserved.add(id); reserved.add(legacyId)
      tiers.push({ ...row, id, legacyId, context: budget, contextWindowBudget: budget,
        name: row.name + " · " + (budget / 1000) + "K (requested)" })
    }
  }
  return [...rows, ...tiers]
}

export function thinkingForModel(model, requested = model.defaultEffort) {
  if (requested === undefined) return {}
  if ((requested === "none" || requested === "off") && model.canDisableThinking) return { thinkingEnabled: false }
  if (!model.efforts?.includes(requested)) {
    throw Object.assign(new Error("The selected thinking level is not supported by this shared model"), { status: 400, code: "unsupported_reasoning_effort" })
  }
  return { effort: requested, thinkingEnabled: true }
}

// Existing linked routes retain their short names. Native networks always get
// a separate namespace. Keep assignments through renames and partial outages.
export function stableAliases(load) {
  let pending=Promise.resolve()
  return shares=>{
    const work=pending.then(async()=>{
      const file=await load()
      const entries=new Map(file.route?.aliases || [])
      const used=new Set(entries.values()), result=new Map()
      let changed=false
      const ordered=[...shares].sort((a,b)=>Number(!!a.network)-Number(!!b.network) || a.shareId.localeCompare(b.shareId))
      for(const row of ordered) {
        const key=createHash("sha256").update(JSON.stringify([row.shareId,row.network?.networkId,row.network?.rootPublicKey])).digest("hex")
        let alias=entries.get(key)
        if(!alias) {
          const base=ownerAlias(row), part=readablePart(row.providerLabel) || "provider"
          alias=row.network || used.has(base) ? base+"/"+part : base
          if(used.has(alias)) alias+="-"+key.slice(0,12)
          if(used.has(alias)) throw new Error("Shared provider names collide")
          entries.set(key,alias)
          used.add(alias)
          changed=true
        }
        result.set(row.shareId,alias)
      }
      if(changed)await file.pin({aliases:[...entries]})
      return result
    })
    pending=work.catch(()=>{})
    return work
  }
}
