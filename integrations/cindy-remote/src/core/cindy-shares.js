import { createHash } from "node:crypto";
import WebSocket from "ws";
import manifest from "../../package.json" with { type: "json" };
import { createAgentNetRoutes } from "../agent-net.js";
import { createGuestRouter } from "../guest-execution.js";
import { CINDY_CN, CINDY_GLOBAL, cindyRequest, resolveCindyAuthorization } from "./cindy-account.js";
import { DeviceLinkClient, providerShareHostPeer, createProviderShareApi, PROVIDER_SHARE_RELAY_CAPABILITY, REMOTE_AGENT_CHANNEL } from "./cindy-upstream/link.js";

const SHARE_CAPABILITY = PROVIDER_SHARE_RELAY_CAPABILITY;
const HASH = text => createHash("sha256").update(text).digest("hex");

async function responseJson(response, label) {
  if (!response.ok) {
    let code;
    try {
      const value = await response.json();
      const candidate = value?.error?.code ?? value?.code;
      if (typeof candidate === "string" && /^[A-Z0-9_]{1,80}$/.test(candidate)) code = candidate;
    } catch { /* Response details may contain private data; never echo them. */ }
    throw Object.assign(new Error(`${label}: HTTP ${response.status}${code ? ` (${code})` : ""}`),
      { upstreamStatus: response.status, ...(code ? { code } : {}) });
  }
  return response.json();
}

export async function receivedShares(account, runtime, { region = account.endpoints.region, signal, diagnostics, wait } = {}) {
  if (region === account.endpoints.region && !account.guestOnly) {
    const api = createProviderShareApi({ captureScope: () => ({ isCurrent: () => !signal?.aborted }),
      request: (path, options) => cindyRequest(account, runtime, path, { ...options, signal, shareList:true, diagnostics, wait }) });
    return { shares: await api.listReceived(), endpoints: account.endpoints,
      authorizationScheme: "Bearer", getToken: async () => (await resolveCindyAuthorization(account, runtime, { signal }))?.auth.apiKey ?? null };
  }
  const endpoints = region === "cn" ? CINDY_CN : CINDY_GLOBAL;
  const getSession = async () => {
    signal?.throwIfAborted();
    const authorization = await resolveCindyAuthorization(account, runtime, { signal });
    if (!authorization?.auth.apiKey) throw new Error("Sign in to your receiving account first");
    const identity = await responseJson(await account.fetch(account.endpoints.auth + "/api/me/identity-card", {
      method: "POST", redirect: "error", signal: signal ?? AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${authorization.auth.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ audience: "cindy-provider-share", purpose: "share-session", nonce: HASH(account.device.id) }),
    }), "Cindy identity card");
    if (typeof identity.card !== "string") throw new Error("Invalid identity card response");
    // Only the short-lived account identity card crosses the region boundary.
    // The receiving account's bearer/refresh token stays in its own auth realm.
    const session = await responseJson(await account.fetch(endpoints.link + "/api/device-link/provider-shares/x/session", {
      method: "POST", redirect: "error", signal: signal ?? AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identityCard: identity.card, deviceId: account.device.id,
        deviceName: account.device.name, platform: process.platform }),
    }), "Cross-region share session");
    if (!Array.isArray(session.shares)) throw new Error("Invalid share session response");
    if (session.shares.length && (typeof session.credential !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(session.credential))) {
      throw new Error("No valid cross-region connection grant");
    }
    return session;
  };
  let session = await getSession();
  return { shares: session.shares, endpoints, authorizationScheme: "ProviderShareGuest", getToken: async () => {
    if (Date.parse(session.expiresAt) - Date.now() < 60_000) session = await getSession();
    return session.credential ?? null;
  } };
}

const sharedTransports = new WeakMap();
const closedSharedAccounts = new WeakSet();

function waitForCaller(promise, signal) {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

function shareClient(account, session, transport) {
  return new DeviceLinkClient({
    getWsUrl: () => session().endpoints.link.replace(/^http/, "ws") + "/api/device-link/ws",
    authorizationScheme: session().authorizationScheme, getToken: () => session().getToken(),
    getHello: () => ({ deviceName: account.device.name, platform: process.platform, appVersion: manifest.version,
      remoteControlEnabled: false, busy: false, capabilities: [SHARE_CAPABILITY] }),
    createWebSocket: (url, headers) => new WebSocket(url, { headers }),
    peerFailurePolicy: "isolate-peer", ...transport,
  });
}

async function invokeShare(client, peer, channel, args, timeoutMs) {
  const result = await client.invoke(peer, { channel, args }, timeoutMs);
  if (!result.ok) throw Object.assign(new Error(`${result.error?.code ?? "REMOTE_ERROR"}: ${result.error?.message ?? "Remote share request failed"}`),
    { code: result.error?.code ?? "REMOTE_ERROR",
      ...(channel === REMOTE_AGENT_CHANNEL && args[0]?.op === "open"
        ? { upstreamStatus: result.error?.upstreamStatus ?? result.error?.status ?? result.error?.statusCode,
            ...(result.error?.retryable === false ? { retryable: false } : {}),
            ...(result.error?.inFlight === true ? { inFlight: true } : {}) } : {}) });
  return result.result;
}

function stopTransport(state) {
  if (state.closed) return state.stopping;
  state.closed = true;
  const stop = () => {
    for (const peer of state.peers) state.client.closeLink(peer, "user");
    state.routes.close();
    if (state.started) state.client.stop();
  };
  const drain = state.router.stop();
  if (drain) state.stopping = drain.finally(stop);
  else stop();
  return state.stopping;
}

export function closeSharedConnections(account) {
  closedSharedAccounts.add(account);
  const state = sharedTransports.get(account);
  if (!state) return;
  sharedTransports.delete(account);
  return stopTransport(state);
}

async function readySharedPeer(account, state, peer, signal, refresh = false, handshakeMs = 20_000) {
  const { client } = state;
  const check = () => {
    signal?.throwIfAborted();
    if (state.closed) throw Object.assign(new Error("Shared transport is closed"), { code: "NOT_CONNECTED" });
  };
  check();
  // Catalog discovery and concurrent turns share only same-peer handshakes.
  if (!state.linked && !state.started) {
    state.client.start();
    state.started = true;
  }
  if (!state.online) {
    const pending = Promise.resolve(client.waitUntilOnline(15_000));
    state.online = pending;
    const clear = () => { if (state.online === pending) state.online = undefined; };
    pending.then(clear, clear);
  }
  await waitForCaller(state.online, signal);
  check();
  if (state.linked) {
    await state.authorize(peer, signal);
    check();
  }
  if (refresh || state.opening.has(peer) || !client.isLinkReady(peer)) {
    let opening = state.opening.get(peer);
    if (!opening) {
      state.peers.add(peer);
      opening = client.openLink(peer, { controllerName: account.device.name, protocolVersion: 1, appVersion: manifest.version,
        capabilities: [SHARE_CAPABILITY] }, handshakeMs);
      state.opening.set(peer, opening);
      const clear = () => { if (state.opening.get(peer) === opening) state.opening.delete(peer); };
      opening.then(clear, clear);
    }
    await waitForCaller(opening, signal);
  }
  check();
  if (!client.isLinkReady(peer)) {
    throw Object.assign(new Error("Shared peer is no longer ready"), { code: "NOT_CONNECTED" });
  }
}

export async function connectShare(account, session, share, { signal, shared = false, makeRoutes = createAgentNetRoutes } = {}) {
  if (share.status !== "active") throw new Error("This provider share is paused");
  signal?.throwIfAborted();
  const disconnected = () => Object.assign(new Error("Shared connection lease ended"), { code: "NOT_CONNECTED" });
  if (shared && closedSharedAccounts.has(account)) throw disconnected();
  const peer = providerShareHostPeer(share.shareId, share.hostDeviceId);
  let state = shared && sharedTransports.get(account);
  if (!state) {
    state = { session, peers: new Set(), opening: new Map() };
    state.client = shareClient(account, () => state.session);
    state.routes = makeRoutes(account, {
      makeClient: transport => shareClient(account, () => state.session, transport),
      async bootstrap(row, channel, args, active) {
        const target = providerShareHostPeer(row.shareId, row.hostDeviceId);
        await readySharedPeer(account, state, target, active);
        return state.client.invoke(target, { channel, args }, 10_000);
      },
    });
    state.router = createGuestRouter({
      ready: (target, active, refresh, transport) => readySharedPeer(account, transport ?? state, target, active, refresh),
      rpc: (target, op, timeout, transport) => invokeShare((transport ?? state).client, target, REMOTE_AGENT_CHANNEL, [op], timeout),
    });
    if (shared) sharedTransports.set(account, state);
  } else {
    if (state.session.endpoints.link !== session.endpoints.link || state.session.authorizationScheme !== session.authorizationScheme) {
      throw new Error("Shared transport authorization realm changed");
    }
    state.session = session;
  }
  const { router } = state;
  let ownerTransport;
  try {
    ownerTransport = await waitForCaller(state.routes.select(share, session), signal);
    // A scoped socket may be online while its owner never accepts link-open.
    // Leave time for discovery inside Magpie's 20 s catalog budget. This
    // fallback is before any RPC, never on a denied grant or an active run.
    if (ownerTransport?.linked) {
      const link = ownerTransport;
      if (link.ownerRetryAt > Date.now() && !link.client.isLinkReady(peer)) {
        ownerTransport = undefined;
      } else {
        try {
          await readySharedPeer(account, link, peer, signal, false, 5_000);
          delete link.ownerRetryAt;
        } catch (error) {
          signal?.throwIfAborted();
          if (state.closed || link.closed || error?.code !== "INVOKE_TIMEOUT" ||
              (error.message !== "no answer to session open" &&
               !/^no link-accept within \d+ms after first socket write$/.test(error.message))) throw error;
          link.ownerRetryAt = Date.now() + 60_000;
          ownerTransport = undefined;
        }
      }
    }
    if (!ownerTransport) await readySharedPeer(account, state, peer, signal);
  } catch (error) { if (!shared) stopTransport(state); throw error; }
  const client = (ownerTransport ?? state).client;
  let released = false;
  const check = () => { if (released || state.closed) throw disconnected(); };
  async function prepareRun(options) {
    check();
    const run = await router.prepare(peer, share.shareId, { ...options, signal, ownerTransport });
    // Keep the shared upload window keyed by transport and actual executor.
    return { ...run, client:(run.transport ?? state).client };
  }
  async function invoke(channel, args, timeoutMs = 30_000) {
    check();
    const op = args?.[0];
    if (channel === REMOTE_AGENT_CHANNEL && op?.op !== "caps") {
      // No implicit owner route for an open, an upload or an unknown run.
      if (!["close", "poll"].includes(op?.op)) throw new Error("Missing provider-share run binding");
      return router.dispatch(peer, op, timeoutMs, signal);
    }
    signal?.throwIfAborted();
    const result = await invokeShare(client, peer, channel, args, timeoutMs);
    if (channel === "maker:provider:list") {
      // Catalog traffic is never an execution or a successful model turn.
      const route = ownerTransport?.linked
        ? (ownerTransport.nativeSession?.(peer) ? "agent_net_session" : "agent_net_frame") : "device_link";
      if (state.catalogRoute !== route) {
        state.catalogRoute = route;
        try { console.error("[cindy-remote] " + JSON.stringify({schema:1,event:"catalog_route",route})); }
        catch { /* Logging cannot affect discovery. */ }
      }
    }
    return result;
  }
  async function closeCheckpoint(record, agentKind, model) {
    const op = { op: "close", runId: record.runId, mode: "close", reason: "navigation" };
    if (router.has(record.runId)) return invoke(REMOTE_AGENT_CHANNEL, [op]);
    check();
    signal?.throwIfAborted();
    // Older encrypted records refer to relayed runs. A direct record on a
    // replacement host must reacquire its exact executor before touching it.
    if (!record.executorDeviceId) return invokeShare(client, peer, REMOTE_AGENT_CHANNEL, [op], 30_000);
    const run = await prepareRun({ runId: record.runId, sessionId: record.task, agentKind, model,
      preferredExecutorDeviceId: record.executorDeviceId });
    try {
      if (run.executorDeviceId !== record.executorDeviceId) throw new Error("Shared executor changed");
      return await run.invoke(REMOTE_AGENT_CHANNEL, [op]);
    } finally { await run.finish(); }
  }
  return { peer, client, invoke, prepareRun, closeCheckpoint,
    abandon: runId => router.abandon(peer, runId),
    reconnect: async () => {
      check();
      await readySharedPeer(account, ownerTransport ?? state, peer, signal);
      check();
    }, close: () => {
      released = true;
      if (!shared) return stopTransport(state);
    } };
}
