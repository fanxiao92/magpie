import { createHash, randomBytes, randomUUID } from "node:crypto"
import { link, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { identityHome, resolveCindyAuthorization } from "./core/cindy-account.js"
import { protectAgentNetRecord } from "./core/windows-cindy-store.js"
import { untilCancelled } from "./recovery.js"

// The route is supplied by the owner. Only the official endpoint for this
// authenticated realm may receive an identity card, even on a cache hit.
const origins = { cn:"https://agent-net.cindy.com.cn", global:"https://agent-net.cindy.app" }
const revoked = () => Object.assign(new Error("Agent-Net share is no longer authorized"), {code:"FORBIDDEN"})
const offline = () => Object.assign(new Error("Agent-Net peer unavailable"), {code:"NOT_CONNECTED"})
const hash = data => createHash("sha256").update(data).digest()
const coreURL = new URL("./core/cindy-upstream/agent-net-core.wasm",import.meta.url)
let compiled
export async function loadAgentNetCore() {
  if (!compiled) compiled = readFile(coreURL).then(data => {
    if (hash(data).toString("hex") !== "e8997e2d977de0c23e925b65d08644528933a295ef768be2060d5ef50443c8fb") {
      throw new Error("Unexpected Cindy Agent-Net core")
    }
    return WebAssembly.compile(data)
  })
  return compiled
}

export function createLinkStore(dir = join(identityHome(),"agent-net-v1"), protect = protectAgentNetRecord) {
  return async key => {
    const scope = hash(key).toString("hex")
    const target = join(dir,scope+".enc")
    async function save(value, initial = false) {
      const temp = target+"."+randomUUID()+".tmp"
      const encrypted = await protect(JSON.stringify({...value,scope}),true)
      await writeFile(temp,encrypted,{flag:"wx",mode:0o600})
      try {
        if (initial) await link(temp,target)
        else await rename(temp,target)
      } finally { await unlink(temp).catch(e=>{if(e.code!=="ENOENT")throw e}) }
    }
    async function read() {
      const encrypted = await readFile(target,"utf8")
      const record = JSON.parse(await protect(encrypted,false))
      if (record?.scope!==scope || typeof record.seed!=="string" || !/^[\w-]{43}$/.test(record.seed)) throw revoked()
      return record
    }
    let record
    try { record = await read() }
    catch(error) {
      if (error.code!=="ENOENT") throw error
      await mkdir(dir,{recursive:true,mode:0o700})
      try { await save({seed:randomBytes(32).toString("base64url")},true) }
      catch(e) { if(e.code!=="EEXIST")throw e }
      record = await read()
    }
    return { ...record, pin: route => save({seed:record.seed,route}) }
  }
}

async function identityCard(account, nonce, signal) {
  const auth = await resolveCindyAuthorization(account,null,{signal})
  if (!auth?.auth.apiKey) throw revoked()
  const result = await account.fetch(account.endpoints.auth+"/api/me/identity-card",{
    method:"POST", redirect:"error", signal:AbortSignal.any([signal,AbortSignal.timeout(12_000)]),
    headers:{Authorization:"Bearer "+auth.auth.apiKey,"Content-Type":"application/json"},
    body:JSON.stringify({audience:"cindy-agent-net-sharing",purpose:"network-session",nonce})
  })
  if (!result.ok) throw Object.assign(new Error("Agent-Net identity card request failed"),{upstreamStatus:result.status})
  return result.json()
}

// The Device Link RPC codec accepts a WsLike. Supply the actual scoped
// Agent-Net socket, never a legacy WebSocket with an Agent-Net flag.
export function createAgentNetTransport({ sdk, account, identity, businessSeed, share, route, userId, makeClient,
  loadCore = loadAgentNetCore, getCard = identityCard }) {
  const controller = new AbortController()
  const { signal } = controller
  const accountKey = account.sessionBridge.accountKey
  const {shareId,memberId,hostDeviceId} = share
  const {server,networkId,rootPublicKey,region} = route
  const guard = () => {
    if (signal.aborted || account.sessionBridge.accountKey!==accountKey) throw revoked()
  }
  const signer = identity => ({ identity, sign:async value => sdk.signature(identity.signingPrivateKey,value),
    random:async () => randomBytes(18).toString("base64url") })
  const business = sdk.identityFromSeed("cindy-agent-net/linked-sharing-business/1",businessSeed,account.device.id)
  const api = new sdk.AgentNetSharingClient({ base:server, networkId, rootPublicKey, hash, signer:signer(business),
    assertCurrent:guard, fetch:account.fetch, getIdentityCard:nonce => { guard(); return getCard(account,nonce,signal) } })
  const lease = new sdk.AgentNetSharingTransport({ client:api,applicant:signer(identity),assertCurrent:guard,
    verifyCertificate:sdk.verifyCertificate,verifyDelegation:sdk.verifyDelegation,
    scope:{kind:"provider-share",resourceId:shareId,networkId,rootPublicKey,hostDeviceId,memberId,
      guestSubject:sdk.agentNetSharingSubject(userId,account.endpoints.region,region)} })
  const clientFor = grant => new sdk.AgentNetClient(server,identity,grant.issuerCertificate,rootPublicKey,grant,{fetch:account.fetch})
  let socket
  const connectedAt = new Map()
  const invalidate = (error,grant) => {
    if (sdk.isAgentNetGuestAuthRejection(error) || sdk.isAgentNetDelegationExpired(error)) lease.invalidate(grant)
  }
  async function open() {
    guard()
    let grant = await lease.acquire()
    guard()
    const client = clientFor(grant)
    const module = await loadCore()
    guard()
    const stun = await discoverStun(account,server,sdk,client,signal)
    guard()
    let current
    try {
      current = await sdk.AgentNetSocket.openWithBindings({ client,userId,scoped:true,assertCurrent:guard,lanDiscovery:false,
        onPathChanged(id,path) {
          if (path) connectedAt.set(id,performance.now())
          else connectedAt.delete(id)
        },
        onRelayClosed(code,_server,_local,closedGrant) {
          if ([4401,4403,4408,4410].includes(code)) lease.invalidate(closedGrant ?? grant)
        },
        bindings:{ verifyCertificate:sdk.verifyCertificate,verifyDelegation:sdk.verifyDelegation,
          createTransport:options => sdk.createCoreTransport({...options,identity:identity.transportPrivateKey,
            module,udp:true,publicCandidatesOnly:true,portMapping:false,
            ...(stun && {stunServers:[stun],relayUdpServer:stun})}) }
      })
      guard()
      current.useSessions({ delegatedOnly:true, laneFor:sdk.agentNetSessionLane,
        handlers:peer=>sessions.handlers(peer) })
    } catch (error) { current?.close(); invalidate(error,grant); throw error }
    socket = current
    let timer, ended = false
    function schedule(retry) {
      if (ended || signal.aborted || socket!==current) return
      const left = grant.expiresAt-Date.now()
      if (left<=0) { current.close(); return }
      timer=setTimeout(renew,retry ? Math.min(5000,left) : Math.max(1000,left-60_000))
      timer.unref?.()
    }
    async function renew() {
      if (ended || socket!==current || signal.aborted) return
      let next
      try {
        if (Date.now()>=grant.expiresAt) return current.close()
        next=await lease.acquire()
        guard()
        if (ended || current!==socket) return
        await current.replaceClient(clientFor(next))
        grant=next
        schedule(false)
      } catch(error) { invalidate(error,next ?? grant); schedule(true) }
    }
    current.once("close",()=>{ended=true;clearTimeout(timer);if(socket===current){socket=undefined;connectedAt.clear()}})
    schedule(false)
    return current
  }
  const frames=makeClient({scopedPeersOnly:true,transportAllowed:()=>!signal.aborted && account.sessionBridge.accountKey===accountKey,
    timing:{reconnectBaseMs:5000,reconnectMaxMs:60_000},
    getWsUrl:()=>server.replace(/^https:/,"wss:")+"/api/agent-net/guest/ws",
    getToken:async()=>{guard();return "agent-net-scoped-node"},createWebSocket:open})
  // Match Cindy desktop's scoped session negotiation. Calling openLink on
  // the raw frame client alone skips the session advertised by modern hosts.
  const target = peer => socket?.scopedPeerTarget(peer)?.relayId
  const sessions = new sdk.AgentNetSessionLinks({
    session:peer=>socket?.session(peer) ?? null,
    connect:peer=>socket?.connectSession(peer) ?? Promise.resolve(false),
    agentNetPeer:peer=>target(peer) ? "online" : null,
    connectionEpoch:()=>frames.getConnectionEpoch(),
    selfDeviceId:()=>account.device.id,
    connectedAt:peer=>connectedAt.get(target(peer)) ?? null,
    path:peer=>socket?.pathTo(target(peer)) ?? null,
    log:{debug(){},info(){},warn(){},error(){}}
  })
  const client=sdk.routeSessionPeers(frames,sessions)
  const transport={client,peers:new Set(),opening:new Map(),linked:true,
    nativeSession:peer=>sessions.isLinkReady(peer),
    async authorize(peer,parent) {
      guard()
      const current=socket
      if(!current)throw offline()
      const active=AbortSignal.any([signal,AbortSignal.timeout(6000),...(parent ? [parent] : [])])
      // The host can publish a new executor immediately before returning
      // allocate. Wait for the signed directory, not merely a matching ID.
      for(const delay of [0,150,400,1000]) {
        active.throwIfAborted()
        if(current!==socket)throw offline()
        if(current.scopedPeerTarget(peer))return
        if(delay)await sleep(delay,undefined,{signal:active})
        await untilCancelled(()=>current.refreshDirectory(),active)
        guard()
      }
      if(socket!==current || !current.scopedPeerTarget(peer))throw revoked()
    },
    close() {
      if(transport.closed)return
      transport.closed=true
      controller.abort()
      lease.close()
      api.close()
      client.stop()
      socket?.close()
    }
  }
  try { client.start() } catch(error) { transport.close(); throw error }
  return transport
}

async function discoverStun(account,server,sdk,client,signal) {
  try {
    const response=await account.fetch(server+"/api/agent-net/info",{redirect:"error",
      signal:AbortSignal.any([signal,AbortSignal.timeout(3000)])})
    if(response.ok){
      client.syncClockOffsetFromDate(response.headers.get("date"))
      return sdk.agentNetStunServer(server,await response.json())
    }
  } catch { /* The authenticated Agent-Net uplink works without STUN. */ }
}

// Single-flight per received membership. A cached, verified route can start
// without connecting to the legacy WebSocket at all.
export function createAgentNetRoutes(account,{ bootstrap,makeClient,store=createLinkStore(),
  now=Date.now,loadSdk=()=>import("./core/cindy-upstream/agent-net.js"),createTransport=createAgentNetTransport }) {
  const slots=new Map(), stop=new AbortController()
  let business
  const guard=()=>stop.signal.throwIfAborted()
  async function select(share,session) {
    guard()
    const realm=account.endpoints?.region, key=account.sessionBridge?.accountKey
    if (!key || !origins[realm] || account.guestOnly || session.endpoints.region!==realm ||
        share.owner?.region!==realm || !share.memberId || share.status!=="active") return
    const [accountRealm,userId]=JSON.parse(key)
    if(accountRealm!==realm || !userId)throw revoked()
    const {shareId,hostDeviceId,memberId}=share
    const scope=JSON.stringify(["magpie-agent-net-v1",key,account.device.id,shareId,memberId,hostDeviceId])
    const current=slots.get(scope)
    if(current?.transport || current?.until>now())return current.transport
    if(current?.pending)return current.pending
    const slot={}
    slots.set(scope,slot)
    slot.pending=(async()=>{
      const [sdk,record]=await Promise.all([loadSdk(),store(scope)])
      guard()
      const identity=sdk.linkedTransportIdentity(shareId,record.seed,account.device.id)
      let route=record.route
      if(!route) {
        const result=await bootstrap(share,sdk.PROVIDER_SHARE_AGENT_NET_LINK_CHANNEL,
          [{version:1,signingKey:identity.signingKey,transportKey:identity.transportKey}],stop.signal)
        guard()
        const answer=sdk.readLinkAnswer(result)
        if(!answer.route) {
          if(["agent-net-off","relay-unsupported","CHANNEL_NOT_ALLOWED","limit-reached","rate-limited"].includes(answer.reason)) {
            slot.until=now()+(answer.retryAfterMs ?? 300_000)
            return
          }
          if(answer.reason==="ACCESS_REVOKED" || answer.reason==="invalid")throw revoked()
          throw offline()
        }
        route=answer.route
      }
      if(!sdk.joinRouteAcceptable(route,{base:origins[realm],realm,hostDeviceId}))throw revoked()
      // The account's sharing signer and the per-share transport signer
      // have different lifetimes. Keep both stable across process upgrades.
      business ??= store(JSON.stringify(["magpie-agent-net-business-v1",key,account.device.id]))
        .catch(error=>{business=undefined;throw error})
      const [credentials]=await Promise.all([business,record.route ? undefined : record.pin(route)])
      guard()
      slot.transport=createTransport({sdk,account,identity,businessSeed:credentials.seed,share,route,userId,makeClient})
      return slot.transport
    })().finally(()=>{delete slot.pending})
    return slot.pending
  }
  return {select,close(){
    stop.abort()
    for (const slot of slots.values())slot.transport?.close()
    slots.clear()
  }}
}
