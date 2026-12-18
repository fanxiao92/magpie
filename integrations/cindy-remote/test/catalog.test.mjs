import test from "node:test"
import assert from "node:assert/strict"
import { sharedModels, shareRouteAliases, thinkingForModel } from "../src/catalog.js"
import { askCindyShare } from "../src/core/cindy-agent.js"

const share = { shareId: "fixture-share", providerId: "openai", providerLabel: "OpenAI group", owner: { displayName: "fixture-owner" } }
const model = (id, extra = {}) => ({ id, name: id, contextWindow: 272000, maxOutput: 128000, ...extra })
const capsFor = kind => ({ version: 1, agents: [{ kind, available: true }], virtualWorkspace: true, localApplication: true, maxRuns: 1, uploadChunkBytes: 524288, maxPayloadBytes: 67108864 })
const catalog = { providers: [{ id: "openai", models: {
  pi: [model("chatgpt/gpt-current")],
  codex: [model("gpt-current"), model("gpt-previous"), model("gpt-luna", { defaultEnabled: false }), model("disabled", { disabled: true })],
  "claude-code": [model("claude-chat"), model("image", { mode: "image_generation" })],
} }] }

test("merge engine catalogs, keep native routes and keep each engine for duplicate ChatGPT models", () => {
  const rows = sharedModels(catalog, share)
  assert.deepEqual(rows.map(m => [m.agentKind, m.model]), [["pi", "chatgpt/gpt-current"], ["codex", "gpt-current"], ["codex", "gpt-previous"], ["codex", "gpt-luna"], ["claude-code", "claude-chat"]])
  assert.ok(rows[0].name.includes("[Pi]"))
  assert.ok(rows[1].name.includes("[Codex]"))
  assert.ok(!rows[2].name.includes("[Codex]"))
  assert.equal(rows[0].id, "fixture-owner/pi/gpt-current")
  assert.equal(rows[1].id, "fixture-owner/codex/gpt-current")
  assert.equal(rows[1].legacyId, "fixture-share/codex/gpt-current")
  assert.equal(rows[2].id, "fixture-owner/codex/gpt-previous")
  assert.equal(rows[0].legacyId, "fixture-share/chatgpt/gpt-current")
  assert.equal(rows[2].legacyId, "fixture-share/codex/gpt-previous")
  assert.equal(rows[2].context, 272000)
  assert.equal(rows[2].output, 128000)
  assert.equal(sharedModels(catalog, { ...share, providerId: "unshared" }).length, 0)
  assert.deepEqual(sharedModels(catalog, share, ["codex"]).map(m => m.model), ["gpt-current", "gpt-previous", "gpt-luna"])
})

test("public model IDs use the owner and engine while private share identity remains available", () => {
  const given = { ...share, shareId: "fixture-private-share-id", owner: { displayName: "Yan" } }
  const rows = sharedModels(catalog, given)
  assert.equal(rows[2].id, "yan/codex/gpt-previous")
  assert.ok(rows.every(row => !row.id.includes(given.shareId)))
  assert.ok(rows.every(row => row.shareId === given.shareId && row.legacyId.startsWith(given.shareId + "/")))
  assert.deepEqual(sharedModels(catalog, { ...given, shareId: "replacement-private-id" }).map(row => row.id), rows.map(row => row.id))
})

test("multiple providers from one owner get distinct readable aliases independent of ordering", () => {
  const first = { ...share, shareId: "first-share", owner: { displayName: "Yan" }, providerLabel: "OpenAI" }
  const second = { ...first, shareId: "second-share", providerLabel: "Anthropic" }
  const aliases = shareRouteAliases([first, second])
  assert.equal(aliases.get(first.shareId), "yan/openai")
  assert.equal(aliases.get(second.shareId), "yan/anthropic")
  assert.equal(shareRouteAliases([second, first]).get(first.shareId), aliases.get(first.shareId))
  assert.equal(sharedModels(catalog, first, undefined, aliases.get(first.shareId))[2].id, "yan/openai/codex/gpt-previous")
  assert.throws(() => shareRouteAliases([first, { ...first, shareId: "duplicate-provider" }]), /names collide/)
})

test("owner aliases remove path separators and retain non-Latin names", () => {
  const given = { ...share, owner: { displayName: "../Yan / Test\\Name" } }
  assert.equal(shareRouteAliases([given]).get(given.shareId), "yan-test-name")
  assert.equal(shareRouteAliases([{ ...share, owner: { displayName: "远程伙伴" } }]).get(share.shareId), "远程伙伴")
  assert.equal(shareRouteAliases([{ ...share, owner: undefined }]).get(share.shareId), "shared")
})

test("a catalog row with missing limits is retained with conservative limits", () => {
  const rows = sharedModels({ providers: [{ id: "openai", models: { codex: [{ id: "unknown-limits" }] } }] }, share)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].context, 32768)
  assert.equal(rows[0].output, 4096)
})

test("thinking levels and defaults come from the selected engine, separately from tools", () => {
  const value = { providers: [{ id: "openai", models: {
    pi: [model("chatgpt/gpt-current", { efforts: ["low", "high", "max"], defaultEffort: "high" })],
    codex: [model("gpt-current", { efforts: ["low", "ultra"] }), model("gpt-previous", { efforts: ["low", "medium", "high", "xhigh", "max", "ultra"], defaultEffort: "medium", reasoningRequired: true, thinkingToggle: true })],
  } }] }
  const rows = sharedModels(value, share)
  assert.deepEqual(rows[0].efforts, ["low", "high", "max"])
  assert.equal(rows[0].defaultEffort, "high")
  assert.deepEqual(rows[2].efforts, ["low", "medium", "high", "xhigh", "max", "ultra"])
  assert.deepEqual(thinkingForModel(rows[2]), { effort: "medium", thinkingEnabled: true })
  assert.deepEqual(thinkingForModel(rows[2], "high"), { effort: "high", thinkingEnabled: true })
  assert.throws(() => thinkingForModel(rows[2], "none"), error => error.status === 400)
  assert.throws(() => thinkingForModel(rows[0], "ultra"), error => error.code === "unsupported_reasoning_effort")
  assert.deepEqual(thinkingForModel({ ...rows[0], canDisableThinking: true }, "none"), { thinkingEnabled: false })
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
  for await (const event of askCindyShare(connection, { providerId: "openai", model: "fixture-model", prompt: "hello", agentKind, effort: "high", thinkingEnabled: true })) events.push(event)
  assert.equal(opened.agentKind, agentKind)
  assert.equal(opened.payload.json.options.model, "fixture-model")
  assert.equal(opened.payload.json.options.effort, "high")
  assert.equal(opened.payload.json.options.thinkingEnabled, true)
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
