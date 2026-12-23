import test from "node:test"
import assert from "node:assert/strict"
import { createMagpieProvider } from "../src/provider.js"

const model = { id:"cindy-remote/fixture/pi/eye", input:["text","image"] }
const tool = (id,data) => ({role:"toolResult",toolCallId:id,toolName:"read",
  content:[{type:"text",text:"ok"}, ...data.map(data=>({type:"image",mimeType:"image/png",data}))]})
const wire = id => ({role:"tool",tool_call_id:id,content:"ok"})
const image = data => ({type:"image_url",image_url:{url:"data:image/png;base64,"+data}})
const attached = (...data) => ({role:"user",content:[{type:"text",text:"Attached image(s) from tool result:"}, ...data.map(image)]})
async function encode(messages, body, {method="stream", selected=model, hook}={}) {
  const capture = (_,__,options)=>({ hook:options.onPayload })
  const {provider}=createMagpieProvider({streams:{stream:capture,streamSimple:capture},readCredential:()=>undefined})
  const {hook:onPayload}=provider[method](selected,{messages},{onPayload:hook})
  return await onPayload?.(body,selected) ?? body
}

for (const method of ["stream","streamSimple"]) test(method+" keeps tool images with their calls and preserves real instructions",async()=>{
  const input=[tool("a",["one"]),tool("b",["two","three"]),{role:"user",content:"continue"}]
  const user={role:"user",content:"continue"}
  const body={messages:[wire("a"),wire("b"),attached("one","two","three"),user]}
  let calls=0
  const result=await encode(input,body,{method,hook:async (p,m)=>{calls++;assert.equal(m,model);return {...p,extra:1}}})
  assert.equal(calls,1)
  assert.equal(result.extra,1)
  assert.deepEqual(result.messages,[{...wire("a"),content:[{type:"text",text:"ok"},image("one")]},
    {...wire("b"),content:[{type:"text",text:"ok"},image("two"),image("three")]},user])
  assert.equal(body.messages.length,4)
  assert.equal(body.messages[0].content,"ok")
})

test("an identical real user image after the synthetic one stays a user message",async()=>{
  const own=attached("one")
  const out=await encode([tool("a",["one"]),own],{messages:[wire("a"),attached("one"),own]})
  assert.equal(out.messages.length,2)
  assert.equal(out.messages[1],own)
})

test("unknown, duplicate, reordered and edited attachments fail closed",async()=>{
  const a=tool("a",["one"])
  for (const [source, rows] of [
    [[tool("a",[])],[wire("a"),attached("one")]],
    [[a],[wire("other"),attached("one")]],
    [[a,a],[wire("a"),attached("one")]],
    [[a],[wire("a"),attached("other")]],
    [[a],[wire("a"),{...attached("one"),content:[{type:"text",text:"please continue"},image("one")]}]],
    [[a,tool("b",["two"])],[wire("a"),wire("b"),attached("two","one")]],
    [[a],[wire("a"),attached("one"),wire("a"),attached("one")]]
  ]) {
    const body={messages:rows}
    assert.equal(await encode(source,body),body)
  }
})

test("other providers and text-only routes keep their payload",async()=>{
  const body={messages:[wire("a"),attached("one")]}
  for(const selected of [{...model,id:"other/eye"},{...model,input:["text"]}]) {
    assert.equal(await encode([tool("a",["one"])],body,{selected}),body)
  }
})
