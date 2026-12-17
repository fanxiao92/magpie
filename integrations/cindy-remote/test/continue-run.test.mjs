import test from "node:test"
import assert from "node:assert/strict"
import { shareBackend } from "../src/backend.js"
import { chatResponse } from "../src/chat.js"

function fixture() {
  const ops = [], share = { shareId: "share", status: "active", providerId: "p", hostDeviceId: "host", owner: {displayName:"yan"} }
  const requestId = "00000000-0000-0000-0000-000000000001"
  const request = { type:"http", method:"POST", path:"/mcp/pi_client", headers:[],
    body: Buffer.from(JSON.stringify({id:42,method:"tools/call",params:{name:"read",arguments:{path:"demo"}}})).toString("base64") }
  let polls = 0, send, checks = 0
  const api = {ops,share, get checks(){return checks}}
  const backend = shareBackend({bridge:{close(){}}, account:{}, region:"cn",
    list:async()=>{ checks++; return {shares:[share]} },
    connect:async()=>({close(){}, async invoke(channel,[op]) {
      ops.push(op || {op:channel})
      if (!op) return {providers:[{id:"p",models:{pi:[{id:"test"}]}}]}
      if (op.op==="caps") return {version:1,agents:[{kind:"pi",available:true}],virtualWorkspace:true,localApplication:true,maxRuns:4,uploadChunkBytes:524288,maxPayloadBytes:67108864}
      if (op.op==="call") send=op
      if (op.op==="reply" && api.fail) throw Object.assign(Error(),{code:"INVOKE_TIMEOUT"})
      if (op.op==="poll") {
        const {runId,cursor}=op.runs[0]
        if (polls>=3) throw Error("unexpected poll")
        if (!cursor && polls) return {runs:[{runId,missing:true,cursor:0}]}
        const items = polls++===0 ? [{t:"started",handle:{}}] : polls===2 ? [
          {t:"event",event:{type:"text",data:{text:"reading"}}},{t:"request",requestId,request}
        ] : [{t:"result",callId:send.callId,ok:true},{t:"event",event:{type:"done",data:{result:"finished"}}}]
        const data=Buffer.from(items.map(x=>JSON.stringify(x)+"\n").join(""))
        return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
      }
      return {}
    }})
  })
  return Object.assign(api,{backend,count:name=>ops.filter(o=>o.op===name).length})
}

async function start(t) {
  const f=fixture()
  t.after(()=>f.backend.close())
  const [route]=await f.backend.catalog()
  const messages=[{role:"user",content:"test"}]
  const body={model:route.id,messages,tools:[{type:"function",function:{name:"read",parameters:{type:"object"}}}]}
  const ask=async()=> (await chatResponse(body,route,f.backend)).json()
  const first=await ask()
  const message=first.choices[0].message
  messages.push(message,{role:"tool",tool_call_id:message.tool_calls[0].id,content:"local answer"})
  return {...f,original:f,ask,body}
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
