const count = n => Number.isSafeInteger(n) && n >= 0

// Only persist documented measurements, never the raw vendor frame.
function snapshot(value) {
  if (!count(value?.epoch)) return
  const result = { epoch: value.epoch }
  if (count(value.tokens)) result.tokens = value.tokens
  if (count(value.window) && value.window > 0) result.window = value.window
  if (value.epoch > 0) {
    if (["manual", "auto"].includes(value.trigger)) result.trigger = value.trigger
    for (const field of ["pre_tokens", "post_tokens", "at_ms"]) {
      if (count(value[field])) result[field] = value[field]
    }
  }
  return result
}

export function usageStatus(model, branch) {
  if (model?.provider !== "magpie" || !model.id.startsWith("cindy-remote/")) return "当前模型不是 Cindy Remote。"
  const latest = branch.findLast(entry => entry.type === "compaction" ||
    (entry.type === "message" && entry.message.role === "assistant"))
  if (latest?.type === "compaction") return "Pi 已在本地压缩，等待新的远端用量。"
  const message = latest?.message
  const remote = message?.provider === model.provider && message.model === model.id
    ? snapshot(message.usage?.cindyContext) : undefined
  if (!remote) return "当前分支暂无此模型的远端上下文数据。"
  const lines = ["远端上下文：" + (remote.tokens ?? "未知") + " / " + (remote.window ?? "未知") + " tokens"]
  if (!remote.epoch) lines.push("远端尚未报告压缩。")
  else {
    const trigger = remote.trigger === "manual" ? "手动" : remote.trigger === "auto" ? "自动" : ""
    lines.push("远端压缩序号：" + remote.epoch + (trigger ? "（" + trigger + "）" : ""))
    if (remote.pre_tokens !== undefined && remote.post_tokens !== undefined) {
      lines.push("上次远端压缩：" + remote.pre_tokens + " → " + remote.post_tokens + " tokens")
    }
  }
  lines.push("当前分支 Pi 本地压缩记录：" + branch.filter(entry => entry.type === "compaction").length)
  return lines.join("\n")
}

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
    return {...message, usage:{...usage, totalTokens:remote.tokens ?? usage.totalTokens,
      measuredTotalTokens:usage.totalTokens, cindyContext:remote}}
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
