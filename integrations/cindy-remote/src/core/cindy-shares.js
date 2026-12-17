import { createHash } from "node:crypto";
import WebSocket from "ws";
import { CINDY_CN, CINDY_GLOBAL, cindyRequest, resolveCindyAuthorization } from "./cindy-account.js";
import { DeviceLinkClient, providerShareHostPeer, createProviderShareApi, PROVIDER_SHARE_RELAY_CAPABILITY } from "./cindy-upstream/link.js";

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

export async function receivedShares(account, runtime, { region = account.endpoints.region, signal } = {}) {
  if (region === account.endpoints.region && !account.guestOnly) {
    const api = createProviderShareApi({ captureScope: () => ({ isCurrent: () => !signal?.aborted }),
      request: (path, options) => cindyRequest(account, runtime, path, { ...options, signal }) });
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

export async function connectShare(account, session, share, { signal } = {}) {
  if (share.status !== "active") throw new Error("This provider share is paused");
  const peer = providerShareHostPeer(share.shareId, share.hostDeviceId);
  const client = new DeviceLinkClient({
    getWsUrl: () => session.endpoints.link.replace(/^http/, "ws") + "/api/device-link/ws",
    authorizationScheme: session.authorizationScheme, getToken: session.getToken,
    getHello: () => ({ deviceName: account.device.name, platform: process.platform, appVersion: "0.1.0",
      remoteControlEnabled: false, busy: false, capabilities: [SHARE_CAPABILITY] }),
    createWebSocket: (url, headers) => new WebSocket(url, { headers }),
    peerFailurePolicy: "isolate-peer",
  });
  const stop = () => client.stop();
  signal?.throwIfAborted();
  signal?.addEventListener("abort", stop, { once: true });
  client.start();
  try {
    await client.waitUntilOnline(15_000);
    signal?.throwIfAborted();
    await client.openLink(peer, { controllerName: account.device.name, protocolVersion: 1, appVersion: "0.1.0",
      capabilities: [SHARE_CAPABILITY] }, 20_000);
    // The run owns cancellation after opening: it must send abort/close before
    // its caller tears down the shared transport.
    signal?.removeEventListener("abort", stop);
  } catch (error) { signal?.removeEventListener("abort", stop); client.stop(); throw error; }
  return { peer, client, invoke: async (channel, args, timeoutMs = 30_000) => {
    signal?.throwIfAborted();
    const result = await client.invoke(peer, { channel, args }, timeoutMs);
    if (!result.ok) throw Object.assign(new Error(`${result.error?.code ?? "REMOTE_ERROR"}: ${result.error?.message ?? "Remote share request failed"}`),
      { code: result.error?.code ?? "REMOTE_ERROR" });
    return result.result;
  }, close: () => { signal?.removeEventListener("abort", stop); client.closeLink(peer, "user"); client.stop(); } };
}
