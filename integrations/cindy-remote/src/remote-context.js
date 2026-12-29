// Scope to one native history. Previous turn totals are never reused as
// measurements for a new turn; carry only the last observed boundary.
const valid = n => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647
export function remoteContext(previous) {
  const ctx = {epoch: previous?.epoch ?? 0}
  for (const key of ["window","trigger","at_ms","pre_tokens","post_tokens"]) {
    if (previous?.[key] !== undefined) ctx[key] = previous[key]
  }
  return ctx
}

export function observeContext(ctx, event, diagnostics) {
  const data = event.data
  if (!ctx || !data || event.turnScope === "background" || event.agentMeta?.parentUuid) return
  if (event.type === "compact_boundary") {
    if (!["auto","manual"].includes(data.trigger)) return
    ctx.epoch++
    ctx.trigger = data.trigger
    ctx.at_ms = Date.now()
    delete ctx.tokens
    delete ctx.pre_tokens
    delete ctx.post_tokens
    if (valid(data.preTokens)) ctx.pre_tokens = data.preTokens
    if (valid(data.postTokens)) ctx.tokens = ctx.post_tokens = data.postTokens
    diagnostics?.mark({remote_compacted:true, remote_auto:data.trigger==="auto",
      remote_pre_tokens:ctx.pre_tokens, remote_post_tokens:ctx.post_tokens, remote_compact_at:ctx.at_ms})
  } else if (event.type === "status") {
    if (valid(data.contextWindow) && data.contextWindow) ctx.window = data.contextWindow
    // Ordinary status.contextTokens is input only. Never allow stale
    // status snapshots to overwrite a post-compaction watermark.
    if (data.contextSnapshotAuthoritative === true && valid(data.contextTokens)) {
      ctx.tokens = data.contextTokens
      if (ctx.epoch) ctx.post_tokens = ctx.tokens
    }
  }
}
