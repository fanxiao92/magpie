import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createCheckpoints } from "../src/compact-checkpoints.js"
import { toolPressure } from "../src/rebuild.js"
import { shareBackend } from "../src/backend.js"
import { chatResponse } from "../src/chat.js"
import { turnDeadline } from "../src/turn-deadline.js"
import { createDiagnostics } from "../src/diagnostics.js"

function fixture(t, {stream=false, compact=true, park=true} = {}) {
  const dir = mkdtempSync(join(tmpdir(),"mp-checkpoint-"))
  const share = {shareId:"share",providerId:"p",hostDeviceId:"host",owner:{displayName:"owner"},status:"active"}
  const native = "private-remote-native-path"
  const ops = [], logs = [], runs = new Map()
  const tools = [{type:"function",function:{name:"read",parameters:{type:"object"}}}]
  const messages = [{role:"user",content:"private initial history " + " a".repeat(1300)}]
  const f = {dir,ops,logs,messages,share,tools,native,session:["client","child"],compact,park,
    opens:()=>ops.filter(o=>o.op==="open"), sends:()=>ops.filter(o=>o.method==="send")}
  const frame = (type,data) => ({t:"event",event:{type,data}})
  function callback(n) {
    if (f.http) return {t:"request",requestId:"00000000-0000-0000-0000-" + String(n).padStart(12,"0"),
      request:{type:"http",method:"POST",path:"/mcp/pi_client",headers:[],body:Buffer.from(JSON.stringify(
        {id:n,method:"tools/call",params:{name:f.callName ?? "read",arguments:{path:"private-tool-"+n}}})).toString("base64")}}
    const id = "permission-" + n
    return {t:"request",requestId:"00000000-0000-0000-0000-" + String(n).padStart(12,"0"),
      request:{type:"interaction",request:{kind:"permission",requestId:id,toolUseId:id,
        toolName:"mcp__pi_client__read",input:{path:"private-tool-" + n}}}}
  }
  function connect() {
    return {close(){},async reconnect(){},async invoke(channel,[op]) {
      if (!op) return {providers:[{id:"p",models:{pi:[{id:"chatgpt/gpt-6.3-astra",contextWindow:272000}]}}]}
      ops.push(op)
      if (op.op==="caps") return {version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,
        localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
      if (op.op==="open") runs.set(op.runId,[{t:"started",handle:{id:f.mismatch ? "other" : native}}])
      const queue = runs.get(op.runId)
      if (op.method==="getContextUsage" && f.probeSwitched) queue.push({t:"state",state:{turnRunning:true,currentTurnId:"turn-b"}})
      if (op.method==="getContextUsage" && f.probeHang) return new Promise(()=>{})
      if (op.method==="getContextUsage" && f.timeout) throw Object.assign(Error("timeout"),{code:"INVOKE_TIMEOUT"})
      if (op.method==="getContextUsage" && f.denied) {
        queue.push({t:"result",callId:op.callId,ok:false,error:{code:"FORBIDDEN",message:"private"}})
        return {}
      }
      if (op.method==="getContextUsage") queue.push({t:"result",callId:op.callId,ok:true,value:{totalTokens:f.empty ? 0 : (f.probeTokens ?? 32750),maxTokens:f.window ?? 272000}})
      if (op.method==="send") {
        if (f.sendFail) throw Object.assign(new Error("private"),{code:"INVOKE_TIMEOUT"})
        if (!f.hideSendResult) queue.push({t:"result",callId:op.callId,ok:true})
        if (f.sends().length===1) {
          queue.push(frame("status",{contextWindow:f.reportedWindow ?? 272000}))
          if (f.compact) queue.push(frame("compact_boundary",{trigger:"auto",preTokens:245675,postTokens:32000}))
          if (!f.unmeasured) queue.push(frame("account_usage",{usage:{inputTokens:(f.total ?? 32750)-250,outputTokens:250}}))
          if (f.park) {queue.push(callback(1));return {}}
        }
        if (f.quota) { queue.push(...f.quota); return {} }
        if (f.stallForeground && !op.payload.json[1].toolsDisabled) return {}
        if (f.abortSuccessor) { f.ctl.abort(); throw f.ctl.signal.reason }
        if (f.parkSuccessor) queue.push(callback(2))
        else queue.push(frame("done",{result:"finished"}))
      }
      if (op.op==="reply" && f.abortMode) {
        if (op.payload.json?.type==="interaction") {
          if (f.abortMode!=="permission-only") {
            f.http=true
            queue.push({...callback(1),requestId:"00000000-0000-0000-0000-000000000002"})
            if (f.abortMode==="stale-receipt") queue.push(frame("tool_result",{toolUseId:"permission-1"}))
          }
          return {}
        }
        if (!["no-receipt","stale-receipt"].includes(f.abortMode)) {
          const receipt=frame("tool_result",{toolUseId:f.abortMode==="wrong-id" ? "other" : "permission-1"})
          if (f.abortMode==="multiple-results") receipt.event.data={toolUseIds:["permission-1","other"]}
          if (f.abortMode==="background") receipt.event.turnScope="background"
          queue.push(receipt)
        }
        if (f.abortMode==="partial") queue.push(frame("text",{text:"partial"}))
        if (f.abortMode==="refused") return {ok:false}
        return {}
      }
      if (op.op==="close" && f.abortMode==="bad-close") return {closed:false}
      if (op.op==="reply") {
        if (f.quota) { queue.push(...f.quota); return {} }
        if (f.boundary) queue.push(frame("compact_boundary",f.boundary))
        if (f.receipt) queue.push(frame("account_usage",{usage:f.receipt}))
        if (f.more) queue.push(callback(f.more))
        else queue.push(frame("done",{result:"finished"}))
      }
      if (op.op==="close" && f.noReceipt && f.opens().length>1 && op.runId===f.opens().at(-1)?.runId) return f.noReceipt()
      if (op.op==="close" && f.failClose) throw Error("close failed")
      if (op.op==="poll") {
        const {runId,cursor}=op.runs[0], frames=runs.get(runId).splice(0)
        if (!frames.length && f.afterReply) return f.afterReply(runId,cursor)
        if (!frames.length && f.abortMode) { f.ctl.abort(); throw f.ctl.signal.reason }
        if (f.stall && f.sends().length >= (f.stallAfter ?? 0) && frames[0]?.t==="started") {
          f.stall--
          if (f.onStall) f.onStall()
          return new Promise(()=>{})
        }
        assert.ok(frames.length)
        const data=Buffer.from(frames.map(x=>JSON.stringify(x)+"\n").join(""))
        return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
      }
      return {}
    }}
  }
  f.restart=()=>{
    f.backend?.close()
    f.backend=shareBackend({bridge:{close(){}},account:{},region:"cn",connect,checkpointDir:dir,list:async()=>{if(f.authFail) throw f.authFail; return {shares:[share]}}})
    f.backend.recovery.wait=async()=>{}
  }
  f.restart()
  t.after(()=>{f.backend.close();rmSync(dir,{recursive:true,force:true})})
  f.ask=async(backend=f.backend)=>{
    const route=f.route ??= (await backend.catalog())[0]
    const deadline=f.limits && turnDeadline(f.ctl?.signal,f.limits,f.clock)
    const d=createDiagnostics({deadline,write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
    const res=await chatResponse({messages,tools,model:route.id,stream},route,backend,deadline?.signal ?? f.ctl?.signal,d,f.session)
    const text=await res.text()
    if (!res.ok) return {error:JSON.parse(text).error,status:res.status,shouldRetry:res.headers.get("x-should-retry")}
    if (!stream) return JSON.parse(text)
    const frames=text.split("\n").filter(l=>l.startsWith("data: {")).map(l=>JSON.parse(l.slice(6)))
    const calls=frames.find(r=>r.choices?.[0]?.delta.tool_calls)?.choices[0].delta.tool_calls
    return {...frames.at(-1),choices:[{message:{role:"assistant",content:null,tool_calls:calls}}]}
  }
  f.result=async(text="private actual output")=>{
    const res=await f.ask(), msg=res.choices[0].message
    messages.push(msg,{role:"tool",tool_call_id:msg.tool_calls[0].id,content:text})
    return res
  }
  return f
}

for (const stream of [false,true]) test("restore only the completed tool suffix after losing a compacted run, stream="+stream,async t=>{
  const f=fixture(t,{stream})
  await f.result()
  f.restart()
  const before=f.ops.length
  const reply=await f.ask()
  assert.equal(reply.cindy_context.epoch,1)
  assert.equal(f.opens()[1].payload.json.options.resumeSessionId,f.native)
  assert.equal(f.opens()[1].payload.json.sessionId,f.opens()[0].payload.json.sessionId)
  assert.notEqual(f.opens()[1].runId,f.opens()[0].runId)
  const after=f.ops.slice(before)
  assert.ok(after.findIndex(o=>o.op==="close")>=0 && after.findIndex(o=>o.op==="close")<after.findIndex(o=>o.op==="open"))
  assert.equal(after.filter(o=>o.op==="reply").length,0)
  assert.equal(f.sends().length,2)
  const sent=f.sends()[1].payload.json[0].content[0].text
  assert.match(sent,/private actual output/)
  assert.match(sent,/private-tool-1/)
  assert.doesNotMatch(sent,/private initial history/)
  assert.equal(f.logs.at(-1).checkpoint_restored,true)
  assert.doesNotMatch(JSON.stringify(f.logs),/private|permission-1/)
})

test("a finished compacted session survives backend replacement without storing transcript or plain handles",async t=>{
  const f=fixture(t,{park:false})
  const first=await f.ask()
  f.messages.push(first.choices[0].message,{role:"user",content:"next question"})
  f.restart()
  const files=readdirSync(f.dir)
  assert.ok(files.some(name=>name.endsWith(".bin")))
  for (const name of files) assert.doesNotMatch(readFileSync(join(f.dir,name)).toString(),/private|finished/)
  await f.ask()
  assert.equal(f.sends()[1].payload.json[0].content[0].text,"next question")
  assert.equal(f.logs.at(-1).checkpoint_restored,true)
  assert.equal(f.opens()[1].payload.json.options.resumeSessionId,f.native)
})

for (const mode of ["empty","denied"]) test("a completed checkpoint verifies the restored context before dispatch: "+mode,async t=>{
  const f=fixture(t,{park:false})
  const first=await f.ask()
  f.messages.push(first.choices[0].message,{role:"user",content:"follow up"})
  f.restart()
  f[mode]=true
  const r=await f.ask()
  if (mode==="denied") {
    assert.ok(r.error)
    assert.equal(f.sends().length,1)
  } else {
    assert.equal(f.sends().length,2)
    assert.match(f.sends()[1].payload.json[0].content[0].text,/private initial history/)
    assert.equal(f.opens().at(-1).payload.json.options.resumeSessionId,undefined)
  }
})

test("an old backend cannot approve the same call after another backend claimed its checkpoint",async t=>{
  const f=fixture(t)
  await f.result()
  const original=f.backend
  f.backend=undefined
  f.restart()
  const replacement=f.backend
  t.after(()=>replacement.close())
  const resumed=await f.ask()
  assert.equal(resumed.choices[0].message.content,"finished")
  f.backend=original
  assert.ok((await f.ask()).error)
  assert.equal(f.sends().length,2)
  assert.equal(f.ops.some(o=>o.op==="reply"),false)
  f.backend=replacement
  original.close()
  f.messages.push(resumed.choices[0].message,{role:"user",content:"current turn"})
  await f.ask()
  assert.equal(f.sends().at(-1).payload.json[0].content[0].text,"current turn")
})

test("a live compacted handoff always uses the pending request once",async t=>{
  const f=fixture(t)
  await f.result()
  await f.ask()
  assert.equal(f.opens().length,1)
  assert.equal(f.sends().length,1)
  assert.equal(f.ops.filter(o=>o.op==="reply").length,1)
  assert.equal(f.ops.filter(o=>o.method==="getContextUsage").length,0)
})

for (const mode of ["edited","subagent","tools","corrupt","uncompacted","missing","empty"]) {
  test("checkpoint cannot replace current history on "+mode,async t=>{
    const f=fixture(t,{compact:mode!=="uncompacted"})
    await f.result()
    f.restart()
    if (mode==="edited") f.messages[0].content+=" changed"
    if (mode==="subagent") f.session[1]="other"
    if (mode==="tools") f.tools[0].function.description="changed declaration"
    if (mode==="missing") f.mismatch=true
    if (mode==="empty") f.empty=true
    if (mode==="corrupt") writeFileSync(join(f.dir,readdirSync(f.dir).find(n=>n.endsWith(".bin"))),"invalid")
    await f.ask()
    assert.equal(f.sends().length,2)
    const prompt=f.sends()[1].payload.json[0].content[0].text
    assert.match(prompt,/private initial history/)
    assert.match(prompt,/private actual output/)
    assert.equal(f.opens().at(-1).payload.json.options.resumeSessionId,undefined)
    assert.equal(f.ops.some(o=>o.op==="reply"),false)
  })
}

test("a lost close receipt prevents reopening an active tool checkpoint",async t=>{
  const f=fixture(t)
  await f.result(); f.restart(); f.failClose=true
  assert.ok((await f.ask()).error)
  assert.equal(f.sends().length,1)
  assert.equal(f.opens().length,1)
})

test("a send without a receipt after restoring does not replay the prompt",async t=>{
  const f=fixture(t)
  await f.result(); f.restart(); f.sendFail=true
  assert.ok((await f.ask()).error)
  assert.equal(f.sends().length,2)
  assert.equal(f.opens().length,2)
})

test("queued permission receipts survive a restart without approving or repeating a tool",async t=>{
  const f=fixture(t)
  await f.result("first result")
  f.more=2; await f.result("second result")
  f.restart()
  const replies=f.ops.filter(o=>o.op==="reply").length
  await f.ask()
  assert.equal(f.ops.filter(o=>o.op==="reply").length,replies)
  const prompt=f.sends()[1].payload.json[0].content[0].text
  assert.doesNotMatch(prompt,/private initial history/)
  for(const value of ["first result","second result"]) assert.equal(prompt.split(value).length,2)
})

for (const stream of [true,false]) test("unmeasured permission handoffs accumulate only new results until the next receipt, stream="+stream,async t=>{
  const f=fixture(t,{stream})
  const first=await f.result("x ".repeat(5000))
  assert.equal(first.cindy_context.tokens,32750)
  f.more=2
  const second=await f.result("second result")
  assert.equal(second.usage,undefined)
  assert.equal(second.cindy_context.tokens,undefined)
  assert.equal(second.cindy_context.epoch,1)
  assert.equal(second.cindy_context.post_tokens,32000)
  assert.ok(second.cindy_context.rebuild_tokens>first.cindy_context.rebuild_tokens+4900)
  assert.ok(second.cindy_context.rebuild_tokens<7000)
  assert.equal(second.cindy_context.rebuild_limit,272000)
  const n=second.cindy_context.estimated_tokens
  assert.ok(n>37740 && n<37930,String(n))
  assert.equal(f.logs.at(-1).handoff_estimate,n)
  assert.equal(f.logs.at(-1).remote_context_tokens,undefined)
  f.more=3
  const third=await f.result()
  assert.ok(third.cindy_context.estimated_tokens>n && third.cindy_context.estimated_tokens<n+150)
  assert.equal(third.usage,undefined)
  f.more=4; f.receipt={inputTokens:41000,outputTokens:122}
  const fourth=await f.ask()
  assert.equal(fourth.usage.total_tokens,41122)
  assert.equal(fourth.cindy_context.tokens,41122)
  assert.equal(fourth.cindy_context.estimated_tokens,undefined)
  assert.equal(f.sends().length,1)
})

test("no handoff estimate crosses a compaction without a watermark",async t=>{
  const f=fixture(t)
  await f.result("previous result")
  f.more=2; f.boundary={trigger:"auto",preTokens:237000}
  const second=await f.result()
  assert.equal(second.cindy_context.epoch,2)
  assert.equal(second.cindy_context.estimated_tokens,undefined)
  assert.equal(second.cindy_context.tokens,undefined)
  f.more=3; f.boundary={trigger:"auto",preTokens:190000,postTokens:9821}
  const third=await f.ask()
  assert.equal(third.cindy_context.tokens,9821)
  assert.equal(third.cindy_context.estimated_tokens,undefined)
})

test("a fresh tool turn with no receipt has a separate estimate and no billing tokens",async t=>{
  const f=fixture(t,{compact:false})
  f.unmeasured=true
  const out=await f.ask()
  assert.equal(out.usage,undefined)
  assert.equal(out.cindy_context.tokens,undefined)
  assert.ok(out.cindy_context.estimated_tokens>1300)
  assert.doesNotMatch(JSON.stringify(f.logs),/private/)
})

test("a retired tool checkpoint skips over 300k tokens already compacted by the peer",async t=>{
  const f=fixture(t)
  f.http=true
  await f.result(" z".repeat(310000))
  f.more=2
  f.boundary={trigger:"auto",preTokens:247533,postTokens:28786}
  await f.result("latest only")
  f.restart()
  const out=await f.ask()
  assert.equal(out.cindy_context.epoch,2)
  assert.equal(f.logs.at(-1).rebuild_estimate,undefined)
  assert.ok(out.cindy_context.rebuild_tokens > 310000)
  assert.equal(out.cindy_context.rebuild_limit,272000)
  assert.equal(out.cindy_context.tokens,undefined)
  assert.equal(f.logs.at(-1).local_rebuild_tokens,out.cindy_context.rebuild_tokens)
  assert.equal(f.logs.at(-1).local_rebuild_limit,272000)
  assert.equal(f.sends().length,2)
  const tail=f.sends()[1].payload.json[0].content[0].text
  assert.ok(tail.length<2000)
  assert.match(tail,/latest only/)
  assert.doesNotMatch(tail,/private-tool-1| z z z/)
})

test("revoking share access invalidates the compacted checkpoint",async t=>{
  const f=fixture(t)
  await f.result()
  f.restart()
  f.share.status="paused"
  assert.ok((await f.ask()).error)
  assert.equal(f.opens().length,1)
  assert.equal(readdirSync(f.dir).filter(n=>n.endsWith(".bin")).length,0)
  f.share.status="active"
  await f.ask()
  assert.equal(f.opens()[1].payload.json.options.resumeSessionId,undefined)
})

for (const failure of ["timeout","denied"]) test("a failed usage query must not authorize a fresh send: "+failure,async t=>{
  const f=fixture(t)
  await f.result(); f.restart(); f[failure]=true
  assert.ok((await f.ask()).error)
  assert.equal(f.sends().length,1)
})

test("a completed checkpoint is published only after confirmed cleanup",async t=>{
  const f=fixture(t,{park:false})
  f.failClose=true
  const r=await f.ask()
  assert.equal(r.choices[0].message.content,"finished")
  assert.equal(readdirSync(f.dir).some(n=>n.endsWith(".bin")),false)
})

test("a checkpoint expires and only one backend can claim a matching prefix",t=>{
  const dir=mkdtempSync(join(tmpdir(),"mp-once-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let clock=Date.now()
  const opts={directory:dir,now:()=>clock,ttl:30000}
  const a=createCheckpoints(opts), b=createCheckpoints(opts)
  const native={task:"task",nativeId:"native",context:{epoch:2,post_tokens:31000}}
  assert.ok(a.save("scope","d",native))
  assert.equal(b.take("scope",()=>"d").nativeId,"native")
  assert.equal(a.take("scope",()=>"d"),undefined)
  assert.ok(a.save("scope","d",native))
  clock+=30001
  assert.equal(b.take("scope",()=>"d"),undefined)
  a.close(); b.close()
})

for (const winner of ["live","replacement","two replacements"]) {
  test("a competing "+winner+" tool return cannot fall through to a fresh model send",async t=>{
    const f=fixture(t)
    f.http=true
    await f.result()
    if (winner==="two replacements") f.restart()
    const first=f.backend
    f.backend=undefined
    f.restart()
    t.after(()=>first.close())
    await f.backend.catalog()
    const peers=winner==="replacement" ? [f.backend,first] : [first,f.backend]
    const results=await Promise.all(peers.map(peer=>f.ask(peer)))
    const actions=f.sends().length-1+f.ops.filter(op=>op.op==="reply").length
    assert.equal(actions,1,"one HTTP result or one verified suffix, no new history")
    assert.equal(results.filter(r=>r.error).length,1)
    assert.equal(f.sends().some(op=>op.payload.json[0].content[0].text.includes("private actual output") &&
      op.payload.json[0].content[0].text.includes("private initial history")),false)
  })
}

for (const directory of [false,true]) test("completed history pressure preserves a still-live tool claim, disk="+directory,t=>{
  const dir=mkdtempSync(join(tmpdir(),"mp-pressure-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let clock=Date.now()
  const cache=createCheckpoints({directory:directory?dir:undefined,now:()=>clock})
  const base={task:"t",nativeId:"n",context:{epoch:1}}
  assert.ok(cache.save("waiting","before",{...base,runId:"old",awaiting:[]}))
  for (let i=0;i<95;i++) assert.ok(cache.save("item"+i,"complete",base))
  clock+=61000
  assert.ok(cache.save("last","complete",base))
  assert.equal(cache.takeTool("waiting","before",undefined,"old")?.runId,"old")
  cache.close()
})

test("64 consecutive backend replacements keep exactly one compacted tip and the latest instruction",async t=>{
  const f=fixture(t,{park:false})
  let reply=await f.ask()
  for(let i=1;i<=64;i++){
    const content="new instruction "+i
    f.messages.push(reply.choices[0].message,{role:"user",content})
    f.restart()
    reply=await f.ask()
    assert.equal(reply.cindy_context.epoch,1)
    assert.equal(f.sends().at(-1).payload.json[0].content[0].text,content)
    assert.equal(f.logs.at(-1).checkpoint_restored,true)
    assert.equal(readdirSync(f.dir).filter(n=>n.endsWith(".bin")).length,1)
  }
  assert.equal(f.opens().length,65)
  assert.equal(f.sends().length,65)
  assert.equal(f.ops.filter(op=>op.method==="getContextUsage").length,64)
  assert.equal(f.ops.filter(op=>op.op==="reply").length,0)
  assert.doesNotMatch(JSON.stringify(f.logs),/private|instruction [0-9]/)
})

test("a repeated result is rejected before another open, including after restart",async t=>{
  const f=fixture(t)
  f.http=true
  await f.result()
  await f.ask()
  f.restart()
  const replay=await f.ask()
  assert.equal(replay.error?.reason,"checkpoint_duplicate")
  assert.equal(replay.status,422)
  assert.equal(replay.shouldRetry,"false")
  assert.equal(replay.error.code,"checkpoint_duplicate")
  assert.equal(replay.error.retryable,false)
  assert.match(replay.error.message,/检查点.*不要重复执行工具/)
  assert.doesNotMatch(JSON.stringify(replay),/private|permission-1|No replay/)
  assert.equal(f.logs.at(-1).checkpoint_duplicate,true)
  assert.equal(f.logs.at(-1).retry_count ?? 0,0)
  assert.equal(f.ops.filter(o=>o.op==="reply").length,1)
  assert.equal(f.opens().length,1)
  assert.equal(f.sends().length,1)
  assert.equal(readdirSync(f.dir).filter(n=>n.endsWith(".used")).length,1)
})

test("clearing expired receipts leaves unrelated files and the active key untouched",t=>{
  const dir=mkdtempSync(join(tmpdir(),"mp-expiry-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let clock=Date.now()
  const cache=createCheckpoints({directory:dir,now:()=>clock,ttl:90000})
  const native={nativeId:"n",task:"t",context:{epoch:1},runId:"wait",awaiting:[]}
  writeFileSync(join(dir,"notes.txt"),"untouched")
  assert.ok(cache.save("scope","call",native))
  assert.ok(cache.takeTool("scope","call"))
  assert.throws(()=>cache.takeTool("scope","call"))
  clock+=100000
  assert.equal(cache.takeTool("scope","call"),undefined)
  cache.clear()
  assert.deepEqual(readdirSync(dir).sort(),["checkpoint-key.enc","notes.txt"])
  cache.close()
})

test("a stale completed-session guard is recovered on cleanup after a simulated process crash",t=>{
  const dir=mkdtempSync(join(tmpdir(),"mp-lock-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let clock=Date.now()
  const cache=createCheckpoints({directory:dir,now:()=>clock})
  const native={task:"task",nativeId:"native",context:{epoch:1}}
  assert.ok(cache.save("first","tip",native))
  const path=readdirSync(dir).find(name=>name.endsWith(".bin")).replace(/\.bin$/,".lock")
  writeFileSync(join(dir,path),"",{flag:"wx"})
  assert.equal(cache.take("first",()=>"tip"),undefined)
  clock+=61000
  assert.ok(cache.save("second","tip",native))
  assert.equal(cache.take("first",()=>"tip").nativeId,"native")
  assert.equal(readdirSync(dir).some(name=>name.endsWith(".lock")),false)
  cache.close()
})

async function cancelTool(f,mode="delivered",result) {
  await f.result(result)
  f.ctl=new AbortController()
  f.abortMode=mode
  const reply=await f.ask()
  assert.ok(reply.error)
  assert.ok(f.ctl.signal.aborted)
  f.ctl=f.abortMode=undefined
  f.restart()
}

for (const http of [false,true]) test("cancelled compacted tool restores only the next user prompt, HTTP="+http,async t=>{
  const f=fixture(t,{stream:http})
  f.http=http
  await cancelTool(f)
  const count=f.ops.filter(o=>o.op==="reply").length
  assert.equal(count,http ? 1 : 2)
  assert.equal(f.logs.at(-1).cancelled_checkpoint_saved,true)
  assert.ok((await f.ask()).error,"the returned tool cannot be claimed twice")
  f.messages.push({role:"user",content:"fresh follow-up"})
  const reply=await f.ask()
  assert.equal(reply.cindy_context?.epoch,1)
  assert.equal(f.opens()[1].payload.json.options.resumeSessionId,f.native)
  assert.equal(f.sends().length,2)
  assert.equal(f.sends()[1].payload.json[0].content[0].text,"fresh follow-up")
  assert.equal(f.ops.filter(o=>o.op==="reply").length,count)
  assert.equal(f.logs.at(-1).cancelled_checkpoint_restored,true)
  assert.doesNotMatch(JSON.stringify(f.logs),/private|permission-1/)
})

for (const mode of ["permission-only","no-receipt","stale-receipt","multiple-results","partial","bad-close","background","wrong-id","refused","uncompacted","edited","different-session","changed-window","missing-handle"]) {
  test("cancelled tool cannot substitute for a verified native history: "+mode,async t=>{
    const f=fixture(t,{compact:mode!=="uncompacted"})
    await cancelTool(f,mode)
    if (mode==="edited") f.messages.at(-1).content+=" edited"
    if (mode==="different-session") f.session=["client","other"]
    if (mode==="changed-window") f.window=436000
    if (mode==="missing-handle") f.mismatch=true
    f.messages.push({role:"user",content:"next question"})
    const reply=await f.ask()
    assert.ok(!reply.error)
    assert.equal(f.sends().length,2)
    assert.match(f.sends()[1].payload.json[0].content[0].text,/private initial history/)
    assert.equal(f.opens().at(-1).payload.json.options.resumeSessionId,undefined)
    assert.notEqual(f.logs.at(-1).cancelled_checkpoint_restored,true)
  })
}

for (const valid of [true,false]) test("large tool returns never replay after cancellation, native available="+valid,async t=>{
  const f=fixture(t)
  await cancelTool(f,"delivered"," output".repeat(263648))
  f.empty=!valid
  f.messages.push({role:"user",content:"continue once"})
  const reply=await f.ask()
  if (valid) {
    assert.ok(!reply.error)
    assert.equal(f.sends().length,2)
    assert.equal(f.sends()[1].payload.json[0].content[0].text,"continue once")
  } else {
    assert.equal(reply.error?.code,"context_length_exceeded")
    assert.equal(f.sends().length,1)
    assert.equal(f.logs.at(-1).rebuild_blocked,true)
  }
  assert.equal(f.opens().length,2)
  assert.equal(f.ops.filter(o=>o.op==="reply").length,2)
})

for (const disk of [false,true]) test("a late cancellation cannot overwrite a completed branch, disk="+disk,t=>{
  const f=fixture(t)
  const cache=createCheckpoints({directory:disk ? f.dir : undefined})
  t.after(()=>cache.close())
  const native={task:"task",nativeId:"new",context:{epoch:1}}
  assert.equal(cache.save("scope","new",native),true)
  assert.equal(cache.save("scope","old",{...native,nativeId:"old",cancelled:true}),false)
  assert.equal(cache.take("scope",()=>"new").nativeId,"new")
  assert.equal(cache.take("scope",()=>"old"),undefined)
})

for (const stream of [false,true]) for (const restart of [false,true]) {
  test("interrupted tool plus two user messages, streaming="+stream+" restart="+restart,async t=>{
    const f=fixture(t,{stream})
    await f.result("preserved-output")
    f.authFail=Object.assign(Error("private auth"),{upstreamStatus:503})
    const interrupted=await f.ask()
    assert.equal(interrupted.error.reason,"upstream_unavailable")
    assert.equal(f.sends().length,1)
    assert.equal(f.ops.filter(o=>o.op==="reply").length,0)
    assert.equal(f.logs.at(-1).model_send_attempts,0)
    f.authFail=undefined
    if (restart) f.restart()
    f.messages.push({role:"user",content:"first correction"},{role:"user",content:"latest constraint"})
    const reply=await f.ask()
    assert.equal(reply.cindy_context.epoch,1)
    assert.equal(f.opens()[1].payload.json.options.resumeSessionId,f.native)
    assert.equal(f.sends().length,2)
    const text=f.sends()[1].payload.json[0].content[0].text
    assert.doesNotMatch(text,/initial history/)
    assert.match(text,/preserved-output[\s\S]*first correction[\s\S]*latest constraint/)
    assert.equal(text.split("preserved-output").length,2)
    assert.equal(f.ops.filter(o=>o.op==="reply").length,0)
    assert.equal(f.logs.at(-1).followup_messages,2)
    assert.equal(f.logs.at(-1).followup_checkpoint_hit,true)
    assert.equal(f.logs.at(-1).checkpoint_restored,true)
    assert.doesNotMatch(JSON.stringify(f.logs),/preserved-output|private|correction|latest constraint/)
    f.restart()
    const repeated=await f.ask()
    assert.equal(repeated.status,422)
    assert.equal(repeated.error.reason,"checkpoint_duplicate")
    assert.equal(repeated.error.retryable,false)
    assert.equal(repeated.shouldRetry,"false")
    assert.equal(f.sends().length,2)
  })
}

test("a failed authorization leaves a live result claim available",async t=>{
  const f=fixture(t)
  f.http=true
  await f.result()
  f.authFail=Object.assign(Error("temporarily offline"),{upstreamStatus:502})
  assert.equal((await f.ask()).error.reason,"upstream_unavailable")
  f.authFail=undefined
  assert.ok(!(await f.ask()).error)
  assert.equal(f.opens().length,1)
  assert.equal(f.sends().length,1)
  assert.equal(f.logs.at(-1).run_resumed,true)
})

for(const mode of ["changed prefix","different session","window","lost close","different call"]) {
  test("follow-up cannot bypass "+mode,async t=>{
    const f=fixture(t)
    await f.result()
    f.restart()
    if(mode==="changed prefix") f.messages[0].content+=" changed"
    if(mode==="different session") f.session=["client","other"]
    if(mode==="window") f.window=436000
    if(mode==="lost close") f.failClose=true
    if(mode==="different call") f.messages[1].tool_calls[0].function.arguments='{"path":"other"}'
    f.messages.push({role:"user",content:"next task"})
    const reply=await f.ask()
    assert.notEqual(f.logs.at(-1).checkpoint_restored,true)
    if(mode==="lost close") {
      assert.ok(reply.error)
      assert.equal(f.sends().length,1)
    } else {
      assert.equal(f.sends().length,2)
      assert.match(f.sends()[1].payload.json[0].content[0].text,/private initial history/)
    }
    assert.equal(f.ops.filter(o=>o.op==="reply").length,0)
  })
}

for (const stream of [false,true]) test("a successful fresh follow-up retires just its old parked run, stream="+stream,async t=>{
  const f=fixture(t,{compact:false,stream})
  await f.result()
  const old=f.opens()[0].runId
  f.messages.push({role:"user",content:"also verify"})
  const answer=await f.ask()
  assert.ok(!answer.error)
  assert.equal(f.opens().length,2)
  assert.equal(f.ops.filter(o=>o.op==="close" && o.runId===old).length,1)
  assert.equal(f.ops.filter(o=>o.op==="reply").length,0)
  assert.equal(f.logs.at(-1).superseded_run_released,true)
})

for(const cause of ["failed send","edited prefix","other child","unscoped"]) {
  test("no takeover of pending tool on "+cause,async t=>{
    const f=fixture(t,{compact:false})
    if(cause==="unscoped") f.session=undefined
    await f.result()
    const old=f.opens()[0].runId
    if(cause==="failed send") f.sendFail=true
    if(cause==="edited prefix") f.messages[0].content+=" change"
    if(cause==="other child") f.session=["client","sibling"]
    f.messages.push({role:"user",content:"also verify"})
    const answer=await f.ask()
    assert.equal(!!answer.error,cause==="failed send")
    assert.equal(f.ops.filter(o=>o.op==="close" && o.runId===old).length,0)
    assert.equal(f.logs.at(-1).superseded_run_released,undefined)
  })
}

test("a cancelled successor does not release the old tool",async t=>{
  const f=fixture(t,{compact:false})
  await f.result()
  f.abortSuccessor=true
  f.ctl=new AbortController()
  f.messages.push({role:"user",content:"also verify"})
  await f.ask().catch(error=>assert.equal(error.name,"AbortError"))
  assert.equal(f.ctl.signal.aborted,true)
  assert.equal(f.ops.filter(o=>o.op==="close" && o.runId===f.opens()[0].runId).length,0)
})

test("a replacement parked on another tool keeps its own lease",async t=>{
  const f=fixture(t,{compact:false})
  f.http=true
  await f.result()
  f.parkSuccessor=true
  f.messages.push({role:"user",content:"also verify"})
  await f.result()
  assert.deepEqual(f.ops.filter(o=>o.op==="close").map(o=>o.runId),[f.opens()[0].runId])
  assert.equal(f.logs.at(-1).superseded_run_released,true)
  assert.ok(!(await f.ask()).error)
  assert.equal(f.opens().length,2)
  assert.equal(f.logs.at(-1).run_resumed,true)
})

for(const stream of [true,false]) test("an unsent startup timeout releases only the verified tool claim, stream="+stream,async t=>{
  const f=fixture(t,{stream})
  await f.result()
  f.restart()
  f.backend.recovery.maxAttempts=1
  f.stall=1
  f.limits={waiting_start:60}
  const failed=await f.ask()
  assert.equal(failed.error.reason,"timeout")
  assert.match(failed.error.message,/检查点已保留/)
  assert.equal(failed.status,409)
  assert.equal(f.logs.at(-1).checkpoint_released,true)
  assert.equal(f.logs.at(-1).model_send_attempts,0)
  assert.equal(f.sends().length,1)
  f.restart()
  f.limits=undefined
  if(stream) f.messages.push({role:"user",content:"keep newest instruction"})
  assert.equal((await f.ask()).cindy_context.epoch,1)
  assert.equal(f.sends().length,2)
  assert.equal(f.opens().at(-1).payload.json.options.resumeSessionId,f.native)
  const suffix=f.sends()[1].payload.json[0].content[0].text
  assert.match(suffix,/actual output/)
  assert.doesNotMatch(suffix,/initial history/)
  if(stream)assert.match(suffix,/keep newest instruction/)
  assert.equal(f.logs.at(-1).checkpoint_consumed,true)
  assert.equal(f.ops.filter(o=>o.op==="reply").length,0)
})

for (const fault of ["missing","negative","cancel","uncertain send"]) test("keep the claim spent after "+fault,async t=>{
  const f=fixture(t)
  await f.result()
  f.restart()
  f.backend.recovery.maxAttempts=1
  f.limits={waiting_start:65}
  if(fault==="uncertain send") f.sendFail=true
  else f.stall=1
  if(fault==="missing") f.noReceipt=()=>undefined
  if(fault==="negative") f.noReceipt=()=>({closed:false})
  if(fault==="cancel"){f.ctl=new AbortController();f.onStall=()=>f.ctl.abort()}
  assert.ok((await f.ask()).error)
  assert.notEqual(f.logs.at(-1).checkpoint_released,true)
  f.restart()
  f.ctl=f.limits=undefined
  assert.ok((await f.ask()).error)
  assert.equal(f.logs.at(-1).checkpoint_duplicate,true)
  assert.equal(f.opens().length,2)
  assert.equal(f.sends().length,fault==="uncertain send"?2:1)
})

for(const disk of [true,false]) test("only a current unsent owner may return a checkpoint, disk="+disk,t=>{
  const dir=disk?mkdtempSync(join(tmpdir(),"mp-reserve-")):undefined
  const cache=createCheckpoints({directory:dir})
  const other=disk?createCheckpoints({directory:dir}):cache
  t.after(()=>{cache.close();other.close();if(dir)rmSync(dir,{recursive:true,force:true})})
  const native={nativeId:"n",task:"t",runId:"old",context:{epoch:1},awaiting:[]}
  assert.ok(cache.save("scope","call",native))
  const first=cache.takeTool("scope","call")
  assert.throws(()=>other.takeFollowup("scope","call"))
  assert.ok(first.claim.release())
  const second=other.takeTool("scope","call")
  assert.equal(first.claim.release(),false)
  assert.throws(()=>first.claim.dispatch())
  second.claim.dispatch()
  assert.equal(second.claim.release(),false)
  assert.throws(()=>cache.takeTool("scope","call"))
  second.claim.consume()
  assert.throws(()=>cache.takeTool("scope","call"))
  assert.equal(cache.takeFollowup("scope","call"),undefined)
  assert.ok(cache.save("scope","other",native))
  const stale=cache.takeTool("scope","other")
  other.clear()
  assert.equal(stale.claim.release(),false)
  assert.throws(()=>stale.claim.dispatch())
  assert.equal(other.takeTool("scope","other"),undefined)
})

for(const followup of [true,false]) test("a single startup retry retains the exact reservation, follow-up="+followup,async t=>{
  const f=fixture(t)
  await f.result()
  f.restart()
  f.stall=1
  f.limits={waiting_start:120}
  if(followup) f.messages.push({role:"user",content:"keep latest"})
  assert.equal((await f.ask()).cindy_context?.epoch,1)
  assert.equal(f.opens().length,3)
  assert.deepEqual(f.opens()[1].payload,f.opens()[2].payload)
  assert.equal(f.sends().length,2)
  const text=f.sends()[1].payload.json[0].content[0].text
  assert.doesNotMatch(text,/initial history/)
  assert.equal(text.includes("keep latest"),followup)
  assert.equal(f.logs.at(-1).checkpoint_consumed,true)
  assert.equal(f.logs.at(-1).model_send_attempts,1)
  assert.equal(f.logs.at(-1).retry_count,1)
  assert.equal(f.logs.at(-1).replayed,false)
  assert.equal(f.logs.at(-1).checkpoint_claimed,true)
  assert.equal(f.logs.at(-1).start_retry_scheduled,true)
  assert.equal(f.logs.at(-1).start_retry_started,true)
  assert.equal(f.logs.at(-1).start_cleanup_ok,true)
})

test("a second stalled start releases the original claim without opening a third time",async t=>{
  const f=fixture(t)
  await f.result()
  f.restart()
  f.stall=2
  f.limits={waiting_start:80}
  const before=f.opens().length
  assert.equal((await f.ask()).error.reason,"timeout")
  assert.equal(f.opens().length-before,2)
  assert.equal(f.logs.at(-1).checkpoint_released,true)
  assert.equal(f.logs.at(-1).model_send_attempts,0)
  f.restart()
  f.limits=undefined
  assert.equal((await f.ask()).cindy_context.epoch,1)
  assert.equal(f.sends().length,2)
})

test("segment records survive late writes, corruption, expiry and revocation safely",t=>{
  const directory=mkdtempSync(join(tmpdir(),"mp-parts-"))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  let time=Date.now()
  const store=createCheckpoints({directory,now:()=>time,ttl:60000})
  const load=()=>store.segments("scope",3)
  const writer=load()
  writer.save(1,"first")
  const first=readdirSync(directory)
  writer.save(2,"second")
  writer.save(1,"late")
  assert.equal(load().text,"second")
  assert.equal(store.segments("other",3).completed,0)
  const second=readdirSync(directory).find(name=>!first.includes(name))
  writeFileSync(join(directory,second),"bad tag")
  assert.equal(load().text,"late")
  time+=60000
  assert.equal(load().completed,0)
  writer.save(3,"new")
  store.clear()
  writer.save(3,"revoked")
  assert.equal(load().completed,0)
  store.close()
})

function toolStall(f,mode="delivered",snapshots=[]) {
  f.abortMode=mode
  f.limits={first_content:2500,tool_first_content:90}
  f.afterReply=(runId,cursor)=>{
    const item=snapshots.shift() ?? f.endPoll?.()
    if (!item) return new Promise(()=>{})
    const bytes=Buffer.from(JSON.stringify(item)+"\n")
    return {runs:[{runId,from:cursor,cursor:cursor+bytes.length,data:bytes.toString("base64")}]}
  }
}

for(const http of [true,false]) test("only the actual MCP reply starts the tool clock, direct="+http,async t=>{
  const f=fixture(t)
  f.http=http
  await f.result()
  const state={t:"state",state:{turnRunning:true,id:"private-remote-native-path"}}
  let now=0
  f.clock=()=>now
  f.endPoll=()=>{now=90; return state}
  toolStall(f,"delivered",Array(77).fill(state))
  const out=await f.ask()
  const d=f.logs.at(-1)
  assert.equal(d.deadline_kind,"tool_first_content")
  assert.equal(d.tool_result_acknowledged,true)
  assert.equal(d.tool_running,true)
  assert.equal(d.tool_progress_events,0)
  assert.ok(d.poll_count>=77)
  assert.ok(d.tool_wait_ms>=90)
  assert.equal(f.ops.filter(op=>op.op==="reply").length,http?1:2)
  assert.equal(f.sends().length,1)
  assert.equal(d.replayed,false)
  assert.doesNotMatch(JSON.stringify([out,d]),/private-remote-native-path|private actual output/)
})

for(const mode of ["permission-only","refused"]) test("no tool budget on "+mode,async t=>{
  const f=fixture(t)
  await f.result()
  toolStall(f,mode)
  f.limits.first_content=150
  await f.ask()
  const d=f.logs.at(-1)
  assert.equal(d.deadline_kind,"first_content")
  assert.equal(d.tool_result_acknowledged,undefined)
})

for(const mode of ["json","stream","started stream"]) test("Pi cannot retry a delivered tool on "+mode+" expiry",async t=>{
  const f=fixture(t,{stream:mode!=="json"})
  f.http=mode==="json"
  await f.result()
  const whitespace={t:"event",event:{type:"text",data:{text:" "}}}
  toolStall(f,"delivered",mode==="started stream"?[whitespace]:[])
  const out=await f.ask(), d=f.logs.at(-1)
  assert.equal(d.reason,"timeout")
  assert.equal(d.deadline_kind,"tool_first_content")
  assert.equal(out.error.diagnostic_id,d.diagnostic_id)
  assert.equal(out.error.stage,d.stage)
  assert.equal(out.error.reason,"tool_reply_incomplete")
  assert.equal(out.error.code,"tool_reply_incomplete")
  assert.equal(out.error.retryable,false)
  assert.equal(out.error.type,"invalid_request_error")
  assert.match(out.error.message,/工具结果已回传/)
  assert.doesNotMatch(JSON.stringify(out.error),/timed? out|timeout|server.?error|private/i)
  if(mode==="started stream") assert.equal(d.stream_http_status,200)
  else {
    assert.equal(out.status,422)
    assert.equal(out.shouldRetry,"false")
  }
  assert.equal(f.sends().length,1)
  assert.equal((await f.ask()).error.code,"checkpoint_duplicate")
  assert.equal(f.sends().length,1)
})

test("a permission approval without a tool receipt keeps the original timeout response",async t=>{
  const f=fixture(t)
  await f.result()
  toolStall(f,"permission-only")
  f.limits.first_content=130
  const out=await f.ask()
  assert.equal(out.status,409)
  assert.equal(out.error.reason,"timeout")
  assert.equal(out.error.code,"remote_turn_incomplete")
})

function pressureFixture(t,options) {
  const f=fixture(t,options)
  f.total=247212
  f.messages.push({role:"assistant",content:"older answer"},{role:"user",content:"latest user correction"})
  return f
}

for (const compact of [true,false]) for (const restart of [true,false]) {
  test("measured pressure compacts before delivering the tool once, compact="+compact+" restart="+restart,async t=>{
    const f=pressureFixture(t,{compact})
    f.http=!compact
    if(!restart) f.total=244800
    await f.result()
    const old=f.opens()[0].runId
    if(restart) f.restart()
    const answer=await f.ask()
    assert.equal(answer.choices?.[0].message.content,"finished")
    const d=f.logs.at(-1)
    assert.equal(d.tool_pressure_tokens,f.total)
    assert.equal(d.branch_compacted,true)
    assert.equal(d.tool_result_acknowledged,true)
    assert.equal(d.checkpoint_consumed,true)
    assert.equal(f.sends().length,3)
    const [,hidden,visible]=f.sends().map(op=>op.payload.json)
    assert.equal(hidden[1].toolsDisabled,true)
    assert.match(hidden[0].content[0].text,/private initial history/)
    assert.doesNotMatch(hidden[0].content[0].text,/latest user correction|private actual output/)
    assert.equal(visible[1].toolsDisabled,false)
    const prompt=visible[0].content[0].text
    assert.doesNotMatch(prompt,/private initial history/)
    for(const term of ["latest user correction","private actual output"]) assert.equal(prompt.split(term).length,2)
    assert.equal(f.ops.filter(op=>op.op==="reply").length,0)
    const close=f.ops.findIndex(op=>op.op==="close" && op.runId===old)
    assert.ok(close>=0 && close<f.ops.indexOf(f.opens()[1]))
    assert.equal((await f.ask()).error.code,"checkpoint_duplicate")
    assert.equal(f.sends().length,3)
    assert.doesNotMatch(JSON.stringify(d),/private|latest user correction|older answer/)
  })
}

for(const mode of ["below","unknown","other window","unscoped","no earlier exchange"]) {
  test("leave a live tool in place when pressure compaction is unsafe: "+mode,async t=>{
    const f=pressureFixture(t,{compact:false})
    f.http=true
    if(mode==="below") f.total=244790
    if(mode==="unknown") f.unmeasured=true
    if(mode==="other window") f.reportedWindow=436000
    if(mode==="unscoped") f.session=undefined
    if(mode==="no earlier exchange") f.messages.splice(1)
    await f.result()
    assert.equal((await f.ask()).choices[0].message.content,"finished")
    assert.equal(f.sends().length,1)
    assert.equal(f.ops.filter(op=>op.op==="reply").length,1)
    assert.equal(f.logs.at(-1).branch_compacted,undefined)
  })
}

test("a lost close receipt blocks pressure summarization and the final send",async t=>{
  const f=pressureFixture(t)
  await f.result()
  f.failClose=true
  assert.ok((await f.ask()).error)
  assert.equal(f.sends().length,1)
  assert.equal(f.ops.filter(op=>op.op==="reply").length,0)
  assert.equal((await f.ask()).error.code,"checkpoint_duplicate")
})

test("never pay for an early summary on an estimate, image or pending group",()=>{
  const measured={tokens:247212,window:272000}
  const state={sessionKey:["client"],remoteContext:measured}
  const pressure=(request,awaiting=[])=>toolPressure(request,272000,{awaiting})
  assert.equal(pressure(state).tokens,247212)
  assert.equal(pressure({...state,remoteContext:{estimated_tokens:351913,window:272000}}),undefined)
  assert.equal(pressure({...state,imageTokens:1500}),undefined)
  assert.equal(pressure(state,[{index:3}]),undefined)
  assert.equal(pressure({...state,piSummary:{}}),undefined)
  assert.equal(pressure({...state,remoteContext:{tokens:Infinity}}),undefined)
})

for (const lost of [true,false]) test("a pressure summary survives failed foreground startup, lost close="+lost,async t=>{
  const f=pressureFixture(t,{compact:false})
  await f.result()
  f.stallAfter=2
  f.stall=2
  f.limits={waiting_start:120}
  if (lost) f.noReceipt=()=>f.sends().length===2 && f.opens().length===4 ? {closed:false} : {}
  const failed=await f.ask()
  assert.equal(failed.error.reason,"timeout")
  assert.equal(f.sends().length,2)
  assert.equal(f.opens().length,4)
  assert.equal(f.logs.at(-1).tool_pressure_tokens,247212)
  f.restart()
  f.limits=undefined
  const next=await f.ask()
  if (lost) {
    assert.equal(next.error.code,"checkpoint_duplicate")
    assert.equal(f.sends().length,2)
  } else {
    assert.equal(next.choices?.[0].message.content,"finished")
    assert.equal(f.logs.at(-1).segments_reused,1)
    assert.equal(f.sends().length,3)
    assert.match(f.sends().at(-1).payload.json[0].content[0].text,/private actual output/)
  }
})

for (const finish of [true,false]) test("fresh foreground work renews the idle wait twice, finish="+finish,async t=>{
  const f=fixture(t)
  f.http=true
  await f.result()
  let now=0, polls=0
  f.clock=()=>now
  toolStall(f)
  f.limits={}
  const state={t:"state",state:{turnRunning:true,currentTurnId:"same"}}
  const progress={t:"event",event:{type:"thinking",data:{stage:"delta",text:"private reasoning"}}}
  f.endPoll=()=>{
    switch(++polls) {
      case 1: now=145000; return state
      case 2: now=149000; return progress
      case 3: now=167000; return state
      case 4: now=169000; return progress
      case 5: now=finish?318999:319000; return {t:"event",event:{type:"done",data:{result:"finished"}}}
      default: assert.fail("an extra poll was not expected")
    }
  }
  const out=await f.ask(), d=f.logs.at(-1)
  assert.equal(d.tool_extension_ms,169000)
  assert.equal(d.tool_progress_events,2)
  assert.equal(d.tool_wait_ms,finish?318999:319000)
  assert.equal(f.sends().length,1)
  assert.equal(f.ops.filter(op=>op.op==="reply").length,1)
  assert.doesNotMatch(JSON.stringify([out,d]),/private reasoning/)
  if (finish) assert.equal(out.choices[0].message.content,"finished")
  else assert.equal(out.error.code,"tool_reply_incomplete")
})

for (const restart of [false,true]) test("quota after "+(restart?"restored":"live")+" tool delivery never replays the result",async t=>{
  const f=fixture(t)
  f.http=true
  await f.result()
  if(restart) f.restart()
  f.quota=[{t:"state",state:{providerGroupSwitch:"private_switch_token_12345"}},
    {t:"event",event:{type:"error",data:{usageLimit:true,isTerminal:true}}}]
  const res=await f.ask()
  assert.equal(res.status,422)
  assert.equal(res.error.reason,"usage_limit")
  assert.equal(res.shouldRetry,"false")
  assert.equal(f.logs.at(-1).tool_result_acknowledged,true)
  assert.equal(f.logs.at(-1).group_switch_offered,true)
  assert.equal(f.logs.at(-1).retry_count,0)
  f.restart()
  const duplicate=await f.ask()
  assert.equal(duplicate.error.reason,"checkpoint_duplicate")
  assert.equal(f.opens().length,restart ? 2 : 1)
  assert.equal(f.sends().length,restart ? 2 : 1)
  assert.equal(f.ops.filter(op=>op.op==="reply").length,restart ? 0 : 1)
  assert.doesNotMatch(JSON.stringify([f.logs,res]),/private_switch_token|private actual output/)
})

for (const [size,compact,restart] of [[631,false,false],[632,false,false],[1031,true,true],[1031,false,true],[1031,true,false]]) {
  test("tool text crosses the measured watermark only at 90%, tokens="+size+" compact="+compact+" restart="+restart,async t=>{
    const f=pressureFixture(t,{compact})
    f.http=true
    f.total=244168
    const result=" output".repeat(size)
    const first=await f.result(result)
    assert.equal(first.cindy_context.tokens,244168)
    if (restart) f.restart()
    const out=await f.ask(), d=f.logs.at(-1)
    assert.equal(out.choices?.[0].message.content,"finished")
    assert.equal(d.tool_base_tokens,244168)
    assert.equal(d.tool_result_tokens,size)
    assert.equal(d.tool_projected_tokens,244168+size)
    assert.equal(!!d.branch_compacted,size>=632)
    assert.equal(out.usage,undefined)
    assert.notEqual(out.cindy_context?.tokens,244168+size)
    assert.equal(f.ops.filter(o=>o.op==="reply").length,size>=632?0:1)
    if (size>=632) {
      assert.equal(f.sends().length,3)
      assert.equal(f.sends()[2].payload.json[0].content[0].text.split(result).length,2)
      assert.equal((await f.ask()).error.code,"checkpoint_duplicate")
    }
    assert.doesNotMatch(JSON.stringify(d),/private| output/)
  })
}

for (const mode of ["live","restart","new receipt","boundary","unknown boundary"]) {
  test("consecutive tool results accumulate only since the last measurement: "+mode,async t=>{
    const f=pressureFixture(t)
    f.total=244168
    f.http=true
    await f.result(" output".repeat(400))
    f.more=2
    if (mode==="new receipt") f.receipt={inputTokens:20000,outputTokens:5}
    if (mode.includes("boundary")) f.boundary={trigger:"auto",preTokens:244568,postTokens:mode==="boundary"?30000:undefined}
    await f.result(" output".repeat(232))
    f.more=undefined
    if (mode==="restart") f.restart()
    assert.equal((await f.ask()).choices?.[0].message.content,"finished")
    const d=f.logs.at(-1)
    const high=mode==="live" || mode==="restart"
    assert.equal(d.tool_projected_tokens,high?244800:mode==="new receipt"?20237:mode==="boundary"?30232:undefined)
    if (high) assert.equal(d.tool_prior_result_tokens,400)
    assert.equal(!!d.branch_compacted,high)
    assert.equal(f.ops.filter(o=>o.op==="reply").length,high?1:2)
  })
}

function stalledClock(f,mode) {
  let now=0, n=0
  const state={t:"state",state:{turnRunning:true,currentTurnId:"turn-a"}}
  f.clock=()=>now
  toolStall(f,mode==="silent"?"no-receipt":"delivered")
  f.limits={}
  f.endPoll=()=>{
    n++
    now=n===1?110000:n===2?120000:n===3?140000:mode==="boundary"?270052:150052
    if (n===2 && mode==="changed") return {t:"state",state:{turnRunning:true,currentTurnId:"turn-b"}}
    if (n===2 && mode==="stopped") return {t:"state",state:{turnRunning:false}}
    if (n===2 && mode==="boundary") return {t:"event",event:{type:"compact_boundary",data:{trigger:"auto",preTokens:244168,postTokens:12000}}}
    return state
  }
}

for(const mode of ["silent","flat","mismatch","denied","hang","changed","stopped","boundary","late switch"]) {
  test("stalled tool probes the original run once without extending or replaying: "+mode,async t=>{
    const f=fixture(t)
    f.http=true
    f.total=244168
    await f.result()
    stalledClock(f,mode)
    if (mode==="flat") f.probeTokens=244168
    if (mode==="mismatch") f.window=436000
    if (mode==="denied") f.denied=true
    if (mode==="hang") f.probeHang=true
    if (mode==="late switch") f.probeSwitched=true
    const out=await f.ask(), d=f.logs.at(-1)
    assert.equal(out.error.code,"tool_reply_incomplete")
    assert.equal(d.deadline_kind,"tool_first_content")
    assert.equal(d.tool_extension_ms,mode==="boundary"?120000:0)
    assert.equal(d.tool_wait_ms,mode==="boundary"?270052:150052)
    const probes=f.ops.filter(o=>o.method==="getContextUsage")
    const skip=["changed","stopped","boundary"].includes(mode)
    assert.equal(probes.length,skip?0:1)
    if (!skip) assert.equal(probes[0].runId,f.opens()[0].runId)
    assert.equal(d.tool_probe_status,skip?undefined:["flat","silent"].includes(mode)?"verified":"unavailable")
    assert.equal(d.tool_context_decreased,mode==="flat"?false:mode==="silent"?true:undefined)
    assert.equal(d.tool_compacted,mode==="boundary")
    assert.equal(d.tool_turn_changed,mode==="changed" || mode==="late switch")
    assert.equal(d.tool_run_state,"closed")
    assert.equal(f.ops.filter(o=>o.op==="reply").length,1)
    assert.equal(f.sends().length,1)
    assert.doesNotMatch(JSON.stringify(d),/private|turn-a|turn-b/)
  })
}

for(const mode of ["exact","edited","lost close","different session"]) {
  test("a timed-out pressure send reuses only its sealed prefix on a new instruction: "+mode,async t=>{
    const f=pressureFixture(t,{compact:false})
    f.http=true
    f.total=244168
    const text="measured result"+" output".repeat(1031)
    await f.result(text)
    f.stallForeground=true
    if (mode==="lost close") f.noReceipt=()=>f.sends().length===3?{closed:false}:{}
    stalledClock(f,"silent")
    const out=await f.ask(), d=f.logs.at(-1)
    assert.equal(out.error?.code,"tool_reply_incomplete")
    assert.equal(d.tool_recovery_saved,mode==="lost close"?undefined:true)
    assert.equal(f.sends().length,3)
    assert.equal(f.ops.filter(o=>o.op==="reply").length,0)
    f.restart()
    f.stallForeground=f.abortMode=f.afterReply=f.limits=f.clock=f.noReceipt=undefined
    assert.equal((await f.ask()).error.code,"checkpoint_duplicate")
    if (mode==="edited") f.messages.at(-1).content+=" edited"
    if (mode==="different session") f.session=["client","another"]
    f.messages.push({role:"user",content:"new instruction"},{role:"user",content:"another instruction"})
    const next=await f.ask(), restored=f.logs.at(-1)
    assert.equal(next.choices?.[0].message.content,"finished")
    assert.equal(f.sends().length,4)
    assert.equal(f.opens().at(-1).payload.json.options.resumeSessionId,undefined)
    const prompt=f.sends().at(-1).payload.json[0].content[0].text
    for (const token of [text,"latest user correction","new instruction","another instruction"]) assert.equal(prompt.split(token).length,2)
    assert.equal(restored.segments_reused,mode==="exact"?1:undefined)
    assert.equal(prompt.includes("private initial history"),mode!=="exact")
    assert.equal(f.ops.filter(o=>o.op==="reply").length,0)
    assert.doesNotMatch(JSON.stringify(f.logs),/measured result|private initial history/)
  })
}

for (const unmeasured of [true,false]) test("an uncompacted timeout spends even a first tool without a native checkpoint, unmeasured="+unmeasured,async t=>{
  const f=fixture(t,{compact:false})
  f.http=true
  f.unmeasured=unmeasured
  await f.result()
  stalledClock(f,"silent")
  assert.equal((await f.ask()).error.code,"tool_reply_incomplete")
  f.restart()
  f.abortMode=f.afterReply=f.limits=f.clock=undefined
  assert.equal((await f.ask()).error?.code,"checkpoint_duplicate")
  assert.equal(f.sends().length,1)
  f.messages.push({role:"user",content:"check progress"})
  assert.equal((await f.ask()).choices?.[0].message.content,"finished")
  assert.equal(f.logs.at(-1).tool_recovery_restored,true)
  assert.equal(f.sends().length,2)
  assert.equal(f.opens()[1].payload.json.options.resumeSessionId,undefined)
  assert.equal(f.sends()[1].payload.json[0].content[0].text.split("private actual output").length,2)
  assert.equal(f.ops.filter(o=>o.op==="reply").length,1)
})

test("a restored handoff anchors the next tool to its newly checked native usage",async t=>{
  const f=pressureFixture(t)
  f.http=true
  f.total=20000
  await f.result(" output".repeat(400))
  f.restart()
  f.probeTokens=244168
  f.parkSuccessor=true
  await f.result(" output".repeat(232))
  f.parkSuccessor=false
  assert.equal((await f.ask()).choices?.[0].message.content,"finished")
  const d=f.logs.at(-1)
  assert.equal(d.tool_base_tokens,244168)
  assert.equal(d.tool_prior_result_tokens,400)
  assert.equal(d.tool_projected_tokens,244800)
  assert.equal(d.branch_compacted,true)
})

test("an unacknowledged handoff cannot carry a stale measured baseline into another pressure plan",()=>{
  const prior={tokens:244168,window:272000,extra:400}
  const request={sessionKey:"s",remoteContext:{epoch:1},handoff:{epoch:1,pressure:prior,history:{}}}
  assert.equal(toolPressure(request,272000,{awaiting:[],acknowledgedTool:false}),undefined)
  assert.deepEqual(toolPressure(request,272000,{awaiting:[],acknowledgedTool:true}),prior)
  assert.equal(toolPressure(request,436000,{awaiting:[],acknowledgedTool:true}),undefined)
})

// Actual incident timing, with synthetic data. The 146s compaction ran
// on the native peer. No tool result or paid prompt may be sent again.
const activeTool={t:"state",state:{turnRunning:true,currentTurnId:"foreground"}}
const measuredBoundary={t:"event",event:{type:"compact_boundary",data:{trigger:"auto",preTokens:246319,postTokens:32577}}}
const thinkingDelta={t:"event",event:{type:"thinking",data:{stage:"delta",text:"private reasoning"}}}
function postCompactClock(f, steps, mode="delivered") {
  let at=0
  f.clock=()=>at
  toolStall(f,mode)
  f.limits={}
  f.endPoll=()=>{
    const step=steps.shift()
    assert.ok(step,"unexpected extra poll")
    at=step[0]
    return step[1]
  }
}

for (const stream of [false,true]) test("146s native compaction followed by real thinking survives 170s and completes, stream="+stream,async t=>{
  const f=fixture(t,{stream})
  f.total=241680
  // No earlier exchange fits a split, so the live peer must handle it.
  await f.result(" output".repeat(4898))
  postCompactClock(f,[
    [145000,activeTool],[146315,measuredBoundary],[150990,thinkingDelta],
    [166000,activeTool],[166695,thinkingDelta],[170125,activeTool],
    [205000,{t:"event",event:{type:"done",data:{result:"finished"}}}]
  ])
  const out=await f.ask(), d=f.logs.at(-1)
  assert.equal(d.event,"complete")
  assert.equal(out.error,undefined)
  assert.equal(d.tool_projected_tokens,246578)
  assert.equal(d.branch_compacted,undefined)
  assert.equal(d.remote_post_tokens,32577)
  assert.equal(d.tool_progress_events,3)
  assert.equal(d.tool_renewals,3)
  assert.equal(d.tool_after_compact_ms,58685)
  assert.equal(d.tool_wait_ms,205000)
  assert.equal(f.sends().length,1)
  assert.equal(f.ops.filter(o=>o.op==="reply").length,2)
  assert.equal(d.replayed,false)
  assert.doesNotMatch(JSON.stringify(d),/private|foreground/)
})

for(const mode of ["idle","total","old checkpoint","wrong window","stale usage","no-receipt","bad-close","changed turn","wrong handle","non-foreground"]) {
  test("native post-compaction recovery requires a verified delivery, clean close and matching history: "+mode,async t=>{
    const f=fixture(t,{compact:mode==="old checkpoint"})
    f.http=true
    f.total=241680
    await f.result()
    const steps=[[145000,activeTool],[146315,measuredBoundary]]
    if (mode==="changed turn") steps.push([150000,{t:"state",state:{turnRunning:true,currentTurnId:"different"}}])
    if (mode==="wrong handle") steps.push([150000,{t:"state",state:{turnRunning:true,id:"unrelated"}}])
    if (mode==="non-foreground") steps[1]=[146315,{...measuredBoundary,event:{...measuredBoundary.event,agentMeta:{parentUuid:"child"}}}]
    if (mode==="total") {
      for (const at of [170000,285000,359999]) steps.push([at,activeTool],[at,thinkingDelta])
      steps.push([360000,activeTool])
    } else steps.push([mode==="non-foreground"?150000:296315,activeTool])
    postCompactClock(f,steps,["bad-close","no-receipt"].includes(mode)?mode:"delivered")
    const out=await f.ask(), d=f.logs.at(-1)
    assert.equal(out.status,422)
    assert.equal(out.error.code,"tool_reply_incomplete")
    assert.equal(out.shouldRetry,"false")
    assert.equal(d.deadline_kind,mode==="total"?"tool_total":"tool_first_content")
    const saved=["idle","total","old checkpoint","wrong window","stale usage"].includes(mode)
    assert.equal(!!d.tool_compact_saved,saved)
    assert.equal(f.sends().length,1)
    f.restart()
    f.abortMode=f.limits=f.clock=f.afterReply=undefined
    assert.equal((await f.ask()).error.code,"checkpoint_duplicate")
    if (mode==="wrong window") f.window=436000
    if (mode==="stale usage") f.probeTokens=246319
    f.messages.push({role:"user",content:"continue from current progress"})
    const next=await f.ask(), r=f.logs.at(-1)
    assert.equal(next.choices?.[0].message.content,"finished")
    const restored=saved && !["wrong window","stale usage"].includes(mode)
    assert.equal(!!r.tool_compact_restored,restored)
    const prompt=f.sends()[1].payload.json[0].content[0].text
    if (restored) {
      assert.equal(prompt,"continue from current progress")
      assert.equal(f.opens().at(-1).payload.json.options.resumeSessionId,f.native)
      assert.equal(r.checkpoint_restored,true)
    } else assert.match(prompt,/private initial history/)
    assert.equal(f.ops.filter(o=>o.op==="reply").length,1)
    assert.equal(f.sends().length,2)
    assert.doesNotMatch(JSON.stringify([d,r]),/private|unrelated/)
  })
}

for (const mode of ["confirmed","no send result","missing alias","truncated context"]) {
  test("a claimed tool compacted by its replacement host needs its own send receipt: "+mode,async t=>{
    const f=fixture(t)
    f.http=true
    await f.result()
    f.restart()
    f.stallForeground=true
    f.hideSendResult=mode==="no send result"
    postCompactClock(f,[[145000,activeTool],[146315,measuredBoundary],[296315,activeTool]],"no-receipt")
    const out=await f.ask(), d=f.logs.at(-1)
    assert.equal(out.error.code,"tool_reply_incomplete")
    assert.equal(!!d.tool_compact_saved,mode!=="no send result")
    assert.equal(f.sends().length,2)
    f.restart()
    f.stallForeground=f.abortMode=f.limits=f.clock=f.afterReply=f.hideSendResult=undefined
    if (mode==="missing alias") f.mismatch=true
    if (mode==="truncated context") f.probeTokens=512
    assert.equal((await f.ask()).error.code,"checkpoint_duplicate")
    f.messages.push({role:"user",content:"new question"})
    assert.equal((await f.ask()).choices?.[0].message.content,"finished")
    const prompt=f.sends().at(-1).payload.json[0].content[0].text
    assert.equal(prompt==="new question",mode==="confirmed")
    assert.equal(!!f.logs.at(-1).tool_compact_restored,mode==="confirmed")
    assert.equal(f.sends().length,3)
    assert.equal(f.ops.filter(o=>o.op==="reply").length,0)
  })
}

test("a child compaction cannot create a first native recovery record after an acknowledged tool",async t=>{
  const f=pressureFixture(t,{compact:false})
  f.http=true
  f.total=241680
  await f.result()
  const child={...measuredBoundary,event:{...measuredBoundary.event,agentMeta:{parentUuid:"child"}}}
  postCompactClock(f,[[145000,activeTool],[146315,child],[150000,activeTool]])
  assert.equal((await f.ask()).error.code,"tool_reply_incomplete")
  assert.notEqual(f.logs.at(-1).cancelled_checkpoint_saved,true)
  assert.notEqual(f.logs.at(-1).remote_compacted,true)
  f.abortMode=f.limits=f.clock=f.afterReply=undefined
  f.restart()
  f.messages.push({role:"user",content:"verify the task"})
  await f.ask()
  assert.equal(f.opens().at(-1).payload.json.options.resumeSessionId,undefined)
  assert.match(f.sends().at(-1).payload.json[0].content[0].text,/private initial history/)
})

function searchFixture(t) {
  const f=fixture(t)
  f.http=true
  f.callName=f.tools[0].function.name="tool_search"
  for (let i=1;i<25;i++) f.tools.push({type:"function",function:{name:"original_"+i}})
  f.extend=()=>{
    for (let i=0;i<8;i++) f.tools.unshift({type:"function",function:{name:"added_"+i}})
  }
  return f
}

for (const restart of [false,true]) test("25 to 33 tools after tool_search claims exactly the original reply, restart="+restart,async t=>{
  const f=searchFixture(t)
  await f.result()
  f.extend()
  if (restart) f.restart()
  const res=await f.ask()
  assert.equal(res.choices?.[0].message.content,"finished")
  const d=f.logs.at(-1)
  assert.equal(d.tool_catalog_added,8)
  assert.equal(d.rebuild_estimate,undefined)
  assert.equal(f.sends().length,restart ? 2 : 1)
  if (restart) {
    assert.equal(d.checkpoint_restored,true)
    assert.doesNotMatch(f.sends()[1].payload.json[0].content[0].text,/private initial history/)
  } else {
    assert.equal(d.run_resumed,true)
    assert.equal(d.tool_result_acknowledged,true)
    assert.ok(d.tool_projected_tokens>d.tool_base_tokens+d.tool_result_tokens)
  }
  assert.equal(f.ops.filter(op=>op.op==="reply").length,restart ? 0 : 1)
  const before=f.sends().length
  f.restart()
  assert.equal((await f.ask()).error?.code,"checkpoint_duplicate")
  assert.equal(f.sends().length,before)
  for (const name of readdirSync(f.dir)) {
    assert.doesNotMatch(readFileSync(join(f.dir,name)).toString(),/original_1|private-tool|tool_search/)
  }
})

for (const mode of ["changed","removed","unrelated","other session","arguments","history","instructions"]) {
  test("tool growth preserves every other continuation boundary: "+mode,async t=>{
    const f=searchFixture(t)
    if (mode==="unrelated") f.callName=f.tools[0].function.name="read"
    await f.result()
    f.extend()
    if (mode==="changed") f.tools.at(-1).function.parameters={type:"object",required:["new"]}
    if (mode==="removed") f.tools.pop()
    if (mode==="other session") f.session=["client","sibling"]
    if (mode==="arguments") f.messages.at(-2).tool_calls[0].function.arguments='{"path":"different"}'
    if (mode==="history") f.messages[0].content+="changed"
    if (mode==="instructions") f.messages.unshift({role:"system",content:"changed"})
    await f.ask()
    assert.equal(f.ops.filter(op=>op.op==="reply").length,0)
    assert.notEqual(f.logs.at(-1).run_resumed,true)
    assert.equal(f.opens().length,2)
    assert.equal(f.opens().at(-1).payload.json.options.resumeSessionId,undefined)
  })
}

test("a newly discovered tool can complete on the same run after tool_search",async t=>{
  const f=searchFixture(t)
  await f.result()
  f.extend()
  f.callName="added_7"
  f.more=2
  await f.result("second tool output")
  assert.equal(f.messages.at(-2).tool_calls[0].function.name,"added_7")
  f.more=undefined
  const r=await f.ask()
  assert.equal(r.choices[0].message.content,"finished")
  assert.equal(f.opens().length,1)
  assert.equal(f.sends().length,1)
  const replies=f.ops.filter(op=>op.op==="reply")
  assert.equal(replies.length,2)
  assert.ok(replies.every(op=>op.runId===f.opens()[0].runId))
  assert.notEqual(replies[0].requestId,replies[1].requestId)
})

test("a corrupted discovery index cannot authorize new tools on a parked run",async t=>{
  const f=searchFixture(t)
  await f.result()
  f.extend()
  const index=readdirSync(f.dir).find(name=>name.endsWith(".catalog.bin"))
  assert.ok(index)
  writeFileSync(join(f.dir,index),"invalid")
  await f.ask()
  assert.equal(f.ops.filter(op=>op.op==="reply").length,0)
  assert.equal(f.logs.at(-1).checkpoint_error,true)
  assert.equal(f.opens().at(-1).payload.json.options.resumeSessionId,undefined)
})
