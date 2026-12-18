// Pi 1.10 renders message_end before it checks for overflow. Change only
// the view of this exact live message; the agent and session keep the error.
function recoverable(message, ctx) {
  if (ctx.mode !== "tui" || message?.role !== "assistant" || message.stopReason !== "error" ||
      message.provider !== "magpie" || ctx.model?.provider !== message.provider ||
      message.model !== ctx.model.id || !message.model?.startsWith("cindy-remote/") ||
      message.content?.length || typeof message.errorMessage !== "string") return false
  const match = /^400:\s*(\{[\s\S]*\})\s*$/.exec(message.errorMessage)
  if (!match) return false
  try {
    const data = JSON.parse(match[1])
    const error = data.error ?? data
    return error.code === "context_length_exceeded" && /context window exceeded/i.test(error.message)
  } catch { return false }
}

export function installQuietOverflow(pi, Component, Mode) {
  let pending, restore
  const hidden = new WeakSet()
  function attach() {
    if (restore) return
    const proto = Component?.prototype
    const original = proto?.updateContent
    if (typeof original !== "function") return
    function render(message, ...args) {
      const view = hidden.has(message) ? {...message, stopReason:"stop", errorMessage:undefined} : message
      return original.call(this, view, ...args)
    }
    const mode = Mode?.prototype
    const suggest = mode?.maybeSuggestBugReport
    function report(message, ...args) {
      if (!hidden.has(message)) return suggest.call(this, message, ...args)
    }
    proto.updateContent = render
    if (typeof suggest === "function") mode.maybeSuggestBugReport = report
    restore = () => {
      if (proto.updateContent === render) proto.updateContent = original
      if (mode?.maybeSuggestBugReport === report) mode.maybeSuggestBugReport = suggest
    }
  }
  function observe({message}, ctx) {
    if (!recoverable(message, ctx) || pi.getSettings?.()?.compaction?.enabled === false) return
    attach()
    if (!restore) return
    hidden.add(message)
    pending = message
  }
  pi.on("message_update", observe)
  pi.on("message_end", observe)
  // Pi itself renders compaction failure, cancellation and retry exhaustion.
  const clear = event => { if (event.reason === "overflow") pending = undefined }
  pi.on("session_compact", clear)
  pi.on("session_compact_failed", clear)
  pi.on("agent_settled", (_, ctx) => {
    if (pending) ctx.ui.notify(pending.errorMessage, "error")
    pending = undefined
  })
  pi.on("session_shutdown", () => {
    restore?.()
    restore = pending = undefined
  })
}
