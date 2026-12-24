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
import { turnDeadline } from "../src/turn-deadline.js"
import { createDiagnostics } from "../src/diagnostics.js"

// Match the 396,703-token reconstruction on a 272k model. Each of the
// three indivisible old records fits separately. Keep the current turn.
function branch() {
  const messages = Array.from({length:3},(_,i)=>({
    role:"user",content:"private record "+(i+1)+" abc".repeat(132000),
  }))
  messages.push({role:"user",content:"latest objective"},
    {role:"assistant",content:"previous answer"},{role:"user",content:"latest correction"})
  const body = {messages, stream:true}
  const size = () => countTokens(parseChat(body).parsed.prompt)
  messages[0].content += " abc".repeat(396703-size())
  assert.equal(size(),396703)
  return body
}

async function host(directory,phase) {
  const share = {shareId:"s",hostDeviceId:"h",providerId:"p",status:"active",owner:{displayName:"owner"}}
  const uploads = new Map(), runs = new Map(), sends = [], opens = [], logs = []
  let checks = 0, waits = 0
  const connect = async () => ({
    close(){}, async reconnect(){ checks++ },
    async invoke(channel,[op]) {
      if (!op) return {providers:[{id:"p",models:{pi:[{id:"chatgpt/gpt-6.3-astra",contextWindow:272000}]}}]}
      if (op.op==="caps") return {version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,
        localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
      if (op.op==="upload") {
        if (!uploads.has(op.uploadId)) uploads.set(op.uploadId,[])
        uploads.get(op.uploadId)[op.index] = Buffer.from(op.data,"base64")
      }
      if (op.op==="open") {
        const hidden = op.payload.json.options.userPrompt.includes("Summarize the quoted")
        opens.push({hidden,task:op.payload.json.sessionId,runId:op.runId})
        if (phase==="crash" && opens.length===2) {
          // Exit without disposing the backend or draining a second run.
          writeSync(1,JSON.stringify({sends}))
          process.exit(0)
        }
        if (phase==="recover" && opens.length===1) throw Object.assign(Error(),{code:"NOT_CONNECTED"})
        runs.set(op.runId,[{t:"started",handle:{id:"native"}}])
      }
      if (op.op==="close" && phase==="stall" && !opens.at(-1).hidden) return {closed:false}
      if (op.op==="poll") {
        const [{runId,cursor}] = op.runs
        if (op.waitMs===0) return {runs:[{runId,cursor:0,missing:true}]}
        if (phase==="stall" && !opens.at(-1).hidden) return new Promise(()=>{})
        const frames = runs.get(runId).splice(0)
        assert.ok(frames.length)
        const bytes = Buffer.from(frames.map(frame=>JSON.stringify(frame)+"\n").join(""))
        return {runs:[{runId,from:cursor,cursor:cursor+bytes.length,data:bytes.toString("base64")}]}
      }
      if (op.method==="send") {
        const payload = op.payload.json ?? JSON.parse(gunzipSync(Buffer.concat(uploads.get(op.payload.uploadId))))
        const text = payload[0].content[0].text
        const segment = /^Segment ([123]) of 3\n/.exec(text)
        const i = Number(segment?.[1] ?? 0)
        assert.equal(!!i,opens.at(-1).hidden)
        assert.ok(countTokens(text)<244800)
        if (i) {
          assert.equal(payload[1].toolsDisabled,true)
          assert.ok(text.includes("private record "+i))
          if (i>1) assert.ok(text.includes("private checkpoint "+(i-1)))
          assert.doesNotMatch(text,/latest correction/)
        } else {
          assert.match(text,/private checkpoint 3[\s\S]*latest objective[\s\S]*previous answer[\s\S]*latest correction/)
          assert.doesNotMatch(text,/private record/)
        }
        sends.push(i || "foreground")
        runs.get(op.runId).push({t:"result",callId:op.callId,ok:true},
          {t:"event",event:{type:"done",data:{result:i?"private checkpoint "+i:"finished"}}})
      }
      return {}
    },
  })
  const backend = shareBackend({account:{},region:"cn",bridge:{close(){}},checkpointDir:directory,
    list:async()=>({shares:[share]}),connect})
  backend.recovery = {random:()=>0,wait:async ms=>{ assert.equal(ms,5000); waits++ }}
  const [route] = await backend.catalog()
  const body = branch()
  const deadline = turnDeadline(undefined,{waiting_start:150})
  const diagnostics = createDiagnostics({deadline,write:line=>logs.push(JSON.parse(line.slice(line.indexOf("{"))))})
  try {
    const response = await chatResponse(body,route,backend,deadline.signal,diagnostics,["session","child"])
    const output = await response.text()
    const end = logs.at(-1)
    assert.doesNotMatch(output+JSON.stringify(logs),/private checkpoint|private record|latest correction/)
    assert.equal(end.branch_parts,3)
    assert.equal(end.replayed,false)
    if (phase==="stall") {
      assert.equal(response.status,409)
      assert.equal(end.start_cleanup_ok,false)
      assert.equal(end.segments_reused,1)
      assert.equal(waits,0)
    } else {
      assert.equal(phase,"recover")
      assert.equal(response.status,200)
      assert.match(output,/finished/)
      assert.equal(output.split("[DONE]").length,2)
      assert.equal(end.segments_reused,3)
      assert.equal(end.model_send_attempts,1)
      assert.equal(end.open_run_state,"missing")
      assert.equal(waits,1)
      assert.equal(checks,2)
      assert.equal(opens.length,2)
      assert.equal(opens[0].task,opens[1].task)
      assert.notEqual(opens[0].runId,opens[1].runId)
    }
    writeSync(1,JSON.stringify({sends}))
  } finally { backend.close() }
}

if (process.argv[2]==="--segment-host") {
  await host(process.argv[3],process.argv[4])
} else test("396703 tokens across three hosts survive a mid-summary exit and a failed foreground startup",{timeout:190000},t=>{
  const directory = mkdtempSync(join(tmpdir(),"mp-segment-host-"))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  function launch(phase) {
    const out = execFileSync(process.execPath,[fileURLToPath(import.meta.url),"--segment-host",directory,phase],
      {encoding:"utf8",windowsHide:true,timeout:60000})
    return JSON.parse(out).sends
  }
  assert.deepEqual(launch("crash"),[1])
  assert.deepEqual(launch("stall"),[2,3])
  assert.deepEqual(launch("recover"),["foreground"])
  for (const file of readdirSync(directory)) {
    assert.doesNotMatch(readFileSync(join(directory,file)).toString(),/private record|private checkpoint|latest correction/)
  }
})
