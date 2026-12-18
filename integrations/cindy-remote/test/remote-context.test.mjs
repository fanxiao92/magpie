import test from "node:test"
import assert from "node:assert/strict"
import { chatResponse } from "../src/chat.js"
import { remoteContext, observeContext } from "../src/remote-context.js"

for (const stream of [true,false]) test("remote compaction supersedes usage but preserves the foreground receipt: "+stream, async()=>{
  const backend = { async *stream() {
    yield {type:"account_usage", data:{usage:{inputTokens:243000,outputTokens:675}}}
    yield {type:"compact_boundary",data:{trigger:"auto",preTokens:243675,postTokens:38000,summary:"private"}}
    yield {type:"status",data:{contextSnapshotAuthoritative:true,contextTokens:38537,contextWindow:272000}}
    yield {type:"status",data:{contextTokens:243000}}
    yield {type:"account_usage",turnScope:"background",data:{usage:{inputTokens:251000,outputTokens:9000}}}
    yield {type:"done",data:{result:"ok"}}
  }}
  const res=await chatResponse({model:"mock",stream,messages:[{role:"user",content:"hi"}]},{agentKind:"pi"},backend)
  const out=stream ? JSON.parse((await res.text()).split("\n").filter(l=>l.startsWith("data: {")).at(-1).slice(6)) : await res.json()
  assert.equal(out.usage.total_tokens,243675)
  assert.equal(out.cindy_context.tokens,38537)
  assert.equal(out.cindy_context.epoch,1)
  assert.equal(out.cindy_context.window,272000)
  assert.equal(out.cindy_context.trigger,"auto")
  assert.equal(out.cindy_context.pre_tokens,243675)
  assert.ok(!JSON.stringify(out).includes("private"))
})
test("a new request carries boundary metadata only and rejects stale snapshots",()=>{
  const ctx=remoteContext({epoch:3,tokens:221111,post_tokens:30000})
  assert.equal(ctx.tokens,undefined)
  observeContext(ctx,{type:"compact_boundary",turnScope:"background",data:{trigger:"auto",postTokens:5}})
  assert.equal(ctx.epoch,3)
  observeContext(ctx,{type:"compact_boundary",data:{trigger:"manual",postTokens:-1}})
  assert.equal(ctx.epoch,4)
  assert.equal(ctx.post_tokens,undefined)
  assert.equal(ctx.tokens,undefined)
})
