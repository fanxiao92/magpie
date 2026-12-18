import test from "node:test"
import assert from "node:assert/strict"
import { sharedModels } from "../src/catalog.js"
import { askCindyShare } from "../src/core/cindy-agent.js"

function rows(extra={}) {
  const model = {id:"chatgpt/test",contextWindow:272000,contextWindowMax:872000,maxOutput:128000,efforts:["xhigh"],...extra}
  return sharedModels({providers:[{id:"p",models:{pi:[model]}}]}, {providerId:"p",shareId:"s",owner:{displayName:"fixture"}})
}
test("Pi tier routes preserve native model, limits and default ID",()=>{
  const list=rows()
  assert.deepEqual(list.map(r=>r.id),["fixture/pi/test","fixture/pi/test-ctx-436000","fixture/pi/test-ctx-872000"])
  assert.deepEqual(list.map(r=>r.context),[272000,436000,872000])
  assert.equal(new Set(list.map(r=>r.legacyId)).size,3)
  for(const r of list) {
    assert.equal(r.model,"chatgpt/test")
    assert.deepEqual(r.efforts,["xhigh"])
  }
  assert.equal(rows({contextWindowOverride:200000}).length,1)
  assert.equal(rows({contextWindowMax:undefined}).length,1)
})
for(const limit of [272000,436000,undefined]) test("verify before inference: "+limit,async()=>{
  const ops=[]
  let poll=0
  const connection={async invoke(_, [op]) {
    ops.push(op)
    if(op.op!=="poll") return {}
    const {runId,cursor}=op.runs[0]
    const callId=ops.filter(x=>x.op==="call").at(-1)?.callId
    const frames=[
      [{t:"started",handle:{}}],
      [{t:"result",callId,ok:true,value:{maxTokens:limit,rawMaxTokens:limit}}],
      [{t:"result",callId,ok:true},{t:"event",event:{type:"done",data:{result:"ok"}}}]
    ][poll++]
    if(!frames) throw Error("extra poll")
    const data=Buffer.from(frames.map(x=>JSON.stringify(x)+String.fromCharCode(10)).join(""))
    return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
  }}
  const run=async()=>{for await(const _ of askCindyShare(connection,{model:"chatgpt/test",providerId:"p",prompt:"hello",contextWindowBudget:436000,
    caps:{agents:[{kind:"pi",available:true}],localApplication:true,virtualWorkspace:true}})){}}
  if(limit===436000) await run()
  else await assert.rejects(run,{code:"context_budget_unavailable"})
  assert.equal(ops[0].payload.json.options.contextWindowBudget,436000)
  assert.deepEqual(ops.filter(x=>x.op==="call").map(x=>x.method),limit===436000?["getContextUsage","send"]:["getContextUsage"])
  assert.equal(ops.at(-1).op,"close")
})
