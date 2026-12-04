import { parseArgs } from "node:util"
import { writeFile } from "node:fs/promises"

const { values } = parseArgs({ options: {
  "base-url": { type: "string", default: "http://127.0.0.1:3426" },
  model: { type: "string" }, cases: { type: "string", default: "chat,stream,responses,messages" }, output: { type: "string" },
} })
const base = new URL(values["base-url"])
if (base.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(base.hostname) || base.username || base.password) {
  throw new Error("Live verification expects a loopback HTTP gateway")
}
const headers = { "content-type": "application/json", Authorization: `Bearer ${process.env.MAGPIE_GATEWAY_KEY || "magpie"}` }
const models = await (await fetch(new URL("/v1/models", base), { headers })).json()
const model = values.model || models.data?.find(m => m.id.startsWith("cindy-remote/") && m.id.endsWith("/chatgpt/gpt-6.2-sol"))?.id
if (!model) throw new Error("No matching authorized Cindy model is listed by the gateway")
const selected = values.cases.split(",")
if (selected.some(c => !["chat", "stream", "responses", "messages"].includes(c))) throw new Error("Unknown verification case")
const report = { startedAt: new Date().toISOString(), baseURL: base.origin, model,
  models: models.data.filter(m => m.id.startsWith("cindy-remote/")).map(m => m.id), checks: [] }
for (const name of selected) {
  const expected = `MAGPIE_CINDY_${name.toUpperCase()}_OK`
  const prompt = `Reply with exactly ${expected}. Do not call any tools.`
  const path = name === "responses" ? "/v1/responses" : name === "messages" ? "/v1/messages" : "/v1/chat/completions"
  const body = name === "responses" ? { model, input: prompt, stream: false }
    : name === "messages" ? { model, max_tokens: 100, messages: [{ role: "user", content: prompt }], stream: false }
    : { model, messages: [{ role: "user", content: prompt }], stream: name === "stream" }
  const began = Date.now()
  const response = await fetch(new URL(path, base), { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(180_000) })
  let text = "", complete = false
  if (name === "stream" && response.ok) {
    const source = await response.text()
    for (const line of source.split(/\r?\n/)) {
      if (!line.startsWith("data: ")) continue
      const value = line.slice(6)
      if (value === "[DONE]") { complete = true; continue }
      const event = JSON.parse(value)
      if (event.error) { complete = false; break }
      text += event.choices?.[0]?.delta?.content || ""
    }
  } else {
    const value = await response.json()
    if (name === "responses") {
      text = value.output?.flatMap(row => row.content || []).filter(b => b.type === "output_text").map(b => b.text).join("") || ""
      complete = value.status === "completed"
    } else if (name === "messages") {
      text = value.content?.filter(b => b.type === "text").map(b => b.text).join("") || ""
      complete = value.stop_reason === "end_turn"
    } else {
      text = value.choices?.[0]?.message?.content || ""
      complete = value.choices?.[0]?.finish_reason === "stop"
    }
  }
  const check = { name, path, status: response.status, expected, actual: text, complete,
    passed: response.ok && complete && text.trim() === expected, elapsedMs: Date.now() - began }
  report.checks.push(check)
  console.log(JSON.stringify(check))
  if (!check.passed) break // No automatic replay of a failed model request.
}
report.finishedAt = new Date().toISOString()
report.passed = report.checks.length === selected.length && report.checks.every(c => c.passed)
if (values.output) await writeFile(values.output, JSON.stringify(report, null, 2) + "\n")
if (!report.passed) process.exitCode = 1
