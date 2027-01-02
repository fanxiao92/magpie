import { createHash, randomBytes } from "node:crypto"
import { createLinkStore, identityCard, origins } from "./agent-net.js"
import { createProviderShareApi } from "./core/cindy-upstream/link.js"
import { diagnosticError } from "./diagnostics.js"
import { untilCancelled } from "./recovery.js"

const hash = data => createHash("sha256").update(data).digest()
const accessChanged = () => diagnosticError("authorization_revoked")
const contexts = new WeakMap()

// Only the official membership reader selects networks. Never send a card to
// a server advertised by a model, by an invitation, or by a directory row.
export async function createDirectory(account, { store = createLinkStore(), now = Date.now,
  sdk = awaitSdk(), bases = origins } = {}) {
  sdk = await sdk
  const key = account.sessionBridge.accountKey, device = account.device.id
  const stop = new AbortController()
  const guard = () => {
    if (stop.signal.aborted || account.sessionBridge.accountKey !== key || device !== account.device.id) throw accessChanged()
  }
  const business = await store(JSON.stringify(["magpie-agent-net-business-v2", key, device]))
  guard()
  const identity = sdk.identityFromSeed("cindy-agent-net/sharing-business/2", business.seed, device)
  const signer = { identity, sign: async data => sdk.signature(identity.signingPrivateKey, data),
    random: async () => randomBytes(18).toString("base64url") }
  const options = { signer, hash, assertCurrent: guard, fetch: account.fetch,
    getIdentityCard: nonce => { guard(); return identityCard(account,nonce,stop.signal) } }
  const reader = sdk.createProviderShareMembershipReader(options)
  const roots = Object.entries(bases).map(([region,server]) => ({region,server,due:0,clients:new Map()}))
  const pins = new Map(), seen = new Set()
  const remember = route => {
    const root=roots.find(r=>r.region===route?.region && r.server===route?.server)
    if(!root || !sdk.joinRouteAcceptable(route,{base:root.server,realm:root.region,hostDeviceId:route.hostDeviceId}))return
    const {server,networkId,rootPublicKey,region}=route
    const scope=JSON.stringify([server,networkId,rootPublicKey])
    if(pins.has(scope) || pins.size>=128)return
    pins.set(scope,{server,networkId,rootPublicKey,region,hostDeviceId:route.hostDeviceId})
    root.due=0
  }
  for(const route of business.route?.origins || [])remember(route)
  let pending
  async function seedOrigins(rows) {
    const count=pins.size
    await boundedMap(rows.filter(row=>row.status==="active" && row.memberId),4,async row=>{
      const {shareId,memberId,hostDeviceId}=row
      const scope=JSON.stringify(["magpie-agent-net-v1",key,device,shareId,memberId,hostDeviceId])
      if(seen.has(scope))return
      const {route}=await store(scope)
      guard()
      if(route?.hostDeviceId!==hostDeviceId || route.region!==account.endpoints.region)return
      remember(route)
      seen.add(scope)
    })
    guard()
    if(pins.size!==count)await business.pin({origins:[...pins.values()]})
  }
  async function refresh(root) {
    if (root.due > now()) return
    const signal = AbortSignal.any([stop.signal,AbortSignal.timeout(5000)])
    try {
      const known=[...pins.values()].filter(route=>route.server===root.server)
      let networks
      try { networks = await untilCancelled(() => reader.read(root.server,signal),signal) }
      catch(error) {
        if (!known.length || [401,403,429].includes(error?.status)) throw error
        networks = []
      }
      guard()
      const next = new Map()
      for (const {networkId,rootPublicKey} of [...known,...(networks || [])]) {
        const scope = JSON.stringify([root.server,networkId,rootPublicKey])
        if (next.has(scope)) continue
        const route = {v:2,networkId,rootPublicKey,server:root.server,region:root.region}
        next.set(scope,root.clients.get(scope) || {route,client:new sdk.AgentNetSharingClient({
          ...options,base:root.server,networkId,rootPublicKey })})
      }
      for (const [k,r] of root.clients) if (!next.has(k)) r.client.close()
      root.clients=next
      root.due=now()+300_000
      root.failed=false
    } catch (error) {
      guard()
      root.failed=true
      root.due=Math.max(now()+15_000,error?.retryAt || 0)
      if ([401,403].includes(error?.status)) {
        for (const entry of root.clients.values()) entry.client.close()
        root.clients.clear()
      }
    }
  }
  async function load(rows) {
    await seedOrigins(rows)
    await Promise.all(roots.map(refresh))
    guard()
    const sources = roots.flatMap(r => [...r.clients.values()])
    const result = await boundedMap(sources,4,async entry => {
      if (entry.retryAt > now()) throw diagnosticError("connection_lost")
      const signal = AbortSignal.any([stop.signal,AbortSignal.timeout(5000)])
      const api = createProviderShareApi({captureScope:()=>({isCurrent:()=>!signal.aborted}),
        request:(path,{method})=>entry.client.request(path,{method,signal})})
      try {
        const rows=await untilCancelled(()=>api.listReceived(),signal)
        guard()
        return rows.map(row=>({...row,network:{...entry.route,hostDeviceId:row.hostDeviceId}}))
      } catch(error) {
        entry.retryAt=error?.retryAt || 0
        throw error
      }
    })
    guard()
    const failed=roots.some(r=>r.failed) || result.some(r=>r.status==="rejected")
    return {failed,shares:result.flatMap(r=>r.status==="fulfilled"?r.value:[])}
  }
  return {
    read(signal, rows=[]) {
      guard()
      pending ||= load(rows).finally(()=>{pending=undefined})
      return signal ? untilCancelled(()=>pending,signal) : pending
    },
    close() {
      stop.abort()
      for (const r of roots) for (const e of r.clients.values()) e.client.close()
    }
  }
}
function awaitSdk() { return import("./core/cindy-upstream/agent-net.js") }

export async function boundedMap(items,limit,job) {
  const output=[]
  let i=0
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
    while (i<items.length) {
      const index=i++
      try { output[index]={status:"fulfilled",value:await job(items[index])} }
      catch(reason) { output[index]={status:"rejected",reason} }
    }
  }))
  return output
}

// The two directories have separate authorization. A failed source cannot
// authorize a stale row, and a collision cannot switch networks by ordering.
export function mergeDirectories(native, linked) {
  const rows=new Map(), conflicts=new Set()
  for(const row of [...native,...linked]) {
    if(rows.has(row.shareId)) conflicts.add(row.shareId)
    rows.set(row.shareId,row)
  }
  for(const key of conflicts) rows.delete(key)
  if(conflicts.size && !rows.size) throw accessChanged()
  return [...rows.values()]
}

export async function listDirectories(account,linked,signal) {
  if(!account.sessionBridge?.accountKey || !account.device?.id) return linked()
  let directory=contexts.get(account)
  if(!directory) {
    directory=createDirectory(account)
    contexts.set(account,directory)
    directory.catch(()=>{if(contexts.get(account)===directory)contexts.delete(account)})
  }
  const [b]=await Promise.allSettled([linked()])
  signal?.throwIfAborted()
  const [a]=await Promise.allSettled([directory.then(d=>d.read(signal,b.value || []))])
  signal?.throwIfAborted()
  const native=a.value?.shares || [], legacy=b.value || []
  if(!native.length && b.status==="rejected") throw b.reason
  if(!legacy.length && !native.length && (a.status==="rejected" || a.value.failed)) {
    throw a.reason || Object.assign(new Error("Agent-Net directory unavailable"),{code:"NOT_CONNECTED"})
  }
  return mergeDirectories(native,legacy)
}

export function closeDirectory(account) {
  const directory=contexts.get(account)
  contexts.delete(account)
  directory?.then(d=>d.close(),()=>{})
}
