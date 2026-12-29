import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { countTokens } from "gpt-tokenizer/encoding/o200k_base"
import { shareBackend } from "../src/backend.js"
import { chatResponse, parseChat } from "../src/chat.js"
import { createDiagnostics } from "../src/diagnostics.js"
import { turnDeadline } from "../src/turn-deadline.js"

// The client transcript, the last measured remote usage and the model
// window are three separate quantities. No real conversation is used.
function branch(id) {
  const messages=Array.from({length:632},(_,i)=>({
    role:i%2?"assistant":"user",content:"private record "+i+" abc".repeat(280),
  }))
  messages.push({role:"user",content:"last correction"})
  const body={messages,stream:true,tools:[{type:"function",function:{name:"bash",parameters:{type:"object"}}}]}
  if (id) {
    const tool={role:"tool",tool_call_id:id,content:"private tool output"}
    messages.push({role:"assistant",content:null,tool_calls:[{id,type:"function",
      function:{name:"bash",arguments:JSON.stringify({command:"private command"})}}]},tool)
    const size=()=>countTokens(parseChat(body).parsed.prompt)
    tool.content+=" xyz".repeat(351913-size())
    assert.equal(size(),351913)
    assert.equal(messages.length,635)
  }
  return body
}

async function host(directory,phase,id) {
  const share={shareId:"s",hostDeviceId:"h",providerId:"p",status:"active",owner:{displayName:"owner"}}
  const logs=[], sends=[], runs=new Map(), uploads=new Map()
  let time=0, snapshots=0, replies=0, closes=0
  const deadline=turnDeadline(undefined,{},()=>time)
  const diagnostics=createDiagnostics({deadline,write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
  const event=(type,data)=>({t:"event",event:{type,data}})
  const body=branch(id)
  if (phase==="continue") body.messages.push({role:"user",content:"a fresh instruction"})
  const connect=async()=>({
    close(){}, async reconnect(){},
    async invoke(channel,[op]) {
      if (!op) return {providers:[{id:"p",models:{pi:[{id:"chatgpt/gpt-6.3-astra",contextWindow:272000}]}}]}
      if (op.op==="caps") return {version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,
        localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
      if (op.op==="upload") {
        if (!uploads.has(op.uploadId)) uploads.set(op.uploadId,[])
        uploads.get(op.uploadId)[op.index]=Buffer.from(op.data,"base64")
      }
      if (op.op==="reply") replies++
      if (op.op==="close") closes++
      if (op.op==="open") {
        if (phase==="deliver") assert.ok(closes>0)
        runs.set(op.runId,[{t:"started",handle:{id:"native"}}])
      }
      if (op.method==="send") {
        const payload=JSON.parse(gunzipSync(Buffer.concat(uploads.get(op.payload.uploadId))))
        const text=payload[0].content[0].text
        assert.ok(countTokens(text)<244800)
        const queue=runs.get(op.runId)
        queue.push({t:"result",callId:op.callId,ok:true})
        if (phase==="park") {
          sends.push("tool")
          queue.push(event("status",{contextWindow:272000}),
            event("account_usage",{usage:{inputTokens:197000,cacheReadTokens:50000,outputTokens:212}}),
            {t:"request",requestId:"00000000-0000-0000-0000-000000000001",
              request:{type:"http",method:"POST",path:"/mcp/pi_client",headers:[],body:Buffer.from(JSON.stringify(
                {id:1,method:"tools/call",params:{name:"bash",arguments:{command:"private command"}}})).toString("base64")}})
        } else if (payload[1].toolsDisabled) {
          sends.push("summary")
          assert.match(text,/private record 631/)
          assert.doesNotMatch(text,/last correction|private tool output/)
          queue.push(event("done",{result:"private checkpoint"}))
        } else {
          sends.push("foreground")
          assert.match(text,/private checkpoint[\s\S]*last correction[\s\S]*private command/)
          assert.ok(text.endsWith(body.messages.at(-1).content))
          if (phase==="continue") queue.push(event("done",{result:"new visible answer"}))
          assert.equal(text.split("private tool output").length,2)
          assert.doesNotMatch(text,/private record/)
        }
      }
      if (op.op==="poll") {
        const [{runId,cursor}]=op.runs, frames=runs.get(runId).splice(0)
        if (!frames.length) {
          if (snapshots===77) {
            time=150000
            deadline.check()
            assert.fail("state traffic must not extend the deadline")
          }
          time=Math.floor(++snapshots*149000/77)
          frames.push({t:"state",state:{id:"native",turnRunning:true,currentTurnId:"turn"}})
        }
        const data=Buffer.from(frames.map(frame=>JSON.stringify(frame)+"\n").join(""))
        return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
      }
      return {}
    }
  })
  const backend=shareBackend({bridge:{close(){}},account:{},region:"cn",connect,checkpointDir:directory,
    list:async()=>({shares:[share]})})
  backend.recovery.wait=async()=>{}
  const [route]=await backend.catalog()
  const response=await chatResponse(body,route,backend,deadline.signal,diagnostics,["session","child"])
  const output=await response.text(), d=logs.at(-1)
  assert.equal(replies,0)
  assert.doesNotMatch(JSON.stringify(logs),/private record|private command|private tool output|private checkpoint/)
  if (phase==="park") {
    assert.equal(response.status,200)
    assert.equal(d.checkpoint_saved,true)
    assert.deepEqual(sends,["tool"])
    const call=output.match(/call_[a-f0-9]{32}/)?.[0]
    assert.ok(call)
    // Simulate a process exit without closing its parked run.
    writeSync(1,JSON.stringify({call}))
    process.exit(0)
  }
  if (phase==="continue") {
    assert.equal(response.status,200)
    assert.equal(d.tool_recovery_restored,true)
    assert.equal(d.segments_reused,1)
    assert.deepEqual(sends,["foreground"])
    assert.match(output,/new visible answer/)
    backend.close()
    writeSync(1,JSON.stringify({phase}))
    return
  }
  assert.equal(response.status,422)
  assert.equal(response.headers.get("x-should-retry"),"false")
  assert.doesNotMatch(output,/server.?error|timeout|timed? out|private/i)
  const error=JSON.parse(output).error
  if (phase==="deliver") {
    assert.deepEqual(sends,["summary","foreground"])
    assert.equal(snapshots,77)
    assert.equal(d.tool_pressure_tokens,247212)
    assert.equal(d.tool_projected_tokens,247212+countTokens(body.messages.at(-1).content))
    assert.equal(d.tool_recovery_saved,true)
    assert.equal(d.tool_probe_status,"unavailable")
    assert.equal(d.tool_extension_ms,0)
    assert.equal(d.tool_wait_ms,150000)
    assert.equal(d.deadline_kind,"tool_first_content")
    assert.equal(d.tool_result_acknowledged,true)
    assert.equal(d.checkpoint_consumed,true)
    assert.equal(d.model_send_attempts,1)
    assert.equal(d.replayed,false)
    assert.equal(error.code,"tool_reply_incomplete")
  } else {
    assert.equal(error.code,"checkpoint_duplicate")
    assert.deepEqual(sends,[])
    assert.equal(runs.size,0)
  }
  backend.close()
  writeSync(1,JSON.stringify({phase}))
}

if (process.argv[2]==="--pressure-host") {
  await host(...process.argv.slice(3))
} else test("351913 tokens across four hosts: 77 state polls, duplicate denied, new instruction reuses summary",{timeout:190000},t=>{
  const directory=mkdtempSync(join(tmpdir(),"mp-tool-pressure-"))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  const launch=(phase,...args)=>JSON.parse(execFileSync(process.execPath,
    [fileURLToPath(import.meta.url),"--pressure-host",directory,phase,...args],
    {encoding:"utf8",windowsHide:true,timeout:60000,maxBuffer:16384}))
  const {call}=launch("park")
  assert.equal(launch("deliver",call).phase,"deliver")
  assert.equal(launch("duplicate",call).phase,"duplicate")
  assert.equal(launch("continue",call).phase,"continue")
  for (const file of readdirSync(directory)) {
    assert.doesNotMatch(readFileSync(join(directory,file)).toString(),/private record|private command|private checkpoint|private tool output/)
  }
})
