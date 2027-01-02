import { classifyFailure } from "../src/diagnostics.js"
import test from "node:test"
import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import * as sdk from "../src/core/cindy-upstream/agent-net.js"
import { DeviceLinkClient, providerShareHostPeer, REMOTE_AGENT_CHANNEL, PROVIDER_SHARE_RELAY_CAPABILITY } from "../src/core/cindy-upstream/link.js"
import { createLinkStore, createAgentNetRoutes, createAgentNetTransport, loadAgentNetCore } from "../src/agent-net.js"
import { connectShare } from "../src/core/cindy-shares.js"
import { createGuestRouter } from "../src/guest-execution.js"

const seed = () => randomBytes(32).toString("base64url")
const newIdentity = id => sdk.identityFromSeed("magpie-test",seed(),id)
const share = {shareId:"share-1",memberId:"member-1",hostDeviceId:"owner",status:"active",owner:{region:"cn"}}
const session = {endpoints:{region:"cn"}}
const account = () => ({device:{id:"pi-"+randomUUID(),name:"test guest"},endpoints:{region:"cn"},
  sessionBridge:{accountKey:JSON.stringify(["cn","guest-account"])}})
const offered = () => ({server:"https://agent-net.cindy.com.cn",region:"cn",hostDeviceId:"owner",
  rootPublicKey:newIdentity("root").signingKey,networkId:"account:group"})
const peer = host => providerShareHostPeer(share.shareId,host)
const opts = () => ({runId:randomUUID(),sessionId:randomUUID(),model:"fixture",agentKind:"pi"})
const caps = {version:1,agents:[{kind:"pi",available:true}],directGuestExecution:true,virtualWorkspace:true,
  localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
const fakeGrant = fields => ({deviceId:"executor",generation:randomUUID(),leaseDurationMs:90_000,...fields})

for(const native of [true,false]) test("a signed guest reaches both peers using the official WASM core, native sessions="+native,{timeout:20000},async t=>{
  const a=account(), route=offered(), root=newIdentity("root"), host=newIdentity("owner"), record={seed:seed()}
  route.rootPublicKey=root.signingKey
  const guest=sdk.linkedTransportIdentity(share.shareId,record.seed,a.device.id)
  const certificate=sdk.issueCertificate(root.signingPrivateKey,{networkId:route.networkId,subject:"host-account",identity:host,role:"owner"})
  const original=sdk.createDelegation(host,certificate,{kind:"provider-share",resourceId:share.shareId,
    scope:{memberId:share.memberId,guestSubject:"guest-account",memberVersion:1},guest})
  const generation=randomUUID(),executor=newIdentity("executor")
  const executorCert=sdk.issueCertificate(root.signingPrivateKey,{networkId:route.networkId,subject:"host-account",
    identity:executor,role:"member",now:original.issuedAt})
  const endorsed={...original,executors:[{certificate:executorCert,generation,expiresAt:original.expiresAt}]}
  const delegation={...endorsed,signature:sdk.signature(host.signingPrivateKey,sdk.delegationPayload(endorsed))}
  assert.ok(sdk.verifyDelegation(route.rootPublicKey,delegation))
  const module=await loadAgentNetCore()
  assert.ok(module instanceof WebAssembly.Module)
  // The three official peers exchange encrypted packets in memory. No real
  // device, network registration, provider, token or localhost server.
  let packets=0, refreshes=0
  const nodes=new Map()
  function uplink(id) {
    const link=Object.assign(new EventEmitter(),{
      kind:"agent-net",devices:[certificate,executorCert].map(cert=>({certificate:cert,name:cert.deviceId,online:true,remoteControlEnabled:true,capabilities:[]})),
      delegations:[id.startsWith("guest:") ? original : delegation],presence(){},onDatagram(receive){this.receive=receive},
      send(dst,data){
        packets++
        const copy=Uint8Array.from(data)
        setImmediate(()=>nodes.get(dst)?.receive?.(id,copy))
      },
      close(){nodes.delete(id)}
    })
    nodes.set(id,link)
    return link
  }
  const hello=()=>({deviceName:"fixture",platform:process.platform,appVersion:"0.1.56",remoteControlEnabled:true,
    busy:false,capabilities:[PROVIDER_SHARE_RELAY_CAPABILITY]})
  const createTransport=options=>sdk.createCoreTransport({...options,module,udp:false,portMapping:false})
  const received=[], nativeCalls=[]
  async function serve(identity,cert) {
    let socket
    const frames=new DeviceLinkClient({getHello:hello,scopedPeersOnly:true,getToken:async()=>"test",
      getWsUrl:()=>"wss://fixture.invalid",createWebSocket:async()=>{
        socket=await sdk.AgentNetSocket.openWithBindings({
        userId:"host-account",scoped:true,lanDiscovery:false,
        client:{base:route.server,identity,certificate:cert,rootPublicKey:route.rootPublicKey,connect:async()=>uplink(identity.deviceId)},
        bindings:{verifyCertificate:sdk.verifyCertificate,verifyDelegation:sdk.verifyDelegation,
          createTransport:options=>createTransport({...options,identity:identity.transportPrivateKey})}
        })
        if(native)socket.useSessions({delegatedOnly:true,laneFor:sdk.agentNetSessionLane,
          handlers:peer=>links.handlers(peer)})
        return socket
      }})
    const links=new sdk.AgentNetSessionLinks({session:peer=>socket?.session(peer)??null,
      connectionEpoch:()=>frames.getConnectionEpoch(),selfDeviceId:()=>identity.deviceId,
      log:{debug(){},info(){},warn(){},error(){}}})
    const client=native?sdk.routeSessionPeers(frames,links):frames
    t.after(()=>client.stop())
    client.onFrame(frame=>{
      if(frame.kind==="link-open")client.sendLinkAccept(frame.src,frame.id,{appVersion:"1.0.0",allowlistHash:"test"})
      if(frame.kind==="invoke"){
        const [op]=frame.payload.args
        if(links.ownsInbound(frame.src))nativeCalls.push(op.op)
        received.push({device:identity.deviceId,...op})
        const result=op.op==="allocate" ? fakeGrant({generation,linkedShareExecutor:true}) : op.op==="caps" ? caps : {}
        client.sendInvokeResult(frame.src,frame.id,{ok:true,result})
      }
    })
    client.start()
    await client.waitUntilOnline(3500)
  }
  await serve(host,certificate)
  await serve(executor,executorCert)
  let cards=0, transportRequests=0, socketFailure
  a.fetch=async (url,init)=>{
    if(url===route.server+"/api/agent-net/info")return Response.json({})
    assert.equal(url,route.server+"/api/agent-net/sharing/transport")
    assert.match(init.headers.authorization,/^AgentNetIdentity /)
    assert.ok(init.headers["x-agent-net-applicant"])
    assert.equal(JSON.parse(init.body).signingKey,guest.signingKey)
    transportRequests++
    return Response.json({id:delegation.id,status:"ready",networkId:route.networkId,
      rootPublicKey:route.rootPublicKey,certificate,delegation:original})
  }
  let attempts=0,net
  const makeRoutes=(acct,deps)=>createAgentNetRoutes(acct,{
    ...deps,store:async()=>({...record,route}),
    bootstrap:async()=>{attempts++;throw new Error("legacy transport cannot be used")},
    createTransport:options=>net=createAgentNetTransport({...options,
      sdk:{...sdk,createCoreTransport:createTransport,AgentNetClient:class extends sdk.AgentNetClient {
        async connect(){return uplink("guest:"+delegation.id)}
        async directorySnapshot(){
          assert.ok(received.some(item=>item.op==="allocate"))
          refreshes++
          return {devices:nodes.get("guest:"+delegation.id).devices,delegations:[delegation]}
        }
      }},
      getCard:async(_account,nonce)=>{
        cards++
        assert.match(nonce,/^[0-9a-f]{64}$/)
        return {card:"fixture."+Buffer.from(JSON.stringify({iat:1,exp:121})).toString("base64url")+".fixture",expiresAt:new Date(Date.now()+120000).toISOString()}
      },
      makeClient:input=>deps.makeClient({...input,
        createWebSocket:async()=>{try{return await input.createWebSocket()}catch(e){socketFailure=e;throw e}}})
    })
  })
  let connection
  try { connection=await connectShare(a,session,share,{makeRoutes,signal:AbortSignal.timeout(15000)}) }
  catch(error){throw socketFailure??error}
  t.after(()=>connection.close())
  assert.equal(attempts,0)
  const task=opts()
  const run=await connection.prepareRun(task)
  assert.equal(run.peer,peer("executor"))
  assert.equal(run.transport,net)
  assert.equal(net.nativeSession(peer("owner")),native)
  assert.equal(net.nativeSession(peer("executor")),native)
  for(const op of [{op:"upload"},{op:"open",runId:task.runId},{op:"call",runId:task.runId,method:"send"},
    {op:"poll",runs:[{runId:task.runId}]},{op:"reply",runId:task.runId},{op:"close",runId:task.runId}]){
    await run.invoke(REMOTE_AGENT_CHANNEL,[op])
  }
  await run.finish()
  assert.ok(packets>0)
  assert.deepEqual(nativeCalls,native?received.map(item=>item.op):[])
  assert.equal(received[0].op,"allocate")
  assert.equal(received[0].linkedShareExecutor,true)
  assert.deepEqual(received.filter(c=>c.device==="executor").map(c=>c.op),["caps","upload","open","call","poll","reply","close"])
  assert.equal(received.at(-1).op,"direct-release")
  assert.equal(received.at(-1).generation,generation)
  assert.ok(received.filter(c=>c.device==="owner").every(c=>["allocate","direct-status","direct-release"].includes(c.op)))
  assert.equal(cards,1)
  assert.equal(transportRequests,1)
  assert.equal(refreshes,1)
})

function linking({answer={ok:true,result:{route:offered()}},owner=account(),cache=new Map(), clock=()=>Date.now(),inUse}={}) {
  const joins=[], connects=[]
  const routes=createAgentNetRoutes(owner,{
    now:clock, inUse,
    store:async scope=>{
      if(!cache.has(scope))cache.set(scope,{seed:seed()})
      const entry=cache.get(scope)
      return {...entry, pin:async route=>{entry.route=route}}
    },
    bootstrap:async (row,channel,args)=>{
      joins.push({row,channel,args})
      return typeof answer==="function" ? answer() : answer
    },
    createTransport(input){
      const result={...input,linked:true,close(){result.closed=true}}
      connects.push(result)
      return result
    }
  })
  return {routes,owner,joins,connects,cache}
}
test("first link is coalesced and a new host resumes with the same guest key without a legacy socket",async()=>{
  const first=linking()
  const values=await Promise.all(Array.from({length:6},()=>first.routes.select(share,session)))
  assert.ok(values.every(v=>v===values[0]))
  assert.equal(first.joins.length,1)
  const [{channel,args}]=first.joins
  assert.equal(channel,"provider-share:agent-net-link:v1")
  assert.deepEqual(Object.keys(args[0]).sort(),["signingKey","transportKey","version"])
  assert.equal(args[0].version,1)
  assert.equal(values[0].identity.deviceId,first.owner.device.id)
  assert.equal(values[0].identity.signingKey,args[0].signingKey)
  first.routes.close()
  assert.ok(values[0].closed)
  const second=linking({owner:first.owner,cache:first.cache})
  const next=await second.routes.select(share,session)
  assert.equal(second.joins.length,0)
  assert.equal(next.identity.transportKey,args[0].transportKey)
  const changed=await second.routes.select({...share,memberId:"member-2"},session)
  assert.notEqual(changed.identity.transportKey,next.identity.transportKey)
  assert.equal(changed.businessSeed,next.businessSeed)
  assert.notEqual(changed.businessSeed,[...first.cache.values()][0].seed)
  assert.equal(second.joins.length,1)
  second.routes.close()
})
test("bootstrap rejects foreign roots, wrong realm, malformed routes and wrong hosts",async()=>{
  for(const bad of [{server:"https://unrelated.invalid"},{region:"global"},{hostDeviceId:"other"},
    {networkId:"private:other"},{rootPublicKey:"bad"},{server:"https://agent-net.cindy.com.cn/other"}]) {
    const f=linking({answer:{ok:true,result:{route:{...offered(),...bad}}}})
    await assert.rejects(f.routes.select(share,session),{code:"FORBIDDEN"})
    assert.equal(f.connects.length,0)
    assert.ok(![...f.cache.values()][0].route)
    f.routes.close()
  }
})
test("ineligible or cross-region shares never submit an Agent-Net link request",async()=>{
  const f=linking()
  for(const row of [{...share,memberId:null},{...share,status:"paused"},{...share,owner:{region:"global"}}]){
    assert.equal(await f.routes.select(row,session),undefined)
  }
  assert.equal(await f.routes.select(share,{endpoints:{region:"global"}}),undefined)
  assert.equal(f.joins.length,0)
  assert.equal(f.cache.size,0)
  f.routes.close()
})
test("a legacy owner has a bounded cooldown, access denial never triggers downgrade",async()=>{
  for(const answer of [{ok:false,error:{code:"CHANNEL_NOT_ALLOWED"}},{ok:true,result:{unavailable:"agent-net-off"}},
    {ok:true,result:{unavailable:"relay-unsupported"}},{ok:true,result:{unavailable:"rate-limited",retryAfterMs:10}}]) {
    let now=1000
    const f=linking({answer,clock:()=>now})
    assert.equal(await f.routes.select(share,session),undefined)
    assert.equal(await f.routes.select(share,session),undefined)
    assert.equal(f.joins.length,1)
    now+=300001
    assert.equal(await f.routes.select(share,session),undefined)
    assert.equal(f.joins.length,2)
    assert.equal(f.joins[0].args[0].signingKey,f.joins[1].args[0].signingKey)
    f.routes.close()
  }
  const denied=linking({answer:{ok:false,error:{code:"ACCESS_REVOKED"}}})
  await assert.rejects(denied.routes.select(share,session),{code:"FORBIDDEN"})
  denied.routes.close()
})
test("a late bootstrap response cannot install a socket after shutdown",async()=>{
  const gate=Promise.withResolvers(),started=Promise.withResolvers()
  const f=linking({answer:()=>{started.resolve();return gate.promise}})
  const work=f.routes.select(share,session)
  await started.promise
  f.routes.close()
  gate.resolve({ok:true,result:{route:offered()}})
  await assert.rejects(work,{name:"AbortError"})
  assert.equal(f.connects.length,0)
})
test("Windows protects the pinned Agent-Net identity, including concurrent initialization",{skip:process.platform!=="win32",timeout:30000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),"magpie-agent-net-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const store=createLinkStore(dir)
  const [one,two]=await Promise.all([store("test-scope"),store("test-scope")])
  assert.equal(one.seed,two.seed)
  const route=offered()
  await one.pin(route)
  const saved=await store("test-scope")
  assert.equal(saved.seed,one.seed)
  assert.deepEqual(saved.route,route)
  const names=await readdir(dir)
  assert.equal(names.length,1)
  const file=join(dir,names[0]), ciphertext=await readFile(file,"utf8")
  assert.ok(!ciphertext.includes(saved.seed) && !ciphertext.includes(route.networkId))
  await writeFile(file,"bad")
  await assert.rejects(store("test-scope"))
  assert.equal(await readFile(file,"utf8"),"bad")
})
function scheduled(answers){
  let time=0
  const calls=[],timers=new Map()
  const router=createGuestRouter({
    ready:async()=>{},now:()=>time,wall:()=>time,
    schedule:(fn,ms)=>{timers.set(fn,time+ms);return fn},clear:fn=>timers.delete(fn),
    rpc:async(target,op,ms,transport)=>{
      calls.push({...op,target,transport})
      if(op.op==="allocate")return answers.shift()
      if(op.op==="caps")return caps
      return {}
    }
  })
  return {router,calls,async advance(ms){
    const end=time+ms
    for(;;){
      const next=[...timers.entries()].sort((a,b)=>a[1]-b[1])[0]
      if(!next||next[1]>end)break
      const [fn,at]=next
      timers.delete(fn)
      time=at
      await fn()
      await new Promise(resolve=>setImmediate(resolve))
    }
    time=end
  }}
}
test("linked renewal, heartbeat and release remain on the owner socket with the new generation",async()=>{
  const route={linked:true}
  const first=fakeGrant({linkedShareExecutor:true,directStatusBatch:true}),next=fakeGrant({linkedShareExecutor:true})
  const {router,calls,advance}=scheduled([first,next])
  const task=opts()
  const run=await router.prepare(peer("owner"),share.shareId,{...task,ownerTransport:route})
  await run.invoke(REMOTE_AGENT_CHANNEL,[{op:"open",runId:task.runId}])
  const phase=createHash("sha256").update(task.sessionId).digest().readUInt32BE(0)%60000
  const due=60000+Math.ceil(phase/60000*15000)
  await advance(due-1)
  assert.equal(calls.filter(c=>c.op==="allocate").length,1)
  await advance(1)
  await run.finish()
  const allocations=calls.filter(c=>c.op==="allocate")
  assert.equal(allocations.length,2)
  assert.equal(allocations[1].preferredExecutorDeviceId,"executor")
  assert.ok(allocations.every(c=>c.linkedShareExecutor && c.sessionId===task.sessionId))
  assert.ok(calls.every(c=>c.transport===route))
  assert.ok(calls.some(c=>c.op==="direct-status-batch"))
  assert.equal(calls.at(-1).generation,next.generation)
  assert.equal(calls.at(-1).target,peer("owner"))
})
test("a missing or false linked executor grant is released before any executor RPC",async()=>{
  for(const fields of [{},{linkedShareExecutor:false}]){
    const route={linked:true},row=fakeGrant(fields),{router,calls}=scheduled([row])
    await assert.rejects(router.prepare(peer("owner"),share.shareId,{...opts(),ownerTransport:route}),
      error=>classifyFailure(error).reason==="agent_net_required")
    assert.deepEqual(calls.map(c=>c.op),["allocate","direct-release"])
    assert.ok(calls.every(c=>c.target===peer("owner") && c.transport===route))
    assert.equal(calls[1].generation,row.generation)
    await router.stop()
  }
})
test("a renewal cannot silently switch transport or replay open",async()=>{
  const first=fakeGrant({linkedShareExecutor:true}),next=fakeGrant()
  const {router,calls,advance}=scheduled([first,next])
  const task=opts()
  const run=await router.prepare(peer("owner"),share.shareId,{...task,ownerTransport:{linked:true}})
  await run.invoke(REMOTE_AGENT_CHANNEL,[{op:"open",runId:task.runId}])
  await advance(60_000)
  assert.ok(run.signal.aborted)
  assert.equal(calls.filter(c=>c.op==="open").length,1)
  assert.deepEqual(calls.filter(c=>c.op==="direct-release").map(c=>c.generation).sort(),[first.generation,next.generation].sort())
  await router.stop()
})

test("a linked executor denial releases on Agent-Net without a legacy open",async()=>{
  const route={linked:true},grant=fakeGrant({linkedShareExecutor:true})
  const calls=[]
  const router=createGuestRouter({
    async ready(target,signal,refresh,via){
      assert.equal(via,route)
      if(target===peer("executor"))throw Object.assign(Error("denied"),{code:"FORBIDDEN"})
    },
    async rpc(target,op,timeout,via){
      calls.push({...op,target,via})
      return op.op==="allocate" ? grant : {}
    }
  })
  await assert.rejects(router.prepare(peer("owner"),share.shareId,{...opts(),ownerTransport:route}),{code:"FORBIDDEN"})
  assert.deepEqual(calls.map(c=>c.op),["allocate","direct-release"])
  assert.equal(calls[1].generation,grant.generation)
  assert.ok(calls.every(c=>c.target===peer("owner") && c.via===route))
  await router.stop()
})

test("only a confirmed online host can refresh a stale route, once, using the original device and seed",async()=>{
  const original=linking()
  const first=await original.routes.select(share,session)
  original.routes.close()
  const replacement=offered()
  const live={...share,hostOnline:true}
  let now=0, busy=true
  const f=linking({owner:original.owner,cache:original.cache,answer:{ok:true,result:{route:replacement}},
    clock:()=>now,inUse:()=>busy})
  const old=await f.routes.select(live,session)
  const fail=()=>Error("AGENT_NET_SHARING_HOST_UNAVAILABLE")
  for(let i=0;i<2;i++)old.report("acquire",fail())
  assert.equal(await f.routes.select(live,session),old)
  old.report("acquire",fail())
  assert.equal(await f.routes.select(live,session),old)
  assert.equal(f.joins.length,0)
  busy=false
  const offline=await f.routes.select({...live,hostDeviceOnline:false},session)
  assert.equal(old.closed,true)
  assert.equal(f.joins.length,0)
  const recovered=await Promise.all(Array.from({length:10},()=>f.routes.select(live,session)))
  assert.equal(offline.closed,true)
  const active=recovered[0]
  assert.ok(recovered.every(t=>t===active))
  assert.equal(f.joins.length,1)
  assert.equal(active.identity.deviceId,first.identity.deviceId)
  assert.equal(active.identity.signingKey,first.identity.signingKey)
  assert.equal(active.businessSeed,first.businessSeed)
  assert.equal(active.route.rootPublicKey,replacement.rootPublicKey)
  old.report("acquire",{status:403})
  assert.equal(await f.routes.select(live,session),active)
  for(let i=0;i<3;i++)active.report("acquire",fail())
  const same=await f.routes.select(live,session)
  assert.equal(f.joins.length,1)
  now=300_001
  await f.routes.select(live,session)
  assert.equal(f.joins.length,2)
  assert.equal(same.closed,true)
  f.routes.close()
  const reboot=linking({owner:f.owner,cache:f.cache})
  const restored=await reboot.routes.select(live,session)
  assert.equal(restored.route.rootPublicKey,replacement.rootPublicKey)
  assert.equal(restored.identity.transportKey,first.identity.transportKey)
  assert.equal(reboot.joins.length,0)
  reboot.routes.close()
})

test("a rejected delegation stops the socket without a new pairing or a new identity",async()=>{
  for(const status of [400,403]) {
    const f=linking()
    const row={...share,hostOnline:true}
    const first=await f.routes.select(row,session)
    first.report("acquire",{status,code:"PERMISSION_DENIED"})
    assert.ok(first.denied && first.closed)
    await assert.rejects(f.routes.select(row,session),{code:"FORBIDDEN"})
    assert.equal(f.joins.length,1)
    assert.equal(f.connects.length,1)
    assert.equal(f.cache.size,2)
    f.routes.close()
  }
})

test("transient outages rebuild in place while rate limits, cancellations and revoked links do not re-pair",async()=>{
  let now=0
  const f=linking({clock:()=>now})
  const row={...share,hostOnline:true}
  const first=await f.routes.select(row,session)
  first.report("acquire",{status:429,retryAt:20000})
  await assert.rejects(f.routes.select(row,session),{code:"NOT_CONNECTED"})
  now=20_001
  first.ownerFailure({name:"AbortError"})
  first.ownerFailure({code:"NOT_CONNECTED"})
  assert.equal(await f.routes.select(row,session),first)
  first.ownerReady()
  first.ownerFailure({code:"NOT_CONNECTED"})
  assert.equal(await f.routes.select(row,session),first)
  first.ownerFailure({code:"LINK_NOT_OPEN"})
  const next=await f.routes.select(row,session)
  assert.equal(first.closed,true)
  assert.equal(first.identity.signingKey,next.identity.signingKey)
  assert.equal(f.joins.length,1)
  next.report("acquire",{status:404})
  assert.equal(await f.routes.select(row,session),next)
  next.report("acquire",{status:404})
  await f.routes.select(row,session)
  assert.equal(f.joins.length,2)
  f.routes.close()
})
