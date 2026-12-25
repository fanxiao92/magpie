import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gunzipSync } from "node:zlib"
import { countTokens } from "gpt-tokenizer/encoding/o200k_base"
import { shareBackend } from "../src/backend.js"
import { chatResponse, parseChat } from "../src/chat.js"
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
      if (n===4 && mode==="stall") {
        run.push([90000,[result,event("thinking",{stage:"delta",text:"private-thought"})]],
          [150000,[{t:"state",state:{turnRunning:true}}]])
      } else if (n===4 && mode==="generating") {
        run.push([90000,[result,event("text",{text:"private-"})]],[90000,[done]])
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
