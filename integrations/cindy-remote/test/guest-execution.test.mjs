import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { mkdtemp, readFile, readdir, writeFile, rm } from "node:fs/promises"
import { loadCindyDevice } from "../src/core/cindy-account.js"
import { providerShareHostPeer, REMOTE_AGENT_CHANNEL as channel } from "../src/core/cindy-upstream/link.js"
import { createGuestRouter, guestTaskId } from "../src/guest-execution.js"
import { askCindyShare } from "../src/core/cindy-agent.js"
import { classifyFailure, createDiagnostics, diagnosticError } from "../src/diagnostics.js"
import { errorResponse } from "../src/chat.js"

const stamp = () => new Promise(resolve => setImmediate(resolve))
const caps = {version:1, agents:[{kind:"pi",available:true}], virtualWorkspace:true, localApplication:true,
  directGuestExecution:true, uploadChunkBytes:65536, maxPayloadBytes:67108864, maxRuns:4}
const grant = (fields = {}) => ({ linkedShareExecutor:true, deviceId:"executor", generation:randomUUID(), leaseDurationMs:90_000, ...fields })
const options = () => ({ runId:randomUUID(), sessionId:randomUUID(), agentKind:"pi", model:"model" })
const fail = code => Object.assign(new Error("fixture"), {code})
function fixture({ allocate = () => grant(), capabilities = () => caps, rpc, ready } = {}) {
  let time = 0, drift = 0
  const timers = new Map()
  async function advance(ms) {
    const end = time + ms
    for (;;) {
      const next = [...timers.entries()].sort((a,b) => a[1] - b[1])[0]
      if (!next || next[1] > end) break
      const [fn, at] = next
      timers.delete(fn)
      time = at
      fn()
      await stamp()
    }
    time = end
  }
  const shareId = randomUUID(), owner = providerShareHostPeer(shareId, "owner")
  const executor = providerShareHostPeer(shareId, "executor")
  const calls = [], links = []
  const router = createGuestRouter({
    now: () => time, wall: () => time + drift, random: () => 0,
    schedule: (fn, delay) => { timers.set(fn,time+delay); return fn }, clear: fn => timers.delete(fn),
    ready: async (peer, signal, refresh) => { links.push({peer, refresh}); await ready?.(peer, signal, refresh) },
    async rpc(peer, op, timeout, transport, requestOptions) {
      calls.push({peer,...op,at:time,...(requestOptions && {requestOptions})})
      if (op.op === "allocate") return allocate(op)
      if (op.op === "caps") return capabilities(op)
      return rpc ? rpc(peer, op, timeout) : true
    }
  })
  const ownerTransport = {linked:true}
  const prepare = (opts = options()) => router.prepare(owner,shareId,{ownerTransport,...opts})
  return { prepare, owner, executor, router, timers, calls, links, advance, drift: ms => { drift += ms },
    by: name => calls.filter(c => c.op === name) }
}

test("device adopts the installed ID once across profiles and never rotates on corruption", async t => {
  const dir = await mkdtemp(join(tmpdir(),"mp-identity-"))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const name = "cindy-remote-device.json", home = join(dir,"fixed")
  const id = "pi-"+randomUUID()
  await writeFile(join(dir,name), JSON.stringify({id}))
  const devices = await Promise.all(Array.from({length:16}, () => loadCindyDevice(dir,home)))
  assert.ok(devices.every(d => d.id === id))
  assert.equal((await loadCindyDevice(join(dir,"another"),home)).id,id)
  assert.deepEqual(await readdir(home),[name])
  await writeFile(join(home,name),"{")
  await assert.rejects(loadCindyDevice(dir,home))
  assert.equal(await readFile(join(home,name),"utf8"),"{")
})
test("simultaneous fresh installations publish only one complete identity", async t => {
  const dir = await mkdtemp(join(tmpdir(),"mp-new-device-"))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const devices = await Promise.all(Array.from({length:24}, (_,i) => loadCindyDevice(join(dir,"profile-"+i),dir)))
  assert.equal(new Set(devices.map(d => d.id)).size,1)
  assert.match(devices[0].id,/^pi-[a-z0-9-]{36}$/)
  assert.deepEqual(await readdir(dir),["cindy-remote-device.json"])
})
test("guest task UUID is stable, scoped and independent of messages", () => {
  const task = (sub, share = "group") => guestTaskId("installation","cn",share,["pi-session",sub])
  assert.match(task(null), /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.equal(task(null),task(null))
  assert.notEqual(task("sub"),task(null))
  assert.notEqual(task(null,"other"),task(null))
  assert.equal(guestTaskId("installation","cn","group"),undefined)
})

test("each allocated run pins all operations including unkeyed uploads, reconnect and tool holds", async () => {
  let i = 0
  const f = fixture({allocate:() => grant({deviceId:i++ ? "second" : "executor"})})
  const a = options(), b = options()
  const [one,two] = await Promise.all([f.prepare(a),f.prepare(b)])
  assert.notEqual(one.peer,two.peer)
  assert.equal(one.peer,f.executor)
  assert.equal(f.by("allocate").length,2)
  assert.equal(f.by("allocate")[0].linkedShareExecutor,true)
  assert.deepEqual(f.by("caps").map(c=>c.peer),[one.peer,two.peer])
  for (const [run, opts] of [[one,a],[two,b]]) {
    const {runId} = opts
    for (const op of [{op:"upload"},{op:"open",runId},{op:"call",runId,method:"send"},{op:"reply",runId}]) {
      await run.invoke(channel,[op])
      assert.equal(f.calls.at(-1).peer,run.peer)
    }
    await run.reconnect()
    assert.equal(f.links.at(-1).peer,run.peer)
    await f.router.dispatch(f.owner,{op:"poll",runs:[{runId,hold:true}]})
    assert.equal(f.calls.at(-1).peer,run.peer)
    const resumed = await f.prepare({...opts,resume:true})
    assert.equal(resumed.peer,run.peer)
    await assert.rejects(resumed.invoke(channel,[{op:"poll",runs:[{runId:"other"}]}]))
    await f.router.dispatch(f.owner,{op:"close",runId})
    await run.finish()
  }
  assert.equal(f.by("allocate").length,2)
  assert.equal(f.by("close").length,2)
  assert.equal(f.by("direct-release").length,2)
  assert.equal(f.timers.size,0)
  assert.ok(f.calls.every(c => (c.peer === f.owner) === ["allocate","direct-status","direct-release"].includes(c.op)))
})
test("same active session cannot overwrite a grant, even through a different run", async () => {
  const f=fixture(), a=options(), run=await f.prepare(a)
  await assert.rejects(f.prepare({...a,runId:randomUUID()}))
  assert.equal(f.by("allocate").length,1)
  await run.finish()
  await assert.rejects(f.prepare({...a,resume:true}))
})
for (const code of ["FORBIDDEN","NOT_CONNECTED","INVOKE_TIMEOUT","REMOTE_AGENT_INVALID","RATE_LIMITED"]) {
  test("allocation " + code + " never relays", async () => {
    const f = fixture({allocate:() => {throw fail(code)}})
    await assert.rejects(f.prepare(),{code})
    assert.deepEqual(f.calls.map(c=>c.op),["allocate"])
  })
}
for (const result of [undefined, false, {}, { deviceId:"executor",generation:"bad" },grant({leaseDurationMs:0}),grant({linkedShareExecutor:"true"})]) {
  test("malformed or unrequested grant fails closed: " + JSON.stringify(result), async () => {
    const f = fixture({allocate:() => result})
    await assert.rejects(f.prepare())
    assert.equal(f.by("open").length,0)
    if (result?.generation?.length === 36) assert.equal(f.by("direct-release").length,1)
  })
}
for (const [name, config] of [
  ["unavailable agent",{capabilities:()=>({...caps,agents:[]})}],
  ["malformed caps",{capabilities:()=>({directGuestExecution:false})}],
  ["invalid capability",{capabilities:()=>({...caps,directGuestExecution:"yes"})}],
  ["caps timeout",{capabilities:()=>{throw fail("INVOKE_TIMEOUT")}}],
  ["denied link",{ready:(_p,_s,refresh)=>{if(refresh)throw fail("FORBIDDEN")}}],
]) test(name + " releases exactly once without opening a relay", async () => {
  const row=grant(), opts=options(), f=fixture({...config,allocate:()=>row})
  await assert.rejects(f.prepare(opts))
  assert.deepEqual(f.by("direct-release"),[{op:"direct-release",sessionId:opts.sessionId,generation:row.generation,peer:f.owner,at:0}])
  assert.equal(f.by("open").length,0)
  assert.equal(f.timers.size,0)
})
test("late allocation after cancellation is released, including during transport shutdown", async () => {
  const late=Promise.withResolvers(), sent=Promise.withResolvers()
  const ctl=new AbortController(), row=grant(), f=fixture({allocate:()=>{sent.resolve();return late.promise}})
  const work=f.prepare({...options(),signal:ctl.signal})
  await sent.promise
  ctl.abort()
  await assert.rejects(work,{name:"AbortError"})
  const drain=f.router.stop()
  late.resolve(row)
  await drain
  assert.deepEqual(f.calls.map(c=>c.op),["allocate","direct-release"])
  assert.equal(f.calls.at(-1).generation,row.generation)
})
test("cancellation during caps releases immediately and never resurrects a late reply",async()=>{
  const late=Promise.withResolvers(), started=Promise.withResolvers(), ctl=new AbortController()
  const f=fixture({capabilities:()=>{started.resolve();return late.promise}})
  const result=f.prepare({...options(),signal:ctl.signal})
  await started.promise
  ctl.abort()
  await assert.rejects(result,{name:"AbortError"})
  assert.equal(f.by("direct-release").length,1)
  late.resolve(caps)
  await f.router.stop()
  assert.equal(f.by("direct-release").length,1)
  assert.equal(f.timers.size,0)
})
test("the guest router cannot allocate without an Agent-Net owner",async()=>{
  for(const ownerTransport of [null,undefined,{linked:false}]) {
    const f=fixture()
    await assert.rejects(f.prepare({...options(),ownerTransport}),error=>classifyFailure(error).reason==="agent_net_required")
    assert.deepEqual(f.calls,[])
  }
})
test("an unsupported peer cannot open on the group host",async()=>{
  for(const config of [{allocate:()=>{throw fail("UNSUPPORTED_OPERATION")}},
    {capabilities:()=>({...caps,directGuestExecution:false})},{capabilities:()=>{throw fail("REMOTE_AGENT_PEER_TOO_OLD")}}]) {
    const f=fixture(config)
    await assert.rejects(f.prepare(),error=>classifyFailure(error).reason==="agent_net_required")
    assert.deepEqual(f.calls.map(c=>c.op),config.capabilities?["allocate","caps","direct-release"]:["allocate"])
    assert.equal(f.timers.size,0)
  }
})

test("renew at two thirds with affinity, update generation and report status transitions and heartbeat",async()=>{
  const first=grant(), next=grant(), rows=[first,next]
  const f=fixture({allocate:()=>rows.shift()}), opts=options(), run=await f.prepare(opts)
  run.report(true)
  run.report(true)
  await f.advance(59_999)
  assert.equal(f.by("allocate").length,1)
  assert.deepEqual(f.by("direct-status").map(c=>c.running),[false,true,true])
  await f.advance(1)
  const renewal=f.by("allocate")[1]
  assert.equal(renewal.at,60_000)
  assert.equal(renewal.preferredExecutorDeviceId,first.deviceId)
  assert.equal(renewal.sessionId,opts.sessionId)
  assert.equal(f.by("direct-status").at(-1).generation,next.generation)
  run.report(false)
  await run.finish()
  assert.equal(f.by("direct-release")[0].generation,next.generation)
  assert.equal(f.by("direct-status").at(-1).running,false)
  assert.equal(f.timers.size,0)
})
test("default lease renews after 20 minutes, independent of heartbeat",async()=>{
  const f=fixture({allocate:()=>grant({leaseDurationMs:undefined})})
  const run=await f.prepare()
  await f.advance(1_200_000)
  assert.deepEqual(f.by("allocate").map(c=>c.at),[0,1_200_000])
  await run.finish()
})
test("a changed executor revokes the old run and releases both grants",async()=>{
  const rows=[grant(),grant({deviceId:"changed"})], expected=rows.map(r=>r.generation)
  const f=fixture({allocate:()=>rows.shift()}), run=await f.prepare()
  await run.invoke(channel,[{op:"open"}])
  await f.advance(60_000)
  assert.ok(run.signal.aborted)
  await assert.rejects(run.invoke(channel,[{op:"call",method:"send"}]))
  assert.equal(f.by("close")[0].peer,f.executor)
  assert.deepEqual(f.by("direct-release").map(c=>c.generation).sort(),expected.sort())
  assert.equal(f.by("open").length,1)
})
test("a suspended host cannot dispatch after wall clock expiry",async()=>{
  const f=fixture(), run=await f.prepare()
  f.drift(91_000)
  await assert.rejects(run.invoke(channel,[{op:"open"}]),e=>classifyFailure(e).reason==="authorization_revoked")
  await run.finish()
  assert.equal(f.by("open").length,0)
  assert.equal(f.by("direct-release").length,1)
})
test("stalled renewal cannot extend the deadline or revive the expired session",async()=>{
  const late=Promise.withResolvers(), first=grant(), next=grant()
  let n=0
  const f=fixture({allocate:()=>n++ ? late.promise : first}), run=await f.prepare()
  await f.advance(90_000)
  assert.ok(run.signal.aborted)
  late.resolve(next)
  await f.router.stop()
  assert.deepEqual(f.by("direct-release").map(c=>c.generation),[first.generation,next.generation])
  assert.equal(f.timers.size,0)
})
test("failure preparing a large open releases even before open dispatch",async()=>{
  const f=fixture({capabilities:()=>({...caps,maxPayloadBytes:1})})
  const stream=askCindyShare({prepareRun:f.prepare},{providerId:"p",model:"model",caps,instructions:"x".repeat(70000),prompt:"fixture"})
  await assert.rejects(stream.next())
  assert.equal(f.by("direct-release").length,1)
  assert.equal(f.by("open").length,0)
  assert.equal(f.by("close").length,0)
})

test("batched status retains each task and current generation before release",async()=>{
  const one=grant({directStatusBatch:true}),two=grant({directStatusBatch:true}), rows=[one,two]
  const f=fixture({allocate:()=>rows.shift()})
  const [a,b]=await Promise.all([f.prepare(),f.prepare()])
  a.report(true)
  b.report(true)
  await stamp()
  const batch=f.by("direct-status-batch").at(-1)
  assert.equal(batch.peer,f.owner)
  assert.deepEqual(batch.statuses.map(s=>s.generation),[one.generation,two.generation])
  assert.ok(batch.statuses.every(s=>s.running && s.sessionId))
  await f.router.stop()
  assert.equal(f.by("direct-status").length,0)
  assert.equal(f.by("direct-release").length,2)
  assert.ok(f.by("direct-status-batch").at(-1).statuses.every(s=>!s.running))
})
test("the grant expires even if executor caps never arrive",async()=>{
  const late=Promise.withResolvers(), entered=Promise.withResolvers()
  const f=fixture({capabilities:()=>{entered.resolve();return late.promise}})
  const rejected=assert.rejects(f.prepare(),e=>classifyFailure(e).reason==="authorization_revoked")
  await entered.promise
  await f.advance(90_000)
  await rejected
  assert.equal(f.by("direct-release").length,1)
  late.resolve(caps)
  await f.router.stop()
  assert.equal(f.by("direct-release").length,1)
})
test("an absent capability is not permission to use the relay",async()=>{
  const f=fixture({capabilities:()=>({...caps,directGuestExecution:undefined})})
  await assert.rejects(f.prepare())
  assert.equal(f.by("direct-release").length,1)
  assert.equal(f.by("open").length,0)
})
test("a transient renewal failure can recover before expiry without replaying the open",async()=>{
  const first=grant(),last=grant()
  let n=0
  const f=fixture({allocate:()=>{
    if(++n===2) throw fail("NOT_CONNECTED")
    return n===1 ? first : last
  }})
  const run=await f.prepare()
  await run.invoke(channel,[{op:"open"}])
  await f.advance(70_000)
  assert.deepEqual(f.by("allocate").map(c=>c.at),[0,60_000,70_000])
  assert.equal(run.signal.aborted,false)
  assert.equal(f.by("open").length,1)
  await run.finish()
  assert.equal(f.by("direct-release")[0].generation,last.generation)
})
test("a failed owner link reconnects for a generation-specific release only",async()=>{
  let n=0
  const f=fixture({rpc:(_peer,op)=>{if(op.op==="direct-release" && !n++)throw fail("LINK_NOT_OPEN")}})
  const run=await f.prepare()
  await run.invoke(channel,[{op:"open"}])
  await run.finish()
  assert.equal(f.links.at(-1).peer,f.owner)
  assert.equal(f.by("open").length,1)
  assert.equal(f.by("direct-release").length,2)
  assert.deepEqual(...f.by("direct-release"))
})
test("a cancelled wait keeps the session reserved until late grant cleanup",async()=>{
  const late=Promise.withResolvers(), sent=Promise.withResolvers(), ctl=new AbortController()
  const f=fixture({allocate:()=>{sent.resolve();return late.promise}})
  const opts=options()
  const original=f.prepare({...opts,signal:ctl.signal})
  await sent.promise
  ctl.abort()
  await assert.rejects(original)
  const timeout=assert.rejects(f.prepare({...opts,runId:randomUUID()}))
  await f.advance(2000)
  await timeout
  late.resolve(grant())
  await stamp()
  assert.equal(f.by("allocate").length,1)
  assert.equal(f.by("direct-release").length,1)
})
test("shutting down a parked task drains its close and release before disconnect",async()=>{
  const waiter=Promise.withResolvers(), waiting=Promise.withResolvers()
  const f=fixture({rpc:(_peer,op)=>{if(op.op==="direct-release"){waiting.resolve();return waiter.promise}}})
  const run=await f.prepare()
  await run.invoke(channel,[{op:"open"}])
  run.report(true)
  let stopped=false
  const drain=f.router.stop().then(()=>{stopped=true})
  await waiting.promise
  assert.ok(run.signal.aborted)
  assert.equal(stopped,false)
  assert.equal(f.by("close").length,1)
  assert.equal(f.by("direct-release").length,1)
  waiter.resolve()
  await drain
  assert.equal(stopped,true)
  assert.equal(f.timers.size,0)
})

test("expiry interrupts an outstanding real agent poll without another send",async()=>{
  const entered=Promise.withResolvers(), response=Promise.withResolvers()
  const f=fixture({rpc:(_peer,op)=>{
    if(op.op==="poll"){entered.resolve();return response.promise}
    return {}
  },allocate:()=>grant({leaseDurationMs:900})})
  const request=askCindyShare({prepareRun:f.prepare},{providerId:"p",model:"model",caps,prompt:"fixture"})
  const result=assert.rejects(request.next(),e=>classifyFailure(e).reason==="authorization_revoked")
  await entered.promise
  f.drift(1_000)
  await f.advance(600)
  await result
  response.resolve({runs:[]})
  await f.router.stop()
  assert.equal(f.by("open").length,1)
  assert.equal(f.by("call").length,0)
  assert.equal(f.by("direct-release").length,1)
  assert.equal(f.by("close").length,1)
})

test("a late poll cannot publish a result after sleep past the lease deadline",async()=>{
  const gate=Promise.withResolvers()
  const f=fixture({rpc:(_peer,op)=>op.op==="poll" ? gate.promise : {}})
  const opts=options(), run=await f.prepare(opts)
  const poll=run.invoke(channel,[{op:"poll",runs:[{runId:opts.runId}]}])
  f.drift(91_000)
  gate.resolve({runs:[]})
  await assert.rejects(poll,e=>classifyFailure(e).reason==="authorization_revoked")
  await run.finish()
  assert.equal(f.by("direct-release").length,1)
})

test("Pi receives a non-retryable Agent-Net error with no provider details",async()=>{
  const diagnostics=createDiagnostics({write(){}})
  diagnostics.stage("share_connect")
  const response=errorResponse(diagnosticError("agent_net_required",new Error("private-provider")),true,diagnostics)
  assert.equal(response.status,422)
  assert.equal(response.headers.get("x-should-retry"),"false")
  const {error}=await response.json()
  assert.equal(error.code,"agent_net_required")
  assert.equal(error.retryable,false)
  assert.doesNotMatch(error.message,/private-provider/)
})

test("a native Agent-Net allocation uses the scoped link and no linked upgrade flag",async()=>{
  const f=fixture({allocate:()=>grant({linkedShareExecutor:undefined})})
  const b=await f.prepare({...options(),ownerTransport:{linked:true,nativeShare:true}})
  await f.advance(120_000)
  assert.equal(f.by("allocate").length,3)
  assert.ok(f.by("allocate").every(call=>!("linkedShareExecutor" in call)))
  await b.finish()
  assert.equal(f.by("direct-release").length,1)
})
test("task collision is reported without a second allocation",async()=>{
  const f=fixture(),opts=options(),first=await f.prepare(opts),fields={}
  await assert.rejects(f.prepare({...opts,runId:randomUUID(),diagnostics:{mark:v=>Object.assign(fields,v)}}))
  assert.deepEqual(fields,{guest_task_busy:true,guest_run_busy:false})
  assert.equal(f.by("allocate").length,1)
  await first.finish()
})

test("withdrawn renewal cannot leave the wire queue or retain a late generation",async()=>{
  let settle
  const initial=grant(),late=grant()
  const f=fixture({allocate:op=>op.preferredExecutorDeviceId ? new Promise(resolve=>settle=resolve):initial})
  const b=await f.prepare()
  await f.advance(60_000)
  const queued=f.by("allocate")[1].requestOptions
  queued.preSend()
  await b.finish()
  assert.throws(()=>queued.preSend())
  settle(late)
  await stamp()
  assert.deepEqual(f.by("direct-release").map(c=>c.generation),[initial.generation,late.generation])
  assert.equal(f.by("open").length,0)
})
test("null grants back off under one reservation, then validate the executor once", async()=>{
  let n=0
  const f=fixture({allocate:()=>++n<3?null:grant()}), opts=options(), fields={}
  const pending=f.prepare({...opts,preferredExecutorDeviceId:"executor",diagnostics:{mark:v=>Object.assign(fields,v)}})
  await stamp()
  await f.advance(999)
  assert.equal(n,1)
  await f.advance(1)
  assert.equal(n,2)
  await f.advance(2000)
  const b=await pending
  assert.equal(fields.grant_retries,2)
  assert.equal(n,3)
  assert.ok(f.by("allocate").every(x=>x.sessionId===opts.sessionId && x.preferredExecutorDeviceId==="executor"))
  assert.equal(f.by("caps").length,1)
  assert.equal(f.by("open").length,0)
  await b.finish()
  assert.equal(f.by("direct-release").length,1)
})
test("persistent null, explicit denial and cancellation never fall through to open",async()=>{
  for(const final of ["grant_unavailable","authorization_revoked","cancelled"]){
    let n=0
    const ctl=new AbortController(), f=fixture({allocate:()=>{
      if(++n===2 && final==="authorization_revoked") throw fail("FORBIDDEN")
      return null
    }})
    const pending=assert.rejects(f.prepare({...options(),signal:ctl.signal}),err=>classifyFailure(err).reason===final)
    await stamp()
    if(final==="cancelled") ctl.abort()
    await f.advance(5000)
    await pending
    assert.deepEqual(f.calls.map(x=>x.op),Array({grant_unavailable:3,authorization_revoked:2,cancelled:1}[final]).fill("allocate"))
    assert.equal(f.timers.size,0)
  }
})
test("allocation exhaustion is retryable only before tool, summary or model work",async()=>{
  for (const key of ["clean","tool_result_pending","checkpoint_dispatched","send_dispatched","summary_pending","open_dispatched","run_resumed"]) {
    const d=createDiagnostics({write(){}})
    d.stage("capabilities")
    if(key!=="clean")d.mark({[key]:true})
    const response=errorResponse(diagnosticError("grant_unavailable"),true,d)
    assert.equal(response.status,key==="clean"?503:422,key)
    assert.equal(response.headers.get("retry-after"),key==="clean"?"5":null,key)
    assert.equal((await response.json()).error.retryable,key==="clean")
  }
})
test("one follower waits for cleanup while another cannot start a second writer",async()=>{
  const release=Promise.withResolvers(), opts=options(), fields={}
  const f=fixture({rpc:(_,op)=>op.op==="direct-release"?release.promise:true})
  const first=await f.prepare(opts), done=first.finish()
  const second=f.prepare({...opts,runId:randomUUID(),diagnostics:{mark:v=>Object.assign(fields,v)}})
  await assert.rejects(f.prepare({...opts,runId:randomUUID()}))
  await f.advance(250)
  assert.equal(f.by("allocate").length,1)
  release.resolve(true)
  await done
  const next=await second
  assert.equal(fields.guest_wait_ms,250)
  assert.equal(f.by("allocate").length,2)
  await next.finish()
  assert.equal(f.timers.size,0)
})
test("concurrent admissions share the decision without sharing the live grant",async()=>{
  const late=Promise.withResolvers(),opts=options(),f=fixture({allocate:()=>late.promise})
  const first=f.prepare(opts)
  const duplicate=assert.rejects(f.prepare({...opts,runId:randomUUID()}),e=>classifyFailure(e).reason==="guest_task_busy")
  late.resolve(grant())
  const b=await first
  await duplicate
  assert.equal(f.by("allocate").length,1)
  await b.finish()
  assert.equal(f.timers.size,0)
})
test("cancel or shutdown while awaiting release cannot dispatch a new allocation",async()=>{
  for(const stop of [false,true]){
    const ctl=new AbortController(),release=Promise.withResolvers(),opts=options()
    const f=fixture({rpc:()=>release.promise})
    const first=await f.prepare(opts),done=first.finish()
    const queued=assert.rejects(f.prepare({...opts,runId:randomUUID(),signal:ctl.signal}))
    if(stop)void f.router.stop()
    else ctl.abort()
    await queued
    release.resolve(true)
    await done
    assert.equal(f.by("allocate").length,1)
    assert.equal(f.timers.size,0)
  }
})
test("empty renewal keeps the original deadline and affinity, with bounded retries",async()=>{
  for(const recovers of [true,false]){
    let n=0
    const first=grant(),next=grant(),f=fixture({allocate:()=>++n===1?first:recovers&&n===3?next:null})
    const b=await f.prepare()
    await b.invoke(channel,[{op:"open"}])
    await f.advance(81_000)
    assert.equal(b.signal.aborted,!recovers)
    assert.equal(f.by("allocate").length,recovers?3:4)
    assert.ok(f.by("allocate").slice(1).every(c=>c.preferredExecutorDeviceId==="executor"))
    assert.equal(f.by("open").length,1)
    await b.finish()
    assert.deepEqual(f.by("direct-release").map(c=>c.generation),[recovers?next.generation:first.generation])
    assert.equal(f.timers.size,0)
  }
})
test("an empty grant before a tool run never reopens, resends or redelivers on handoff",async()=>{
  const opts=options(),{runId}=opts
  let attempts=0
  const f=fixture({allocate:()=>++attempts===1?null:grant()})
  const ready=f.prepare(opts)
  await stamp()
  await f.advance(1000)
  const original=await ready
  await original.invoke(channel,[{op:"open",runId}])
  await original.invoke(channel,[{op:"call",runId,method:"send"}])
  await assert.rejects(f.prepare({...opts,runId:randomUUID()}))
  const resumed=await f.prepare({...opts,resume:true})
  await resumed.invoke(channel,[{op:"reply",runId,requestId:"tool"}])
  await resumed.finish()
  assert.equal(f.by("allocate").length,2)
  for (const op of ["caps","open","call","reply","direct-release"]) assert.equal(f.by(op).length,1,op)
  assert.equal(f.timers.size,0)
})

for(const collision of ["task","run","both"]) test("guest "+collision+" collision is a non-retryable conflict before open",async()=>{
  const f=fixture(), opts=options(), first=await f.prepare(opts)
  const d=createDiagnostics({write:()=>{}})
  d.stage("capabilities")
  const reason=collision==="task"?"guest_task_busy":"guest_run_busy"
  const other={...opts,diagnostics:d}
  if(collision==="task")other.runId=randomUUID()
  if(collision==="run")other.sessionId=randomUUID()
  try{
    await assert.rejects(f.prepare(other),err=>{
      assert.equal(classifyFailure(err).reason,reason)
      const record=d.fail(err)
      assert.equal(record.guest_task_busy,collision!=="run")
      assert.equal(record.guest_run_busy,collision!=="task")
      assert.equal(record.open_dispatched,false)
      assert.equal(record.model_send_attempts,0)
      assert.equal(record.open_queue_depth,undefined)
      return true
    })
    const response=errorResponse(diagnosticError(reason),true,d)
    const {error}=await response.json()
    assert.equal(response.status,409)
    assert.equal(response.headers.get("x-should-retry"),"false")
    assert.equal(error.reason,reason)
    assert.equal(error.code,reason)
    assert.equal(error.retryable,false)
    assert.equal(f.by("allocate").length,1)
    assert.equal(f.by("open").length,0)
  }finally{await first.finish()}
})
