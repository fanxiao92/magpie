const suffix = /-ctx-([1-9]\d*)$/
const display = tokens => tokens % 1000 === 0 ? tokens / 1000 + "K" : String(tokens)

// The gateway owns tier discovery. Never fabricate a route from user input or
// confuse a requested limit with the supplier's confirmed working context.
export async function selectContext(pi, ctx, models, arg) {
  const current = ctx.model
  if (current?.provider !== "magpie" || !current.id.startsWith("cindy-remote/"))
    return ctx.ui.notify("请先在 /model 选择 Magpie 的 Cindy Remote 模型。", "warning")
  if (!ctx.isIdle()) return ctx.ui.notify("请在当前回合结束后切换上下文。", "warning")
  const base = current.id.replace(suffix, "")
  const family = models.filter(m => m.provider === "magpie" &&
    (m.id === base || (m.id.replace(suffix, "") === base && m.id === base + "-ctx-" + m.contextWindow)))
  const standard = family.find(m => m.id === base)
  if (!standard) return ctx.ui.notify("没有找到该模型的默认档，请先 /magpie refresh。", "warning")
  const tiers = [standard, ...family.filter(m => m !== standard).sort((a, b) => a.contextWindow - b.contextWindow)]
  const labels = tiers.map(m => display(m.contextWindow) +
    (m === standard ? " · 模型默认" : " · 请求值，需远端确认，费用可能增加") +
    (m.id === current.id ? " · 当前选择" : ""))
  const query = arg.trim().toLowerCase()
  let target
  if (!query && ctx.hasUI) {
    const choice = await ctx.ui.select("本会话上下文窗口", labels)
    if (!choice) return
    target = tiers[labels.indexOf(choice)]
  } else {
    target = query === "default" ? standard :
      tiers.find(m => query === display(m.contextWindow).toLowerCase() || query === String(m.contextWindow))
  }
  if (!target) return ctx.ui.notify("可用档位（/magpie context <档位>）\n" + labels.join("\n") + "\n目录有变动时请 /magpie refresh。", "warning")
  if (target.id !== current.id) {
    const thinking = pi.getThinkingLevel()
    if (target.thinkingLevelMap?.[thinking] === null || (thinking !== "off" && !target.reasoning))
      return ctx.ui.notify("目标档位不支持当前思考级别，已保留原选择。", "warning")
    if (!await pi.setModel(target)) return ctx.ui.notify("切换失败，请先 /login magpie。", "warning")
    if (pi.getThinkingLevel() !== thinking) pi.setThinkingLevel(thinking)
  }
  if (target === standard) return ctx.ui.notify("当前选择模型默认窗口 " + display(target.contextWindow) + "。", "info")
  ctx.ui.notify("已选择 " + display(target.contextWindow) + " 请求档，费用可能增加。下一次请求由网关核验，若远端不支持，请用 /magpie context default 恢复默认。", "warning")
}
