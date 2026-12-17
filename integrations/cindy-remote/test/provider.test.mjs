import test from "node:test"
import assert from "node:assert/strict"
import { createPlugin, PROVIDER } from "../src/plugin.js"
import { readChat, chatResponse } from "../src/chat.js"

const route = { id: "fixture-owner/pi/test", legacyId: "fixture-share/chatgpt/test", model: "chatgpt/test", shareId: "fixture-share", name: "Fixture text model", context: 32000, output: 1000 }
const metadata = { profile: "fixture-profile", sourceDeviceId: "fixture-source", accountKey: "fixture-account" }
function fixture(t, events) {
  let authorizations = 0, catalogs = 0, requests = 0, closed = 0, current
  const backend = { metadata, authorize: async () => { authorizations++ }, catalog: async () => { catalogs++; return [route] },
    async *stream(given, request, signal) {
      requests++
      assert.equal(given, route)
      assert.equal(signal.aborted, false)
      current = request
      if (events) yield* events(signal)
      else {
        yield { type: "text", data: { text: "中文🙂" } }
        yield { type: "text", data: { text: "中文🙂 OK", isFullText: true } }
        yield { type: "done", data: { result: "中文🙂 OK" } }
      }
    }, close: () => { closed++ } }
  const plugin = createPlugin({ directory: "fixture-magpie" }, { share: "yan" }, { createBackend: async () => backend })
  let auth
  const login = async () => { const result = await plugin.auth.methods[0].authorize(); auth = { type: "api", key: result.key, metadata: result.metadata }; return result }
  const fetcher = async () => (await plugin.auth.loader(async () => auth)).fetch
  const ask = async (body = {}, url = "https://cindy-remote.invalid/v1/chat/completions") => (await fetcher())(url, {
    method: "POST", body: JSON.stringify({ model: route.id, messages: [{ role: "user", content: "hello" }], ...body }),
  })
  return { plugin, login, ask, backend, get auth() { return auth }, get current() { return current }, get requests() { return requests },
    get authorizations() { return authorizations }, get catalogs() { return catalogs }, get closed() { return closed } }
}

test("native plugin asks for explicit keyless adoption and keeps only a profile/account marker", async t => {
  const f = fixture(t)
  assert.deepEqual(await f.plugin.provider.models({}), {})
  assert.equal(f.authorizations, 0)
  assert.equal(f.plugin.auth.provider, PROVIDER)
  assert.equal(f.plugin.auth.methods[0].keyless, true)
  const adopted = await f.login()
  assert.equal(adopted.type, "success")
  assert.deepEqual(adopted.metadata, metadata)
  assert.equal("refreshToken" in adopted, false)
  assert.equal("accessToken" in adopted, false)
  const models = await f.plugin.provider.models({}, { auth: f.auth })
  assert.equal(models[route.id].api.npm, "@ai-sdk/openai-compatible")
  assert.equal(models[route.id].capabilities.toolcall, true)
  assert.equal(models[route.id].reasoning, false)
  assert.equal(models[route.id].limit.context, 32000)
});

test("native plugin answers a nonstream Chat request with real text and no invented usage", async t => {
  const f = fixture(t)
  await f.login()
  const res = await f.ask({ messages: [{ role: "system", content: "be brief" }, { role: "user", content: "hello" }] })
  assert.equal(res.status, 200)
  const reply = await res.json()
  assert.equal(reply.object, "chat.completion")
  assert.equal(reply.choices[0].message.content, "中文🙂 OK")
  assert.equal(reply.choices[0].finish_reason, "stop")
  assert.equal(reply.model, route.id)
  assert.equal("usage" in reply, false)
  assert.deepEqual(f.current, { prompt: "hello", instructions: "be brief" })
  assert.equal(f.requests, 1)
});

test("only readable IDs are listed, while a known legacy share route still reaches the same authorized model", async t => {
  const f = fixture(t)
  await f.login()
  const rows = await f.plugin.provider.models({}, { auth: f.auth })
  assert.ok(rows[route.id])
  assert.equal(rows[route.legacyId], undefined)
  const response = await f.ask({ model: route.legacyId })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).choices[0].message.content, "中文🙂 OK")
  assert.equal(f.requests, 1)
  const denied = await f.ask({ model: "another-share/chatgpt/test" })
  assert.equal(denied.status, 404)
  assert.equal(f.requests, 1)
})

test("streaming handles deltas, cumulative text, a final suffix and a single stop", async t => {
  const f = fixture(t, async function* () {
    yield { type: "text", data: { text: "A" } }
    yield { type: "text", data: { text: "AB", isFullText: true } }
    yield { type: "done", data: { result: "ABC" } }
  })
  await f.login()
  const res = await f.ask({ stream: true })
  assert.match(res.headers.get("content-type"), /text\/event-stream/)
  const lines = (await res.text()).split("\n").filter(l => l.startsWith("data: ")).map(l => l.slice(6))
  assert.equal(lines.filter(l => l === "[DONE]").length, 1)
  const chunks = lines.filter(l => l !== "[DONE]").map(l => JSON.parse(l))
  assert.equal(chunks.map(c => c.choices[0].delta.content || "").join(""), "ABC")
  assert.equal(chunks.filter(c => c.choices[0].finish_reason === "stop").length, 1)
});

test("invalid tools, images, orphan tool results, structured output and invalid input fail before any model call", async t => {
  const f = fixture(t)
  await f.login()
  for (const body of [
    { tools: [{ type: "function", function: { name: "../read" } }] },
    { messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://invalid/image" } }] }] },
    { messages: [{ role: "tool", content: "private result", tool_call_id: "call-1" }] },
    { messages: [{ role: "assistant", content: "prefill" }] },
    { response_format: { type: "json_schema" } },
    { messages: [] },
  ]) assert.equal((await f.ask(body)).status, 400)
  assert.equal(f.requests, 0)
  assert.equal((await f.ask({}, "https://cindy-remote.invalid/v1/responses")).status, 404)
});

test("unsigned-in clients and unknown models cannot dispatch a remote turn", async t => {
  const f = fixture(t)
  assert.equal((await f.ask()).status, 401)
  assert.equal(f.authorizations, 0)
  await f.login()
  assert.equal((await f.ask({ model: "not-authorized" })).status, 404)
  assert.equal(f.requests, 0)
});

test("incomplete and failed remote calls report failure once and redact upstream details", async t => {
  for (const events of [
    async function* () { yield { type: "text", data: { text: "partial" } } },
    async function* () { throw new Error("secret-upstream-detail") },
  ]) {
    const f = fixture(t, events)
    await f.login()
    const res = await f.ask()
    assert.equal(res.status, 409)
    assert.equal((await res.text()).includes("secret-upstream-detail"), false)
    assert.equal(f.requests, 1)
  }
});

test("a stream failure after text has no successful terminal event and does not replay", async t => {
  const f = fixture(t, async function* () {
    yield { type: "text", data: { text: "already emitted" } }
    throw new Error("secret detail")
  })
  await f.login()
  const res = await f.ask({ stream: true })
  const text = await res.text()
  assert.match(text, /remote_turn_incomplete/)
  assert.equal(text.includes("[DONE]"), false)
  assert.equal(text.includes("secret detail"), false)
  assert.equal(f.requests, 1)
});

test("cancelling a streaming reader aborts and releases the remote iterator", async () => {
  let aborted = false, released = false
  const backend = { async *stream(_route, _request, signal) {
    try {
      yield { type: "text", data: { text: "one" } }
      await new Promise(resolve => signal.addEventListener("abort", () => { aborted = true; resolve() }, { once: true }))
    } finally { released = true }
  } }
  const response = await chatResponse({ model: route.id, messages: [{ role: "user", content: "hello" }], stream: true }, route, backend)
  const reader = response.body.getReader()
  await reader.read()
  await reader.read()
  await reader.cancel()
  assert.equal(aborted, true)
  assert.equal(released, true)
});

test("multi-turn text preserves roles and keeps system instructions separate", () => {
  const parsed = readChat({ messages: [
    { role: "system", content: "instruction" },
    { role: "user", content: "first" }, { role: "assistant", content: "answer" },
    { role: "user", content: [{ type: "text", text: "second" }] },
  ] })
  assert.equal(parsed.instructions, "instruction")
  assert.ok(parsed.prompt.includes(JSON.stringify([{ role: "user", text: "first" }, { role: "assistant", text: "answer" }, { role: "user", text: "second" }])))
});
