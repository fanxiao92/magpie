// The supplier publishes a separate model directory for each engine. Pi's
// native directory can be much smaller than the picker shown by Cindy.
export function sharedModels(catalog, share, agents = ["pi", "codex", "claude-code"]) {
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
      if (seen.has(identity)) continue
      seen.add(identity)
      const context = model.contextWindowOverride ?? model.contextWindow
      const output = model.maxOutput
      rows.push({ id: `${share.shareId}/${agentKind === "pi" ? model.id : `${agentKind}/${model.id}`}`,
        model: model.id, shareId: share.shareId, agentKind,
        name: `${share.providerLabel} · ${share.owner?.displayName || "Shared"} · ${model.name || model.id}`,
        context: Number.isFinite(context) && context > 0 ? context : 32768,
        output: Number.isFinite(output) && output > 0 ? output : 4096 })
    }
  }
  return rows
}
