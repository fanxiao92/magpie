import test from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { once } from "node:events"
import { mkdtemp, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { spawn } from "node:child_process"
import { loadPi } from "./helpers.mjs"

const { cli } = await loadPi()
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
