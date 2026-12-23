import test from "node:test"
import assert from "node:assert/strict"
import { receivedShares } from "../src/core/cindy-shares.js"
import { cindyRequest } from "../src/core/cindy-account.js"
import { createDiagnostics } from "../src/diagnostics.js"
import { recoveryEvents } from "../src/recovery.js"

function fixture(codes, options={}) {
  const logs=[], waits=[], methods=[], ctl=new AbortController()
  const diagnostics=createDiagnostics({write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
  const account={accessToken:"private-fixture",endpoints:{region:"cn",link:"https://offline.invalid"},
    async fetch(_,init) {
      methods.push(init.method)
      const status=codes.shift()
      if (status instanceof Error) throw status
      return status===200 ? Response.json({shares:[]}) :
        new Response("private body",{status,headers:options.headers})
    }}
  const list=()=>receivedShares(account,null,{diagnostics,signal:ctl.signal,wait:async ms=>{
    waits.push(ms)
    options.onWait?.(ctl,account)
  }})
  async function* operation(){
    diagnostics.stage("authorization")
    await list()
    yield {type:"done"}
  }
  async function run(){
    try {
      for await(const _ of recoveryEvents(operation,{diagnostics,signal:ctl.signal,
        wait:()=>{throw Error("outer replay")}})) {}
      return diagnostics.complete()
    } catch (error) {return diagnostics.fail(error)}
  }
  return {run,waits,logs,methods,account,ctl,diagnostics}
}

for(const [status,reason,count] of [[401,"authentication_failed",1],[403,"authorization_revoked",1],
  [400,"authorization_rejected",1],[408,"timeout",3],[429,"rate_limited",3],[500,"upstream_unavailable",3],
  [502,"upstream_unavailable",3],[503,"upstream_unavailable",3],[504,"timeout",3]]) {
  test("a share listing preserves HTTP "+status+" without another model attempt",async()=>{
    const f=fixture([status,status,status])
    const end=await f.run()
    assert.equal(end.reason,reason)
    assert.equal(end.upstream_status,status)
    assert.equal(end.authorization_step,"share_list")
    assert.equal(end.model_send_attempts,0)
    assert.equal(end.replayed,false)
    assert.equal(end.attempt,1)
    assert.deepEqual(f.methods,Array(count).fill("GET"))
    assert.deepEqual(f.waits,count===3?[1000,3000]:[])
    assert.equal(f.logs.filter(x=>x.event==="authorization_retry").length,count-1)
    assert.doesNotMatch(JSON.stringify(f.logs),/private|offline.invalid/)
  })
}

test("an explicit rate-limit wait is respected or left to the caller",async()=>{
  for(const [header,expected] of [["4",[4000]],["60",[]]]) {
    const f=fixture([429,200],{headers:{"Retry-After":header}})
    const result=await f.run()
    assert.deepEqual(f.waits,expected)
    assert.equal(result.event,expected.length?"complete":"failure")
  }
})

test("transient reads recover without an outer replay",async()=>{
  const f=fixture([Object.assign(Error("private"),{code:"ECONNRESET"}),503,200])
  const end=await f.run()
  assert.equal(end.authorization_recovered,true)
  assert.equal(end.authorization_retries,2)
  assert.equal(end.attempt,1)
  assert.equal(end.model_send_attempts,0)
  assert.equal(end.event,"complete")
})

test("cancellation ends the listing before retry",async()=>{
  const f=fixture([502,200],{onWait:ctl=>ctl.abort()})
  assert.equal((await f.run()).reason,"cancelled")
  assert.equal(f.methods.length,1)
})

test("a changed source login is rechecked before the next listing",async()=>{
  const f=fixture([502,200],{onWait:(_,account)=>{
    account.sessionBridge={getAccessToken:()=>{throw Object.assign(Error("private"),{statusCode:403})}}
  }})
  const end=await f.run()
  assert.equal(end.reason,"authorization_revoked")
  assert.equal(end.authorization_step,"credential")
  assert.equal(f.methods.length,1)
})

test("a failed credential refresh or write cannot be retried by the listing policy",async()=>{
  const f=fixture([503,200])
  await assert.rejects(cindyRequest(f.account,null,"/test",{shareList:true,method:"POST",body:{}}),{upstreamStatus:503})
  assert.deepEqual(f.methods,["POST"])
  let checks=0
  f.account.sessionBridge={getAccessToken(){checks++;throw Object.assign(Error("private"),{upstreamStatus:503})}}
  const end=await f.run()
  assert.equal(end.authorization_step,"credential")
  assert.equal(end.upstream_status,503)
  assert.equal(checks,1)
  assert.equal(f.waits.length,0)
})

test("end-to-end listing failure keeps a pending tool and exposes only safe details",async()=>{
  const { createPlugin } = await import("../src/plugin.js")
  const { shareBackend } = await import("../src/backend.js")
  const f=fixture([502,502,502])
  const logs=[]
  const backend=shareBackend({bridge:{close(){}},account:f.account,region:"cn",authWait:async()=>{}})
  const plugin=createPlugin({directory:"fixture"},{},{createBackend:()=>backend,
    diagnosticLog:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
  const auth={type:"api",key:"cindy-encrypted-local-session",metadata:{accountKey:"k",profile:"fixture"}}
  const {fetch}=await plugin.auth.loader(()=>auth)
  try {
    const response=await fetch("https://offline.invalid/v1/chat/completions",{method:"POST",body:JSON.stringify({
      model:"test",messages:[{role:"user",content:"private task"},{role:"assistant",content:null,
        tool_calls:[{id:"call-1",type:"function",function:{name:"read",arguments:"{}"}}]},
        {role:"tool",tool_call_id:"call-1",content:"private output"}]})})
    const data=await response.json()
    assert.equal(response.status,502)
    assert.equal(data.error.reason,"upstream_unavailable")
    assert.equal(data.error.upstream_status,502)
    assert.match(data.error.message,/auth_step=share_list/)
    assert.equal(logs.at(-1).tool_result_pending,true)
    assert.equal(logs.at(-1).model_send_attempts,0)
    assert.deepEqual(f.methods,["GET","GET","GET"])
    assert.doesNotMatch(JSON.stringify([data,logs]),/private|offline.invalid/)
  } finally { backend.close() }
})
