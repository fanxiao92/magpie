import test from "node:test"
import assert from "node:assert/strict"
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
  assert.equal(await checkRebuild({...route,context:normal}, request),normal)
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
