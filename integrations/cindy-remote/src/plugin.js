import { createBackend } from "./backend.js"
import { readChat, chatResponse, errorResponse } from "./chat.js"
import { clientError, createDiagnostics, diagnosticError } from "./diagnostics.js"

export const PROVIDER = "cindy-remote"
const MARKER = "cindy-encrypted-local-session"

export function createPlugin({ directory }, options = {}, deps = {}) {
  const make = deps.createBackend || createBackend
  const settings = { directory, share: options.share, shareRegion: options.shareRegion }
  const backends = new Map()
  const catalogs = new Map()
  const keyOf = metadata => JSON.stringify([metadata?.profile, metadata?.sourceDeviceId, metadata?.accountKey])
  async function backendOf(auth) {
    if (auth?.type !== "api" || auth.key !== MARKER || !auth.metadata?.accountKey || !auth.metadata?.profile) {
      throw clientError("Sign in to Cindy Remote in Magpie first", 401, "not_signed_in")
    }
    const key = keyOf(auth.metadata)
    if (!backends.has(key)) backends.set(key, make(auth.metadata, settings))
    try { return await backends.get(key) }
    catch (error) { backends.delete(key); throw error }
  }
  async function catalog(backend, force, signal, diagnostics) {
    let entry = catalogs.get(backend)
    diagnostics?.mark({ catalog_cache_hit: !!entry && !force && Date.now() - entry.at <= 30_000 })
    if (force || !entry || Date.now() - entry.at > 30_000) {
      const rows = await backend.catalog(signal, diagnostics)
      entry = { rows, at: Date.now() }
      catalogs.set(backend, entry)
    }
    return entry.rows
  }
  return {
    config: async config => {
      config.provider ||= {}
      config.provider[PROVIDER] = { name: "Cindy Remote", npm: "@ai-sdk/openai-compatible",
        api: "https://cindy-remote.invalid/v1", models: {} }
    },
    auth: {
      provider: PROVIDER, single: true, maxConcurrency: 1,
      methods: [{ type: "api", label: "Use current Cindy login (Windows)", labels: { zh: "复用本机 Cindy 登录（Windows）" }, keyless: true,
        async authorize() {
          let backend
          try {
            backend = await make({ profile: options.profile, sourceDeviceId: options.sourceDeviceId }, settings)
            await backend.authorize()
            const metadata = backend.metadata
            for (const promise of backends.values()) (await promise).close()
            backends.clear(); catalogs.clear()
            backends.set(keyOf(metadata), Promise.resolve(backend))
            return { type: "success", key: MARKER, metadata }
          } catch {
            backend?.close()
            return { type: "failed", error: "Cannot use the current Cindy login. Check its Windows profile and signed-in account." }
          }
        } }],
      async loader(getAuth) {
        return { apiKey: MARKER, baseURL: "https://cindy-remote.invalid/v1",
          async fetch(input, init) {
            let diagnostic
            try {
              const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url)
              const method = init?.method || (input instanceof Request ? input.method : "GET")
              if (method !== "POST" || !url.pathname.endsWith("/chat/completions")) return Response.json({ error: { message: "Unsupported Cindy endpoint" } }, { status: 404 })
              diagnostic = createDiagnostics({ write: deps.diagnosticLog })
              diagnostic.stage("validation")
              let body
              try { body = JSON.parse(typeof init?.body === "string" ? init.body : input instanceof Request ? await input.text() : "null") }
              catch { throw clientError("Invalid JSON request", 400, "invalid_json") }
              readChat(body)
              diagnostic.stage("authorization")
              const backend = await backendOf(await getAuth())
              const signal = init?.signal || (input instanceof Request ? input.signal : undefined)
              diagnostic.signal(signal)
              diagnostic.stage("catalog_lookup")
              const route = (await catalog(backend, false, signal, diagnostic)).find(row => row.id === body.model || row.legacyId === body.model)
              if (!route) throw Object.assign(diagnosticError("model_unavailable"), { status: 404 })
              return await chatResponse(body, route, backend, signal, diagnostic)
            } catch (error) { return errorResponse(error, false, diagnostic) }
          },
        }
      },
    },
    provider: { id: PROVIDER,
      async models(_provider, { auth, signal, refresh } = {}) {
        if (!auth) return {}
        const backend = await backendOf(auth)
        const rows = await catalog(backend, !!refresh, signal)
        return Object.fromEntries(rows.map(row => [row.id, { id: row.id, name: row.name,
          api: { id: row.id, npm: "@ai-sdk/openai-compatible", url: "https://cindy-remote.invalid/v1" },
          limit: { context: row.context, output: row.output }, tool_call: true, reasoning: !!row.efforts?.length,
          variants: Object.fromEntries([...(row.efforts || []), ...(row.canDisableThinking ? ["none"] : [])].map(effort => [effort, { reasoningEffort: effort }])),
          capabilities: { toolcall: true }, tag: "Remote",
          temperature: false, attachment: false, modalities: { input: ["text"], output: ["text"] } }]))
      },
    },
  }
}
