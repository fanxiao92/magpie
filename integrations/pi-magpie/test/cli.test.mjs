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

import { runSummaryParts } from "../../cindy-remote/src/summary-parts.js"
import { checkRebuild } from "../../cindy-remote/src/rebuild.js"

const { cli, sdk, ai } = await loadPi()
const extension = fileURLToPath(new URL("../extensions/index.ts", import.meta.url))
const key = "fixture-only-magpie-gateway-key"

function run(args, directory) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, "--agent-dir", directory, "--no-extensions", "-e", extension,
      "--no-mcp", "--no-skills", "--no-prompt-templates", "--no-themes", "--no-context-files", "--no-approve", ...(args.includes("--session") ? [] : ["--no-session"]), ...args],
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

test("real Pi detects the gateway preflight as overflow before any inference",async()=>{
  const route={agentKind:"pi",id:"cindy-remote/local/pi/fixture",context:272000}
  let calls=0
  const backend={async *stream(model,request) {
    await checkRebuild(model,request)
    calls++
    yield {type:"done",data:{result:"unexpected"}}
  }}
  const body={model:route.id,messages:[{role:"user",content:" word".repeat(263648)}],stream:true}
  const res=await chatResponse(body,route,backend,undefined,createDiagnostics({write(){}}),"fixture")
  assert.equal(res.status,400)
  const failure=await res.json()
  assert.equal(failure.error.code,"context_length_exceeded")
  assert.equal(ai.isContextOverflow({role:"assistant",stopReason:"error",errorMessage:"400: "+JSON.stringify(failure.error)}),true)
  assert.equal(calls,0)
})

for (const toolCapable of [false,true]) test("Pi CLI compacts an oversized local branch and completes the original prompt once, tool capable="+toolCapable, {timeout:60000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),"pi-magpie-compact-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const route={id:"cindy-remote/fixture/pi/model",model:"fixture",agentKind:"pi",context:32768,output:4096}
  const manager=sdk.SessionManager.create(dir,dir)
  // A small remote receipt after a long local branch must not mask a fresh rebuild.
  for (const n of [30000,500,500,500]) {
    manager.appendMessage({role:"user",content:" item".repeat(n),timestamp:Date.now()})
    manager.appendMessage({role:"assistant",content:[{type:"text",text:"ok"}],model:route.id,provider:"magpie",
      stopReason:"stop",timestamp:Date.now(),api:"openai-completions",usage:{input:750,output:10,
        totalTokens:760,cacheRead:0,cacheWrite:0,cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0}}})
  }
  const statuses=[],sends=[]
  let failure
  const backend={async *stream(model,req,signal,d) {
    await checkRebuild(model,req,undefined,d)
    async function* run(prompt) {
      sends.push({summary:req.piSummary,prior:prompt.includes("CHECKPOINT_MARKER"),fresh:prompt.includes("CURRENT_MARKER")})
      yield {type:"done",data:{result:req.piSummary ? "CHECKPOINT_MARKER" : "RESUMED_ONCE"}}
    }
    if (req.summaryPlan) yield* runSummaryParts(req.summaryPlan,req,run,async()=>{},undefined,signal,d)
    else yield* run(req.prompt)
  }}
  const server=createServer(async (req,res)=>{
    try {
      assert.equal(req.headers.authorization,"Bearer "+key)
      if (req.url==="/v1/models" || req.url==="/v1/magpie/accounts?models=full") {
        const data=req.url==="/v1/models" ? [{id:route.id,owned_by:"cindy-remote",context_window:route.context,
          max_output_tokens:route.output,tool_call:toolCapable,reasoning:false}] : []
        res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify({data}))
        return
      }
      const chunks=[]
      for await (const chunk of req) chunks.push(chunk)
      const body=JSON.parse(Buffer.concat(chunks))
      const r=await chatResponse(body,route,backend,undefined,createDiagnostics({write(){}}),"isolated-branch")
      statuses.push(r.status)
      res.writeHead(r.status,Object.fromEntries(r.headers))
      for await (const chunk of r.body) res.write(chunk)
      res.end()
    } catch (e) { failure=e;res.writeHead(500).end() }
  })
  server.listen(0,"127.0.0.1")
  await once(server,"listening")
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve)}))
  const base="http://127.0.0.1:"+server.address().port+"/v1"
  await writeFile(join(dir,"auth.json"),JSON.stringify({magpie:{type:"api_key",key,env:{MAGPIE_BASE_URL:base}}}))
  await writeFile(join(dir,"settings.json"),JSON.stringify({quietStartup:true,retry:{enabled:false},
    compaction:{enabled:true,keepRecentTokens:900,reserveTokens:4096}}))
  const result=await run(["--provider","magpie","--model",route.id,"--session",manager.getSessionFile(),
    "--no-tools","--print","CURRENT_MARKER"],dir)
  assert.ifError(failure)
  assert.equal(result.code,0,JSON.stringify({statuses,sends,stderr:result.stderr.slice(-280)}))
  assert.match(result.stdout,/RESUMED_ONCE/,JSON.stringify({statuses,sends,stderr:result.stderr.slice(-380)}))
  assert.deepEqual(statuses,[400,200,200])
  const summaries=sends.filter(s=>s.summary)
  assert.ok(summaries.length>=2)
  assert.equal(summaries.at(-1).prior,true)
  assert.deepEqual(sends.filter(s=>!s.summary),[{summary:undefined,prior:true,fresh:true}])
})
