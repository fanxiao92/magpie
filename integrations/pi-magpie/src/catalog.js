export const DEFAULT_URL = "http://127.0.0.1:3426/v1"

export function gatewayURL(value = DEFAULT_URL) {
  let url
  try { url = new URL(value) } catch { throw new Error("Magpie 地址无效，请填写完整的 http(s):// 地址") }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
    throw new Error("Magpie 使用 HTTPS 或本机 HTTP；地址中不能包含 key、用户名或查询参数")
  }
  url.pathname = url.pathname.replace(/\/+$/, "")
  if (!url.pathname || url.pathname === "/") url.pathname = "/v1"
  return url.href.replace(/\/$/, "")
}

const positive = (...values) => values.find(value => Number.isFinite(Number(value)) && Number(value) > 0)
const money = value => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) * 1_000_000 : 0

export function modelCatalog(value, baseUrl) {
  if (!Array.isArray(value?.data)) throw new Error("Magpie 返回的模型目录格式无效，原目录已保留")
  const seen = new Set(), models = [], skipped = []
  for (const row of value.data) {
    if (!row || typeof row.id !== "string" || !row.id.trim() || /[\u0000-\u001f\u007f]/.test(row.id) || seen.has(row.id)) continue
    seen.add(row.id)
    const output = row.modalities?.output
    if (Array.isArray(output) && output.length && !output.includes("text")) { skipped.push(row.id); continue }
    const contextWindow = Number(positive(row.context_window, row.context_length, row.max_input_tokens) || 32768)
    const maxTokens = Math.min(contextWindow, Number(positive(row.max_output_tokens, row.max_tokens) || 4096))
    const normalizeLevels = values => Array.isArray(values) ? [...new Set(values.map(value => typeof value === "string" ? value : value?.effort).filter(value => typeof value === "string"))] : []
    const declaredLevels = normalizeLevels(row.supported_reasoning_levels)
    const levels = declaredLevels.length ? declaredLevels : normalizeLevels(row.reasoning_levels)
    const tools = typeof row.tool_call === "boolean" ? row.tool_call : Array.isArray(row.supported_parameters) ? row.supported_parameters.includes("tools") : true
    const reasoning = row.reasoning === true
    const model = { type: "chat", id: row.id, name: row.magpie_label || row.display_name || row.name || row.id,
      provider: "magpie", api: "openai-completions", baseUrl,
      reasoning, input: row.modalities?.input?.includes("image") ? ["text", "image"] : ["text"],
      contextWindow, maxTokens,
      cost: { input: money(row.pricing?.prompt), output: money(row.pricing?.completion),
        cacheRead: money(row.pricing?.input_cache_read), cacheWrite: money(row.pricing?.input_cache_write) },
      compat: { supportsStore: false, supportsReasoningEffort: reasoning },
      magpie: { tools, ownedBy: row.owned_by || "", limitsKnown: !!positive(row.context_window, row.context_length),
        pricingKnown: !!row.pricing, textOnly: !tools && !row.modalities?.input?.includes("image"), reasoningLevels: levels },
    }
    if (reasoning && Array.isArray(levels) && levels.length) {
      model.thinkingLevelMap = Object.fromEntries(["minimal", "low", "medium", "high", "xhigh", "max"].map(level => [level, levels.includes(level) ? level : null]))
      if (levels.includes("none") || levels.includes("off")) model.thinkingLevelMap.off = levels.includes("none") ? "none" : "off"
      else if (row.owned_by === "cindy-remote") model.thinkingLevelMap.off = null
    }
    models.push(model)
  }
  return { models, skipped }
}

export async function fetchCatalog(baseUrl, key, { fetch = globalThis.fetch, signal } = {}) {
  signal?.throwIfAborted()
  let response
  try {
    response = await fetch(gatewayURL(baseUrl) + "/models", { redirect: "error", headers: { Authorization: `Bearer ${key}` },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000) })
  } catch {
    signal?.throwIfAborted()
    throw new Error("连接不上 Magpie，请启动网关；已有缓存模型可继续显示。用 /magpie status 查看地址")
  }
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 401 || response.status === 403) throw new Error("Magpie 拒绝了网关 key，请重新 /login magpie")
    throw new Error(`Magpie 模型目录请求失败（HTTP ${response.status}），原目录已保留`)
  }
  let value
  try { value = await response.json() } catch { throw new Error("Magpie 模型目录不是有效 JSON，原目录已保留") }
  // /v1/models can be the user's short exposed list. Magpie's scoped account
  // endpoint supplies every model on each enabled account, including unpicked
  // ones. Older gateways or keys without that permission keep the public list.
  let source = "public", discoveryNote = ""
  try {
    const full = await fetch(gatewayURL(baseUrl).replace(/\/v1$/, "") + "/v1/magpie/accounts?models=full", {
      redirect: "error", headers: { Authorization: `Bearer ${key}` },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
    })
    if (full.ok) {
      const accounts = await full.json()
      if (Array.isArray(accounts.data)) {
        const extra = accounts.data.filter(account => account.on !== false).flatMap(account => Array.isArray(account.models) ? account.models : []).filter(model => model && typeof model === "object")
        value = { data: [...value.data, ...extra] }
        source = "full"
      }
    } else { await full.body?.cancel(); discoveryNote = "当前网关仅允许读取公开目录；未开放的账户模型目录不可见" }
  } catch { signal?.throwIfAborted(); discoveryNote = "完整账户目录暂不可读，已保留网关公开的模型" }
  return { ...modelCatalog(value, gatewayURL(baseUrl)), source, discoveryNote }
}
