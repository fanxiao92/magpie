import test from "node:test"
import assert from "node:assert/strict"
import { chatResponse } from "../src/chat.js"

const usage = { inputTokens: 125, cacheReadTokens: 3140, cacheCreateTokens: 2, outputTokens: 31, reasoningTokens: 13 }
const expected = { prompt_tokens: 3267, completion_tokens: 31, total_tokens: 3298, prompt_tokens_details: { cached_tokens: 3140 } }
const previous = { inputTokens: 3143, outputTokens: 23 }

async function reply(stream, tool, receipt) {
  const body = { model: "test", messages: [{ role: "user", content: "test" }], stream,
    tools: [{ type: "function", function: { name: "read" } }] }
  const backend = { async *stream() {
    yield { type: "account_usage", data: { usage: previous } }
    yield { type: "account_usage", data: { usage: { receipts: [previous, receipt], inputTokens: 99999 } } }
    if (tool) yield { type: "client-tool-call", data: { id: "call", name: "read", arguments: {} } }
    else yield { type: "done", data: { result: "ok" } }
  } }
  const res = await chatResponse(body, {}, backend)
  if (!stream) return res.json()
  const chunks = (await res.text()).split("\n").filter(x => x.startsWith("data: {")).map(x => JSON.parse(x.slice(6)))
  assert.ok(chunks.slice(0,-1).every(c => !c.usage))
  return chunks.at(-1)
}

for (const stream of [false,true]) for (const tool of [false,true]) {
  test("last receipt only: stream="+stream+" tool="+tool, async () => {
    const result = await reply(stream, tool, usage)
    assert.equal(result.choices[0].finish_reason, tool ? "tool_calls" : "stop")
    assert.deepEqual(result.usage, expected)
  })
}
test("invalid last receipt cannot reuse earlier usage", async () => {
  for (const n of [-1, 2.5, Number.MAX_SAFE_INTEGER, "123"]) {
    assert.equal((await reply(false, false, {...usage, inputTokens:n})).usage, undefined)
  }
})

import { askCindyShare } from "../src/core/cindy-agent.js"
for (const [message,status] of [["maximum context length is 272000",400],["unknown failure",409]]) {
  test("sanitized remote failure "+status,async()=>{
    let sent=false
    const connection={async invoke(_, [op]) {
      if(op.op!=="poll") return {}
      const {runId,cursor}=op.runs[0]
      const frame=sent ? {t:"event",event:{type:"error",data:{message:message+" secret"}}} : {t:"started",handle:{}}
      sent=true
      const data=Buffer.from(JSON.stringify(frame)+"\n")
      return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
    }}
    const res=await chatResponse({model:"test",messages:[{role:"user",content:"test"}]}, {}, {
      stream:()=>askCindyShare(connection,{model:"chatgpt/test",providerId:"p",prompt:"hello",
        caps:{agents:[{kind:"pi",available:true}],localApplication:true,virtualWorkspace:true}})
    })
    const {error}=await res.json()
    assert.equal(res.status,status)
    assert.equal(error.code,status===400?"context_length_exceeded":"remote_turn_incomplete")
    assert.doesNotMatch(error.message,/secret/)
  })
}
