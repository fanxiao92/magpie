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
        {id:n,method:"tools/call",params:{name:"read",arguments:{path:"private-tool-"+n}}})).toString("base64")}}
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
      if (op.method==="getContextUsage" && f.timeout) throw Object.assign(Error("timeout"),{code:"INVOKE_TIMEOUT"})
      if (op.method==="getContextUsage" && f.denied) {
        queue.push({t:"result",callId:op.callId,ok:false,error:{code:"FORBIDDEN",message:"private"}})
        return {}
      }
      if (op.method==="getContextUsage") queue.push({t:"result",callId:op.callId,ok:true,value:{totalTokens:f.empty ? 0 : 32750,maxTokens:f.window ?? 272000}})
      if (op.method==="send") {
        if (f.sendFail) throw Object.assign(new Error("private"),{code:"INVOKE_TIMEOUT"})
        queue.push({t:"result",callId:op.callId,ok:true})
        if (f.sends().length===1) {
          queue.push(frame("status",{contextWindow:f.reportedWindow ?? 272000}))
          if (f.compact) queue.push(frame("compact_boundary",{trigger:"auto",preTokens:245675,postTokens:32000}))
          if (!f.unmeasured) queue.push(frame("account_usage",{usage:{inputTokens:(f.total ?? 32750)-250,outputTokens:250}}))
          if (f.park) {queue.push(callback(1));return {}}
        }
        if (f.quota) { queue.push(...f.quota); return {} }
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
    if(mode==="below") f.total=244799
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

for (const finish of [true,false]) test("fresh foreground work extends the reply once, finish="+finish,async t=>{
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
      case 3: now=150000; return state
      case 4: now=169000; return progress
      case 5: now=finish?169999:170000; return {t:"event",event:{type:"done",data:{result:"finished"}}}
      default: assert.fail("an extra poll was not expected")
    }
  }
  const out=await f.ask(), d=f.logs.at(-1)
  assert.equal(d.tool_extension_ms,20000)
  assert.equal(d.tool_progress_events,2)
  assert.equal(d.tool_wait_ms,finish?169999:170000)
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
