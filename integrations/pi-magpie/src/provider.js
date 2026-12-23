import { withToolImages } from "./tool-images.js"
import { withRemoteContext } from "./remote-context.js"
import { gatewayURL, DEFAULT_URL, fetchCatalog } from "./catalog.js"
import { credentialScope } from "./storage.js"
import { profileStream } from "./profile.js"

// Keep the Pi conversation identity independent of cache retention. Never
// synthesize a shared key for callers without a usable session ID.
function withSession(model, context, options, getTurnSessionId) {
  for (const headers of [options?.headers, model.headers]) {
    if (Object.keys(headers ?? {}).some(name => name.toLowerCase() === "x-magpie-session")) return { options, source: "header" }
  }
  // Compactions, branch summaries and background calls must not borrow a
  // foreground identity. Only an active tool turn can use SessionManager.
  const fromTurn = options?.sessionId === undefined && context.tools?.length > 0
  const id = fromTurn ? getTurnSessionId?.(model.id) : options?.sessionId
  if (typeof id !== "string" || !/^[A-Za-z0-9._:-]{1,256}$/.test(id)) {
    return { options, source: id === undefined ? "missing" : "invalid" }
  }
  return { options: { ...options, headers: { ...options?.headers, "X-Magpie-Session": id } },
    source: fromTurn ? "turn" : "options" }
}

export function createMagpieProvider({ connection = {}, initialCache, readCredential, saveConnection = async () => {},
  saveCache = async () => {}, fetch, streams, normalizeContext, getCurrentSystemPrompt, now = Date.now, profileLog, getTurnStartedAt, getTurnSessionId }) {
  let configuredURL = gatewayURL(connection.baseUrl || DEFAULT_URL)
  let models = [], skipped = [], checkedAt = 0, scope, lastError = "", discoveryNote = "", catalogSource = "public"
  const keyOf = credential => credential?.type === "api_key" ? credential.key : undefined
  const urlOf = credential => gatewayURL(credential?.env?.MAGPIE_BASE_URL || configuredURL)
  const current = () => readCredential?.() || (process.env.PI_MAGPIE_API_KEY ? { type: "api_key", key: process.env.PI_MAGPIE_API_KEY,
    env: { MAGPIE_BASE_URL: process.env.PI_MAGPIE_BASE_URL || configuredURL } } : undefined)
  const first = current()
  if (first && initialCache?.scope === credentialScope(urlOf(first), keyOf(first)) && Array.isArray(initialCache.models)) {
    models = initialCache.models; skipped = initialCache.skipped || []; checkedAt = initialCache.checkedAt || 0; scope = initialCache.scope
    discoveryNote = initialCache.discoveryNote || ""; catalogSource = initialCache.source || "public"
  }
  async function discover(credential, { signal, publish, force = false } = {}) {
    const key = keyOf(credential)
    if (!key) return
    const baseUrl = urlOf(credential), requestedScope = credentialScope(baseUrl, key)
    if (!force && requestedScope === scope && now() - checkedAt < 60_000) return
    try {
      const catalog = await fetchCatalog(baseUrl, key, { fetch, signal })
      signal?.throwIfAborted()
      const next = { version: 1, scope: requestedScope, baseUrl, checkedAt: now(), ...catalog }
      const update = () => { models = catalog.models; skipped = catalog.skipped; scope = requestedScope; checkedAt = next.checkedAt; lastError = ""; discoveryNote = catalog.discoveryNote; catalogSource = catalog.source }
      const accepted = publish ? await publish({ update }) : (update(), true)
      if (accepted) await saveCache(next)
    } catch (error) { lastError = error.message; throw error }
  }
  function allowed(rows, credential = current()) {
    const key = keyOf(credential)
    return key && credentialScope(urlOf(credential), key) === scope ? rows : []
  }
  const available = () => allowed(models)
  function contextFor(model, context) {
    const capability = models.find(row => row.id === model.id)?.magpie || model.magpie
    if (capability?.tools !== false) return context
    // The tool-less model can still read prior tool activity after a model
    // switch. Tools remain a client capability; none is offered on this call.
    const messages = context.messages.filter(row => row.role !== "system").map(row => {
      if (row.role === "toolResult") return { role: "user", content: [{ type: "text", text: `Tool result (${row.toolName || row.toolCallId}):\n` + row.content.filter(b => b.type === "text").map(b => b.text).join("\n") }], timestamp: row.timestamp }
      if (row.role === "assistant" && row.content.some(b => b.type === "toolCall")) return { ...row, content: row.content.map(b => b.type === "toolCall" ? { type: "text", text: `[Tool call ${b.name}: ${JSON.stringify(b.arguments)}]` } : b), stopReason: "stop" }
      return row
    })
    return normalizeContext({ systemPrompt: getCurrentSystemPrompt(context.messages) + "\nThis model is in text mode. Local tool execution is unavailable for this request.", tools: [], messages })
  }
  function stream(method, model, context, options) {
    const normalized = contextFor(model, context)
    const start = given => streams[method](model, normalized, withToolImages(model, normalized, given))
    if (!model.id.startsWith("cindy-remote/")) return start(options)
    const scoped = withSession(model, context, options, getTurnSessionId)
    const run = given => withRemoteContext(start, given)
    return profileLog
      ? profileStream(run, scoped.options, { write: profileLog, model: model.id, messageCount: context.messages?.length || 0,
        toolCount: context.tools?.length || 0, turnStartedAt: getTurnStartedAt?.(), sessionSource: scoped.source }) : run(scoped.options)
  }
  const provider = {
    id: "magpie", name: "Magpie · 全部网关模型", baseUrl: configuredURL,
    auth: { apiKey: {
      name: "连接 Magpie 网关",
      async login(interaction) {
        const endpoint = await interaction.prompt({ type: "select", message: "连接哪个 Magpie？", options: [
          { id: "current", label: `当前网关：${configuredURL}` }, { id: "custom", label: "输入其他网关地址" },
        ] })
        const enteredURL = endpoint === "custom" ? await interaction.prompt({ type: "text", message: "Magpie Base URL", placeholder: "https://gateway.example/v1" }) : configuredURL
        const baseUrl = gatewayURL(enteredURL.trim() || configuredURL)
        const local = ["127.0.0.1", "localhost", "[::1]"].includes(new URL(baseUrl).hostname)
        const keyMode = local ? await interaction.prompt({ type: "select", message: "网关验证方式", options: [
          { id: "default", label: "使用本机默认 key（magpie）" }, { id: "custom", label: "填写自定义网关 key" },
        ] }) : "custom"
        const enteredKey = keyMode === "custom" ? await interaction.prompt({ type: "secret", message: "Magpie 网关 key" }) : "magpie"
        const key = enteredKey.trim() || (local ? "magpie" : "")
        if (!key || /[\u0000-\u001f\u007f]/.test(key)) throw new Error("请填写有效的 Magpie 网关 key")
        const credential = { type: "api_key", key, env: { MAGPIE_BASE_URL: baseUrl } }
        await discover(credential, { signal: interaction.signal, force: true })
        await saveConnection({ version: 1, baseUrl })
        configuredURL = baseUrl
        interaction.notify({ type: "info", message: `已连接 Magpie，发现 ${models.length} 个聊天模型。使用 /model 选择；以后新增模型可用 /magpie refresh 更新。` })
        return credential
      },
      async check({ credential, ctx }) {
        const key = keyOf(credential) || await ctx.env("PI_MAGPIE_API_KEY")
        return key ? { type: "api_key", source: "Magpie 网关" } : undefined
      },
      async resolve({ credential, ctx }) {
        const key = keyOf(credential) || await ctx.env("PI_MAGPIE_API_KEY")
        const baseUrl = gatewayURL(credential?.env?.MAGPIE_BASE_URL || await ctx.env("PI_MAGPIE_BASE_URL") || configuredURL)
        return key ? { auth: { apiKey: key, baseUrl }, source: "Magpie 网关" } : undefined
      },
    } },
    // Pi owns login persistence and may publish a just-signed-in credential
    // before its file write settles. Filter with that authoritative credential,
    // not a stale disk read during the model picker's refresh.
    getModels: () => models,
    filterModels: (rows, credential) => allowed(rows, credential || current()),
    refreshModels: async context => { if (context.allowNetwork) await discover(context.credential || current(), context) },
    stream: (model, context, options) => stream("stream", model, context, options),
    streamSimple: (model, context, options) => stream("streamSimple", model, context, options),
  }
  return { provider, refresh: (options = {}) => discover(current(), options),
    status: () => ({ baseUrl: urlOf(current()), authenticated: !!keyOf(current()), modelCount: available().length,
      toolModels: available().filter(m => m.magpie.tools).length, skipped, checkedAt, lastError, discoveryNote, catalogSource }),
  }
}
