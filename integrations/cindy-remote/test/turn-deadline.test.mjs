import test from "node:test"
import assert from "node:assert/strict"
import { setTimeout as delay } from "node:timers/promises"
import { createPlugin } from "../src/plugin.js"
import { turnDeadline } from "../src/turn-deadline.js"
import { createMetadataCache } from "../src/metadata.js"
import { shareBackend } from "../src/backend.js"

const auth = { type:"api", key:"cindy-encrypted-local-session", metadata:{profile:"fixture",accountKey:"a"} }
const route = { id:"test", name:"test", model:"test", context:272000, output:100 }
const never = () => new Promise(() => {})
const text = value => ({ type:"text", data:{ text:value } })
async function* success() { yield {type:"done",data:{result:"OK"}} }

async function fixture({ getAuth = () => auth, catalog = () => [route], stream = success, make, deadlines } = {}) {
  const logs = []
  const plugin = createPlugin({directory:"fixture"}, {}, {
    diagnosticLog: line => logs.push(JSON.parse(line.slice(line.indexOf("{")))),
    createBackend: make || (() => ({catalog,stream})), deadlines,
  })
  const { fetch } = await plugin.auth.loader(getAuth)
  const ask = (stream = false, signal) => fetch("https://cindy-remote.invalid/v1/chat/completions",
    {method:"POST", signal, body:JSON.stringify({model:route.id,stream,messages:[{role:"user",content:"private-prompt"}]})})
  return {logs, ask, models: () => plugin.provider.models({}, {auth})}
}

for (const key of ["getAuth", "make", "catalog"]) test("stuck " + key + " is bounded, recoverable, and never sends", async () => {
  let calls = 0
  const f = await fixture({[key]: () => ++calls === 1 ? never() :
    key === "getAuth" ? auth : key === "make" ? { catalog:() => [route], stream:success } : [route],
    deadlines:{authorization:45,catalog_lookup:45}})
  const response = await f.ask()
  assert.equal(response.status,504)
  const end = f.logs.at(-1)
  assert.equal(end.reason,"timeout")
  assert.equal(end.deadline_kind,key === "catalog" ? "catalog_lookup" : "authorization")
  assert.equal(end.deadline_ms,45)
  assert.ok(end.deadline_lag_ms >= 0)
  assert.ok(Number.isSafeInteger(end.loop_lag_ms) && end.loop_lag_ms >= 0)
  assert.equal(end.slow_polls,0)
  assert.equal(end.model_send_attempts,0)
  assert.equal(end.replayed,false)
  assert.doesNotMatch(JSON.stringify(end)+await response.text(),/private-prompt/)
  await delay(15)
  assert.equal((await f.ask()).status,200)
})

test("model listing has a deadline and drops a stalled discovery", async () => {
  let first
  const f = await fixture({catalog:signal => first ? [route] : (first = signal,never()),deadlines:{catalog_lookup:40}})
  await assert.rejects(f.models(),{name:"TimeoutError"})
  assert.equal(first.aborted,true)
  assert.ok((await f.models()).test)
})

test("a cancelled auth lookup does not create a backend after late success",async () => {
  const authGate = Promise.withResolvers(), entered = Promise.withResolvers(), ctl = new AbortController()
  let made = false
  const f = await fixture({getAuth:()=>{entered.resolve();return authGate.promise},make:()=>{made=true}})
  const pending = f.ask(true,ctl.signal)
  await entered.promise
  ctl.abort()
  await pending
  authGate.resolve(auth)
  await delay(5)
  assert.equal(made,false)
  assert.equal(f.logs.at(-1).reason,"cancelled")
  assert.equal(f.logs.at(-1).deadline_kind,undefined)
})

for (const streaming of [false,true]) test("no visible output times out once, stream="+streaming,async () => {
  let attempts = 0
  const f = await fixture({deadlines:{first_content:55},async *stream(_r,_q,signal,d) {
    attempts++
    d.stage("waiting_completion")
    d.mark({send_dispatched:true,send_acknowledged:true})
    yield {type:"status",data:{}}
    yield {type:"thinking",data:{text:"internal"}}
    yield text("")
    await delay(5000,null,{signal})
  }})
  const response = await f.ask(streaming)
  const body = await response.json()
  assert.equal(response.status,409)
  assert.equal(body.error.reason,"timeout")
  assert.equal(body.error.stage,"waiting_completion")
  assert.equal(f.logs.at(-1).deadline_kind,"first_content")
  assert.equal(f.logs.at(-1).model_send_attempts,1)
  assert.equal(f.logs.filter(x=>x.event==="failure").length,1)
  assert.equal(attempts,1)
})

test("a healthy long stream survives past its first-content budget",async () => {
  const f = await fixture({deadlines:{first_content:90},async *stream(_r,_q,signal,d) {
    d.stage("waiting_completion")
    yield text("first")
    await delay(145,null,{signal})
    yield text("second")
    yield {type:"done",data:{}}
  }})
  const answer = await (await f.ask(true)).text()
  assert.match(answer,/second/)
  assert.equal(f.logs.at(-1).event,"complete")
})

test("disconnect releases a stream paused at its first yield without another pull",async()=>{
  const ctl = new AbortController()
  let releases = 0
  const f = await fixture({async *stream() {
    try { yield text("one"); yield text("two") } finally { releases++ }
  }})
  const response = await f.ask(true,ctl.signal)
  ctl.abort()
  await assert.rejects(response.text())
  await delay(5)
  assert.equal(releases,1)
  assert.equal(f.logs.at(-1).reason,"cancelled")
})

test("whitespace cannot turn a stalled stream into a successful completion",async()=>{
  const f = await fixture({deadlines:{first_content:70},async *stream(_r,_q,signal,d) {
    d.stage("waiting_completion")
    yield text("  ")
    await delay(2000,null,{signal})
  }})
  const response = await f.ask(true)
  const body = await response.text()
  assert.match(body,/timeout/)
  assert.doesNotMatch(body,/\[DONE\]/)
  assert.equal(f.logs.at(-1).stream_outcome,"failure")
})

test("late timers cannot let a retry or delayed stage restart the budget", () => {
  let now = 0
  const d = turnDeadline(undefined, {first_content:150,authorization:20}, () => now)
  now = 15
  d.stage("opening")
  now = 130
  d.stage("retry_wait")
  now = 169
  d.stage("authorization")
  assert.throws(()=>d.check(),{name:"TimeoutError"})
  assert.deepEqual(d.expired,{deadline_kind:"first_content",deadline_ms:150,deadline_lag_ms:19})
  d.finish()
})

test("only a completed summary part renews the invisible checkpoint budget", () => {
  let now = 0
  const d = turnDeadline(undefined,{first_content:100},()=>now)
  d.stage("waiting_completion")
  now = 80
  d.checkpoint()
  now = 150
  d.check()
  now = 185
  assert.throws(()=>d.content(),{name:"TimeoutError"})
  d.finish()
})

test("a shared metadata lease ends only when the last waiter leaves",async()=>{
  const cache = createMetadataCache()
  const a = new AbortController(), b = new AbortController()
  let lease
  const get = signal => cache.get("m", shared=>{lease=shared;return never()},{signal})
  const first = get(a.signal), second = get(b.signal)
  a.abort()
  await assert.rejects(first)
  assert.equal(lease.aborted,false)
  b.abort()
  await assert.rejects(second)
  assert.equal(lease.aborted,true)
  assert.deepEqual((await cache.get("m",()=>({rows:[route]}))).rows,[route])
})

test("a delayed connection granted after cancellation is released once",async t=>{
  const entered = Promise.withResolvers(), release = Promise.withResolvers()
  const ctl = new AbortController()
  let closed = 0
  const backend = shareBackend({bridge:{close(){}},account:{},region:"cn",
    list:()=>({shares:[{shareId:"s",status:"active"}]}),
    connect:()=>{entered.resolve();return release.promise}})
  t.after(()=>backend.close())
  const request = backend.stream({shareId:"s"},{},ctl.signal).next()
  await entered.promise
  ctl.abort()
  await assert.rejects(request,{name:"AbortError"})
  release.resolve({close(){closed++}})
  await delay(5)
  assert.equal(closed,1)
})

test("tool acknowledgement owns one first-output window, including poll backoff",()=>{
  let now=0
  const d=turnDeadline(undefined,{first_content:150,tool_first_content:120},()=>now)
  try {
    d.stage("sending")
    now=80
    d.toolReply()
    d.stage("waiting_completion")
    now=145
    d.toolReply()
    d.stage("poll_resume_wait")
    now=199
    d.check()
    now=200
    assert.throws(()=>d.check(),{name:"TimeoutError"})
    assert.equal(d.expired.deadline_kind,"tool_first_content")
    assert.equal(d.expired.deadline_ms,120)
  } finally { d.finish() }
})

test("a late tool receipt cannot resurrect an expired clock or restart visible output",()=>{
  for (const visible of [false,true]) {
    let now=0
    const d=turnDeadline(undefined,{first_content:150},()=>now)
    try {
      if (visible) d.content()
      now=151
      if (visible) {
        d.toolReply()
        now=999999
        d.check()
        assert.equal(d.toolMetrics(),undefined)
      } else {
        assert.throws(()=>d.toolReply(),{name:"TimeoutError"})
        assert.equal(d.expired.deadline_kind,"first_content")
      }
    } finally { d.finish() }
  }
})

const running = {t:"state",state:{turnRunning:true,currentTurnId:"original"}}
const thinking = {t:"event",event:{type:"thinking",data:{stage:"delta",text:"private reasoning"}}}
const compacted = {t:"event",event:{type:"compact_boundary",data:{trigger:"auto",preTokens:240000,postTokens:42000}}}
for(const event of [thinking,compacted]) test("real foreground activity resets the tool idle budget: "+event.event.type,()=>{
  let now=0
  const d=turnDeadline(undefined,{},()=>now)
  try {
    d.toolReply()
    d.stage("waiting_completion")
    now=146315
    d.observeTool(running)
    d.observeTool(event)
    now=170000
    d.check()
    assert.equal(d.toolMetrics().tool_extension_ms,146315)
    now=296314
    d.observeTool(running)
    d.observeTool(compacted===event?compacted:{t:"event",event:{type:"status",data:{}}})
    d.check()
    now++
    assert.throws(()=>d.check(),{name:"TimeoutError"})
    assert.equal(d.expired.deadline_kind,"tool_first_content")
    assert.equal(d.toolMetrics().tool_idle_ms,150000)
    assert.equal(d.toolMetrics().tool_renewals,1)
    assert.doesNotMatch(JSON.stringify(d.toolMetrics()),/private|original/)
  } finally { d.finish() }
})

for(const mode of ["idle","stale","stale state","unchanged","missing","late","changed turn","background","backoff","invalid boundary","abort"]) {
  test("no activity extension for "+mode,()=>{
    let now=0
    const ctl=new AbortController()
    const d=turnDeadline(ctl.signal,{},()=>now)
    try {
      d.toolReply()
      d.stage("waiting_completion")
      if (mode==="stale state" || mode==="changed turn") d.observeTool(running)
      now=mode==="stale"?119999:149000
      if (mode==="unchanged") {
        for(let i=0;i<77;i++) d.observeTool({t:"event",event:{type:"status",data:{contextTokens:241000}}})
      } else if(mode==="background") d.observeTool({...thinking,event:{...thinking.event,turnScope:"background"}})
      else if(mode==="invalid boundary") d.observeTool({t:"event",event:{type:"compact_boundary",data:{trigger:"auto"}}})
      else if(mode!=="late") d.observeTool(thinking)
      now=149999
      if (mode==="idle") d.observeTool({t:"state",state:{turnRunning:false}})
      else if(mode==="changed turn") d.observeTool({t:"state",state:{turnRunning:true,currentTurnId:"other"}})
      else if(!["missing","stale state"].includes(mode)) d.observeTool(running)
      if(mode==="backoff") d.stage("poll_resume_wait")
      if(mode==="abort") ctl.abort()
      now=150000
      if(mode==="late") d.observeTool(thinking)
      assert.throws(()=>d.check(),{name:mode==="abort"?"AbortError":"TimeoutError"})
      assert.equal(d.toolMetrics().tool_extension_ms,0)
    } finally { d.finish() }
  })
}

test("the absolute tool cap includes setup, survives retries and wins over fresh thinking",()=>{
  let now=0
  const d=turnDeadline(undefined,{},()=>now)
  try {
    d.stage("waiting_completion")
    now=40000
    d.toolReply()
    for (now of [140000,169001,250000,359999]) {
      d.observeTool(running)
      d.observeTool(thinking)
      d.stage("poll_resume_wait")
      d.stage("waiting_completion")
      d.toolReply()
      d.check()
    }
    now=360000
    d.observeTool(compacted)
    assert.throws(()=>d.check(),{name:"TimeoutError"})
    assert.equal(d.expired.deadline_kind,"tool_total")
    assert.equal(d.expired.deadline_ms,360000)
    assert.equal(d.toolMetrics().tool_wait_ms,320000)
    assert.equal(d.toolMetrics().tool_idle_ms,1)
    assert.equal(d.toolMetrics().tool_compacted,false)
  } finally {d.finish()}
})

test("completed private segments cannot reset the original tool request cap",()=>{
  let now=0
  const d=turnDeadline(undefined,{},()=>now)
  try {
    d.toolRequest()
    for(const time of [110000,220000,330000]) {
      d.stage("waiting_completion")
      d.startSummary()
      now=time
      d.checkpoint()
    }
    d.stage("waiting_completion")
    d.toolReply()
    now=359999
    d.observeTool(running)
    d.observeTool(compacted)
    d.check()
    now++
    assert.throws(()=>d.check(),{name:"TimeoutError"})
    assert.equal(d.expired.deadline_kind,"tool_total")
  } finally { d.finish() }
})

for (const mode of ["background","child","zero","growth","changed","stopped","late","snapshot","blank","visible","backoff"]) {
  test("tool idle clock ignores noise, inactive runs and late work: "+mode,()=>{
    let now=0
    const d=turnDeadline(undefined,{},()=>now)
    try {
      d.toolReply()
      d.stage("waiting_completion")
      d.observeTool(running)
      now=149999
      d.observeTool(running)
      const event=structuredClone(compacted)
      if (mode==="background") event.event.turnScope="background"
      if (mode==="child") event.event.agentMeta={parentUuid:"parent"}
      if (mode==="zero") event.event.data.postTokens=0
      if (mode==="growth") event.event.data.postTokens=250000
      if (mode==="changed") d.observeTool({t:"state",state:{turnRunning:true,currentTurnId:"other"}})
      if (mode==="stopped") d.observeTool({t:"state",state:{turnRunning:false}})
      if (mode==="late") now++
      if (mode==="visible") d.content()
      if (mode==="backoff") d.stage("poll_resume_wait")
      if (mode==="snapshot" || mode==="blank") event.event={type:"thinking",data:{stage:"delta",isFullText:mode==="snapshot",text:mode==="blank"?"    ":"snapshot"}}
      d.observeTool(event)
      now=150000
      if (mode==="visible") d.check()
      else assert.throws(()=>d.check(),{name:"TimeoutError"})
      assert.equal(d.toolMetrics().tool_renewals,0)
    } finally { d.finish() }
  })
}

test("binding a tool cap never restarts an existing authorization deadline",()=>{
  let now=0
  const d=turnDeadline(undefined,{},()=>now)
  try {
    now=19000
    d.toolRequest()
    now=20000
    assert.throws(()=>d.check(),{name:"TimeoutError"})
    assert.equal(d.expired.deadline_kind,"authorization")
  } finally { d.finish() }
})

test("an active fourth summary crosses 360s without buying another foreground budget",()=>{
  let now=0
  const d=turnDeadline(undefined,{},()=>now)
  try {
    d.toolRequest()
    now=5000
    d.startBatch(4)
    for(const [i,at] of [75000,169667,296207,421000,530000].entries()) {
      d.stage("waiting_completion")
      if (i===3) now=299204
      d.startSummary()
      if (i===3) {
        now=359960
        d.summaryProgress("text")
        now=360001
        d.check()
        assert.equal(d.summaryMetrics().summary_idle_ms,41)
      }
      now=at
      d.updateBatch(4-i,d.checkpoint())
    }
    assert.equal(d.summaryMetrics().summary_batch_ms,525000)
    d.toolReply()
    for(const at of [650000,770000,884999]) {
      now=at
      d.observeTool(running)
      d.observeTool(thinking)
      d.check()
    }
    now=885000
    assert.throws(()=>d.check(),{name:"TimeoutError"})
    assert.equal(d.expired.deadline_kind,"tool_total")
  } finally { d.finish() }
})

test("adaptive batch grows only on verified checkpoints and stays capped during text",()=>{
  let now=0
  const d=turnDeadline(undefined,{summary_batch_total:800000},()=>now)
  try {
    d.toolRequest()
    d.startBatch(2)
    d.startSummary()
    const before=d.summaryMetrics().summary_batch_budget_ms
    now=120000
    d.summaryProgress("text")
    assert.equal(d.summaryMetrics().summary_batch_budget_ms,before)
    d.updateBatch(4,d.checkpoint())
    assert.equal(d.summaryMetrics().summary_batch_budget_ms,800000)
    for (let i=3;i>0;i--) {
      d.startSummary()
      now+=110000; d.summaryProgress("text")
      now+=85000; d.updateBatch(i,d.checkpoint())
    }
    d.startSummary()
    now=799999;d.summaryProgress("thinking")
    d.startBatch(8)
    now++
    assert.throws(()=>d.check(),{name:"TimeoutError"})
    assert.equal(d.expired.deadline_kind,"summary_batch")
  } finally {d.finish()}
})

test("a private batch still expires on silence and cannot revive an expired foreground",()=>{
  for(const inside of [true,false]){
    let now=0
    const d=turnDeadline(undefined,{},()=>now)
    try {
      d.stage("waiting_completion")
      d.toolRequest()
      if (inside) {d.startBatch(6);d.startSummary()}
      now=150001
      assert.throws(()=>d.startBatch(6),{name:"TimeoutError"})
      assert.equal(d.expired.deadline_kind,inside?"summary_idle":"first_content")
    } finally {d.finish()}
  }
})
