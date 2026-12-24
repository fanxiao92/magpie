// Explicit offline stress run. From integrations/cindy-remote use
// node --expose-gc test/context-soak.mjs. All profiles and traffic are synthetic.
import assert from "node:assert/strict"
import { fork } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, readdirSync, rmdirSync, statSync, unlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setImmediate as settle } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { countTokens } from "gpt-tokenizer/encoding/o200k_base"
import { createCheckpoints } from "../src/compact-checkpoints.js"
import { classifyFailure } from "../src/diagnostics.js"
import { observeRebuild, renderHistory } from "../src/rebuild-budget.js"
import { chatResponse } from "../src/chat.js"
import { withRemoteContext } from "../../pi-magpie/src/remote-context.js"

const count = text => countTokens(text,{disallowedSpecial:new Set()})
const ms = n => Math.round(n*100)/100
const mib = n => ms(n/1048576)
const sorted = values => [...values].sort((a,b)=>a-b)
function timings(values) {
  const s = sorted(values)
  return {samples:s.length,median_ms:ms(s[Math.floor(s.length/2)]),p95_ms:ms(s[Math.ceil(.95*s.length)-1]),max_ms:ms(s.at(-1))}
}

function peer(directory) {
  const store = createCheckpoints({directory})
  process.on("message", i => {
    let outcome
    try {
      const item = store.takeTool("branch","tool-"+i)
      outcome = item?.runId === "run-"+i ? "won" : "miss"
      if (outcome === "won") {
        item.claim.dispatch()
        item.claim.consume()
      }
    } catch (e) {
      outcome = classifyFailure(e,false).reason
    }
    const completed = store.take("finished-"+i,()=>"tip")
    process.send({outcome,completed:!!completed})
  })
  process.once("disconnect",()=>store.close())
  process.send("ready")
}

async function compete() {
  const directory = mkdtempSync(join(tmpdir(),"mp-soak-"))
  const store = createCheckpoints({directory})
  const peers = [], elapsed = []
  let peak = 0
  try {
    const ready = Array.from({length:4},()=>{
      const child = fork(fileURLToPath(import.meta.url),["--peer",directory],{
        execArgv:[],windowsHide:true,stdio:["ignore","ignore","inherit","ipc"]})
      peers.push(child)
      return response(child)
    })
    assert.deepEqual(await Promise.all(ready),Array(4).fill("ready"))
    for (let i=0;i<256;i++) {
      const native = {nativeId:"synthetic",task:"scope",context:{epoch:1}}
      assert.ok(store.save("branch","tool-"+i,{...native,runId:"run-"+i,awaiting:[]}))
      assert.ok(store.save("finished-"+i,"tip",native))
      const start=performance.now()
      const responses=await Promise.all(peers.map(child=>{
        const pending=response(child)
        child.send(i)
        return pending
      }))
      assert.equal(responses.filter(r=>r.completed).length,1,"single completed native handle")
      assert.deepEqual(responses.map(r=>r.outcome).sort(),["checkpoint_duplicate","checkpoint_duplicate","checkpoint_duplicate","won"])
      elapsed.push(performance.now()-start)
      assert.ok(store.save("pressure-"+i,"tip",native))
      peak=Math.max(peak,readdirSync(directory).length)
    }
    const names = readdirSync(directory)
    assert.ok(peak <= 64*3+1)
    assert.ok(!names.some(name=>name.endsWith(".tmp") || name.endsWith(".lock") || name.endsWith(".tool.bin")))
    assert.ok(names.filter(name=>name.endsWith(".used")).every(name=>statSync(join(directory,name)).size===0))
    console.log(JSON.stringify({processes:peers.length,claims:elapsed.length,blocked:elapsed.length*3,
      file_peak:peak,files_after:names.length,timing:timings(elapsed)}))
  } finally {
    await Promise.all(peers.map(async child=>{
      if (child.exitCode !== null || child.signalCode !== null) return
      const exited=once(child,"exit")
      if (child.connected) child.disconnect()
      await exited
    }))
    store.clear()
    store.close()
    assert.deepEqual(readdirSync(directory),["checkpoint-key.enc"])
    unlinkSync(join(directory,"checkpoint-key.enc"))
    rmdirSync(directory)
  }
}
function response(child) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(new Error("Peer deadline")),15000)
    const message=value=>finish(null,value)
    const exit=()=>finish(new Error("Peer exited"))
    function finish(error,value) {
      clearTimeout(timer)
      child.off("message",message)
      child.off("exit",exit)
      if (error) reject(error)
      else resolve(value)
    }
    child.once("message",message)
    child.once("exit",exit)
  })
}

async function compare() {
  const backend={}, instructions="system\nrules"
  const samples=["---TURN---#","行🙂\r\n","…", "a\t ", "x.\n\n","<|endoftext|>", " abc", "🧪🧩", ""]
  const cost=[]
  let maxDifference=0
  for (let i=0;i<512;i++) {
    const rows=[{role:"user",text:"branch "+i}]
    for (let j=0;j<4;j++) {
      const id="call-"+j
      rows.push({role:"assistant",text:"",tool_calls:[{id,name:"read",arguments:{path:id}}]},
        {role:"tool",tool_call_id:id,text:samples[(i+j*5)%samples.length].repeat(500+i%113)})
    }
    const text=samples[(i+3)%samples.length]
    const call=i%2 ? {id:"last",name:"write",arguments:{text}} : undefined
    const tip=[...rows,{role:"assistant",text,...(call?{tool_calls:[call]}:{})}]
    const request={instructions,rebuildLimit:[272000,436000,872000][i%3],remoteContext:{}}
    await observeRebuild(backend,request,rows,text,call)
    const expected=count(instructions)+count(renderHistory(tip))
    maxDifference=Math.max(maxDifference,Math.abs(request.remoteContext.rebuild_tokens-expected))
    assert.equal(request.remoteContext.rebuild_limit,request.rebuildLimit)
  }
  assert.equal(maxDifference,0)
  const rows=[{role:"user",text:"go"},{role:"assistant",text:"",tool_calls:[{id:"a",name:"read",arguments:{}}]},
    {role:"tool",tool_call_id:"a",text:" action".repeat(310000)}]
  for (let i=0;i<=200;i++) {
    const request={instructions,rebuildLimit:272000,remoteContext:{}}
    const start=performance.now()
    await observeRebuild(backend,request,rows,"end "+i)
    cost.push(performance.now()-start)
    assert.ok(request.remoteContext.rebuild_tokens > 310000)
  }
  console.log(JSON.stringify({branches:512,maxDifference,large_tool_cold_ms:ms(cost.shift()),warm:timings(cost)}))
}

async function soak() {
  const backend={async *stream(_,req) {
    yield {type:"account_usage",data:{usage:{inputTokens:220000,outputTokens:123}}}
    yield {type:"compact_boundary",data:{trigger:"auto",preTokens:220123,postTokens:32000}}
    yield {type:"done",data:{result:"complete"}}
  }}
  const route={agentKind:"pi",context:272000}
  const samples=[],duration=[]
  async function turn(i) {
    const body={model:"fixture",stream:i%2===0,messages:[{role:"user",content:"item "+i+" 🧪"}]}
    const stream=withRemoteContext(options=>({async result(){
      const res=await options.fetch()
      assert.ok(res.ok)
      await res.text()
      return {stopReason:"stop",usage:{totalTokens:220123,input:220000,output:123,cost:{total:0}}}
    }}),{fetch:()=>chatResponse(body,route,backend)})
    const {usage}=await stream.result()
    assert.equal(usage.measuredTotalTokens,220123)
    assert.equal(usage.totalTokens,32000)
    assert.equal(usage.cindyContext.rebuild_limit,272000)
    assert.ok(usage.cindyContext.rebuild_tokens>0 && usage.cindyContext.rebuild_tokens<500)
    assert.equal(usage.cost.total,0)
  }
  for (let batch=0;batch<6;batch++) {
    for (let i=0;i<2500;i++) {
      const start=performance.now()
      await turn(batch*2500+i)
      if (batch) duration.push(performance.now()-start)
      if (i%100===99) await settle()
    }
    await settle()
    global.gc()
    await settle()
    global.gc()
    const memory=process.memoryUsage()
    samples.push({heap_mib:mib(memory.heapUsed),rss_mib:mib(memory.rss),array_buffers_mib:mib(memory.arrayBuffers)})
  }
  const drift=ms(samples.at(-1).heap_mib-samples[0].heap_mib)
  console.log(JSON.stringify({warmup:2500,turns:duration.length,post_gc:samples,heap_growth_mib:drift,timing:timings(duration)}))
  assert.ok(drift<12,"unexpected retained heap growth after warmup")
}

if (process.argv[2]==="--peer" && process.send) peer(process.argv[3])
else if (!process.env.NODE_TEST_CONTEXT) {
  assert.ok(global.gc,"run node --expose-gc test/context-soak.mjs")
  await compete()
  await compare()
  await soak()
}
