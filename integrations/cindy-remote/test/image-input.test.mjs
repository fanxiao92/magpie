import assert from "node:assert/strict"
import test from "node:test"
import { sharedModels } from "../src/catalog.js"
import { createPlugin } from "../src/plugin.js"
import { readChat, chatResponse } from "../src/chat.js"
import { transcriptKey } from "../src/continuations.js"

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRcsAAAAASUVORK5CYII="
const text = text => ({type:"text",text})
const image = (url="data:image/png;base64," + png) => ({type:"image_url",image_url:{url}})
const user = (...content) => ({role:"user",content})
const share = {providerId:"p",shareId:"s"}
const models = {pi:[
  {id:"yes",supportsImageInput:true,contextWindow:272000,contextWindowMax:872000},
  {id:"no",supportsImageInput:false,modalities:{input:["text","image"]}},
  {id:"unknown"}],codex:[{id:"vision",modalities:{input:["text","image"]}},{id:"plain",modalities:{input:["text"]}}]}
const rows = sharedModels({providers:[{id:"p",models}]},share)
test("per-engine vision support follows explicit overrides, directory declarations and context tiers",async()=>{
  const auth = {type:"api",key:"cindy-encrypted-local-session",metadata:{profile:"test",accountKey:"test"}}
  const plugin = createPlugin({}, {}, {createBackend:async()=>({catalog:async()=>rows})})
  const result = await plugin.provider.models({}, {auth})
  assert.equal(rows.length,7)
  for(const row of rows){
    const expected = ["yes","vision"].includes(row.model)
    assert.equal(row.supportsImageInput,expected)
    assert.equal(result[row.id].attachment,expected)
    assert.deepEqual(result[row.id].modalities,{input:expected?["text","image"]:["text"],output:["text"]})
  }
})
test("mixed input keeps a stable image-sensitive branch identity without serializing bytes",()=>{
  const parse = (...parts) => {
    let transcript
    const request = readChat({messages:[user(...parts),{role:"assistant",content:"ok"},user(text("next"))]},v=>{transcript=v})
    assert.ok(!request.prompt.includes(png))
    assert.ok(!JSON.stringify(transcript).includes(png))
    return transcriptKey(transcript)
  }
  const key = parse(text("before"),image(),text("after"))
  assert.equal(key,parse(text("before"),image(),text("after")))
  assert.notEqual(key,parse(image(),text("before"),text("after")))
  assert.notEqual(key,parse(text("before"),image("data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="),text("after")))
})
test("invalid or linked images do not reach the transport or leak values", async()=>{
  for(const url of ["https://invalid/secret","file:///secret","data:image/png;base64,bad","data:image/jpeg;base64,"+png,"data:image/png;base64,Zm9v","data:image/svg+xml;base64,PHN2Zy8+"]){
    assert.throws(()=>readChat({messages:[user(image(url))]}),e=>e.status===400&&!e.message.includes(url))
  }
  for(const role of ["assistant","developer","system"]) assert.throws(()=>readChat({messages:[{role,content:[image()]},user(text("next"))]}))
  await assert.rejects(chatResponse({messages:[user(image())]},rows[1],{stream(){assert.fail("called")}}),e=>e.code==="unsupported_request")
})

test("fresh replay binds numbered attachments to the original records and includes a vision allowance",async()=>{
  const {userMessage, imageAllowance}=await import("../src/images.js")
  const {checkRebuild}=await import("../src/rebuild.js")
  const {renderBranch}=await import("../src/branch-history.js")
  const messages=[user(text("first"),image()),{role:"assistant",content:"",tool_calls:[
    {id:"read-1",type:"function",function:{name:"read",arguments:"{}"}}]},
    {role:"tool",tool_call_id:"read-1",content:[text("result"),image()]},user(text("next"))]
  let transcript
  const parsed=readChat({messages},v=>{transcript=v})
  for(const prompt of [parsed.prompt,renderBranch(transcript,parsed.prompt)]) {
    const msg=userMessage(prompt,transcript)
    assert.match(prompt,/\[Image 1\].*\[Image 2\].*next/s)
    assert.doesNotMatch(prompt,/imageKeys|base64|iVBOR/)
    assert.deepEqual(msg.attachments,[{data:png,ext:"png"},{data:png,ext:"png"}])
    assert.deepEqual(msg.content.filter(b=>b.type==="image").map(b=>b.attachment),[0,1])
  }
  const imageTokens=imageAllowance(transcript)
  assert.equal(imageTokens,4096)
  await assert.rejects(checkRebuild({agentKind:"pi",context:4096},{...parsed,transcript,imageTokens}),e=>e.code==="context_length_exceeded")
})
test("the native image block limit and count are checked before opening a remote run",()=>{
  for(const parts of [Array(33).fill(image()),[...Array(512).fill(text("x")),image()]]){
    assert.throws(()=>readChat({messages:[user(...parts)]}),e=>e.code==="unsupported_request")
  }
})
