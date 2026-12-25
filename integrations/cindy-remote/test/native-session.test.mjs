import { countTokens } from "gpt-tokenizer/encoding/o200k_base"
import test from "node:test"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import assert from "node:assert/strict"
import { createHistory } from "../src/session-history.js"
import { shareBackend } from "../src/backend.js"
import { createDiagnostics } from "../src/diagnostics.js"
import { turnDeadline } from "../src/turn-deadline.js"
import { chatResponse } from "../src/chat.js"

async function fixture(t, mismatch = false, contextWindow = 272000, onSend, firstContent = "first input", options = {}) {
  const wire = [], sendOptions = []
  const opens = [], sends = [], runs = new Map()
  const share = { shareId:"share", status:"active", providerId:"p", hostDeviceId:"host", owner:{displayName:"yan"} }
  const backend = shareBackend({
    checkpointDir:options.directory, bridge:{close(){}}, account:{}, region:"cn", list:async()=>({shares:options.revoked ? [] : [share]}),
    connect:async()=>({close(){}, async reconnect(){ options.check?.() }, async invoke(channel,[op]) {
      if (op?.op==="close" && options.close) return options.close(op)
      if (op?.op==="poll" && options.poll) {
        const result=options.poll(op,opens)
        if (result) return result
      }
      if (!op) return {providers:[{id:"p",models:{pi:[{id:"chatgpt/gpt-6.3-astra",contextWindow:options.window ?? contextWindow,supportsImageInput:true}]}}]}
      if (op.op === "caps") return {version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,
        localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
      if (op.op === "open") {
        const payload = op.payload.json
        opens.push(payload)
        options.open?.(op,opens)
        const id = (!mismatch && payload.options.resumeSessionId) || "native-" + opens.length
        runs.set(op.runId, [{t:"started",handle:{id}}])
      }
      if (op.op === "call" && op.method === "getContextUsage") {
        runs.get(op.runId).push({t:"result",callId:op.callId,ok:true,value:{totalTokens:34000,maxTokens:contextWindow}})
      }
      if (op.op === "call" && op.method === "send") {
        wire.push(op.payload.json[0])
        sendOptions.push(op.payload.json[1])
        sends.push(op.payload.json[0].content[0].text)
        onSend?.(sends.length)
        const frames = options.frames?.(sends.length,op.callId)
        if (frames) runs.get(op.runId).push(...frames)
        else runs.get(op.runId).push({t:"result",callId:op.callId,ok:true},
          ...(sends.length===1 && !options.uncompacted ? [{t:"event",event:{type:"compact_boundary",data:{trigger:"auto",preTokens:245000,postTokens:34000}}}] : []),
          {t:"event",event:{type:"done",data:{result:"answer-" + sends.length}}})
      }
      if (op.op === "poll") {
        const {runId,cursor} = op.runs[0]
        const frames = runs.get(runId).splice(0)
        assert.ok(frames.length, "unexpected poll without pending events")
        const data = Buffer.from(frames.map(frame => JSON.stringify(frame)+"\n").join(""))
        return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
      }
      return {}
    }})
  })
  t.after(()=>backend.close())
  if (options.frames) backend.recovery.wait=async()=>{}
  const [route] = await backend.catalog()
  const messages = [{role:"user",content:firstContent}]
  async function ask(session) {
    const res = await chatResponse({model:route.id,messages},route,backend,undefined,undefined,session)
    const data = await res.json()
    assert.equal(res.status,200,data.error?.message)
    assert.equal(data.cindy_context.epoch, !options.uncompacted && (sends.length===1 || opens.at(-1).options.resumeSessionId) ? 1 : 0)
    return data.choices[0].message
  }
  const first = await ask("stable-id")
  assert.equal(first.content,"answer-1")
  messages.push(first,{role:"user",content:"second input"})
  return {ask,opens,sends,messages,backend,route,wire,sendOptions}
}

test("a completed native Pi session reopens with the same task identity and only the new user input",async t=>{
  const {ask,opens,sends} = await fixture(t)
  assert.equal((await ask("stable-id")).content,"answer-2")
  assert.equal(opens.length,2)
  assert.ok(opens[0].sessionId)
  assert.equal(opens[1].sessionId,opens[0].sessionId)
  assert.equal(opens[1].options.resumeSessionId,"native-1")
  assert.deepEqual(sends,["first input","second input"])
})

for (const mismatch of [false,true]) {
  test(mismatch ? "a changed native handle rebuilds before sending once" : "identical history from another client session never claims a native handle",async t=>{
    const {ask,opens,sends} = await fixture(t,mismatch)
    assert.equal((await ask(mismatch ? "stable-id" : "other-id")).content,"answer-2")
    if (mismatch) assert.equal(opens[1].options.resumeSessionId,"native-1")
    else {
      assert.equal(opens[1].options.resumeSessionId,undefined)
      assert.notEqual(opens[1].sessionId,opens[0].sessionId)
    }
    assert.equal(sends.length,2)
    for (const part of ["first input","answer-1","second input"]) assert.ok(sends[1].includes(part),part)
  })
}

test("edited history wins over the previous binding",async t=>{
  const {ask,opens,messages,sends}=await fixture(t)
  messages[0].content="edited"
  await ask("stable-id")
  assert.equal(opens[1].options.resumeSessionId,undefined)
  assert.ok(sends[1].includes("edited") && !sends[1].includes("first input"))
})

test("the single-use binding stores only identifiers, digest and expiration metadata", () => {
  const store = createHistory()
  const prefix = [{role:"user", text:"private input"}, {role:"tool", text:"private output"}]
  const next = [...prefix,{role:"assistant",text:"private reply"},{role:"user",text:"next"}]
  store.save("key",prefix,"private reply",{task:"t",nativeId:"n",extra:prefix})
  const binding = store.take("key",next)
  assert.deepEqual(Object.keys(binding).sort(),["digest","expires","nativeId","task","timer"])
  assert.match(binding.digest,/^[a-f0-9]{64}$/)
  assert.equal(store.take("key",next), undefined)
})

test("/tree on the same session sends only the selected branch once, then resumes its new tip", async t => {
  const {backend,route,messages,opens,sends} = await fixture(t, false, 3408)
  const output = "a 0123456789".repeat(460) + "\n"
  messages.splice(1, 2,
    {role:"assistant", content:"selected", tool_calls:["call_1","call_2"].map(id =>
      ({type:"function", id, function:{name:"read",arguments:"{}"}}))},
    {role:"tool", tool_call_id:"call_2", content:output},
    {role:"tool", tool_call_id:"call_1", content:output},
    {role:"user", content:"continue from here"})
  async function ask() {
    const records = []
    const diagnostics = createDiagnostics({write:line=>records.push(line)})
    const res = await chatResponse({model:route.id, messages},route,backend,undefined,diagnostics,"stable-id")
    const data = await res.json()
    const marks = diagnostics.complete()
    assert.equal(res.status,200,data.error?.message)
    assert.equal(data.cindy_context.epoch,0)
    return {message:data.choices[0].message, marks, records}
  }
  const {message, marks, records} = await ask()
  assert.ok(marks.rebuild_saved_tokens > 0)
  assert.ok(marks.rebuild_estimate <= 3408)
  assert.ok(marks.local_rebuild_tokens > 3408)
  assert.equal(marks.local_rebuild_limit,3408)
  assert.ok(!JSON.stringify(records).includes("continue from here"))
  assert.equal(opens[1].options.resumeSessionId, undefined)
  assert.notEqual(opens[1].sessionId,opens[0].sessionId)
  assert.ok(sends[1].includes("selected") && sends[1].includes("continue from here"))
  assert.ok(!sends[1].includes("answer-1") && !sends[1].includes("second input"))
  messages.push(message, {role:"user", content:"next step"})
  await ask()
  assert.equal(opens[2].options.resumeSessionId,"native-2")
  assert.equal(sends.length,3)
  assert.equal(sends[2],"next step")
})

test("Pi summary overflow uses one fresh send or rejects before opening, without displacing the foreground session",async t=>{
  const {backend,route,opens,sends,ask} = await fixture(t,false,3400)
  const system = `You are a context summarization assistant. Your task is to read a conversation between a user and an AI assistant, then produce a structured summary following the exact format specified.

Do NOT continue the conversation. Do NOT respond to any questions in the conversation. ONLY output the structured summary.`
  async function summarize(output) {
    const messages = [{role:"system",content:system},{role:"user",content:"<conversation>\n[User]: first\n\n" +
      "[Assistant tool calls]: read(n=1)\n\n[Tool result]: " + output +
      "\n\n[Assistant tool calls]: read(n=2)\n\n[Tool result]: " + output +
      "\n\n[User]: do not commit\n</conversation>\n\nThe messages above are a conversation to summarize."}]
    const records = [], diagnostics = createDiagnostics({write:line=>records.push(line)})
    const res = await chatResponse({model:route.id,messages},route,backend,undefined,diagnostics,"stable-id")
    const data = await res.json()
    assert.ok(!JSON.stringify(records).includes("do not commit"))
    return {res,data,marks:diagnostics.complete()}
  }
  const fit = await summarize(" 12345".repeat(900))
  assert.equal(fit.res.status,200,fit.data.error?.message)
  assert.equal(fit.marks.pi_summary,true)
  assert.equal(fit.marks.session_scoped,false)
  assert.ok(fit.marks.rebuild_saved_tokens > 0)
  assert.equal(fit.marks.local_rebuild_tokens,undefined)
  assert.equal(opens[1].options.resumeSessionId,undefined)
  assert.match(sends[1],/\[User\]: do not commit/)
  assert.doesNotMatch(sends[1],/Continue this conversation/)
  const failed = await summarize(" 12345".repeat(3500))
  assert.equal(failed.res.status,400)
  assert.equal(failed.data.error.code,"context_length_exceeded")
  assert.match(failed.data.error.message,/summary input/i)
  assert.doesNotMatch(failed.data.error.message,/Compact the conversation/)
  assert.equal(opens.length,2)
  assert.equal(sends.length,2)
  await ask("stable-id")
  assert.equal(opens[2].options.resumeSessionId,"native-1")
  assert.equal(sends[2],"second input")
})

const summarySystem = `You are a context summarization assistant. Your task is to read a conversation between a user and an AI assistant, then produce a structured summary following the exact format specified.

Do NOT continue the conversation. Do NOT respond to any questions in the conversation. ONLY output the structured summary.`
const historyEnd = "\n</conversation>\n\nThe messages above are a conversation to summarize. Preserve the latest instruction."
const historyStart = "<conversation>\n"
const large = Array.from({length:18}, (_, i) => "[User]: section " + i + " start" + " abc".repeat(1200) +
  "\n\n[Assistant]: end " + i).join("\n\n")
const summaryBody = (text, stream = false) => ({stream, messages:[{role:"system",content:summarySystem},{role:"user",content:text}]})

for (const stream of [false, true]) test("oversized checkpoints roll forward privately, preserving the live foreground and every record, stream=" + stream, async t => {
  const {backend,route,opens,sends,ask} = await fixture(t,false,12000)
  const logs = [], diag = createDiagnostics({write:line=>logs.push(line)})
  const res = await chatResponse(summaryBody(historyStart + large + historyEnd,stream),route,backend,undefined,diag,"stable-id")
  assert.equal(res.status,200)
  const reply = await res.text()
  const parts = sends.slice(1)
  assert.ok(parts.length >= 2 && parts.length <= 8)
  assert.equal(new Set(opens.map(p=>p.sessionId)).size,opens.length)
  assert.ok(opens.every(p=>!p.options.resumeSessionId))
  assert.equal(diag.complete().summary_parts,parts.length)
  assert.equal(diag.complete().summary_part,parts.length)
  assert.doesNotMatch(JSON.stringify(logs),/section 1|answer-/)
  assert.ok(reply.includes("answer-" + sends.length))
  assert.doesNotMatch(reply,/answer-2/)
  for (const [i,prompt] of parts.entries()) {
    assert.ok(prompt.startsWith(historyStart) && prompt.endsWith(historyEnd))
    if (i) assert.ok(prompt.includes("answer-" + (i+1)))
    assert.ok(countTokens(prompt)+countTokens(opens[i+1].options.userPrompt) < route.context)
  }
  for (let i=0;i<18;i++) assert.equal(parts.join("").split("section " + i + " start").length,2)
  await ask("stable-id")
  assert.equal(opens.at(-1).options.resumeSessionId,"native-1")
  assert.equal(sends.at(-1),"second input")
})

test("failure during a later checkpoint never repeats a paid checkpoint or exposes partial text",async t=>{
  const {backend,route,sends} = await fixture(t,false,12000, n => {
    if (n === 3) throw Object.assign(Error("lost"),{code:"BACKPRESSURE",inFlight:false})
  })
  backend.recovery.wait = async () => { throw Error("must not retry") }
  const res = await chatResponse(summaryBody(historyStart+large+historyEnd,true),route,backend)
  assert.ok(res.status>=400)
  assert.doesNotMatch(await res.text(),/answer-2|section 1/)
  assert.equal(sends.length,3)
})

test("cancelling a summary stops the next segment before its open", async t => {
  const ctl = new AbortController()
  const {backend,route,opens,sends} = await fixture(t,false,12000, n => { if (n === 2) ctl.abort() })
  const res = await chatResponse(summaryBody(historyStart+large+historyEnd),route,backend,ctl.signal)
  assert.ok(res.status>=400)
  assert.equal(opens.length,2)
  assert.equal(sends.length,2)
})

for (const stream of [false,true]) test("branch preflight blocks a 96.9% reconstruction before open or send, stream="+stream,async t=>{
  const {backend,route,opens,sends,messages}=await fixture(t)
  messages[0].content=" changed".repeat(263500)
  const logs=[]
  const d=createDiagnostics({write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
  const res=await chatResponse({messages,model:route.id,stream},route,backend,undefined,d,"stable-id")
  assert.equal(res.status,400)
  const {error}=await res.json()
  assert.equal(error.code,"context_length_exceeded")
  assert.match(error.message,/244800.*272000.*No inference sent.*\/compact/)
  assert.equal(logs.at(-1).rebuild_blocked,true)
  assert.equal(logs.at(-1).rebuild_threshold,244800)
  assert.equal(opens.length,1)
  assert.deepEqual(sends,["first input"])
})

test("standalone tool schemas alone can cross the safe budget before open",async t=>{
  const {backend,route,opens,sends}=await fixture(t,false,18000)
  const tools=[{type:"function",function:{name:"search",description:" tip".repeat(16200),parameters:{type:"object"}}}]
  const res=await chatResponse({messages:[{role:"user",content:"help"}],tools,model:route.id},route,backend)
  assert.equal(res.status,400)
  assert.equal((await res.json()).error.code,"context_length_exceeded")
  assert.equal(opens.length,1)
  assert.equal(sends.length,1)
})

const firstImage = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRcsAAAAASUVORK5CYII="
const secondImage = "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="
const media = (type,data) => ({type:"image_url",image_url:{url:"data:image/"+type+";base64,"+data}})
for (const scenario of ["restore","changed","different session","missing native"]) {
  test("image history: "+scenario, async t=>{
    const first=[{type:"text",text:"before"},media("png",firstImage),{type:"text",text:"after"}]
    const f=await fixture(t,scenario==="missing native",272000,undefined,first)
    assert.deepEqual(f.wire[0].content,[first[0],{type:"image",attachment:0,mimeType:"image/png"},first[2]])
    assert.deepEqual(f.wire[0].attachments,[{ext:"png",data:firstImage}])
    if(scenario==="changed") first[1]=media("gif",secondImage)
    f.messages.at(-1).content=[{type:"text",text:"next"},media("gif",secondImage)]
    await f.ask(scenario==="different session"?"new-id":"stable-id")
    const latest=f.wire.at(-1)
    const expected=scenario==="restore"?[secondImage]:[scenario==="changed"?secondImage:firstImage,secondImage]
    assert.deepEqual(latest.attachments.map(a=>a.data),expected)
    assert.equal(f.sends.length,2)
    assert.ok(!JSON.stringify(latest.content).includes(firstImage))
    if(scenario==="restore") assert.equal(f.opens.at(-1).options.resumeSessionId,"native-1")
    else assert.equal(f.opens.at(-1).options.resumeSessionId,undefined)
  })
}

function longBranch(model,stream=false) {
  const messages=[{role:"user",content:"initial task"}]
  for (let i=0;i<13;i++) {
    const id="call-"+i
    messages.push({role:"assistant",content:"progress",tool_calls:[{id,type:"function",function:{name:"read",arguments:JSON.stringify({i})}}]},
      {role:"tool",tool_call_id:id,content:"output-"+i+" "+(i===12?"last result":Array.from({length:800},(_,j)=>" "+(j*71+i)).join(""))})
  }
  messages.push({role:"user",content:"first correction"},{role:"user",content:"must preserve latest request"})
  return {model,messages,stream,tools:[{type:"function",function:{name:"read",parameters:{type:"object"}}}]}
}

for (const stream of [true,false]) test("over-limit tool branch summarizes only older records, stream="+stream,async t=>{
  const f=await fixture(t,false,12000)
  const logs=[]
  const d=createDiagnostics({write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
  const res=await chatResponse(longBranch(f.route.id,stream),f.route,f.backend,undefined,d,"branch")
  const body=await res.text()
  assert.equal(res.status,200,body.slice(0,300))
  const end=logs.at(-1)
  assert.equal(end.branch_compacted,true)
  assert.ok(end.branch_parts>=2 && end.branch_parts<=8)
  assert.equal(end.branch_summary_sends,end.branch_parts)
  assert.ok(end.branch_input_tokens<10800)
  assert.equal(end.replayed,false)
  const hidden=f.sends.slice(1,-1)
  assert.equal(hidden.length,end.branch_parts)
  assert.ok(f.sendOptions.slice(1,-1).every(x=>x.toolsDisabled))
  assert.equal(f.sendOptions.at(-1).toolsDisabled,false)
  assert.equal(new Set(f.opens.map(o=>o.sessionId)).size,f.opens.length)
  for (let i=0;i<hidden.length;i++) {
    assert.ok(countTokens(hidden[i])+countTokens(f.opens[i+1].options.userPrompt)<10800)
    assert.doesNotMatch(hidden[i],/must preserve latest|last result/)
    if(i) assert.ok(hidden[i].includes("answer-"+(i+1)))
  }
  for(let i=0;i<12;i++)assert.equal(hidden.join("").split("output-"+i+" ").length,2)
  const last=f.sends.at(-1)
  assert.match(last,/last result[\s\S]*first correction[\s\S]*must preserve latest request/)
  assert.doesNotMatch(last,/output-0 /)
  assert.ok(last.includes("answer-"+(f.sends.length-1)))
  assert.ok(body.includes("answer-"+f.sends.length))
  assert.doesNotMatch(body,/answer-2|output-0/)
  assert.doesNotMatch(JSON.stringify(logs),/answer-|output-|latest request/)
})

test("a failed private branch segment cannot replay work or leak its checkpoint",async t=>{
  const f=await fixture(t,false,12000,n=>{if(n===3)throw Object.assign(Error("private"),{code:"ECONNRESET"})})
  f.backend.recovery.wait=async()=>{throw Error("unexpected retry")}
  const response=await chatResponse(longBranch(f.route.id,true),f.route,f.backend,undefined,undefined,"branch")
  assert.equal(response.status,409)
  assert.equal(f.sends.length,3)
  assert.doesNotMatch(await response.text(),/private|answer-2|output-0/)
})

test("an oversized current tool result stays local even with a follow-up",async t=>{
  const f=await fixture(t,false,12000)
  const body=longBranch(f.route.id)
  body.messages.at(-3).content=" huge".repeat(13000)
  const response=await chatResponse(body,f.route,f.backend,undefined,undefined,"branch")
  assert.equal(response.status,400)
  assert.equal(f.sends.length,1)
})

function temporaryStore(t) {
  const directory=mkdtempSync(join(tmpdir(),"mp-segments-"))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  return directory
}

for (const kind of ["branch","summary"]) test(kind+" resumes the last complete private segment across hosts",async t=>{
  const directory=temporaryStore(t)
  const a=await fixture(t,false,12000,n=>{if(n===3) throw Error("interrupted")},undefined,{directory})
  const body=kind==="branch" ? longBranch(a.route.id) : summaryBody(historyStart+large+historyEnd)
  const session=["client","child"]
  const run=(f,scope,diag)=>chatResponse(body,f.route,f.backend,undefined,diag,scope)
  assert.equal((await run(a,session)).status,409)
  assert.match(a.sends[1],/Segment 1 of /)
  assert.match(a.sends[2],/Segment 2 of /)
  a.backend.close()
  const b=await fixture(t,false,12000,undefined,undefined,{directory})
  const logs=[],d=createDiagnostics({write:line=>logs.push(line)})
  assert.equal((await run(b,session,d)).status,200)
  assert.equal(b.sends[1]===a.sends[2],true,"skip segment one and reuse its checkpoint verbatim")
  assert.equal(d.complete().segments_reused,1)
  assert.doesNotMatch(logs.join(""),/answer-2|section 1|output-0/)
  assert.ok(readdirSync(directory).some(name=>name.endsWith(".part.bin")))
  for(const file of readdirSync(directory)) {
    assert.doesNotMatch(readFileSync(join(directory,file)).toString(),/answer-2|section 1|output-0/)
  }
  const before=b.sends.length
  assert.equal((await run(b,["client","sibling"])).status,200)
  assert.match(b.sends[before],/Segment 1 of /)
  const next=b.sends.length
  body.messages.at(-1).content+=" edited"
  assert.equal((await run(b,session)).status,200)
  assert.match(b.sends[next],/Segment 1 of /)
})

for (const stream of [false,true]) for(const phase of ["final","intermediate","standalone"]) {
  test("recover only the unsent "+phase+" run after compaction, stream="+stream,async t=>{
    const waits=[],logs=[]
    let stopped,checks=0
    const options={
      check(){checks++},
      poll(op,opens) {
        const target=phase==="final" ? opens.length>1 && !opens.at(-1).options.userPrompt.includes("Summarize the quoted")
          : phase==="intermediate" ? opens.length===3 : opens.length===4
        if (!stopped && target && op.runs[0].cursor===0) {
          stopped=opens.length
          return new Promise(()=>{})
        }
      },
    }
    const f=await fixture(t,false,12000,undefined,undefined,options)
    f.backend.recovery={random:()=>0,wait:async ms=>waits.push(ms)}
    const deadline=turnDeadline(undefined,{waiting_start:90})
    const d=createDiagnostics({deadline,write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
    const body=phase==="standalone" ? summaryBody(historyStart+large+historyEnd,stream) : longBranch(f.route.id,stream)
    const response=await chatResponse(body,f.route,f.backend,deadline.signal,d,"scoped")
    const reply=await response.text()
    assert.equal(response.status,200,reply.slice(0,300))
    assert.ok(stopped)
    assert.equal(checks,1)
    assert.deepEqual(waits,[5000])
    assert.deepEqual(f.opens[stopped],f.opens[stopped-1])
    const end=logs.at(-1)
    assert.equal(end.recovery_mode,"start_retry")
    assert.equal(end.replayed,false)
    assert.equal(end.model_send_attempts,1)
    const parts=end.branch_parts ?? end.summary_parts
    assert.ok(parts>=3)
    assert.equal(f.sends.length,1+parts+Number(phase!=="standalone"))
    for(let i=1;i<=parts;i++) assert.equal(f.sends.filter(text=>text.includes("Segment "+i+" of ")).length,1)
    assert.ok(reply.includes("answer-"+f.sends.length))
    assert.doesNotMatch(reply+JSON.stringify(logs),/output-0|answer-2|section 1/)
  })
}

for (const mode of ["lost close","revoked","twice","limited","post-send","cancelled"]) {
  test("compacted foreground recovery stops on "+mode,async t=>{
    const waits=[],ctl=new AbortController()
    let final=false,opens=0
    const options={
      open(op,all){
        final=all.length>1 && !all.at(-1).options.userPrompt.includes("Summarize the quoted")
        if (final) opens++
      },
      close:()=>final && mode==="lost close" ? {closed:false} : {},
      poll(op){
        if (final && mode!=="post-send" && op.runs[0].cursor===0) return new Promise(()=>{})
      }
    }
    const f=await fixture(t,false,12000,()=>{
      if (final && mode==="post-send") throw Object.assign(Error(),{code:"NOT_CONNECTED"})
    },undefined,options)
    f.backend.recovery={maxAttempts:mode==="limited"?1:4,wait:async ms=>{
      waits.push(ms)
      if(mode==="revoked") options.revoked=true
      if(mode==="cancelled") ctl.abort()
    }}
    const deadline=turnDeadline(ctl.signal,{waiting_start:80})
    const d=createDiagnostics({deadline,write(){}})
    const response=await chatResponse(longBranch(f.route.id),f.route,f.backend,deadline.signal,d,"branch")
    assert.ok(response.status>=400)
    assert.equal(f.sends.filter(x=>x.includes("Segment 1 of")).length,1)
    assert.equal(f.sends.filter(x=>x.includes("must preserve latest request")).length,Number(mode==="post-send"))
    assert.equal(opens,mode==="twice"?2:1)
    assert.equal(waits.length,Number(["revoked","twice","cancelled"].includes(mode)))
  })
}

test("revocation between segments clears progress before a replacement host can see it",async t=>{
  const options={directory:temporaryStore(t)}
  const a=await fixture(t,false,12000,n=>{ if(n===2) options.revoked=true },undefined,options)
  const body=longBranch(a.route.id)
  const run=f=>chatResponse(body,f.route,f.backend,undefined,createDiagnostics({write(){}}),"client")
  assert.ok((await run(a)).status>=400)
  assert.equal(a.sends.length,2)
  a.backend.close()
  options.revoked=false
  const b=await fixture(t,false,12000,undefined,undefined,options)
  assert.equal((await run(b)).status,200)
  assert.ok(b.sends[1].startsWith("Segment 1 of "))
})

test("an unscoped standalone summary cannot read or publish another session's progress",async t=>{
  const directory=temporaryStore(t)
  const f=await fixture(t,false,12000,undefined,undefined,{directory})
  const body=summaryBody(historyStart+large+historyEnd)
  for(const session of [undefined,["client","child"],undefined]) {
    const before=f.sends.length
    const response=await chatResponse(body,f.route,f.backend,undefined,createDiagnostics({write(){}}),session)
    assert.equal(response.status,200)
    assert.ok(f.sends[before].includes("Segment 1 of "))
    if (before===1) assert.equal(readdirSync(directory).some(file=>file.endsWith(".part.bin")),false)
  }
})

for (const uncompacted of [true,false]) test("four appended notifications resume only the completed prefix, memory="+uncompacted,async t=>{
  const f=await fixture(t,false,272000,undefined,"earlier private task",{uncompacted})
  const tail=["child-1","child-2","child-3","child-4"]
  f.messages.splice(-1,1,...tail.map(content=>({role:"user",content})))
  await f.ask("stable-id")
  assert.equal(f.opens[1].options.resumeSessionId,"native-1")
  assert.equal(f.sends.length,2)
  assert.deepEqual(f.sends[1].match(/child-\d/g),tail)
  assert.doesNotMatch(f.sends[1],/earlier private task|answer-1/)
  f.messages.push({role:"assistant",content:"answer-2"},{role:"user",content:"next"})
  await f.ask("stable-id")
  assert.equal(f.sends[2],"next")
})

test("edited prefixes cannot use a multi-notification binding",async t=>{
  const f=await fixture(t)
  f.messages[0].content="edited root"
  f.messages.push({role:"user",content:"new notification"})
  await f.ask("stable-id")
  assert.equal(f.opens.at(-1).options.resumeSessionId,undefined)
  assert.match(f.sends.at(-1),/edited root[\s\S]*second input[\s\S]*new notification/)
})

for (const state of ["closed","missing","live","unknown"]) test("a timed-out private segment is checked and never resent on a replacement host: "+state,async t=>{
  const directory=temporaryStore(t)
  let time=0, sends=0, probes=0
  const options={directory,
    poll(op) {
      const [{runId,cursor}]=op.runs
      if (op.waitMs===0) {
        probes++
        if (state==="unknown") return {runs:[{runId:"unrelated",cursor,missing:true}]}
        return {runs:[{runId,cursor,from:cursor,missing:state==="missing"}]}
      }
      if (sends===3 && cursor>0) time=151
    },
    close:()=>sends===3 && state!=="closed" ? {closed:false} : {},
  }
  const a=await fixture(t,false,12000,n=>{sends=n},undefined,options)
  const body=longBranch(a.route.id,true)
  const logs=[]
  const d=turnDeadline(undefined,{summary_idle:150},()=>time)
  const diag=createDiagnostics({deadline:d,write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
  const response=await chatResponse(body,a.route,a.backend,d.signal,diag,"scoped")
  assert.equal(response.status,422)
  assert.equal(response.headers.get("x-should-retry"),"false")
  const data=await response.json()
  assert.equal(data.error.code,"summary_incomplete")
  assert.equal(data.error.retryable,false)
  assert.doesNotMatch(JSON.stringify(data),/timeout|timed out|output-0|answer-2/i)
  assert.equal(logs.at(-1).summary_run_state,state)
  assert.equal(logs.at(-1).deadline_kind,"summary_idle")
  assert.equal(logs.at(-1).branch_summary_sends,2)
  assert.equal(logs.at(-1).model_send_attempts,0)
  assert.equal(probes,Number(state!=="closed"))
  a.backend.close()
  const b=await fixture(t,false,12000,undefined,undefined,{directory})
  for (let i=0;i<3;i++) {
    const next=createDiagnostics({write(){}})
    const res=await chatResponse(body,b.route,b.backend,undefined,next,"scoped")
    assert.equal(res.status,422)
    assert.equal((await res.json()).error.code,"summary_incomplete")
    assert.equal(next.complete().segments_reused,1)
    assert.equal(next.complete().summary_duplicate,true)
  }
  assert.equal(b.sends.length,1)
  assert.equal(b.opens.length,1)
  assert.doesNotMatch(JSON.stringify(logs),/answer-2|output-0|private task/)
})

test("a lost summary send acknowledgement remains spent even before the progress clock starts",async t=>{
  const directory=temporaryStore(t)
  const f=await fixture(t,false,12000,n=>{
    if(n===2) throw Object.assign(Error("lost private receipt"),{code:"INVOKE_TIMEOUT"})
  },undefined,{directory})
  const body=longBranch(f.route.id)
  const first=createDiagnostics({write(){}})
  const res=await chatResponse(body,f.route,f.backend,undefined,first,"scoped")
  assert.equal(res.status,422)
  assert.equal(first.complete().summary_run_state,"closed")
  const b=await fixture(t,false,12000,undefined,undefined,{directory})
  const next=await chatResponse(body,b.route,b.backend,undefined,createDiagnostics({write(){}}),"scoped")
  assert.equal(next.status,422)
  assert.equal(b.sends.length,1)
})

test("an over-limit batch cannot use a native history without room for every notification",async t=>{
  const f=await fixture(t,false,40000)
  f.messages.push({role:"user",content:" extra".repeat(2400)})
  const res=await chatResponse({model:f.route.id,messages:f.messages},f.route,f.backend,undefined,createDiagnostics({write(){}}),"stable-id")
  assert.equal(res.status,200)
  assert.equal(f.sends.length,2)
  assert.equal(f.opens.at(-1).options.resumeSessionId,undefined)
  assert.match(f.sends[1],/first input[\s\S]*second input[\s\S]*extra/)
})

const offer = "test_authorized_member_"
function quotaFrames(callId, n, extra = {}) {
  return [
    {t:"result",callId,ok:true},
    {t:"state", state:{providerGroupSwitch:offer+n}},
    {t:"event",event:{type:"error",data:{usageLimit:true,isTerminal:true,message:"secret quota detail",...extra}}},
  ]
}
async function quotaRequest(f, stream=false) {
  const logs=[]
  const diagnostics=createDiagnostics({write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
  const response=await chatResponse({model:f.route.id,messages:f.messages,stream},f.route,f.backend,undefined,diagnostics,"stable-id")
  const output=await response.text()
  assert.doesNotMatch(output+JSON.stringify(logs),/test_authorized_member_|secret quota detail|native-\d/)
  return {status:response.status,output,logs,headers:response.headers}
}

for (const uncompacted of [true,false]) test("Pi switches a quota-rejected completed "+(uncompacted?"memory":"disk")+" history and binds the replacement",async t=>{
  const directory=temporaryStore(t)
  const f=await fixture(t,false,272000,undefined,"first input",{directory,uncompacted,
    frames:(n,id)=>n===2 ? quotaFrames(id,n) : undefined})
  f.messages.push({role:"user",content:"another notification"})
  const r=await quotaRequest(f,!uncompacted)
  assert.equal(r.status,200,r.output)
  assert.match(r.output,/answer-3/)
  assert.equal(f.opens.length,3)
  assert.equal(f.opens[1].options.resumeSessionId,"native-1")
  assert.equal(f.opens[2].options.resumeSessionId,undefined)
  assert.equal(f.opens[2].groupSwitchToken,offer+2)
  assert.equal(f.opens[2].sessionId,f.opens[0].sessionId)
  for(const part of ["first input","answer-1","second input","another notification"]) assert.equal(f.sends[2].split(part).length,2)
  assert.equal(r.logs.find(e=>e.event==="retry")?.recovery_mode,"group_switch")
  assert.equal(r.logs.at(-1).model_send_attempts,2)
  f.messages.push({role:"assistant",content:"answer-3"},{role:"user",content:"third input"})
  assert.equal((await quotaRequest(f)).status,200)
  assert.equal(f.opens[3].options.resumeSessionId,"native-3")
  assert.equal(f.opens[3].groupSwitchToken,undefined)
  assert.equal(f.sends.at(-1),"third input")
})

for (const scenario of ["missing offer","invalid offer","revoked offer","no result","lost close","access conflict",
  "background","subagent","partial text","thinking","tool_use","tool_result","measured usage","ambiguous tail","server failure"]) {
  test("a resumed quota attempt stops on "+scenario,async t=>{
    let closes=0
    const f=await fixture(t,false,272000,undefined,"first input",{
      close(){return scenario==="lost close" && ++closes===2 ? {closed:false} : {}},
      frames(n,id) {
        if (n===1) return
        const frames=quotaFrames(id,n)
        const event=frames.at(-1).event
        if (scenario==="missing offer") frames.splice(1,1)
        if (scenario==="invalid offer") frames[1].state.providerGroupSwitch="invalid"
        if (scenario==="revoked offer") frames.splice(2,0,{t:"state",state:{providerGroupSwitch:null}})
        if (scenario==="no result") frames.shift()
        if (scenario==="access conflict") event.data.errorStatus=403
        if (scenario==="background") event.turnScope="background"
        if (scenario==="subagent") event.agentMeta={parentUuid:"parent"}
        if (scenario==="server failure") event.data={errorStatus:503}
        if (scenario==="ambiguous tail") frames.push({t:"event",event:{type:"tool_use",data:{}}})
        if (["tool_use","tool_result","partial text","thinking","measured usage"].includes(scenario)) {
          const type=scenario==="partial text" ? "text" : scenario==="measured usage" ? "account_usage" : scenario
          frames.splice(1,0,{t:"event",event:{type,data:{text:"open response",usage:{inputTokens:3,outputTokens:2}}}})
        }
        return frames
      }
    })
    const r=await quotaRequest(f,scenario==="partial text")
    assert.equal(f.sends.length,2)
    assert.equal(f.opens.length,2)
    assert.equal(r.logs.at(-1).retry_count,0)
    if(scenario==="partial text"){
      assert.equal(r.status,200)
      assert.match(r.output,/open response/)
      assert.match(r.output,/"code":"usage_limit"/)
      assert.doesNotMatch(r.output,/\[DONE\]/)
    } else if(scenario==="server failure") assert.equal(r.status,409)
    else {
      assert.equal(r.status,422,r.output)
      assert.equal(JSON.parse(r.output).error.code,"usage_limit")
      assert.equal(r.headers.get("x-should-retry"),"false")
    }
  })
}

test("quota offers across four unavailable members stop at the global attempt budget",async t=>{
  const f=await fixture(t,false,272000,undefined,"first input",{frames:(n,id)=>n>1 ? quotaFrames(id,n) : undefined})
  const waits=[]
  f.backend.recovery={maxAttempts:99,random:()=>0,wait:async ms=>waits.push(ms)}
  const r=await quotaRequest(f,true)
  assert.equal(r.status,422)
  assert.equal(JSON.parse(r.output).error.retryable,false)
  assert.deepEqual(waits,[5000,10000,30000])
  assert.equal(r.logs.at(-1).model_send_attempts,4)
  assert.equal(f.opens.length,5)
  assert.deepEqual(f.opens.slice(1).map(o=>o.groupSwitchToken),[undefined,offer+2,offer+3,offer+4])
  assert.equal(new Set(f.opens.map(o=>o.sessionId)).size,1)
  assert.equal(new Set(f.sends.slice(2)).size,1)
})

test("access lost during a quota switch stops before the replacement open",async t=>{
  const options={frames:(n,id)=>n===2 ? quotaFrames(id,n) : undefined}
  const f=await fixture(t,false,272000,undefined,"first input",options)
  f.backend.recovery.wait=async()=>{options.revoked=true}
  const r=await quotaRequest(f)
  assert.equal(r.logs.at(-1).reason,"authorization_revoked")
  assert.equal(f.opens.length,2)
  assert.equal(f.sends.length,2)
})

test("an ambiguous replacement send never spends a third quota attempt",async t=>{
  const f=await fixture(t,false,272000,n=>{
    if(n===3) throw Object.assign(Error("lost receipt"),{code:"INVOKE_TIMEOUT"})
  },"first input",{frames:(n,id)=>n===2 ? quotaFrames(id,n) : undefined})
  const r=await quotaRequest(f)
  assert.equal(r.status,409)
  assert.equal(f.opens.length,3)
  assert.equal(f.sends.length,3)
})

test("a clean stopped-state tail after the quota rejection permits the offered switch",async t=>{
  const f=await fixture(t,false,272000,undefined,"first input",{frames:(n,id)=>n===2 ?
    [...quotaFrames(id,n),{t:"state",state:{turnRunning:false}},{t:"closed",reason:"completed"}] : undefined})
  assert.equal((await quotaRequest(f)).status,200)
  assert.equal(f.opens[2].groupSwitchToken,offer+2)
})

test("a fresh Pi quota offer still switches once, with no native state to transfer",async t=>{
  const f=await fixture(t,false,272000,undefined,"first input",{frames:(n,id)=>n===2 ? quotaFrames(id,n) : undefined})
  f.messages.splice(0,f.messages.length,{role:"user",content:"separate conversation"})
  const r=await quotaRequest(f)
  assert.equal(r.status,200)
  assert.equal(f.opens[1].options.resumeSessionId,undefined)
  assert.equal(f.opens[1].sessionId,f.opens[2].sessionId)
  assert.equal(f.opens[2].groupSwitchToken,offer+2)
  assert.equal(f.sends[1],f.sends[2])
})

test("a changed window cannot inherit a quota switch prompt",async t=>{
  const options={frames:(n,id)=>n===2 ? quotaFrames(id,n) : undefined}
  const f=await fixture(t,false,272000,undefined,"first input",options)
  f.backend.recovery.wait=async()=>{options.window=12000}
  const r=await quotaRequest(f)
  assert.equal(r.logs.at(-1).reason,"authorization_revoked")
  assert.equal(f.opens.length,2)
})
