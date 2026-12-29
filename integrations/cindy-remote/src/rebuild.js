import { fixedInput, rebuildThreshold } from "./rebuild-budget.js"
import { planSummary } from "./summary-parts.js"
import { planBranch } from "./branch-summary.js"
import { clientError } from "./diagnostics.js"
import { renderBranch } from "./branch-history.js"
import { renderSummary } from "./summary.js"

// Keep the remote measurement separate from result text counted locally.
// A UI handoff estimate can contain an entire already-compacted history.
export function toolPressure(request, limit, pending) {
  const {tokens,window,epoch} = request.remoteContext
  if (!request.sessionKey || request.imageTokens || request.piSummary || pending.awaiting.length ||
      !Number.isSafeInteger(limit) || limit < 8192 || limit > 2147483647 ||
      (window !== undefined && window !== limit)) return
  const turn = request.handoff
  if (tokens === undefined && pending.acknowledgedTool && turn && turn.epoch === epoch) {
    const checked = turn.history.checkedTokens
    if (Number.isSafeInteger(turn.restoredResultTokens) && turn.history.checkedWindow === limit &&
        Number.isSafeInteger(checked) && checked > 0 && checked <= limit) {
      return {tokens:checked,window:limit,extra:turn.restoredResultTokens}
    }
    if (turn.pressure?.window === limit) return turn.pressure
  }
  if (Number.isSafeInteger(tokens) && tokens > 0 && tokens <= 2147483647) return {tokens,window:limit}
}

// Called only after matching a single tool result to its parked call.
// Carry only result increments from this native history until its next receipt.
export async function planToolPressure(request, limit, pressure, diagnostics, addedTools) {
  const result = request.transcript?.at(-1)
  if (!pressure || pressure.window !== limit || request.imageTokens || request.piSummary ||
      result?.role !== "tool" || typeof result.text !== "string") return
  const {tokens,extra=0} = pressure
  if (!Number.isSafeInteger(tokens) || tokens <= 0 || tokens > 2147483647 ||
      !Number.isSafeInteger(extra) || extra < 0 || extra > 2147483647) return
  const { countTokens } = await import("gpt-tokenizer/encoding/o200k_base")
  const count = text => countTokens(text,{disallowedSpecial:new Set()})
  const resultTokens = count(result.text)
  const added = resultTokens + (addedTools?.length ? count(JSON.stringify(addedTools)) : 0)
  const projected = tokens + extra + added
  diagnostics?.mark({tool_base_tokens:tokens,tool_prior_result_tokens:extra,
    tool_result_tokens:resultTokens,tool_projected_tokens:projected})
  const plan = projected >= rebuildThreshold(limit) ? planBranch(request,limit,count) : undefined
  return {plan,added,pressure:{tokens,window:limit,extra:extra+added}}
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
