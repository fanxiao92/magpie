import test from "node:test"
import assert from "node:assert/strict"
import { chatResponse } from "../src/chat.js"
import { askCindyShare } from "../src/core/cindy-agent.js"
import { classifyFailure, createDiagnostics } from "../src/diagnostics.js"

const privateDetail = "private transport prompt and token never disclosed"
const route = { model: "fixture-model", agentKind: "pi", efforts: ["max"], defaultEffort: "max" }
const body = { model: "fixture/pi/model", messages: [{ role: "user", content: privateDetail }], reasoning_effort: "max" }
function fixture(options = {}) {
  const { operation = "send", failures = 1 } = options
  const inFlight = Object.hasOwn(options, "inFlight") ? options.inFlight : false
  const logs = [], waits = [], opens = [], operations = []
  let attempts = 0
  const diagnostic = createDiagnostics({ write: line => logs.push(JSON.parse(line.replace(/^\[cindy-remote\] /, ""))) })
  const backend = { recovery: { random: () => 0, wait: async ms => waits.push(ms) },
    async *stream(given, request, signal, diagnostics, recovery) {
      const attempt = ++attempts
      let runId, callId, cursor = 0, polls = 0
      const connection = { async invoke(_channel, [op]) {
        const method = op.op === "call" ? op.method : op.op
        operations.push(`${method}:${attempt}`)
        if (method === operation && attempt <= failures) throw Object.assign(new Error(privateDetail), {
          code: "BACKPRESSURE", ...(inFlight === undefined ? {} : { inFlight }),
        })
        if (op.op === "caps") return { version: 1, agents: [{ kind: "pi", available: true }], virtualWorkspace: true,
          localApplication: true, maxRuns: 1, uploadChunkBytes: 524288, maxPayloadBytes: 67108864 }
        if (op.op === "open") { runId = op.runId; opens.push(op); return {} }
        if (method === "send") { callId = op.callId; return {} }
        if (op.op === "poll") {
          // A poll failure is deliberately after a successful send, so its own
          // unsent receipt must not authorize replaying the already-sent turn.
          const items = polls++ === 0 ? [{ t: "started", handle: {} }] : [
            { t: "result", callId, ok: true }, { t: "event", event: { type: "done", data: { result: "OK" } } },
          ]
          const data = Buffer.from(items.map(item => JSON.stringify(item) + "\n").join("")), from = cursor
          cursor += data.length
          return { runs: [{ runId, from, cursor, data: data.toString("base64") }] }
        }
        return {}
      } }
      // Gate failure to the second poll when testing post-send congestion.
      if (operation === "poll") {
        const invoke = connection.invoke.bind(connection)
        let pollCount = 0
        connection.invoke = async (channel, args, timeout) => {
          if (args[0].op === "poll" && pollCount++ === 0) {
            const data = Buffer.from(JSON.stringify({ t: "started", handle: {} }) + "\n")
            cursor += data.length
            return { runs: [{ runId, from: 0, cursor, data: data.toString("base64") }] }
          }
          return invoke(channel, args, timeout)
        }
      }
      yield* askCindyShare(connection, { providerId: "fixture-provider", model: given.model,
        ...request, signal, diagnostics, recovery })
    } }
  return { logs, waits, opens, operations, get attempts() { return attempts },
    ask: stream => chatResponse({ ...body, stream }, route, backend, undefined, diagnostic) }
}

for (const stream of [false, true]) test(`an explicitly unsent send reconnects safely for ${stream ? "SSE" : "JSON"}`, async () => {
  const f = fixture()
  const response = await f.ask(stream), text = await response.text()
  assert.equal(response.status, 200)
  assert.equal(f.attempts, 2)
  assert.deepEqual(f.waits, [5000])
  assert.match(text, /OK/)
  assert.equal(text.includes("remote_turn_incomplete"), false)
  if (stream) assert.equal(text.split("[DONE]").length - 1, 1)
  assert.equal(f.opens.length, 2)
  assert.notEqual(f.opens[0].runId, f.opens[1].runId)
  assert.equal(f.opens[0].payload.json.sessionId, f.opens[1].payload.json.sessionId)
  for (const open of f.opens) {
    assert.equal(open.payload.json.options.model, "fixture-model")
    assert.equal(open.payload.json.options.effort, "max")
    assert.equal(open.payload.json.options.thinkingEnabled, true)
  }
  assert.ok(f.operations.indexOf("close:1") < f.operations.indexOf("open:2"))
  const retry = f.logs.find(line => line.event === "retry")
  assert.equal(retry.reason, "transport_busy")
  assert.equal(retry.failed_rpc_in_flight, false)
  assert.equal(retry.send_attempted, true)
  assert.equal(retry.send_dispatched, false)
  assert.equal(retry.recovery_mode, "reconnect")
  assert.equal(JSON.stringify(f.logs).includes(privateDetail), false)
})

test("congestion before send can reconnect without claiming a send receipt", async () => {
  const f = fixture({ operation: "caps", inFlight: undefined })
  const response = await f.ask(false)
  assert.equal(response.status, 200)
  assert.equal(f.attempts, 2)
  const retry = f.logs.find(line => line.event === "retry")
  assert.equal(retry.reason, "transport_busy")
  assert.equal(retry.send_dispatched, false)
  assert.equal(retry.failed_rpc_in_flight, undefined)
})

for (const inFlight of [true, undefined, "false"]) test(`a send with ${String(inFlight)} delivery status is not replayed`, async () => {
  const f = fixture({ inFlight })
  const response = await f.ask(false), value = await response.json()
  assert.equal(response.status, 409)
  assert.equal(f.attempts, 1)
  assert.deepEqual(f.waits, [])
  assert.equal(value.error.reason, "transport_busy")
  assert.equal(value.error.stage, "sending")
  assert.equal(f.logs.at(-1).failed_rpc_in_flight, typeof inFlight === "boolean" ? inFlight : undefined)
  assert.equal(f.logs.at(-1).send_dispatched, true)
  assert.equal(JSON.stringify(f.logs).includes(privateDetail), false)
})

test("an unsent poll does not authorize replay of a successfully sent turn", async () => {
  const f = fixture({ operation: "poll" })
  const response = await f.ask(false), value = await response.json()
  assert.equal(response.status, 409)
  assert.equal(f.attempts, 1)
  assert.equal(value.error.reason, "transport_busy")
  assert.equal(value.error.stage, "waiting_completion")
  assert.equal(f.logs.at(-1).failed_rpc_in_flight, false)
  assert.equal(f.logs.at(-1).send_acknowledged, true)
  assert.equal(f.logs.at(-1).send_dispatched, true)
})

test("persistent proven-unsent congestion stops after four attempts", async () => {
  const f = fixture({ failures: 10 })
  const response = await f.ask(false), value = await response.json()
  assert.equal(response.status, 409)
  assert.equal(value.error.reason, "transport_busy")
  assert.equal(f.attempts, 4)
  assert.deepEqual(f.waits, [5000, 10000, 30000])
  assert.equal(f.logs.filter(line => line.event === "retry").length, 3)
  assert.equal(f.logs.at(-1).retry_count, 3)
  assert.equal(f.logs.at(-1).send_dispatched, false)
  assert.equal(f.logs.at(-1).failed_rpc_in_flight, false)
})

test("only a boolean transport receipt is exposed and raw errors stay private", () => {
  assert.deepEqual(classifyFailure(new Error(privateDetail, { cause: Object.assign(new Error(privateDetail), {
    code: "BACKPRESSURE", inFlight: false,
  }) }), false), { reason: "transport_busy", source_code: "BACKPRESSURE", failed_rpc_in_flight: false })
  assert.deepEqual(classifyFailure(Object.assign(new Error(privateDetail), { code: "BACKPRESSURE", inFlight: privateDetail }), false), {
    reason: "transport_busy", source_code: "BACKPRESSURE",
  })
})

for (const stream of [false, true]) test(`partial ${stream ? "SSE" : "JSON"} output stops congestion recovery`, async () => {
  let attempts = 0
  const backend = { recovery: { maxAttempts: 3, wait: async () => {} }, async *stream() {
    attempts++
    yield { type: "text", data: { text: "visible partial answer" } }
    throw Object.assign(new Error(privateDetail), { code: "BACKPRESSURE", inFlight: false })
  } }
  const response = await chatResponse({ ...body, stream }, route, backend)
  const text = await response.text()
  assert.equal(attempts, 1)
  if (stream) {
    assert.equal(text.includes("[DONE]"), false)
    assert.match(text, /remote_turn_incomplete/)
  } else assert.equal(response.status, 409)
})
