import test from "node:test"
import assert from "node:assert/strict"
import { recoveryEvents } from "../src/recovery.js"
import { createDiagnostics, diagnosticError } from "../src/diagnostics.js"

const privateDetail = "private request contents must not reach retry logs"
const unavailable = () => Object.assign(new Error(privateDetail), { code: "BACKPRESSURE", inFlight: false })
function fixture({ failures = 3, maxAttempts, random = () => 0, signal, onWait } = {}) {
  const waits = [], logs = [], sessions = []
  let attempts = 0
  const diagnostic = createDiagnostics({ write: line => logs.push(JSON.parse(line.replace(/^\[cindy-remote\] /, ""))) })
  const stream = async function* (recovery) {
    sessions.push(recovery.sessionId)
    if (++attempts <= failures) throw unavailable()
    yield { type: "done", data: { result: "OK" } }
  }
  return { waits, logs, sessions, get attempts() { return attempts },
    async run() {
      const events = []
      for await (const event of recoveryEvents(stream, { maxAttempts, random, signal, diagnostics: diagnostic,
        wait: async (ms, context) => { waits.push(ms); await onWait?.(ms, context) } })) events.push(event)
      diagnostic.complete()
      return events
    } }
}

test("default recovery waits at least 5, 10 and 30 seconds and permits a fourth attempt", async () => {
  const f = fixture()
  assert.deepEqual(await f.run(), [{ type: "done", data: { result: "OK" } }])
  assert.deepEqual(f.waits, [5000, 10000, 30000])
  assert.equal(f.attempts, 4)
  assert.equal(new Set(f.sessions).size, 1)
  const retry = f.logs.filter(row => row.event === "retry")
  assert.deepEqual(retry.map(row => row.retry_delay_ms), f.waits)
  assert.deepEqual(retry.map(row => row.next_attempt), [2, 3, 4])
  assert.equal(f.logs.at(-1).max_attempts, 4)
  assert.equal(f.logs.at(-1).retry_count, 3)
  assert.equal(JSON.stringify(f.logs).includes(privateDetail), false)
})

test("random jitter adds delay without shortening the configured recovery floors", async () => {
  const f = fixture({ random: () => 0.5 })
  await f.run()
  assert.deepEqual(f.waits, [5500, 11000, 33000])
  assert.deepEqual(f.logs.filter(row => row.event === "retry").map(row => row.retry_delay_ms), f.waits)
})

test("maximum jitter and retries remain bounded even when a caller requests more attempts", async () => {
  const f = fixture({ failures: 100, maxAttempts: 100, random: () => 1 })
  await assert.rejects(f.run(), error => error.code === "BACKPRESSURE")
  assert.equal(f.attempts, 4)
  assert.deepEqual(f.waits, [6000, 12000, 36000])
  assert.equal(f.waits.reduce((a, b) => a + b, 0), 54000)
  assert.equal(f.logs.filter(row => row.event === "retry").length, 3)
})

test("an explicitly reduced attempt budget uses only its corresponding waits", async () => {
  const f = fixture({ failures: 10, maxAttempts: 3 })
  await assert.rejects(f.run(), error => error.code === "BACKPRESSURE")
  assert.equal(f.attempts, 3)
  assert.deepEqual(f.waits, [5000, 10000])
})

test("a successful first attempt does not wait or draw jitter", async () => {
  const f = fixture({ failures: 0, random: () => { throw new Error("must not draw jitter") } })
  await f.run()
  assert.equal(f.attempts, 1)
  assert.deepEqual(f.waits, [])
})

test("cancellation interrupts the long backoff before another attempt", async () => {
  const ctl = new AbortController()
  const f = fixture({ signal: ctl.signal, onWait: async (_ms, { signal }) => {
    assert.equal(signal, ctl.signal)
    ctl.abort()
    signal.throwIfAborted()
  } })
  await assert.rejects(f.run(), error => error.name === "AbortError")
  assert.equal(f.attempts, 1)
  assert.deepEqual(f.waits, [5000])
})

test("unsafe sends and authorization failures never enter the longer recovery schedule", async () => {
  for (const cause of [unavailable(), diagnosticError("authorization_revoked")]) {
    let attempts = 0
    await assert.rejects(async () => {
      for await (const _ of recoveryEvents(async function* (recovery) {
        attempts++
        recovery.sendDispatched = true
        throw cause
      }, { random: () => { throw new Error("must not draw jitter") }, wait: async () => { throw new Error("must not wait") } })) {}
    }, error => error === cause)
    assert.equal(attempts, 1)
  }
})
