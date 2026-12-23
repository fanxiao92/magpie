import test from "node:test"
import assert from "node:assert/strict"
import { cindyRequest } from "../src/core/cindy-account.js"
import { createCindySessionBridge } from "../src/core/cindy-session.js"
import { createDiagnostics } from "../src/diagnostics.js"

const options = () => ({ shareList:true, signal:AbortSignal.timeout(1200), readTimeoutMs:15,
  diagnostics:createDiagnostics({write(){}}), wait:async()=>{} })

for (const stalled of ["headers","body"]) test("a stalled share GET reserves another read: "+stalled,async()=>{
  let reads=0, attempts=0, old
  const opts=options()
  const account={provider:{id:"local"},endpoints:{link:"https://offline.invalid"},async fetch(url,init){
    assert.equal(init.method,"GET")
    if(++attempts===2) return Response.json({shares:[]})
    old=init.signal
    const slow=()=>new Promise(()=>{})
    return stalled==="headers"?slow():{ok:true,json:slow}
  }}
  const guard=setTimeout(()=>{},1600)
  try {
    const result=await Promise.race([cindyRequest(account,{async getAuth(){reads++;return {auth:{apiKey:"fixture"}}}},"/shares",opts),
      new Promise((_,reject)=>opts.signal.addEventListener("abort",()=>reject(Error("outer deadline exhausted"))))])
    assert.deepEqual(result.shares,[])
    assert.equal(old.aborted,true)
    assert.equal(reads,2)
    const d=opts.diagnostics.complete()
    assert.equal(d.authorization_retries,1)
    assert.equal(d.authorization_recovered,true)
    assert.ok(d.auth_share_list_ms>=10 && d.auth_credential_ms>=0)
    assert.equal(d.model_send_attempts,0)
  } finally {clearTimeout(guard)}
})

test("the live authorization phase is retained at an outer timeout",()=>{
  let now=0
  const d=createDiagnostics({now:()=>now,write(){}})
  d.authPhase("credential"); now=4; d.authPhase("refresh"); now=20001
  const row=d.fail(new DOMException("","TimeoutError"))
  assert.equal(row.auth_credential_ms,4)
  assert.equal(row.auth_refresh_ms,19997)
  assert.equal(row.authorization_step,"refresh")
})

test("asynchronous vault reads revalidate logout on a warm token",async()=>{
  const key=JSON.stringify(["cn","sample"])
  let signedOut=false,refreshes=0
  const store={async read(n){
    if(n.includes("session"))return {version:1,realm:"cn",deviceId:"device",refreshToken:"r"}
    if(n.includes("accounts"))return {version:1,activeAccountKey:key,resources:{[key]:{metadata:{membershipId:"sample"},realm:"cn",refreshToken:"r"}},passports:{}}
    if(n.includes("tombstones"))return {version:1,accountKeys:signedOut?[key]:[]}
    throw Object.assign(Error("absent"),{code:"ENOENT"})
  },async write(){},close(){}}
  const bridge=await createCindySessionBridge({profile:"."},{store,withLock:fn=>fn(),client:{
    async refresh(){refreshes++;return {membership:{id:"sample"},accessToken:"fixture",refreshToken:"r"}}
  }})
  try {
    assert.equal(await bridge.getAccessToken(),"fixture")
    signedOut=true
    await assert.rejects(bridge.getAccessToken(),/signed out/)
    assert.equal(refreshes,1)
  }finally{bridge.close()}
})
