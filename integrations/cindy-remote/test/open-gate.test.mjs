import test from "node:test"
import assert from "node:assert/strict"
import { createOpenGate } from "../src/open-gate.js"
import { classifyFailure, createDiagnostics } from "../src/diagnostics.js"

const later = () => new Promise(resolve => setImmediate(resolve))
function fakeClock() {
  let time = 0, id = 0
  const timers = new Map()
  return {
    now:()=>time,
    schedule(fn,ms) { timers.set(++id,{fn,at:time+ms}); return id },
    clear(key) { timers.delete(key) },
    size:()=>timers.size,
    async advance(ms) {
      time+=ms
      for (const [key,t] of [...timers]) if (time>=t.at && timers.delete(key)) t.fn()
      await later()
    }
  }
}
const busy = () => {throw Object.assign(new Error("do not leak"),{code:"TOO_MANY_RUNS"})}
const isReason = reason => error => classifyFailure(error,false).reason===reason

for (const cap of [1,4]) test("parallel Pi child launches respect peer caps, FIFO and independent hosts "+cap,async()=>{
  const gate=createOpenGate(), started=[]
  let running=0, peak=0
  const jobs=Array.from({length:48},(_,i)=>gate.run("host",{maxRuns:cap},async()=>{
    started.push(i)
    peak=Math.max(peak,++running)
    await later()
    running--
    return i
  }))
  assert.equal(await gate.run("other",{},()=>"ready"),"ready")
  assert.deepEqual(await Promise.all(jobs),Array.from({length:48},(_,i)=>i))
  assert.deepEqual(started,Array.from({length:48},(_,i)=>i))
  assert.equal(peak,Math.min(cap,2))
  gate.close()
})

test("a burst opens one probe after cooldown and releases queued work on success",async()=>{
  const clock=fakeClock(),gate=createOpenGate(clock),seen=[]
  const rows=[]
  const diagnostics=createDiagnostics({write:s=>rows.push(s)})
  for (let i=0;i<2;i++) await assert.rejects(gate.run("a",{},busy))
  const {promise,resolve}=Promise.withResolvers()
  const probe=gate.run("a",{diagnostics},async()=>{seen.push(1);await promise})
  const next=gate.run("a",{},()=>seen.push(2))
  await clock.advance(4999)
  assert.deepEqual(seen,[])
  assert.equal(await gate.run("b",{},()=>1),1)
  await clock.advance(1)
  assert.deepEqual(seen,[1])
  resolve()
  await Promise.all([probe,next])
  assert.deepEqual(seen,[1,2])
  const d=diagnostics.complete()
  assert.equal(d.open_queue_wait_ms,5000)
  assert.equal(d.open_cooldown,true)
  assert.equal(d.open_probe,true)
  assert.doesNotMatch(rows.join(""),/do not leak/)
  assert.equal(clock.size(),0)
})

test("opaque rejections pace subsequent launches but never replay the rejected calls",async()=>{
  const clock=fakeClock(), gate=createOpenGate(clock)
  let runs=0
  function reject() { runs++; throw Object.assign(new Error("busy"),{code:"private-code"}) }
  for (let i=0;i<2;i++) await assert.rejects(gate.run("a",{},reject))
  const third=assert.rejects(gate.run("a",{},reject))
  const fourth=gate.run("a",{},()=>++runs)
  await clock.advance(5000); await third
  assert.equal(runs,3)
  await clock.advance(9999)
  assert.equal(runs,3)
  await clock.advance(1)
  assert.equal(await fourth,4)
  assert.equal(clock.size(),0)
})

test("waiters leave on abort, timeout, shutdown and queue saturation without invoking open",async()=>{
  const clock=fakeClock(), gate=createOpenGate(clock)
  let hits=0
  const {promise,resolve}=Promise.withResolvers()
  const blocker=gate.run("a",{maxRuns:1},()=>promise)
  const enqueue=signal=>gate.run("a",{maxRuns:1,signal},()=>hits++)
  const ctrl=new AbortController()
  const abort=assert.rejects(enqueue(ctrl.signal),{name:"AbortError"})
  ctrl.abort(); await abort
  const batch=Array.from({length:64},()=>assert.rejects(enqueue(),isReason("open_wait_timeout")))
  const diagnostics=createDiagnostics({write:()=>{}})
  await assert.rejects(gate.run("a",{maxRuns:1,diagnostics},()=>hits++),isReason("open_queue_full"))
  const full=diagnostics.complete()
  assert.equal(full.open_queue_depth,64)
  assert.equal(full.open_inflight,1)
  await clock.advance(20000)
  await Promise.all(batch)
  const closing=assert.rejects(enqueue(),isReason("session_closed"))
  gate.close(); await closing
  await assert.rejects(enqueue(),isReason("session_closed"))
  resolve(); await blocker
  assert.equal(hits,0)
  assert.equal(clock.size(),0)
})

test("auth, invalid input and isolated old failures never start a cooldown",async()=>{
  const clock=fakeClock(),gate=createOpenGate(clock)
  for (const code of ["FORBIDDEN","BAD_REQUEST","UNAUTHORIZED","VERSION_MISMATCH"]) {
    await assert.rejects(gate.run("a",{},()=>{ throw Object.assign(new Error(),{code}) }))
  }
  await assert.rejects(gate.run("a",{},busy))
  await clock.advance(30001)
  await assert.rejects(gate.run("a",{},busy))
  assert.equal(await gate.run("a",{},()=>1),1)
  assert.equal(clock.size(),0)
})

// Record the diagnostic on the failing open itself. A queued waiter has a
// separate clock and must never be mistaken for the cause of a cooldown.
async function rejectOpen(gate, host, code) {
  const diagnostics = createDiagnostics({write() {}})
  const error = Object.assign(new Error("fixture"), {code})
  await assert.rejects(gate.run(host, {diagnostics}, () => { throw error }), e => e === error)
  return diagnostics.fail(error)
}

for (const [gap, expected] of [[29_999, 5000], [30_000, undefined]]) {
  test("second pressure signal on the same peer after " + gap + " ms", async t => {
    const clock = fakeClock(), gate = createOpenGate(clock)
    t.after(() => gate.close())
    const first = await rejectOpen(gate, "a", "TOO_MANY_RUNS")
    assert.equal(first.open_cooldown_ms, undefined)
    await clock.advance(gap)
    const second = await rejectOpen(gate, "a", "opaque-provider-code")
    assert.equal(second.open_cooldown_ms, expected)

    let launched = 0
    const next = gate.run("a", {}, () => ++launched)
    await clock.advance(0)
    assert.equal(launched, expected ? 0 : 1)
    if (expected) {
      await clock.advance(4999)
      assert.equal(launched, 0)
      await clock.advance(1)
    }
    assert.equal(await next, 1)
    assert.equal(clock.size(), 0)
  })
}

test("a peer's pressure streak survives other peers but resets on success or a non-pressure rejection", async t => {
  const clock = fakeClock(), gate = createOpenGate(clock)
  t.after(() => gate.close())
  for (const outcome of ["success", "FORBIDDEN", "BAD_REQUEST"]) {
    assert.equal((await rejectOpen(gate, outcome, "SERVER_BUSY")).open_cooldown_ms, undefined)
    if (outcome === "success") await gate.run(outcome, {}, () => true)
    else assert.equal((await rejectOpen(gate, outcome, outcome)).open_cooldown_ms, undefined)
    assert.equal((await rejectOpen(gate, outcome, "SERVER_BUSY")).open_cooldown_ms, undefined)
  }
  assert.equal((await rejectOpen(gate, "a", "SERVER_BUSY")).open_cooldown_ms, undefined)
  assert.equal((await rejectOpen(gate, "b", "SERVER_BUSY")).open_cooldown_ms, undefined)
  await gate.run("b", {}, () => true)
  assert.equal((await rejectOpen(gate, "a", "TOO_MANY_RUNS")).open_cooldown_ms, 5000)
  assert.equal(clock.size(), 0)
})

test("failed probes cap the cooldown at 15 seconds and a successful probe resets it", async t => {
  const clock = fakeClock(), gate = createOpenGate(clock)
  t.after(() => gate.close())
  await rejectOpen(gate, "a", "SERVER_BUSY")
  let failure = await rejectOpen(gate, "a", "SERVER_BUSY")
  for (const nextDelay of [10_000, 15_000, 15_000]) {
    const delay = failure.open_cooldown_ms
    const probe = rejectOpen(gate, "a", "SERVER_BUSY")
    await clock.advance(delay)
    failure = await probe
    assert.equal(failure.open_probe, true)
    assert.equal(failure.open_queue_wait_ms, delay)
    assert.equal(failure.open_cooldown_ms, nextDelay)
  }
  const success = gate.run("a", {}, () => true)
  await clock.advance(15_000)
  assert.equal(await success, true)
  assert.equal((await rejectOpen(gate, "a", "SERVER_BUSY")).open_cooldown_ms, undefined)
  assert.equal((await rejectOpen(gate, "a", "SERVER_BUSY")).open_cooldown_ms, 5000)
  assert.equal(clock.size(), 0)
})

test("a cold host admits one open, then two only after success, independent of other hosts",async t=>{
  for(let generation=0;generation<2;generation++) {
    const gate=createOpenGate()
    t.after(()=>gate.close())
    const first=Promise.withResolvers(), next=Promise.withResolvers(), started=[]
    const d=createDiagnostics({write(){}})
    const jobs=Array.from({length:5},(_,i)=>gate.run("one",{diagnostics:i===0?d:undefined},async()=>{
      started.push(i)
      await (i===0?first:next).promise
    }))
    await later()
    try {
      assert.deepEqual(started,[0])
      assert.equal(await gate.run("other",{},()=>"ready"),"ready")
      assert.equal(d.complete().open_warmup,true)
      first.resolve()
      await later()
      assert.deepEqual(started,[0,1,2])
    } finally {
      first.resolve()
      next.resolve()
      await Promise.all(jobs)
    }
    assert.deepEqual(started,[0,1,2,3,4])
    const warm=createDiagnostics({write(){}})
    await gate.run("one",{diagnostics:warm},()=>true)
    assert.equal(warm.complete().open_warmup,undefined)
  }
})

test("a rejected cold open hands one slot to the next caller",async t=>{
  const gate=createOpenGate(),next=Promise.withResolvers(),entered=[]
  t.after(()=>gate.close())
  const bad=assert.rejects(gate.run("host",{},busy))
  const jobs=[1,2,3].map(i=>gate.run("host",{},()=>{ entered.push(i); return next.promise }))
  await bad
  await later()
  try { assert.deepEqual(entered,[1]) }
  finally { next.resolve(); await Promise.all(jobs) }
  assert.deepEqual(entered,[1,2,3])
})

test("the active peer limit is independent of a full host queue",async()=>{
  const gate=createOpenGate()
  const block=Promise.withResolvers()
  const jobs=Array.from({length:128},(_,i)=>gate.run(String(i),{},()=>block.promise))
  try{
    await assert.rejects(gate.run("extra",{},()=>assert.fail("unexpected open")),isReason("open_peer_limit"))
  }finally{
    block.resolve()
    await Promise.all(jobs)
    gate.close()
  }
})
