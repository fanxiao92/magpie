import { snapshot } from "./context-status.js"
export { usageStatus, installRebuildWarning } from "./context-status.js"

// Pi's OpenAI parser drops custom fields. Observe the final frame without
// changing message bytes, billing components, or the provider's error path.
export function withRemoteContext(start, options = {}) {
  let remote
  const fetch = options.fetch ?? globalThis.fetch
  const stream = start({ ...options, fetch: async (...args) => {
    remote = undefined
    const res = await fetch(...args)
    if (!res.ok || !res.body) return res
    const type = res.headers.get("content-type") || ""
    if (type.includes("application/json")) {
      try { remote = snapshot((await res.clone().json()).cindy_context) } catch { /* Native parser owns errors. */ }
      return res
    }
    if (!type.includes("text/event-stream")) return res
    const decoder = new TextDecoder()
    let tail = ""
    function observe(line) {
      if (!line.startsWith("data:") || !line.includes('"cindy_context"')) return
      try {
        const frame = JSON.parse(line.slice(5))
        if (frame.choices?.[0]?.finish_reason || frame.choices?.length === 0) remote = snapshot(frame.cindy_context)
      } catch { /* Native parser owns errors. */ }
    }
    const body = res.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        const lines = (tail + decoder.decode(chunk, {stream:true})).split("\n")
        tail = lines.pop().slice(-8192)
        for (const line of lines) observe(line)
        controller.enqueue(chunk)
      },
      flush() { observe(tail + decoder.decode()) },
    }))
    return new Response(body, {headers:res.headers, status:res.status, statusText:res.statusText})
  }})
  function project(message) {
    if (!remote || !message?.usage || !["stop","toolUse","length"].includes(message.stopReason)) return message
    const usage = message.usage
    // Pi uses totalTokens as the context gauge. Leave billing fields and
    // measuredTotalTokens untouched, and prefer any actual usage receipt.
    const estimate = message.stopReason === "toolUse" && !usage.totalTokens && !usage.input &&
      !usage.output && !usage.cacheRead && !usage.cacheWrite ? remote.estimated_tokens : undefined
    const context = {...remote}
    if (!estimate) delete context.estimated_tokens
    return {...message, usage:{...usage, totalTokens:remote.tokens ?? estimate ?? usage.totalTokens,
      measuredTotalTokens:usage.totalTokens, cindyContext:context}}
  }
  return new Proxy(stream, { get(target, key) {
    if (key === Symbol.asyncIterator) return async function* () {
      for await (const event of target) yield event.type === "done" ? {...event,message:project(event.message)} : event
    }
    if (key === "result") return async () => project(await target.result())
    const value = Reflect.get(target,key,target)
    return typeof value === "function" ? value.bind(target) : value
  }})
}
