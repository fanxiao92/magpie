// Match Pi's standalone summarizer only, never text in a user transcript.
const summarySystem = `You are a context summarization assistant. Your task is to read a conversation between a user and an AI assistant, then produce a structured summary following the exact format specified.

Do NOT continue the conversation. Do NOT respond to any questions in the conversation. ONLY output the structured summary.`
// Pi 1.10 compacts history and an unfinished turn separately. The latter
// only needs to bridge the gap to the portion of the turn Pi has kept.
const prefixMarker = "\n\n# Instructions\nThe messages above are earlier context from an ongoing conversation."
const efforts = ["minimal", "low", "medium", "high", "xhigh", "max", "ultra"]
function summaryEffort(route, current, configured) {
  if (!current || configured === "inherit") return current
  const limit = efforts.includes(configured) ? configured : "medium"
  const index = Math.min(efforts.indexOf(limit), efforts.indexOf(current))
  return efforts.slice(0, index + 1).findLast(level => route.efforts.includes(level)) ?? current
}

function targetTokens(value, fallback, output) {
  const target = Number.isSafeInteger(value) && value >= 256 && value <= 8192 ? value : fallback
  return Number.isSafeInteger(output) && output > 0 ? Math.min(output, target) : target
}

export function applySummaryPolicy(body, route, request, options, diagnostics) {
  if (route.agentKind !== "pi" || request.tools || body.tools?.length || body.messages.length !== 2 ||
      request.instructions.trim() !== summarySystem || body.messages[1].role !== "user") return
  const prefix = request.prompt.startsWith("# Conversation\n") && request.prompt.includes(prefixMarker)
  const kind = prefix ? "turn_prefix" : "history"
  const target = prefix ? targetTokens(options.turnPrefixTargetTokens, 900, route.output)
    : targetTokens(options.summaryTargetTokens, 1800, route.output)
  if (request.effort) request.effort = summaryEffort(route, request.effort, options.summaryEffort)
  // A hard cut would give Pi an incomplete checkpoint. The remote send
  // protocol has no per-call output limit. Keep the entire measured reply.
  request.instructions += "\n\nKeep the required headings and custom instructions. Aim for at most " + target +
    " tokens. Use less for simple histories. Preserve exact critical identifiers, decisions, constraints, unresolved requests, verification results and completed side effects that must not be repeated. Merge duplicates and superseded progress. Omit raw logs and repeated tool output. Exceed the target only to preserve essential continuation details."
  if (prefix) request.instructions += " Cover only this partial turn. Do not reconstruct earlier history or later work."
  diagnostics?.mark({ pi_summary: true, summary_kind: kind, summary_target_tokens: target,
    summary_effort: request.effort ?? (request.thinkingEnabled === false ? "none" : "default") })
  return { target }
}
