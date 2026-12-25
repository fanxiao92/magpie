import test from "node:test"
import assert from "node:assert/strict"
import { turnDeadline } from "../src/turn-deadline.js"
import { readCheckpoint } from "../src/chat.js"
import { planBranch } from "../src/branch-summary.js"
import { createCheckpoints } from "../src/compact-checkpoints.js"

function clock(t) {
  let time=0
  const d=turnDeadline(undefined,{first_content:150,summary_idle:100,summary_total:260},()=>time)
  t.after(()=>d.finish())
  d.stage("waiting_completion")
  d.startSummary()
  return {d,at:value=>{time=value}}
}

test("private output buys idle time, cannot outrun the hard cap or change the foreground clock",t=>{
  const {d,at}=clock(t)
  for (const ms of [90,180,250]) { at(ms); d.summaryProgress("text") }
  at(260)
  assert.throws(()=>d.summaryProgress("text"),{name:"TimeoutError"})
  assert.equal(d.expired.deadline_kind,"summary_total")
  assert.equal(d.summaryMetrics().summary_progress_events,3)
  const other=clock(t)
  other.at(90)
  other.d.summaryProgress("thinking")
  other.at(170)
  assert.equal(other.d.checkpoint(),170)
  other.at(319)
  other.d.check()
  other.at(320)
  assert.throws(()=>other.d.content(),{name:"TimeoutError"})
  assert.equal(other.d.expired.deadline_kind,"first_content")
})

test("a repeated snapshot, background work, whitespace and status cannot keep a hidden part alive",async t=>{
  const {d,at}=clock(t)
  const text={type:"text",data:{text:"private",isFullText:true}}
  async function* events() {
    at(60); yield text
    at(120); yield text
    yield {type:"status",data:{turnRunning:true}}
    yield {type:"thinking",turnScope:"background",data:{stage:"delta",text:"other"}}
    yield {type:"thinking",data:{stage:"delta",text:" "}}
    at(160); yield {type:"done",data:{result:"private"}}
  }
  await assert.rejects(readCheckpoint(events(),d),{name:"TimeoutError"})
  assert.equal(d.expired.deadline_kind,"summary_idle")
  assert.equal(d.summaryMetrics().summary_progress_events,1)
})

test("only fresh nonempty foreground thinking and text deltas extend a private segment",async t=>{
  const {d,at}=clock(t)
  async function* events() {
    at(95); yield {type:"thinking",data:{stage:"delta",text:"private"}}
    at(181); yield {type:"text",data:{text:"answer"}}
    at(251); yield {type:"done",data:{result:"answer"}}
  }
  assert.equal(await readCheckpoint(events(),d),"answer")
  assert.equal(d.summaryMetrics().summary_progress_events,2)
  assert.equal(d.checkpoint(),251)
})

test("a slow checkpoint splits only unsent groups, preserves tool pairs and restores the same boundaries",()=>{
  const items=Array.from({length:12},(_,i)=>[
    {role:"assistant",text:"call"+i,tool_calls:[{id:String(i)}]},
    {role:"tool",tool_call_id:String(i),text:"result"+i+"x".repeat(1200)}
  ]).flat()
  const request={sessionKey:"s",transcript:[...items,{role:"user",text:"objective"},
    {role:"assistant",text:"latest"},{role:"user",text:"correction"}]}
  const make=()=>planBranch(request,12000,text=>text.length)
  const plan=make(), initial=plan.length
  assert.equal(initial,2)
  plan.refine(1,1000)
  assert.equal(plan.length,initial)
  plan.refine(1,136000)
  assert.equal(plan.length,3)
  const parts=Array.from({length:plan.length},(_,i)=>plan.prepare(i,"checkpoint"))
  for (let i=0;i<items.length;i+=2) {
    const group=JSON.stringify(items.slice(i,i+2))
    assert.equal(parts.filter(p=>p.includes(group)).length,1)
  }
  assert.match(plan.finish("checkpoint").prompt,/objective[\s\S]*latest[\s\S]*correction/)
  const store=createCheckpoints()
  store.segments("scope",8).save(1,"checkpoint",plan.splits)
  const progress=store.segments("scope",8)
  const next=make()
  next.restore(progress.splits)
  assert.equal(next.length,3)
  assert.equal(next.prepare(1,progress.text),parts[1])
  assert.equal(next.prepare(2,progress.text),parts[2])
  assert.throws(()=>make().restore([[1,9999]]))
})

test("a stale concurrent planner cannot send a segment after another writer publishes it",()=>{
  let now=0
  const store=createCheckpoints({now:()=>now,ttl:100})
  const a=store.segments("same",8), b=store.segments("same",8)
  const release=a.guard(1,true)
  assert.throws(()=>b.guard(1,true))
  a.save(1,"checkpoint")
  release()
  assert.throws(()=>b.guard(1,true))
  assert.equal(store.segments("same",8).completed,1)
  assert.equal(store.segments("other",8).completed,0)
  now=101
  const renewed=store.segments("same",8)
  assert.equal(renewed.completed,0)
  renewed.guard(1,true)()
})
