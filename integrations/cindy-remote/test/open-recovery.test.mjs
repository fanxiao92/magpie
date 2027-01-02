import test from "node:test"
import assert from "node:assert/strict"
import { shareBackend } from "../src/backend.js"
import { chatResponse } from "../src/chat.js"
import { createDiagnostics, diagnosticError } from "../src/diagnostics.js"
import { turnDeadline } from "../src/turn-deadline.js"

const secret = "private-fixture-value"
const fault = fields => Object.assign(new Error(secret), fields)
const share = { shareId:"share", status:"active", providerId:"p", hostDeviceId:"host", owner:{displayName:"owner"} }

// Exercise the real Chat -> backend -> open/close -> recovery path without a live relay.
async function fixture(t, { fail, onWait, maxAttempts, jitter = 0, onList, onConnect, closeReceipt, probe, startFailure } = {}) {
  const calls = [], waits = [], logs = [], opens = [], sends = [], pending = new Map()
  const ctl = new AbortController()
  let lists = 0
  const backend = shareBackend({
    account:{device:{id:"fixture"}}, bridge:{close(){}}, region:"cn",
    list:async () => ({shares:onList?.(++lists) ?? [share]}),
    connect:async () => ({
      close(){}, async reconnect() { calls.push("check") }, ...onConnect?.(),
      async invoke(channel, [op]) {
        if (!op) return {providers:[{id:"p",models:{pi:[{id:"chatgpt/gpt-6.3-astra",contextWindow:272000}]}}]}
        const name = op.method || op.op
        calls.push(name)
        if (name === "open") opens.push(op)
        if (name === "send") sends.push(op.payload.json[0].content[0].text)
        if (probe && name==="poll" && op.waitMs===0) return probe(op,opens.at(-1),ctl)
        const error = await fail?.(name, opens.length, ctl)
        if (error) throw error
        if (name === "close" && closeReceipt !== undefined) return closeReceipt
        if (name === "caps") return {version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,
          localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
        if (name === "open") {
          const code=startFailure?.(opens.length)
          pending.set(op.runId,code ? [{t:"start-failed",error:{code,message:secret}}] : [{t:"started",handle:{id:"native"}}])
        }
        if (name === "send") {
          if (!pending.has(op.runId)) pending.set(op.runId,[])
          pending.get(op.runId).push({t:"result",callId:op.callId,ok:true},
            {t:"event",event:{type:"done",data:{result:"answer"}}})
        }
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
  async function ask(options = {}, signal = ctl.signal, limits, clock) {
    const deadline = limits && turnDeadline(signal, limits, clock)
    if (deadline) signal = deadline.signal
    const d = createDiagnostics({deadline,write:line => logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
    const response = await chatResponse({model:route.id,messages,...options},route,backend,signal,d,"session")
    const text = await response.text()
    assert.doesNotMatch(text + JSON.stringify(logs), /private-fixture-value/)
    return {status:response.status,text}
  }
  return {ask,messages,calls,opens,sends,waits,logs}
}

const firstOpenFails = (name,n) => name === "open" && n === 1 && fault()
for (const phase of ["open","send","poll"]) test("stalled "+phase+" releases the gate and never replays",async t=>{
  let sent = false
  const f = await fixture(t,{fail: (name,n) => {
    if (name === "send") sent = true
    if (n === 1 && name === phase && (phase !== "poll" || sent)) return new Promise(()=>{})
  }})
  const result = await f.ask({stream:true},undefined,{opening:120,sending:120,first_content:450})
  assert.equal(result.status,409)
  const last = f.logs.at(-1)
  assert.equal(last.reason,"timeout")
  assert.equal(last.deadline_kind,phase === "open" ? "opening" : phase === "send" ? "sending" : "first_content")
  assert.equal(f.opens.length,1)
  assert.equal(f.sends.length,phase === "open" ? 0 : 1)
  assert.equal(f.calls.filter(x=>x==="close").length,1)
  assert.equal(f.calls.filter(x=>x==="abort").length,1)
  assert.equal(f.waits.length,0)
  assert.equal((await f.ask()).status,200)
})

test("a lost close receipt cannot pin a cancelled open",async t=>{
  const f=await fixture(t,{fail: name => ["open","close"].includes(name) ? new Promise(()=>{}) : undefined})
  const result=await f.ask({},undefined,{opening:100})
  assert.equal(result.status,409)
  assert.equal(f.logs.at(-1).reason,"timeout")
  assert.equal(f.calls.filter(x=>x==="close").length,1)
  assert.equal(f.sends.length,0)
})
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

for (const [fields,detail] of [
  [{name:"DeviceLinkError",code:"DIRECT_CAPACITY_FULL"},"capacity"], [{code:"DIRECT_QUEUE_FULL"},"capacity"],
  [{code:"TOO_MANY_RUNS"},"capacity"], [{code:"SERVER_BUSY"},"temporary"],
  [{code:"TEMPORARILY_UNAVAILABLE"},"temporary"], [{upstreamStatus:503},"temporary"],
]) test("signal-only open recovery sends once after confirmed cleanup " + JSON.stringify(fields),async t => {
  const f = await fixture(t,{fail:(name,n)=>name==="open" && n===1 && fault(fields)})
  assert.equal((await f.ask()).status,200)
  assert.deepEqual(f.waits,[5000])
  assert.deepEqual(f.sends,[secret])
  assert.deepEqual(f.calls.filter(x=>["open","close","wait","check","send"].includes(x)),
    ["open","close","wait","check","open","send","close"])
  const retry=f.logs.find(x=>x.event==="retry"), end=f.logs.at(-1)
  assert.equal(retry.open_failure_detail,detail)
  assert.equal(retry.open_cleanup_ok,true)
  assert.equal(end.open_retry_acknowledged,true)
  assert.equal(end.replayed,false)
  assert.equal(end.model_send_attempts,1)
  assert.equal(end.connection_retries,1)
})

test("unknown, denied, ambiguous and permanent open errors never inherit a busy retry",async t=>{
  for (const [fields,detail] of [
    [{code:secret},"unknown_code"],[{code:"BAD_REQUEST"},"request"],
    [{code:"SERVER_BUSY",retryable:false},"policy"],[{code:"IPC_ERROR"},"ipc_error"],[{name:"DeviceLinkError",code:"ACCESS_REVOKED"},"policy"],
    [{code:"PEER_RESET"},"peer_reset"],[{code:"REMOTE_AGENT_INVALID"},"request"],
    [{code:"CHANNEL_NOT_ALLOWED"},"policy"],[{code:"SERVER_BUSY",status:403},"policy"],
    [{code:"SERVER_BUSY",cause:fault({status:401})},"policy"],
    [{code:secret,status:503},"unknown_code"],[{code:"SERVER_BUSY",inFlight:true},"ambiguous"],
    [{code:"SERVER_BUSY",status:400},"http"],[{code:"RATE_LIMITED"},"rate_limit"],
    [{name:"TypeError"},"named_error"],[{cause:fault()},"wrapped_error"],
  ]) {
    const f=await fixture(t,{fail:name=>name==="open" && fault(fields)})
    const result=await f.ask()
    assert.ok(result.status>=400)
    assert.deepEqual(f.waits,[])
    assert.equal(f.opens.length,1)
    assert.equal(f.sends.length,0)
    assert.equal(f.logs.at(-1).open_failure_detail,detail)
    assert.ok(result.text.includes("open_detail="+detail))
  }
})
test("busy reopen is bounded and depends on confirmed close and authorization",async t=>{
  for (const mode of ["loop","no-close","revoked","cancel","budget"]) {
    let live=true
    const f=await fixture(t,{maxAttempts:mode==="budget"?1:4,
      fail:name=>name==="open"?fault({code:"SERVER_BUSY"}):name==="close"&&mode==="no-close"&&fault(),
      onList:()=>live?[share]:[],onWait:ctl=>{if(mode==="revoked")live=false;if(mode==="cancel")ctl.abort()}})
    await f.ask()
    assert.equal(f.opens.length,mode==="loop"?2:1)
    assert.equal(f.waits.length,["budget","no-close"].includes(mode)?0:1)
    assert.equal(f.sends.length,0)
    assert.equal(f.logs.at(-1).replayed,false)
  }
})
test("busy after an accepted open cannot retroactively authorize a retry",async t=>{
  for (const op of ["send","poll"]) {
    const f=await fixture(t,{fail:name=>name===op && fault({code:"SERVER_BUSY"})})
    await f.ask()
    assert.equal(f.opens.length,1)
    assert.deepEqual(f.waits,[])
    assert.equal(f.logs.at(-1).open_failure_detail,undefined)
  }
})

test("32 parallel child requests share only the open slots and send each prompt once",async t=>{
  let active=0, peak=0
  const f=await fixture(t,{async fail(name){
    if(name!=="open")return
    peak=Math.max(peak,++active)
    await new Promise(resolve=>setImmediate(resolve))
    active--
  }})
  const messages=Array.from({length:32},(_,i)=>"child-"+i)
  const results=await Promise.all(messages.map(text=>f.ask({messages:[{role:"user",content:text}]},new AbortController().signal)))
  assert.ok(results.every(r=>r.status===200))
  assert.equal(peak,2)
  assert.equal(f.opens.length,32)
  assert.deepEqual([...f.sends].sort(),[...messages].sort())
  const end=f.logs.filter(x=>x.event==="complete")
  assert.equal(end.length,32)
  assert.ok(end.some(x=>x.open_queue_depth>0))
  assert.ok(end.every(x=>x.model_send_attempts===1 && !x.replayed))
})

test("blocked polling never occupies an open slot",async t=>{
  const hold=Promise.withResolvers(), arrived=Promise.withResolvers()
  let polls=0
  const f=await fixture(t,{async fail(name){
    if(name==="poll" && ++polls<=2) {
      if(polls===2)arrived.resolve()
      await hold.promise
    }
  }})
  const first=[f.ask(),f.ask()]
  await arrived.promise
  try { assert.equal((await f.ask()).status,200) }
  finally {hold.resolve();await Promise.all(first)}
  assert.equal(f.sends.length,3)
})

test("a negative close result forbids reopen even when the RPC resolved",async t=>{
  for (const closeReceipt of [false,{ok:false},{closed:false}]) {
    const f=await fixture(t,{closeReceipt,fail:name=>name==="open" && fault({code:"DIRECT_CAPACITY_FULL"})})
    assert.equal((await f.ask()).status,409)
    assert.equal(f.opens.length,1)
    assert.equal(f.logs.at(-1).open_cleanup_ok,false)
    assert.deepEqual(f.waits,[])
    assert.deepEqual(f.sends,[])
  }
})

const stallFirstStart=(op,n)=>op==="poll" && n===1 ? new Promise(()=>{}) : undefined
for(const stream of [true,false]) test("a timed out Pi startup closes, checks the peer and sends once, stream="+stream,async t=>{
  const f=await fixture(t,{fail:stallFirstStart})
  const result=await f.ask({stream},undefined,{waiting_start:75})
  assert.equal(result.status,200)
  assert.deepEqual(f.calls.filter(x=>["open","close","check","send","wait"].includes(x)),
    ["open","close","wait","check","open","send","close"])
  assert.notEqual(f.opens[0].runId,f.opens[1].runId)
  assert.deepEqual(f.opens[0].payload,f.opens[1].payload)
  assert.equal(f.logs.at(-1).recovery_mode,"start_retry")
  assert.equal(f.logs.at(-1).model_send_attempts,1)
  assert.equal(f.logs.at(-1).replayed,false)
  assert.equal(f.logs.at(-1).connection_retries,1)
})

for(const mode of ["twice","lost","cancel","revoked","first content","limited"]) test("startup recovery guard: "+mode,async t=>{
  let now=0
  const f=await fixture(t,{
    fail:(op,n)=>{
      // Expire at the first poll, independent of machine load before open.
      if (mode==="first content" && op==="poll") now=35
      return mode==="twice" && op==="poll" ? new Promise(()=>{}) : stallFirstStart(op,n)
    },
    closeReceipt:mode==="lost"?null:undefined,
    onWait:ctl=>{if(mode==="cancel")ctl.abort()},
    onList:n=>mode==="revoked" && n>2?[]:undefined,
    maxAttempts:mode==="limited"?1:4,
  })
  const result=await f.ask({},undefined,{waiting_start:70,first_content:mode==="first content"?35:2000},
    mode==="first content"?()=>now:undefined)
  if (mode==="first content") assert.equal(f.logs.at(-1).deadline_kind,"first_content")
  assert.ok(result.status>=400)
  assert.equal(f.opens.length,mode==="twice"?2:1)
  assert.equal(f.waits.length,["twice","cancel","revoked"].includes(mode)?1:0)
  assert.equal(f.sends.length,0)
  if(mode==="twice") assert.equal(f.logs.at(-1).deadline_kind,"waiting_start")
  if(mode==="revoked") assert.equal(f.logs.at(-1).reason,"authorization_revoked")
})

test("startup backoff cannot renew the first-content budget or send from a late poll",async t=>{
  let resume
  const pending=new Promise(resolve=>{resume=resolve})
  const f=await fixture(t,{fail:(name,n)=>name==="poll" && n===1 ? pending : undefined,
    onWait:async()=>{resume();await new Promise(resolve=>setTimeout(resolve,180))}})
  const result=await f.ask({},undefined,{first_content:170,waiting_start:55})
  assert.equal(result.status,409)
  assert.equal(f.logs.at(-1).deadline_kind,"first_content")
  assert.equal(f.opens.length,1)
  assert.equal(f.sends.length,0)
})

test("a startup retry cannot move a fresh request to another peer",async t=>{
  const f=await fixture(t,{fail:stallFirstStart,onList:n=>n>2?[{...share,hostDeviceId:"different"}]:undefined})
  assert.ok((await f.ask({},undefined,{waiting_start:75})).status>=400)
  assert.equal(f.logs.at(-1).reason,"authorization_revoked")
  assert.equal(f.calls.includes("check"),false)
  assert.equal(f.opens.length,1)
  assert.equal(f.sends.length,0)
})

const stallOpen=(op,n)=>op==="open" && n===1 ? new Promise(()=>{}) : undefined
const absent=runId=>({runs:[{runId,from:0,cursor:0,missing:true}]})
for(const stream of [false,true]) test("an opening timeout verifies absence and closes before a single reopen, stream="+stream,async t=>{
  const f=await fixture(t,{fail:stallOpen,probe(op,open){
    assert.deepEqual(op.runs,[{runId:open.runId,cursor:0}])
    return absent(open.runId)
  }})
  const result=await f.ask({stream},undefined,{opening:75})
  assert.equal(result.status,200)
  assert.deepEqual(f.calls.filter(x=>["open","close","check","wait","send"].includes(x)),
    ["open","check","close","wait","check","open","send","close"])
  assert.notEqual(f.opens[0].runId,f.opens[1].runId)
  assert.deepEqual(f.opens[0].payload,f.opens[1].payload)
  assert.deepEqual(f.sends,[secret])
  assert.equal(f.logs.at(-1).open_run_state,"missing")
  assert.equal(f.logs.at(-1).recovery_mode,"open_retry")
})

test("a lost open acknowledgement consumes the original started frame once",async t=>{
  const f=await fixture(t,{fail:(op,n)=>op==="open" && n===1 && fault({code:"NOT_CONNECTED"}),
    probe(op,open){
      const data=Buffer.from(JSON.stringify({t:"started",handle:{id:"native"}})+"\n")
      return {runs:[{runId:open.runId,from:0,cursor:data.length,data:data.toString("base64")}]}
    }})
  const response=await f.ask()
  assert.equal(response.status,200)
  assert.equal(f.opens.length,1)
  assert.deepEqual(f.waits,[])
  assert.deepEqual(f.sends,[secret])
  assert.equal(f.logs.at(-1).open_run_state,"live")
})

for (const mode of ["unknown","foreign","done","bad offset","negative close","abort","denied","twice"]) {
  test("opening timeout guard: "+mode,async t=>{
    const f=await fixture(t,{fail:op=>op==="open" && fault({code:"INVOKE_TIMEOUT",...(mode==="denied"?{status:403}:{})}),
      closeReceipt:mode==="negative close"?{closed:false}:undefined,
      probe(op,{runId},ctl){
        if(mode==="abort") ctl.abort()
        if(mode==="unknown") throw fault({code:"NOT_CONNECTED"})
        if(mode==="foreign") return absent("other")
        if(mode==="done") return {runs:[{runId,cursor:0,done:true}]}
        if(mode==="bad offset") return {runs:[{runId,cursor:7,missing:true}]}
        return absent(runId)
      }})
    assert.ok((await f.ask()).status>=400)
    assert.equal(f.opens.length,mode==="twice"?2:1)
    assert.equal(f.sends.length,0)
    if(mode==="denied") assert.equal(f.calls.includes("check"),false)
  })
}
test("an explicit busy startup rechecks access after confirmed closure and sends once",async t=>{
  const f=await fixture(t,{startFailure:n=>n===1 && "REMOTE_AGENT_BUSY"})
  assert.equal((await f.ask()).status,200)
  assert.deepEqual(f.waits,[5000])
  assert.equal(f.opens.length,2)
  assert.ok(f.opens[0].payload.json.sessionId)
  assert.equal(f.opens[0].payload.json.sessionId,f.opens[1].payload.json.sessionId)
  assert.deepEqual(f.sends,[secret])
  assert.equal(f.logs.at(-1).model_send_attempts,1)
  assert.equal(f.logs.at(-1).start_cleanup_ok,true)
})
test("startup refusal cannot rebuild paid history or infer availability from generic errors",async t=>{
  for(const [code,status,reason] of [
    ["NO_SUBSCRIPTION",422,"subscription_required"],["REMOTE_AGENT_PROVIDER_NOT_ALLOWED",422,"start_denied"],
    ["RATE_LIMITED",422,"start_limited"],["REMOTE_AGENT_UNAVAILABLE",409,"remote_start_failed"],
    ["INTERNAL",409,"remote_start_failed"]
  ]){
    const f=await fixture(t,{startFailure:n=>n===2 && code})
    assert.equal((await f.ask()).status,200)
    f.messages.push({role:"assistant",content:"answer"},{role:"user",content:"follow up"})
    assert.equal((await f.ask()).status,status,code)
    assert.equal(f.logs.at(-1).reason,reason)
    assert.equal(f.opens.length,2)
    assert.deepEqual(f.waits,[])
    assert.deepEqual(f.sends,[secret])
  }
})
test("an unconfirmed close, repeated busy start or cancellation cannot open again",async t=>{
  for(const [options,count] of [[{closeReceipt:{closed:false}},1],[{},2],[{onWait:ctl=>ctl.abort()},1]]){
    const f=await fixture(t,{...options,startFailure:()=>"HOST_BUSY"})
    assert.equal((await f.ask()).status,409)
    assert.equal(f.opens.length,count)
    assert.deepEqual(f.sends,[])
  }
})
test("failed guest admission cannot fall through to native history rebuild",async t=>{
  for(const reason of ["grant_unavailable","open_queue_full","agent_net_required","authorization_revoked"]){
    let admissions=0
    const f=await fixture(t,{onConnect:()=>({
      async prepareRun(){
        if(++admissions>1)throw diagnosticError(reason)
        return {invoke:this.invoke.bind(this),finish(){},transport:{linked:true},executorDeviceId:"fixture"}
      }
    })})
    assert.equal((await f.ask()).status,200)
    f.messages.push({role:"assistant",content:"answer"},{role:"user",content:"follow up"})
    const reply=await f.ask()
    assert.ok(reply.status>=400)
    assert.equal(admissions,2,reason)
    assert.equal(f.logs.at(-1).history_fallback,undefined)
    assert.equal(f.opens.length,1)
    assert.deepEqual(f.sends,[secret])
  }
})
