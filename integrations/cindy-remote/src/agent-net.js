import { createHash, randomBytes, randomUUID } from "node:crypto"
import { link, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { identityHome, resolveCindyAuthorization } from "./core/cindy-account.js"
import { protectAgentNetRecord } from "./core/windows-cindy-store.js"
import { membershipHealth, networkEvent, networkFailure, renewDelegation } from "./agent-net-health.js"
import { untilCancelled } from "./recovery.js"

// The route is supplied by the owner. Only the official endpoint for this
// authenticated realm may receive an identity card, even on a cache hit.
export const origins = { cn:"https://agent-net.cindy.com.cn", global:"https://agent-net.cindy.app" }
const revoked = () => Object.assign(new Error("Agent-Net share is no longer authorized"), {code:"FORBIDDEN"})
const offline = () => Object.assign(new Error("Agent-Net peer unavailable"), {code:"NOT_CONNECTED"})
const hash = data => createHash("sha256").update(data).digest()
const coreURL = new URL("./core/cindy-upstream/agent-net-core.wasm",import.meta.url)
let compiled
export async function loadAgentNetCore() {
  if (!compiled) compiled = readFile(coreURL).then(data => {
    if (hash(data).toString("hex") !== "636aba3bb2183ad51bf8b856f2c728d5bf5285c9b6b3f70ea273bf7f7bb0dc2b") {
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

export async function identityCard(account, nonce, signal) {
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
  loadCore = loadAgentNetCore, getCard = identityCard, report = () => {}, connected = () => {} }) {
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
  const business = sdk.identityFromSeed(share.network ? "cindy-agent-net/sharing-business/2" :
    "cindy-agent-net/linked-sharing-business/1",businessSeed,account.device.id)
  const api = new sdk.AgentNetSharingClient({ base:server, networkId, rootPublicKey, hash, signer:signer(business),
    assertCurrent:guard, fetch:account.fetch, getIdentityCard:nonce => { guard(); return getCard(account,nonce,signal) } })
  const lease = new sdk.AgentNetSharingTransport({ client:api,applicant:signer(identity),assertCurrent:guard,
    verifyCertificate:sdk.verifyCertificate,verifyDelegation:sdk.verifyDelegation,
    scope:{kind:"provider-share",resourceId:shareId,networkId,rootPublicKey,hostDeviceId,memberId,
      guestSubject:sdk.agentNetSharingSubject(userId,account.endpoints.region,region)} })
  const clientFor = grant => new sdk.AgentNetClient(server,identity,grant.issuerCertificate,rootPublicKey,grant,{fetch:account.fetch})
  let socket, renewal, rejections=0, stable
  const connectedAt = new Map()
  const invalidate = (error,grant) => {
    if (sdk.isAgentNetGuestAuthRejection(error) || sdk.isAgentNetDelegationExpired(error)) lease.invalidate(grant)
  }
  async function open() {
    guard()
    let phase = "acquire"
    try {
      const result = await connect(value => { phase = value })
      connected()
      return result
    } catch (error) {
      if (!signal.aborted) report(error?.upstreamStatus ? "identity_card" : phase, error)
      throw error
    }
  }
  async function connect(phase) {
    let grant = await lease.acquire()
    guard()
    const client = clientFor(grant)
    phase("core")
    const module = await loadCore()
    guard()
    const stun = await discoverStun(account,server,sdk,client,signal)
    guard()
    phase("socket")
    let current, watcher, replacing=false
    try {
      current = await sdk.AgentNetSocket.openWithBindings({ client,userId,scoped:true,assertCurrent:guard,lanDiscovery:false,
        onPathChanged(id,path) {
          if (path) connectedAt.set(id,performance.now())
          else connectedAt.delete(id)
        },
        onRelayClosed(code,_server,_local,closedGrant) {
          if (!signal.aborted && Number.isInteger(code) && code >= 1000 && code <= 4999)
            networkEvent("relay",{outcome:"closed",close_code:code})
          if (![4401,4403,4408,4410].includes(code))return
          const currentGrant=watcher?.current() ?? grant
          if(closedGrant && (closedGrant.id!==currentGrant.id || closedGrant.signature!==currentGrant.signature))return
          if(watcher && current!==socket)return
          lease.invalidate(currentGrant)
          if(!watcher || replacing)return
          clearTimeout(stable)
          if(code!==4408 && ++rejections>=2)return report("renew",{status:403,code:"GRANT_INVALID"})
          watcher.refresh()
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
    clearTimeout(stable)
    stable=setTimeout(()=>{ if(socket===current)rejections=0 },60_000)
    stable.unref?.()
    watcher=renewal=renewDelegation({grant, acquire:()=>lease.acquire(), active:()=>!signal.aborted && current===socket,
      expire:()=>current.close(), invalidate, report,
      connected:()=>{rejections=0;connected()},
      replace:async next=>{
        guard()
        replacing=true
        try {await current.replaceClient(clientFor(next));guard()}
        finally {replacing=false}
      }})
    current.once("close",()=>{
      watcher.stop()
      if(socket===current){clearTimeout(stable);socket=undefined;connectedAt.clear()}
    })
    if(!watcher.valid())throw offline()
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
  const transport={client,peers:new Set(),opening:new Map(),linked:true,nativeShare:!!share.network,
    assertCurrent() {
      guard()
      if(renewal && !renewal.valid())throw offline()
    },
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
      clearTimeout(stable)
      renewal?.stop()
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
  now=Date.now, inUse=()=>false, loadSdk=()=>import("./core/cindy-upstream/agent-net.js"),createTransport=createAgentNetTransport }) {
  const slots=new Map(), stop=new AbortController()
  let business
  const guard=()=>stop.signal.throwIfAborted()
  async function select(share,session) {
    guard()
    const realm=account.endpoints?.region, key=account.sessionBridge?.accountKey
    if (!key || !origins[realm] || account.guestOnly || session.endpoints.region!==realm ||
        (!share.network && share.owner?.region!==realm) || !share.memberId || share.status!=="active") return
    const [accountRealm,userId]=JSON.parse(key)
    if(accountRealm!==realm || !userId)throw revoked()
    const {shareId,hostDeviceId,memberId}=share
    const network=share.network
    const scope=network ? JSON.stringify(["magpie-native-v2",key,account.device.id,shareId,memberId,hostDeviceId,
      network.server,network.networkId,network.rootPublicKey]) :
      JSON.stringify(["magpie-agent-net-v1",key,account.device.id,shareId,memberId,hostDeviceId])
    let slot=slots.get(scope)
    if (!slot) {
      slot={health:membershipHealth(now)}
      slots.set(scope,slot)
    }
    if (slot.pending) return slot.pending
    const {health}=slot
    if (health.blockedUntil>now()) throw revoked()
    if (health.retryAt>now()) throw offline()
    if (slot.until>now()) return
    const relink=!network && health.shouldRelink(share)
    if (slot.transport) {
      if (!health.rebuild && !relink && !slot.transport.closed) return slot.transport
      // Runs may be parked between Pi tool calls. Never replace their socket.
      if (inUse(slot.transport)) return slot.transport
      slot.transport.close()
      slot.transport=undefined
      health.replaced()
      networkEvent("rebuild",{outcome:"started",relink})
    }
    slot.pending=(async()=>{
      const [sdk,record]=await Promise.all([loadSdk(),store(scope)])
      guard()
      const identity=network ? sdk.identityFromSeed(JSON.stringify(["cindy-agent-net/sharing-transport/2",
        network.rootPublicKey,"provider-share",shareId]),record.seed,account.device.id) :
        sdk.linkedTransportIdentity(shareId,record.seed,account.device.id)
      let route=network || record.route
      const verify=() => {
        guard()
        if (account.sessionBridge?.accountKey!==key || share.memberId!==memberId ||
            share.hostDeviceId!==hostDeviceId || share.status!=="active") throw revoked()
      }
      verify()
      if(!route || relink) {
        if (relink) health.beginRelink()
        const phase=relink ? "relink" : "pair"
        networkEvent(phase,{outcome:"started"})
        let result
        try {
          result=await bootstrap(share,sdk.PROVIDER_SHARE_AGENT_NET_LINK_CHANNEL,
            [{version:1,signingKey:identity.signingKey,transportKey:identity.transportKey}],stop.signal)
        } catch (error) {
          if (!stop.signal.aborted) health.failure(phase,error)
          throw error
        }
        verify()
        const answer=sdk.readLinkAnswer(result)
        if(!answer.route) {
          networkEvent(phase,{outcome:"failed",code:networkFailure({code:answer.reason}).code})
          if(["agent-net-off","relay-unsupported","CHANNEL_NOT_ALLOWED","limit-reached","rate-limited"].includes(answer.reason)) {
            slot.until=now()+(answer.retryAfterMs ?? 300_000)
            return
          }
          if(answer.reason==="ACCESS_REVOKED" || answer.reason==="invalid") {
            health.blockedUntil=now()+300_000
            throw revoked()
          }
          throw offline()
        }
        route=answer.route
      }
      if(network) {
        if(network.v!==2 || !Object.hasOwn(origins,network.region) || network.server!==origins[network.region] ||
          network.hostDeviceId!==hostDeviceId || !network.networkId.startsWith("account:") ||
          !/^[A-Za-z0-9_-]{43}$/.test(network.rootPublicKey))throw revoked()
      } else if(!sdk.joinRouteAcceptable(route,{base:origins[realm],realm,hostDeviceId}))throw revoked()
      // The account's sharing signer and the per-share transport signer
      // have different lifetimes. Keep both stable across process upgrades.
      if (!network) business ??= store(JSON.stringify(["magpie-agent-net-business-v1",key,account.device.id]))
        .catch(error=>{business=undefined;throw error})
      const credentials=network ? await store(JSON.stringify(["magpie-agent-net-business-v2",key,account.device.id])) : await business
      verify()
      if (!network && (!record.route || relink)) {
        if (JSON.stringify(record.route)!==JSON.stringify(route)) await record.pin(route)
        verify()
        health.relinked()
        networkEvent(relink ? "relink" : "pair",{outcome:"ok"})
      }
      const active=()=>!stop.signal.aborted && slot.transport===transport && !transport.closed
      const report=(phase,error)=>{
        if (!active()) return
        if (health.failure(phase,error)) {
          // A refused delegation must not leave the SDK reconnecting on its own.
          transport.denied=true
          transport.close()
        }
      }
      const transport=createTransport({sdk,account,identity,businessSeed:credentials.seed,share,route,userId,makeClient,
        report, connected:()=>{ if(active()) health.connected() }})
      slot.transport=transport
      transport.ownerFailure=error=>{
        if (!active()) return
        if (["NOT_CONNECTED","DEVICE_OFFLINE","LINK_NOT_OPEN","INVOKE_TIMEOUT"].includes(error?.code)) {
          if (++slot.misses>=2) health.rebuild=true
        }
      }
      slot.misses=0
      transport.ownerReady=()=>{ if(active()) slot.misses=0 }
      networkEvent("select",{outcome:"ready",pinned:!!record.route,host_online:(share.hostDeviceOnline ?? share.hostOnline)===true})
      return transport
    })().finally(()=>{delete slot.pending})
    return slot.pending
  }
  return {select,close(){
    stop.abort()
    for (const slot of slots.values())slot.transport?.close()
    slots.clear()
  }}
}
