import test from "node:test"
import assert from "node:assert/strict"
import * as shares from "../src/core/cindy-shares.js"
import { randomUUID } from "node:crypto"
import manifest from "../package.json" with {type:"json"}
import { shareBackend } from "../src/backend.js"
import { chatResponse } from "../src/chat.js"
import { createDiagnostics } from "../src/diagnostics.js"
import { DeviceLinkClient, providerShareHostPeer, REMOTE_AGENT_CHANNEL } from "../src/core/cindy-upstream/link.js"

const account = () => ({ device: { id: "fixture-device", name: "fixture" } })
const session = () => ({ endpoints: { link: "https://fixture.invalid" }, authorizationScheme: "ProviderShareGuest", getToken: async () => "private-fixture-credential" })
const share = (suffix = "1") => ({ status: "active", shareId: "11111111-1111-4111-8111-11111111111" + suffix, hostDeviceId: "fixture-host" })
function fixture(t, { remote, versions, beforeOpen = async () => {}, online = async () => {} } = {}) {
  const original = new Map(), state = new WeakMap()
  let starts = 0, stops = 0, opens = 0, closes = 0, invokes = 0
  const methods = {
    start() { starts++; versions?.push(this.opts.getHello().appVersion); state.set(this, { peers: new Set(), stopped: false }) },
    waitUntilOnline: online,
    isLinkReady(peer) { return state.get(this).peers.has(peer) },
    openLink: async function (peer, hello) { opens++; versions?.push(hello.appVersion); await beforeOpen(); state.get(this).peers.add(peer); return {} },
    invoke: async function (peer, payload) {
      const s = state.get(this)
      if (s.stopped || !s.peers.has(peer)) throw Object.assign(new Error("closed fixture transport"), { code: "NOT_CONNECTED" })
      invokes++; return { ok: true, result: remote ? await remote(peer,payload) : { available: true } }
    },
    closeLink(peer) { closes++; state.get(this).peers.delete(peer) },
    stop() { stops++; state.get(this).stopped = true },
  }
  for (const [key, value] of Object.entries(methods)) {
    original.set(key, Object.getOwnPropertyDescriptor(DeviceLinkClient.prototype, key))
    Object.defineProperty(DeviceLinkClient.prototype, key, { configurable: true, writable: true, value })
  }
  t.after(() => { for (const [key, value] of original) Object.defineProperty(DeviceLinkClient.prototype, key, value) })
  return { get starts() { return starts }, get stops() { return stops }, get opens() { return opens },
    get closes() { return closes }, get invokes() { return invokes } }
}

test("eight parallel checkouts share one relay client and one peer handshake", async t => {
  const f = fixture(t), a = account(), s = session()
  t.after(() => shares.closeSharedConnections?.(a))
  const leases = await Promise.all(Array.from({ length: 8 }, () => shares.connectShare(a, s, share(), { shared: true })))
  assert.equal(f.starts, 1)
  assert.equal(f.opens, 1)
  assert.ok(leases.every(value => value.client === leases[0].client))
  const result = await Promise.all(leases.map(value => value.invoke("fixture", [])))
  assert.equal(result.length, 8)
  assert.equal(f.invokes, 8)
  leases.forEach(value => value.close())
  assert.equal(f.closes, 0)
  assert.equal(f.stops, 0)
})

test("ending one request leaves sibling runs and the next catalog read connected", async t => {
  const f = fixture(t), a = account(), s = session()
  t.after(() => shares.closeSharedConnections?.(a))
  const first = await shares.connectShare(a, s, share(), { shared: true })
  const second = await shares.connectShare(a, s, share(), { shared: true })
  first.close()
  assert.equal(f.stops, 0)
  assert.deepEqual(await second.invoke("fixture", []), { available: true })
  second.close()
  const next = await shares.connectShare(a, session(), share(), { shared: true })
  assert.equal(f.starts, 1)
  assert.equal(f.opens, 1)
  assert.deepEqual(await next.invoke("fixture", []), { available: true })
  next.close()
})

test("one cancelled startup cannot stop the handshake awaited by another request", async t => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const f = fixture(t, { beforeOpen: () => gate }), a = account(), s = session(), ctl = new AbortController()
  t.after(() => shares.closeSharedConnections?.(a))
  const first = shares.connectShare(a, s, share(), { shared: true, signal: ctl.signal })
  const rejection = assert.rejects(first, error => error.name === "AbortError")
  const second = shares.connectShare(a, s, share(), { shared: true })
  ctl.abort(); release()
  await rejection
  const live = await second
  assert.equal(f.starts, 1)
  assert.equal(f.stops, 0)
  assert.deepEqual(await live.invoke("fixture", []), { available: true })
  live.close()
})

test("different peers reuse the account relay and backend shutdown closes it once", async t => {
  const f = fixture(t), a = account(), s = session()
  t.after(() => shares.closeSharedConnections?.(a))
  const first = await shares.connectShare(a, s, share("1"), { shared: true })
  const second = await shares.connectShare(a, s, share("2"), { shared: true })
  assert.equal(f.starts, 1)
  assert.equal(f.opens, 2)
  shares.closeSharedConnections?.(a)
  shares.closeSharedConnections?.(a)
  assert.equal(f.closes, 2)
  assert.equal(f.stops, 1)
  await assert.rejects(first.invoke("fixture", []), error => error.code === "NOT_CONNECTED")
  await assert.rejects(second.invoke("fixture", []), error => error.code === "NOT_CONNECTED")
  await assert.rejects(shares.connectShare(a, s, share(), { shared: true }), error => error.code === "NOT_CONNECTED")
})

test("cancelling an acquired lease rejects new work but permits scoped run cleanup", async t => {
  const f = fixture(t), a = account(), s = session(), ctl = new AbortController()
  t.after(() => shares.closeSharedConnections?.(a))
  const first = await shares.connectShare(a, s, share(), { shared: true, signal: ctl.signal })
  const second = await shares.connectShare(a, s, share(), { shared: true })
  const invoke = first.client.invoke.bind(first.client)
  first.client.invoke = async (peer, payload) => payload.args[0]?.op === "allocate"
    ? {ok:true,result:null} : invoke(peer, payload)
  await first.prepareRun({runId:"fixture-run",sessionId:"fixture-task",agentKind:"pi",model:"model"})
  ctl.abort()
  await assert.rejects(first.invoke("fixture", []), error => error.name === "AbortError")
  assert.deepEqual(await first.invoke(REMOTE_AGENT_CHANNEL, [{ op: "close", runId: "fixture-run" }]), { available: true })
  assert.deepEqual(await second.invoke("fixture", []), { available: true })
  assert.equal(f.stops, 0)
  first.close(); second.close()
})

test("a different authorization realm is rejected without closing active peers", async t => {
  const f = fixture(t), a = account(), s = session()
  t.after(() => shares.closeSharedConnections?.(a))
  const first = await shares.connectShare(a, s, share(), { shared: true })
  await assert.rejects(shares.connectShare(a, { ...s, endpoints: { link: "https://other.invalid" } }, share(), { shared: true }))
  assert.equal(f.starts, 1)
  assert.equal(f.stops, 0)
  assert.deepEqual(await first.invoke("fixture", []), { available: true })
  first.close()
})

test("a paused share and a pre-cancelled request create no relay connection", async t => {
  const f = fixture(t), a = account(), s = session(), ctl = new AbortController()
  ctl.abort()
  await assert.rejects(shares.connectShare(a, s, { ...share(), status: "paused" }, { shared: true }))
  await assert.rejects(shares.connectShare(a, s, share(), { shared: true, signal: ctl.signal }), error => error.name === "AbortError")
  assert.equal(f.starts, 0)
})

test("legacy isolated connections still stop when explicitly closed", async t => {
  const f = fixture(t)
  const value = await shares.connectShare(account(), session(), share())
  value.close()
  assert.equal(f.starts, 1)
  assert.equal(f.closes, 1)
  assert.equal(f.stops, 1)
})

test("parallel read resumptions restore one peer handshake without replacing the shared relay", async t => {
  const f = fixture(t), a = account(), s = session()
  t.after(() => shares.closeSharedConnections?.(a))
  const first = await shares.connectShare(a, s, share(), { shared: true })
  const second = await shares.connectShare(a, s, share(), { shared: true })
  first.client.closeLink(first.peer, "network")
  await Promise.all([first.reconnect(), second.reconnect()])
  assert.equal(f.starts, 1)
  assert.equal(f.opens, 2)
  assert.equal(f.stops, 0)
  assert.deepEqual(await first.invoke("fixture", []), { available: true })
  assert.deepEqual(await second.invoke("fixture", []), { available: true })
  first.close(); second.close()
})

test("cancelled, released and shutdown leases cannot revive a read connection", async t => {
  const f = fixture(t), a = account(), s = session(), ctl = new AbortController()
  t.after(() => shares.closeSharedConnections?.(a))
  const cancelled = await shares.connectShare(a, s, share(), { shared: true, signal: ctl.signal })
  const live = await shares.connectShare(a, s, share(), { shared: true })
  ctl.abort()
  await assert.rejects(cancelled.reconnect(), error => error.name === "AbortError")
  cancelled.close()
  await assert.rejects(cancelled.reconnect(), error => error.code === "NOT_CONNECTED")
  shares.closeSharedConnections(a)
  await assert.rejects(live.reconnect(), error => error.code === "NOT_CONNECTED")
  assert.equal(f.starts, 1)
  assert.equal(f.stops, 1)
})

test("an open rejection keeps the upstream status even without a code", async t => {
  fixture(t)
  const a = account()
  t.after(() => shares.closeSharedConnections(a))
  const lease = await shares.connectShare(a, session(), share(), { shared: true })
  lease.client.invoke = async (_, {args:[op]}) => ({ ok:true, result:op.op === "allocate"
    ? {deviceId:"fixture-executor",generation:"12345678-1234-4234-8234-123456789abc"}
    : {version:1,agents:[{kind:"pi",available:true}],directGuestExecution:true,maxRuns:2,uploadChunkBytes:1024,maxPayloadBytes:65536} })
  const run = await lease.prepareRun({runId:"fixture-run",sessionId:"fixture-task",agentKind:"pi",model:"model"})
  assert.equal(run.client,lease.client)
  assert.notEqual(run.peer,lease.peer)
  lease.client.invoke = async () => ({ ok:false, error:{ status:403, message:"private" } })
  await assert.rejects(run.invoke(REMOTE_AGENT_CHANNEL, [{ op:"open" }]),
    error => error.code === "REMOTE_ERROR" && error.upstreamStatus === 403)
  lease.client.invoke = async () => ({ok:false,error:{code:"SERVER_BUSY",inFlight:true,retryable:false,message:"private"}})
  await assert.rejects(run.invoke(REMOTE_AGENT_CHANNEL,[{op:"open"}]),
    error => error.code === "SERVER_BUSY" && error.inFlight === true && error.retryable === false)
  await run.finish()
  lease.close()
})

test("a peer lost just after a handshake fails readiness without stopping a sibling", async t => {
  const f = fixture(t), a = account(), s = session()
  t.after(() => shares.closeSharedConnections(a))
  const first = await shares.connectShare(a, s, share("1"), {shared:true})
  const sibling = await shares.connectShare(a, s, share("2"), {shared:true})
  const ready = first.client.isLinkReady.bind(first.client)
  first.client.isLinkReady = peer => peer !== first.peer && ready(peer)
  await assert.rejects(first.reconnect(), error => error.code === "NOT_CONNECTED")
  assert.deepEqual(await sibling.invoke("fixture", []), {available:true})
  assert.equal(f.starts,1)
  assert.equal(f.stops,0)
  assert.equal(f.closes,0)
  first.close(); sibling.close()
})

test("a cold account shares one online wait and warms each peer independently",async t=>{
  const online=Promise.withResolvers(), firstPeer=Promise.withResolvers()
  let waits=0, handshakes=0
  const f=fixture(t,{online:()=>{ waits++; return online.promise },
    beforeOpen:()=>{if (++handshakes===1) return firstPeer.promise}})
  const a=account(),s=session(),ctl=new AbortController()
  t.after(()=>shares.closeSharedConnections(a))
  const connect=(id,signal)=>shares.connectShare(a,s,share(id),{shared:true,signal})
  const cancelled=assert.rejects(connect("1",ctl.signal),{name:"AbortError"})
  const followers=Array.from({length:5},()=>connect("1"))
  const other=connect("2")
  ctl.abort()
  online.resolve()
  try { (await other).close() } finally { firstPeer.resolve() }
  await cancelled
  for (const lease of await Promise.all(followers)) lease.close()
  assert.equal(waits,1)
  assert.equal(f.opens,2)
  assert.equal(f.starts,1)
})

test("a rejected relay warmup is shared and the next checkout can recover",async t=>{
  let waits=0
  const f=fixture(t,{online:async()=>{if(++waits===1)throw Error("offline")}})
  const a=account(),s=session()
  t.after(()=>shares.closeSharedConnections(a))
  const connect=()=>shares.connectShare(a,s,share(),{shared:true})
  const results=await Promise.allSettled([connect(),connect(),connect()])
  for(const result of results) assert.equal(result.status,"rejected")
  assert.equal(f.opens,0)
  const lease=await connect()
  assert.equal(waits,2)
  assert.equal(f.opens,1)
  lease.close()
})

test("Pi uses the allocated executor across HTTP tool handoff, chunk upload, native follow-up and host replacement",async t=>{
  const calls=[], versions=[], pending=new Map(), logs=[]
  const row={...share(), providerId:"p",owner:{displayName:"fixture"}}
  const owner=providerShareHostPeer(row.shareId,row.hostDeviceId)
  const executor=providerShareHostPeer(row.shareId,"worker")
  const caps={version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,
    localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
  const by=op=>calls.filter(c=>c.op===op)
  let sentTool=false
  const remote=async (peer,{channel,args:[op]})=>{
    if(channel==="maker:provider:list") {
      assert.equal(peer,owner)
      return {providers:[{id:"p",models:{pi:[{id:"model",contextWindow:272000}]}}]}
    }
    assert.equal(channel,REMOTE_AGENT_CHANNEL)
    calls.push({peer,...op})
    if(op.op==="allocate") return {deviceId:"worker",generation:randomUUID(),leaseDurationMs:90000}
    if(op.op==="caps") return {...caps,directGuestExecution:peer===executor}
    if(op.op==="open") pending.set(op.runId,[{t:"started",handle:{id:"native"}}])
    if(op.method==="send"){
      const frames=pending.get(op.runId)
      frames.push({t:"result",callId:op.callId,ok:true})
      if(!sentTool) {
        sentTool=true
        frames.push({t:"request",requestId:randomUUID(),request:{type:"http",method:"POST",path:"/mcp/pi_client",headers:[],
          body:Buffer.from(JSON.stringify({id:42,method:"tools/call",params:{name:"read",arguments:{}}})).toString("base64")}})
      } else frames.push({t:"event",event:{type:"done",data:{result:"finished"}}})
    }
    if(op.op==="reply") pending.get(op.runId).push({t:"event",event:{type:"done",data:{result:"finished"}}})
    if(op.op==="poll") {
      const {runId,cursor}=op.runs[0]
      const frames=pending.get(runId).splice(0)
      assert.ok(frames.length)
      const data=Buffer.from(frames.map(v=>JSON.stringify(v)+"\n").join(""))
      return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
    }
    return {}
  }
  fixture(t,{remote,versions})
  const create=()=>shareBackend({bridge:{close(){}},account:account(),region:"cn",
    list:async()=>({...session(),shares:[row]})})
  let backend=create()
  t.after(()=>backend.close())
  const [route]=await backend.catalog()
  const messages=[{role:"user",content:"fixture"}]
  async function ask(){
    const d=createDiagnostics({write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
    const body={model:route.id,messages,tools:[{type:"function",function:{name:"read",parameters:{type:"object"}}}]}
    const response=await chatResponse(body,route,backend,undefined,d,["pi-task",null])
    const data=await response.json()
    assert.equal(response.status,200,JSON.stringify(data.error))
    return data.choices[0].message
  }
  const first=await ask()
  assert.equal(by("direct-release").length,0)
  messages.push(first,{role:"tool",tool_call_id:first.tool_calls[0].id,content:"x".repeat(75000)})
  const second=await ask()
  assert.equal(second.content,"finished")
  assert.equal(by("allocate").length,1)
  assert.equal(by("open").length,1)
  assert.equal(by("reply").length,1)
  assert.ok(by("upload").length>0)
  assert.equal(by("direct-release").length,1)
  messages.push(second,{role:"user",content:"next"})
  assert.equal((await ask()).content,"finished")
  assert.equal(by("allocate")[1].preferredExecutorDeviceId,"worker")
  assert.equal(by("open")[1].payload.json.options.resumeSessionId,"native")
  await backend.close()
  backend=create()
  messages.splice(0,messages.length,{role:"user",content:"new request after host replacement"})
  assert.equal((await ask()).content,"finished")
  assert.equal(new Set(by("allocate").map(op=>op.sessionId)).size,1)
  assert.equal(by("allocate").length,3)
  assert.equal(by("direct-release").length,3)
  assert.ok(by("open").every(op=>op.payload.json.sessionId===by("allocate")[0].sessionId))
  assert.deepEqual(calls.filter(c=>c.op==="allocate" || (c.peer===executor && ["caps","open"].includes(c.op))).map(c=>c.op),
    Array(3).fill(["allocate","caps","open"]).flat())
  assert.ok(calls.every(c=>c.op==="caps" || (["allocate","direct-status","direct-release"].includes(c.op) ? c.peer===owner : c.peer===executor)))
  assert.equal(by("open").filter(c=>c.peer===owner).length,0)
  assert.ok(versions.length>=6 && versions.every(v=>v===manifest.version))
  assert.ok(logs.some(l=>l.guest_direct===true))
  assert.ok(!JSON.stringify(logs).includes(by("allocate")[0].sessionId))
})

test("replacement host closes a checkpoint only on the original authorized executor",async t=>{
  let target="worker"
  const seen=[]
  fixture(t,{remote:async(peer,{args:[op]})=>{
    seen.push({peer,...op})
    if(op.op==="allocate")return {deviceId:target,generation:randomUUID()}
    if(op.op==="caps")return {version:1,agents:[{kind:"pi",available:true}],directGuestExecution:true,maxRuns:2,uploadChunkBytes:1024,maxPayloadBytes:65536}
    return {}
  }})
  const a=account(), row=share()
  t.after(()=>shares.closeSharedConnections(a))
  const lease=await shares.connectShare(a,session(),row,{shared:true})
  const record={runId:randomUUID(),task:randomUUID(),executorDeviceId:target}
  await lease.closeCheckpoint(record,"pi","model")
  assert.equal(seen.find(c=>c.op==="close").peer,providerShareHostPeer(row.shareId,target))
  target="other"
  await assert.rejects(lease.closeCheckpoint(record,"pi","model"))
  assert.equal(seen.filter(c=>c.op==="close").length,1)
  assert.equal(seen.filter(c=>c.op==="direct-release").length,2)
  await assert.rejects(lease.invoke(REMOTE_AGENT_CHANNEL,[{op:"open",runId:randomUUID()}]))
  assert.equal(seen.filter(c=>c.op==="open").length,0)
})

function scopedOwner(open) {
  let ready = false
  const linked = { linked:true, peers:new Set(), opening:new Map(), authorize:async()=>{},
    client:{ waitUntilOnline:async()=>{},isLinkReady:()=>ready,
      async openLink(...args){ await open(...args); ready=true },
      closeLink(){}, stop(){} } }
  return {linked,makeRoutes:()=>({select:async()=>linked,close(){}})}
}

for(const native of [false,true]) test("a scoped owner missing link-accept can rediscover over Device Link before allocation only, native="+native,async t=>{
  const a=account(), s=session(), row=share(), calls=[]
  const f=fixture(t,{remote:(peer,{args:[op]})=>{
    calls.push({peer,...op})
    if(op.op==="allocate")return {deviceId:"worker",generation:randomUUID(),leaseDurationMs:90000}
    if(op.op==="caps")return {version:1,agents:[{kind:"pi",available:true}],directGuestExecution:true,
      virtualWorkspace:true,localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
    return {}
  }})
  t.after(()=>shares.closeSharedConnections(a))
  let attempts=0
  const {linked,makeRoutes}=scopedOwner(async (_peer,_hello,timeout)=>{
    assert.equal(timeout,5000)
    if(++attempts===1)throw Object.assign(new Error(native?"no answer to session open":"no link-accept within 5000ms after first socket write"),{code:"INVOKE_TIMEOUT"})
  })
  const connect=()=>shares.connectShare(a,s,row,{shared:true,makeRoutes,signal:new AbortController().signal})
  const first=await connect()
  assert.equal(f.starts,1)
  assert.equal((await connect()).client,first.client)
  assert.equal(attempts,1)
  const run=await first.prepareRun({runId:randomUUID(),sessionId:randomUUID(),agentKind:"pi",model:"fixture"})
  assert.equal(calls[0].op,"allocate")
  assert.equal(calls[0].linkedShareExecutor,undefined)
  assert.equal(calls[1].op,"caps")
  assert.equal(calls[1].peer,providerShareHostPeer(row.shareId,"worker"))
  linked.ownerRetryAt=0
  assert.equal((await connect()).client,linked.client)
  assert.equal(attempts,2)
  await run.finish()
  assert.equal(calls.at(-1).op,"direct-release")
  assert.equal(calls.filter(c=>c.op==="allocate").length,1)
  assert.equal(calls.filter(c=>c.op==="open").length,0)
})

test("a denial, a different RPC timeout or cancellation cannot switch the owner transport",async t=>{
  const f=fixture(t)
  for(const code of ["FORBIDDEN","INVOKE_TIMEOUT","cancelled"]) {
    const a=account(), control=new AbortController()
    const {makeRoutes}=scopedOwner(async()=>{
      if(code==="cancelled")control.abort()
      throw Object.assign(new Error(code==="INVOKE_TIMEOUT" ? "no invoke-result within 5000ms after first socket write"
        : "no link-accept within 5000ms after first socket write"),{code:code==="cancelled"?"INVOKE_TIMEOUT":code})
    })
    await assert.rejects(shares.connectShare(a,session(),share(),{makeRoutes,signal:control.signal}))
    assert.equal(f.starts,0)
  }
})
