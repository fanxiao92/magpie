import test from "node:test"
import assert from "node:assert/strict"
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
