import { fixedInput } from "./rebuild-budget.js"

// The supplier can hand off several permissions before it emits the next
// usage receipt. Account for each local result once on that same run.
// Never synthesize OpenAI usage or carry a pre-compaction anchor forward.
export async function estimateHandoff(request, text, call, diagnostics) {
  const ctx = request.remoteContext, turn = request.handoff
  if (!ctx || !turn || ctx.tokens !== undefined || ctx.epoch !== turn.epoch) return
  try {
    // Use one local tokenizer as a text-size proxy across Pi engines.
    // This counter never feeds the adapter's hard context admission check.
    const { countTokens } = await import("gpt-tokenizer/encoding/o200k_base")
    const count = value => countTokens(value, {disallowedSpecial:new Set()})
    let total = turn.history.checkedTokens ?? turn.base
    if (turn.fresh) {
      total = request.rebuildTokens ?? (count(request.prompt) + fixedInput(request,count))
    } else {
      if (!Number.isSafeInteger(total) || total <= 0) return
      total += (turn.incrementTokens ?? count(turn.increment)) + (turn.imageTokens || 0)
    }
    // Metadata and tool arguments are part of the model input. Keep them
    // transient, even when the next HTTP request has no usage receipt either.
    total += count(text) + count(JSON.stringify({name:call.name,arguments:call.arguments}))
    if (!Number.isSafeInteger(total) || total <= 0 || total > 2147483647) return
    ctx.estimated_tokens = total
    diagnostics?.mark({handoff_estimate:total})
  } catch {
    // Optional accounting must never fail or repeat a client tool call.
    diagnostics?.mark({handoff_estimate_error:true})
  }
}
