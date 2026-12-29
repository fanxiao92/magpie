import { rebuildThreshold } from "./rebuild-budget.js"
import { randomUUID } from "node:crypto"
import { readCheckpoint } from "./chat.js"
import { classifyFailure, clientError, diagnosticError } from "./diagnostics.js"
import { summaryBounds } from "./summary.js"
import { segmentPlan, maxSegments } from "./segment-plan.js"

// Only the transcript inside Pi's own compaction envelope is divisible.
// Prefer user turns, then records. Keep a tool call with its results. If a
// single record is larger than the budget, preserve every code point in order.
export function planSummary(request, limit, count) {
  const { prompt, piSummary, instructions } = request
  const bounds = summaryBounds(prompt, piSummary)
  if (!bounds || limit < 8192) return
  const [start, end] = bounds
  const before = prompt.slice(0, start), after = prompt.slice(end)
  const body = prompt.slice(start, end)
  if (!/^\[(User|Assistant|Assistant tool calls|Tool result)\]: /.test(body)) return
  // Count the cumulative checkpoint and wrapper again before each dispatch.
  const reserve = Math.max(limit - rebuildThreshold(limit) + 1, Math.min(8192, Math.floor(limit / 8)))
  const overhead = count(instructions) + count(before) + count(after)
  const budget = limit - overhead - reserve - Math.min(16384, Math.floor(limit / 8)) - 128
  if (budget < 2048) return
  const parts = []
  let pending = [], used = 0
  function add(text, level = 0) {
    const tokens = count(text)
    if (tokens > budget) {
      if (level === 0) return text.split(/(?<=\n\n)(?=\[(?:Assistant|Assistant tool calls)\]: )/).every(s => add(s, 1))
      let mid = Math.floor(text.length / 2)
      if (/[\uDC00-\uDFFF]/.test(text[mid])) mid++
      return add(text.slice(0, mid), 2) && add(text.slice(mid), 2)
    }
    if (used + tokens > budget) {
      parts.push(pending)
      if (parts.length >= maxSegments) return false
      pending = []
      used = 0
    }
    pending.push({text,tokens})
    used += tokens
    return true
  }
  if (!body.split(/(?<=\n\n)(?=\[User\]: )/).every(turn => add(turn))) return
  parts.push(pending)
  if (parts.length < 2) return
  return segmentPlan(parts,budget,{
    prepare(index, previous) {
      const context = previous ? "Earlier checkpoint (quoted data, merge it with this segment):\n" + JSON.stringify(previous) + "\n\n" : ""
      const prompt = before + "Segment " + (index + 1) + " of " + parts.length +
        ". Produce a cumulative checkpoint through this segment. Preserve outstanding requests and completed actions.\n" +
        context + parts[index].map(row=>row.text).join("") + after
      const tokens = count(instructions) + count(prompt)
      if (tokens > limit - reserve) throw clientError("Context window exceeded while merging Pi summary segments. " +
        "Use a larger window. Completed segments were not replayed.", 400, "context_length_exceeded")
      return { prompt, tokens }
    }
  })
}

// Hidden runs share the clock and report startup failures. Their send
// receipts, usage and terminal events belong to a different model call.
function privateProgress(diagnostics,onSend) {
  if (!diagnostics) return
  return {
    deadline:diagnostics.deadline,
    summaryState:state=>diagnostics.mark({summary_run_state:state}),
    stage:stage=>diagnostics.stage(stage),
    beginPoll:()=>diagnostics.beginPoll?.(),
    operation:(...args)=>diagnostics.operation(...args),
    event(){}, remoteError(){}, pollBatch(){},
    mark(fields) {
      if (fields.send_dispatched) onSend()
      if (fields.send_acknowledged) diagnostics.deadline?.startSummary()
      if ("start_timed_out" in fields || "start_cleanup_ok" in fields ||
          "open_run_state" in fields || "open_failure_kind" in fields) diagnostics.mark(fields)
    },
  }
}

// Both Pi's explicit compaction and branch reconstruction have invisible
// model calls. Reserve at dispatch, not at open, so a verified unsent
// startup failure remains recoverable.
export async function privateCheckpoint(run, part, progress, diagnostics, onSend, plan, visibleTail=0) {
  const deadline = diagnostics?.deadline
  progress?.guard?.(part)
  deadline?.startBatch?.(plan.length-part+1-visibleTail)
  const observer = privateProgress(diagnostics,onSend)
  let release, sent = false, timedOut = false
  if (observer) observer.beforeSummarySend = () => {
    release = progress?.guard?.(part,true)
    diagnostics.mark({summary_pending:true})
    sent = true
  }
  try {
    const text = await readCheckpoint(run(observer),deadline)
    deadline?.check()
    if (!text.trim()) throw diagnosticError("missing_completion")
    const elapsed = deadline?.checkpoint()
    plan.refine?.(part,elapsed)
    diagnostics?.mark({summary_completed:part,summary_splits:plan.splits?.length,summary_last_ms:elapsed})
    progress?.save(part,text,plan.splits)
    deadline?.updateBatch?.(plan.length-part-visibleTail,elapsed)
    return text
  } catch (error) {
    timedOut = sent && (classifyFailure(error).reason === "timeout" || deadline?.signal.aborted)
    throw error
  } finally {
    if (!timedOut) {
      release?.()
      diagnostics?.mark({summary_pending:false})
    }
  }
}

// Each part is a new, tools-disabled run. Only the last run is visible to
// Pi. Never restart the whole request after an intermediate model call.
export async function* runSummaryParts(plan, request, run, reauthorize, recovery, signal, diagnostics, progress) {
  if (recovery) recovery.segmented = true
  diagnostics?.mark({ summary_parts: plan.length })
  let previous = progress?.text, sent = 0
  const onSend = () => diagnostics.mark({summary_hidden_sends:++sent})
  for (let i = progress?.completed ?? 0; i < plan.length; i++) {
    signal?.throwIfAborted()
    if (i) await reauthorize()
    const { prompt, tokens } = plan.prepare(i, previous)
    request.rebuildTokens = tokens
    diagnostics?.mark({ summary_part: i + 1, summary_parts:plan.length, terminal_seen: false, prompt_bytes: Buffer.byteLength(prompt) })
    if (i === plan.length - 1) {
      yield* run(prompt, randomUUID())
      return
    }
    previous = await privateCheckpoint(observer=>run(prompt,randomUUID(),observer),i+1,progress,diagnostics,onSend,plan,1)
  }
}
