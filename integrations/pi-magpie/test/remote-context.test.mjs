import test from "node:test"
import assert from "node:assert/strict"
import { installRebuildWarning, withRemoteContext, usageStatus } from "../src/remote-context.js"

const model = { provider:"magpie", id:"cindy-remote/yan/pi/gpt-6.3-astra" }
const usage = {input:80,cacheRead:20,output:10,totalTokens:110,cost:{total:1}}
const message = {role:"assistant",provider:model.provider,model:model.id,stopReason:"toolUse",usage}
const remote = {epoch:2,tokens:28,window:272000,trigger:"auto",at_ms:1000,pre_tokens:260000,post_tokens:24}
function reply(info, json=false, stopReason="toolUse",source=message) {
  const frame = {choices:[{finish_reason:"tool_calls"}],cindy_rebuild_tokens:200000,cindy_context:info}
  const line = json ? JSON.stringify(frame) : 'data: '+JSON.stringify(frame)+'\r\n\r\ndata: [DONE]\n\n'
  return withRemoteContext(options=>{
    const result=async()=>{assert.equal(await (await options.fetch()).text(),line);return {...source,stopReason}}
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

for(const json of [false,true]) test("use a labelled estimate for an unmetered tool handoff only, json="+json,async()=>{
  const empty={...message,usage:{input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0,cost:{total:0}}}
  const info={epoch:1,estimated_tokens:42017,window:272000,post_tokens:32000}
  const stream=reply(info,json,"toolUse",empty)
  const result=await stream.result()
  assert.equal(result.usage.totalTokens,42017)
  assert.equal(result.usage.measuredTotalTokens,0)
  assert.deepEqual(result.usage.cost,{total:0})
  assert.equal(result.usage.input,0)
  assert.match(usageStatus(model,[{type:"message",message:result}]),/估算.*42017/)
  for await (const event of stream) assert.deepEqual(event.message,result)
  assert.equal((await reply(info,json,"stop",empty).result()).usage.totalTokens,0)
  assert.equal((await reply(info,json).result()).usage.totalTokens,110)
  assert.equal((await reply({...info,tokens:33000},json,"toolUse",empty).result()).usage.totalTokens,33000)
  for(const n of [0,-1,0.1,"42",2147483648]) {
    assert.equal((await reply({...info,estimated_tokens:n},json,"toolUse",empty).result()).usage.totalTokens,0)
  }
})

const budget={rebuild_tokens:279500,rebuild_limit:272000}
const entry=info=>({type:"message",message:{...message,usage:{...usage,cindyContext:info}}})
for (const json of [true,false]) test("dual budgets never replace Pi's live gauge or billing, json="+json,async()=>{
  const info={...remote,...budget}
  const data=await reply({...info,extra:"private"},json).result()
  assert.deepEqual(data.usage.cindyContext,info)
  assert.equal(data.usage.totalTokens,28)
  assert.equal(data.usage.measuredTotalTokens,110)
  assert.deepEqual(data.usage.cost,{total:1})
  const unknown=await reply({epoch:0,...budget},json).result()
  assert.equal(unknown.usage.totalTokens,110)
  assert.equal(unknown.usage.cindyContext.rebuild_tokens,279500)
  for (const value of [-1,0,1.2,"42",2147483648,undefined]) for (const key of Object.keys(budget)) {
    const invalid=await reply({...info,[key]:value},json).result()
    assert.deepEqual(invalid.usage.cindyContext,remote)
  }
})

test("usage compares the current branch with separate windows, signed differences and both compaction times",()=>{
  const local={type:"compaction",timestamp:"2026-12-02T08:09:10.000Z"}
  const active={...remote,tokens:180542,window:436000,at_ms:Date.parse("2026-12-03T07:08:09Z"),...budget}
  const view=usageStatus(model,[local,entry(active)])
  assert.match(view,/180542.*436000.*41\.4%/)
  assert.match(view,/重建.*279500.*272000.*102\.8%/)
  assert.match(view,/\+98958/)
  assert.match(view,/超出.*7500/)
  const format=value=>new Date(value).toLocaleString("sv-SE",{hour12:false})
  assert.ok(view.includes(format(active.at_ms)))
  assert.ok(view.includes(format(local.timestamp)))
  assert.match(usageStatus(model,[entry({...active,rebuild_tokens:99500})]),/-81042/)
  const unknown=usageStatus(model,[entry({epoch:0,...budget})])
  assert.match(unknown,/远端.*未知/)
  assert.doesNotMatch(unknown,/\+279500|实测/)
  assert.doesNotMatch(usageStatus(model,[entry({...active,at_ms:9999999999999999})]),/Invalid Date|NaN/)
  assert.doesNotMatch(usageStatus(model,[entry(active),local]),/279500|180542/)
  assert.doesNotMatch(usageStatus(model,[entry(active),{type:"branch_summary"}]),/279500|180542/)
  assert.doesNotMatch(usageStatus(model,[entry(active),{type:"message",message:{...message,stopReason:"error"}}]),/279500|180542/)
})

test("usage keeps tool estimates distinct and old frames have no invented rebuild budget",()=>{
  const estimate=usageStatus(model,[entry({epoch:0,estimated_tokens:41000,...budget})])
  assert.match(estimate,/估算.*41000/)
  assert.match(estimate,/\+238500/)
  assert.doesNotMatch(estimate,/实测|NaN/)
  const old=usageStatus(model,[entry(remote)])
  assert.match(old,/重建.*未知/)
  assert.doesNotMatch(old,/预警|200000|189000/)
})

function ui() {
  const events={},notes=[]
  const ctx={mode:"tui",hasUI:true,model,ui:{notify:(...args)=>notes.push(args)},sessionManager:{getBranch:()=>[]}}
  installRebuildWarning({on:(event,fn)=>events[event]=fn})
  const send=(n,options={},extra={})=>events.message_end({message:{...entry({...remote,rebuild_limit:1000,rebuild_tokens:n}).message,...extra}},{...ctx,...options})
  return {events,ctx,notes,send}
}
test("warn on approaching and reaching the rebuild limit without flooding tool loops",()=>{
  const {events,ctx,notes,send}=ui()
  send(799)
  assert.equal(notes.length,0)
  for(const n of [900,915,935,899,985,999]) send(n)
  assert.equal(notes.length,1)
  assert.match(notes[0][0],/90\.0%.*\/magpie usage/)
  assert.equal(notes[0][1],"warning")
  for (const n of [1000,1050,990,1110]) send(n)
  assert.equal(notes.length,2)
  assert.match(notes[1][0],/达到.*\/compact/)
  send(850); send(920)
  assert.equal(notes.length,2)
  send(849); send(920)
  assert.equal(notes.length,3)
  events.session_compact({},ctx)
  send(950)
  assert.equal(notes.length,4)
  events.session_tree({},{...ctx,sessionManager:{getBranch:()=>[entry({...remote,...budget})]}})
  assert.equal(notes.length,5)
  send(1150)
  assert.equal(notes.length,5)
  events.session_tree({},{...ctx,sessionManager:{getBranch:()=>[entry({...remote,...budget}),{type:"compaction"}]}})
  assert.equal(notes.length,5)
  send(1001)
  assert.equal(notes.length,6)
})
test("never warn on unrelated models, failed turns or noninteractive traffic",()=>{
  const {notes,send}=ui()
  send(1000,{mode:"rpc"})
  send(1000,{hasUI:false})
  send(1000,{model:{...model,id:"cindy-remote/other"}})
  for(const extra of [{stopReason:"error"},{stopReason:"aborted"},{provider:"other"},{role:"toolResult"}]) send(1000,{},extra)
  assert.equal(notes.length,0)
  send(1001)
  assert.equal(notes.length,1)
})

test("80% early warning and distinct 90% admission guard leave native continuations alone",()=>{
  const {notes,send}=ui()
  send(799)
  assert.equal(notes.length,0)
  for (const n of [800,801,899]) send(n)
  assert.equal(notes.length,1)
  assert.match(notes[0][0],/80\.0%.*\/magpie usage/)
  send(900)
  assert.equal(notes.length,2)
  assert.match(notes[1][0],/90\.0%.*\/compact/)
  const status=usageStatus(model,[entry({epoch:1,tokens:76721,window:272000,rebuild_limit:272000,rebuild_tokens:263648})])
  assert.match(status,/76721.*272000/)
  assert.match(status,/244800/)
  assert.match(status,/\/compact/)
})

test("remote thresholds warn independently of rebuild estimates and rearm only after a drop",()=>{
  const {events,ctx,notes}=ui()
  for (const tokens of [799,800,798,802,900,999,1000,740,800]) {
    events.message_end({message:entry({epoch:0,window:1000,tokens,rebuild_tokens:50,rebuild_limit:1000}).message},ctx)
  }
  assert.equal(notes.length,4)
  assert.ok(notes.every(([note])=>note.startsWith("远端上下文")))
  events.message_end({message:entry({epoch:1,window:1000,tokens:500,rebuild_tokens:950,rebuild_limit:1000}).message},ctx)
  assert.match(notes.at(-1)[0],/本地完整重建.*95\.0%/)
})
