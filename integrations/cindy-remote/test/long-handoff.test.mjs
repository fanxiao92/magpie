import test from "node:test"
import assert from "node:assert/strict"
import { createContinuations } from "../src/continuations.js"

function fixture() {
  let time = 0
  const jobs = [], closed = []
  const store = createContinuations({
    now: () => time,
    schedule(fn, delay) { const job = { fn, at: time + delay }; jobs.push(job); return job },
    cancel(job) { job.cancelled = true }
  })
  const park = (id, hold) => store.park(id, "exact", { id, cursor: 18 }, s => closed.push(s.id), hold)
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
  park("long", () => true)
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
