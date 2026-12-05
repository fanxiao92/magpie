import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises"
import { join, resolve, relative, isAbsolute } from "node:path"
import { homedir, tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { spawn } from "node:child_process"
import { parseArgs } from "node:util"
import { fetchCatalog } from "../src/catalog.js"

const { values } = parseArgs({ options: { "package-dir": { type: "string" }, model: { type: "string" }, thinking: { type: "string", default: "off" }, output: { type: "string" } } })
const packageRoot = resolve(values["package-dir"] || fileURLToPath(new URL("../", import.meta.url)))
const agentDir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi/agent")
const auth = JSON.parse(await readFile(join(agentDir, "auth.json"), "utf8"))?.magpie
const key = process.env.PI_MAGPIE_API_KEY || auth?.key
const baseUrl = process.env.PI_MAGPIE_BASE_URL || auth?.env?.MAGPIE_BASE_URL || "http://127.0.0.1:3426/v1"
if (!key) throw new Error("请先在 Pi 中 /login magpie")
const version = (await readFile(join(agentDir, "install/current-version"), "utf8")).trim()
if (!/^[0-9A-Za-z._+-]+$/.test(version)) throw new Error("Invalid Pi version")
const cli = join(agentDir, "install/releases", version, "node_modules/@earendil-works/pi-coding-agent/dist/cli.js")
const catalog = await fetchCatalog(baseUrl, key)
const selected = values.model ? catalog.models.filter(model => model.id === values.model) : catalog.models
if (!selected.length) throw new Error("No matching authorized gateway model")
const report = { startedAt: new Date().toISOString(), client: `Pi ${version}`, provider: "magpie", baseUrl,
  discovery: catalog.source, discoveredModels: catalog.models.map(m => ({ id: m.id, name: m.name, tools: m.magpie.tools })),
  checks: [], thinkingLevel: values.thinking, toolsEnabledInPi: true, modelIdsHandConfigured: false, retries: false }
const scratchRoot = resolve(tmpdir()), directory = resolve(await mkdtemp(join(scratchRoot, "pi-magpie-live-")))
const within = relative(scratchRoot, directory)
if (!within || within.startsWith("..") || isAbsolute(within)) throw new Error("Invalid verification directory")
try {
  await writeFile(join(directory, "settings.json"), JSON.stringify({ retry: { enabled: false }, quietStartup: true }))
  for (const model of selected) {
    const expected = "PI_MAGPIE_ALL_MODELS_OK"
    const args = [cli, "--agent-dir", directory, "--no-extensions", "-e", packageRoot, "--no-mcp", "--no-skills",
      "--no-prompt-templates", "--no-themes", "--no-context-files", "--no-approve", "--no-session",
      "--provider", "magpie", "--model", model.id, "--thinking", values.thinking, "--mode", "json", "--print",
      `Reply with exactly ${expected}. Do not call any tools.`]
    const began = Date.now()
    const child = spawn(process.execPath, args, { cwd: directory, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PI_CODING_AGENT_DIR: directory, PI_MAGPIE_API_KEY: key, PI_MAGPIE_BASE_URL: baseUrl, PI_TELEMETRY: "0", PI_SKIP_VERSION_CHECK: "1", PI_OFFLINE: "0" } })
    let stdout = "", stderr = ""
    child.stdout.on("data", b => { stdout += b }); child.stderr.on("data", b => { stderr += b })
    const timer = setTimeout(() => child.kill(), 180_000)
    const exitCode = await new Promise((done, reject) => { child.once("error", reject); child.once("exit", done) }).finally(() => clearTimeout(timer))
    const events = stdout.split(/\r?\n/).flatMap(line => { try { return [JSON.parse(line)] } catch { return [] } })
    const message = events.filter(e => e.type === "message_end" && e.message?.role === "assistant").at(-1)?.message
    const actual = message?.content?.filter(b => b.type === "text").map(b => b.text).join("").trim() || ""
    const check = { id: model.id, name: model.name, expected, actual, exitCode,
      passed: exitCode === 0 && message?.stopReason === "stop" && actual === expected, elapsedMs: Date.now() - began }
    if (!check.passed) check.error = (message?.errorMessage || stderr || "No completed response").replaceAll(key, "[redacted]").slice(0, 1200)
    report.checks.push(check)
    console.log(JSON.stringify(check))
  }
  report.finishedAt = new Date().toISOString()
  report.passed = report.checks.length === selected.length && report.checks.every(c => c.passed)
  if (values.output) await writeFile(values.output, JSON.stringify(report, null, 2) + "\n")
  if (!report.passed) process.exitCode = 1
} finally { await rm(directory, { recursive: true, force: true }) }
