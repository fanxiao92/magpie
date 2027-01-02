import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { stableAliases } from "../src/catalog.js"
import { renewDelegation } from "../src/agent-net-health.js"
import { createDirectory, mergeDirectories } from "../src/provider-directory.js"
import { shareBackend } from "../src/backend.js"
import { bindPluginRun, pluginModels } from "../src/plugin-engine.js"
import { clientOnlyReply } from "../src/core/cindy-agent.js"
import { REMOTE_AGENT_CHANNEL as channel } from "../src/core/cindy-upstream/link.js"
import { createDiagnostics } from "../src/diagnostics.js"
import { chatResponse } from "../src/chat.js"
import { createPlugin } from "../src/plugin.js"
const network={v:2,server:"https://example.test",networkId:"account:fixture",region:"cn",hostDeviceId:"host",rootPublicKey:"pinned"}
const row={shareId:randomUUID(),memberId:randomUUID(),status:"active",deviceName:"owner",owner:{displayName:"supplier",region:"cn"},hostDeviceId:"host",hostOnline:true,hostCapable:true,providerId:"builtin",providerLabel:"native"}
const engine={...row,network,shareId:randomUUID(),providerId:"acp-plugin:fixture",providerLabel:"plugin"}
const caps={version:1,localApplication:true,pluginEngines:true,virtualWorkspace:true,agents:[{kind:"pi",available:true}],uploadChunkBytes:65536,maxPayloadBytes:67108864,maxRuns:4}
const view={providerId:engine.providerId,availability:{state:"available"},remoteUse:{supported:true,enabled:true,shareSupported:true},models:[{id:"gemini",displayName:"model"},{id:"opus"}]}
function aliases() {
  const data={pin:async route=>{data.route=route}}
  return ()=>stableAliases(async()=>data)
}
test("stable existing alias survives reordered, missing and renamed sources across restart",async()=>{
  const restart=aliases()
  const base=await restart()([row])
  const both=await restart()([engine,row])
  assert.equal(base.get(row.shareId),"supplier")
  assert.equal(both.get(row.shareId),"supplier")
  assert.equal(both.get(engine.shareId),"supplier/plugin")
  assert.equal((await restart()([{...engine,providerLabel:"changed"}])).get(engine.shareId),"supplier/plugin")
})
test("overlapping network claims quarantine only the conflicted share",()=>{
  assert.deepEqual(mergeDirectories([engine],[row,{...engine,network:undefined}]),[row])
  assert.throws(()=>mergeDirectories([row],[row]))
})
test("a verified linked origin is used even before membership discovery is supported",async()=>{
  let reads=0,requests=0,t=100,closed=0,pinned
  const account={sessionBridge:{accountKey:"fixture"},device:{id:"stable"},endpoints:{region:"cn"}}
  const sdk={joinRouteAcceptable:r=>r.server===network.server,identityFromSeed:()=>({}),
    createProviderShareMembershipReader:()=>({read:async()=>{reads++;return null}}),
    AgentNetSharingClient:class {
      constructor(o){assert.equal(o.base,network.server)}
      request(){requests++;return {shares:[]}}
      close(){closed++}
    }}
  const directory=await createDirectory(account,{sdk,bases:{cn:network.server},now:()=>t,store:async key=>
    key.includes("business")?{seed:"test",pin:async v=>{pinned=v}}:{route:network}})
  await directory.read(undefined,[row])
  assert.equal(pinned.origins.length,1)
  await directory.read(undefined,[row])
  assert.equal(reads,1)
  assert.equal(requests,2)
  t+=300_000
  await directory.read(undefined,[row])
  assert.equal(reads,2)
  account.sessionBridge.accountKey="other"
  assert.throws(()=>directory.read())
  directory.close()
  assert.equal(closed,1)
})
test("membership directory has no authority to select an arbitrary card endpoint",async()=>{
  const calls=[]
  const sdk={joinRouteAcceptable:()=>true,identityFromSeed:()=>({}),
    createProviderShareMembershipReader:()=>({read:async()=>[{...network,server:"https://wrong.invalid"}]}),
    AgentNetSharingClient:class {
      constructor(o){calls.push(o.base)}
      request(){throw Object.assign(Error("test"),{status:403})}
      close(){}
    }}
  const directory=await createDirectory({sessionBridge:{accountKey:"f"},device:{id:"stable"}},
    {sdk,bases:{cn:network.server},store:async()=>({seed:"test"})})
  const list=await directory.read()
  assert.deepEqual(calls,[network.server])
  assert.equal(list.failed,true)
  assert.deepEqual(list.shares,[])
  directory.close()
})
test("ACP visibility is the intersection of share, engine and member permissions",()=>{
  const models=pluginModels([view],engine,caps)
  assert.equal(models.length,2)
  assert.ok(models.every(m=>!m.toolCall && !m.supportsImageInput))
  assert.equal(pluginModels([{...view,hostToolsOnly:true}],engine,{...caps,pluginEngineLocalApplication:true})[0].toolCall,true)
  for(const e of [{...view,providerId:"other"},{...view,availability:{state:"unavailable"}},
    {...view,remoteUse:{...view.remoteUse,shareSupported:false}},{...view,remoteUse:{...view.remoteUse,enabled:false}}])
    assert.deepEqual(pluginModels([e],engine,caps),[])
  assert.deepEqual(pluginModels([view],engine,{...caps,pluginEngines:false}),[])
})
for(const fail of [undefined,engine,row])test("dual catalog isolates a failed source "+(fail?.providerLabel||"none"),async()=>{
  const closed=[]
  const backend=shareBackend({bridge:{close(){}},account:{},region:"cn",aliases:aliases()(),share:"supplier",
    list:async()=>({shares:[row,engine]}),
    connect:async(_a,_s,r)=>({close:()=>closed.push(r),invoke:async channel=>{
      if(r===fail)throw Object.assign(Error("offline"),{code:"NOT_CONNECTED"})
      if(channel==="maker:remote-agent:v1")return caps
      if(r===engine){assert.equal(channel,"maker:list-plugin-engines");return [view]}
      assert.equal(channel,"maker:provider:list")
      return {providers:[{id:"builtin",models:{pi:[{id:"chatgpt/test"}]}}]}
    }})})
  try{
    const rows=await backend.catalog(new AbortController().signal)
    assert.equal(rows.length,fail===row?2:fail===engine?1:3)
    assert.equal(rows.some(r=>r.id==="supplier/pi/test"),fail!==row)
    assert.equal(rows.some(r=>r.id==="supplier/plugin/acp/opus"),fail!==engine)
    assert.equal(closed.length,2)
  }finally{await backend.close()}
})
test("text guests never advertise tools, forward Pi MCP, or accept tool calls",()=>{
  function reply(method,path="/mcp/cindy_exec"){
    const request={type:"http",method:"POST",path,body:Buffer.from(JSON.stringify({jsonrpc:"2.0",id:1,method})).toString("base64")}
    const value=clientOnlyReply(request,[],[{name:"forbidden"}],true)
    return {status:value.status,...JSON.parse(Buffer.from(value.body,"base64").toString()).result}
  }
  assert.equal(reply("initialize").status,200)
  assert.deepEqual(reply("tools/list").tools,[])
  assert.equal(reply("tools/call").isError,true)
  assert.equal(reply("tools/list","/mcp/pi_client").status,403)
})
test("ACP binding cannot become a native relay or poll another task",async()=>{
  const runId=randomUUID(),seen=[]
  const b=bindPluginRun({transport:{linked:true},runId,caps,invoke:async(_,[op])=>seen.push(op.op)})
  for(const op of [{op:"open",agentKind:"pi",runId},{op:"allocate"},{op:"poll",runs:[{runId:"other"}]}])
    await assert.rejects(b.invoke(channel,[op]))
  await b.invoke(channel,[{op:"open",agentKind:"acp",runId}])
  await b.finish();await b.finish()
  assert.deepEqual(seen,["open","close"])
})
test("text-only public metadata and rejection occur before a model send",async()=>{
  const model=pluginModels([view],engine,caps)[0]
  let sends=0
  const auth={type:"api",key:"cindy-encrypted-local-session",metadata:{profile:"test",accountKey:"fake"}}
  const p=createPlugin({}, {}, {diagnosticLog(){},createBackend:async()=>({catalog:async()=>[model],stream(){sends++}})})
  const m=(await p.provider.models(null,{auth}))[model.id]
  assert.equal(m.tool_call,false)
  assert.equal(m.capabilities.toolcall,false)
  const loader=await p.auth.loader(async()=>auth)
  const r=await loader.fetch("https://cindy-remote.invalid/v1/chat/completions",{method:"POST",body:JSON.stringify({
    model:model.id,messages:[{role:"user",content:"test"}],tools:[{type:"function",function:{name:"fixture",parameters:{type:"object",properties:{}}}}]})})
  assert.equal(r.status,400)
  assert.equal(sends,0)
})
function fakeClock(acquire) {
  let time=0,expired=0,connected=0
  const timers=new Map(), replaced=[]
  const lease=renewDelegation({grant:{expiresAt:90_000},now:()=>time,random:()=>0,active:()=>true,
    schedule:(fn,ms)=>{timers.set(fn,time+ms);return fn},clear:fn=>timers.delete(fn),
    acquire:()=>acquire(time),replace:async next=>replaced.push(next),expire:()=>expired++,
    connected:()=>connected++,invalidate(){},report(){}})
  return {lease,replaced,stats:()=>({expired,connected}),async tick(t) {
    time=t
    for(const [fn,due] of [...timers])if(due<=t && timers.get(fn)===due){timers.delete(fn);await fn()}
  }}
}
test("two independent renewals rotate the active grant without reopening a run",async()=>{
  const f=fakeClock(t=>({expiresAt:t+90_000}))
  await f.tick(30_000);await f.tick(60_000)
  assert.equal(f.replaced.length,2)
  assert.equal(f.lease.current().expiresAt,150_000)
  f.lease.stop()
  await f.tick(200_000)
  assert.deepEqual(f.stats(),{expired:0,connected:2})
})
test("Retry-After and suspension never extend authorization",async()=>{
  let n=0
  const f=fakeClock(()=>{n++;throw Object.assign(Error(),{retryAt:80_000})})
  await f.tick(30_000);await f.tick(60_000)
  assert.equal(n,1)
  await f.tick(80_000)
  assert.equal(n,2)
  await f.tick(99_000)
  assert.equal(f.lease.valid(),false)
  assert.equal(f.stats().expired,1)
})
test("a late grant cannot revive a cancelled socket",async()=>{
  let resolve
  const f=fakeClock(()=>new Promise(r=>resolve=r))
  const pending=f.tick(30_000)
  f.lease.stop()
  resolve({expiresAt:120_000})
  await pending
  assert.equal(f.replaced.length,0)
})
test("guest ACP retries a closed busy startup once and stops at a subscription refusal",async t=>{
  const ops=[], waits=[], tasks=[]
  const invoke=async (name,[op])=>{
    if(name==="maker:list-plugin-engines")return [view]
    if(op.op==="caps")return caps
    ops.push(op.op)
    if(op.op==="open")tasks.push(op.payload.json.sessionId)
    if(op.op==="poll"){
      const code=tasks.length===1?"REMOTE_AGENT_BUSY":"NO_SUBSCRIPTION"
      const bytes=Buffer.from(JSON.stringify({t:"start-failed",error:{code,message:"private-startup"}})+"\n")
      return {runs:[{runId:op.runs[0].runId,from:0,cursor:bytes.length,data:bytes.toString("base64")}]}
    }
    return {}
  }
  const backend=shareBackend({account:{device:{id:"fixture"}},bridge:{close(){}},region:"cn",aliases:aliases()(),
    list:async()=>({shares:[engine]}),connect:async(_a,_s,_r,{signal}={})=>({
      close(){},reconnect(){},invoke,prepareRun:({runId})=>bindPluginRun({runId,signal,peer:"fixture",caps,
        transport:{linked:true},invoke,reconnect(){}})
    })})
  t.after(()=>backend.close())
  backend.recovery={random:()=>0,wait:async ms=>{waits.push(ms)}}
  const ctl=new AbortController()
  const [route]=await backend.catalog(ctl.signal)
  const records=[]
  const d=createDiagnostics({write:line=>records.push(JSON.parse(line.slice(line.indexOf("{"))))})
  const res=await chatResponse({model:route.id,messages:[{role:"user",content:"question"}]},route,backend,ctl.signal,d,"test")
  assert.equal(records.at(-1).engine,"acp")
  assert.equal(records.at(-1).model_send_attempts,0)
  const body=await res.text()
  assert.equal(res.status,422,body)
  assert.match(body,/subscription_required/)
  assert.doesNotMatch(body,/private-startup/)
  assert.deepEqual(waits,[5000])
  assert.ok(tasks[0] && tasks[0]===tasks[1])
  assert.deepEqual(ops,["open","poll","close","open","poll","close"])
})
