import test from "node:test"
import assert from "node:assert/strict"
import { createPlugin } from "../src/plugin.js"

const auth = { type: "api", key: "cindy-encrypted-local-session", metadata: { profile: "fixture", accountKey: "a" } }
const rows = id => [{ id, name: id, model: id, context: 100, output: 10 }]
function fixture(catalog, now = Date.now, catalogRevision) {
  const plugin = createPlugin({ directory: "fixture" }, {}, { now, diagnosticLog() {},
    createBackend: async metadata => ({ catalog, metadata, catalogRevision, authorize() {}, close() {},
      async *stream() { yield { type: "done", data: { result: "OK" } } }
    }) })
  return { plugin, models: options => plugin.provider.models({}, { auth, ...options }) }
}

test("concurrent discovery shares work while one caller cancels independently", async () => {
  const gate = Promise.withResolvers()
  const signals = []
  const { models } = fixture(signal => { signals.push(signal); return gate.promise })
  const ac = new AbortController()
  const first = models({ signal: ac.signal })
  const others = Array.from({ length: 15 }, () => models())
  await new Promise(resolve => setImmediate(resolve))
  ac.abort()
  gate.resolve(rows("model"))
  await assert.rejects(first, { name: "AbortError" })
  assert.equal((await Promise.all(others)).filter(result => result.model).length, 15)
  assert.equal(signals.length, 1)
  assert.equal(signals[0].aborted, false)
})

test("failed refresh discards cached routes and expiry is anchored to discovery", async () => {
  let time = 0, calls = 0
  const { models } = fixture(async (_signal, _diagnostic, force) => {
    calls++
    if (force) throw Error("revoked")
    return rows("model-" + calls)
  }, () => time)
  await models()
  time = 119999
  assert.ok((await models())["model-1"])
  time++
  assert.ok((await models())["model-2"])
  await assert.rejects(models({ refresh: true }), /revoked/)
  assert.ok((await models())["model-4"])
})

test("only a cached route miss forces discovery and a cold miss never loops", async () => {
  const calls = []
  const { plugin } = fixture(async (_signal, _diagnostic, force) => {
    calls.push(force)
    return rows(force ? "new" : "old")
  })
  const { fetch } = await plugin.auth.loader(async () => auth)
  const chat = model => fetch("https://cindy-remote.invalid/v1/chat/completions", { method: "POST",
    body: JSON.stringify({ model, messages: [{role: "user", content: "test"}] }) })
  assert.equal((await chat("missing")).status, 404)
  assert.equal((await chat("new")).status, 200)
  assert.deepEqual(calls, [false, true])
})

test("backend invalidation supersedes the TTL and late discovery cannot overwrite refresh", async () => {
  const gate = Promise.withResolvers()
  let revision = 0
  const { models } = fixture(async (_signal, _diagnostics, force) =>
    force ? rows("new") : revision ? rows("updated") : gate.promise, Date.now, () => revision)
  const cold = models()
  await new Promise(resolve => setImmediate(resolve))
  assert.ok((await models({ refresh: true })).new)
  gate.resolve(rows("old"))
  await cold
  assert.ok((await models()).new)
  revision++
  assert.ok((await models()).updated)
})

test("separate accounts and fresh adoption never reuse another catalog", async () => {
  let calls = 0
  const { models, plugin } = fixture(async () => rows("model-" + ++calls))
  await models()
  const other = { ...auth, metadata: { ...auth.metadata, accountKey: "b" } }
  assert.ok((await models({ auth: other }))["model-2"])
  await plugin.auth.methods[0].authorize()
  assert.ok((await models())["model-3"])
})

test("outage has one half-open discovery, bounded backoff and no gateway retry or prompt replay",async()=>{
  let time=0,calls=0,up=false
  const { plugin,models }=fixture(async()=>{
    calls++
    if(!up) throw Object.assign(Error("private"),{code:"NOT_CONNECTED"})
    return rows("model")
  },()=>time)
  const {fetch}=await plugin.auth.loader(async()=>auth)
  const chat=()=>fetch("https://cindy-remote.invalid/v1/chat/completions",{method:"POST",
    body:JSON.stringify({model:"model",messages:[{role:"user",content:"test"}]})})
  for (const [i,wait] of [5000,10000,30000,60000,120000,120000].entries()) {
    const many=await Promise.all(Array.from({length:6},()=>chat()))
    for(const result of many) {
      assert.equal(result.status,503)
      assert.equal(result.headers.get("retry-after"),String(wait/1000))
      const {error}=await result.json()
      assert.equal(error.reason,"connection_lost")
      assert.equal(error.retryable,true)
      assert.ok(!error.message.includes("private"))
    }
    time+=wait-1
    await assert.rejects(models({refresh:true}),{code:"NOT_CONNECTED"})
    assert.equal(calls,i+1)
    time++
  }
  up=true
  assert.equal((await chat()).status,200)
  assert.equal(calls,7)
  up=false
  await assert.rejects(models({refresh:true}))
  time+=5000
  up=true
  assert.ok((await models()).model)
  assert.equal(calls,9)
})
