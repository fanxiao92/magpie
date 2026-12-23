import test from "node:test"
import assert from "node:assert/strict"
import { createContinuations, continuationKey, transcriptKey } from "../src/continuations.js"

function fixture() {
  let time = 0
  const jobs = [], closed = []
  const store = createContinuations({ now: () => time, capacity: 4,
    schedule(fn, delay) {
      const job = { fn, delay, unref() { this.detached = true } }
      jobs.push(job)
      return job
    }, cancel(job) { job.cancelled = true } })
  const park = id => store.park(id, "match", { id }, state => closed.push(state.id))
  return { store, park, jobs, closed, advance(ms) { time += ms } }
}

test("a parked run can be claimed once, only on the creating backend", () => {
  const { store, park, jobs, closed } = fixture()
  assert.equal(park("x"), true)
  assert.equal(park("x"), false)
  assert.equal(createContinuations().take("x", "match"), undefined)
  assert.deepEqual(store.take("x", "match"), { id: "x" })
  assert.equal(store.take("x", "match"), undefined)
  assert.ok(jobs[0].cancelled && jobs[0].detached)
  park("x")
  jobs[0].fn()
  assert.deepEqual(closed, [])
  assert.deepEqual(store.take("x", "match"), { id: "x" })
})

test("expiry is enforced even before a delayed timer runs", () => {
  const { store, park, jobs, closed, advance } = fixture()
  park("batch")
  advance(39800)
  assert.deepEqual(store.take("batch", "match"), { id: "batch" })
  jobs.shift()
  park("x")
  assert.equal(jobs[0].delay, 90000)
  advance(90000)
  assert.equal(store.take("x", "match"), undefined)
  jobs[0].fn()
  park("y")
  advance(90000)
  jobs[1].fn()
  store.clear()
  assert.deepEqual(closed, ["x", "y"])
})

test("eviction, mismatched fingerprints and repeated shutdown dispose once", () => {
  const { store, park, jobs, closed } = fixture()
  for (const id of "abcde") park(id)
  assert.deepEqual(closed, ["a"])
  assert.equal(store.take("b", "wrong"), undefined)
  assert.equal(store.take("b", "match"), undefined)
  assert.deepEqual(closed, ["a", "b"])
  store.clear()
  store.clear()
  for (const job of jobs) job.fn()
  assert.deepEqual(closed, [..."abcde"])
})

test("failed cleanup does not prevent disposal of other runs", () => {
  const { store, closed, park } = fixture()
  store.park("f", "match", {}, () => { throw Error("failed") })
  store.park("g", "match", {}, async () => { throw Error("failed") })
  park("ok")
  store.clear()
  assert.deepEqual(closed, ["ok"])
})

test("continuation binds every field including tool argument values and assistant text", () => {
  const scope = ["peer", "model", "xhigh"], prefix = transcriptKey([{ role: "user", text: "a" }])
  const call = { id: "one", name: "read", arguments: { path: "a" } }
  const key = continuationKey(scope, prefix, call, "working")
  assert.match(key, /^[a-f0-9]{64}$/)
  assert.equal(key, continuationKey([...scope], prefix, { ...call }, "working"))
  for (const change of [{ id: "two" }, { name: "write" }, { arguments: { path: "b" } }]) {
    assert.notEqual(key, continuationKey(scope, prefix, { ...call, ...change }, "working"))
  }
  assert.notEqual(key, continuationKey(scope, prefix, call, ""))
  assert.notEqual(key, continuationKey(scope, transcriptKey([]), call, "working"))
  assert.notEqual(key, continuationKey(["peer", "model", "low"], prefix, call, "working"))
})

test("a stale replacement cannot reap a claimed or re-parked tool",()=>{
  const {store,park,closed}=fixture()
  park("x")
  const finish=store.replacement("x","match")
  assert.equal(store.replacement("x","other"),undefined)
  assert.ok(store.take("x","match"))
  assert.ok(park("x"))
  assert.equal(finish(),false)
  assert.deepEqual(closed,[])
  assert.ok(store.take("x","match"))
})

test("a superseded long tool stops its heartbeat and releases the reload hold once",()=>{
  const events=[], jobs=[]
  let holds=0,closed=0
  const store=createContinuations({holdReload(){holds++;return ()=>holds--},
    schedule(fn){const job={fn};jobs.push(job);return job},cancel(job){job.cancelled=true}})
  store.park("x","match",{},()=>closed++,async()=>true,outcome=>events.push(outcome))
  const finish=store.replacement("x","match")
  assert.equal(holds,1)
  assert.equal(finish(),true)
  assert.equal(finish(),false)
  assert.equal(holds,0)
  assert.equal(closed,1)
  assert.deepEqual(events,["superseded"])
  assert.ok(jobs.every(j=>j.cancelled))
})
