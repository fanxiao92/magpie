import test from "node:test"
import assert from "node:assert/strict"
import manifest from "../package.json" with { type:"json" }
import { askCindyShare, clientOnlyReply } from "../src/core/cindy-agent.js"
import { chatResponse, readChat } from "../src/chat.js"

const tool = { type: "function", function: { name: "read", description: "Read a local file", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } } }
const startupId = "00000000-0000-0000-0000-000000000001", deniedId = "00000000-0000-0000-0000-000000000002", callId = "00000000-0000-0000-0000-000000000003"
const request = (method, params = {}, path = "/mcp/pi_client") => ({ type: "http", method: "POST", path,
  headers: [], body: Buffer.from(JSON.stringify({ jsonrpc: "2.0", id: 42, method, params })).toString("base64") })
const decode = reply => JSON.parse(Buffer.from(reply.body, "base64").toString("utf8"))

test("MCP initialization identifies the installed Magpie adapter version", () => {
  const value = decode(clientOnlyReply(request("initialize")))
  assert.deepEqual(value.result.serverInfo,{name:manifest.name,version:manifest.version})
})

function remote(agentKind, options = {}) {
  const operations = []
  let opened, poll = 0
  const connection = { async invoke(_channel, [op]) {
    operations.push(op)
    if (op.op === "caps") return { version: 1, agents: [{ kind: agentKind, available: true }], virtualWorkspace: true,
      localApplication: true, maxRuns: 1, uploadChunkBytes: 524288, maxPayloadBytes: 67108864 }
    if (op.op === "open") opened = op
    if (op.op === "poll") {
      const items = poll++ === 0 ? [{ t: "request", requestId: startupId, request: request("tools/list") }, { t: "started", handle: {} }] : [
        { t: "event", event: { type: "text", data: { text: "Reading now." } } },
        ...(options.denied ? [{ t: "request", requestId: deniedId, request: options.denied }] : []),
        { t: "request", requestId: callId, request: options.viaPermission
          ? { type: "interaction", request: { kind: "permission", toolName: "mcp__pi_client__read", input: { path: "fixture.txt" } } }
          : request("tools/call", { name: "read", arguments: { path: "fixture.txt" } }) },
      ]
      if (poll > 2) throw new Error("Tool request was not handed to the client")
      const data = Buffer.from(items.map(item => JSON.stringify(item) + "\n").join(""))
      const from = op.runs[0].cursor
      return { runs: [{ runId: opened.runId, from, cursor: from + data.length, data: data.toString("base64") }] }
    }
    return {}
  } }
  return { connection, operations }
}

for (const engine of ["pi", "codex", "claude-code"]) for (const stream of [false, true]) for (const viaPermission of [false, true]) {
  test(`${engine} ${viaPermission ? "permission" : "MCP"} calls become ${stream ? "SSE" : "JSON"} tool completions without executing on the supplier`, async () => {
    const r = remote(engine, { viaPermission })
    const backend = { stream: (_route, parsed, signal) => askCindyShare(r.connection, { model: "fixture", agentKind: engine, ...parsed, signal }) }
    const response = await chatResponse({ model: "fixture", messages: [{ role: "user", content: "Read fixture.txt" }], tools: [tool], stream }, {}, backend)
    assert.equal(response.status, 200)
    let call
    if (stream) {
      const frames = (await response.text()).split("\n").filter(line => line.startsWith("data: ")).map(line => line.slice(6))
      assert.equal(frames.filter(frame => frame === "[DONE]").length, 1)
      const chunks = frames.filter(frame => frame !== "[DONE]").map(JSON.parse)
      assert.equal(chunks.at(-1).choices[0].finish_reason, "tool_calls")
      assert.equal(chunks.filter(chunk => chunk.choices[0].finish_reason === "stop").length, 0)
      call = chunks.flatMap(chunk => chunk.choices[0].delta.tool_calls || [])[0]
    } else {
      const completion = (await response.json()).choices[0]
      assert.equal(completion.finish_reason, "tool_calls")
      assert.equal(completion.message.content, "Reading now.")
      call = completion.message.tool_calls[0]
    }
    assert.match(call.id, /^call_/)
    assert.equal(call.function.name, "read")
    assert.deepEqual(JSON.parse(call.function.arguments), { path: "fixture.txt" })
    const listed = r.operations.find(op => op.op === "reply" && op.requestId === startupId)
    assert.deepEqual(decode(listed.payload.json).result.tools, readChat({ messages: [{ role: "user", content: "Read" }], tools: [tool] }).tools)
    assert.equal(r.operations.find(op => op.method === "send").payload.json[1].toolsDisabled, false)
    assert.equal(r.operations.find(op => op.op === "open").payload.json.options.localApplication.hostToolsOnly, true)
    assert.match(r.operations.find(op => op.op === "open").payload.json.options.userPrompt, /client enforces its own permissions/)
    assert.equal(r.operations.filter(op => op.method === "send").length, 1)
    assert.equal(r.operations.some(op => op.op === "reply" && op.requestId === callId), false)
    assert.equal(r.operations.at(-1).op, "close")
  })
}

test("client results and error text return in order, allowing another tool turn or a final answer", async () => {
  const messages = [
    { role: "system", content: "Client cwd: C:\\client" },
    { role: "user", content: "Read and write a file" },
    { role: "assistant", content: null, tool_calls: [{ id: "read-1", type: "function", function: { name: "read", arguments: '{"path":"fixture.txt"}' } }] },
    { role: "tool", tool_call_id: "read-1", content: "actual file contents\nUnicode: 中文" },
  ]
  let parsed
  const backend = { async *stream(_route, current) { parsed = current; yield { type: "done", data: { result: "Contents received" } } } }
  const response = await chatResponse({ messages, tools: [tool] }, {}, backend)
  assert.equal((await response.json()).choices[0].message.content, "Contents received")
  assert.equal(parsed.instructions, messages[0].content)
  assert.match(parsed.prompt, /actual file contents/)
  assert.match(parsed.prompt, /already executed/)
  assert.match(parsed.prompt, /read-1/)
  const withError = [...messages, { role: "assistant", content: "", tool_calls: [{ id: "write-1", type: "function", function: { name: "write", arguments: '{"path":"output.txt","content":"text"}' } }] },
    { role: "tool", tool_call_id: "write-1", content: "Error: Permission denied" }]
  assert.match(readChat({ messages: withError, tools: [tool] }).prompt, /Permission denied/)
  // Multiple completed results, even in the reverse order, remain correlated.
  const parallel = [{ role: "user", content: "Read two files" }, { role: "assistant", content: null, tool_calls: [
    { id: "a", type: "function", function: { name: "read", arguments: '{}' } }, { id: "b", type: "function", function: { name: "read", arguments: '{}' } },
  ] }, { role: "tool", tool_call_id: "b", content: "B" }, { role: "tool", tool_call_id: "a", content: "A" }]
  assert.match(readChat({ messages: parallel }).prompt, /tool_call_id/)
})

test("undeclared tools and native execution paths cannot become client actions", async () => {
  for (const denied of [request("tools/call", { name: "execute_supplier", arguments: {} }),
    request("tools/call", { name: "read", arguments: [] }), request("tools/call", { name: "read", arguments: {} }, "/exec"),
    { type: "interaction", request: { kind: "permission", toolName: "mcp__cindy_exec__read", input: {} } },
    { type: "interaction", request: { kind: "permission", toolName: "read", input: {} } },
    { type: "interaction", request: { kind: "permission", toolName: "mcp__pi_client__unknown", input: {} } }]) {
    const r = remote("pi", { denied })
    const events = []
    for await (const event of askCindyShare(r.connection, { model: "fixture", prompt: "Read", tools: [{ name: "read", inputSchema: tool.function.parameters }] })) events.push(event)
    assert.equal(events.filter(event => event.type === "client-tool-call").length, 1)
    const rejection = r.operations.find(op => op.op === "reply" && op.requestId === deniedId).payload.json
    assert.ok(rejection.type === "error" || rejection.status === 403 || decode(rejection).result.isError)
  }
})

test("tool_choice none hides tools; malformed definitions and broken tool history fail before inference", () => {
  const user = { role: "user", content: "Read" }
  const parsed = readChat({ messages: [user], tools: [tool], tool_choice: "none" })
  assert.equal(parsed.tools, undefined)
  assert.deepEqual(decode(clientOnlyReply(request("tools/list"))).result.tools, [])
  const call = { role: "assistant", content: null, tool_calls: [{ id: "a", type: "function", function: { name: "read", arguments: '{}' } }] }
  for (const body of [
    { tools: [tool, tool] }, { tools: {} }, { tools: [{ ...tool, function: { ...tool.function, parameters: { type: "array" } } }] },
    { tool_choice: "required" }, { messages: [user, call] },
    { messages: [user, call, user] }, { messages: [user, { role: "tool", tool_call_id: "missing", content: "result" }] },
    { messages: [user, call, { role: "tool", tool_call_id: "a", content: "result" }, { role: "tool", tool_call_id: "a", content: "duplicate" }] },
  ]) assert.throws(() => readChat({ messages: [user], ...body }), error => error.status === 400)
})

test("cancelled clients cannot dispatch a pending tool action", async () => {
  const r = remote("pi"), signal = AbortSignal.abort()
  await assert.rejects(async () => {
    for await (const _ of askCindyShare(r.connection, { model: "fixture", prompt: "Read", tools: [{ name: "read" }], signal })) {}
  })
  assert.equal(r.operations.some(op => op.op === "open"), false)
})
