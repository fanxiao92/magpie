import test from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { once } from "node:events"
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { spawn } from "node:child_process"
import { loadPi } from "./helpers.mjs"
import { installRebuildWarning, usageStatus } from "../src/remote-context.js"
import { randomUUID } from "node:crypto"
import { chatResponse } from "../../cindy-remote/src/chat.js"
import { askCindyShare } from "../../cindy-remote/src/core/cindy-agent.js"
import { createDiagnostics } from "../../cindy-remote/src/diagnostics.js"

const { cli, sdk } = await loadPi()
const extension = fileURLToPath(new URL("../extensions/index.ts", import.meta.url))
const key = "fixture-only-magpie-gateway-key"

function run(args, directory) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, "--agent-dir", directory, "--no-extensions", "-e", extension,
      "--no-mcp", "--no-skills", "--no-prompt-templates", "--no-themes", "--no-context-files", "--no-approve", "--no-session", ...args],
    { cwd: directory, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PI_CODING_AGENT_DIR: directory,
      PI_TELEMETRY: "0", PI_SKIP_VERSION_CHECK: "1", PI_OFFLINE: "0" } })
    let stdout = "", stderr = ""
    child.stdout.on("data", b => { stdout += b })
    child.stderr.on("data", b => { stderr += b })
    const timer = setTimeout(() => child.kill(), 35_000)
    child.once("error", error => { clearTimeout(timer); reject(error) })
    child.once("exit", code => { clearTimeout(timer); resolve({ code, stdout, stderr }) })
  })
}

test("real Pi lists the full catalog, sends selected thinking levels and completes a local read tool loop", { timeout: 60000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), "pi-magpie-native-"))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const marker = join(directory, "fixture.txt")
  await writeFile(marker, "MAGPIE_LOCAL_READ_中文🙂")
  let calls = 0
  const thinking = []
  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${key}`) { response.writeHead(401).end(); return }
    if (request.url === "/v1/models") {
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [
        { id: "fixture/tools", display_name: "Tool loop fixture", context_window: 32768, max_output_tokens: 1024, reasoning: false, tool_call: true },
        { id: "fixture/second", display_name: "Second fixture", context_window: 16384, max_output_tokens: 1024, reasoning: false, tool_call: false },
      ] })); return
    }
    if (request.url === "/v1/magpie/accounts?models=full") {
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [{ on: true, models: [
        { id: "fixture/not-picked", display_name: "Unpicked fixture", context_window: 32768, max_output_tokens: 1024, tool_call: true },
        { id: "fixture/thinking", display_name: "Remote thinking fixture", owned_by: "cindy-remote", context_window: 32768, max_output_tokens: 1024, tool_call: false, reasoning: true,
          supported_reasoning_levels: [{ effort: "low" }, { effort: "high" }, { effort: "max" }] },
      ] }] })); return
    }
    const chunks = []; for await (const chunk of request) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks))
    if (body.model === "fixture/thinking") {
      assert.ok(!body.tools?.length)
      thinking.push(body.reasoning_effort)
      response.writeHead(200, { "content-type": "text/event-stream" })
      response.end("data: " + JSON.stringify({ id: "fixture-thinking", object: "chat.completion.chunk", created: 1, model: body.model,
        choices: [{ index: 0, delta: { role: "assistant", content: "MAGPIE_THINKING_OK" }, finish_reason: "stop" }] }) + "\n\ndata: [DONE]\n\n")
      return
    }
    calls++
    assert.equal(body.model, "fixture/tools")
    assert.ok(body.tools.some(tool => tool.function?.name === "read"))
    response.writeHead(200, { "content-type": "text/event-stream" })
    const emit = (delta, finish_reason = null) => response.write("data: " + JSON.stringify({ id: "fixture-completion", object: "chat.completion.chunk",
      created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason }] }) + "\n\n")
    if (calls === 1) {
      emit({ role: "assistant", tool_calls: [{ index: 0, id: "fixture-read", type: "function", function: { name: "read", arguments: JSON.stringify({ path: marker }) } }] })
      emit({}, "tool_calls")
    } else {
      assert.ok(body.messages.some(message => message.role === "tool" && String(message.content).includes("MAGPIE_LOCAL_READ_中文🙂")))
      emit({ role: "assistant", content: "MAGPIE_TOOL_LOOP_OK" })
      emit({}, "stop")
    }
    response.end("data: [DONE]\n\n")
  })
  server.listen(0, "127.0.0.1"); await once(server, "listening")
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }))
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`
  await writeFile(join(directory, "auth.json"), JSON.stringify({ magpie: { type: "api_key", key, env: { MAGPIE_BASE_URL: baseUrl } } }))
  await writeFile(join(directory, "settings.json"), JSON.stringify({ retry: { enabled: false }, quietStartup: true }))
  const listed = await run(["--list-models", "magpie"], directory)
  assert.equal(listed.code, 0, listed.stderr)
  assert.match(listed.stdout, /fixture\/tools/, listed.stderr + listed.stdout)
  assert.match(listed.stdout, /fixture\/second/)
  assert.match(listed.stdout, /fixture\/not-picked/)
  const result = await run(["--provider", "magpie", "--model", "Tool loop fixture", "--tools", "read", "--mode", "json", "--print", "Read fixture.txt then answer with the marker."], directory)
  assert.equal(result.code, 0, result.stderr + result.stdout)
  assert.match(result.stdout, /MAGPIE_TOOL_LOOP_OK/)
  assert.match(result.stdout, /tool_execution_start/)
  assert.equal(calls, 2)
  for (const level of ["high", "max"]) {
    const result = await run(["--provider", "magpie", "--model", "fixture/thinking", "--thinking", level, "--mode", "json", "--print", "Reply with the marker."], directory)
    assert.equal(result.code, 0, result.stderr + result.stdout)
    assert.match(result.stdout, /MAGPIE_THINKING_OK/)
  }
  assert.deepEqual(thinking, ["high", "max"])
})

test("real Pi executes a Cindy remote permission handoff locally and returns the actual result", { timeout: 60000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), "pi-cindy-tool-"))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const contents = "CINDY_CLIENT_FILE_" + randomUUID()
  await writeFile(join(directory, "fixture.txt"), contents)
  const route = { id: "cindy-remote/fixture/pi/model", model: "fixture", agentKind: "pi", context: 272000 }
  let calls = 0, closed = 0, resultReturned = false, failure
  const diagnosticIds = []
  const server = createServer(async (request, response) => {
    try {
      assert.equal(request.headers.authorization, `Bearer ${key}`)
      if (request.url === "/v1/models") {
        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [{ id: route.id, tool_call: true, owned_by: "cindy-remote" }] })); return
      }
      if (request.url === "/v1/magpie/accounts?models=full") {
        response.writeHead(200, { "content-type": "application/json" }).end('{"data":[]}'); return
      }
      calls++
      const chunks = []; for await (const chunk of request) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks))
      assert.ok(body.tools.some(tool => tool.function.name === "read"))
      const backend = { stream: (_route, parsed, signal) => {
        let opened, sent, polls = 0
        parsed.handoff = {epoch:0,history:{},fresh:true}
        const completed = parsed.prompt.includes(contents)
        resultReturned ||= completed
        const connection = { async invoke(_channel, [op]) {
          if (op.op === "caps") return { version: 1, agents: [{ kind: "pi", available: true }], virtualWorkspace: true,
            localApplication: true, maxRuns: 1, uploadChunkBytes: 524288, maxPayloadBytes: 67108864 }
          if (op.op === "open") opened = op
          if (op.op === "call" && op.method === "send") { sent = op; assert.equal(op.payload.json[1].toolsDisabled, false) }
          if (op.op === "close") closed++
          if (op.op === "poll") {
            const items = polls++ === 0 ? [{ t: "started", handle: {} }] : completed ? [
              { t: "event", event: { type: "done", data: { result: "CINDY_TOOL_RESULT_OK" } } }, { t: "result", callId: sent.callId, ok: true },
            ] : [{ t: "request", requestId: randomUUID(), request: { type: "interaction",
              request: { kind: "permission", toolName: "mcp__pi_client__read", input: { path: "fixture.txt" } } } }]
            if (polls > 2) throw new Error("No client tool boundary")
            const data = Buffer.from(items.map(item => JSON.stringify(item) + "\n").join("")), from = op.runs[0].cursor
            return { runs: [{ runId: opened.runId, from, cursor: from + data.length, data: data.toString("base64") }] }
          }
          return {}
        } }
        return askCindyShare(connection, { model: "fixture", ...parsed, signal })
      } }
      const diagnostic = createDiagnostics({ write: () => {} })
      diagnosticIds.push(diagnostic.id)
      const result = await chatResponse(body, route, backend, undefined, diagnostic)
      response.writeHead(result.status, Object.fromEntries(result.headers))
      for await (const chunk of result.body) response.write(chunk)
      response.end()
    } catch (error) { failure = error; response.writeHead(500).end() }
  })
  server.listen(0, "127.0.0.1"); await once(server, "listening")
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }))
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`
  await writeFile(join(directory, "auth.json"), JSON.stringify({ magpie: { type: "api_key", key, env: { MAGPIE_BASE_URL: baseUrl } } }))
  await writeFile(join(directory, "settings.json"), JSON.stringify({ retry: { enabled: false }, quietStartup: true }))
  const result = await run(["--provider", "magpie", "--model", route.id, "--tools", "read", "--mode", "json", "--print", "Read fixture.txt"], directory)
  assert.ifError(failure)
  assert.equal(result.code, 0, result.stderr + result.stdout)
  assert.match(result.stdout, /tool_execution_start/)
  assert.match(result.stdout, /CINDY_TOOL_RESULT_OK/)
  const handoff = result.stdout.trim().split("\n").map(line => JSON.parse(line))
    .find(event => event.type === "message_end" && event.message?.stopReason === "toolUse")
  const usage = handoff.message.usage
  assert.ok(usage.cindyContext.estimated_tokens > 0)
  assert.equal(usage.cindyContext.rebuild_limit, 272000)
  assert.ok(usage.cindyContext.rebuild_tokens > 0)
  assert.notEqual(usage.cindyContext.rebuild_tokens, usage.totalTokens)
  assert.equal(usage.totalTokens, usage.cindyContext.estimated_tokens)
  assert.equal(usage.measuredTotalTokens, 0)
  assert.equal(usage.input + usage.output + usage.cacheRead + usage.cacheWrite, 0)
  assert.equal(resultReturned, true)
  assert.equal(calls, 2)
  assert.equal(closed, 2)
  const profile = await readFile(join(directory, "magpie-profile.jsonl"), "utf8")
  const rows = profile.trim().split("\n").map(line => JSON.parse(line))
  const completed = rows.filter(row => row.event === "complete")
  assert.deepEqual(completed.map(row => row.diagnostic_id), diagnosticIds)
  assert.equal(completed.length, 2)
  assert.ok(completed.every(row => row.http_requests === 1 && row.http[0].status === 200))
  assert.ok(rows.some(row => row.event === "tool_complete" && row.tool_kind === "read" && row.failed === false))
  assert.equal(profile.includes(contents), false)
  assert.equal(profile.includes("fixture.txt"), false)
  assert.equal(profile.includes(key), false)
})

test("Pi's own branch selection and local compaction invalidate stale rebuild warnings", () => {
  const manager = sdk.SessionManager.inMemory()
  const model = { provider:"magpie", id:"cindy-remote/local/pi/fixture" }
  const emit = {}, notices = []
  const ctx = {model,mode:"tui",hasUI:true,sessionManager:manager,ui:{notify:text=>notices.push(text)}}
  installRebuildWarning({on:(type,handler)=>{ emit[type] = handler }})
  const root = manager.appendMessage({role:"user",content:"start",timestamp:Date.now()})
  const add = tokens => manager.appendMessage({
    role:"assistant",content:[{type:"text",text:"finished"}],model:model.id,provider:model.provider,
    stopReason:"stop",timestamp:Date.now(),api:"openai-completions",
    usage:{input:30000,output:10,totalTokens:30010,cacheRead:0,cacheWrite:0,
      cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0},
      cindyContext:{epoch:1,tokens:30010,window:272000,rebuild_tokens:tokens,rebuild_limit:272000}}
  })
  const high = add(379424)
  manager.branch(root)
  const low = add(52400)
  const visit = id => {
    manager.branch(id)
    emit.session_tree({newLeafId:id},ctx)
    return usageStatus(model,manager.getBranch())
  }
  assert.match(visit(high),/379424/)
  assert.equal(notices.length,1)
  assert.match(visit(low),/52400/)
  assert.equal(notices.length,1)
  assert.doesNotMatch(usageStatus(model,manager.getBranch()),/379424/)
  manager.appendCompaction("short summary",null,52400)
  emit.session_compact({},ctx)
  assert.match(usageStatus(model,manager.getBranch()),/本地压缩/)
  assert.doesNotMatch(usageStatus(model,manager.getBranch()),/52400|379424/)
})
