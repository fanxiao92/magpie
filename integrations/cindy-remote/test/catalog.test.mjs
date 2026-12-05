import test from "node:test"
import assert from "node:assert/strict"
import { sharedModels } from "../src/catalog.js"
import { askCindyShare } from "../src/core/cindy-agent.js"

const share = { shareId: "fixture-share", providerId: "openai", providerLabel: "OpenAI group", owner: { displayName: "fixture-owner" } }
const model = (id, extra = {}) => ({ id, name: id, contextWindow: 272000, maxOutput: 128000, ...extra })
const capsFor = kind => ({ version: 1, agents: [{ kind, available: true }], virtualWorkspace: true, localApplication: true, maxRuns: 1, uploadChunkBytes: 524288, maxPayloadBytes: 67108864 })
const catalog = { providers: [{ id: "openai", models: {
  pi: [model("chatgpt/gpt-current")],
  codex: [model("gpt-current"), model("gpt-previous"), model("gpt-luna", { defaultEnabled: false }), model("disabled", { disabled: true })],
  "claude-code": [model("claude-chat"), model("image", { mode: "image_generation" })],
} }] }

test("merge engine catalogs, keep native routes and prefer Pi for duplicate ChatGPT models", () => {
  const rows = sharedModels(catalog, share)
  assert.deepEqual(rows.map(m => [m.agentKind, m.model]), [["pi", "chatgpt/gpt-current"], ["codex", "gpt-previous"], ["codex", "gpt-luna"], ["claude-code", "claude-chat"]])
  assert.equal(rows[0].id, "fixture-share/chatgpt/gpt-current")
  assert.equal(rows[1].id, "fixture-share/codex/gpt-previous")
  assert.equal(rows[1].context, 272000)
  assert.equal(rows[1].output, 128000)
  assert.equal(sharedModels(catalog, { ...share, providerId: "unshared" }).length, 0)
  assert.deepEqual(sharedModels(catalog, share, ["codex"]).map(m => m.model), ["gpt-current", "gpt-previous", "gpt-luna"])
})

test("a catalog row with missing limits is retained with conservative limits", () => {
  const rows = sharedModels({ providers: [{ id: "openai", models: { codex: [{ id: "unknown-limits" }] } }] }, share)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].context, 32768)
  assert.equal(rows[0].output, 4096)
})

for (const agentKind of ["pi", "codex", "claude-code"]) test(`remote turn opens the selected ${agentKind} engine and keeps tools disabled`, async () => {
  const operations = []
  let opened, sent, polled = 0
  const connection = { invoke: async (_channel, [op], timeoutMs) => {
    operations.push(op)
    if (op.op === "open") assert.equal(timeoutMs, 90000)
    if (op.op === "poll") assert.equal(timeoutMs, 60000)
    if (op.op === "caps") return capsFor(agentKind)
    if (op.op === "open") { opened = op; return {} }
    if (op.op === "call" && op.method === "send") { sent = op; return {} }
    if (op.op === "poll") {
      const items = polled++ === 0 ? [{ t: "started", handle: {} }] : [
        { t: "event", event: { type: "text", data: { text: "fixture complete" } } },
        { t: "event", event: { type: "done", data: { result: "fixture complete" } } },
        { t: "result", callId: sent.callId, ok: true, result: { json: null } },
      ]
      const data = Buffer.from(items.map(i => JSON.stringify(i) + "\n").join(""))
      const from = op.runs[0].cursor
      return { runs: [{ runId: opened.runId, from, cursor: from + data.length, data: data.toString("base64") }] }
    }
    return {}
  } }
  const events = []
  for await (const event of askCindyShare(connection, { providerId: "openai", model: "fixture-model", prompt: "hello", agentKind })) events.push(event)
  assert.equal(opened.agentKind, agentKind)
  assert.equal(opened.payload.json.options.model, "fixture-model")
  assert.equal(opened.payload.json.options.localApplication.hostToolsOnly, true)
  assert.equal(sent.payload.json[1].toolsDisabled, true)
  assert.ok(events.some(e => e.type === "done"))
  assert.equal(operations.at(-1).op, "close")
})

test("an unavailable engine fails before opening a run", async () => {
  let calls = 0
  const c = { invoke: async () => { calls++; return capsFor("pi") } }
  await assert.rejects(async () => { for await (const _ of askCindyShare(c, { model: "fixture", prompt: "hello", agentKind: "codex" })) {} }, /selected isolated agent engine/)
  assert.equal(calls, 1)
})
