import test from "node:test"
import assert from "node:assert/strict"
import { createPlugin } from "../src/plugin.js"
import { createDiagnostics, diagnosticError as modelFailure } from "../src/diagnostics.js"
import { askCindyShare } from "../src/core/cindy-agent.js"

const secret = "private-token-and-prompt-must-never-be-logged"
const route = { id: "fixture/pi/model", legacyId: "private-share/model", model: "model", agentKind: "pi", shareId: "private-share" }
function fixture(stream, options = {}) {
  const lines = [], calls = []
  const backend = { metadata: { profile: secret, sourceDeviceId: secret, accountKey: secret },
    authorize: async () => {}, catalog: options.catalog || (async () => [route]),
    async *stream(...args) { calls.push(args); yield* stream(...args) }, close() {} }
  const plugin = createPlugin({ directory: secret }, {}, { createBackend: async () => backend,
    diagnosticLog: options.log || (line => lines.push(JSON.parse(line.replace(/^\[cindy-remote\] /, "")))) })
  let auth
  return { lines, calls, async ask(body = {}, signal) {
    const adopted = await plugin.auth.methods[0].authorize()
    auth = { type: "api", key: adopted.key, metadata: adopted.metadata }
    const { fetch } = await plugin.auth.loader(async () => auth)
    return fetch("https://cindy-remote.invalid/v1/chat/completions", { method: "POST", signal,
      body: JSON.stringify({ model: route.id, messages: [{ role: "user", content: secret }], ...body }) })
  } }
}
function safe(f, body) {
  assert.equal(JSON.stringify(f.lines).includes(secret), false)
  assert.equal(body.includes(secret), false)
}

test("transport failure exposes a correlated safe reason and stage, without replay or raw errors", async () => {
  const f = fixture(async function* (_route, _request, _signal, diagnostic) {
    diagnostic?.stage("opening")
    throw Object.assign(new Error(secret), { code: "INVOKE_TIMEOUT" })
  })
  const response = await f.ask(), body = await response.text(), value = JSON.parse(body)
  assert.equal(response.status, 409)
  assert.equal(value.error.code, "remote_turn_incomplete")
  assert.match(value.error.message, /diagnostic_id=cr_[a-f0-9-]+/)
  assert.equal(value.error.reason, "timeout")
  assert.equal(value.error.stage, "opening")
  const failure = f.lines.find(line => line.event === "failure")
  assert.equal(failure.diagnostic_id, value.error.diagnostic_id)
  assert.equal(failure.reason, "timeout")
  assert.equal(failure.replayed, false)
  assert.equal(f.calls.length, 1)
  safe(f, body)
})

test("HTTP authentication errors are classified without exposing an upstream message or stack", async () => {
  const f = fixture(async function* (_r, _q, _s, diagnostic) {
    diagnostic?.stage("authorization")
    throw Object.assign(new Error(secret), { status: 401, code: secret, stack: secret })
  })
  const response = await f.ask(), body = await response.text()
  assert.equal(response.status, 401)
  assert.equal(JSON.parse(body).error.reason, "authentication_failed")
  safe(f, body)
})

test("invalid input is diagnosed before backend inference and does not log message content", async () => {
  const f = fixture(async function* () { throw new Error("Must not infer") })
  const response = await f.ask({ messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: secret } }] }] })
  const body = await response.text(), value = JSON.parse(body)
  assert.equal(response.status, 400)
  assert.equal(value.error.stage, "validation")
  assert.equal(value.error.reason, "request_invalid")
  assert.equal(f.calls.length, 0)
  safe(f, body)
})

test("catalog failures have a request diagnostic even before stream creation", async () => {
  const f = fixture(async function* () {}, { catalog: async () => { throw Object.assign(new Error(secret), { code: "DEVICE_OFFLINE" }) } })
  const response = await f.ask(), body = await response.text()
  assert.equal(JSON.parse(body).error.stage, "catalog_lookup")
  assert.equal(JSON.parse(body).error.reason, "connection_lost")
  assert.equal(f.calls.length, 0)
  safe(f, body)
})

test("renewal HTTP status is diagnostic metadata and preserves the existing incomplete-turn status", async () => {
  const f = fixture(async function* (_r, _q, _s, diagnostic) {
    diagnostic?.stage("authorization")
    throw Object.assign(new Error(secret), { upstreamStatus: 401 })
  })
  const response = await f.ask(), body = await response.text()
  assert.equal(response.status, 409)
  assert.equal(JSON.parse(body).error.reason, "authentication_failed")
  assert.equal(f.lines.at(-1).upstream_status, 401)
  safe(f, body)
})

test("SSE failures retain the diagnostic and never emit a successful terminal frame", async () => {
  const f = fixture(async function* (_r, _q, _s, diagnostic) {
    diagnostic?.stage("waiting_completion")
    yield { type: "text", data: { text: "visible partial answer" } }
    throw Object.assign(new Error(secret), { code: "NOT_CONNECTED" })
  })
  const response = await f.ask({ stream: true }), body = await response.text()
  const error = body.split("\n").filter(line => line.startsWith("data: ")).map(line => JSON.parse(line.slice(6))).find(value => value.error).error
  assert.equal(response.status, 200)
  assert.equal(error.reason, "connection_lost")
  assert.equal(f.lines.at(-1).stream_outcome, "failure")
  assert.equal(f.lines.at(-1).stream_http_status, 200)
  assert.equal(error.stage, "waiting_completion")
  assert.match(error.diagnostic_id, /^cr_/)
  assert.equal(body.includes("[DONE]"), false)
  assert.equal(body.includes('"finish_reason":"stop"'), false)
  assert.equal(f.lines.filter(line => line.event === "failure").length, 1)
  assert.equal(JSON.stringify(f.lines).includes("visible partial answer"), false)
  safe(f, body)
})

test("a stream that silently ends is diagnosed as missing completion", async () => {
  const f = fixture(async function* (_r, _q, _s, diagnostic) {
    diagnostic?.stage("waiting_completion")
    yield { type: "text", data: { text: "partial" } }
  })
  const response = await f.ask(), body = await response.text()
  assert.equal(JSON.parse(body).error.reason, "missing_completion")
  assert.equal(f.calls.length, 1)
  safe(f, body)
})

test("caller cancellation emits one safe terminal diagnostic and releases the generator", async () => {
  let released = false
  const f = fixture(async function* (_r, _q, _s, diagnostic) {
    diagnostic?.stage("waiting_completion")
    try { yield { type: "text", data: { text: "partial" } }; yield { type: "done", data: {} } }
    finally { released = true }
  })
  const response = await f.ask({ stream: true }), reader = response.body.getReader()
  await reader.read()
  await reader.cancel()
  assert.equal(released, true)
  assert.equal(f.lines.filter(line => line.event === "failure").length, 1)
  assert.equal(f.lines.at(-1).reason, "cancelled")
  assert.equal(f.lines.at(-1).stream_outcome, "cancelled")
})

test("diagnostic sink failure cannot change inference outcome or trigger a replay", async () => {
  const f = fixture(async function* () { yield { type: "done", data: { result: "OK" } } }, { log: () => { throw new Error(secret) } })
  const response = await f.ask()
  assert.equal(response.status, 200)
  assert.equal((await response.json()).choices[0].message.content, "OK")
  assert.equal(f.calls.length, 1)
})

test("unknown errors and error codes remain unknown without leaking private fields", async () => {
  const f = fixture(async function* () { throw Object.assign(new Error(secret), { code: secret, token: secret, details: secret }) })
  const response = await f.ask(), body = await response.text()
  assert.equal(JSON.parse(body).error.reason, "unknown")
  safe(f, body)
})

test("successful answers and tool arguments remain outside diagnostic logs", async () => {
  for (const tools of [false, true]) {
    const f = fixture(async function* () {
      if (tools) yield { type: "client-tool-call", data: { id: "call_fixture", name: "read", arguments: { path: secret } } }
      else yield { type: "done", data: { result: secret } }
    })
    const response = await f.ask(tools ? { tools: [{ type: "function", function: { name: "read", description: secret, parameters: { type: "object" } } }] } : {})
    assert.equal(response.status, 200)
    assert.equal((await response.text()).includes(secret), true)
    assert.equal(JSON.stringify(f.lines).includes(secret), false)
    assert.equal(f.lines.at(-1).event, "complete")
    assert.equal(f.lines.at(-1)[tools ? "tool_handoff" : "terminal_seen"], true)
  }
})

test("long polling keeps diagnostic records bounded without emitting a line per poll", async () => {
  const f = fixture(async function* (_r, _q, _s, diagnostic) {
    for (let i = 0; i < 1000; i++) {
      diagnostic?.stage(i % 2 ? "waiting_completion" : "sending")
      diagnostic?.operation("poll", 10, 60000, true)
      diagnostic?.mark({ token: secret, prompt: secret })
    }
    yield { type: "done", data: { result: "OK" } }
  })
  const response = await f.ask()
  assert.equal(response.status, 200)
  const record = f.lines.at(-1)
  assert.equal(record.poll_count, 1000)
  assert.ok(record.operations.length <= 8)
  assert.ok(record.stages.length <= 16)
  assert.equal(f.lines.length, 2)
  assert.ok(JSON.stringify(record).length < 6000)
  assert.equal(JSON.stringify(f.lines).includes(secret), false)
})

function protocolFailure(kind) {
  const operations = []
  let runId, polls = 0
  const connection = { async invoke(_channel, [op]) {
    operations.push(op.op)
    if (op.op === "caps") return { version: 1, agents: [{ kind: "pi", available: true }], virtualWorkspace: true,
      localApplication: true, maxRuns: 1, uploadChunkBytes: 524288, maxPayloadBytes: 67108864 }
    if (op.op === "open") { runId = op.runId; return {} }
    if (op.op === "call" && kind === "send_timeout") throw Object.assign(new Error(secret), { code: "INVOKE_TIMEOUT" })
    if (op.op === "poll") {
      if (kind === "timeout") throw Object.assign(new Error(secret), { code: "INVOKE_TIMEOUT" })
      if (kind === "missing") return { runs: [{ runId, from: 0, cursor: 0, data: "", missing: true }] }
      const item = ["send_timeout", "model_error"].includes(kind) ? polls++ === 0 ? { t: "started", handle: {} } :
        { t: "event", event: { type: "error", data: { code: "INTERNAL", message: secret, isTerminal: true } } } :
        kind === "start" ? { t: "start-failed", error: { code: "INTERNAL", message: secret } } :
        { t: "closed", reason: secret, error: { code: "INTERNAL", message: secret } }
      const data = Buffer.from(JSON.stringify(item) + "\n")
      const from = op.runs[0].cursor
      return { runs: [{ runId, from, cursor: from + data.length, data: data.toString("base64") }] }
    }
    return {}
  } }
  return { connection, operations }
}

for (const [kind, reason, stage, operation] of [["send_timeout", "timeout", "sending", "send"], ["model_error", "remote_model_error", "waiting_completion", "poll"]]) {
  test(`${kind} distinguishes dispatched sends from completed model turns`, async () => {
    const remote = protocolFailure(kind)
    const f = fixture(async function* (_r, request, signal, diagnostic) {
      yield* askCindyShare(remote.connection, { providerId: secret, model: "model", ...request, signal, diagnostics: diagnostic,
        pollRecovery: { wait: async () => {}, random: () => 0 } })
    })
    const response = await f.ask(), body = await response.text()
    assert.equal(JSON.parse(body).error.reason, reason)
    const record = f.lines.at(-1)
    assert.equal(record.stage, stage)
    assert.equal(record.last_operation, operation)
    assert.match(record.run_ref,/^[0-9a-f]{24}$/)
    assert.equal(record.remote_error_class,kind === "model_error" ? "unknown" : undefined)
    assert.ok(!body.includes(record.run_ref))
    assert.equal(record.send_dispatched, true)
    assert.equal(record.terminal_seen, false)
    assert.equal(remote.operations.filter(op => op === "call").length, 1)
    safe(f, body)
  })
}

for (const [kind, expected] of [["timeout", "timeout"], ["missing", "session_missing"], ["start", "remote_start_failed"], ["closed", "session_closed"]]) {
  test(`remote protocol ${kind} records the failed operation before cleanup`, async () => {
    const remote = protocolFailure(kind)
    const f = fixture(async function* (_r, request, signal, diagnostic) {
      yield* askCindyShare(remote.connection, { providerId: secret, model: "model", ...request, signal, diagnostics: diagnostic,
        pollRecovery: { wait: async () => {}, random: () => 0 } })
    })
    const response = await f.ask(), body = await response.text(), value = JSON.parse(body)
    assert.equal(value.error.reason, expected)
    assert.equal(value.error.stage, "waiting_start")
    const record = f.lines.find(line => line.event === "failure")
    assert.equal(record.last_operation, "poll")
    assert.equal(remote.operations.filter(op => op === "open").length, 1)
    assert.equal(remote.operations.at(-1), "close")
    assert.equal(record.open_dispatched, true)
    assert.equal(record.send_dispatched, false)
    safe(f, body)
  })
}

test("SSE metadata distinguishes an early failure from a successful stream", async () => {
  const early = fixture(async function* () { throw Error(secret) })
  const failed = await early.ask({stream:true})
  assert.notEqual(failed.status,200)
  assert.equal(early.lines.at(-1).stream_outcome,undefined)
  const ok = fixture(async function* () { yield {type:"done",data:{result:"ok"}} })
  await (await ok.ask({stream:true})).text()
  assert.equal(ok.lines.at(-1).stream_outcome,"complete")
  assert.equal(ok.lines.at(-1).stream_http_status,200)
})

for (const stream of [false,true]) test("a near-full Pi rebuild reports headroom on 409 without changing retry semantics, stream="+stream,async()=>{
  const f=fixture(async function*(_route,_request,_signal,d){
    d.stage("waiting_completion")
    d.mark({send_dispatched:true,send_acknowledged:true,rebuild_estimate:264958,rebuild_limit:272000})
    d.event("thinking")
    if(stream) yield {type:"text",data:{text:"already visible"}}
    d.event("error")
    throw modelFailure("remote_model_error",new Error(secret))
  })
  const res=await f.ask({stream})
  const text=await res.text()
  const {error}=stream ? JSON.parse(text.split("\n").find(line=>line.startsWith("data: {") && line.includes('"error":')).slice(6)) : JSON.parse(text)
  assert.equal(res.status,stream?200:409)
  assert.equal(error.code,"remote_turn_incomplete")
  assert.equal(error.reason,"remote_model_error")
  assert.match(error.message,/264958.*272000.*97\.4%.*7042/)
  assert.match(error.message,/\/compact/)
  assert.doesNotMatch(error.message,/context window exceeded|context_length_exceeded/i)
  assert.equal(f.calls.length,1)
  const row=f.lines.at(-1)
  assert.equal(row.replayed,false)
  assert.equal(row.rebuild_headroom,7042)
  assert.equal(row.rebuild_permille,974)
  assert.equal(row.rebuild_pressure,true)
  assert.equal(row.rebuild_hint,true)
  safe(f,text)
})

for (const [label,patch,status,reason,expected] of [
  ["exactly 90%",{},undefined,"remote_model_error",true],
  ["under 90%",{rebuild_estimate:244799}],
  ["missing limit",{rebuild_limit:undefined}],
  ["no send acknowledgement",{send_acknowledged:false}],
  ["resumed native",{history_resumed:true}],
  ["resumed tool",{run_resumed:true}],
  ["summary",{pi_summary:true}],
  ["new remote compaction",{remote_compacted:true}],
  ["rate limited",{},429],["upstream failure",{},503],["auth",{},401],
  ["disconnect",{},undefined,"connection_lost"]
]) test("rebuild advice remains scoped: "+label,async()=>{
  const f=fixture(async function*(_route,_request,_signal,d){
    d.stage("waiting_completion")
    d.mark({send_dispatched:true,send_acknowledged:true,rebuild_estimate:244800,rebuild_limit:272000,...patch})
    d.event("error")
    throw modelFailure(reason??"remote_model_error",{status,message:secret})
  })
  const res=await f.ask()
  const text=await res.text()
  assert.equal(text.includes("/compact"),!!expected)
  assert.equal(f.calls.length,1)
  assert.equal(!!f.lines.at(-1).rebuild_hint,!!expected)
  safe(f,text)
})

test("retry flags count outer sends, including ambiguous delivery but excluding rejected writes and summary parts",()=>{
  function series(flags){
    const d=createDiagnostics({write(){}})
    for(const [i,flag] of flags.entries()){
      d.beginAttempt(i+1,4,i?"reconnect":"initial")
      d.mark({send_dispatched:true})
      d.mark({send_dispatched:flag})
    }
    return d.complete()
  }
  for(const [flags,expected] of [[[false,false,true],1],[[true,false,false],1],[[false,true,true],2],[[false,false],0]]){
    const row=series(flags)
    assert.equal(row.model_send_attempts,expected)
    assert.equal(row.replayed,expected>1)
  }
  const d=createDiagnostics({write(){}})
  for(let i=1;i<=4;i++)d.mark({summary_part:i,send_dispatched:true})
  assert.equal(d.complete().replayed,false)
  const other=createDiagnostics({write(){}})
  other.mark({open_failure_detail:"arbitrary-sensitive-data",open_queue_depth:"private",open_probe:1})
  const result=other.complete()
  assert.equal(result.open_failure_detail,"unknown")
  assert.equal(result.open_queue_depth,undefined)
  assert.equal(result.open_probe,undefined)
})

test("Agent-Net denial survives a disconnected wrapper; arbitrary SDK fields remain private",async()=>{
  const { classifyFailure } = await import("../src/diagnostics.js")
  const { networkFailure } = await import("../src/agent-net-health.js")
  const cause=Object.assign(Error("private token"),{code:"ACCESS_REVOKED"})
  const error=Object.assign(Error("offline",{cause}),{code:"NOT_CONNECTED"})
  assert.deepEqual(classifyFailure(error,false),{reason:"authorization_revoked",source_code:"ACCESS_REVOKED"})
  assert.equal(classifyFailure(error,true).reason,"cancelled")
  assert.deepEqual(networkFailure({code:"private",message:"sensitive",status:503}),{code:"unknown",status:503})
  assert.deepEqual(networkFailure(Error("AGENT_NET_SHARING_HOST_UNAVAILABLE")),{code:"AGENT_NET_SHARING_HOST_UNAVAILABLE"})
})
