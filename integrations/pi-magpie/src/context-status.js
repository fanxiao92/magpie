const count = n => Number.isSafeInteger(n) && n >= 0
const positive = n => count(n) && n > 0 && n <= 2147483647

// Only persist documented measurements, never the raw vendor frame.
export function snapshot(value) {
  if (!count(value?.epoch)) return
  const result = { epoch: value.epoch }
  if (count(value.tokens)) result.tokens = value.tokens
  else if (positive(value.estimated_tokens)) {
    result.estimated_tokens = value.estimated_tokens
  }
  if (count(value.window) && value.window > 0) result.window = value.window
  // Both fields must refer to the same request. Legacy preflight counts
  // describe an earlier input, possibly after it was shortened.
  if (positive(value.rebuild_tokens) && positive(value.rebuild_limit)) {
    result.rebuild_tokens = value.rebuild_tokens
    result.rebuild_limit = value.rebuild_limit
  }
  if (value.epoch > 0) {
    if (["manual", "auto"].includes(value.trigger)) result.trigger = value.trigger
    for (const field of ["pre_tokens", "post_tokens", "at_ms"]) {
      if (count(value[field])) result[field] = value[field]
    }
  }
  return result
}

function current(message,model) {
  if (model?.provider !== "magpie" || !model.id?.startsWith("cindy-remote/") ||
      message?.role !== "assistant" || message.provider !== model.provider || message.model !== model.id ||
      !["stop","toolUse","length"].includes(message.stopReason)) return
  return snapshot(message.usage?.cindyContext)
}
function latest(branch) {
  return branch.findLast(entry => entry.type === "compaction" || entry.type === "branch_summary" ||
    (entry.type === "message" && entry.message.role === "assistant"))
}

const percent = (tokens,limit) => (100 * tokens / limit).toFixed(1) + "%"
function gauge(tokens,limit) {
  if (tokens === undefined) return limit ? "未知 / " + limit + " tokens" : "未知"
  return tokens + " / " + (limit ?? "未知") + " tokens" + (limit ? "（" + percent(tokens,limit) + "）" : "")
}
function localTime(value) {
  if (!count(value) && typeof value !== "string") return ""
  const d = new Date(value)
  if (!Number.isFinite(d.getTime())) return ""
  const two = n => String(n).padStart(2,"0")
  return " · " + d.getFullYear() + "-" + two(d.getMonth()+1) + "-" + two(d.getDate()) +
    " " + [d.getHours(),d.getMinutes(),d.getSeconds()].map(two).join(":")
}

export function usageStatus(model,branch) {
  if (model?.provider !== "magpie" || !model.id?.startsWith("cindy-remote/")) return "当前模型不是 Cindy Remote。"
  const tip = latest(branch)
  const local = branch.filter(entry => entry.type === "compaction")
  const localLine = "Pi 本地压缩 " + local.length + " 次" + localTime(local.at(-1)?.timestamp)
  if (tip?.type === "compaction") return "Pi 已在本地压缩，等待新的远端用量。\n" + localLine
  const info = current(tip?.message,model)
  if (!info) return "当前分支暂无此模型的远端上下文数据。\n" + localLine
  const live = info.tokens ?? info.estimated_tokens
  const label = info.estimated_tokens ? "工具交接上下文（估算）" : info.tokens !== undefined ? "远端上下文（实测）" : "远端上下文"
  const {rebuild_tokens:tokens,rebuild_limit:limit} = info
  const lines = ["当前分支 · 最近一次模型回复", label + " " + gauge(live,info.window),
    "本地完整重建（估算） " + gauge(tokens,limit)]
  if (tokens !== undefined) {
    if (live !== undefined) lines.push("重建与远端差值 " + (tokens > live ? "+" : "") + (tokens-live) + " tokens")
    const threshold = limit - Math.floor(limit / 10)
    lines.push("重建保护线 " + threshold + " tokens（90%）" +
      (tokens >= threshold ? "。优先续接，无法安全重建时先用 /compact。" : ""))
    const left = limit-tokens
    lines.push(left > 0 ? "重建剩余 " + left + " tokens" : left === 0 ? "完整重建已达到窗口上限" :
      "完整重建预计超出 " + (-left) + " tokens")
  }
  if (!info.epoch) lines.push("远端尚未报告压缩。")
  else {
    const trigger = info.trigger === "manual" ? "（手动）" : info.trigger === "auto" ? "（自动）" : ""
    lines.push("远端压缩 " + info.epoch + " 次" + trigger + localTime(info.at_ms))
    if (info.pre_tokens !== undefined && info.post_tokens !== undefined) {
      lines.push("上次远端压缩 " + info.pre_tokens + " → " + info.post_tokens + " tokens")
    }
  }
  lines.push(localLine)
  return lines.join("\n")
}

// Keep native remote usage and the projected local branch independent.
// Only the gateway knows whether the live run or an exact checkpoint can
// continue. Pi handles its explicit preflight overflow with native compaction.
export function installRebuildWarning(pi) {
  let peaks = [0,0]
  const reset = () => { peaks = [0,0] }
  function observe(message,ctx) {
    if (!ctx.hasUI || ctx.mode !== "tui") return
    const info = current(message,ctx.model)
    if (!info) return
    const warnings = []
    function check(index,tokens,limit) {
      if (!positive(limit) || !count(tokens)) return
      const level = tokens >= limit ? 3 : tokens*10 >= limit*9 ? 2 : tokens*10 >= limit*8 ? 1 : 0
      if (tokens*100 < limit*75) peaks[index] = 0
      else if (tokens*100 < limit*85) peaks[index] = Math.min(1,peaks[index])
      if (level <= peaks[index]) return
      peaks[index] = level
      const status = level === 3 ? "已达到或超过窗口上限" : level === 2 ? "已达到保护线" : "接近保护线"
      const label = index === 0 ? "本地完整重建预计占用 " : "远端上下文占用" + (info.estimated_tokens ? "（估算）" : " ")
      warnings.push(label + percent(tokens,limit) + "，" + status)
    }
    check(0,info.rebuild_tokens,info.rebuild_limit)
    check(1,info.tokens ?? info.estimated_tokens,info.window)
    if (warnings.length) ctx.ui.notify(warnings.join("。") +
      "。可用 /magpie usage 查看。正常续接不受重建预算影响，工具结束后可用 /compact。","warning")
  }
  pi.on("message_end",({message},ctx) => observe(message,ctx))
  for (const event of ["session_compact","session_shutdown","model_select"]) pi.on(event,reset)
  for (const event of ["session_start","session_tree"]) pi.on(event,(_,ctx) => {
    reset()
    if (ctx.hasUI && ctx.mode === "tui") observe(latest(ctx.sessionManager.getBranch())?.message,ctx)
  })
}
