import { planSummary } from "./summary-parts.js"
import { clientError } from "./diagnostics.js"
import { renderBranch } from "./branch-history.js"
import { renderSummary } from "./summary.js"

// A fresh run receives serialized history, not the parked agent's context.
// Never report this estimate as measured usage or charge it to a client.
export async function checkRebuild(route, request, continuation, diagnostics) {
  const limit = route.context
  if (route.agentKind !== "pi" || !/^(chatgpt\/)?gpt-6\.3-astra$/.test(route.model)
      || !Number.isSafeInteger(limit) || limit <= 0) return
  const { countTokens } = await import("gpt-tokenizer/encoding/o200k_base")
  const count = text => countTokens(text, { disallowedSpecial: new Set() })
  const instructions = count(request.instructions || "")
  let estimate = count(request.prompt) + instructions
  // Only switch representations after counting the complete candidate.
  // Standalone Pi summaries have serialized text, no structured transcript.
  if (!continuation?.state && estimate > limit && (request.piSummary || request.transcript?.some(row => row.role === "tool"))) {
    for (const matchSpans of [false, true]) {
      const prompt = request.piSummary ? renderSummary(request.prompt, request.piSummary, matchSpans)
        : renderBranch(request.transcript, request.prompt, { matchSpans })
      if (!prompt) break
      const packed = count(prompt) + instructions
      if (packed > limit) continue
      diagnostics?.mark({ rebuild_saved_tokens:estimate - packed, prompt_bytes:Buffer.byteLength(prompt) })
      request.prompt = prompt
      estimate = packed
      break
    }
  }
  diagnostics?.mark({ rebuild_estimate: estimate, rebuild_limit: limit })
  if (!continuation?.state && estimate > limit) {
    if (request.piSummary) {
      const plan = planSummary(request, limit, count)
      if (plan) {
        request.summaryPlan = plan
        return
      }
      throw clientError("Context window exceeded: estimated " + estimate + " tokens for the Pi summary input in a " +
        limit + " token window. No inference sent. Use a larger context window for summarization.", 400, "context_length_exceeded")
    }
    throw clientError("Context window exceeded: estimated " + estimate + " tokens rebuilding history for a " +
      limit + " token window. No inference sent. Compact the conversation.", 400, "context_length_exceeded")
  }
  return estimate
}
