import test from "node:test"
import assert from "node:assert/strict"
import { shareBackend } from "../src/backend.js"
import { chatResponse } from "../src/chat.js"
import { createDiagnostics } from "../src/diagnostics.js"

const secret = "private-fixture-value"
const fault = fields => Object.assign(new Error(secret), fields)
const share = { shareId:"share", status:"active", providerId:"p", hostDeviceId:"host", owner:{displayName:"owner"} }

// Exercise the real Chat -> backend -> open/close -> recovery path without a live relay.
async function fixture(t, { fail, onWait, maxAttempts, jitter = 0, onList, onConnect } = {}) {
  const calls = [], waits = [], logs = [], opens = [], sends = [], pending = new Map()
  const ctl = new AbortController()
  let lists = 0
  const backend = shareBackend({
    account:{}, bridge:{close(){}}, region:"cn",
    list:async () => ({shares:onList?.(++lists) ?? [share]}),
    connect:async () => ({
      close(){}, async reconnect() { calls.push("check") }, ...onConnect?.(),
      async invoke(channel, [op]) {
        if (!op) return {providers:[{id:"p",models:{pi:[{id:"chatgpt/gpt-6.3-astra",contextWindow:272000}]}}]}
        const name = op.method || op.op
        calls.push(name)
        if (name === "open") opens.push(op)
        if (name === "send") sends.push(op.payload.json[0].content[0].text)
        const error = fail?.(name, opens.length, ctl)
        if (error) throw error
        if (name === "caps") return {version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,
          localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
        if (name === "open") pending.set(op.runId,[{t:"started",handle:{id:"native"}}])
        if (name === "send") pending.get(op.runId).push({t:"result",callId:op.callId,ok:true},
          {t:"event",event:{type:"done",data:{result:"answer"}}})
        if (name === "poll") {
          const {runId,cursor} = op.runs[0]
          const frames = pending.get(runId).splice(0)
          assert.ok(frames.length)
          const data = Buffer.from(frames.map(frame => JSON.stringify(frame)+"\n").join(""))
          return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
        }
        return {}
      },
    }),
  })
  t.after(() => backend.close())
  backend.recovery = {maxAttempts,random:()=>jitter,wait:async ms => {
    calls.push("wait"); waits.push(ms); await onWait?.(ctl, backend)
  }}
  const [route] = await backend.catalog()
  const messages = [{role:"user",content:secret}]
  async function ask(options = {}) {
    const d = createDiagnostics({write:line => logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
    const response = await chatResponse({model:route.id,messages,...options},route,backend,ctl.signal,d,"session")
    const text = await response.text()
    assert.doesNotMatch(text + JSON.stringify(logs), /private-fixture-value/)
    return {status:response.status,text}
  }
  return {ask,messages,calls,opens,sends,waits,logs}
}

const firstOpenFails = (name,n) => name === "open" && n === 1 && fault()
for (const stream of [false,true]) {
  test("one unacknowledged Pi open is cleaned up before retry and sends once, stream=" + stream,async t => {
    const f = await fixture(t,{fail:firstOpenFails,jitter:stream ? 1 : 0})
    const result = await f.ask({stream})
    assert.equal(result.status,200)
    assert.match(result.text,/answer/)
    assert.deepEqual(f.waits,[stream ? 6000 : 5000])
    assert.deepEqual(f.calls.filter(x => ["open","close","wait","send"].includes(x)),["open","close","wait","open","send","close"])
    assert.notEqual(f.opens[0].runId,f.opens[1].runId)
    assert.deepEqual(f.opens[0].payload,f.opens[1].payload)
    assert.deepEqual(f.sends,[secret])
  })
}

test("a generic remote failure cannot loop or exceed a lower attempt budget",async t => {
  for (const maxAttempts of [1,4]) {
    const f = await fixture(t,{maxAttempts,fail:name => name === "open" && fault({code:"REMOTE_ERROR"})})
    assert.equal((await f.ask()).status,409)
    assert.equal(f.opens.length,maxAttempts === 1 ? 1 : 2)
    assert.equal(f.waits.length,f.opens.length-1)
    assert.equal(f.sends.length,0)
  }
})

for (const [label,fields] of [
  ["authorization",{status:403}],["nested authentication",{cause:fault({code:"TOKEN_EXPIRED"})}],
  ["request",{code:"BAD_REQUEST"}],["version",{code:"VERSION_MISMATCH"}],["HTTP",{upstreamStatus:502}],
  ["opaque code",{code:secret}],["cancelled",{name:"AbortError"}],
]) test("no speculative reopen on " + label,async t => {
  const f = await fixture(t,{fail:name => name === "open" && fault(fields)})
  assert.ok((await f.ask()).status >= 400)
  assert.deepEqual(f.waits,[])
  assert.equal(f.opens.length,1)
  assert.equal(f.sends.length,0)
})

test("a failed cleanup keeps the original failure and prevents a second open",async t => {
  const f = await fixture(t,{fail:name => name === "close" ? fault({code:"NOT_CONNECTED"}) : name === "open" && fault()})
  assert.equal((await f.ask()).status,409)
  assert.deepEqual(f.waits,[])
  assert.equal(f.logs.at(-1).reason,"unknown")
  assert.equal(f.logs.at(-1).last_operation,"open")
})

test("an unknown upload, poll or send failure is never an open failure",async t => {
  for (const at of ["upload","poll","send"]) {
    const f = await fixture(t,{fail:name => name === at && fault()})
    const options = at === "upload" ? {messages:[{role:"system",content:"x".repeat(70000)},...f.messages]} : {}
    assert.equal((await f.ask(options)).status,409)
    assert.ok(f.calls.includes(at))
    assert.deepEqual(f.waits,[])
    assert.equal(f.sends.length,at === "send" ? 1 : 0)
  }
})

test("cancellation during the open recovery delay prevents a second lease",async t => {
  const f = await fixture(t,{fail:firstOpenFails,onWait:ctl => ctl.abort()})
  await f.ask()
  assert.deepEqual(f.waits,[5000])
  assert.equal(f.opens.length,1)
  assert.equal(f.sends.length,0)
})

test("a failed native open waits and reuses the same task and handle without rebuilding history",async t => {
  const f = await fixture(t,{fail:(name,n) => n === 2 && name === "open" && fault()})
  assert.equal((await f.ask()).status,200)
  f.messages.push({role:"assistant",content:"answer"},{role:"user",content:"follow up"})
  assert.equal((await f.ask()).status,200)
  assert.deepEqual(f.waits,[5000])
  assert.equal(f.opens[1].payload.json.options.resumeSessionId,"native")
  assert.deepEqual(f.opens[1].payload,f.opens[2].payload)
  assert.deepEqual(f.sends,[secret,"follow up"])
})

test("a native open rejection cannot fall through to an immediate history rebuild",async t => {
  for (const failure of [fault({status:403}),fault({code:"BAD_REQUEST"}),fault()]) {
    const f = await fixture(t,{fail:(name,n) => n === 2 && (name === "open" || name === "close") && failure})
    assert.equal((await f.ask()).status,200)
    f.messages.push({role:"assistant",content:"answer"},{role:"user",content:"follow up"})
    assert.ok((await f.ask()).status >= 400)
    assert.deepEqual(f.waits,[])
    assert.equal(f.opens.length,2)
    assert.deepEqual(f.sends,[secret])
  }
})

test("a sibling refresh during backoff cannot replace the retry health check",async t => {
  const f = await fixture(t,{fail:firstOpenFails,onWait:async (_,backend) => { await backend.catalog() }})
  assert.equal((await f.ask()).status,200)
  assert.deepEqual(f.calls.filter(x => ["caps","wait","check","open"].includes(x)),
    ["caps","open","wait","caps","caps","check","open"])
  assert.equal(f.sends.length,1)
})

test("a lost peer or cancellation during the health check prevents a second open",async t => {
  for (const cancel of [false,true]) {
    let checks = 0, controller
    const f = await fixture(t,{fail:firstOpenFails,onWait:ctl => { controller = ctl },
      onConnect:() => ({async reconnect() {
        checks++
        if (cancel) controller.abort()
        else throw fault({code:"NOT_CONNECTED"})
      }})})
    await f.ask()
    assert.equal(checks,1)
    assert.equal(f.opens.length,1)
    assert.deepEqual(f.waits,[5000])
    assert.deepEqual(f.sends,[])
  }
})

test("the retry requires current share access before checking the peer",async t => {
  const f = await fixture(t,{fail:firstOpenFails,onList:n => n >= 3 ? [] : [share]})
  assert.ok((await f.ask()).status >= 400)
  assert.equal(f.logs.at(-1).reason,"authorization_revoked")
  assert.equal(f.opens.length,1)
  assert.equal(f.calls.includes("check"),false)
  assert.deepEqual(f.sends,[])
})

test("a successful reopen keeps its own receipt and the previous cleanup in metadata",async t => {
  const f = await fixture(t,{fail:firstOpenFails})
  await f.ask()
  const retry = f.logs.find(row => row.event === "retry"), end = f.logs.at(-1)
  assert.equal(retry.open_failure_kind,"unclassified")
  assert.equal(retry.open_cleanup_ok,true)
  assert.equal(retry.last_operation,"open")
  assert.equal(retry.recovery_mode,"open_retry")
  assert.equal(end.open_retry_scheduled,true)
  assert.equal(end.open_retry_started,true)
  assert.equal(end.open_retry_peer_ready,true)
  assert.equal(end.open_retry_acknowledged,true)
  assert.equal(end.open_failure_kind,undefined)
  assert.equal(end.event,"complete")
})

test("failure metadata distinguishes a rejected open, an upload and an unavailable peer",async t => {
  for (const [fields,kind] of [[{code:"REMOTE_ERROR"},"remote_error"],[{code:secret},"other_rejection"],
    [{status:503},"http_rejection"],[{code:"FORBIDDEN"},"authorization_revoked"]]) {
    const f = await fixture(t,{fail:name => name === "close" ? fault() : name === "open" && fault(fields)})
    await f.ask()
    assert.equal(f.logs.at(-1).open_cleanup_ok,false)
    assert.equal(f.logs.at(-1).open_failure_kind,kind)
  }
  const upload = await fixture(t,{fail:name => name === "upload" && fault()})
  await upload.ask({messages:[{role:"system",content:"x".repeat(70000)},...upload.messages]})
  assert.equal(upload.logs.at(-1).open_dispatched,false)
  assert.equal(upload.logs.at(-1).open_failure_kind,undefined)
  const peer = await fixture(t,{fail:firstOpenFails,onConnect:() => ({async reconnect() { throw fault() }})})
  await peer.ask()
  assert.equal(peer.logs.at(-1).open_retry_peer_ready,false)
  assert.equal(peer.logs.at(-1).open_dispatched,false)
  assert.equal(peer.logs.at(-1).open_retry_acknowledged,undefined)
})

test("an open classification never exposes unapproved fields",() => {
  const d = createDiagnostics({write:()=>{}})
  d.mark({open_failure_kind:secret,open_cleanup_ok:secret,open_retry_peer_ready:secret})
  assert.doesNotMatch(JSON.stringify(d.complete()),/private-fixture-value/)
})
