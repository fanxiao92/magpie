import test from "node:test"
import assert from "node:assert/strict"
import { withRemoteContext, usageStatus } from "../src/remote-context.js"

const model = { provider:"magpie", id:"cindy-remote/yan/pi/gpt-6.3-astra" }
const usage = {input:80,cacheRead:20,output:10,totalTokens:110,cost:{total:1}}
const message = {role:"assistant",provider:model.provider,model:model.id,stopReason:"toolUse",usage}
const remote = {epoch:2,tokens:28,window:272000,trigger:"auto",at_ms:1000,pre_tokens:260000,post_tokens:24}
function reply(info, json=false, stopReason="toolUse") {
  const frame = {choices:[{finish_reason:"tool_calls"}],cindy_rebuild_tokens:200000,cindy_context:info}
  const line = json ? JSON.stringify(frame) : 'data: '+JSON.stringify(frame)+'\r\n\r\ndata: [DONE]\n\n'
  return withRemoteContext(options=>{
    const result=async()=>{assert.equal(await (await options.fetch()).text(),line);return {...message,stopReason}}
    return {result,async *[Symbol.asyncIterator](){yield {type:"done",message:await result()}}}
  },{fetch:async()=>new Response(new ReadableStream({start(c){
    for(const part of [line.slice(0,100),line.slice(100)]) c.enqueue(new TextEncoder().encode(part))
    c.close()
  }}),{headers:{"content-type":json?"application/json":"text/event-stream","X-Cindy-Rebuild-Tokens":"189000"}})})
}
for (const json of [true,false]) test("use the remote total without adding output; preserve accounting: json="+json,async()=>{
  const stream=reply({...remote,raw:"private"},json)
  const check=m=>{
    assert.deepEqual(m.usage,{...usage,totalTokens:28,measuredTotalTokens:110,cindyContext:remote})
    assert.equal(usage.totalTokens,110)
  }
  check(await stream.result())
  for await(const event of stream) check(event.message)
})
test("legacy estimates, missing totals, malformed values and errors never override real usage",async()=>{
  for (const info of [undefined,{epoch:0},{epoch:0,tokens:-1},{epoch:0,tokens:"9"},{epoch:-1,tokens:900}]) {
    assert.equal((await reply(info).result()).usage.totalTokens,110)
  }
  assert.equal((await reply(remote,false,"error").result()).usage.totalTokens,110)
  assert.equal((await reply({epoch:0,tokens:900}).result()).usage.totalTokens,900)
})
test("remote status belongs to this branch and current model; a later local compaction invalidates it",async()=>{
  const row = {type:"message",message:await reply(remote).result()}
  assert.match(usageStatus(model,[row]),/自动.*\n.*260000 → 24/)
  assert.match(usageStatus(model,[row,{type:"compaction"}]),/本地压缩/)
  assert.match(usageStatus(model,[]),/暂无/)
  assert.match(usageStatus({...model,id:model.id+"-other"},[row]),/暂无/)
  assert.match(usageStatus(model,[row,{type:"message",message}]),/暂无/)
  const other = await reply({...remote,trigger:"private"}).result()
  assert.equal(other.usage.cindyContext.trigger,undefined)
})
