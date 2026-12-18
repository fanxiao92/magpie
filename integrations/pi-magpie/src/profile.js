import { randomUUID, createHash } from "node:crypto"

// Observe the native SDK's fetch and event iterator. Do not parse, buffer,
// rewrite or log HTTP bodies, answers, tools, credentials or arbitrary errors.
export function profileStream(run, options = {}, { write, model, messageCount = 0, toolCount = 0,
  turnStartedAt, sessionSource, now = () => performance.now(), wallNow = Date.now } = {}) {
  const began = now(), started_at_ms = wallNow(), profile_id = "pm_" + randomUUID()
  const base = { schema: 1, profile_id, started_at_ms,
    model_ref: createHash("sha256").update(model).digest("hex").slice(0, 16),
    message_count: messageCount, tool_count: toolCount }
  if (["options", "header", "turn", "missing", "invalid"].includes(sessionSource)) base.session_source = sessionSource
  if (Number.isFinite(turnStartedAt) && turnStartedAt <= began) base.pi_prepare_ms = Math.round(began - turnStartedAt)
  const elapsed = () => Math.max(0, Math.round(now() - began))
  const emit = record => { try { const pending = write(record); pending?.catch?.(() => {}) } catch { /* Logging cannot fail inference. */ } }
  const http = [], metrics = {}
  let finished = false, requests = 0, eventCount = 0
  const finish = event => {
    if (finished) return
    finished = true
    emit({ ...base, event, elapsed_ms: elapsed(), ...metrics, http_requests: requests, http: http.map(row => ({ ...row })), event_count: eventCount })
  }
  emit({ ...base, event: "start" })
  const fetch = options.fetch || globalThis.fetch
  const wrapped = { ...options, async fetch(input, init) {
    const span = { start_ms: elapsed() }; requests++
    try { span.session_header = new Headers(init?.headers ?? input?.headers).has("x-magpie-session") } catch { /* Native fetch validates headers. */ }
    if (http.length < 8) http.push(span)
    if (typeof init?.body === "string") span.request_bytes = Buffer.byteLength(init.body)
    try {
      const response = await fetch(input, init)
      span.headers_ms = elapsed(); span.status = response.status
      return response
    } catch (error) { span.failed = true; throw error }
  } }
  const observe = event => {
    eventCount++
    const message = event?.partial || event?.message || event?.error
    const match = /^chatcmpl-(cr_[a-f0-9]{8}-[a-f0-9-]{27})$/.exec(message?.responseId || "")
    if (match) metrics.diagnostic_id = match[1]
    if ((["text_delta", "thinking_delta"].includes(event?.type) && typeof event.delta === "string" && event.delta.length)
      || event?.type === "toolcall_start") metrics.first_content_ms ??= elapsed()
    if (event?.type === "done") finish("complete")
    else if (event?.type === "error") finish(options.signal?.aborted ? "cancelled" : "failure")
  }
  let stream
  try { stream = run(wrapped) } catch (error) { finish("failure"); throw error }
  return new Proxy(stream, { get(target, key) {
    if (key === Symbol.asyncIterator) return async function* () {
      try { for await (const event of target) { observe(event); yield event } }
      catch (error) { finish(options.signal?.aborted ? "cancelled" : "failure"); throw error }
      finally { if (!finished) finish(options.signal?.aborted ? "cancelled" : "incomplete") }
    }
    if (key === "result") return async () => {
      try {
        const value = await target.result()
        observe({ type: value?.stopReason === "error" || value?.stopReason === "aborted" ? "error" : "done", message: value })
        return value
      } catch (error) { finish("failure"); throw error }
    }
    const value = Reflect.get(target, key, target)
    return typeof value === "function" ? value.bind(target) : value
  } })
}
