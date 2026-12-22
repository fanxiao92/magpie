import test from "node:test"
import assert from "node:assert/strict"
import { countTokens } from "gpt-tokenizer/encoding/o200k_base"
import { chatResponse, renderHistory } from "../src/chat.js"

const count=text=>countTokens(text,{disallowedSpecial:new Set()})
const answer="summary\n---TURN---#\n中文 🙂"
const instructions="system\n\nrules"
const call={id:"next",name:"read",arguments:{path:"new"}}
const tools=[{type:"function",function:{name:"read"}}]
for (const stream of [true,false]) for (const tool of [true,false]) {
  test("the branch budget includes the actual reply and survives remote compaction, stream="+stream+" tool="+tool,async()=>{
    const input="history\n---TURN---\n"+" log".repeat(6000)
    const backend={async *stream(){
      yield {type:"account_usage",data:{usage:{inputTokens:8300,outputTokens:20}}}
      yield {type:"compact_boundary",data:{trigger:"auto",preTokens:8320,postTokens:700}}
      yield {type:"status",data:{contextWindow:12000}}
      yield {type:"text",data:{text:answer}}
      if (tool) yield {type:"client-tool-call",data:call}
      else yield {type:"done",data:{result:answer}}
    }}
    const res=await chatResponse({model:"fixture",stream,tools,messages:[
      {role:"system",content:"system"},{role:"developer",content:"rules"},{role:"user",content:input}
    ]},{agentKind:"pi",context:10000},backend)
    const data=stream ? JSON.parse((await res.text()).split("\n").filter(l=>l.startsWith("data: {")).at(-1).slice(6)) : await res.json()
    const schemas=[{name:"read",description:"",inputSchema:{type:"object",properties:{}}}]
    const expected=count(instructions)+count(JSON.stringify(schemas))+count(renderHistory([
      {role:"user",text:input},{role:"assistant",text:answer,...(tool?{tool_calls:[call]}:{})}
    ]))
    assert.equal(data.cindy_context.rebuild_tokens,expected)
    assert.equal(data.cindy_context.rebuild_limit,10000)
    assert.equal(data.cindy_context.tokens,700)
    assert.equal(data.cindy_context.window,12000)
    assert.equal(data.usage.total_tokens,8320)
    assert.equal(data.cindy_rebuild_tokens,undefined)
    assert.doesNotMatch(JSON.stringify(data.cindy_context),/history|summary|system|new/)
  })
}

test("branch counts follow same-length edits and the selected tier on a shared backend", async()=>{
  const backend={async *stream(){yield {type:"done",data:{result:"ok"}}}}
  async function ask(text,limit) {
    const reply=await chatResponse({model:"fixture",messages:[{role:"user",content:text}]},
      {agentKind:"pi",context:limit},backend)
    const {cindy_context:context}=await reply.json()
    assert.equal(context.rebuild_limit,limit)
    assert.equal(context.rebuild_tokens,count(renderHistory([{role:"user",text},{role:"assistant",text:"ok"}])))
    return context.rebuild_tokens
  }
  const first=" x".repeat(5000)
  const n=await ask(first,272000)
  assert.notEqual(await ask("中!".repeat(5000),436000),n)
  assert.equal(await ask(first,872000),n)
})

test("failed or unrelated calls cannot publish a branch snapshot",async()=>{
  for (const agentKind of ["pi","codex"]) {
    const backend={async *stream(){
      yield {type:"text",data:{text:"partial"}}
      if (agentKind==="pi") throw Error("lost")
      yield {type:"done",data:{result:"partial"}}
    }}
    const res=await chatResponse({model:"fixture",stream:true,messages:[{role:"user",content:"hello"}]},
      {agentKind,context:272000},backend)
    const bytes=await res.text()
    assert.doesNotMatch(bytes,/rebuild_tokens|rebuild_limit/)
    if (agentKind==="pi") assert.match(bytes,/remote_turn_incomplete/)
  }
})
