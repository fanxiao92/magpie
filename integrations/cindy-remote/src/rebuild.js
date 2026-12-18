import { clientError } from "./diagnostics.js"
import { renderBranch } from "./branch-history.js"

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
  // Keep the canonical transcript for prefix checks, handoffs and retries.
  // Only replace the outgoing prompt if the complete branch fits unchanged.
  if (!continuation?.state && estimate > limit && request.transcript?.some(row => row.role === "tool")) {
    let prompt = renderBranch(request.transcript, request.prompt)
    let packed = count(prompt) + instructions
    if (packed > limit) {
      prompt = renderBranch(request.transcript, request.prompt, { matchSpans: true })
      packed = count(prompt) + instructions
    }
    if (packed <= limit) {
      diagnostics?.mark({ rebuild_saved_tokens:estimate - packed, prompt_bytes:Buffer.byteLength(prompt) })
      request.prompt = prompt
      estimate = packed
    }
  }
  diagnostics?.mark({ rebuild_estimate: estimate, rebuild_limit: limit })
  if (!continuation?.state && estimate > limit) {
    throw clientError("Context window exceeded: estimated " + estimate + " tokens rebuilding history for a " +
      limit + " token window. No inference sent. Compact the conversation.", 400, "context_length_exceeded")
  }
  return estimate
}
