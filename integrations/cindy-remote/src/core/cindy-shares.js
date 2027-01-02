import { bindPluginRun, isPluginShare } from "../plugin-engine.js";
import { listDirectories, closeDirectory } from "../provider-directory.js";
import { diagnosticError } from "../diagnostics.js";
import WebSocket from "ws";
import manifest from "../../package.json" with { type: "json" };
import { createAgentNetRoutes } from "../agent-net.js";
import { createGuestRouter } from "../guest-execution.js";
import { cindyRequest, resolveCindyAuthorization } from "./cindy-account.js";
import { DeviceLinkClient, providerShareHostPeer, createProviderShareApi, PROVIDER_SHARE_RELAY_CAPABILITY, REMOTE_AGENT_CHANNEL } from "./cindy-upstream/link.js";

const SHARE_CAPABILITY = PROVIDER_SHARE_RELAY_CAPABILITY;

export async function receivedShares(account, runtime, { region = account.endpoints.region, signal, diagnostics, wait } = {}) {
  if (region !== account.endpoints.region || account.guestOnly) throw diagnosticError("agent_net_required");
  const api = createProviderShareApi({ captureScope: () => ({ isCurrent: () => !signal?.aborted }),
    request: (path, options) => cindyRequest(account, runtime, path, { ...options, signal, shareList:true, diagnostics, wait }) });
  return { shares: await listDirectories(account, () => api.listReceived(), signal), endpoints: account.endpoints,
    authorizationScheme: "Bearer", getToken: async () => (await resolveCindyAuthorization(account, runtime, { signal }))?.auth.apiKey ?? null };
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

// DeviceLinkClient is also Cindy's RPC codec for an Agent-Net socket. It
// must always receive an explicit transport, never a default WebSocket.
function shareClient(account, transport) {
  return new DeviceLinkClient({
    getHello: () => ({ deviceName: account.device.name, platform: process.platform, appVersion: manifest.version,
      remoteControlEnabled: false, busy: false, capabilities: [SHARE_CAPABILITY] }),
    peerFailurePolicy: "isolate-peer", ...transport,
  });
}

function peerHello(account) {
  return { controllerName: account.device.name, protocolVersion: 1, appVersion: manifest.version,
    capabilities: [SHARE_CAPABILITY] };
}

// The official first association exchanges public keys once. Do not expose
// this short-lived client to catalog discovery, guest runs or reconnects.
async function pairShare(account, session, row, channel, args, signal) {
  if (channel !== "provider-share:agent-net-link:v1") throw diagnosticError("protocol_invalid");
  signal.throwIfAborted();
  const target = providerShareHostPeer(row.shareId, row.hostDeviceId);
  const client = shareClient(account, {
    getWsUrl: () => session.endpoints.link.replace(/^http/, "ws") + "/api/device-link/ws",
    authorizationScheme: session.authorizationScheme, getToken: session.getToken,
    createWebSocket: (url, headers) => new WebSocket(url, { headers }),
  });
  try {
    client.start();
    await waitForCaller(client.waitUntilOnline(15_000), signal);
    signal.throwIfAborted();
    await waitForCaller(client.openLink(target, peerHello(account), 20_000), signal);
    signal.throwIfAborted();
    return await waitForCaller(client.invoke(target, { channel, args }, 10_000), signal);
  } finally {
    try { if (client.isLinkReady(target)) client.closeLink(target, "user"); }
    finally { client.stop(); }
  }
}

async function invokeShare(client, peer, channel, args, timeoutMs, options) {
  const result = await client.invoke(peer, { channel, args }, timeoutMs, options);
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
  const stop = () => state.routes.close();
  const drain = state.router.stop();
  if (drain) state.stopping = drain.finally(stop);
  else stop();
  return state.stopping;
}

export function closeSharedConnections(account) {
  closedSharedAccounts.add(account);
  closeDirectory(account);
  const state = sharedTransports.get(account);
  if (!state) return;
  sharedTransports.delete(account);
  return stopTransport(state);
}

async function readySharedPeer(account, state, peer, signal, refresh = false) {
  const { client } = state;
  const check = () => {
    signal?.throwIfAborted();
    if (state.closed) throw Object.assign(new Error("Shared transport is closed"), { code: "NOT_CONNECTED" });
  };
  check();
  if (state.linked !== true) throw diagnosticError("agent_net_required");
  if (!state.online) {
    const pending = Promise.resolve(client.waitUntilOnline(15_000));
    state.online = pending;
    const clear = () => { if (state.online === pending) state.online = undefined; };
    pending.then(clear, clear);
  }
  await waitForCaller(state.online, signal);
  check();
  state.assertCurrent?.();
  await state.authorize(peer, signal);
  check();
  if (refresh || state.opening.has(peer) || !client.isLinkReady(peer)) {
    let opening = state.opening.get(peer);
    if (!opening) {
      state.peers.add(peer);
      opening = client.openLink(peer, peerHello(account), 20_000);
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
    state = { session, users:new WeakMap() };
    state.routes = makeRoutes(account, {
      inUse: transport => state.users.has(transport) || state.router.using(transport),
      makeClient: transport => shareClient(account, transport),
      bootstrap: (row, channel, args, active) => pairShare(account, state.session, row, channel, args, active),
    });
    state.router = createGuestRouter({
      ready: (target, active, refresh, transport) => readySharedPeer(account, transport, target, active, refresh),
      rpc: async (target, op, timeout, transport, options) => {
        transport.assertCurrent?.();
        return invokeShare(transport.client, target, REMOTE_AGENT_CHANNEL, [op], timeout, options);
      },
    });
    if (shared) sharedTransports.set(account, state);
  } else {
    if (state.session.endpoints.link !== session.endpoints.link || state.session.authorizationScheme !== session.authorizationScheme) {
      throw new Error("Shared transport authorization realm changed");
    }
    state.session = session;
  }
  const { router } = state;
  let ownerTransport, held = false;
  function release() {
    if (!held) return;
    held = false;
    const left = state.users.get(ownerTransport)-1;
    if (left) state.users.set(ownerTransport,left);
    else state.users.delete(ownerTransport);
  }
  try {
    ownerTransport = await waitForCaller(state.routes.select(share, session), signal);
    if (ownerTransport?.linked !== true) throw diagnosticError("agent_net_required");
    state.users.set(ownerTransport,(state.users.get(ownerTransport) || 0)+1);
    held = true;
    await readySharedPeer(account, ownerTransport, peer, signal);
    ownerTransport.ownerReady?.();
  } catch (error) {
    release();
    if (!signal?.aborted) ownerTransport?.ownerFailure?.(error);
    if (!shared) stopTransport(state);
    if (!signal?.aborted && ownerTransport?.denied) throw Object.assign(new Error("Agent-Net authorization refused"), {code:"ACCESS_REVOKED"});
    throw error;
  }
  const client = ownerTransport.client;
  let released = false;
  const check = () => { if (released || state.closed) throw disconnected(); };
  async function prepareRun(options) {
    check();
    if (options.agentKind === "acp") {
      if (!isPluginShare(share) || options.providerId !== share.providerId) throw diagnosticError("model_unavailable");
      return { ...bindPluginRun({peer, transport:ownerTransport, signal, runId:options.runId, caps:options.engineCaps,
        invoke:async(channel,args,timeout)=>{ownerTransport.assertCurrent?.();return invokeShare(client,peer,channel,args,timeout)},
        reconnect:()=>readySharedPeer(account,ownerTransport,peer,signal)}), client };
    }
    const run = await router.prepare(peer, share.shareId, { ...options, signal, ownerTransport });
    // Keep the shared upload window keyed by transport and actual executor.
    return { ...run, client:run.transport.client };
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
      const route = ownerTransport.nativeSession?.(peer) ? "agent_net_session" : "agent_net_frame";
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
    if (record.liveFollowup) throw diagnosticError("session_closed");
    check();
    signal?.throwIfAborted();
    // Never guess an owner route for an old record without an executor.
    if (!record.executorDeviceId) throw diagnosticError("agent_net_required");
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
      await readySharedPeer(account, ownerTransport, peer, signal);
      check();
    }, close: () => {
      released = true;
      release();
      if (!shared) return stopTransport(state);
    } };
}
