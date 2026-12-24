import test from "node:test"
import assert from "node:assert/strict"
import * as shares from "../src/core/cindy-shares.js"
import { DeviceLinkClient, REMOTE_AGENT_CHANNEL } from "../src/core/cindy-upstream/link.js"

const account = () => ({ device: { id: "fixture-device", name: "fixture" } })
const session = () => ({ endpoints: { link: "https://fixture.invalid" }, authorizationScheme: "ProviderShareGuest", getToken: async () => "private-fixture-credential" })
const share = (suffix = "1") => ({ status: "active", shareId: "11111111-1111-4111-8111-11111111111" + suffix, hostDeviceId: "fixture-host" })
function fixture(t, { beforeOpen = async () => {}, online = async () => {} } = {}) {
  const original = new Map(), state = new WeakMap()
  let starts = 0, stops = 0, opens = 0, closes = 0, invokes = 0
  const methods = {
    start() { starts++; state.set(this, { peers: new Set(), stopped: false }) },
    waitUntilOnline: online,
    isLinkReady(peer) { return state.get(this).peers.has(peer) },
    openLink: async function (peer) { opens++; await beforeOpen(); state.get(this).peers.add(peer); return {} },
    invoke: async function (peer) {
      const s = state.get(this)
      if (s.stopped || !s.peers.has(peer)) throw Object.assign(new Error("closed fixture transport"), { code: "NOT_CONNECTED" })
      invokes++; return { ok: true, result: { available: true } }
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
  lease.client.invoke = async () => ({ ok:false, error:{ status:403, message:"private" } })
  await assert.rejects(lease.invoke(REMOTE_AGENT_CHANNEL, [{ op:"open" }]),
    error => error.code === "REMOTE_ERROR" && error.upstreamStatus === 403)
  lease.client.invoke = async () => ({ok:false,error:{code:"SERVER_BUSY",inFlight:true,retryable:false,message:"private"}})
  await assert.rejects(lease.invoke(REMOTE_AGENT_CHANNEL,[{op:"open"}]),
    error => error.code === "SERVER_BUSY" && error.inFlight === true && error.retryable === false)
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
