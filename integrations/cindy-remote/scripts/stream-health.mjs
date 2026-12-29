import { createReadStream } from "node:fs"
import { resolve } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { safeOpenDetail } from "../src/open-failure.js"
import { safeReason } from "../src/diagnostics.js"

// Defer opening the second stream until the usage index is complete.
// readline starts consuming its input immediately on construction.
async function* lines(path) {
  yield* createInterface({ input: createReadStream(path), crlfDelay: Infinity })
}
const diagnosticId = /^cr_[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
const timestamp = value => typeof value === "number" ? (value < 1e12 ? value * 1000 : value) : Date.parse(value)

// A failed open can end before the gateway has a response ID. Use the
// diagnostic start window for this separate cohort, including lost terminals.
function openRecoveryStats(records) {
  const stats = {scheduled:records.size, started:0, peer_ready:0, acknowledged:0,
    succeeded:0, failed:0, cancelled:0, unconfirmed:0}
  for (const record of records.values()) {
    if (record.started) stats.started++
    if (record.ready) stats.peer_ready++
    if (record.acknowledged) stats.acknowledged++
    stats[record.outcome]++
  }
  const decided = stats.succeeded + stats.failed
  return {...stats, success_rate:decided ? stats.succeeded / decided : null}
}

const metric = value => Number.isSafeInteger(value) && value >= 0 ? value : 0
function runtimeStats(rows) {
  const stats = {requests:rows.size, loop_delayed:0, slow_poll_requests:0, slow_poll_with_lag:0,
    delayed_deadlines:0, authorization_timeouts:0, superseded_runs:0, max_loop_lag_ms:0, max_poll_ms:0,
    max_cpu_ms:0, peak_rss_mib:0}
  for (const row of rows.values()) {
    if (row.lag >= 1000) stats.loop_delayed++
    if (row.slow) {
      stats.slow_poll_requests++
      if (row.pollLag >= 1000) stats.slow_poll_with_lag++
    }
    if (row.deadlineLag >= 1000) stats.delayed_deadlines++
    if (row.authTimeout) stats.authorization_timeouts++
    if (row.superseded) stats.superseded_runs++
    stats.max_loop_lag_ms = Math.max(stats.max_loop_lag_ms,row.lag)
    stats.max_poll_ms = Math.max(stats.max_poll_ms,row.pollMs)
    stats.max_cpu_ms = Math.max(stats.max_cpu_ms,row.cpu)
    stats.peak_rss_mib = Math.max(stats.peak_rss_mib,row.memory)
  }
  return stats
}

// Host events use their own observation time and have no request ID.
// Only accept the fixed actions, numeric counters and boolean flags here.
function hostStats(host,d,from,to) {
  if (!Number.isSafeInteger(d.at_ms) || d.at_ms < from || d.at_ms >= to) return
  if (!["started","replaced","retained","failed","read_deferred","read_recovered","read_expired","read_changed"].includes(d.action)) return
  host[d.action]++
  const key = d.action.startsWith("read_") ? "max_read_ms" : "max_launch_ms"
  host[key] = Math.max(host[key],metric(d.elapsed_ms))
  if (Number.isSafeInteger(d.system_cpu_pct) && d.system_cpu_pct >= 0 && d.system_cpu_pct <= 100) {
    host.max_system_cpu_pct = Math.max(host.max_system_cpu_pct ?? 0,d.system_cpu_pct)
  }
  host.max_runnable = Math.max(host.max_runnable,metric(d.runnable))
  host.slow_schedules += metric(d.slow_schedules)
}

function lifecycleStats(out,records) {
  const quota={requests:0,resumed:0,offered:0,switch_scheduled:0,recovered:0,failed:0,unconfirmed:0}
  const cp={claimed:0,dispatched:0,consumed:0,released:0,duplicates:0,uncertain:0}
  const start={timeouts:0,scheduled:0,started:0,recovered:0,unconfirmed:0,cleanup_unconfirmed:0}
  for (const row of records.values()) {
    if (row.quota) {
      quota.requests++
      if (row.quotaResume) quota.resumed++
      if (row.quotaOffer) quota.offered++
      if (row.quotaSwitch) quota.switch_scheduled++
      if (row.failed) quota.failed++
      else if (row.complete && row.quotaSwitch) quota.recovered++
      else quota.unconfirmed++
    }
    if (row.claimed) cp.claimed++
    if (row.dispatched) cp.dispatched++
    if (row.consumed) cp.consumed++
    if (row.released) cp.released++
    if (row.duplicate) cp.duplicates++
    if (row.dispatched && !row.consumed) cp.uncertain++
    if (row.timeout) start.timeouts++
    if (row.scheduled) start.scheduled++
    if (row.started) start.started++
    if (row.started && row.complete && !row.failed) start.recovered++
    if (row.scheduled && !row.complete && !row.failed) start.unconfirmed++
    if (row.noClose) start.cleanup_unconfirmed++
  }
  if (quota.requests) out.usage_limits=quota
  if (Object.values(cp).some(Boolean)) out.checkpoints=cp
  if (Object.values(start).some(Boolean)) out.startup=start
}

// The usage row owns the window and request count. Terminal diagnostics
// supply outcomes. Never print error bodies, selectors or correlation keys.
export async function streamHealth(usage, diagnostics, from, to) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) throw Error("invalid interval")
  const out = { requests:0, succeeded:0, failed:0, cancelled:0, unconfirmed:0,
    http_200_failed:0, http_200_reasons:{}, malformed:0 }
  const host={started:0,replaced:0,retained:0,failed:0,read_deferred:0,read_recovered:0,read_expired:0,read_changed:0,
    max_launch_ms:0,max_read_ms:0,max_runnable:0,slow_schedules:0}
  const rows = [], wanted = new Map(), reopens = new Map(), recovery = new Map()
  const access = new Map(), holds = new Set(), timings = new Map(), summaries = new Map()
  for await (const line of usage) {
    let row
    try { row = JSON.parse(line) } catch { out.malformed++; continue }
    const at = timestamp(row?.t)
    if (!Number.isFinite(at)) { out.malformed++; continue }
    if (at < from || at >= to) continue
    const id = typeof row.response_id === "string" ? row.response_id.replace(/^chatcmpl-/, "") : ""
    const valid = diagnosticId.test(id)
    if (!valid && ![row.provider,row.route_id,row.model].some(value => typeof value === "string" && /(?:^|\/)cindy-remote(?:\/|$)/i.test(value))) continue
    if (valid) wanted.set(id, null)
    rows.push({ id: valid ? id : undefined, status: row.status, error: !!row.err || !!row.err_type })
  }
  for await (const line of diagnostics) {
    const offset = line.indexOf('{"schema"')
    if (offset < 0) continue
    let d
    try { d = JSON.parse(line.slice(offset)) } catch { out.malformed++; continue }
    if (d?.schema !== 1) continue
    if (d.event === "plugin_host") { hostStats(host,d,from,to); continue }
    if (Number.isSafeInteger(d.started_at_ms) && from <= d.started_at_ms && d.started_at_ms < to &&
        typeof d.diagnostic_id === "string" && diagnosticId.test(d.diagnostic_id)) {
      if (["complete","failure"].includes(d.event) && Number.isSafeInteger(d.loop_lag_ms) &&
          d.loop_lag_ms >= 0 && !timings.get(d.diagnostic_id)?.failed) {
        timings.set(d.diagnostic_id, {failed:d.event === "failure", lag:d.loop_lag_ms,
          slow:metric(d.slow_polls)>0, pollLag:metric(d.poll_max_lag_ms), pollMs:metric(d.rpc_totals?.poll?.max_ms),
          cpu:metric(d.host_cpu_ms), memory:metric(d.host_rss_peak_mib), deadlineLag:metric(d.deadline_lag_ms),
          authTimeout:d.event === "failure" && d.stage === "authorization" && d.reason === "timeout",
          superseded:d.superseded_run_released === true})
      }
      if (["complete","failure"].includes(d.event) && (d.branch_summary_sends || d.summary_hidden_sends ||
          d.summary_batch_budget_ms || d.summary_duplicate || d.segments_reused || (d.history_resumed && d.followup_messages > 1))) {
        summaries.set(d.diagnostic_id,{
          sends:metric(d.branch_summary_sends)+metric(d.summary_hidden_sends),reused:metric(d.segments_reused),
          idle_timeouts:Number(d.deadline_kind==="summary_idle"),total_timeouts:Number(d.deadline_kind==="summary_total"),
          batch_timeouts:Number(d.deadline_kind==="summary_batch"),
          appended_reuses:Number(metric(d.summary_appended)>0 && metric(d.segments_reused)>0),
          duplicates_blocked:Number(d.summary_duplicate===true),
          unconfirmed_close:Number(["unknown","live"].includes(d.summary_run_state)),
          adapted_requests:Number(metric(d.summary_splits)>0),
          batched_resumes:Number(d.history_resumed===true && metric(d.followup_messages)>1),
          max_wait_ms:Math.max(metric(d.summary_wait_ms),metric(d.summary_last_ms),metric(d.summary_peak_ms)),
        })
      }
      if (d.event === "handoff_end" && d.hold_failures > 0) holds.add(d.diagnostic_id)
      if (["complete","failure"].includes(d.event) &&
          (d.authorization_retries || d.authorization_step || d.followup_checkpoint_hit !== undefined ||
            d.branch_parts || d.tool_result_pending || d.rebuild_blocked || d.stage === "authorization")) {
        access.set(d.diagnostic_id, {
          auth_retry: d.authorization_retries > 0, auth_recovered:d.authorization_recovered === true,
          auth_failed:d.event === "failure" && d.stage === "authorization" && d.reason !== "cancelled",
          pending:d.tool_result_pending === true, restored:d.followup_checkpoint_hit === true && d.checkpoint_restored === true,
          compacted:d.branch_compacted === true, blocked:d.rebuild_blocked === true,
        })
      }
    }
    // Older releases called every retry a replay. Only count records with
    // the new send counter, including failures without usage response IDs.
    if (Number.isSafeInteger(d.model_send_attempts) && d.model_send_attempts >= 0 &&
        Number.isSafeInteger(d.started_at_ms) && from <= d.started_at_ms && d.started_at_ms < to &&
        typeof d.diagnostic_id === "string" && diagnosticId.test(d.diagnostic_id) &&
        ["retry","complete","failure"].includes(d.event)) {
      const item = recovery.get(d.diagnostic_id) || {}
      if (d.reason === "usage_limit") {
        item.quota = true
        item.quotaResume ||= d.history_resumed === true
        item.quotaOffer ||= d.group_switch_offered === true
        item.quotaSwitch ||= d.event === "retry" && d.recovery_mode === "group_switch"
      }
      item.claimed ||= d.checkpoint_claimed === true
      item.dispatched ||= d.checkpoint_dispatched === true
      item.consumed ||= d.checkpoint_consumed === true
      item.released ||= d.checkpoint_released === true
      item.duplicate ||= d.checkpoint_duplicate === true
      item.timeout ||= d.start_timed_out === true || d.deadline_kind === "waiting_start"
      item.scheduled ||= d.start_retry_scheduled === true
      item.started ||= d.start_retry_started === true
      item.noClose ||= d.start_cleanup_ok === false
      item.complete ||= d.event === "complete"
      item.failed ||= d.event === "failure"
      item.connection ||= d.connection_retries > 0
      item.same ||= d.same_run_recovery === true
      item.replay ||= d.model_send_attempts > 1
      item.cooldown ||= d.open_cooldown === true || d.open_cooldown_ms > 0
      if (d.open_failure_detail) item.first ||= safeOpenDetail(d.open_failure_detail)
      recovery.set(d.diagnostic_id,item)
    }
    if (d.open_retry_scheduled === true && Number.isSafeInteger(d.started_at_ms) &&
        from <= d.started_at_ms && d.started_at_ms < to && typeof d.diagnostic_id === "string" &&
        diagnosticId.test(d.diagnostic_id) && ["retry","complete","failure"].includes(d.event)) {
      const previous = reopens.get(d.diagnostic_id)
      if (!previous || previous.outcome === "unconfirmed" || d.event === "failure") {
        reopens.set(d.diagnostic_id, {
          started:d.open_retry_started === true, ready:d.open_retry_peer_ready === true,
          acknowledged:d.open_retry_acknowledged === true,
          outcome:d.event === "complete" ? "succeeded" : d.event === "retry" ? "unconfirmed" :
            d.reason === "cancelled" ? "cancelled" : "failed",
        })
      }
    }
    if (!wanted.has(d.diagnostic_id) || !["complete","failure"].includes(d.event)) continue
    if (wanted.get(d.diagnostic_id)?.event === "failure") continue
    wanted.set(d.diagnostic_id, { event:d.event, reason:safeReason(d.reason) })
  }
  for (const {id,status,error} of rows) {
    out.requests++
    const d = wanted.get(id)
    if (status === 499 || (d?.event === "failure" && d.reason === "cancelled")) out.cancelled++
    else if (error || d?.event === "failure" || status >= 400) {
      out.failed++
      if (status === 200) {
        out.http_200_failed++
        const reason = d?.event === "failure" ? d.reason : "unknown"
        out.http_200_reasons[reason] = (out.http_200_reasons[reason] || 0) + 1
      }
    } else if (status === 200 && d?.event === "complete") out.succeeded++
    else out.unconfirmed++
  }
  if (Object.values(host).some(Boolean)) out.plugin_host=host
  lifecycleStats(out,recovery)
  if (timings.size) out.runtime = runtimeStats(timings)
  if (reopens.size) out.open_recovery = openRecoveryStats(reopens)
  if (summaries.size) {
    const totals = {}
    for (const item of summaries.values()) for (const [key,value] of Object.entries(item)) {
      totals[key] = key==="max_wait_ms" ? Math.max(totals[key] ?? 0,value) : (totals[key] ?? 0)+value
    }
    out.summary_recovery = totals
  }
  if (access.size || holds.size) {
    const totals = {auth_retry:0,auth_recovered:0,auth_failed:0,pending:0,restored:0,compacted:0,blocked:0,handoffs_with_failed_holds:holds.size}
    for (const item of access.values()) for (const key of Object.keys(item)) if (item[key]) totals[key]++
    out.branch_recovery = totals
  }
  if (recovery.size) {
    const counts = {requests:recovery.size, connection_retried:0, same_run:0, model_replayed:0, cooldown:0, first_open_rejections:{}}
    for (const item of recovery.values()) {
      if (item.connection) counts.connection_retried++
      if (item.same) counts.same_run++
      if (item.replay) counts.model_replayed++
      if (item.cooldown) counts.cooldown++
      if (item.first) counts.first_open_rejections[item.first] = (counts.first_open_rejections[item.first] || 0) + 1
    }
    out.recovery_activity = counts
  }
  return out
}

export function checkFiles(usage, diagnostics, from, to) {
  return streamHealth(lines(usage), lines(diagnostics), from, to)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [usage, diagnostics, start, end] = process.argv.slice(2)
    if (!usage || !diagnostics || !start || !end) throw Error("missing inputs")
    const result = await checkFiles(usage, diagnostics, Date.parse(start), Date.parse(end))
    console.log(JSON.stringify(result))
    if (result.http_200_failed) process.exitCode = 1
    else if (result.malformed || result.unconfirmed) process.exitCode = 2
  } catch {
    console.error("Cannot read stream health. Expected usage.jsonl, stderr.log, ISO start and ISO end.")
    process.exitCode = 2
  }
}
