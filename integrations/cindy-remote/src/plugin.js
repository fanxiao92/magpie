import { createBackend } from "./backend.js"
import { untilCancelled } from "./recovery.js"
import { turnDeadline } from "./turn-deadline.js"
import { parseChat, chatResponse, errorResponse } from "./chat.js"
import { classifyFailure, clientError, createDiagnostics, diagnosticError } from "./diagnostics.js"

export const PROVIDER = "cindy-remote"
let announced = false
const MARKER = "cindy-encrypted-local-session"

export function createPlugin({ directory, magpie }, options = {}, deps = {}) {
  const make = deps.createBackend || createBackend
  const settings = { directory, ...(magpie?.holdReload && { holdReload: magpie.holdReload }), share: options.share, shareRegion: options.shareRegion }
  const backends = new Map()
  const catalogs = new Map()
  const failures = new WeakMap()
  async function closeBackends() {
    const draining = [...backends.values()]
    backends.clear()
    catalogs.clear()
    await Promise.allSettled(draining.map(async pending => (await pending).close()))
  }
  magpie?.onShutdown?.(closeBackends)
  const now = deps.now || Date.now
  const keyOf = metadata => JSON.stringify([metadata?.profile, metadata?.sourceDeviceId, metadata?.accountKey])
  async function backendOf(auth) {
    if (auth?.type !== "api" || auth.key !== MARKER || !auth.metadata?.accountKey || !auth.metadata?.profile) {
      throw clientError("Sign in to Cindy Remote in Magpie first", 401, "not_signed_in")
    }
    const key = keyOf(auth.metadata)
    if (!backends.has(key)) {
      // Initialization belongs to all waiters. A single cancelled request
      // cannot evict it, and a hung initializer cannot poison the cache.
      const guard = turnDeadline(undefined, deps.deadlines)
      const pending = untilCancelled(async () => {
        const backend = await make(auth.metadata, settings)
        if (guard.signal.aborted) { backend.close?.(); guard.signal.throwIfAborted() }
        return backend
      }, guard.signal).finally(guard.finish)
      backends.set(key, pending)
      pending.catch(() => { if (backends.get(key) === pending) backends.delete(key) })
    }
    return backends.get(key)
  }
  async function catalog(backend, force, signal, diagnostics, wanted) {
    signal?.throwIfAborted()
    const previous = failures.get(backend)
    const remaining = previous && previous.until - now()
    if (remaining > 0 && previous.revision === backend.catalogRevision?.()) {
      diagnostics?.stage("catalog_lookup")
      diagnostics?.mark({ catalog_circuit_open:true, catalog_backoff_ms:Math.ceil(remaining) })
      throw previous.error
    }
    let entry = catalogs.get(backend)
    if (entry?.rows && entry.revision === backend.catalogRevision?.() && now() < entry.expires) {
      if (wanted && !entry.rows.some(wanted)) force = true
      if (!force) {
        diagnostics?.mark({ catalog_cache_hit: true })
        return entry.rows
      }
    }
    diagnostics?.mark({ catalog_cache_hit: false })
    // A forced discovery supersedes a normal one. Late completions may
    // satisfy their original callers but cannot overwrite the newer entry.
    if (!entry?.pending || (force && !entry.force)) {
      const controller = new AbortController()
      entry = { controller, force, waiters: 0 }
      catalogs.set(backend, entry)
      entry.pending = Promise.resolve().then(() => backend.catalog(controller.signal, diagnostics, force)).then(rows => {
        if (catalogs.get(backend) === entry) failures.delete(backend)
        entry.rows = rows
        entry.expires = now() + 120_000
        entry.revision = backend.catalogRevision?.()
        return rows
      }, error => {
        // Count completed discoveries, not callers. A cancelled or superseded
        // refresh must never poison the next account or its fresh catalog.
        const { reason } = classifyFailure(error, controller.signal.aborted)
        if (catalogs.get(backend) === entry && reason === "connection_lost") {
          const step = Math.min((previous?.step ?? -1) + 1, 4)
          const delay = [5000,10000,30000,60000,120000][step]
          const safe = Object.assign(new Error("Agent-Net catalog temporarily unavailable"), {code:"NOT_CONNECTED"})
          failures.set(backend, { step, until:now()+delay, error:safe, revision:backend.catalogRevision?.() })
        }
        throw error
      }).finally(() => {
        delete entry.pending
        if (!entry.rows && catalogs.get(backend) === entry) catalogs.delete(backend)
      })
    }
    entry.waiters++
    let abort
    try {
      if (!signal) return await entry.pending
      const cancelled = new Promise((_, reject) => {
        abort = () => reject(signal.reason)
        signal.addEventListener("abort", abort, { once: true })
      })
      return await Promise.race([entry.pending, cancelled])
    } catch (error) {
      const delay = failures.get(backend)?.until - now()
      if (delay > 0) {
        diagnostics?.stage("catalog_lookup")
        diagnostics?.mark({ catalog_backoff_ms:Math.ceil(delay) })
      }
      throw error
    } finally {
      if (abort) signal.removeEventListener("abort", abort)
      if (--entry.waiters === 0 && entry.pending) {
        if (catalogs.get(backend) === entry) catalogs.delete(backend)
        entry.controller.abort()
      }
    }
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
            await closeBackends()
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
              if (!announced && !deps.diagnosticLog) {
                announced = true
                try { console.error('[cindy-remote] {"schema":1,"event":"adapter_serving"}') } catch { /* Optional diagnostics. */ }
              }
              const client = init?.signal || (input instanceof Request ? input.signal : undefined)
              const deadline = turnDeadline(client, deps.deadlines)
              const { signal } = deadline
              diagnostic = createDiagnostics({ write: deps.diagnosticLog, signal, deadline })
              diagnostic.stage("validation")
              let body
              try { body = JSON.parse(typeof init?.body === "string" ? init.body : input instanceof Request ? await untilCancelled(() => input.text(), signal) : "null") }
              catch { signal.throwIfAborted(); throw clientError("Invalid JSON request", 400, "invalid_json") }
              const inputChat = parseChat(body)
              if (inputChat.transcript.at(-1)?.role === "tool") diagnostic.mark({tool_result_pending:true})
              diagnostic.stage("authorization")
              diagnostic.authPhase("credential")
              const auth = await untilCancelled(() => getAuth(), signal)
              const backend = await untilCancelled(() => backendOf(auth), signal)
              diagnostic.authPhase()
              diagnostic.stage("catalog_lookup")
              const wanted = row => row.id === body.model || row.legacyId === body.model
              const route = (await catalog(backend, false, signal, diagnostic, wanted)).find(wanted)
              deadline.check()
              if (!route) throw Object.assign(diagnosticError("model_unavailable"), { status: 404 })
              if (route.toolCall === false && (inputChat.parsed.tools?.length || inputChat.transcript.some(m=>m.role==="tool" || m.tool_calls?.length))) {
                throw clientError("This shared ACP model accepts text only. Client tools are not authorized.",400,"unsupported_request")
              }
              const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
              const session = headers.get("x-magpie-session")
              const sessionKey = session && session.length <= 256 ? [session, headers.get("x-magpie-subagent")] : undefined
              return await chatResponse(body, route, backend, signal, diagnostic, sessionKey, options, inputChat)
            } catch (error) { return errorResponse(error, false, diagnostic) }
          },
        }
      },
    },
    provider: { id: PROVIDER,
      async models(_provider, { auth, signal, refresh } = {}) {
        if (!auth) return {}
        const guard = turnDeadline(signal, deps.deadlines)
        let rows
        try {
          const backend = await untilCancelled(() => backendOf(auth), guard.signal)
          guard.stage("catalog_lookup")
          rows = await catalog(backend, !!refresh, guard.signal)
          guard.check()
        } finally { guard.finish() }
        return Object.fromEntries(rows.map(row => [row.id, { id: row.id, name: row.name,
          api: { id: row.id, npm: "@ai-sdk/openai-compatible", url: "https://cindy-remote.invalid/v1" },
          limit: { context: row.context, output: row.output }, tool_call: row.toolCall !== false, reasoning: !!row.efforts?.length,
          variants: Object.fromEntries([...(row.efforts || []), ...(row.canDisableThinking ? ["none"] : [])].map(effort => [effort, { reasoningEffort: effort }])),
          capabilities: { toolcall: row.toolCall !== false }, tag: "Remote",
          temperature: false, attachment: !!row.supportsImageInput,
          modalities: { input: row.supportsImageInput ? ["text", "image"] : ["text"], output: ["text"] } }]))
      },
    },
  }
}
