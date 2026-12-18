import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { modelCatalog, gatewayURL, fetchCatalog } from "../src/catalog.js"
import { createMagpieProvider } from "../src/provider.js"
import { readJSON } from "../src/storage.js"

test("only Cindy Remote receives a valid explicit Pi session on either stream path", () => {
  const capture = (_, __, options) => ({ headers: options.headers })
  const { provider } = createMagpieProvider({ streams: { stream: capture, streamSimple: capture }, readCredential: () => undefined })
  const model = { id: "cindy-remote/yan/pi/gpt-6.3-astra" }
  const context = { messages: [] }
  for (const method of ["stream", "streamSimple"]) {
    const options = { sessionId: "session-a", headers: { "x-other": "keep" } }
    assert.deepEqual(provider[method](model, context, options).headers, { "x-other": "keep", "X-Magpie-Session": "session-a" })
    assert.deepEqual(options.headers, { "x-other": "keep" })
    const explicit = { "x-MAGPIE-session": "chosen" }
    assert.deepEqual(provider[method](model, context, { ...options, headers: explicit }).headers, explicit)
    assert.deepEqual(provider[method]({ ...model, headers: explicit }, context, options).headers, options.headers)
    assert.deepEqual(provider[method]({ id: "other/model" }, context, options).headers, options.headers)
    for (const sessionId of [undefined, "", "bad\r\nheader", "a".repeat(257)]) {
      assert.equal(provider[method](model, context, { sessionId }).headers, undefined)
    }
  }
})

test("only a tool request missing an explicit identity uses the active Pi turn, and profile hides the id", () => {
  const capture = (_, __, options) => ({ headers: options.headers })
  const logs = []
  const model = { id: "cindy-remote/yan/pi/gpt-6.3-astra" }
  let current = "private-turn-id"
  const { provider } = createMagpieProvider({ streams: { streamSimple: capture }, profileLog: row => logs.push(row),
    getTurnSessionId: id => id === model.id ? current : undefined })
  const call = (options, tools = [{}], target = model) => provider.streamSimple(target, { messages: [], tools }, options).headers
  assert.equal(call(undefined)["X-Magpie-Session"], current)
  assert.equal(logs.at(-1).session_source, "turn")
  assert.equal(call({ sessionId: "different" })["X-Magpie-Session"], "different")
  assert.equal(call({ sessionId: "bad\r\n" }), undefined)
  assert.equal(call({}, []), undefined)
  assert.equal(call({}, [{}], { id: "cindy-remote/other" }), undefined)
  current = undefined
  assert.equal(call({}), undefined)
  assert.equal(logs.at(-1).session_source, "missing")
  assert.doesNotMatch(JSON.stringify(logs), /private-turn-id|different/)
})

const source = () => ({ data: [
  { id: "supplier/sol", display_name: "Supplier · Sol", context_window: 500000, max_output_tokens: 128000, reasoning: false, tool_call: false, modalities: { input: ["text"], output: ["text"] } },
  { id: "supplier/astra", display_name: "Supplier · Astra", context_window: 272000, max_output_tokens: 128000, reasoning: true, supported_reasoning_levels: [{ effort: "low" }, { effort: "high" }, { effort: "xhigh" }], tool_call: true, modalities: { input: ["text", "image"], output: ["text"] }, pricing: { prompt: "0.000002", completion: "0.00001" } },
] })
function setup({ fetch } = {}) {
  let credential, catalog = source(), request, cache
  const notices = []
  const api = createMagpieProvider({ readCredential: () => credential,
    saveCache: async value => { cache = value }, streams: { stream: (_m, c) => c, streamSimple: (_m, c) => c },
    normalizeContext: c => c, getCurrentSystemPrompt: () => "system",
    fetch: fetch || (async (url, init) => { request = { url, init }; return Response.json(catalog) }),
  })
  const login = async (url = "", key = "") => {
    credential = await api.provider.auth.apiKey.login({ signal: new AbortController().signal,
      prompt: async prompt => prompt.type === "text" ? url : prompt.type === "secret" ? key : prompt.options.some(o => o.id === "current") ? (url ? "custom" : "current") : (key ? "custom" : "default"), notify: e => notices.push(e) })
    return credential
  }
  return { api, login, notices, get request() { return request }, get cache() { return cache },
    get credential() { return credential }, set credential(value) { credential = value }, set catalog(value) { catalog = value } }
}

test("catalog discovers every chat model with names, limits, image, tools and reasoning metadata", () => {
  const all = source(); all.data.push({ id: "other/new-model", name: "New model" })
  const { models } = modelCatalog(all, gatewayURL())
  assert.equal(models.length, 3)
  assert.deepEqual(models.map(m => m.id), ["supplier/sol", "supplier/astra", "other/new-model"])
  assert.equal(models[0].magpie.tools, false)
  assert.equal(models[0].contextWindow, 500000)
  assert.deepEqual(models[1].input, ["text", "image"])
  assert.equal(models[1].thinkingLevelMap.xhigh, "xhigh")
  assert.equal(models[1].thinkingLevelMap.max, null)
  assert.equal(models[1].cost.input, 2)
  assert.equal(models[1].cost.output, 10)
})

test("login validates the gateway and populates all models without models.json edits", async () => {
  const f = setup()
  assert.equal(f.api.provider.getModels().length, 0)
  const credential = await f.login()
  assert.deepEqual(credential, { type: "api_key", key: "magpie", env: { MAGPIE_BASE_URL: "http://127.0.0.1:3426/v1" } })
  assert.equal(f.api.provider.getModels().length, 2)
  assert.match(f.notices[0].message, /2 个聊天模型/)
  assert.equal(f.request.init.headers.Authorization, "Bearer magpie")
  assert.equal(f.request.init.redirect, "error")
  assert.equal(JSON.stringify(f.cache).includes('"key"'), false)
})

test("reasoning levels accept Magpie objects and flat names, preserving the remote off capability", () => {
  const row = { id: "remote/sol", owned_by: "cindy-remote", reasoning: true, tool_call: false,
    supported_reasoning_levels: ["low", "medium", "high", "xhigh", "max", "ultra"].map(effort => ({ effort })) }
  const mapped = modelCatalog({ data: [row] }, gatewayURL()).models[0]
  assert.deepEqual(mapped.thinkingLevelMap, { minimal: null, low: "low", medium: "medium", high: "high", xhigh: "xhigh", max: "max", off: null })
  assert.equal(mapped.compat.supportsReasoningEffort, true)
  assert.equal(mapped.magpie.tools, false)
  assert.ok(mapped.magpie.reasoningLevels.includes("ultra"))
  const toggle = modelCatalog({ data: [{ ...row, supported_reasoning_levels: [], reasoning_levels: ["none", "low", "high"] }] }, gatewayURL()).models[0]
  assert.equal(toggle.thinkingLevelMap.off, "none")
  assert.equal(toggle.thinkingLevelMap.high, "high")
  const other = modelCatalog({ data: [{ ...row, owned_by: "ordinary-api" }] }, gatewayURL()).models[0]
  assert.equal(other.thinkingLevelMap.off, undefined)
})

test("refresh adds/removes gateway models and offline failures retain the last successful catalog", async () => {
  const f = setup()
  await f.login()
  f.catalog = { data: [{ id: "third/model", name: "Third" }] }
  await f.api.refresh({ force: true })
  assert.deepEqual(f.api.provider.getModels().map(m => m.id), ["third/model"])
  f.catalog = { invalid: true }
  await assert.rejects(f.api.refresh({ force: true }), /格式无效/)
  assert.deepEqual(f.api.provider.getModels().map(m => m.id), ["third/model"])
  f.credential = undefined
  assert.equal(f.api.status().modelCount, 0)
  assert.equal(f.api.provider.filterModels(f.api.provider.getModels(), undefined).length, 0)
})

test("a failed or rejected login does not save a credential or publish a model list", async () => {
  const f = setup({ fetch: async () => Response.json({ error: "private-key-marker" }, { status: 401 }) })
  await assert.rejects(f.login(), error => /重新 \/login/.test(error.message) && !error.message.includes("private-key-marker"))
  assert.equal(f.credential, undefined)
  assert.equal(f.api.provider.getModels().length, 0)
})

test("a generation-rejected refresh does not overwrite the models already visible", async () => {
  const f = setup(); await f.login()
  f.catalog = { data: [{ id: "late/result" }] }
  await f.api.provider.refreshModels({ credential: f.credential, allowNetwork: true, force: true,
    signal: new AbortController().signal, publish: async () => false })
  assert.equal(f.api.provider.getModels().length, 2)
})

test("text models omit tool declarations automatically while tool models keep native tools", async () => {
  const f = setup(); await f.login()
  const [plain, tools] = f.api.provider.getModels()
  const context = { messages: [{ role: "system", content: "system", toolsAdded: [{ name: "read" }] },
    { role: "assistant", content: [{ type: "toolCall", name: "read", arguments: { path: "fixture" } }] },
    { role: "toolResult", toolName: "read", content: [{ type: "text", text: "file content" }] }] }
  const textRequest = f.api.provider.streamSimple(plain, context)
  assert.deepEqual(textRequest.tools, [])
  assert.match(textRequest.messages[1].content[0].text, /file content/)
  assert.equal(f.api.provider.streamSimple(tools, context), context)
})

test("gateway URLs reject embedded secrets and remote cleartext; errors do not echo values", async t => {
  for (const url of ["http://remote.invalid/v1", "https://key-secret@host/v1", "https://host/v1?key=secret", "https://host/v1#secret"]) {
    assert.throws(() => gatewayURL(url), error => !error.message.includes("key-secret") && !error.message.includes("?key="))
  }
  const dir = await mkdtemp(join(tmpdir(), "pi-magpie-config-"))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, "magpie.json")
  await writeFile(file, "{ private-key-marker not JSON")
  await assert.rejects(readJSON(file), error => !error.message.includes("private-key-marker"))
})

test("catalog cancellation and changing keys never exposes a previous key's cached models", async () => {
  const signal = AbortSignal.abort()
  let called = false
  await assert.rejects(fetchCatalog(gatewayURL(), "fixture", { signal, fetch: async () => { called = true } }))
  assert.equal(called, false)
  const f = setup(); await f.login()
  f.credential = { ...f.credential, key: "different-key" }
  assert.equal(f.api.provider.filterModels(f.api.provider.getModels(), f.credential).length, 0)
})

test("login's authoritative credential exposes the new catalog before a disk write settles", async () => {
  const f = setup()
  await f.login()
  const signedIn = f.credential
  f.credential = undefined // Simulate the native runtime's pending auth.json flush.
  assert.equal(f.api.provider.filterModels(f.api.provider.getModels(), signedIn).length, 2)
  assert.equal(f.api.provider.filterModels(f.api.provider.getModels(), undefined).length, 0)
})

test("environment-only credentials bind catalog and requests to the same gateway", async () => {
  const f = setup()
  const resolved = await f.api.provider.auth.apiKey.resolve({ ctx: { env: async key => ({
    PI_MAGPIE_API_KEY: "fixture-env-key", PI_MAGPIE_BASE_URL: "https://gateway.invalid/custom/v1",
  })[key] } })
  assert.deepEqual(resolved.auth, { apiKey: "fixture-env-key", baseUrl: "https://gateway.invalid/custom/v1" })
})
