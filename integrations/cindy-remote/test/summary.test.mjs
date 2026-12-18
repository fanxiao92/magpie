import test from "node:test"
import assert from "node:assert/strict"
import { createPlugin } from "../src/plugin.js"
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
  const {request,log,bytes,status} = await ask({stream})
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
