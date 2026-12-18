import { clientError } from "./diagnostics.js"

// A fresh run receives serialized history, not the parked agent's context.
// Never report this estimate as measured usage or charge it to a client.
export async function checkRebuild(route, request, continuation, diagnostics) {
  const limit = route.context
  if (continuation?.state || route.agentKind !== "pi" || !/^(chatgpt\/)?gpt-6\.3-astra$/.test(route.model)
      || !Number.isSafeInteger(limit) || limit <= 0) return
  const parts = [request.prompt, request.instructions || ""]
  if (parts.reduce((n, text) => n + Buffer.byteLength(text), 0) <= limit) return
  const { countTokens } = await import("gpt-tokenizer/encoding/o200k_base")
  const estimate = parts.reduce((n, text) => n + countTokens(text, { disallowedSpecial: new Set() }), 0)
  diagnostics?.mark({ rebuild_estimate: estimate, rebuild_limit: limit })
  if (estimate > limit) {
    throw clientError("Context window exceeded: estimated " + estimate + " tokens rebuilding history for a " +
      limit + " token window. No inference sent. Compact the conversation.", 400, "context_length_exceeded")
  }
}
