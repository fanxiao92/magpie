import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gunzipSync } from "node:zlib"
import { countTokens } from "gpt-tokenizer/encoding/o200k_base"
import { shareBackend } from "../src/backend.js"
import { chatResponse, parseChat } from "../src/chat.js"
import { restoreBranch } from "../src/branch-summary.js"
import { transcriptKey } from "../src/continuations.js"
import { turnDeadline } from "../src/turn-deadline.js"
import { createDiagnostics } from "../src/diagnostics.js"

// Same message count, window, estimated input and suffix shape as the
// failing request. No captured history or supplier calls.
function branch() {
  const messages=Array.from({length:914},(_,i)=>({
    role:i%2 ? "assistant" : "user", content:"private-row-"+i+" abc".repeat(850)
  }))
  messages.push({role:"user",content:"latest objective"},{role:"assistant",content:"previous answer"})
  for (let i=1;i<=4;i++) messages.push({role:"user",content:"notice-"+i})
  const body={messages,stream:true,reasoning_effort:"xhigh"}
  const size=()=>countTokens(parseChat(body).parsed.prompt)
  messages[0].content+=" abc".repeat(810494-size())
  assert.equal(messages.length,920)
  assert.equal(size(),810494)
  return body
}

function storage(t) {
  const directory=mkdtempSync(join(tmpdir(),"mp-long-summary-"))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  return directory
}

async function host(t,directory,mode) {
  let now=0
  const uploads=new Map(), runs=new Map(), sends=[], opens=[], logs=[]
  const share={shareId:"share",hostDeviceId:"host",providerId:"p",status:"active",owner:{displayName:"owner"}}
  const connect=async()=>({close(){},async invoke(channel,[op]) {
    if (!op) return {providers:[{id:"p",models:{pi:[{id:"chatgpt/gpt-6.3-astra",contextWindow:272000,efforts:["medium","xhigh"]}]}}]}
    if (op.op==="caps") return {version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,
      localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
    if (op.op==="upload") {
      if (!uploads.has(op.uploadId)) uploads.set(op.uploadId,[])
      uploads.get(op.uploadId)[op.index]=Buffer.from(op.data,"base64")
    }
    if (op.op==="open") {
      opens.push(op.payload.json)
      if (mode==="interrupt" && opens.length===2) throw Object.assign(Error(),{code:"ACCESS_REVOKED"})
      const id=op.payload.json.options.resumeSessionId || "native-"+opens.length
      runs.set(op.runId,[[0,[{t:"started",handle:{id}}]]])
    }
    if (op.method==="getContextUsage") {
      runs.get(op.runId).push([0,[{t:"result",callId:op.callId,ok:true,value:{totalTokens:77105,maxTokens:272000}}]])
    }
    if (op.method==="send") {
      const data=op.payload.json ?? JSON.parse(gunzipSync(Buffer.concat(uploads.get(op.payload.uploadId))))
      const prompt=data[0].content[0].text
      const m=/^Segment (\d+) of (\d+)/.exec(prompt)
      const n=Number(m?.[1] ?? 0)
      sends.push({n,prompt})
      const run=runs.get(op.runId)
      const event=(type,data)=>({t:"event",event:{type,data}})
      const result={t:"result",callId:op.callId,ok:true}
      const done=event("done",{result:n ? "private-summary-"+n : "finished"})
      if (n===1 && mode==="first-stall") {
        run.push([151000,[result,done]])
      } else if (n && mode==="tool-clock") {
        const wait=[0,80000,105000,96000,120000][n] ?? 85000
        run.push([wait-1000,[result,event("text",{text:"private-"})]],[1000,[done]])
      } else if (n===4 && mode==="stall") {
        run.push([90000,[result,event("thinking",{stage:"delta",text:"private-thought"})]],
          [150000,[{t:"state",state:{turnRunning:true}}]])
      } else if (n===4 && mode==="generating") {
        run.push([90000,[result,event("text",{text:"private-"})]],[90000,[done]])
      } else if (!n && mode==="seed") {
        run.push([10,[result,event("compact_boundary",{trigger:"auto",preTokens:245000,postTokens:34000}),done]])
      } else if (!n && mode==="quota" && sends.filter(x=>!x.n).length<=2) {
        run.push([10,[result,{t:"state",state:{providerGroupSwitch:"authorized_member_"+sends.length}},
          event("error",{usageLimit:true,isTerminal:true,message:"secret quota detail"})]])
      } else run.push([n===1 && mode==="interrupt" ? 121000 : 10,[result,done]])
    }
    if (op.op==="poll") {
      const [{runId,cursor}]=op.runs
      const [elapsed,frames]=runs.get(runId).shift()
      now+=elapsed
      const bytes=Buffer.from(frames.map(item=>JSON.stringify(item)+"\n").join(""))
      return {runs:[{runId,from:cursor,cursor:cursor+bytes.length,data:bytes.toString("base64")}]}
    }
    return {}
  }})
  const backend=shareBackend({account:{},region:"cn",bridge:{close(){}},checkpointDir:directory,
    list:async()=>({shares:[share]}),connect})
  t.after(()=>backend.close())
  backend.recovery.wait=async()=>{}
  const [route]=await backend.catalog()
  async function ask(body) {
    const clock=turnDeadline(undefined,{},()=>now)
    t.after(()=>clock.finish())
    const diag=createDiagnostics({deadline:clock,now:()=>now,write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
    const response=await chatResponse(body,route,backend,clock.signal,diag,["session","child"])
    const output=await response.text()
    assert.doesNotMatch(output+JSON.stringify(logs),/private-row|private-summary|private-thought|notice-\d/)
    return {status:response.status,output,end:logs.at(-1)}
  }
  return {sends,opens,ask,close:()=>backend.close()}
}

test("810494 tokens, fourth hidden segment stalls, three retries spend no additional sends", {timeout:90000},async t=>{
  const directory=storage(t), body=branch()
  const a=await host(t,directory,"stall")
  const {status,end}=await a.ask(body)
  assert.equal(status,422)
  assert.deepEqual(a.sends.map(s=>s.n),[1,2,3,4])
  assert.equal(end.rebuild_estimate,810494)
  assert.equal(end.summary_completed,3)
  assert.equal(end.summary_progress_events,1)
  assert.equal(end.deadline_kind,"summary_idle")
  assert.equal(end.summary_run_state,"closed")
  assert.equal(end.model_send_attempts,0)
  a.close()
  const b=await host(t,directory,"retry")
  for(let i=0;i<3;i++) {
    const retry=await b.ask(body)
    assert.equal(retry.status,422)
    assert.equal(retry.end.segments_reused,3)
    assert.equal(retry.end.summary_duplicate,true)
  }
  assert.equal(b.opens.length,0)
  assert.equal(b.sends.length,0)
  for (const name of readdirSync(directory)) {
    assert.doesNotMatch(readFileSync(join(directory,name)).toString(),/private-|notice-/)
  }
})

test("a fourth segment with real progress survives 180s, then four notifications reuse the completed run", {timeout:90000},async t=>{
  const f=await host(t,storage(t),"generating"), body=branch()
  const {status,end,output}=await f.ask(body)
  assert.equal(status,200,output.slice(-250))
  assert.equal(end.summary_last_ms,180000)
  assert.deepEqual(f.sends.map(s=>s.n),[1,2,3,4,0])
  assert.match(f.sends.at(-1).prompt,/private-summary-4[\s\S]*notice-1[\s\S]*notice-4/)
  body.messages.push({role:"assistant",content:"finished"})
  for (let i=5;i<=8;i++) body.messages.push({role:"user",content:"notice-"+i})
  const next=await f.ask(body)
  assert.equal(next.status,200)
  assert.equal(next.end.history_resumed,true)
  assert.equal(next.end.followup_messages,4)
  assert.equal(f.sends.length,6)
  assert.deepEqual(f.sends.at(-1).prompt.match(/notice-\d/g),["notice-5","notice-6","notice-7","notice-8"])
  assert.doesNotMatch(f.sends.at(-1).prompt,/private-row|private-summary|previous answer/)
})

test("a slow first part changes the unsent layout once and another host resumes the exact split", {timeout:90000},async t=>{
  const directory=storage(t), body=branch()
  const a=await host(t,directory,"interrupt")
  const first=await a.ask(body)
  assert.equal(first.end.summary_splits,1)
  assert.deepEqual(a.sends.map(s=>s.n),[1])
  a.close()
  const b=await host(t,directory,"resume")
  const next=await b.ask(body)
  assert.equal(next.status,200)
  assert.equal(next.end.segments_reused,1)
  assert.equal(next.end.branch_parts,5)
  assert.deepEqual(b.sends.map(s=>s.n),[2,3,4,5,0])
  const rows=[...a.sends,...b.sends].flatMap(s=>s.prompt.match(/private-row-\d+/g) || [])
  assert.deepEqual(rows,Array.from({length:914},(_,i)=>"private-row-"+i))
  assert.match(b.sends[0].prompt,/private-summary-1/)
})

test("810494 tokens survive two quota switches after a host change without repeating private summaries",{timeout:90000},async t=>{
  const directory=storage(t), body=branch()
  const a=await host(t,directory,"seed")
  const original=await a.ask(body)
  assert.equal(original.status,200)
  assert.equal(original.end.checkpoint_saved,true)
  assert.deepEqual(a.sends.map(row=>row.n),[1,2,3,4,0])
  const task=a.opens.at(-1).sessionId
  a.close()
  const b=await host(t,directory,"quota")
  body.messages.push({role:"assistant",content:"finished"},{role:"user",content:"new goal"},{role:"user",content:"last correction"})
  const r=await b.ask(body)
  assert.equal(r.status,200,r.output.slice(0,150))
  assert.equal(r.end.segments_reused,4)
  assert.equal(r.end.model_send_attempts,3)
  assert.deepEqual(b.sends.map(row=>row.n),[0,0,0])
  assert.equal(b.opens[0].options.resumeSessionId,"native-5")
  assert.deepEqual(b.opens.map(row=>row.sessionId),[task,task,task])
  assert.deepEqual(b.opens.map(row=>row.groupSwitchToken),[undefined,"authorized_member_1","authorized_member_2"])
  for(const open of b.opens.slice(1)) assert.equal(open.options.resumeSessionId,undefined)
  assert.equal(b.sends[1].prompt,b.sends[2].prompt)
  assert.match(b.sends[1].prompt,/private-summary-4[\s\S]*previous answer[\s\S]*notice-4[\s\S]*finished[\s\S]*new goal[\s\S]*last correction/)
  assert.doesNotMatch(b.sends[1].prompt,/private-row-/)
  assert.doesNotMatch(r.output,/secret quota detail|authorized_member_/)
})

test("a switched segmented foreground retains the prepared prompt without sharing its offer with hidden runs",{timeout:90000},async t=>{
  const f=await host(t,storage(t),"quota")
  const r=await f.ask(branch())
  assert.equal(r.status,200)
  assert.deepEqual(f.sends.map(row=>row.n),[1,2,3,4,0,0,0])
  assert.equal(new Set(f.sends.slice(4).map(x=>x.prompt)).size,1)
  assert.equal(new Set(f.opens.slice(4).map(o=>o.sessionId)).size,1)
  assert.ok(f.opens.slice(0,5).every(o=>o.groupSwitchToken===undefined))
  assert.deepEqual(f.opens.slice(5).map(o=>o.groupSwitchToken),["authorized_member_5","authorized_member_6"])
  assert.equal(r.end.model_send_attempts,3)
  assert.equal(r.end.branch_summary_sends,4)
})

test("a reused branch needs a complete scoped checkpoint and a tail that fits",async()=>{
  const transcript=[{role:"user",text:"older"},{role:"assistant",text:"retained"},{role:"user",text:"goal"}]
  const quotaScope="authorized"
  const branchRef={scope:"id",count:2,cut:1,prefix:transcriptKey([quotaScope,transcript.slice(0,1)])}
  const request={branchRef,quotaScope,transcript}
  const store={segments:()=>({completed:2,text:"sealed checkpoint"})}
  assert.match((await restoreBranch(request,store,8192)).prompt,/sealed checkpoint[\s\S]*retained[\s\S]*goal/)
  assert.equal(await restoreBranch(request,{segments:()=>({completed:1,text:"partial"})},8192),undefined)
  assert.equal(await restoreBranch({...request,quotaScope:"other share"},store,8192),undefined)
  assert.equal(await restoreBranch({...request,imageTokens:1},store,8192),undefined)
  assert.equal(await restoreBranch(request,store,20),undefined)
  transcript[0].text="edited"
  assert.equal(await restoreBranch(request,store,8192),undefined)
})

function toolBranch() {
  const messages=Array.from({length:1076},(_,i)=>({
    role:i%2 ? "assistant" : "user",content:"private-row-"+i+" abc".repeat(675)
  }))
  messages.push({role:"user",content:"keep this objective"},
    {role:"assistant",content:null,tool_calls:[{id:"last-call",type:"function",
      function:{name:"tool_search",arguments:"{}"}}]},
    {role:"tool",tool_call_id:"last-call",content:"last search result"})
  const tools=Array.from({length:33},(_,i)=>({type:"function",function:{name:i ? "extra_"+i : "tool_search"}}))
  const body={messages,tools,stream:true,reasoning_effort:"xhigh"}
  assert.equal(messages.length,1079)
  return body
}

test("1079-message tool rebuild completes five active parts past the old six-minute cutoff",{timeout:90000},async t=>{
  const f=await host(t,storage(t),"tool-clock")
  const reply=await f.ask(toolBranch())
  assert.equal(reply.status,200,reply.output.slice(-200))
  assert.deepEqual(f.sends.map(s=>s.n),[1,2,3,4,5,0])
  assert.equal(reply.end.summary_completed,5)
  assert.equal(reply.end.summary_splits,1)
  assert.equal(reply.end.summary_batch_ms,486000)
  assert.equal(reply.end.model_send_attempts,1)
  assert.match(f.sends.at(-1).prompt,/keep this objective[\s\S]*last search result/)
})

test("a new instruction restores the exact tool tip and split layout across hosts",{timeout:90000},async t=>{
  const directory=storage(t), body=toolBranch()
  const a=await host(t,directory,"interrupt")
  const first=await a.ask(body)
  assert.equal(first.end.summary_completed,1)
  assert.equal(first.end.summary_splits,1)
  a.close()
  body.messages.push({role:"user",content:"first addition"},{role:"user",content:"second addition"})
  const b=await host(t,directory,"resume")
  const r=await b.ask(body)
  assert.equal(r.status,200)
  assert.equal(r.end.segments_reused,1)
  assert.equal(r.end.summary_appended,2)
  assert.equal(b.sends[0].n,2)
  const final=b.sends.at(-1).prompt
  for (const text of ["keep this objective","last search result","first addition","second addition"]) {
    assert.equal(final.split(text).length,2)
  }
  assert.match(final,/first addition[\s\S]*second addition/)
  const rows=[...a.sends,...b.sends].flatMap(x=>x.prompt.match(/private-row-\d+/g)??[])
  assert.deepEqual(rows,Array.from({length:1076},(_,i)=>"private-row-"+i))
})

test("added user notifications cannot replay a paid fourth summary on a replacement host",{timeout:90000},async t=>{
  const directory=storage(t),body=branch(),a=await host(t,directory,"stall")
  assert.equal((await a.ask(body)).status,422)
  a.close()
  body.messages.push({role:"user",content:"another message"})
  const b=await host(t,directory,"resume"), reply=await b.ask(body)
  assert.equal(reply.status,422)
  assert.equal(reply.end.segments_reused,3)
  assert.equal(reply.end.summary_duplicate,true)
  assert.equal(reply.end.summary_appended,1)
  assert.match(reply.output,/其他会话可正常使用/)
  assert.match(reply.output,/compact/)
  assert.equal(b.opens.length,0)
  assert.equal(b.sends.length,0)
})

test("even the first inflight part is guarded when the tool tip grows a user suffix",{timeout:90000},async t=>{
  const directory=storage(t),body=toolBranch()
  const a=await host(t,directory,"first-stall")
  const first=await a.ask(body)
  assert.equal(first.status,422)
  assert.deepEqual(a.sends.map(s=>s.n),[1])
  a.close()
  body.messages.push({role:"user",content:"next instruction"})
  const b=await host(t,directory,"resume")
  const r=await b.ask(body)
  assert.equal(r.status,422)
  assert.equal(r.end.summary_duplicate,true)
  assert.equal(b.opens.length,0)
})

test("changing the prior tool result isolates even a matching earlier summary",{timeout:90000},async t=>{
  const directory=storage(t),body=toolBranch(),a=await host(t,directory,"interrupt")
  assert.equal((await a.ask(body)).end.summary_completed,1)
  a.close()
  body.messages.at(-1).content+=" edited"
  body.messages.push({role:"user",content:"continue the corrected branch"})
  const b=await host(t,directory,"resume")
  const r=await b.ask(body)
  assert.equal(r.status,200)
  assert.equal(r.end.segments_reused,undefined)
  assert.equal(b.sends[0].n,1)
  assert.match(b.sends.at(-1).prompt,/last search result edited/)
})
