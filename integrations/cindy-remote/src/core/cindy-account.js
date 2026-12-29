import { untilCancelled } from "../recovery.js";
import { accessFailure, readShares } from "../share-access.js";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { readFile, mkdir, writeFile, link, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { CindyAuthClient } from "./cindy-upstream/auth.js";

export const CINDY_ACCOUNT_PROVIDER = "cindy-sharing";
const bridgeAuthorizations = new WeakMap();
export const CINDY_GLOBAL = Object.freeze({ region: "global", auth: "https://auth.cindy.app", link: "https://device-link.cindy.app",
  callback: "https://auth.cindy.app/api/auth/desktop/callback" });
export const CINDY_CN = Object.freeze({ region: "cn", auth: "https://auth.cindy.com.cn", link: "https://device-link.cindy.com.cn",
  callback: "https://auth.cindy.com.cn/api/auth/desktop/callback" });

const identityName = "cindy-remote-device.json";
export const identityHome = () => process.platform === "win32" && process.env.LOCALAPPDATA
  ? join(process.env.LOCALAPPDATA, "Magpie", "cindy-remote")
  : join(homedir(), ".magpie", "cindy-remote");

async function readDevice(path) {
  try {
    const value = JSON.parse(await readFile(path, "utf8"));
    if (typeof value?.id !== "string" || !/^pi-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value.id)) {
      throw new Error("Invalid Magpie remote device identity");
    }
    return { id: value.id, name: "Magpie Cindy remote" };
  } catch (error) { if (error.code !== "ENOENT") throw error; }
}

// Adopt the existing installation once. Profiles, plugin upgrades and parallel
// initializers must all see the winner before starting a device handoff.
export async function loadCindyDevice(agentDir, identityDir = identityHome()) {
  const path = join(identityDir, identityName);
  const existing = await readDevice(path);
  if (existing) return existing;
  const legacy = await readDevice(join(agentDir, identityName));
  const device = legacy ?? { id: "pi-" + randomUUID(), name: "Magpie Cindy remote" };
  await mkdir(identityDir, { recursive: true, mode: 0o700 });
  const temp = path + "." + randomUUID() + ".tmp";
  await writeFile(temp, JSON.stringify(device) + "\n", { flag: "wx", mode: 0o600 });
  try {
    // Publishing a complete inode avoids both overwrite and partial JSON.
    await link(temp, path);
    return device;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const winner = await readDevice(path);
    if (!winner) throw error;
    return winner;
  } finally { await unlink(temp); }
}

function expiration(token) {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    if (Number.isFinite(claims.exp)) return claims.exp * 1000;
  } catch { /* An opaque access token gets a conservative local refresh deadline. */ }
  return Date.now() + 4 * 60_000;
}

export function createCindyAccount({ device, endpoints = CINDY_GLOBAL, fetch = globalThis.fetch, preferredMethod, guestOnly = false, accessToken, sessionBridge }) {
  if (accessToken !== undefined && (typeof accessToken !== "string" || !accessToken.trim() || /[\u0000-\u001f\u007f]/.test(accessToken))) {
    throw new Error("Invalid package access token");
  }
  accessToken = accessToken?.trim();
  const client = new CindyAuthClient({ baseUrl: endpoints.auth, region: endpoints.region, deviceId: device.id,
    clientType: "desktop", locale: "zh-CN", fetch });
  const pack = pair => ({ type: "oauth", refresh: pair.refreshToken, access: pair.accessToken,
    expires: expiration(pair.accessToken), cindyDeviceId: device.id, cindyRegion: endpoints.region,
    cindyMembershipId: pair.membership.id });
  const assertCredential = credential => {
    if (credential.cindyDeviceId !== device.id || credential.cindyRegion !== endpoints.region) {
      throw new Error("Pi's Cindy device or region changed; run /login cindy-sharing again");
    }
  };
  const provider = {
    id: endpoints.region === "cn" ? `${CINDY_ACCOUNT_PROVIDER}-cn` : CINDY_ACCOUNT_PROVIDER,
    name: "Cindy remote shares", baseUrl: endpoints.auth,
    getModels: () => [],
    // This provider owns account authentication only; actual share models are
    // registered separately once their live share/catalog authorization is read.
    stream: () => { throw new Error("Select a shared model instead of the account provider"); },
    streamSimple: () => { throw new Error("Select a shared model instead of the account provider"); },
    auth: {
      apiKey: {
        name: "Existing Cindy access token",
        login: async interaction => ({ type: "api_key", key: (await interaction.prompt({ type: "secret", message: "Cindy access token" })).trim() }),
        check: async ({ credential }) => (sessionBridge || accessToken || credential?.key || process.env.PI_CINDY_ACCESS_TOKEN) ? { type: "api_key", source: sessionBridge?.source || (accessToken ? "Package local-credentials.json" : "Existing Cindy login") } : undefined,
        resolve: async ({ credential }) => {
          const key = sessionBridge ? (await resolveCindyAuthorization(account, null)).auth.apiKey : accessToken || credential?.key || process.env.PI_CINDY_ACCESS_TOKEN;
          return key ? { auth: { apiKey: key }, source: sessionBridge?.source || (accessToken ? "Package local-credentials.json" : "Existing Cindy login") } : undefined;
        },
      },
      oauth: {
      name: "Cindy remote shares",
      login: async interaction => {
        const signal = AbortSignal.any([interaction.signal, AbortSignal.timeout(5 * 60_000)]);
        const config = await client.getProviders();
        const available = config.social;
        const method = preferredMethod || (available.length === 1 ? available[0] : await interaction.prompt({
          type: "select", message: "Use the same sign-in method as your existing Cindy account",
          options: available.map(id => ({ id, label: ({ google: "Google", apple: "Apple", wechat: "微信" })[id] ?? id })),
        }));
        if (!available.includes(method)) throw new Error(`Browser sign-in method is not available: ${method}`);
        const verifier = randomBytes(32).toString("base64url");
        const challenge = createHash("sha256").update(verifier).digest("base64url");
        const pollSecret = randomBytes(32).toString("base64url");
        const state = createHash("sha256").update(pollSecret).digest("base64url");
        const url = client.buildAuthorizeUrl({ kind: "social", providerOrConnectionId: method,
          redirectUri: endpoints.callback, codeChallenge: challenge, state });
        interaction.notify({ type: "auth_url", url,
          instructions: "Sign in to your existing Cindy account. This creates a separate Pi CLI login." });
        const started = Date.now();
        let failures = 0;
        for (;;) {
          signal.throwIfAborted();
          let result;
          try { result = await client.pollDesktopAuthorization(pollSecret, { signal }); failures = 0; }
          catch (error) {
            signal.throwIfAborted();
            if (++failures >= 8) throw new Error(`Cindy sign-in polling failed (${error.code ?? "network"})`);
          }
          if (result?.status === "ok") {
            const pair = await client.exchangeAuthorizationCode(result.code, verifier);
            if (pair.status !== "ok") throw new Error(`Cindy sign-in needs an additional account step: ${pair.status}`);
            return pack(pair);
          }
          if (result?.status === "error" || result?.status === "expired") throw new Error(`Cindy sign-in ended: ${result.error ?? "expired"}`);
          await sleep(Date.now() - started >= 30_000 ? 2000 : 1000, undefined, { signal });
        }
      },
      refresh: async (credential, signal) => {
        assertCredential(credential); signal.throwIfAborted();
        const pair = await client.refresh(credential.refresh);
        signal.throwIfAborted();
        if (pair.membership.id !== credential.cindyMembershipId) throw new Error("Cindy account identity changed during refresh");
        return pack(pair);
      },
      toAuth: async credential => { assertCredential(credential); return { apiKey: credential.access }; },
    } },
  };
  const account = { client, device, provider, endpoints, fetch, guestOnly: sessionBridge ? false : guestOnly, accessToken, sessionBridge, credentialFromPair: pack };
  return account;
}

export async function resolveCindyAuthorization(account, runtime, { signal, diagnostics } = {}) {
  signal?.throwIfAborted();
  if (account.sessionBridge) {
    // The source session remains bound to Cindy's device. Exchange its current
    // authority for Pi's own device session before opening a share connection.
    const sourceAccessToken = await account.sessionBridge.getAccessToken({ signal, diagnostics });
    let state = bridgeAuthorizations.get(account);
    if (!state) { state = {}; bridgeAuthorizations.set(account, state); }
    if (!state.credential || Date.now() >= state.refreshAt) {
      diagnostics?.authPhase?.("refresh");
      state.pending ||= (async () => {
        const activeSignal = signal || new AbortController().signal;
        state.credential = state.credential
          ? await account.provider.auth.oauth.refresh(state.credential, activeSignal)
          : await bootstrapCindyDevice(account, runtime, { signal: activeSignal, sourceAccessToken });
        state.refreshAt = state.credential.expires - Math.min(5 * 60_000, Math.max(0, (state.credential.expires - Date.now()) / 2));
      })().finally(() => { state.pending = undefined; });
      await state.pending;
      // Only a handoff or refresh yields after the source check. Revalidate
      // after that await, but avoid a second vault lock on every warm request.
      diagnostics?.authPhase?.("credential");
      await account.sessionBridge.getAccessToken({ signal });
    }
    signal?.throwIfAborted();
    return { auth: { apiKey: state.credential.access }, source: account.sessionBridge.source };
  }
  // A configured fixed token is used directly, without reading or refreshing
  // any stored Pi OAuth login. Replacement takes effect on the next Pi start.
  if (account.accessToken) return { auth: { apiKey: account.accessToken }, source: "Package local-credentials.json" };
  return runtime.getAuth(account.provider.id, { signal });
}

/** Provision the Pi peer through the existing signed-in account's supported
 * device-handoff API. The caller must have explicit authorization to reuse that
 * account for Pi. No password, browser sign-in or source refresh-token copy. */
export async function bootstrapCindyDevice(account, runtime, { signal = new AbortController().signal, sourceAccessToken } = {}) {
  const auth = sourceAccessToken ? { auth: { apiKey: sourceAccessToken } } : await resolveCindyAuthorization(account, runtime, { signal });
  if (!auth?.auth.apiKey) throw new Error("A current account access token is required for device handoff");
  const access = auth.auth.apiKey;
  const current = await account.client.getMe(access);
  const handoff = await account.client.createQrHandoff(access);
  if (handoff.region !== account.endpoints.region) throw new Error("Device handoff returned a different region");
  const pollSecret = randomBytes(32).toString("base64url");
  const pollSecretHash = createHash("sha256").update(pollSecret).digest("base64url");
  signal.throwIfAborted();
  await account.client.claimQrHandoff({ handoffId: handoff.handoffId, scanToken: handoff.scanToken,
    pollSecretHash, deviceName: account.device.name, platform: process.platform });
  const state = await account.client.qrHandoffState(access, handoff.handoffId, { signal });
  if (state.status !== "claimed" || (state.requester?.deviceName && state.requester.deviceName !== account.device.name)
      || (state.requester?.clientType && state.requester.clientType !== "desktop")) {
    throw new Error("The device handoff claimant does not match this Pi client");
  }
  signal.throwIfAborted();
  await account.client.decideQrHandoff(access, handoff.handoffId, true);
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await account.client.pollQrHandoff(handoff.handoffId, pollSecret, { signal });
    if (result.status === "approved") {
      if (result.outcome.status !== "ok" || result.outcome.membership.id !== current.membership.id) {
        throw new Error("Device handoff did not return the same signed-in account");
      }
      return account.credentialFromPair(result.outcome);
    }
    if (result.status !== "pending") throw new Error(`Device handoff ended: ${result.status}`);
    await sleep(500, undefined, { signal });
  }
  throw new Error("Device handoff has not completed; no second handoff was created");
}

export async function cindyRequest(account, runtime, path, options = {}) {
  if (options.shareList && (options.method ?? "GET") === "GET" && options.body === undefined) {
    return readShares(() => requestOnce(account, runtime, path, options), options);
  }
  return requestOnce(account, runtime, path, options);
}

async function requestOnce(account, runtime, path, { method = "GET", body, signal, diagnostics, shareList, readTimeoutMs = 5000 } = {}) {
  let auth;
  try {
    diagnostics?.authPhase?.("credential");
    auth = await resolveCindyAuthorization(account, runtime, { signal, diagnostics });
    if (!auth?.auth.apiKey) throw Object.assign(new Error("Sign in first: /login cindy-sharing"), {code:"UNAUTHORIZED"});
  } catch (error) {
    signal?.throwIfAborted();
    throw accessFailure(error, diagnostics?.authorizationStep || "credential", diagnostics);
  }
  const listing = shareList && method === "GET" && body === undefined;
  const limit = AbortSignal.timeout(listing ? readTimeoutMs : 15_000);
  const child = signal ? AbortSignal.any([signal, limit]) : limit;
  if (!listing) return fetchJSON(account, path, auth, method, body, child);
  diagnostics?.deadline?.check?.();
  diagnostics?.authPhase?.("share_list");
  // Three 5s reads and 1s + 3s backoff fit the outer 20s clock. It still
  // bounds slow credentials, body reads and server-directed waits.
  const value = await untilCancelled(() => fetchJSON(account, path, auth, method, body, child), child);
  child.throwIfAborted();
  diagnostics?.authPhase?.();
  return value;
}

async function fetchJSON(account, path, auth, method, body, signal) {
  const response = await account.fetch(account.endpoints.link + path, {
    method, redirect: "error", signal,
    headers: { Authorization: `Bearer ${auth.auth.apiKey}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const header = response.headers?.get("retry-after")?.trim();
    const retryAfterMs = !header ? 0 : /^\d+$/.test(header) ? Number(header) * 1000 :
      Math.max(0, (Date.parse(header) || Infinity) - Date.now());
    try { await response.body?.cancel(); } catch { /* Preserve the response status. */ }
    throw Object.assign(new Error("Cindy share request failed"), { upstreamStatus:response.status, retryAfterMs });
  }
  return response.json();
}
