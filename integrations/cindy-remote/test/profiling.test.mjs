import test from "node:test"
import assert from "node:assert/strict"
import { createDiagnostics } from "../src/diagnostics.js"
import { chatResponse } from "../src/chat.js"

test("profiling retains all stage and RPC totals when the recent-operation ring rolls over", () => {
  let now = 0
  const lines = []
  const d = createDiagnostics({ now: () => now, wallNow: () => 1700000000000,
    write: line => lines.push(JSON.parse(line.replace(/^\[cindy-remote\] /, ""))) })
  now = 10; d.stage("opening"); d.operation("caps", 5, 30000, true)
  for (let i = 0; i < 12; i++) d.operation("poll", 20, 60000, i !== 11)
  now = 40; d.stage("waiting_completion")
  now = 60; const row = d.complete()
  assert.equal(row.started_at_ms, 1700000000000)
  assert.ok(row.stage_ms, "profiling must publish stage durations")
  assert.equal(row.stage_ms.accepted, 10)
  assert.equal(row.stage_ms.opening, 30)
  assert.equal(row.stage_ms.waiting_completion, 20)
  assert.deepEqual(row.rpc_totals.poll, { count: 12, ms: 240, max_ms: 20, failures: 1 })
  assert.equal(row.rpc_totals.caps.count, 1)
  assert.equal(row.operations.length, 8)
  assert.equal(lines.length, 2)
})

test("successful response IDs correlate with server diagnostics and time first delivered content", async () => {
  let now = 0
  const logs = []
  const d = createDiagnostics({ now: () => now, write: line => logs.push(JSON.parse(line.replace(/^\[cindy-remote\] /, ""))) })
  const backend = { async *stream() {
    d.stage("waiting_completion")
    now = 20; yield { type: "text", data: { text: "private answer" } }
    now = 45; yield { type: "done", data: { result: "private answer" } }
  } }
  const response = await chatResponse({ model: "fixture", messages: [{ role: "user", content: "private prompt" }] }, { model: "fixture" }, backend, undefined, d)
  const body = await response.json(), row = logs.at(-1)
  assert.equal(body.id, "chatcmpl-" + logs[0].diagnostic_id)
  assert.equal(row.first_content_ms, 20)
  assert.equal(row.elapsed_ms, 45)
  assert.equal(row.stage_ms.waiting_completion, 45)
  assert.equal(JSON.stringify(logs).includes("private answer"), false)
  assert.equal(JSON.stringify(logs).includes("private prompt"), false)
})

test("recovery waits are attributed separately from connection and generation", async () => {
  let now = 0, attempt = 0
  const logs = []
  const d = createDiagnostics({ now: () => now, write: line => logs.push(JSON.parse(line.replace(/^\[cindy-remote\] /, ""))) })
  const backend = { recovery: { random: () => 0, wait: async ms => { now += ms } }, async *stream() {
    d.stage("capabilities")
    if (++attempt === 1) throw Object.assign(new Error("private network information"), { code: "NOT_CONNECTED" })
    yield { type: "done", data: { result: "OK" } }
  } }
  const response = await chatResponse({ model: "fixture", messages: [{ role: "user", content: "hello" }] }, { model: "fixture" }, backend, undefined, d)
  assert.equal(response.status, 200)
  assert.equal(logs.at(-1).stage_ms.retry_wait, 5000)
  assert.equal(logs.at(-1).elapsed_ms, 5000)
  assert.equal(logs.at(-1).retry_count, 1)
  assert.equal(JSON.stringify(logs).includes("private network information"), false)
})
