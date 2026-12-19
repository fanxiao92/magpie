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
