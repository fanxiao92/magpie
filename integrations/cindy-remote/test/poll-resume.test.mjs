import test from "node:test"
import assert from "node:assert/strict"
import { chatResponse } from "../src/chat.js"
import { askCindyShare } from "../src/core/cindy-agent.js"
import { createDiagnostics } from "../src/diagnostics.js"
import * as recoveryApi from "../src/recovery.js"

const privateText = "private-answer-前缀😀"
const privatePrompt = "private-prompt-and-credential-never-log"
const route = { model: "fixture-model", agentKind: "pi", efforts: ["max"], defaultEffort: "max" }
const body = { model: "fixture/pi/model", reasoning_effort: "max", messages: [{ role: "user", content: privatePrompt }] }
const timeout = () => Object.assign(new Error(privatePrompt), { code: "INVOKE_TIMEOUT", inFlight: true })
const tools = [{ type: "function", function: { name: "read", parameters: { type: "object", properties: { path: { type: "string" } } } } }]
function fixture({ onPoll, onWait, signal, partial = false, tool = false, healthy = false, reconnect } = {}) {
  const operations = [], waits = [], logs = []
  let opened, send, count = 0, bytes = Buffer.alloc(0), attempts = 0
  const diagnostics = createDiagnostics({ write: line => logs.push(JSON.parse(line.replace(/^\[cindy-remote\] /, ""))) })
  const append = (...items) => { bytes = Buffer.concat([bytes, Buffer.from(items.map(item => JSON.stringify(item) + "\n").join(""))]) }
  const response = (op, { overlap = false, end = bytes.length } = {}) => {
    const from = overlap ? 0 : op.runs[0].cursor
    return { runs: [{ runId: opened.runId, from, cursor: end, data: bytes.subarray(from, end).toString("base64") }] }
  }
  const backend = { recovery: { random: () => 0, wait: async (ms, context) => { waits.push(ms); await onWait?.(ms, context) } },
    async *stream(_route, request, activeSignal, diagnostic, recovery) {
      attempts++
      const connection = { reconnect: reconnect || (async () => {}), async invoke(_channel, [op]) {
        operations.push(op)
        if (op.op === "caps") return { version: 1, agents: [{ kind: "pi", available: true }], virtualWorkspace: true,
          localApplication: true, maxRuns: 1, uploadChunkBytes: 524288, maxPayloadBytes: 67108864 }
        if (op.op === "open") { opened = op; return {} }
        if (op.op === "call" && op.method === "send") { send = op; return {} }
        if (op.op !== "poll") return {}
        const index = count++
        if (onPoll) {
          const result = await onPoll(index, op, { append, response, get runId() { return opened.runId } })
          if (result !== undefined) return result
        }
        if (index === 0) {
          append({ t: "request", requestId: "00000000-0000-0000-0000-000000000001", request: { type: "model-access" } }, { t: "started", handle: {} })
          return response(op)
        }
        if (index === 1) {
          append({ t: "event", event: { type: "text", data: { text: privateText } } })
          const split = bytes.indexOf(Buffer.from("😀")) + 1
          return response(op, partial ? { end: split } : {})
        }
        if (!healthy && index === 2) throw timeout()
        if (tool) append({ t: "request", requestId: "00000000-0000-0000-0000-000000000002", request: { type: "interaction",
          request: { kind: "permission", toolName: "mcp__pi_client__read", input: { path: "private-path" } } } })
        else append({ t: "result", callId: send.callId, ok: true }, { t: "event", event: { type: "done", data: { result: privateText + "完成" } } })
        return response(op, { overlap: true })
      } }
      yield* askCindyShare(connection, { model: route.model, ...request, signal: activeSignal, diagnostics: diagnostic, recovery })
    } }
  return { operations, waits, logs, get attempts() { return attempts },
    ask: stream => chatResponse({ ...body, stream, ...(tool ? { tools } : {}) }, route, backend, signal, diagnostics) }
}

for (const stream of [false, true]) test(`same run resumes ${stream ? "SSE" : "JSON"} after output without replaying send or callback`, async () => {
  let reconnects = 0
  const f = fixture({ reconnect: async () => { reconnects++ } })
  const result = await f.ask(stream), text = await result.text()
  assert.equal(result.status, 200)
  assert.equal(text.includes("remote_turn_incomplete"), false)
  const content = stream ? text.split("\n").filter(line => line.startsWith("data: {")).map(line => JSON.parse(line.slice(6)))
    .map(row => row.choices?.[0]?.delta?.content || "").join("") : JSON.parse(text).choices[0].message.content
  assert.equal(content, privateText + "完成")
  if (stream) assert.equal(text.split("[DONE]").length - 1, 1)
  assert.equal(f.attempts, 1)
  assert.equal(reconnects, 1)
  assert.equal(f.operations.filter(op => op.op === "open").length, 1)
  assert.equal(f.operations.filter(op => op.method === "send").length, 1)
  assert.equal(f.operations.filter(op => op.op === "reply").length, 1)
  assert.equal(f.operations.filter(op => op.op === "close").length, 1)
  const polls = f.operations.filter(op => op.op === "poll")
  assert.deepEqual(polls[2], polls[3])
  assert.ok(polls.every(op => op.runs[0].runId === f.operations.find(op => op.op === "open").runId))
  assert.deepEqual(f.waits, [5000])
  assert.equal(f.logs.filter(row => row.event === "poll_retry").length, 1)
  assert.equal(f.logs.filter(row => row.event === "poll_resumed").length, 1)
  assert.equal(f.logs.filter(row => row.event === "retry").length, 0)
  assert.equal(f.logs.at(-1).poll_resume_count, 1)
  assert.equal(f.logs.at(-1).retry_count, 0)
  assert.equal(f.logs.at(-1).replayed, false)
  const recorded = JSON.stringify(f.logs)
  for (const value of [privateText, privatePrompt, polls[2].runs[0].runId]) assert.equal(recorded.includes(value), false)
})

test("resumption preserves an incomplete UTF-8 line and skips overlapping old bytes", async () => {
  const f = fixture({ partial: true })
  const response = await f.ask(false), value = await response.json()
  assert.equal(response.status, 200)
  assert.equal(value.choices[0].message.content, privateText + "完成")
  assert.deepEqual(f.waits, [5000])
  assert.equal(f.operations.filter(op => op.op === "reply").length, 1)
})

test("a tool handoff recovered from the same cursor is returned exactly once", async () => {
  const f = fixture({ tool: true })
  const response = await f.ask(false), value = await response.json()
  assert.equal(response.status, 200)
  assert.equal(value.choices[0].finish_reason, "tool_calls")
  assert.equal(value.choices[0].message.tool_calls.length, 1)
  assert.equal(value.choices[0].message.tool_calls[0].function.name, "read")
  assert.equal(f.operations.filter(op => op.method === "send").length, 1)
  assert.equal(f.operations.filter(op => op.op === "poll").length, 4)
  assert.equal(f.operations.filter(op => op.op === "close").length, 1)
  assert.equal(JSON.stringify(f.logs).includes("private-path"), false)
})

for (const code of ["INVOKE_TIMEOUT", "NOT_CONNECTED", "ECONNRESET", "BACKPRESSURE"]) test(`a ${code} read failure resumes the original run`, async () => {
  const f = fixture({ onPoll(index) { if (index === 2) throw Object.assign(new Error(privatePrompt), { code }) } })
  const result = await f.ask(false)
  assert.equal(result.status, 200)
  assert.equal((await result.json()).choices[0].message.content, privateText + "完成")
  assert.equal(f.attempts, 1)
})

for (const outcome of ["missing", "closed", "gap", "invalid", "FORBIDDEN", "UNAUTHORIZED", "UNKNOWN"]) test(`${outcome} terminates instead of restarting a sent task`, async () => {
  const f = fixture({ onPoll(index, op, state) {
    if (index !== 2) return
    if (["FORBIDDEN", "UNAUTHORIZED", "UNKNOWN"].includes(outcome)) throw Object.assign(new Error(privatePrompt), { code: outcome })
    if (outcome === "missing") return { runs: [{ runId: state.runId, cursor: op.runs[0].cursor, missing: true }] }
    if (outcome === "gap") return { runs: [{ runId: state.runId, from: op.runs[0].cursor + 1, cursor: op.runs[0].cursor + 2, data: "" }] }
    if (outcome === "invalid") return { private: privatePrompt }
    state.append({ t: "closed", reason: "closed" })
    return state.response(op)
  } })
  const response = await f.ask(false)
  assert.equal(response.status, 409)
  assert.equal(f.attempts, 1)
  assert.deepEqual(f.waits, [])
  assert.equal(f.operations.filter(op => op.method === "send").length, 1)
})

test("a missing run after a transient read failure is not recreated", async () => {
  const f = fixture({ onPoll(index, op, state) {
    if (index === 3) return { runs: [{ runId: state.runId, cursor: op.runs[0].cursor, missing: true }] }
  } })
  const response = await f.ask(false), value = await response.json()
  assert.equal(response.status, 409)
  assert.equal(value.error.reason, "session_missing")
  assert.equal(f.attempts, 1)
  assert.deepEqual(f.waits, [5000])
})

test("repeated read failures stop after three resumes with the last RPC preserved", async () => {
  const f = fixture({ onPoll(index) { if (index >= 2) throw timeout() } })
  const response = await f.ask(false), value = await response.json()
  assert.equal(response.status, 409)
  assert.equal(value.error.stage, "waiting_completion")
  assert.equal(value.error.reason, "timeout")
  assert.deepEqual(f.waits, [5000, 10000, 30000])
  assert.equal(f.attempts, 1)
  assert.equal(f.operations.filter(op => op.method === "send").length, 1)
  assert.equal(f.logs.at(-1).last_operation, "poll")
  assert.equal(f.logs.at(-1).poll_resume_count, 3)
  assert.equal(f.logs.at(-1).replayed, false)
  assert.equal(f.logs.filter(row => row.event === "poll_retry").length, 3)
})

test("cancellation interrupts a pending recovery wait and closes only the original run", async () => {
  const controller = new AbortController()
  const f = fixture({ signal: controller.signal, onWait() { controller.abort(); return new Promise(() => {}) } })
  const response = await f.ask(false), value = await response.json()
  assert.equal(value.error.reason, "cancelled")
  assert.equal(f.operations.filter(op => op.method === "send").length, 1)
  assert.equal(f.operations.filter(op => op.op === "poll").length, 3)
  assert.equal(f.operations.filter(op => op.op === "close").length, 1)
})

test("cancellation interrupts an in-flight poll without waiting for its timeout", async () => {
  const controller = new AbortController()
  let blocked
  const gate = new Promise(resolve => { blocked = resolve })
  const f = fixture({ signal: controller.signal, onPoll(index) { if (index === 2) { blocked(); return new Promise(() => {}) } } })
  const pending = f.ask(false)
  await gate
  controller.abort()
  const response = await pending, value = await response.json()
  assert.equal(value.error.reason, "cancelled")
  assert.deepEqual(f.waits, [])
  assert.equal(f.operations.filter(op => op.op === "close").length, 1)
})

test("read recovery budget is shared across outer run attempts", async () => {
  const waits = [], logs = []
  let polls = 0
  const diagnostics = createDiagnostics({ write: line => logs.push(JSON.parse(line.replace(/^\[cindy-remote\] /, ""))) })
  const run = async () => {
    for await (const event of recoveryApi.recoveryEvents(async function* (state) {
      await state.pollRecovery.read(async () => { polls++; throw timeout() })
    }, { diagnostics, wait: async ms => waits.push(ms), random: () => 0 })) {}
  }
  await assert.rejects(run(), error => error.code === "INVOKE_TIMEOUT")
  assert.equal(polls, 7)
  assert.equal(logs.filter(row => row.event === "poll_retry").length, 3)
  assert.equal(logs.filter(row => row.event === "retry").length, 3)
  assert.deepEqual(waits, [5000, 10000, 30000, 5000, 10000, 30000])
})

test("successful reads and separate outages cannot reset the fixed read budget", async () => {
  const waits = []
  const reader = recoveryApi.createPollRecovery({ wait: async ms => waits.push(ms), random: () => 1 })
  let calls = 0
  const operation = async () => { if (++calls % 2) throw timeout(); return "read" }
  for (let i = 0; i < 3; i++) assert.equal(await reader.read(operation), "read")
  await assert.rejects(reader.read(operation), error => error.code === "INVOKE_TIMEOUT")
  assert.equal(calls, 7)
  assert.deepEqual(waits, [6000, 12000, 36000])
})

test("healthy polling adds no waits, reconnects or recovery log records", async () => {
  let reconnects = 0
  const f = fixture({ healthy: true, reconnect: async () => { reconnects++ } })
  const result = await f.ask(false)
  assert.equal(result.status, 200)
  assert.deepEqual(f.waits, [])
  assert.equal(reconnects, 0)
  assert.equal(f.logs.length, 2)
})

test("sustained text coalesces after startup without losing events or replaying send", async () => {
  const f = fixture({ healthy: true, onPoll(index, op, { append, response }) {
    if (index === 1) return response(op)
    if (index >= 2 && index <= 9) {
      append({ t: "event", event: { type: "text", data: { text: privateText, isFullText: true } } })
      return response(op)
    }
  } })
  const result = await f.ask(false)
  assert.equal(result.status, 200)
  const log = f.logs.at(-1)
  assert.equal(log.text_events, 8)
  assert.equal(log.empty_polls, 1)
  assert.equal(log.data_polls, 10)
  assert.ok(log.poll_batch_wait_ms > 0 && log.poll_batch_wait_ms <= 200)
  assert.equal(f.attempts, 1)
})

test("Pi summaries retain requested effort when no cheaper level is supported", async () => {
  const system = `You are a context summarization assistant. Your task is to read a conversation between a user and an AI assistant, then produce a structured summary following the exact format specified.

Do NOT continue the conversation. Do NOT respond to any questions in the conversation. ONLY output the structured summary.`
  for (const match of [true, false]) {
    let seen
    const backend = { async *stream(_, request) {
      seen = request
      yield { type: "text", data: { text: "ok" } }
    } }
    const messages = [{role:"system",content:match ? system : "ordinary"}, {role:"user",content:system}]
    await chatResponse({ ...body, messages }, route, backend)
    assert.equal(seen.instructions.includes("1800 tokens"), match)
    assert.equal(seen.effort, "max")
  }
})

test("benign state snapshots interleaved with text still batch at the original cursor", async () => {
  const f = fixture({healthy:true, onPoll(index, op, {append,response}) {
    if (index >= 1 && index <= 9) {
      if (index !== 5) append({t:"event",event:{type:"text",data:{text:privateText,isFullText:true}}})
      append({t:"state",state:{id:"private-native-id",turnRunning:true}})
      return response(op)
    }
  }})
  const response = await f.ask(false)
  assert.equal((await response.json()).choices[0].message.content, privateText + "完成")
  const row = f.logs.at(-1)
  assert.equal(row.text_events,8)
  assert.equal(row.poll_state_batches,9)
  assert.ok(row.poll_batch_wait_ms > 0)
  assert.equal(row.poll_batch_reasons.warmup,7)
  assert.equal(row.poll_batch_reasons.metadata,1)
  assert.equal(row.poll_batch_reasons.batched,1)
  assert.equal(row.poll_batch_reasons.terminal,1)
  assert.equal(Object.values(row.poll_batch_reasons).reduce((a,b) => a+b),row.poll_count)
  assert.doesNotMatch(JSON.stringify(row),/private-native-id|private-answer/)
  assert.equal(f.operations.filter(op => op.method === "send").length,1)
})

for (const kind of ["tools","control","backlog","partial","idle"]) {
  test("no added poll wait for " + kind + " after a burst", async () => {
    const f = fixture({healthy:true,tool:kind === "tools",onPoll(index,op,{append,response}) {
      if (index < 1 || index > 8) return
      if (index === 8 && kind === "idle") return response(op)
      append({t:"event",event:{type:"text",data:{text:privateText,isFullText:true}}})
      if (index === 8) {
        if (kind === "control") append({t:"state",state:{turnRunning:false}})
        if (kind === "backlog") append({t:"state",state:{id:"x".repeat(32768)}})
        if (kind === "partial") {
          // Only part of the next line is available. The next poll completes it.
          const start = response(op).runs[0].cursor
          append({t:"state",state:{turnRunning:true}})
          return response(op,{end:start+5})
        }
      }
      return response(op)
    }})
    const response = await f.ask(false)
    assert.equal(response.status,200)
    const row = f.logs.at(-1)
    assert.equal(row.poll_batch_wait_ms,undefined)
    assert.ok(row.poll_batch_reasons[kind] >= 1)
    assert.equal(row.poll_batch_reasons.batched,undefined)
    assert.equal(f.attempts,1)
  })
}

test("only fixed poll outcomes and numeric counts enter diagnostics", () => {
  const diag = createDiagnostics({write:()=>{}})
  diag.pollBatch(12,0,"private-prompt")
  diag.pollBatch(8,0,"__proto__")
  diag.pollBatch(8,0,"constructor")
  const row=diag.complete()
  assert.doesNotMatch(JSON.stringify(row),/private-prompt|__proto__|constructor/)
  assert.equal(row.poll_batch_reasons.other,3)
})

test("a failed read snapshot keeps the original batch counts after resumption", () => {
  const lines = []
  const diag = createDiagnostics({write:line => lines.push(JSON.parse(line.slice("[cindy-remote] ".length)))})
  diag.pollBatch(80,0,"warmup",true)
  diag.pollRetry(timeout(),1,5000)
  diag.pollBatch(100,12,"batched",true)
  const final = diag.complete()
  assert.deepEqual(lines.find(x => x.event === "poll_retry").poll_batch_reasons,{warmup:1})
  assert.deepEqual(final.poll_batch_reasons,{warmup:1,batched:1})
  assert.equal(final.poll_state_batches,2)
  assert.equal(final.poll_batch_wait_ms,12)
})

test("cancelling during a coalescing wait prevents another read or model send",async () => {
  const ctl = new AbortController()
  const f = fixture({healthy:true, signal:ctl.signal, onPoll(index,op,{append,response}) {
    if (index < 1 || index > 8) return
    if (index === 8) setTimeout(() => ctl.abort(),5)
    append({t:"event",event:{type:"text",data:{text:privateText,isFullText:true}}},
      {t:"state",state:{turnRunning:true}})
    return response(op)
  }})
  const response = await f.ask(false)
  assert.notEqual(response.status,200)
  assert.equal(f.logs.at(-1).reason,"cancelled")
  assert.equal(f.operations.filter(op => op.op === "poll").length,9)
  assert.equal(f.operations.filter(op => op.method === "send").length,1)
  assert.equal(f.operations.filter(op => op.op === "close").length,1)
})
