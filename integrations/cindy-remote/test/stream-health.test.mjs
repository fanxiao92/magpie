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
