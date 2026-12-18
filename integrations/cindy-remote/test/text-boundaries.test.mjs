import test from "node:test"
import assert from "node:assert/strict"
import { createDiagnostics } from "../src/diagnostics.js"
import { chatResponse } from "../src/chat.js"

const route = { id: "fixture", model: "fixture" }
const part = (id, text, full = false, extra = {}) => ({ type: "text", data: { agentMessageId: id, text, ...(full ? { isFullText: true, isFinal: true } : {}) }, ...extra })
async function ask(events, stream = true) {
  let calls = 0
  const backend = { async *stream() { calls++; yield* events } }
  const response = await chatResponse({ messages: [{ role: "user", content: "fixture" }], stream }, route, backend)
  const body = await response.text()
  const frames = stream ? body.split(/\r?\n/).filter(l => l.startsWith("data: ")).map(l => l.slice(6)) : []
  const values = frames.filter(v => v !== "[DONE]").map(v => JSON.parse(v))
  return { response, body, calls, frames, values, content: stream ? values.map(v => v.choices?.[0]?.delta?.content || "").join("") : JSON.parse(body).choices?.[0]?.message?.content }
}
test("Codex progress and final messages have independent full-text prefixes in JSON and SSE", async () => {
  const events = [part("progress", "Working"), part("progress", "Working.", true), part("final", "FINAL_"), part("final", "OK"), part("final", "FINAL_OK", true),
    { type: "done", data: { result: "FINAL_OK" } }]
  for (const stream of [false, true]) {
    const r = await ask(events, stream)
    assert.equal(r.response.status, 200)
    assert.equal(r.content, "Working.\n\nFINAL_OK")
    assert.equal(r.calls, 1)
    if (stream) { assert.equal(r.frames.filter(v => v === "[DONE]").length, 1); assert.equal(r.values.filter(v => v.choices?.[0]?.finish_reason === "stop").length, 1) }
  }
})
test("completion may be the aggregate or last message, without duplicating text", async () => {
  for (const result of ["AB", "A\n\nB", "B"]) {
    const r = await ask([part("a", "A"), part("b", "B"), part("a", "A", true), { type: "done", data: { result } }])
    assert.equal(r.content, "A\n\nB")
    assert.equal(r.values.some(v => v.error), false)
  }
})
test("standalone progress does not corrupt an ongoing message snapshot", async () => {
  const r = await ask([part("answer", "Hello"), part(undefined, "Still working", true, { standaloneText: true }), part("answer", "Hello world", true), { type: "done", data: { result: "Hello world" } }])
  assert.equal(r.content, "Hello\n\nStill working\n\n world")
  assert.ok(r.frames.includes("[DONE]"))
})
test("anonymous text can acquire its id on the final snapshot without duplicating the prefix", async () => {
  const r = await ask([part(undefined, "Hello"), part("first-id", "Hello world", true), { type: "done", data: { result: "Hello world" } }])
  assert.equal(r.content, "Hello world")
  assert.ok(r.frames.includes("[DONE]"))
})
test("a continuation done event cannot make an incomplete turn successful", async () => {
  const boundary = { type: "done", turnContinuationId: 1, data: { result: "First" } }
  const failed = await ask([part("a", "First"), boundary])
  assert.equal(failed.frames.includes("[DONE]"), false)
  assert.ok(failed.values.some(v => v.error))
  const completed = await ask([part("a", "First"), boundary, part("b", "Second"), { type: "done", data: { result: "Second" } }])
  assert.equal(completed.content, "First\n\nSecond")
  assert.ok(completed.frames.includes("[DONE]"))
})
test("a changed prefix within the same message still fails without leaking text or replaying", async () => {
  const r = await ask([part("same", "Already emitted"), part("same", "secret replacement", true), { type: "done", data: {} }])
  assert.equal(r.frames.includes("[DONE]"), false)
  assert.equal(r.content, "Already emitted")
  assert.match(r.body, /remote_text_prefix_changed/)
  assert.equal(r.body.includes("secret replacement"), false)
  assert.equal(r.calls, 1)
})

const piDelta = text => ({type:"text", source:"pi", data:{text, isFinal:false}})
const piFinal = text => ({type:"text", source:"pi", data:{text, isFullText:true, isFinal:true}})
const done = result => ({type:"done", data:{result}})
async function piReply(events, stream = true, agentKind = "pi") {
  let calls = 0, saved
  const rows = []
  const diag = createDiagnostics({write:line=>rows.push(line)})
  const backend = {recovery:{}, async *stream(_,request) {
    calls++
    request.saveSession = value => { saved = value }
    yield* events
  }}
  const body = {messages:[{role:"user",content:"private request"}],stream}
  const response = await chatResponse(body,{...route,agentKind},backend,undefined,diag,"fixture-session")
  const raw = await response.text()
  assert.equal(calls,1)
  assert.doesNotMatch(JSON.stringify(rows),/private|sensitive|fixture-session/)
  const frames = stream ? raw.split("\n").filter(l=>l.startsWith("data: ")).map(l=>l.slice(6)) : []
  const values = stream ? frames.filter(v=>v!=="[DONE]").map(v=>JSON.parse(v)) : [JSON.parse(raw)]
  const content = stream ? values.map(v=>v.choices?.[0]?.delta?.content || "").join("") : values[0].choices?.[0]?.message?.content
  const error = values.find(v=>v.error)?.error
  if (stream) {
    assert.equal(frames.filter(v=>v==="[DONE]").length,error ? 0 : 1)
    assert.equal(values.filter(v=>v.choices?.[0]?.finish_reason==="stop").length,error ? 0 : 1)
  }
  return {content,error,raw,saved,record:diag.complete()}
}

for (const stream of [true,false]) {
  const format = stream ? "SSE" : "JSON"
  test("Pi " + format + " accepts exact paragraph joins without duplicating streamed blocks",async()=>{
    const blocks = ["private A 🙂","第二段\n","end"]
    const final = blocks.join("\n\n")
    const reply = await piReply([...blocks.map(piDelta),piFinal(final),piFinal(final),done(final)],stream)
    assert.equal(reply.error,undefined)
    assert.equal(reply.content,blocks.join(""))
    assert.equal(reply.saved,reply.content)
    assert.equal(reply.record.pi_text_block_join,true)
    assert.equal(reply.record.output_bytes,Buffer.byteLength(reply.content))
  })
  test("Pi " + format + " separates consecutive anonymous messages only after the final snapshot",async()=>{
    const events = [piDelta("private progress"),piFinal("private progress"),piFinal("private progress"),
      {type:"status",data:{isRunning:true}},piDelta("final"),piDelta(" answer"),piFinal("final answer"),done("final answer")]
    const reply = await piReply(events,stream)
    assert.equal(reply.error,undefined)
    assert.equal(reply.content,"private progress\n\nfinal answer")
    assert.equal(reply.saved,reply.content)
    assert.equal(reply.record.pi_text_message_boundary,true)
  })
  test("Pi " + format + " refuses a rewritten prefix and does not save or replay it",async()=>{
    const reply = await piReply([piDelta("private text"),piFinal("private\n\nsensitive replacement"),done("unreachable")],stream)
    assert.equal(reply.error.code,"remote_text_prefix_changed")
    assert.equal(reply.record.reason,"text_prefix_changed")
    assert.equal(reply.record.text_conflict,"final_snapshot")
    assert.equal(reply.record.text_conflict_anonymous,true)
    assert.equal(reply.saved,undefined)
    assert.doesNotMatch(reply.raw,/sensitive|unreachable/)
  })
}

test("Pi message boundaries preserve standalone progress, late IDs and the last done suffix",async()=>{
  const reply = await piReply([piDelta("first"),piFinal("first"),
    part(undefined,"private aside",true,{standaloneText:true}),
    piDelta("second"),part("late","second",true),done("second!")])
  assert.equal(reply.error,undefined)
  assert.equal(reply.content,"first\n\nprivate aside\n\nsecond!")
  assert.equal(reply.saved,reply.content)
})

test("only complete Pi snapshots may reconcile an inserted blank line", async()=>{
  const first = "abc"
  for (const [agent,events,reason] of [
    ["codex",[piDelta(first),piFinal("a\n\nbc")],"final_snapshot"],
    ["pi",[piDelta(first),{type:"text",data:{text:"a\n\nbc",isFullText:true}}],"snapshot"],
    ["pi",[piDelta(first),piFinal("a\nbc")],"final_snapshot"],
    ["pi",[piDelta(first),piFinal("a  bc")],"final_snapshot"],
    ["pi",[piDelta(first),piFinal("a\n\n\n\nbc")],"final_snapshot"],
    ["pi",[piDelta(first),{...piFinal("a\n\nbc"),turnScope:"background"}],"final_snapshot"],
    ["pi",[piDelta(first),{...piFinal("a\n\nbc"),agentMeta:{parentUuid:"child"}}],"final_snapshot"],
    ["pi",[piDelta(first),piFinal("\n\nabc")],"final_snapshot"],
    ["pi",[piDelta(first),piFinal("a\n\nb")],"final_snapshot"],
    ["pi",[piDelta(first),piFinal("a\n\nbc-suffix")],"final_snapshot"],
    ["pi",[piDelta(first),piFinal(first),piFinal("sensitive")],"final_snapshot"],
    ["pi",[piDelta(first),done("a\n\nbc")],"completion"],
    ["pi",[part("same","a"),part("same","a",true),part("same","b"),part("same","b",true)],"final_snapshot"]
  ]) {
    const r = await piReply(events,true,agent)
    assert.equal(r.error?.code,"remote_text_prefix_changed")
    assert.equal(r.record.text_conflict,reason)
    assert.equal(r.saved,undefined)
  }
})
