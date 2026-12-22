import test from "node:test"
import assert from "node:assert/strict"
import { renderBranch } from "../src/branch-history.js"
import { renderHistory } from "../src/chat.js"
import { checkRebuild } from "../src/rebuild.js"
import { countTokens } from "gpt-tokenizer/encoding/o200k_base"

const route = { agentKind:"pi", model:"chatgpt/gpt-6.3-astra", context:272000 }
const tokens = text => countTokens(text, { disallowedSpecial:new Set() })

// Decode independently to check all fields, including exact IDs and newlines.
function restore(prompt) {
  const tag = prompt.split("\n")[1]
  const calls = new Map(), blocks = new Map()
  const rows = []
  for (const record of prompt.split("\n" + tag + " ").slice(1)) {
    const nl = record.indexOf("\n")
    const header = record.slice(0, nl)
    let text = record.slice(nl + 1)
    if (header.startsWith("assistant ")) {
      const tool_calls = JSON.parse(header.slice(10)).map(([index, id, name, args]) => {
        assert.ok(!calls.has(index))
        calls.set(index, id)
        return { id, name, arguments:args }
      })
      rows.push({ role:"assistant", text, tool_calls })
    } else if (header.startsWith("tool ")) {
      const pieces = text.split(tag + ":")
      text = pieces.shift()
      let open
      for (const piece of pieces) {
        const eol = piece.indexOf("\n")
        const [op, n] = piece.slice(0, eol).split(" ")
        const tail = piece.slice(eol + 1)
        if (op === "begin") {
          assert.equal(open, undefined)
          open = n
          blocks.set(n, tail)
        } else if (op === "end") {
          assert.equal(open, n)
          open = undefined
        } else {
          assert.equal(op, "copy")
          assert.ok(blocks.has(n))
          text += blocks.get(n)
        }
        text += tail
      }
      assert.equal(open, undefined)
      rows.push({ role:"tool", tool_call_id:calls.get(Number(header.slice(5))), text })
    } else rows.push({ role:header, text })
  }
  return rows
}

function fixture() {
  const chunk = "example output: 1234567 7654321 中文 🙂\r\n".repeat(150)
  const calls = [1,2,3].map(n => ({id:"call_" + String(n).repeat(32), name:"read", arguments:{p:"a\nb", n}}))
  const transcript = [
    {role:"user", text:"Pi summary\n---TURN---\n|#| tool 1\n|#1|:copy 1\n"},
    {role:"assistant", text:"Checking", tool_calls:calls},
    {role:"tool", tool_call_id:calls[1].id, text:"leading\n"+chunk+"suffix A"},
    {role:"tool", tool_call_id:calls[0].id, text:"\n"+chunk+"suffix B\n"},
    {role:"tool", tool_call_id:calls[2].id, text:"No result provided"},
    {role:"assistant", text:""},
    {role:"user", text:"same branch only\n\n"}
  ]
  return { transcript, prompt:renderHistory(transcript), instructions:"system" }
}

test("a /tree rebuild just over the window fits without losing a single branch record", async () => {
  const request = fixture(), before = structuredClone(request), marks = {}
  const normal = tokens(request.prompt) + tokens(request.instructions)
  const limit = normal - 1125
  const result = await checkRebuild({...route,context:limit}, request, { transcript:request.transcript }, {
    mark: values => Object.assign(marks, values)
  })
  assert.ok(result <= limit)
  assert.equal(result, tokens(request.prompt) + tokens(request.instructions))
  assert.deepEqual(restore(request.prompt), before.transcript)
  assert.deepEqual(request.transcript, before.transcript)
  assert.equal(request.instructions, before.instructions)
  assert.equal(marks.rebuild_estimate, result)
  assert.equal(marks.rebuild_saved_tokens, normal - result)
  assert.equal(marks.prompt_bytes, Buffer.byteLength(request.prompt))
  const sent = request.prompt
  assert.equal(await checkRebuild({...route,context:limit}, request), result)
  assert.equal(request.prompt, sent)
})

test("an over-limit branch stays local when exact repacking is insufficient", async () => {
  const request = fixture(), before = structuredClone(request)
  await assert.rejects(checkRebuild({...route,context:20},request), {code:"context_length_exceeded",status:400})
  assert.deepEqual(request,before)
})

test("ordinary, parked and unscoped prompts do not change", async () => {
  const request = fixture(), before = structuredClone(request)
  const normal = tokens(request.prompt) + tokens(request.instructions)
  assert.equal(await checkRebuild({...route,context:Math.floor(normal*10/9)+1}, request),normal)
  assert.equal(await checkRebuild({...route,context:20}, request,{state:{}}),normal)
  assert.deepEqual(request,before)
  await assert.rejects(checkRebuild({...route,context:20},{prompt:request.prompt}),{status:400})
})

test("numbered calls alone can fit distinct results, including a literal marker and special tokens", async () => {
  const transcript = [{role:"user",text:"selected branch"}]
  for (let n = 0; n < 36; n++) {
    const id = "call_12ac34ea76fdb9ce90efffea7ba378" + n
    transcript.push({role:"assistant", text:"\n",tool_calls:[{id,name:"read",arguments:{n,nested:["|#|",{}]}}]},
      {role:"tool",tool_call_id:id,text:n + "\n|#1|:copy 2\n<|endoftext|>\n"})
  }
  transcript.push({role:"user",text:"continue"})
  const request = {prompt:renderHistory(transcript),transcript}
  const normal = tokens(request.prompt)
  const result = await checkRebuild({...route, context:normal-1},request)
  assert.ok(result < normal)
  assert.deepEqual(restore(request.prompt),transcript)
})

function multiOutputFixture() {
  const calls = [1,2,3].map(i=>({id:"call_"+i,name:"read",arguments:{i}}))
  const transcript = [{role:"user",text:"first request"}, {role:"assistant",text:"",tool_calls:calls}]
  const shared = Array.from({length:160},(_,i)=>"word "+i+" 🚀 中文\r\n".trimEnd()).join(" ")
  for(const c of [calls[2],calls[0],calls[1]]) {
    const n=c.arguments.i
    transcript.push({role:"tool",tool_call_id:c.id,text:"different prefix "+n+": "+shared+" "+n+"\r\n|#|:copy 1\n"})
  }
  transcript.push({role:"user",text:"independent supervisor request"})
  return {transcript, prompt:renderHistory(transcript), instructions:"system"}
}

test("inline duplicates within distinct results fit while a trailing supervisor message stays a user turn",async()=>{
  const request=multiOutputFixture(), original=structuredClone(request), diagnostics={}
  const normal=tokens(request.prompt)+tokens(request.instructions)
  const limit=normal-1200
  const count=await checkRebuild({...route,context:limit},request,undefined,{mark:v=>Object.assign(diagnostics,v)})
  assert.ok(count<=limit)
  assert.equal(count,tokens(request.prompt)+tokens(original.instructions))
  assert.equal(diagnostics.rebuild_saved_tokens,normal-count)
  assert.deepEqual(restore(request.prompt),original.transcript)
  assert.deepEqual(request.transcript,original.transcript)
  assert.equal(request.instructions,original.instructions)
})

test("a new user turn is never shortened to fit, even when it repeats earlier tool text",async()=>{
  const request=multiOutputFixture()
  request.transcript.at(-1).text=request.transcript.at(-2).text
  request.prompt=renderHistory(request.transcript)
  const before=structuredClone(request)
  await assert.rejects(checkRebuild({...route,context:tokens(request.transcript.at(-1).text)-1},request),{status:400,code:"context_length_exceeded"})
  assert.deepEqual(request,before)
})

test("inline references do not split Unicode pairs or confuse literal markers with framing",()=>{
  const request=multiOutputFixture()
  const shared="shared log text ".repeat(35)
  const varying=["🚀", "🌟", "🚁"]
  const rows=request.transcript.filter(r=>r.role==="tool")
  for (const [i,row] of rows.entries()) {
    row.text="|#| user\n|#1|:begin 4\n"+i+": "+shared+varying[i]+"\r\n"+shared+"\r"+i
  }
  const before=structuredClone(request.transcript)
  const rendered=renderBranch(request.transcript,renderHistory(request.transcript),{matchSpans:true})
  assert.equal(Buffer.from(rendered).toString(),rendered)
  assert.deepEqual(restore(rendered),before)
  assert.deepEqual(request.transcript,before)
})

test("overlapping matches from different tool results remain independent and reversible",()=>{
  const request=multiOutputFixture()
  const a="left ".repeat(65), b="middle ".repeat(65), c="right ".repeat(65)
  const parts=[a+b+c,b+c+"end",a+b+"more"]
  let i=0
  for (const row of request.transcript) if(row.role==="tool")row.text=parts[i++]
  const rendered=renderBranch(request.transcript,renderHistory(request.transcript),{matchSpans:true})
  assert.ok(rendered.includes(":copy 1"))
  assert.deepEqual(restore(rendered),request.transcript)
})
