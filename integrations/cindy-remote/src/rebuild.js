import { fixedInput, rebuildThreshold } from "./rebuild-budget.js"
import { planSummary } from "./summary-parts.js"
import { planBranch } from "./branch-summary.js"
import { clientError } from "./diagnostics.js"
import { renderBranch } from "./branch-history.js"
import { renderSummary } from "./summary.js"

// A handoff estimate can include history that the native agent has
// already compacted. Only its current, measured usage can authorize a
// paid summary while an exact live continuation is still available.
export function toolPressure(request, limit, pending) {
  const {tokens,window} = request.remoteContext
  if (!request.sessionKey || request.imageTokens || request.piSummary || pending.awaiting.length ||
      !Number.isSafeInteger(limit) || limit < 8192 || limit > 2147483647 ||
      (window !== undefined && window !== limit) ||
      !Number.isSafeInteger(tokens) || tokens < rebuildThreshold(limit) || tokens > 2147483647) return
  return {tokens,window:limit}
}

export async function planToolPressure(request, limit, pressure) {
  if (!pressure || pressure.window !== limit || request.imageTokens) return
  const { countTokens } = await import("gpt-tokenizer/encoding/o200k_base")
  return planBranch(request,limit,text => countTokens(text,{disallowedSpecial:new Set()}))
}

// A fresh run receives serialized history, not the parked agent's context.
// Never report this estimate as measured usage or charge it to a client.
export async function checkRebuild(route, request, continuation, diagnostics) {
  const limit = route.context
  if (route.agentKind !== "pi" || !Number.isSafeInteger(limit) || limit <= 0 || limit > 2147483647) return
  const { countTokens } = await import("gpt-tokenizer/encoding/o200k_base")
  const count = text => countTokens(text, { disallowedSpecial: new Set() })
  const fixed = fixedInput(request,count)
  const original = count(request.prompt) + fixed
  const threshold = rebuildThreshold(limit)
  let estimate = original
  if (continuation?.state) return estimate

  // Exact repacking is local. Never mutate the rejected prompt, which may
  // still be needed to construct a segmented Pi summary.
  if (estimate >= threshold && (request.piSummary || request.transcript?.some(row => row.role === "tool"))) {
    for (const matchSpans of [false, true]) {
      const prompt = request.piSummary ? renderSummary(request.prompt, request.piSummary, matchSpans)
        : renderBranch(request.transcript, request.prompt, { matchSpans })
      if (!prompt) break
      const packed = count(prompt) + fixed
      if (packed >= estimate) continue
      estimate = packed
      if (packed >= threshold) continue
      diagnostics?.mark({ rebuild_saved_tokens:original-packed, prompt_bytes:Buffer.byteLength(prompt) })
      request.prompt = prompt
      break
    }
  }
  diagnostics?.mark({ rebuild_estimate:estimate, rebuild_limit:limit, rebuild_threshold:threshold })
  if (estimate < threshold) return estimate

  // Let Pi's native overflow handler compact the selected branch, not an
  // active remote run. Keep its recognizable error code for JSON and SSE.
  const reason = "Context window exceeded: estimated " + estimate + " tokens at or above the safe input threshold of " +
    threshold + " for a " + limit + " token window. No inference sent. "
  if (request.piSummary) {
    const plan = planSummary(request, limit, count)
    if (plan) {
      request.summaryPlan = plan
      return
    }
    diagnostics?.mark({rebuild_blocked:true})
    throw clientError(reason + "Use a larger context window for the Pi summary input.",400,"context_length_exceeded")
  }
  if (continuation && !request.branchPlan) {
    const plan = planBranch(request,limit,count)
    if (plan) {
      request.branchPlan = plan
      return
    }
  }
  diagnostics?.mark({rebuild_blocked:true})
  throw clientError(reason + "Compact the conversation with /compact before rebuilding history.",400,"context_length_exceeded")
}
