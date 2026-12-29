import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { checkFiles, streamHealth } from "../scripts/stream-health.mjs"

const id = n => "cr_00000000-0000-0000-0000-" + String(n).padStart(12,"0")
const usage = (n, fields={}) => JSON.stringify({t:100, status:200, response_id:"chatcmpl-"+id(n), ...fields})
const diag = (n, event, reason) => "prefix [cindy-remote] " + JSON.stringify({
  schema:1, diagnostic_id:id(n), event, reason, session:"private" })

test("HTTP 200 errors combine usage and terminal metadata once, without exposing identifiers", async () => {
  const report = await streamHealth([
    usage(1), usage(2,{err:"private"}), usage(3), usage(4), usage(5,{status:499}), usage(6),
    usage(7,{t:101}), usage(8,{err_type:"private"}), usage(9,{status:409}), usage(10),
    usage(11,{response_id:"other",provider:"elsewhere"}), "bad"
  ], [
    diag(1,"complete"),diag(2,"failure","text_prefix_changed"),diag(2,"failure","text_prefix_changed"),
    diag(3,"failure","connection_lost"),diag(3,"handoff_end"),diag(4,"failure","cancelled"),
    diag(6,"start"),diag(7,"failure","timeout"),diag(10,"failure","private")
  ],100000,101000)
  assert.deepEqual(report,{requests:9,succeeded:1,failed:5,cancelled:2,unconfirmed:1,http_200_failed:4,
    http_200_reasons:{text_prefix_changed:1,connection_lost:1,unknown:2},malformed:1})
  assert.doesNotMatch(JSON.stringify(report),/private|cr_|chatcmpl/)
})

test("diagnostics are opened only after the entire usage index is ready", async t => {
  const dir = await mkdtemp(join(tmpdir(), "stream-health-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const requests = join(dir,"usage"), log = join(dir,"log")
  await writeFile(requests,Array.from({length:1800},(_,i)=>usage(i)).join("\n"))
  await writeFile(log,diag(1,"failure","text_prefix_changed"))
  const report = await checkFiles(requests,log,100000,101000)
  assert.equal(report.http_200_reasons.text_prefix_changed,1)
  assert.equal(report.unconfirmed,1799)
})

const openRow = (n,event,extra={}) => JSON.stringify({schema:1,diagnostic_id:id(n),event,started_at_ms:100000,
  open_retry_scheduled:true,private:"private",...extra})

test("open recovery counts deduplicated diagnostics even when a 409 has no response ID",async () => {
  const started = {open_retry_started:true}
  const opened = {...started,open_retry_peer_ready:true,open_retry_acknowledged:true}
  const report = await streamHealth([usage(1)],[
    openRow(1,"retry"),openRow(1,"complete",opened),openRow(1,"complete",opened),
    openRow(2,"failure",{...started,reason:"unknown"}),
    openRow(3,"retry"),openRow(3,"failure",{reason:"cancelled"}),
    openRow(4,"retry"),openRow(4,"retry"),openRow(5,"failure",{...opened,reason:"remote_model_error"}),
    openRow(6,"complete",{...opened,started_at_ms:101000}),
    openRow(7,"failure",{started_at_ms:99999}),openRow(8,"retry",{diagnostic_id:"private"}),
    openRow(9,"complete",{open_retry_scheduled:"private"}),diag(10,"complete")
  ],100000,101000)
  assert.deepEqual(report.open_recovery,{scheduled:5,started:3,peer_ready:2,acknowledged:2,
    succeeded:1,failed:2,cancelled:1,unconfirmed:1,success_rate:1/3})
  assert.equal(report.requests,1)
  assert.doesNotMatch(JSON.stringify(report),/private|cr_|chatcmpl/)
})

test("a cancelled wait or missing outcome cannot inflate open success",async () => {
  const report = await streamHealth([],[
    openRow(1,"failure",{reason:"cancelled"}),openRow(2,"retry")
  ],100000,101000)
  assert.equal(report.open_recovery.success_rate,null)
  assert.equal(report.open_recovery.started,0)
  assert.equal(report.open_recovery.unconfirmed,1)
})

test("health distinguishes reconnects, same-run resume and model replay without older false positives",async()=>{
  const current=(n,event,fields)=>openRow(n,event,{open_retry_scheduled:false,model_send_attempts:0,...fields})
  const logs=[
    openRow(9,"complete",{open_retry_scheduled:false,replayed:true}),
    current(1,"retry",{open_failure_detail:"capacity",open_cooldown_ms:5000}),
    current(1,"complete",{model_send_attempts:1,connection_retries:1}),
    current(2,"failure",{open_failure_detail:"private",same_run_recovery:true}),
    current(3,"complete",{model_send_attempts:2}),
    current(4,"failure",{started_at_ms:101000,open_failure_detail:"capacity"})]
  const out=await streamHealth([],[...logs,...logs],100000,101000)
  assert.deepEqual(out.recovery_activity,{requests:3,connection_retried:1,same_run:1,model_replayed:1,cooldown:1,
    first_open_rejections:{capacity:1,unknown:1}})
  assert.doesNotMatch(JSON.stringify(out),/private|cr_|chatcmpl/)
})

test("branch recovery diagnostics count a failed authorization without a usage ID once",async()=>{
  const record=(n,fields)=>JSON.stringify({schema:1,diagnostic_id:id(n),started_at_ms:100000,private:"secret",...fields})
  const fail=record(1,{event:"failure",stage:"authorization",authorization_retries:2,tool_result_pending:true})
  const report=await streamHealth([], [fail,fail,
    record(2,{event:"complete",authorization_retries:1,authorization_recovered:true,followup_checkpoint_hit:true,checkpoint_restored:true}),
    record(3,{event:"complete",branch_parts:2,branch_compacted:true}),
    record(4,{event:"handoff_end",hold_failures:7}),
    record(5,{event:"failure",rebuild_blocked:true}),
    record(6,{event:"failure",stage:"authorization",started_at_ms:101000}),
  ],100000,101000)
  assert.deepEqual(report.branch_recovery,{auth_retry:2,auth_recovered:1,auth_failed:1,pending:1,restored:1,
    compacted:1,blocked:1,handoffs_with_failed_holds:1})
  assert.doesNotMatch(JSON.stringify(report),/private|secret|cr_/)
})

test("private summary recovery reports bounded outcomes once per ID without client data",async()=>{
  const row=(n,fields)=>JSON.stringify({schema:1,diagnostic_id:id(n),started_at_ms:100000,event:"failure",...fields})
  const batch=[
    row(1,{deadline_kind:"summary_idle",branch_summary_sends:4,summary_run_state:"unknown",summary_wait_ms:154000}),
    row(2,{summary_duplicate:true,segments_reused:3,summary_run_state:"private"}),
    row(3,{deadline_kind:"summary_total",summary_hidden_sends:1,summary_run_state:"closed",summary_wait_ms:360000}),
    row(4,{summary_splits:1,branch_summary_sends:2,event:"complete",summary_last_ms:88000}),
    row(5,{history_resumed:true,followup_messages:4,event:"complete"}),
    row(6,{started_at_ms:101000,summary_duplicate:true}),
    row(7,{deadline_kind:"summary_batch",summary_batch_budget_ms:1200000}),
    row(8,{summary_appended:2,segments_reused:3,event:"complete"}),
  ]
  const report=await streamHealth([],batch.concat(batch),100000,101000)
  assert.deepEqual(report.summary_recovery,{sends:7,reused:6,idle_timeouts:1,total_timeouts:1,batch_timeouts:1,appended_reuses:1,
    duplicates_blocked:1,unconfirmed_close:1,adapted_requests:1,batched_resumes:1,max_wait_ms:360000})
  assert.doesNotMatch(JSON.stringify(report),/private|cr_/)
})

test("quota metrics count a request once across offers, retries and missing usage IDs",async()=>{
  const row=(n,event,extra={})=>openRow(n,event,{open_retry_scheduled:false,model_send_attempts:1,
    reason:"usage_limit",history_resumed:true,group_switch_offered:true,private:"sensitive",...extra})
  const retry=row(1,"retry",{recovery_mode:"group_switch"})
  const logs=[retry,retry,row(1,"complete",{reason:undefined,model_send_attempts:2}),
    row(2,"failure"),row(3,"retry",{recovery_mode:"group_switch",history_resumed:false}),
    row(4,"failure",{started_at_ms:101000})]
  const report=await streamHealth([],logs,100000,101000)
  assert.deepEqual(report.usage_limits,{requests:3,resumed:2,offered:3,switch_scheduled:2,recovered:1,failed:1,unconfirmed:1})
  assert.doesNotMatch(JSON.stringify(report),/sensitive|cr_|chatcmpl/)
})
