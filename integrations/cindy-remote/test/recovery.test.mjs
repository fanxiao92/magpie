import test from "node:test"
import assert from "node:assert/strict"
import { chatResponse } from "../src/chat.js"
import { askCindyShare } from "../src/core/cindy-agent.js"
import { createDiagnostics, diagnosticError } from "../src/diagnostics.js"

const token = "private_switch_token_0123456789abcdef"
const route = { model: "native-model", agentKind: "pi", efforts: ["high", "max"], defaultEffort: "high" }
const body = { model: "fixture/pi/native-model", messages: [{ role: "user", content: "fixture prompt" }], reasoning_effort: "max" }
const done = { type: "done", data: { result: "OK" } }
function fixture(stream, extra = {}) {
  let attempts = 0
  const logs = [], waits = [], seen = []
  const diagnostic = createDiagnostics({ write: line => logs.push(JSON.parse(line.replace(/^\[cindy-remote\] /, ""))) })
  const backend = { recovery: { maxAttempts: 3, random: () => 0, wait: async ms => { waits.push(ms) } },
    async *stream(given, request, signal, d, recovery) {
      seen.push({ given, request, recovery }); attempts++
      yield* stream({ attempt: attempts, request, signal, diagnostic: d, recovery })
    }, ...extra }
  return { logs, waits, seen, get attempts() { return attempts },
    ask: (options = {}, signal) => chatResponse({ ...body, ...options }, route, backend, signal, diagnostic) }
}

test("a connection failure before send retries without changing model or thinking", async () => {
  const f = fixture(async function* ({ attempt }) {
    if (attempt === 1) throw Object.assign(new Error("private network details"), { code: "INVOKE_TIMEOUT" })
    yield done
  })
  const response = await f.ask()
  assert.equal(response.status, 200)
  assert.equal((await response.json()).choices[0].message.content, "OK")
  assert.equal(f.attempts, 2)
  assert.equal(f.seen[0].request.effort, "max")
  assert.equal(f.seen[1].given.model, "native-model")
  assert.equal(f.seen[1].request.effort, "max")
  assert.deepEqual(f.waits, [5000])
  assert.equal(f.logs.find(r => r.event === "retry").recovery_mode, "reconnect")
  assert.equal(f.logs.at(-1).connection_retries,1)
  assert.equal(f.logs.at(-1).replayed,false)
})

function protocol(attempt, opens, operations, options = {}) {
  let runId, callId, cursor = 0, polls = 0
  return { async invoke(_channel, [op]) {
    operations.push(`${op.op === "call" ? op.method : op.op}:${attempt}`)
    if (op.op === "caps") return { version: 1, agents: [{ kind: "pi", available: true }], virtualWorkspace: true,
      localApplication: true, maxRuns: 1, uploadChunkBytes: 524288, maxPayloadBytes: 67108864 }
    if (op.op === "open") { runId = op.runId; opens.push(op); return {} }
    if (op.op === "call") { callId = op.callId; return {} }
    if (op.op === "poll") {
      let items
      if (polls++ === 0) items = [{ t: "started", handle: {} }]
      else if (attempt === 1 || options.alwaysFail) items = [
        { t: "state", state: { providerGroupSwitch: options.token ?? token } },
        { t: "event", event: { type: "error", data: { message: "private remote error", code: "INTERNAL", isTerminal: true } } },
      ]
      else items = [{ t: "result", callId, ok: true }, { t: "event", event: done }]
      const data = Buffer.from(items.map(item => JSON.stringify(item) + "\n").join("")), from = cursor
      cursor += data.length
      return { runs: [{ runId, from, cursor, data: data.toString("base64") }] }
    }
    return {}
  } }
}

test("Cindy group handoff carries its private offer on the same task with fresh runs", async () => {
  const opens = [], operations = []
  const f = fixture(async function* ({ attempt, request, signal, diagnostic, recovery }) {
    yield* askCindyShare(protocol(attempt, opens, operations), { providerId: "private-provider", model: route.model,
      ...request, signal, diagnostics: diagnostic, recovery })
  })
  const response = await f.ask()
  assert.equal(response.status, 200)
  assert.equal((await response.json()).choices[0].message.content, "OK")
  assert.equal(opens.length, 2)
  assert.notEqual(opens[0].runId, opens[1].runId)
  assert.equal(opens[0].payload.json.sessionId, opens[1].payload.json.sessionId)
  assert.equal(opens[0].payload.json.acceptsGroupSwitch, true)
  assert.equal(opens[0].payload.json.groupSwitchToken, undefined)
  assert.equal(opens[1].payload.json.groupSwitchToken, token)
  for (const op of opens) { assert.equal(op.payload.json.options.model, "native-model"); assert.equal(op.payload.json.options.effort, "max") }
  assert.ok(operations.indexOf("close:1") < operations.indexOf("open:2"))
  assert.equal(f.logs.find(r => r.event === "retry").recovery_mode, "group_switch")
  assert.equal(f.logs.find(r => r.event === "retry").group_switch_offered, true)
  assert.equal(f.logs.at(-1).group_switch_requested, true)
  assert.equal(JSON.stringify(f.logs).includes(token), false)
  assert.equal(JSON.stringify(f.logs).includes("private remote error"), false)
})

test("a terminal remote model error with a known transient status can retry before output", async () => {
  const f = fixture(async function* ({ attempt, recovery }) {
    if (recovery) recovery.sendDispatched = true
    if (attempt === 1) throw diagnosticError("remote_model_error", { status: 503 })
    yield done
  })
  const response = await f.ask()
  assert.equal(response.status, 200)
  assert.equal(f.attempts, 2)
})

for (const [reason, cause] of [["remote_model_error", {}], ["payload_too_large", {}], ["authorization_revoked", {}], ["request_invalid", {}], ["protocol_invalid", {}], ["timeout", {}]]) {
  test(`${reason} after send without an authorized recovery offer is not blindly replayed`, async () => {
    const f = fixture(async function* ({ recovery }) {
      if (recovery) recovery.sendDispatched = true
      throw diagnosticError(reason, cause)
    })
    const response = await f.ask()
    assert.equal(response.status, 409)
    assert.equal(f.attempts, 1)
    assert.equal(f.waits.length, 0)
  })
}

test("failed group attempts stop at the fixed budget and report actual recovery", async () => {
  const opens = [], operations = []
  const f = fixture(async function* ({ attempt, request, signal, diagnostic, recovery }) {
    yield* askCindyShare(protocol(attempt, opens, operations, { alwaysFail: true }), { providerId: "private", model: route.model,
      ...request, signal, diagnostics: diagnostic, recovery })
  })
  const response = await f.ask(), text = await response.text()
  assert.equal(response.status, 409)
  assert.equal(f.attempts, 3)
  assert.deepEqual(f.waits, [5000, 10000])
  assert.equal(text.includes("No replay was attempted"), false)
  assert.equal(f.logs.at(-1).retry_count, 2)
  assert.equal(f.logs.at(-1).replayed, true)
  assert.equal(f.logs.at(-1).model_send_attempts,3)
  assert.equal(text.includes(token), false)
})

test("SSE retry before any output emits one successful answer and no failed-attempt frames", async () => {
  const f = fixture(async function* ({ attempt }) {
    if (attempt === 1) throw Object.assign(new Error("private"), { code: "NOT_CONNECTED" })
    yield done
  })
  const response = await f.ask({ stream: true }), text = await response.text()
  assert.equal(response.status, 200)
  assert.equal(f.attempts, 2)
  assert.equal(text.includes('"error"'), false)
  assert.equal(text.split("[DONE]").length - 1, 1)
})

for (const stream of [false, true]) test(`partial ${stream ? "SSE" : "JSON"} answers are not mixed with a second attempt`, async () => {
  const f = fixture(async function* ({ recovery }) {
    if (recovery) recovery.groupSwitchToken = token
    yield { type: "text", data: { text: "partial answer" } }
    throw diagnosticError("remote_model_error")
  })
  const response = await f.ask({ stream }), text = await response.text()
  assert.equal(f.attempts, 1)
  if (stream) { assert.equal(text.includes("[DONE]"), false); assert.match(text, /remote_turn_incomplete/) }
  else assert.equal(response.status, 409)
})

test("client tool handoff is returned once and is never included in a recovery replay", async () => {
  const f = fixture(async function* () {
    yield { type: "client-tool-call", data: { id: "call_one", name: "read", arguments: { path: "fixture" } } }
    throw diagnosticError("remote_model_error")
  })
  const response = await f.ask({ tools: [{ type: "function", function: { name: "read", parameters: { type: "object" } } }] })
  assert.equal((await response.json()).choices[0].finish_reason, "tool_calls")
  assert.equal(f.attempts, 1)
})

test("cancellation during recovery backoff prevents the next remote run", async () => {
  const ctl = new AbortController()
  const f = fixture(async function* () { throw Object.assign(new Error("private"), { code: "INVOKE_TIMEOUT" }) },
    { recovery: { maxAttempts: 3, wait: async () => { ctl.abort(); ctl.signal.throwIfAborted() } } })
  const response = await f.ask({}, ctl.signal)
  assert.equal(response.status, 409)
  assert.equal(f.attempts, 1)
  assert.equal(f.logs.at(-1).reason, "cancelled")
})

test("an invalid group-switch token is not forwarded or treated as authority", async () => {
  const opens = [], operations = []
  const f = fixture(async function* ({ attempt, request, signal, diagnostic, recovery }) {
    yield* askCindyShare(protocol(attempt, opens, operations, { token: "invalid token with spaces" }), {
      providerId: "private", model: route.model, ...request, signal, diagnostics: diagnostic, recovery })
  })
  const response = await f.ask()
  assert.equal(response.status, 409)
  assert.equal(opens.length, 1)
})

test("a transport retry during handoff retains the owner's exclusions instead of starting over", async () => {
  const opens = [], operations = [], handed = []
  const f = fixture(async function* ({ attempt, request, signal, diagnostic, recovery }) {
    if (attempt === 2) {
      handed.push(recovery?.groupSwitchToken)
      throw Object.assign(new Error("private"), { code: "NOT_CONNECTED" })
    }
    if (attempt === 3) handed.push(recovery?.groupSwitchToken)
    yield* askCindyShare(protocol(attempt, opens, operations), { providerId: "private", model: route.model,
      ...request, signal, diagnostics: diagnostic, recovery })
  })
  const response = await f.ask()
  assert.equal(response.status, 200)
  assert.equal(f.attempts, 3)
  assert.deepEqual(handed, [token, token])
  assert.equal(opens[1].payload.json.groupSwitchToken, token)
})

test("a disabled recovery budget sends once and a larger budget is capped at four", async () => {
  for (const [budget, expected] of [[1, 1], [100, 4]]) {
    const f = fixture(async function* () { throw Object.assign(new Error("private"), { code: "NOT_CONNECTED" }) },
      { recovery: { maxAttempts: budget, wait: async () => {} } })
    const response = await f.ask()
    assert.equal(response.status, 409)
    assert.equal(f.attempts, expected)
  }
})
