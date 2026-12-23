import test from "node:test"
import assert from "node:assert/strict"
import { gunzipSync } from "node:zlib"
import { randomBytes } from "node:crypto"
import { askCindyShare } from "../src/core/cindy-agent.js"

for (const fail of [false,true]) test("large prompt upload; interrupted="+fail,async()=>{
  const prompt = "中文".repeat(550000)+randomBytes(170000).toString("base64")
  const chunks=[]
  let started=false, sends=0
  const connection={async invoke(_, [op]){
    if(op.op==="upload"){
      assert.equal(op.index,chunks.length)
      if(fail && op.index===1) throw Error("upload interrupted")
      chunks.push(Buffer.from(op.data,"base64"))
    }
    if(op.method==="send"){
      sends++
      assert.ok(chunks.length>1)
      assert.equal(op.payload.chunks,chunks.length)
      const data=Buffer.concat(chunks)
      assert.equal(op.payload.bytes,data.length)
      assert.ok(JSON.parse(gunzipSync(data))[0].content[0].text===prompt)
      connection.callId=op.callId
    }
    if(op.op!=="poll") return {}
    const {runId,cursor}=op.runs[0]
    const frames=started?[{t:"result",callId:connection.callId,ok:true},{t:"event",event:{type:"done",data:{result:"ok"}}}]:[{t:"started",handle:{}}]
    started=true
    const data=Buffer.from(frames.map(x=>JSON.stringify(x)+"\n").join(""))
    return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
  }}
  const recovery={}
  const run=async()=>{for await(const _ of askCindyShare(connection,{model:"test",providerId:"p",prompt,recovery,
    caps:{agents:[{kind:"pi",available:true}],localApplication:true,virtualWorkspace:true,uploadChunkBytes:65536}})){}}
  if(fail) await assert.rejects(run,/upload interrupted/)
  else await run()
  assert.equal(sends,fail?0:1)
  assert.equal(!!recovery.sendDispatched,!fail)
})

test("large inline image travels through acknowledged compressed chunks with no data in the text",async()=>{
  const {readChat}=await import("../src/chat.js")
  const bytes=Buffer.concat([Buffer.from("89504e470d0a1a0a0000000d494844520000000100000001","hex"),randomBytes(235000)])
  const encoded=bytes.toString("base64")
  let imageRows
  const {prompt}=readChat({messages:[{role:"user",content:[{type:"image_url",image_url:{url:"data:image/png;base64,"+encoded}}]}]},rows=>{imageRows=rows})
  const uploads=[]
  let sent=false,started=false,callId
  const connection={async invoke(_, [op]){
    if(op.op==="upload")uploads.push(Buffer.from(op.data,"base64"))
    if(op.method==="send"){
      assert.ok(!sent && uploads.length>1)
      const [msg]=JSON.parse(gunzipSync(Buffer.concat(uploads)))
      assert.deepEqual(msg.content,[{type:"image",attachment:0,mimeType:"image/png"}])
      assert.equal(msg.attachments[0].data,encoded)
      sent=true;callId=op.callId
    }
    if(op.op!=="poll") return {}
    const {runId,cursor}=op.runs[0]
    const frames=started?[{t:"result",callId,ok:true},{t:"event",event:{type:"done",data:{result:"ok"}}}]:[{t:"started",handle:{}}]
    started=true
    const data=Buffer.from(frames.map(x=>JSON.stringify(x)+"\n").join(""))
    return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
  }}
  for await(const _ of askCindyShare(connection,{model:"test",providerId:"p",prompt,imageRows,
    caps:{agents:[{kind:"pi",available:true}],localApplication:true,virtualWorkspace:true,uploadChunkBytes:65536}})){}
  assert.ok(sent)
})

for (const reject of [false,true]) test("Cindy waits for every indexed chunk before sending, rejection="+reject,async()=>{
  const prompt=randomBytes(540000).toString("base64")
  let first, timer, sends=0, started=false, callId, overlap=false
  const parts=[]
  const connection={async invoke(_, [op]){
    if (op.op==="upload") {
      parts[op.index]=Buffer.from(op.data,"base64")
      if (!op.index) return new Promise(resolve=>{
        first=resolve
        timer=setTimeout(()=>{first=undefined;resolve({})},300)
      })
      if (op.index===1) {
        if(first) {overlap=true;clearTimeout(timer);first({});first=undefined}
        if(reject)return {ok:false}
      }
      return {}
    }
    if(op.method==="send") {
      sends++
      assert.equal(first,undefined)
      assert.equal(op.payload.chunks,parts.length)
      assert.equal(JSON.parse(gunzipSync(Buffer.concat(parts)))[0].content[0].text,prompt)
      callId=op.callId
    }
    if(op.op!=="poll")return {}
    const {runId,cursor}=op.runs[0]
    const frames=started?[{t:"result",callId,ok:true},{t:"event",event:{type:"done",data:{result:"ok"}}}]:[{t:"started",handle:{}}]
    started=true
    const data=Buffer.from(frames.map(x=>JSON.stringify(x)+"\n").join(""))
    return {runs:[{runId,from:cursor,cursor:cursor+data.length,data:data.toString("base64")}]}
  }}
  const run=async()=>{for await(const _ of askCindyShare(connection,{model:"test",providerId:"p",prompt,
    caps:{agents:[{kind:"pi",available:true}],localApplication:true,virtualWorkspace:true,uploadChunkBytes:524288}})){}}
  if(reject) await assert.rejects(run)
  else await run()
  assert.equal(overlap,true)
  assert.equal(sends,reject?0:1)
  if(!reject)assert.ok(parts.length<=7)
})
