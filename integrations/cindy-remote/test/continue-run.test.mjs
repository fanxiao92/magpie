import test from "node:test"
import assert from "node:assert/strict"
import { shareBackend } from "../src/backend.js"
import { chatResponse } from "../src/chat.js"
import { createDiagnostics } from "../src/diagnostics.js"

function fixture(mode, tool = "read") {
  const ops = [], share = { shareId: "share", status: "active", providerId: "p", hostDeviceId: "host", owner: {displayName:"yan"} }
  const requestId = "00000000-0000-0000-0000-000000000001"
  const request = { type:"http", method:"POST", path:"/mcp/pi_client", headers:[],
    body: Buffer.from(JSON.stringify({id:42,method:"tools/call",params:{name:tool,arguments:{path:"demo"}}})).toString("base64") }
  const permission = {type:"interaction",request:{kind:"permission",requestId:"inner-id",toolUseId:"inner-id",
    toolName:"mcp__pi_client__" + tool,input:{path:"demo"}}}
  if(mode==="invalid") permission.request.toolUseId="other"
  let polls = 0, send, checks = 0, resumeCursor
  const api = {ops,share, get checks(){return checks}}
  const backend = shareBackend({bridge:{close(){}}, account:{}, region:"cn",
    list:async()=>{ checks++; return {shares:[share]} },
    connect:async()=>({close(){}, reconnect:async()=>api.reconnect?.(), async invoke(channel,[op]) {
      ops.push(op || {op:channel})
      if (!op) return {providers:[{id:"p",models:{pi:[{id:"test",supportsImageInput:true}]}}]}
      if (op.op==="caps") return {version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
      if (op.op==="call") send=op
      if (op.op==="reply") api.onReply?.(op)
      if (op.op==="reply" && (api.fail || (mode==="lost" && op.payload.json.type==="http"))) throw Object.assign(Error(),{code:"INVOKE_TIMEOUT"})
      if (op.op==="poll") {
        const {runId,cursor}=op.runs[0]
        if (op.runs[0].hold) {
          if (api.holdResult) return api.holdResult(runId, cursor)
          // Simulate an unread tail. Hold reads must not consume these bytes.
          return {runs:[{runId,from:cursor,cursor:cursor+3,data:Buffer.from("abc").toString("base64")}]}
        }
        if (polls>=5) throw Error("unexpected poll")
        if (!cursor && polls) return {runs:[{runId,missing:true,cursor:0}]}
        if (mode && (polls===2 || (mode==="parallel" && polls===3))) {
          if (polls===2) assert.equal(cursor,resumeCursor)
          const next = {...request}
          if(mode==="changed") next.body=Buffer.from(JSON.stringify({id:43,method:"tools/call",params:{name:"read",arguments:{path:"other"}}})).toString("base64")
          const sibling = {t:"request",requestId:"00000000-0000-0000-0000-000000000003",request:{...permission,request:{
            ...permission.request, requestId:"second",toolUseId:"second",input:{path:"another"}}}}
          const frames = mode==="parallel" ? (polls===2 ? [sibling] : [{t:"request",requestId:"00000000-0000-0000-0000-000000000004",request:{...request,body:Buffer.from(JSON.stringify({id:45,method:"tools/call",params:{name:"read",arguments:{path:"another"}}})).toString("base64")}}]) : mode==="progress" ? [{t:"event",event:{type:"text",data:{text:"still working"}}}] : []
          if (mode!=="parallel" || polls===3) frames.push({t:"request",requestId:"00000000-0000-0000-0000-000000000002",request:next})
          const data=Buffer.from(frames.map(x=>JSON.stringify(x)+"\n").join(""))
          polls++
          return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
        }
        const items = polls++===0 ? [{t:"started",handle:{}}] : polls===2 ? [
          ...(mode ? [{t:"result",callId:send.callId,ok:true}] : []),
          {t:"event",event:{type:"text",data:{text:"reading"}}},{t:"request",requestId,request:mode ? permission : request}
        ] : [...(mode ? [] : [{t:"result",callId:send.callId,ok:true}]),
          ...(api.finalEvents ?? [{type:"done",data:{result:"finished"}}]).map(event=>({t:"event",event}))]
        const data=Buffer.from(items.map(x=>JSON.stringify(x)+"\n").join(""))
        if (mode && polls===2) {
          resumeCursor=cursor+data.length
          const chunk=Buffer.concat([data,Buffer.from('{"t":"req')])
          return {runs:[{runId,from:cursor,cursor:cursor+chunk.length,data:chunk.toString("base64")}]}
        }
        return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
      }
      return {}
    }})
  })
  return Object.assign(api,{backend,count:name=>ops.filter(o=>o.op===name).length})
}

async function start(t,mode,tool = "read") {
  const f=fixture(mode,tool)
  t.after(()=>f.backend.close())
  const [route]=await f.backend.catalog()
  const messages=[{role:"user",content:"test"}]
  const body={model:route.id,messages,tools:[{type:"function",function:{name:tool,parameters:{type:"object"}}}]}
  const logs = []
  const ask = async signal => {
    const diag = createDiagnostics({ write: line => logs.push(JSON.parse(line.slice("[cindy-remote] ".length))) })
    return (await chatResponse(body, route, f.backend, signal, diag)).json()
  }
  const first=await ask()
  const message=first.choices[0].message
  messages.push(message,{role:"tool",tool_call_id:message.tool_calls[0].id,content:"local answer"})
  return {...f,original:f,ask,body,logs}
}
test("two HTTP requests reuse a single open, model send and directory lookup",async t=>{
  const f=await start(t)
  assert.equal(f.count("close"),0)
  assert.equal((await f.ask()).choices[0].message.content,"finished")
  for (const op of ["caps","maker:provider:list","open","call","reply","close"]) assert.equal(f.count(op),1,op)
  assert.equal(f.original.checks,3)
  const reply=f.ops.find(o=>o.op==="reply")
  assert.equal(reply.runId,f.ops.find(o=>o.op==="open").runId)
  assert.equal(JSON.parse(Buffer.from(reply.payload.json.body,"base64")).result.content[0].text,"local answer")
})
test("revoked share never receives a tool result",async t=>{
  const f=await start(t)
  f.share.status="paused"
  assert.ok((await f.ask()).error)
  assert.equal(f.count("reply"),0)
  assert.equal(f.count("close"),1)
})
test("changed transcript closes pending run and starts separately",async t=>{
  const f=await start(t)
  f.body.messages[0].content="changed"
  await f.ask()
  assert.equal(f.count("open"),2)
  assert.equal(f.count("reply"),0)
})
test("uncertain continuation reply cannot trigger replay",async t=>{
  const f=await start(t)
  f.original.fail=true
  assert.ok((await f.ask()).error)
  assert.equal(f.count("reply"),1)
  assert.equal(f.count("open"),1)
  assert.equal(f.count("close"),1)
})

test("Pi permission continues into one matching MCP result, including a partial tail",async t=>{
  const f=await start(t,"permission")
  assert.equal(f.count("reply"),0)
  assert.equal(f.count("close"),0)
  assert.equal((await f.ask()).choices[0].message.content,"finished")
  assert.equal(f.count("open"),1)
  assert.equal(f.count("call"),1)
  const replies=f.ops.filter(op=>op.op==="reply")
  assert.equal(replies.length,2)
  assert.equal(replies[0].requestId,"00000000-0000-0000-0000-000000000001")
  assert.deepEqual(replies[0].payload.json,{type:"interaction",result:{kind:"permission",requestId:"inner-id",behavior:"allow"}})
  assert.equal(replies[1].requestId,"00000000-0000-0000-0000-000000000002")
  assert.equal(JSON.parse(Buffer.from(replies[1].payload.json.body,"base64")).result.content[0].text,"local answer")
})
test("changed MCP arguments cannot receive the result or trigger a second tool call",async t=>{
  const f=await start(t,"changed")
  assert.ok((await f.ask()).error)
  assert.equal(f.count("reply"),1)
  assert.equal(f.count("open"),1)
  assert.equal(f.count("close"),1)
})

test("lost Pi MCP result acknowledgement never retries the reply or model send",async t=>{
  const f=await start(t,"lost")
  assert.ok((await f.ask()).error)
  assert.equal(f.count("reply"),2)
  assert.equal(f.count("open"),1)
  assert.equal(f.count("call"),1)
  assert.equal(f.count("close"),1)
})
test("conflicting inner permission identity cannot be acknowledged",async t=>{
  const f=await start(t,"invalid")
  assert.equal(f.count("reply"),0)
  assert.equal(f.count("close"),1)
})
test("a changed client tool call cannot release the permission",async t=>{
  const f=await start(t,"permission")
  f.body.messages[1].tool_calls[0].function.arguments=JSON.stringify({path:"other"})
  await f.ask()
  assert.equal(f.count("reply"),0)
  assert.equal(f.count("open"),2)
})

test("a sibling Pi permission can precede the expected HTTP call",async t=>{
  const f=await start(t,"parallel")
  const second=await f.ask()
  const call=second.choices?.[0].message.tool_calls?.[0]
  assert.equal(call?.function.arguments,JSON.stringify({path:"another"}))
  assert.equal(f.count("reply"),1)
  assert.equal(f.count("open"),1)
  assert.equal(f.count("close"),0)
  f.body.messages.push(second.choices[0].message,{role:"tool",tool_call_id:call.id,content:"second answer"})
  assert.equal((await f.ask()).choices[0].message.content,"finished")
  const results=f.ops.filter(op=>op.payload?.json?.type==="http").map(op=>JSON.parse(Buffer.from(op.payload.json.body,"base64")).result.content[0].text)
  assert.deepEqual(results,["second answer","local answer"])
})
test("nonterminal progress before the expected reply is valid",async t=>{
  const f=await start(t,"progress")
  const reply=await f.ask()
  assert.match(reply.choices?.[0].message.content,/finished/)
  assert.equal(f.count("reply"),2)
})

for (const [tool, mode, waitMs] of [
  ["bash", undefined, 649_938], ["bash", "permission", 708_532],
  ["batch", undefined, 660_000], ["codemode", "permission", 900_000],
]) {
  test(tool + " returns its result to the original run after " + waitMs + "ms", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] })
    const f = await start(t, mode, tool)
    const original = f.ops.find(op => op.op === "open").runId
    for (let elapsed = 0; elapsed < waitMs; elapsed += 60_000) {
      t.mock.timers.tick(Math.min(60_000, waitMs - elapsed))
      await new Promise(resolve => setImmediate(resolve))
    }
    assert.equal(f.count("close"), 0)
    assert.equal(f.count("reply"), 0)
    const holds = f.ops.filter(op => op.op === "poll" && op.runs[0].hold)
    assert.equal(holds.length, Math.floor(waitMs / 60_000))
    const cursor = holds[0].runs[0].cursor
    assert.ok(cursor > 0)
    for (const op of holds) {
      assert.equal(op.waitMs, 0)
      assert.deepEqual(op.runs, [{runId:original, cursor, hold:true}])
    }
    assert.equal((await f.ask()).choices[0].message.content, "finished")
    assert.equal(f.count("open"), 1)
    assert.equal(f.count("call"), 1)
    assert.equal(f.count("close"), 1)
    const replies = f.ops.filter(op => op.op === "reply")
    assert.equal(replies.length, mode ? 2 : 1)
    assert.ok(replies.every(op => op.runId === original))
    const payload = replies.at(-1).payload.json
    assert.equal(JSON.parse(Buffer.from(payload.body, "base64")).result.content[0].text, "local answer")
    const reads = f.ops.filter(op => op.op === "poll" && !op.runs[0].hold)
    assert.equal(reads[2].runs[0].cursor, cursor)
    const ends = f.logs.filter(record => record.event === "handoff_end")
    assert.equal(ends.length, 1)
    assert.equal(ends[0].handoff_outcome, "claimed")
    assert.equal(ends[0].diagnostic_id, f.logs[0].diagnostic_id)
    assert.equal(f.logs.at(-1).run_resumed, true)
  })
}

for (const reason of ["revoked", "missing", "done"]) {
  test("long tool releases once on " + reason + " without acknowledging a pending permission", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] })
    const f = await start(t, "permission", "bash")
    if (reason === "revoked") f.share.status = "paused"
    else f.original.holdResult = (runId, cursor) => ({runs:[{runId, cursor, [reason]:true}]})
    t.mock.timers.tick(60_000)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(f.count("close"), 1)
    t.mock.timers.tick(1_200_000)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(f.count("close"), 1)
    assert.equal(f.count("reply"), 0)
    assert.equal(f.count("call"), 1)
    assert.equal(f.count("open"), 1)
    assert.equal(f.ops.filter(op => op.op === "poll" && op.runs[0].hold).length, reason === "revoked" ? 0 : 1)
  })
}

for (const mode of ["permission", undefined]) {
  for (const delivered of [false, true]) {
    test("a dropped result " + (delivered ? "ACK" : "frame") + " resumes the same " +
      (mode ? "permission-bound" : "HTTP") + " tool callback",async t=>{
      const f=await start(t,mode)
      const accepted = new Set(), payloads = [], waits = []
      let effects=0, reconnects=0
      f.backend.recovery.wait=async ms=>waits.push(ms)
      f.backend.recovery.random=()=>0
      f.original.reconnect=async()=>{reconnects++}
      f.original.onReply=op=>{
        if (op.payload.json?.type==="interaction") return
        payloads.push(op)
        const key=op.runId+"/"+op.requestId
        if ((delivered || payloads.length>1) && !accepted.has(key)) { accepted.add(key); effects++ }
        if (payloads.length===1) throw Object.assign(Error("sensitive"),{code:"NOT_CONNECTED",inFlight:true})
      }
      assert.equal((await f.ask()).choices?.[0].message.content,"finished")
      assert.equal(f.count("open"),1)
      assert.equal(f.count("call"),1)
      assert.equal(f.count("reply"),mode ? 3 : 2)
      assert.equal(f.count("close"),1)
      assert.equal(reconnects,1)
      assert.deepEqual(waits,[5000])
      assert.equal(effects,1)
      assert.equal(payloads.length,2)
      assert.equal(payloads[0],payloads[1])
      const log = f.logs.find(row=>row.event==="reply_retry")
      assert.equal(log.source_code,"NOT_CONNECTED")
      assert.equal(log.failed_rpc_in_flight,true)
      assert.equal(f.logs.at(-1).reply_resume_successes,1)
      assert.equal(f.logs.at(-1).same_run_recovery,true)
      assert.equal(f.logs.at(-1).model_send_attempts,0)
      assert.equal(f.logs.at(-1).replayed,false)
      assert.equal(f.logs.at(-1).poll_resume_count,undefined)
      assert.ok(!/local answer|sensitive|00000000-0000/.test(JSON.stringify(f.logs)))
    })
  }
}

test("a staged tool result reuses a single upload across reconnect and a lost ACK",async t=>{
  const f=await start(t,"permission")
  f.body.messages.at(-1).content="large".repeat(30000)
  f.backend.recovery.wait=async()=>{}
  const results=[]
  f.original.onReply=op=>{
    if (op.payload.json?.type==="interaction") return
    results.push(op)
    if (results.length===1) throw Object.assign(Error(),{code:"DEVICE_OFFLINE"})
  }
  assert.equal((await f.ask()).choices?.[0].message.content,"finished")
  assert.equal(f.count("upload"),1)
  assert.equal(results.length,2)
  assert.equal(results[0].payload,results[1].payload)
  assert.ok(results[0].payload.uploadId)
  assert.equal(f.count("call"),1)
})

test("a result cannot be redelivered after authorization is revoked or the run expires",async t=>{
  for(const error of [{code:"NOT_CONNECTED",status:403},{code:"UNAUTHORIZED"},{code:"BAD_REQUEST"},{code:"INVOKE_TIMEOUT"}]) {
    const f=await start(t,"permission")
    const waits=[]
    f.backend.recovery.wait=async ms=>waits.push(ms)
    f.original.onReply=op=>{
      if (op.payload.json.type==="http") throw Object.assign(Error(),error)
    }
    assert.ok((await f.ask()).error)
    assert.equal(f.count("reply"),2)
    assert.equal(f.count("call"),1)
    assert.deepEqual(waits,[])
  }
})

test("a lost permission acknowledgement is not a result and never repeats the grant",async t=>{
  const f=await start(t,"permission")
  f.backend.recovery.wait=async()=>{}
  f.original.onReply=()=>{throw Object.assign(Error(),{code:"NOT_CONNECTED"})}
  assert.ok((await f.ask()).error)
  assert.equal(f.count("reply"),1)
  assert.equal(f.count("open"),1)
  assert.equal(f.count("call"),1)
})

test("a disconnected result has a bounded budget even when reconnect itself fails",async t=>{
  const f=await start(t)
  const waits=[]
  let reconnects=0
  f.backend.recovery.wait=async ms=>waits.push(ms)
  f.backend.recovery.random=()=>0
  const lost=()=>{throw Object.assign(Error(),{code:"NOT_CONNECTED"})}
  f.original.onReply=lost
  f.original.reconnect=()=>{reconnects++;lost()}
  assert.ok((await f.ask()).error)
  assert.deepEqual(waits,[5000,10000,30000])
  assert.equal(reconnects,3)
  assert.equal(f.count("call"),1)
  assert.equal(f.count("reply"),1)
  assert.equal(f.logs.at(-1).reply_resume_count,3)
  assert.equal(f.logs.at(-1).reason,"connection_lost")
})

for (const phase of ["wait","reconnect"]) {
  test("cancelling a result during "+phase+" stops delivery and cleans up once",async t=>{
    const f=await start(t,"permission"), ctl=new AbortController()
    const cancel=()=>{ctl.abort();return new Promise(()=>{})}
    f.backend.recovery.wait=phase==="wait" ? cancel : async()=>{}
    f.original.reconnect=cancel
    f.original.onReply=op=>{
      if(op.payload.json.type==="http") throw Object.assign(Error(),{code:"NOT_CONNECTED"})
    }
    assert.ok((await f.ask(ctl.signal)).error)
    assert.equal(f.count("reply"),2)
    assert.deepEqual(f.ops.filter(op=>op.op==="call").map(op=>op.method),["send","abort"])
    assert.equal(f.count("close"),1)
    assert.equal(f.logs.at(-1).reason,"cancelled")
  })
}

test("repeated result failures stop after three waits with no new model request",async t=>{
  const f=await start(t)
  const waits=[]
  f.backend.recovery.wait=async ms=>waits.push(ms)
  f.backend.recovery.random=()=>1
  f.original.onReply=()=>{throw Object.assign(Error(),{code:"BACKPRESSURE",inFlight:false})}
  assert.ok((await f.ask()).error)
  assert.deepEqual(waits,[6000,12000,36000])
  assert.equal(f.count("reply"),4)
  assert.equal(f.count("call"),1)
  assert.equal(f.count("open"),1)
  assert.equal(f.count("close"),1)
  assert.equal(f.logs.at(-1).reply_resume_count,3)
  assert.equal(f.logs.at(-1).retry_count,0)
  assert.equal(f.logs.at(-1).reason,"transport_busy")
})

test("a resumed Pi tool can finish a multi-block response without another tool reply or model send",async t=>{
  const f = await start(t,"permission","bash")
  const pieces = Array.from({length:1438},(_,i)=>i<719?"甲":"乙")
  pieces[pieces.length-1] += "x".repeat(46)
  const streamed = pieces.join("")
  const final = pieces.slice(0,719).join("") + "\n\n" + pieces.slice(719).join("")
  f.original.finalEvents = [
    ...pieces.map(text=>({type:"text",source:"pi",data:{text,isFinal:false}})),
    {type:"text",source:"pi",data:{text:final,isFullText:true,isFinal:true}},
    {type:"done",data:{result:final}}
  ]
  const response = await f.ask()
  assert.equal(response.error,undefined)
  assert.equal(response.choices[0].message.content,streamed)
  const record = f.logs.at(-1)
  assert.equal(record.run_resumed,true)
  assert.equal(record.permission_result_delivered,true)
  assert.equal(record.pi_text_block_join,true)
  assert.equal(record.text_events,1439)
  assert.equal(record.output_bytes,4360)
  assert.equal(record.terminal_seen,true)
  assert.equal(record.replayed,false)
  assert.equal(f.count("open"),1)
  assert.equal(f.count("call"),1)
  assert.equal(f.ops.filter(op=>op.op==="reply" && op.payload.json.type==="http").length,1)
  assert.ok(!/甲|乙|local answer/.test(JSON.stringify(f.logs)))
})

for (const mode of [undefined,"permission"]) test("an image tool result is delivered once on the parked run: "+(mode || "direct"), async t => {
  const f=await start(t,mode)
  const data="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRcsAAAAASUVORK5CYII="
  f.body.messages.at(-1).content=[{type:"text",text:"read ok"},{type:"image_url",image_url:{url:"data:image/png;base64,"+data}}]
  assert.equal((await f.ask()).choices[0].message.content,"finished")
  assert.equal(f.count("open"),1)
  assert.equal(f.count("call"),1)
  const replies=f.ops.filter(op=>op.op==="reply" && op.payload.json.type==="http")
  assert.equal(replies.length,1)
  const rpc=JSON.parse(Buffer.from(replies[0].payload.json.body,"base64"))
  assert.deepEqual(rpc.result.content,[{type:"text",text:"read ok"},{type:"image",data,mimeType:"image/png"}])
  assert.ok(!JSON.stringify(f.logs).includes(data))
})
