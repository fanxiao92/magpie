import { AssistantMessageComponent, InteractiveMode, getAgentDir, readStoredCredential, type ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { normalizeContext, getCurrentSystemPrompt, openAICompletionsApi } from "@earendil-works/pi-ai"
import { join } from "node:path"
import { appendFile } from "node:fs/promises"
import { createMagpieProvider } from "../src/provider.js"
import { installQuietOverflow } from "../src/quiet-overflow.js"
import { installRebuildWarning, usageStatus } from "../src/remote-context.js"
import { selectContext } from "../src/context.js"
import { readJSON, writeJSON } from "../src/storage.js"

export default async function magpieExtension(pi: ExtensionAPI) {
  installQuietOverflow(pi, AssistantMessageComponent, InteractiveMode)
  installRebuildWarning(pi)
  const directory = getAgentDir(), configPath = join(directory, "magpie.json"), cachePath = join(directory, "magpie-models-cache.json")
  const connection = await readJSON(configPath, {})
  let turnStartedAt: number | undefined
  let turnSession: { model: string; id: string } | undefined
  const profiling = !/^(0|false|no)$/i.test(process.env.PI_MAGPIE_PROFILE || "")
  const writeProfile = (record: object) => appendFile(join(directory, "magpie-profile.jsonl"), JSON.stringify(record) + "\n", { encoding: "utf8", mode: 0o600 }).catch(() => {})
  let lastProfile: { profile_id: string; diagnostic_id?: string } | undefined
  const toolTimes = new Map<string, { at: number; started_at_ms: number; tool_kind: string; profile_id: string; diagnostic_id?: string }>()
  const api = createMagpieProvider({ connection, initialCache: await readJSON(cachePath, undefined), streams: openAICompletionsApi(),
    normalizeContext, getCurrentSystemPrompt,
    readCredential: () => readStoredCredential("magpie", join(directory, "auth.json")),
    saveConnection: value => writeJSON(configPath, value), saveCache: value => writeJSON(cachePath, value),
    profileLog: profiling ? record => {
      lastProfile = { profile_id: record.profile_id, diagnostic_id: record.diagnostic_id }
      return writeProfile(record)
    } : undefined,
    getTurnStartedAt: () => turnStartedAt,
    getTurnSessionId: (model: string) => turnSession?.model === model ? turnSession.id : undefined,
  })
  const clearTurn = () => { turnStartedAt = undefined; turnSession = undefined }
  pi.on("turn_start", (_, ctx) => {
    turnStartedAt = performance.now()
    turnSession = ctx.model?.provider === "magpie" ? { model: ctx.model.id, id: ctx.sessionManager.getSessionId() } : undefined
  })
  pi.on("turn_end", clearTurn)
  pi.on("session_start", clearTurn)
  pi.on("session_shutdown", clearTurn)
  pi.on("tool_execution_start", (event, ctx) => {
    if (!profiling || !lastProfile || ctx.model?.provider !== "magpie" || !ctx.model.id.startsWith("cindy-remote/")) return
    toolTimes.set(event.toolCallId, { ...lastProfile, at: performance.now(), started_at_ms: Date.now(),
      tool_kind: ["read", "bash", "edit", "write", "grep", "find", "ls"].includes(event.toolName) ? event.toolName : "other" })
  })
  pi.on("tool_execution_end", event => {
    const value = toolTimes.get(event.toolCallId)
    if (!value) return
    toolTimes.delete(event.toolCallId)
    const { at, ...safe } = value
    return writeProfile({ schema: 1, ...safe, event: "tool_complete", elapsed_ms: Math.max(0, Math.round(performance.now() - at)), failed: event.isError === true })
  })
  pi.on("agent_end", () => { clearTurn(); toolTimes.clear(); lastProfile = undefined })
  if (api.status().authenticated && !/^(1|true|yes)$/i.test(process.env.PI_OFFLINE || "")) {
    try { await api.refresh() } catch (error: any) { process.stderr.write(`[magpie] ${error.message}\n`) }
  }
  pi.registerProvider(api.provider)
  pi.registerCommand("magpie", { description: "Magpie：status | models | refresh | usage | context [default|436k|872k]", handler: async (args, ctx) => {
    const action = args.trim() || "status"
    if (action === "usage") {
      ctx.ui.notify(usageStatus(ctx.model, ctx.sessionManager.getBranch()), "info")
    } else if (/^context(?:\s|$)/.test(action)) {
      if (!api.status().authenticated) { ctx.ui.notify("请先 /login magpie", "warning"); return }
      await selectContext(pi, ctx, api.provider.getModels(), action.slice("context".length))
    } else if (action === "refresh") {
      if (!api.status().authenticated) { ctx.ui.notify("请先 /login magpie", "warning"); return }
      await api.refresh({ force: true, signal: ctx.signal })
      pi.registerProvider(api.provider)
      ctx.ui.notify(`Magpie 已刷新，共 ${api.status().modelCount} 个模型。打开 /model 选择。`, "info")
    } else if (action === "models") {
      if (!api.status().authenticated) { ctx.ui.notify("请先 /login magpie", "warning"); return }
      const lines = api.provider.getModels().map(model => `${model.name}${model.magpie.tools ? "" : " [文本模式]"}\n${model.id}`)
      ctx.ui.notify(lines.join("\n\n") || "暂无模型。请 /login magpie，或在 Magpie 启用供应商后 /magpie refresh", "info")
    } else {
      const status = api.status()
      const skipped = status.skipped.length ? `\n另有 ${status.skipped.length} 个图片生成、音频或其他非聊天模型，保留在 Magpie 的对应功能中。` : ""
      ctx.ui.notify(`${status.baseUrl}\n${status.authenticated ? "已登录" : "未登录：/login magpie"} · ${status.modelCount} 个聊天模型 · ${status.toolModels} 个支持工具\n${status.lastError || status.discoveryNote || "已读取完整目录。新增或移除模型后可 /magpie refresh；用 /model 切换。"}${skipped}`, "info")
    }
  } })
  pi.on("session_start", async (_event, ctx) => {
    if (!api.status().authenticated && ctx.hasUI) ctx.ui.notify("Magpie 已安装：输入 /login 并选择 Magpie，即可自动加载网关全部模型。", "info")
  })
  pi.on("model_select", async (event, ctx) => {
    const selected = event.model.provider === "magpie" ? api.provider.getModels().find(model => model.id === event.model.id) : undefined
    if (selected?.magpie?.tools === false && ctx.hasUI) {
      ctx.ui.notify("这个 Magpie 模型目前提供文本对话，已自动关闭本次模型请求的工具；支持工具的模型会保留 Pi 工具循环。", "info")
    }
  })
}
