import test from "node:test"
import assert from "node:assert/strict"
import { createPlugin } from "../src/plugin.js"

const route = { id: "fixture-share/codex/gpt-sol", model: "gpt-sol", agentKind: "codex", name: "Thinking fixture", context: 272000, output: 128000,
  efforts: ["low", "medium", "high", "xhigh", "max", "ultra"], defaultEffort: "medium", canDisableThinking: false }
async function fixture(model = route) {
  const requests = []
  const metadata = { profile: "fixture-profile", sourceDeviceId: "fixture-device", accountKey: "fixture-account" }
  const plugin = createPlugin({ directory: "fixture-directory" }, {}, { createBackend: async () => ({ metadata, authorize: async () => {}, close() {},
    catalog: async () => [model], async *stream(selected, request) { assert.equal(selected.id, model.id); requests.push(request); yield { type: "done", data: { result: "THINKING_OK" } } },
  }) })
  const login = await plugin.auth.methods[0].authorize()
  const auth = { type: "api", key: login.key, metadata: login.metadata }
  const loader = await plugin.auth.loader(async () => auth)
  return { requests, models: await plugin.provider.models({}, { auth }),
    ask: body => loader.fetch("https://cindy-remote.invalid/v1/chat/completions", { method: "POST", body: JSON.stringify({ model: model.id, messages: [{ role: "user", content: "hello" }], ...body }) }),
  }
}
test("native variants expose real thinking controls and selected effort reaches the remote request", async () => {
  const f = await fixture()
  assert.equal(f.models[route.id].reasoning, true)
  assert.equal(f.models[route.id].tool_call, false)
  assert.deepEqual(Object.keys(f.models[route.id].variants), route.efforts)
  for (const effort of ["high", "max", "ultra"]) {
    assert.equal((await f.ask({ reasoning_effort: effort })).status, 200)
    assert.equal(f.requests.at(-1).effort, effort)
    assert.equal(f.requests.at(-1).thinkingEnabled, true)
  }
  assert.equal((await f.ask({})).status, 200)
  assert.equal(f.requests.at(-1).effort, "medium")
  const before = f.requests.length
  for (const effort of ["none", "minimal", "invalid", false]) assert.equal((await f.ask({ reasoning_effort: effort })).status, 400)
  assert.equal(f.requests.length, before)
})
test("off is only advertised and forwarded when the source explicitly supports disabling thinking", async () => {
  const f = await fixture({ ...route, canDisableThinking: true })
  assert.ok(f.models[route.id].variants.none)
  assert.equal((await f.ask({ reasoning_effort: "none" })).status, 200)
  assert.equal(f.requests[0].thinkingEnabled, false)
  assert.equal(f.requests[0].effort, undefined)
})
