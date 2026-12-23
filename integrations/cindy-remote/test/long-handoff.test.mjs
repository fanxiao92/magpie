import test from "node:test"
import assert from "node:assert/strict"
import { createDiagnostics } from "../src/diagnostics.js"
import { createContinuations } from "../src/continuations.js"

function fixture(onEnd) {
  let time = 0
  const jobs = [], closed = []
  const store = createContinuations({
    now: () => time,
    schedule(fn, delay) { const job = { fn, at: time + delay }; jobs.push(job); return job },
    cancel(job) { job.cancelled = true }
  })
  const park = (id, hold) => store.park(id, "exact", { id, cursor: 18 }, s => closed.push(s.id), hold, onEnd)
  const advance = async ms => {
    const end = time + ms
    while (true) {
      jobs.sort((a, b) => a.at - b.at)
      if (!jobs.length || jobs[0].at > end) break
      const job = jobs.shift()
      time = job.at
      if (!job.cancelled) await job.fn()
    }
    time = end
  }
  return { park, store, advance, closed, stall(ms) { time += ms } }
}

test("a long Bash survives 353s, including one transient heartbeat failure, without consuming the tail", async () => {
  const { park, store, advance, closed } = fixture()
  const offsets = []
  park("bash", state => {
    offsets.push(state.cursor)
    if (offsets.length === 2) throw Error("transient")
  })
  await advance(353_000)
  assert.deepEqual(store.take("bash", "exact"), { id: "bash", cursor: 18 })
  await advance(600_000)
  assert.deepEqual(offsets, [18,18,18,18,18,18])
  assert.deepEqual(closed, [])
})

test("a lost run is dropped immediately, other parked tools retain bounded deadlines", async () => {
  const { park, store, advance, closed } = fixture()
  park("gone", () => false)
  park("short")
  park("long", () => undefined)
  await advance(60_000)
  assert.deepEqual(closed, ["gone"])
  await advance(30_000)
  assert.deepEqual(closed, ["gone", "short"])
  await advance(1_109_999)
  assert.deepEqual(closed, ["gone", "short"])
  await advance(1)
  assert.deepEqual(closed, ["gone", "short", "long"])
  store.clear()
  assert.deepEqual(closed, ["gone", "short", "long"])
})

test("an in-flight hold cannot close a newly claimed run or a replacement for the same ID", async () => {
  const { park, store, advance, closed } = fixture()
  let finish, signal
  park("x", (_, ctl) => { signal = ctl; return new Promise(resolve => { finish = resolve }) })
  const tick = advance(60_000)
  assert.ok(store.take("x", "exact"))
  assert.ok(signal.aborted)
  park("x")
  finish(false)
  await tick
  assert.ok(store.take("x", "exact"))
  assert.deepEqual(closed, [])
})

test("24 simultaneous tool waits fit without eviction and the next evicts the oldest", () => {
  const { park, closed } = fixture()
  for (let n = 1; n <= 24; n++) park(n)
  assert.deepEqual(closed, [])
  park(25)
  assert.deepEqual(closed, [1])
})

for (const waitMs of [600_000, 649_938, 708_532, 1_199_999]) {
  test("a matching long tool resumes exactly once after " + waitMs + "ms", async () => {
    const { park, store, advance, closed } = fixture()
    const cursors = []
    park("long", state => { cursors.push(state.cursor); return true })
    await advance(waitMs)
    assert.deepEqual(store.take("long", "exact"), { id: "long", cursor: 18 })
    assert.equal(store.take("long", "exact"), undefined)
    const before = cursors.length
    assert.equal(before, Math.floor(waitMs / 60_000))
    assert.ok(cursors.every(cursor => cursor === 18))
    await advance(1_200_000)
    assert.equal(cursors.length, before)
    assert.deepEqual(closed, [])
  })
}

test("the twenty-minute limit holds even if expiry callbacks are delayed", () => {
  const { park, store, stall, closed } = fixture()
  park("long", () => true)
  stall(1_200_000)
  assert.equal(store.take("long", "exact"), undefined)
  store.clear()
  assert.deepEqual(closed, ["long"])
})

test("a transient hold failure gets one early read per outage and cannot extend the deadline", async () => {
  const { park, store, advance, closed } = fixture()
  let attempts = 0
  park("long", () => {
    attempts++
    if (attempts !== 3) throw Error("connection lost")
  })
  await advance(60_000)
  assert.equal(attempts, 1)
  await advance(15_000)
  assert.equal(attempts, 2)
  await advance(59_999)
  assert.equal(attempts, 2)
  await advance(1)
  assert.equal(attempts, 3)
  await advance(75_000)
  assert.equal(attempts, 5)
  await advance(990_000)
  assert.deepEqual(closed, ["long"])
  assert.equal(store.take("long", "exact"), undefined)
})

test("long waits log one redacted outcome after completion without changing the original result", async () => {
  const lines = []
  const diag = createDiagnostics({ write: line => lines.push(JSON.parse(line.slice("[cindy-remote] ".length))) })
  const { park, store, advance } = fixture(diag.handoffEnd)
  const result = diag.complete()
  let attempt = 0
  park("private-call", () => { if (!attempt++) throw Error("private-cause") })
  await advance(708_532)
  assert.ok(store.take("private-call", "exact"))
  await advance(1_200_000)
  assert.deepEqual(lines.map(line => line.event), ["start", "complete", "handoff_end"])
  assert.deepEqual(lines[2], {schema:1, diagnostic_id:diag.id, started_at_ms:result.started_at_ms,
    event:"handoff_end", handoff_outcome:"claimed", handoff_wait_ms:708_532, hold_count:12, hold_failures:1})
  assert.equal(diag.complete(), result)
  assert.doesNotMatch(JSON.stringify(lines), /private-|exact|cursor/)
})

test("timeouts, evictions, mismatches and unavailable runs are distinct from shutdown", async () => {
  const events = []
  const { park, store, advance } = fixture(outcome => events.push(outcome))
  const live = () => true
  park("fast", live)
  store.take("fast", "exact")
  park("ordinary")
  store.take("ordinary", "wrong")
  assert.deepEqual(events, [])
  park("changed", live)
  store.take("changed", "wrong")
  park("gone", () => false)
  await advance(60_000)
  park("expired", () => undefined)
  await advance(1_200_000)
  for (let n = 1; n <= 25; n++) park(n, live)
  assert.deepEqual(events, ["mismatch", "unavailable", "expired", "evicted"])
  store.clear()
  assert.deepEqual(events.slice(4), Array(24).fill("cleared"))
})

test("a broken handoff observer cannot prevent a claim or cleanup", async () => {
  const { park, store, advance, closed } = fixture(() => { throw Error("logging unavailable") })
  park("claimed", () => true)
  park("expired", () => undefined)
  await advance(649_938)
  assert.ok(store.take("claimed", "exact"))
  await advance(600_000)
  assert.deepEqual(closed, ["expired"])
})

test("handoff diagnostics reject unknown outcomes and untrusted timing values", () => {
  const lines = []
  const { handoffEnd } = createDiagnostics({ write: line => lines.push(line) })
  handoffEnd("private-reason", 1234, 1, 0)
  handoffEnd("claimed", "private-argument", 1, 0)
  handoffEnd("expired", 1000, -1, 0)
  handoffEnd("expired", 1000, 2, Infinity)
  assert.equal(lines.length, 1)
})

test("only confirmed live reads renew the original wait, up to an hour", async () => {
  const { park, store, advance, closed } = fixture()
  park("long", () => true)
  park("ready", () => true)
  await advance(25 * 60_000)
  assert.ok(store.take("ready", "exact"))
  assert.equal(store.take("ready", "exact"), undefined)
  await advance(35 * 60_000 - 1)
  assert.deepEqual(closed, [])
  await advance(1)
  assert.deepEqual(closed, ["long"])
})

test("missing evidence and transport errors cannot renew a parked reply", async () => {
  const { park, advance, closed } = fixture()
  let live = true
  park("unknown", () => undefined)
  park("lost", () => { if (!live) throw Error("offline"); return true })
  await advance(18 * 60_000)
  live = false
  await advance(2 * 60_000)
  assert.deepEqual(closed, ["unknown"])
  await advance(3 * 60_000)
  assert.deepEqual(closed, ["unknown", "lost"])
})

test("a delayed hold cannot revive an expired reply", async () => {
  const { park, store, advance, stall, closed } = fixture()
  let pass = 0
  park("late", () => { if (++pass === 19) stall(60_000); return pass === 19 })
  await advance(19 * 60_000)
  stall(60_000)
  assert.equal(store.take("late", "exact"), undefined)
  assert.deepEqual(closed, ["late"])
})

test("path reload holds span every parked reply and release once on every exit", () => {
  let pending = 0
  const store = createContinuations({ capacity:2, holdReload() {
    pending++
    return () => { pending-- }
  } })
  const park = id => store.park(id, "scope", { id }, () => {})
  park("first")
  assert.equal(park("first"), false)
  assert.equal(pending, 1)
  park("second")
  park("third")
  assert.equal(pending, 2)
  store.take("second", "wrong")
  assert.equal(pending, 1)
  store.take("third", "scope")
  assert.equal(pending, 0)
  park("last")
  store.clear()
  store.clear()
  assert.equal(pending, 0)
})

test("24 long tools tolerate intermittent heartbeat failures, release and expire once", async()=>{
  const events=[]
  const {park,store,advance,closed}=fixture((outcome,elapsed,holds,failures)=>events.push({outcome,elapsed,holds,failures}))
  const calls=new Map()
  for (let i=1;i<=24;i++) {
    assert.ok(park(i,state=>{
      assert.equal(state.cursor,18)
      const count=(calls.get(i) || 0)+1
      calls.set(i,count)
      if (count%9===0) throw Error("temporary loss")
      return true
    }))
  }
  for (const minutes of [12,13,20,14]) {
    await advance(minutes*60000)
    const id=events.length+1
    assert.equal(store.take(id,"exact")?.id,id)
    assert.equal(store.take(id,"exact"),undefined)
  }
  assert.equal(closed.length,0)
  await advance(60000)
  assert.equal(closed.length,20)
  assert.equal(new Set(closed).size,20)
  assert.equal(events.length,24)
  assert.ok(events.every(e=>e.failures>0 && e.holds>=10))
  assert.equal(events.filter(e=>e.outcome==="claimed").length,4)
  assert.ok(events.filter(e=>e.outcome==="expired").every(e=>e.elapsed===3600000))
  const ticks=[...calls]
  await advance(60*60000)
  assert.deepEqual([...calls],ticks)
  assert.equal(events.length,24)
})

test("failed holds report only their closed reason and HTTP status",async()=>{
  const logs=[]
  const d=createDiagnostics({write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
  const {park,advance}=fixture(d.handoffEnd)
  let calls=0
  park("private-name",()=>{
    if(++calls===1) throw Object.assign(Error("private-data"),{upstreamStatus:403})
    return false
  })
  await advance(76000)
  const last=logs.at(-1)
  assert.equal(last.handoff_outcome,"unavailable")
  assert.equal(last.hold_failure_reason,"authorization_revoked")
  assert.equal(last.hold_failure_status,403)
  assert.doesNotMatch(JSON.stringify(logs),/private/)
})
