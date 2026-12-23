import test from "node:test"
import assert from "node:assert/strict"
import { checkRebuild } from "../src/rebuild.js"

test("only a fresh, oversized Astra transcript asks Pi to compact", async () => {
  const route = { agentKind:"pi", model:"chatgpt/gpt-6.3-astra", context:272000 }
  const request = { prompt:" x".repeat(280000)+"<|endoftext|>" }
  await assert.rejects(checkRebuild(route, request), { status:400, code:"context_length_exceeded" })
  assert.ok(await checkRebuild(route, request, {state:{}}) > route.context)
  await checkRebuild({...route,context:436000}, request)
  await checkRebuild({...route,agentKind:"codex"}, request)
  await checkRebuild(route, {prompt:" ".repeat(1100000)})
})

test("a fresh 263648-token reconstruction stops before inference but a parked run continues",async()=>{
  const route={agentKind:"pi",model:"chatgpt/gpt-6.3-astra",context:272000}
  const req={prompt:" x".repeat(263648)},log={}
  await assert.rejects(checkRebuild(route,req,undefined,{mark:v=>Object.assign(log,v)}),err=>
    err.status===400 && err.code==="context_length_exceeded" && /Context window exceeded.*263648.*244800.*272000.*No inference sent/.test(err.message))
  assert.equal(log.rebuild_threshold,244800)
  assert.equal(log.rebuild_estimate,263648)
  assert.equal(log.rebuild_limit,272000)
  assert.equal(log.rebuild_blocked,true)
  assert.equal(await checkRebuild(route,req,{state:{}}),263648)
  assert.equal(await checkRebuild({...route,context:436000},req),263648)
})

test("90% is an inclusive admission boundary, with instructions and no fabricated context usage",async()=>{
  for (const limit of [10000,10001,272000,436000,872000]) {
    const route={agentKind:"pi",model:"gpt-6.3-astra",context:limit}
    const threshold=Math.ceil(limit*0.9)
    const req={prompt:" x".repeat(threshold-2),instructions:" hi"}
    assert.equal(await checkRebuild(route,req),threshold-1)
    await assert.rejects(checkRebuild(route,{...req,instructions:" hi hi"}),{status:400,code:"context_length_exceeded"})
    assert.equal(req.summaryPlan,undefined)
  }
})

test("516 messages at 333567 tokens preserve the latest result and user instruction",async()=>{
  const {renderHistory}=await import("../src/rebuild-budget.js")
  const {countTokens}=await import("gpt-tokenizer/encoding/o200k_base")
  const transcript=[{role:"user",text:"initial task"}]
  for (let i=0;i<257;i++) {
    const id="id-"+i
    const text=i===256?"latest actual result":Array.from({length:399},(_,j)=>" "+(100000+i*400+j)).join("")
    transcript.push({role:"assistant",text:"",tool_calls:[{id,name:"read",arguments:{i}}]},
      {role:"tool",tool_call_id:id,text})
  }
  transcript.push({role:"user",text:"keep this instruction"})
  const padding=333567-countTokens(renderHistory(transcript))
  assert.ok(padding>=0)
  transcript[0].text+=" pad".repeat(padding)
  const request={transcript,sessionKey:["local","child"],prompt:renderHistory(transcript)}
  assert.equal(transcript.length,516)
  assert.equal(countTokens(request.prompt),333567)
  const marks={}
  await checkRebuild({agentKind:"pi",context:272000},request,{}, {mark:x=>Object.assign(marks,x)})
  assert.ok(marks.rebuild_estimate>=272000)
  assert.equal(marks.rebuild_threshold,244800)
  const plan=request.branchPlan
  assert.equal(plan.length,2)
  for(let i=0;i<plan.length;i++) {
    const part=plan.prepare(i,i?"checkpoint":"")
    assert.ok(countTokens(part)<244800)
    assert.doesNotMatch(part,/latest actual result|keep this instruction/)
  }
  const result=plan.finish("summary")
  assert.match(result.prompt,/latest actual result[\s\S]*keep this instruction/)
  assert.equal(result.tokens,countTokens(result.prompt))
  assert.ok(result.tokens<244800)
})
