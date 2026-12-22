import test from "node:test"
import assert from "node:assert/strict"
import { createPlugin } from "../src/plugin.js"
import { countTokens } from "gpt-tokenizer/encoding/o200k_base"
import { checkRebuild } from "../src/rebuild.js"
import { createDiagnostics } from "../src/diagnostics.js"

const system = `You are a context summarization assistant. Your task is to read a conversation between a user and an AI assistant, then produce a structured summary following the exact format specified.

Do NOT continue the conversation. Do NOT respond to any questions in the conversation. ONLY output the structured summary.`
const history = "<conversation>\nprivate transcript\n</conversation>\n\nThe messages above are a conversation to summarize. Create a structured context checkpoint summary."
const prefix = "# Conversation\nprivate transcript\n\n# Instructions\nThe messages above are earlier context from an ongoing conversation. Later messages are stored separately and do not need to be reconstructed."
const answer = "private summary " + "x".repeat(5000)
const model = { id:"test/pi/model", model:"chatgpt/gpt-6.3-astra", agentKind:"pi",
  efforts:["low","medium","high","xhigh"], defaultEffort:"xhigh", output:32000 }
const metadata = { profile:"test", sourceDeviceId:"source", accountKey:"test" }

async function ask({ options, route = model, text = history, instructions = system, effort = "xhigh",
  stream = false, tools, receipt = 4123, extra = [] } = {}) {
  let request
  const logs = []
  const backend = { metadata, authorize: async () => {}, catalog:async () => [route], close() {},
    async *stream(_, req) {
      request = req
      if (receipt !== null) yield {type:"account_usage",data:{usage:{inputTokens:2500,outputTokens:receipt}}}
      yield {type:"text",data:{text:answer}}
      yield {type:"done",data:{result:answer}}
    } }
  const plugin = createPlugin({ directory:"test" }, options, { createBackend:async () => backend,
    diagnosticLog: line => logs.push(JSON.parse(line.slice("[cindy-remote] ".length))) })
  const auth = await plugin.auth.methods[0].authorize()
  const {fetch} = await plugin.auth.loader(async () => ({type:"api", key:auth.key, metadata}))
  const res = await fetch("https://cindy-remote.invalid/v1/chat/completions", {
    method:"POST", headers:{"x-magpie-session":"private-session"},
    body:JSON.stringify({model:route.id,stream,reasoning_effort:effort,tools,
      messages:[{role:"system",content:instructions},...extra,{role:"user",content:text}]}) })
  const bytes = await res.text()
  assert.doesNotMatch(JSON.stringify(logs), /private|summarization assistant/)
  return {request, log:logs.at(-1), bytes, status:res.status}
}

for (const stream of [true,false]) test("Pi summary is isolated, measured and never cut short, stream=" + stream, async () => {
  const {request,log,bytes,status} = await ask({stream,route:{...model,context:272000}})
  assert.equal(log.local_rebuild_tokens,undefined)
  assert.doesNotMatch(bytes,/rebuild_tokens/)
  assert.equal(status,200)
  assert.equal(request.effort,"medium")
  assert.equal(request.sessionKey,undefined)
  assert.equal(request.prompt,history)
  assert.match(request.instructions,/1800 tokens/)
  assert.ok(bytes.includes(answer))
  assert.equal(log.pi_summary,true)
  assert.equal(log.summary_kind,"history")
  assert.equal(log.summary_effort,"medium")
  assert.equal(log.summary_target_tokens,1800)
  assert.equal(log.summary_output_tokens,4123)
  assert.equal(log.summary_over_target,true)
})

test("a split turn keeps its own instructions and smaller independent target",async () => {
  const result = await ask({text:prefix + "\n\nAdditional focus: preserve every ticket ID",receipt:640})
  assert.equal(result.log.summary_kind,"turn_prefix")
  assert.equal(result.log.summary_target_tokens,900)
  assert.equal(result.log.summary_over_target,false)
  assert.match(result.request.prompt,/preserve every ticket ID/)
  const tuned = await ask({text:prefix, options:{turnPrefixTargetTokens:700, summaryEffort:"low"}})
  assert.equal(tuned.request.effort,"low")
  assert.equal(tuned.log.summary_target_tokens,700)
})

test("explicit limits are validated against the selected route and never raise reasoning", async () => {
  const custom = await ask({options:{summaryEffort:"high",summaryTargetTokens:2300}})
  assert.equal(custom.request.effort,"high")
  assert.equal(custom.log.summary_target_tokens,2300)
  assert.equal((await ask({options:{summaryEffort:"inherit"}})).request.effort,"xhigh")
  assert.equal((await ask({effort:"low"})).request.effort,"low")
  assert.equal((await ask({route:{...model,efforts:["low","xhigh"]}})).request.effort,"low")
  assert.equal((await ask({route:{...model,efforts:["xhigh"]}})).request.effort,"xhigh")
  assert.equal((await ask({effort:"ultra"})).status,400)
  const disabled = await ask({route:{...model,canDisableThinking:true},effort:"none"})
  assert.equal(disabled.request.thinkingEnabled,false)
  assert.equal(disabled.request.effort,undefined)
  const invalid = await ask({options:{summaryTargetTokens:"private-command",summaryEffort:"private-command"},receipt:null})
  assert.equal(invalid.log.summary_target_tokens,1800)
  assert.equal(invalid.log.summary_output_tokens,undefined)
  assert.equal(invalid.log.summary_over_target,undefined)
  assert.equal((await ask({route:{...model,output:800}})).log.summary_target_tokens,800)
})

test("keep normal, tool, other-engine and multi-message turns outside the summary policy", async () => {
  for (const input of [{instructions:"ordinary",text:system}, {tools:[{type:"function",function:{name:"read"}}]},
    {route:{...model,agentKind:"codex"}}, {extra:[{role:"user",content:"older"}]}]) {
    const {request,log} = await ask(input)
    assert.equal(request.effort,"xhigh")
    assert.equal(request.instructions,input.instructions ?? system)
    assert.equal(log.pi_summary,undefined)
    assert.equal(log.summary_kind,undefined)
    if (!input.route) assert.ok(request.sessionKey)
  }
})

test("summary classification survives retry without accepting arbitrary strings or stale usage", () => {
  const diag = createDiagnostics({write:() => {}})
  diag.mark({summary_kind:"private", summary_effort:"private"})
  diag.beginAttempt(1, 4, "initial")
  diag.mark({pi_summary:true, summary_kind:"turn_prefix", summary_effort:"low",
    summary_target_tokens:700, summary_output_tokens:720, summary_over_target:true})
  diag.beginAttempt(2, 4, "reconnect")
  diag.mark({summary_kind:"private", summary_effort:"private",summary_target_tokens:-5})
  const row = diag.complete()
  assert.equal(row.summary_kind,"turn_prefix")
  assert.equal(row.summary_effort,"low")
  assert.equal(row.summary_target_tokens,700)
  assert.equal(row.summary_output_tokens,undefined)
  assert.equal(row.summary_over_target,undefined)
})

const count = text => countTokens(text, { disallowedSpecial:new Set() })
const size = req => count(req.instructions) + count(req.prompt)
const normalEnd = "\n</conversation>\n\nThe messages above are a conversation to summarize. Create a structured context checkpoint summary."
const updateEnd = "\n</conversation>\n\n<previous-summary>\nkeep this previous checkpoint\n</previous-summary>\n\n" +
  "The messages above are NEW conversation messages to incorporate into the existing summary provided in <previous-summary> tags."
const partialEnd = "\n\n# Instructions\nThe messages above are earlier context from an ongoing conversation. Later messages are stored separately."
const focus = "\n\nAdditional focus: keep outstanding work and approval limits"
const latest = "[User]: Keep my new request. Do not submit. |#|:copy 1\n\n[Assistant]: pending"
const shared = Array.from({length:85},(_,i) => "中文 🙂 output " + i + " <|endoftext|>\r\n").join("")
function conversation(log = shared) {
  return ["[User]: first", '[Assistant tool calls]: bash(command="read only")',
    "[Tool result]: first label\n" + log + "unique A", '[Assistant tool calls]: bash(command="read also")',
    "[Tool result]: second label\n" + log + "unique B", latest].join("\n\n")
}

function restoreSummary(prompt, start, end) {
  assert.ok(prompt.startsWith(start) && prompt.endsWith(end))
  const body = prompt.slice(start.length, -end.length)
  const [legend, ...parts] = body.split("\n")
  assert.doesNotMatch(legend, /continue this conversation/i)
  const refs = new Map()
  const restored = parts.join("\n")
    .replace(/(\|#\d*\|):begin (\d+)\n([\s\S]*?)\1:end \2\n/g, (_, tag, id, value) => {
      refs.set(tag + id, value)
      return value
    })
    .replace(/(\|#\d*\|):copy (\d+)\n/g, (match, tag, id) => refs.get(tag + id) ?? match)
  return legend.startsWith("[C]: means") ? restored.replaceAll("[C]: ", "[Assistant tool calls]: ").replaceAll("[T]: ", "[Tool result]: ") : restored
}

for (const [kind,start,tail] of [
  ["initial","<conversation>\n",normalEnd], ["update","<conversation>\n",updateEnd], ["turn prefix","# Conversation\n",partialEnd]
]) test("over-limit Pi " + kind + " keeps all serialized records and the instruction suffix",async()=>{
  const original = conversation(), end = tail + focus
  const {request} = await ask({text:start + original + end})
  assert.equal(request.transcript,undefined)
  assert.equal(request.sessionKey,undefined)
  const before = structuredClone(request), marks = {}
  const route = {...model,context:size(request)-586}
  const result = await checkRebuild(route,request,undefined,{mark:v=>Object.assign(marks,v)})
  assert.ok(result <= route.context)
  assert.equal(result,size(request))
  assert.equal(request.instructions,before.instructions)
  assert.equal(restoreSummary(request.prompt,start,end),original)
  assert.ok(request.prompt.includes(latest))
  assert.equal(marks.rebuild_saved_tokens,size(before)-result)
  assert.equal(marks.prompt_bytes,Buffer.byteLength(request.prompt))
  const once = structuredClone(request)
  assert.equal(await checkRebuild(route,request),result)
  assert.deepEqual(request,once)
})

test("many distinct Pi tool records can fit from shorter labels without omitting any result",async()=>{
  const original = Array.from({length:190},(_,i) => '[Assistant tool calls]: read(n=' + i + ')\n\n[Tool result]: unique ' + i).join("\n\n")
  const start = "<conversation>\n"
  const {request} = await ask({text:start+original+normalEnd})
  const route = {...model,context:size(request)-586}
  assert.ok(await checkRebuild(route,request) <= route.context)
  assert.equal(restoreSummary(request.prompt,start,normalEnd),original)
})

test("in-window, unrecognized, parked and irreducible prompts are never rewritten",async()=>{
  const text = "<conversation>\n"+conversation()+normalEnd
  const {request} = await ask({text}), before = structuredClone(request)
  await checkRebuild({...model,context:Math.floor(size(request)*10/9)+1},request)
  await checkRebuild({...model,context:1},request,{state:{}})
  assert.deepEqual(request,before)
  for (const [input,limit] of [[request,1],[(await ask({text,instructions:"ordinary"})).request,0],
      [(await ask({text:text.replace(normalEnd,"\n</conversation>\n\nunknown")})).request,0],
      [(await ask({text:text.replace(normalEnd,"")})).request,0],
      [(await ask({text:"<conversation>\n[User]: "+shared+shared+normalEnd})).request,0]]) {
    const original = structuredClone(input)
    await assert.rejects(checkRebuild({...model,context:limit||size(input)-10},input),
      {code:"context_length_exceeded",status:400})
    assert.deepEqual(input,original)
  }
})

test("collision with a literal short label still permits exact inline copies", async () => {
  const start = "<conversation>\n"
  const body = ["[User]: [C]: keep literal [T]: and |#|:copy 1",
    "[Tool result]: left: "+shared.replaceAll("\r\n"," ")+" X",
    "[Tool result]: right: "+shared.replaceAll("\r\n"," ")+" Y",
    latest].join("\n\n")
  const suffix = updateEnd + focus + "\n\n[Tool result]: " + shared
  const {request} = await ask({text:start+body+suffix})
  const route = {...model,context:size(request)-586}
  assert.ok(await checkRebuild(route, request) <= route.context)
  assert.equal(restoreSummary(request.prompt,start,suffix),body)
})

test("a 272586 token checkpoint fits a 272000 token route with no lost records",async()=>{
  const start = "<conversation>\n"
  const records = Array.from({length:300},(_,i) => "[Assistant tool calls]: read(n=" + i +
    ")\n\n[Tool result]: unique " + i + " item".repeat(870) + " end " + i).join("\n\n")
  const body = records + "\n\n" + latest
  const {request} = await ask({text:start+body+normalEnd})
  const original = body + " more".repeat(272586-size(request))
  request.prompt = start+original+normalEnd
  assert.equal(size(request),272586)
  const route = {...model,context:272000}
  const result = await checkRebuild(route,request)
  assert.ok(result <= route.context)
  assert.equal(result,size(request))
  assert.equal(restoreSummary(request.prompt,start,normalEnd),original)
})

test("a prior checkpoint and Pi's unfinished turn both keep the instruction suffix in every segment", async () => {
  for (const [kind, start, tail] of [["history","<conversation>\n",updateEnd], ["turn_prefix","# Conversation\n",partialEnd]]) {
    const body = Array.from({length:30},(_,i)=>"[User]: 中文 🙂 " + i + " tag" + " abc".repeat(780)).join("\n\n")
    const {request} = await ask({text:start + body + tail + focus})
    await checkRebuild({...model, context:12000},request)
    assert.equal(request.piSummary,kind)
    const plan = request.summaryPlan
    assert.ok(plan.length > 1 && plan.length <= 8)
    let restored = ""
    for (let i=0;i<plan.length;i++) {
      const {prompt, tokens} = plan.prepare(i, i ? "prior" : "")
      assert.ok(prompt.startsWith(start) && prompt.endsWith(tail + focus))
      assert.equal(tokens,count(request.instructions)+count(prompt))
      assert.ok(tokens < 12000)
      restored += prompt.slice(prompt.indexOf("[User]:"),-tail.length-focus.length)
    }
    assert.equal(restored,body)
    assert.throws(()=>plan.prepare(1," abc".repeat(20000)),{code:"context_length_exceeded"})
  }
})

test("an excessive part count, unrecognized envelope or ordinary user text fails before inference",async()=>{
  const body = "[User]: " + " abc".repeat(89000)
  for (const [text, instructions] of [["<conversation>\n"+body+normalEnd,system],["<conversation>\n"+body+"\n</conversation>\n\nunknown",system],
    ["<conversation>\n"+body+normalEnd,"ordinary"]]) {
    const {request} = await ask({text,instructions})
    await assert.rejects(checkRebuild({...model,context:12000},request),{code:"context_length_exceeded"})
    assert.equal(request.summaryPlan,undefined)
  }
})

test("Pi summary below the hard window still reserves space for the checkpoint at every step",async()=>{
  const start="<conversation>\n", first="[User]: preserve 中文 🙂 marker"
  const {request}=await ask({text:start+first+normalEnd})
  const body=first+" more".repeat(263648-size(request))
  request.prompt=start+body+normalEnd
  assert.equal(size(request),263648)
  await checkRebuild({...model,context:272000},request)
  const plan=request.summaryPlan
  assert.ok(plan.length>=2 && plan.length<=8)
  let restored=""
  for (let n=0;n<plan.length;n++) {
    const prior=n ? "prior".repeat(3000) : ""
    const {prompt,tokens}=plan.prepare(n,prior)
    assert.equal(tokens,count(request.instructions)+count(prompt))
    assert.ok(tokens<244800)
    assert.ok(prompt.endsWith(normalEnd))
    if (n) assert.ok(prompt.includes(JSON.stringify(prior)))
    const marker=n ? JSON.stringify(prior)+"\n\n" : "completed actions.\n"
    restored+=prompt.slice(prompt.indexOf(marker)+marker.length,-normalEnd.length)
  }
  assert.equal(restored===body,true)
  assert.throws(()=>plan.prepare(1," x".repeat(130000)),{code:"context_length_exceeded"})
})

test("only the exact Pi Magpie text-mode suffix is allowed on the summary system prompt",async()=>{
  const wrapped=system+"\nThis model is in text mode. Local tool execution is unavailable for this request."
  const {request}=await ask({instructions:wrapped})
  assert.equal(request.piSummary,"history")
  assert.ok(request.instructions.startsWith(wrapped))
  assert.equal(request.sessionKey,undefined)
  for (const instructions of [wrapped+" extra",system+"\nother text",wrapped+"\n"+wrapped]) {
    const ordinary=await ask({instructions})
    assert.equal(ordinary.request.piSummary,undefined)
    assert.ok(ordinary.request.sessionKey)
  }
})
