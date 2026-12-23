import { join, resolve } from "node:path";
import { openWindowsCindyStore, windowsCindyDeviceId } from "./windows-cindy-store.js";
import { CindyAuthClient } from "./cindy-upstream/auth.js";
import { withCrossProcessLock, applyRefreshedCredentialsToVault, AUTH_ACCOUNT_VAULT_LOCK_FILE } from "./cindy-upstream/credential.js";

const SESSION = "cindy_auth_session_v1", VAULT = "cindy_auth_accounts_v1";
const TOMBSTONES = "cindy_auth_account_logout_tombstones_v1", LEGACY = "cindy_auth_refresh_token";
export const CINDY_REFRESH_MARGIN_MS = 5 * 60_000;

async function optional(store, name) {
  try { return await store.read(name); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

async function currentSession(store, expectedKey) {
  const session = await store.read(SESSION), stored = await store.read(VAULT);
  const tombstones = await optional(store, TOMBSTONES) ?? { version: 1, accountKeys: [] };
  if (session?.version !== 1 || !["cn", "global"].includes(session.realm) || typeof session.refreshToken !== "string" || !session.refreshToken ||
      ![1, 2].includes(stored?.version) || !stored.resources || !stored.passports ||
      tombstones.version !== 1 || !Array.isArray(tombstones.accountKeys)) throw new Error("Cindy's saved session is unavailable");
  const key = stored.activeAccountKey;
  const loggedOut = [...new Set([...(stored.loggedOutAccountKeys ?? []), ...tombstones.accountKeys])];
  const active = stored.resources[key];
  if (typeof stored.signedOutAt === "number" || !active || loggedOut.includes(key) ||
      (expectedKey && key !== expectedKey) || active.realm !== session.realm ||
      typeof active.refreshToken !== "string" || !active.refreshToken ||
      key !== JSON.stringify([session.realm, active.metadata?.membershipId])) {
    throw new Error("Cindy signed out or changed accounts; enable session sharing again for the intended account");
  }
  // The vault is written before the compatibility session during rotation.
  return { session, stored, key, realm: active.realm, token: active.refreshToken,
    view: { ...stored, version: 2, resources: { ...stored.resources }, loggedOutAccountKeys: loggedOut } };
}

function tokenExpiry(token, now) {
  try {
    const exp = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")).exp;
    if (Number.isFinite(exp) && exp * 1000 > now) return exp * 1000;
  } catch { /* Opaque tokens get a conservative short cache. */ }
  return now + CINDY_REFRESH_MARGIN_MS + 60_000;
}

/** Read only the explicitly selected profile's current account. Refresh tokens
 * stay in its encrypted store; Pi retains a distinct Device-Link identity. */
export async function createCindySessionBridge(config = {}, deps = {}) {
  const profile = resolve(config.profile || join(process.env.APPDATA, "CindyGlobal"));
  const store = deps.store || await openWindowsCindyStore(profile);
  const now = deps.now || Date.now;
  const setTimer = deps.setTimer || setTimeout, clearTimer = deps.clearTimer || clearTimeout;
  const lock = fn => (deps.withLock || (task => withCrossProcessLock(join(profile, AUTH_ACCOUNT_VAULT_LOCK_FILE),
    { label: "pi-cindy-session", waitMs: 5000 }, status => {
      if (!status.held) throw new Error("Cindy's account is busy; session sharing will retry later");
      return task();
    })))(fn);
  let initial, sourceDeviceId;
  try {
    initial = await currentSession(store, config.accountKey);
    sourceDeviceId = config.sourceDeviceId || initial.session.deviceId || await windowsCindyDeviceId(profile);
  } catch (error) { store.close(); throw error; }
  const endpoints = initial.realm === "cn" ? "https://auth.cindy.com.cn" : "https://auth.cindy.app";
  const client = deps.client || new CindyAuthClient({ baseUrl: endpoints, region: initial.realm,
    deviceId: sourceDeviceId, clientType: "desktop", locale: "zh-CN",
    fetch: (url, init) => fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(20_000) }) });
  const accountKey = initial.key;
  let cached, pending, timer, closed = false;
  // Do not retain a second copy of the refresh token outside the encrypted store.
  initial = null;
  function schedule(delay) {
    clearTimer(timer);
    if (closed) return;
    timer = setTimer(() => {
      timer = undefined;
      void getAccessToken().catch(async () => {
        if (closed) return;
        try { await currentSession(store, accountKey); schedule(30_000); }
        catch { /* Explicit logout/account changes must stop background renewal. */ }
      });
    }, Math.min(Math.max(1000, delay), 2_147_483_647));
    timer?.unref?.();
  }
  async function renew(force, diagnostics, replacementAttempt = false) {
    const before = await lock(() => currentSession(store, accountKey));
    if (closed) throw new Error("Cindy session bridge is closed");
    if (!force && cached && cached.expires - now() > CINDY_REFRESH_MARGIN_MS) return cached.access;
    diagnostics?.authPhase?.("refresh");
    let pair;
    try { pair = await client.refresh(before.token); }
    catch (error) {
      // A concurrent Desktop refresh may have replaced the rejected token.
      const latest = await lock(() => currentSession(store, accountKey));
      if (!replacementAttempt && [401, 403].includes(error.statusCode) && latest.token !== before.token) return renew(true, diagnostics, true);
      throw Object.assign(new Error(`Cindy session refresh failed${Number.isInteger(error.statusCode) ? ` (HTTP ${error.statusCode})` : ""}`),
        { upstreamStatus: error.statusCode });
    }
    if (!pair || typeof pair.accessToken !== "string" || !pair.accessToken ||
        JSON.stringify([before.realm, pair.membership?.id]) !== accountKey) throw new Error("Cindy refresh returned a different account");
    pair.refreshToken ||= before.token;
    await lock(async () => {
      const latest = await currentSession(store, accountKey);
      if (closed) throw new Error("Cindy session bridge is closed");
      const commit = applyRefreshedCredentialsToVault(latest.view, { pair, realm: before.realm,
        requestedRefreshToken: before.token, buildRegion: before.realm,
        readStoredSession: () => latest.session, readLegacyResourceRefreshToken: () => null });
      if (commit !== "active") throw new Error("Cindy's login changed during refresh; retry with its current session");
      if (latest.view.resources[accountKey]?.refreshToken !== pair.refreshToken) throw new Error("Cannot preserve Cindy's rotated login");
      if (JSON.stringify(latest.view.resources[accountKey]) !== JSON.stringify(latest.stored.resources[accountKey])) {
        await store.write(VAULT, { ...latest.stored, version: 1,
          resources: { ...latest.stored.resources, [accountKey]: latest.view.resources[accountKey] } });
      }
      if (latest.session.refreshToken !== pair.refreshToken) await store.write(SESSION, { ...latest.session, refreshToken: pair.refreshToken });
      const legacy = await optional(store, LEGACY);
      if (legacy !== null && legacy !== pair.refreshToken) await store.write(LEGACY, pair.refreshToken);
    });
    cached = { access: pair.accessToken, expires: tokenExpiry(pair.accessToken, now()) };
    schedule(cached.expires - now() - CINDY_REFRESH_MARGIN_MS);
    return cached.access;
  }
  async function getAccessToken({ signal, force = false, diagnostics } = {}) {
    signal?.throwIfAborted();
    if (closed) throw new Error("Cindy session bridge is closed");
    // Logout/account-switch checks apply even while another caller is refreshing.
    try { await currentSession(store, accountKey); }
    catch (error) { cached = undefined; clearTimer(timer); throw error; }
    signal?.throwIfAborted();
    if (closed) throw new Error("Cindy session bridge is closed");
    pending ||= renew(force, diagnostics).finally(() => { pending = undefined; });
    const result = await pending;
    diagnostics?.authPhase?.("credential");
    signal?.throwIfAborted();
    await currentSession(store, accountKey);
    signal?.throwIfAborted();
    if (closed) throw new Error("Cindy session bridge is closed");
    return result;
  }
  return { profile, sourceDeviceId, accountKey, region: JSON.parse(accountKey)[0], getAccessToken,
    source: "Cindy encrypted session (automatic refresh)",
    close() { closed = true; clearTimer(timer); cached = undefined; if (pending) void pending.finally(() => store.close()).catch(() => {}); else store.close(); } };
}
