import test from "node:test"
import assert from "node:assert/strict"
import { checkRebuild } from "../src/rebuild.js"

test("only a fresh, oversized Astra transcript asks Pi to compact", async () => {
  const route = { agentKind:"pi", model:"chatgpt/gpt-6.3-astra", context:272000 }
  const request = { prompt:" x".repeat(280000)+"<|endoftext|>" }
  await assert.rejects(checkRebuild(route, request), { status:400, code:"context_length_exceeded" })
  assert.ok(await checkRebuild(route, request, {state:{}}) > route.context)
  await checkRebuild({...route,context:436000}, request)
  await checkRebuild({...route,agentKind:"codex"}, request)
  await checkRebuild(route, {prompt:" ".repeat(1100000)})
})
