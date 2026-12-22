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
