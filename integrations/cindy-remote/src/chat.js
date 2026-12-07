import { randomUUID } from "node:crypto"
import { thinkingForModel } from "./catalog.js"

const fail = message => { throw Object.assign(new Error(message), { status: 400, code: "unsupported_request" }) }
const encoder = new TextEncoder()

export function readChat(body) {
  if (!body || !Array.isArray(body.messages) || !body.messages.length) fail("messages must be a nonempty array")
  if (body.tools?.length || body.functions?.length || (body.tool_choice && body.tool_choice !== "none")) fail("Cindy remote currently supports text only; disable tools")
  if (body.response_format && body.response_format.type !== "text") fail("Structured output is not supported by the Cindy text adapter")
  const instructions = [], transcript = []
  for (const message of body.messages) {
    if (!message || !["system", "developer", "user", "assistant"].includes(message.role) || message.tool_calls?.length || message.function_call) fail("Only text system, developer, user and assistant messages are supported")
    const blocks = typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content
    if (!Array.isArray(blocks) || blocks.some(b => b?.type !== "text" || typeof b.text !== "string")) fail("Images and nontext content are not supported by the Cindy text adapter")
    const text = blocks.map(b => b.text).join("\n")
    if (message.role === "system" || message.role === "developer") instructions.push(text)
    else transcript.push({ role: message.role, text })
  }
  if (!transcript.length || transcript.at(-1).role !== "user") fail("The last conversation message must be from the user")
  const prompt = transcript.length === 1 ? transcript[0].text : "Continue this conversation. Reply to the last user message:\n" + JSON.stringify(transcript)
  const effort = body.reasoning_effort
  if (effort !== undefined && !["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"].includes(effort)) fail("Unsupported reasoning_effort")
  return { prompt, instructions: instructions.join("\n\n"), ...(effort !== undefined ? { effort } : {}) }
}

export function errorResponse(error, started = false) {
  const status = Number.isInteger(error?.status) ? error.status : started ? 409 : 502
  const message = error?.status ? error.message : started
    ? "The Cindy remote turn did not complete. No replay was attempted."
    : "Cannot reach the authorized Cindy remote share"
  return Response.json({ error: { message, type: "invalid_request_error", code: error?.code || (started ? "remote_turn_incomplete" : "remote_unavailable") } }, { status })
}

async function* textDeltas(events) {
  // Full-text snapshots belong to an agentMessageId, not the whole turn.
  // Codex can stream a progress message and then a separate final answer.
  const messages = new Map()
  let active = Symbol("anonymous"), lastOutput, text = "", done = false, generation = 0
  const conflict = () => { throw Object.assign(new Error("Remote text replaced an already emitted message prefix"), { code: "remote_text_prefix_changed" }) }
  function append(key, value, full) {
    const previous = messages.get(key) || ""
    const next = full ? value : previous + value
    if (!next.startsWith(previous)) conflict()
    messages.set(key, next)
    const delta = next.slice(previous.length)
    if (!delta) return ""
    const output = (text && lastOutput !== key ? "\n\n" : "") + delta
    lastOutput = key
    text += output
    return output
  }
  function finish(value) {
    const current = messages.get(active) || ""
    // Different engines report the last message or an aggregate at done.
    // In either case only a suffix may be added; emitted text is immutable.
    if (text && value.startsWith(text)) return append(active, current + value.slice(text.length), true)
    const aggregate = [...messages.values()].join("")
    if (aggregate && value.startsWith(aggregate)) return append(active, current + value.slice(aggregate.length), true)
    return append(active, value, true)
  }
  for await (const event of events) {
    if (event.type === "text" && typeof event.data?.text === "string") {
      const id = event.data.agentMessageId
      let key = typeof id === "string" && id ? `${generation}:${id}` : active
      if (event.standaloneText && key === active) key = Symbol("standalone")
      // Some older senders only attach the id to the final snapshot. Bind
      // that first id to the anonymous prefix rather than duplicating it.
      if (!event.standaloneText && typeof active === "symbol" && messages.has(active) && typeof key === "string" && !messages.has(key)) {
        messages.set(key, messages.get(active)); messages.delete(active)
        if (lastOutput === active) lastOutput = key
        active = key
      }
      const known = messages.has(key)
      const delta = append(key, event.data.text, event.data.isFullText === true)
      if (!event.standaloneText && !known) active = key
      if (delta) yield delta
    } else if (event.type === "done") {
      if (typeof event.data?.result === "string") {
        const delta = finish(event.data.result)
        if (delta) yield delta
      }
      if (event.turnContinuationId === undefined) done = true
      else { generation++; active = Symbol("continuation") }
    }
  }
  if (!done) throw new Error("Remote turn ended without completion")
}

/** The upstream is an isolated Agent text turn, not a raw model API. Unknown
 * token usage is left out rather than presenting invented zero counts. */
export async function chatResponse(body, route, backend, signal) {
  const { effort, ...parsed } = readChat(body)
  const request = { ...parsed, ...thinkingForModel(route, effort) }
  const id = "chatcmpl-" + randomUUID(), created = Math.floor(Date.now() / 1000)
  const base = { id, created, model: body.model }
  const ctl = new AbortController()
  const activeSignal = signal ? AbortSignal.any([signal, ctl.signal]) : ctl.signal
  const events = backend.stream(route, request, activeSignal)
  if (!body.stream) {
    let text = ""
    try {
      for await (const delta of textDeltas(events)) text += delta
      return Response.json({ ...base, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }] })
    } catch (error) { return errorResponse(error, true) }
  }
  const iterator = textDeltas(events)[Symbol.asyncIterator]()
  let first
  try { first = await iterator.next() }
  catch (error) { return errorResponse(error, true) }
  let step = first, initial = true, ended = false
  const sse = value => encoder.encode("data: " + JSON.stringify(value) + "\n\n")
  const chunk = (delta, finish_reason = null) => ({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] })
  const stream = new ReadableStream({
    async pull(controller) {
      if (ended) return
      try {
        if (initial) { initial = false; controller.enqueue(sse(chunk({ role: "assistant" }))); return }
        if (!step.done) {
          controller.enqueue(sse(chunk({ content: step.value })))
          step = await iterator.next()
          return
        }
        ended = true
        controller.enqueue(sse(chunk({}, "stop")))
        controller.enqueue(encoder.encode("data: [DONE]\n\n"))
        controller.close()
      } catch (error) {
        ended = true
        controller.enqueue(sse({ error: { message: "The Cindy remote stream did not complete. No replay was attempted.", type: "server_error", code: error?.code === "remote_text_prefix_changed" ? "remote_text_prefix_changed" : "remote_turn_incomplete" } }))
        controller.close()
      }
    },
    async cancel() { ended = true; ctl.abort(); await iterator.return?.() },
  })
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" } })
}
