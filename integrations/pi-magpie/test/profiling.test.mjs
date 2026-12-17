import test from "node:test"
import assert from "node:assert/strict"
import { createMagpieProvider } from "../src/provider.js"

const privateDetail = "private key prompt tool arguments and response headers"
const diagnostic = "cr_11111111-2222-4333-8444-555555555555"
const message = { responseId: "chatcmpl-" + diagnostic, stopReason: "stop", content: [{ type: "text", text: privateDetail }] }
function fixture({ log, failFetch = false, model = "cindy-remote/fixture/pi/model" } = {}) {
  const logs = [], calls = [], events = [
    { type: "text_delta", delta: privateDetail, partial: message }, { type: "done", message },
  ]
  const response = new Response("private response body", { headers: { "private-header": privateDetail } })
  const fetchError = new Error(privateDetail)
  const options = { apiKey: privateDetail, headers: { Authorization: privateDetail },
    onPayload: () => undefined, onResponse: () => undefined,
    fetch: async () => { if (failFetch) throw fetchError; return response } }
  const native = given => ({ result: async () => message, async *[Symbol.asyncIterator]() {
    const returned = await given.fetch("https://private.invalid/secret", { headers: options.headers, body: privateDetail })
    assert.equal(returned, response)
    yield* events
  } })
  const streams = { streamSimple: (_model, _context, given) => { calls.push(given); return native(given) } }
  const api = createMagpieProvider({ streams, profileLog: log || (record => logs.push(record)),
    getTurnStartedAt: () => performance.now() - 5 })
  const context = { messages: [{ role: "user", content: privateDetail }], tools: [{ name: privateDetail }] }
  const stream = api.provider.streamSimple({ id: model, magpie: { tools: true } }, context, options)
  return { stream, logs, calls, events, options, fetchError }
}

test("profiling observes native fetch and event timings without changing payloads, callbacks or answers", async () => {
  const f = fixture(), observed = []
  for await (const event of f.stream) observed.push(event)
  assert.deepEqual(observed, f.events)
  assert.equal(await f.stream.result(), message)
  assert.equal(f.calls[0].apiKey, f.options.apiKey)
  assert.equal(f.calls[0].headers, f.options.headers)
  assert.equal(f.calls[0].onPayload, f.options.onPayload)
  assert.equal(f.calls[0].onResponse, f.options.onResponse)
  const complete = f.logs.find(row => row.event === "complete")
  assert.ok(complete, "profiling must emit a completion timing record")
  assert.equal(complete.diagnostic_id, diagnostic)
  assert.equal(complete.http_requests, 1)
  assert.equal(complete.http[0].status, 200)
  assert.ok(complete.http[0].headers_ms >= complete.http[0].start_ms)
  assert.ok(complete.first_content_ms >= 0)
  assert.ok(complete.pi_prepare_ms >= 0)
  assert.equal(f.logs.length, 2)
  assert.equal(JSON.stringify(f.logs).includes(privateDetail), false)
  assert.equal(JSON.stringify(f.logs).includes("private.invalid"), false)
})

test("result-only SDK consumers keep the original message and emit one completion record", async () => {
  const f = fixture()
  assert.equal(await f.stream.result(), message)
  assert.equal(await f.stream.result(), message)
  assert.equal(f.logs.filter(row => row.event === "complete").length, 1)
  assert.equal(f.logs.at(-1).diagnostic_id, diagnostic)
})

test("profiling sink failures do not change generation or schedule another request", async () => {
  const f = fixture({ log: () => { throw new Error(privateDetail) } })
  const observed = []
  for await (const event of f.stream) observed.push(event)
  assert.deepEqual(observed, f.events)
  assert.equal(f.calls.length, 1)
})

test("transport failures retain their identity and are logged without raw error text", async () => {
  const f = fixture({ failFetch: true })
  await assert.rejects(async () => { for await (const _ of f.stream) {} }, error => error === f.fetchError)
  assert.equal(f.logs.at(-1).event, "failure")
  assert.equal(f.logs.at(-1).http_requests, 1)
  assert.equal(JSON.stringify(f.logs).includes(privateDetail), false)
})

test("other gateway providers retain their original native options without profiling", async () => {
  const f = fixture({ model: "another/model" })
  for await (const _ of f.stream) {}
  assert.equal(f.calls[0], f.options)
  assert.equal(f.logs.length, 0)
})
