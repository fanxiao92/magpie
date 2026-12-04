// Extracted from makecindy/cindy @ e39f54d24165ad2e4d03988e66ed928efda883c2; Apache-2.0. See third-party/CINDY-NOTICE.md.

// ../cindy-source/apps/desktop/src/main/device-link/crossProcessLock.ts
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fsp from "node:fs/promises";
import path2 from "node:path";
import { promisify } from "node:util";

// scripts/cindy-silent-logger.ts
function createLogger() {
  return { debug() {
  }, info() {
  }, warn() {
  }, error() {
  } };
}

// ../cindy-source/apps/desktop/src/main/utils/readBoundedFile.ts
import fs from "node:fs";
import path from "node:path";
var GHOST_MANIFEST_MAX_BYTES = 512 * 1024;
var BoundedFileReadUncertainError = class extends Error {
  code;
  constructor(cause) {
    super("File could not be safely verified");
    this.name = "BoundedFileReadUncertainError";
    this.code = typeof cause?.code === "string" ? cause.code : "FILE_READ_UNCERTAIN";
    if (cause !== void 0) this.cause = cause;
  }
};
var BoundedFileReadChangedError = class extends Error {
  code = "FILE_CONTENT_CHANGED";
  constructor() {
    super("File content changed while it was being read");
    this.name = "BoundedFileReadChangedError";
  }
};
function normalizeRealPathForComparison(realPath) {
  if (process.platform !== "win32") return realPath;
  return realPath.replace(/^([A-Z]):/, (_, drive) => `${drive.toLowerCase()}:`);
}
function isRealPathWithinRoot(realFilePath, realRoot) {
  const comparableFilePath = normalizeRealPathForComparison(realFilePath);
  const comparableRoot = normalizeRealPathForComparison(realRoot);
  if (comparableFilePath === comparableRoot) return true;
  const rootWithSep = comparableRoot.endsWith(path.sep) ? comparableRoot : `${comparableRoot}${path.sep}`;
  return comparableFilePath.startsWith(rootWithSep);
}
function sameInode(a, b) {
  if (a.dev === 0n || a.ino === 0n || b.dev === 0n || b.ino === 0n) return false;
  return a.dev === b.dev && a.ino === b.ino;
}
function sameStableFileState(before, after) {
  if (!after.isFile()) return false;
  if (before.dev !== 0n && before.ino !== 0n && after.dev !== 0n && after.ino !== 0n) {
    return sameHandleVersion(before, after);
  }
  return before.mode === after.mode && before.size === after.size && before.mtimeNs === after.mtimeNs && before.ctimeNs === after.ctimeNs;
}
function changedWhileReadingError() {
  const error = new Error("source file changed while being read");
  error.code = "EIO";
  return error;
}
function sameHandleVersion(a, b) {
  return a.dev === b.dev && a.ino === b.ino && a.mode === b.mode && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}
async function readToLength(handle, size) {
  const buffer = Buffer.alloc(size);
  let offset = 0;
  while (offset < size) {
    const { bytesRead } = await handle.read(buffer, offset, size - offset, offset);
    if (bytesRead === 0) break;
    offset += bytesRead;
  }
  return buffer.subarray(0, offset);
}
async function verifyStillWithinRoot(handleStat, filePath, realRoot) {
  try {
    const [pathStat, realFilePath] = await Promise.all([
      fs.promises.stat(filePath, { bigint: true }),
      fs.promises.realpath(filePath)
    ]);
    if (!sameInode(pathStat, handleStat)) return false;
    return isRealPathWithinRoot(realFilePath, realRoot);
  } catch (error) {
    const code = error?.code;
    if (code !== "ENOENT" && code !== "ENOTDIR" && code !== "ELOOP") {
      throw new BoundedFileReadUncertainError(error);
    }
    return false;
  }
}
async function readBoundedFileNoFollowWithStat(filePath, maxBytes, options) {
  const noFollow = options?.noFollowFlag !== void 0 ? options.noFollowFlag : fs.constants.O_NOFOLLOW ?? null;
  const openFlags = fs.constants.O_RDONLY | (noFollow ?? 0) | (options?.nonBlocking ? fs.constants.O_NONBLOCK ?? 0 : 0);
  const handle = await fs.promises.open(filePath, openFlags);
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile() || Number(stat.size) > maxBytes) return null;
    if (options?.rejectHardLinks && stat.nlink !== 1n) return null;
    if (noFollow === null) {
      let linkStat;
      try {
        linkStat = await fs.promises.lstat(filePath, { bigint: true });
      } catch (error) {
        const code = error?.code;
        if (code !== "ENOENT" && code !== "ENOTDIR" && code !== "ELOOP") {
          throw new BoundedFileReadUncertainError(error);
        }
        return null;
      }
      if (linkStat.isSymbolicLink()) return null;
      if (!sameInode(linkStat, stat)) return null;
    }
    if (options?.containWithin !== void 0) {
      if (!await verifyStillWithinRoot(stat, filePath, options.containWithin)) return null;
    }
    if (options?.maxBytesForPrefix) {
      const prefix = await readToLength(handle, Math.min(Number(stat.size), 4096));
      const limit = options.maxBytesForPrefix(prefix);
      if (!Number.isFinite(limit) || limit < 0 || Number(stat.size) > Math.min(maxBytes, limit))
        return null;
    }
    const bytes = await readToLength(handle, Number(stat.size));
    const after = await handle.stat({ bigint: true });
    if (options?.rejectHardLinks && after.nlink !== 1n) {
      if (options.verifyContentStability) throw new BoundedFileReadChangedError();
      return null;
    }
    if (bytes.byteLength !== Number(stat.size) || !sameStableFileState(stat, after)) {
      if (options?.verifyContentStability) throw new BoundedFileReadChangedError();
      throw changedWhileReadingError();
    }
    if (options?.containWithin !== void 0) {
      if (!await verifyStillWithinRoot(after, filePath, options.containWithin)) {
        if (options?.verifyContentStability) throw new BoundedFileReadChangedError();
        throw changedWhileReadingError();
      }
    }
    if (options?.verifyContentStability) {
      const verificationBytes = await readToLength(handle, Number(stat.size));
      const verificationStat = await handle.stat({ bigint: true });
      if (options.rejectHardLinks && verificationStat.nlink !== 1n || !sameStableFileState(after, verificationStat) || bytes.length !== verificationBytes.length || !bytes.equals(verificationBytes)) {
        throw new BoundedFileReadChangedError();
      }
      return { bytes, stat: verificationStat, expectedSize: Number(stat.size) };
    }
    return { bytes, stat: after, expectedSize: Number(stat.size) };
  } finally {
    await handle.close();
  }
}
async function readBoundedFileNoFollow(filePath, maxBytes, options) {
  return (await readBoundedFileNoFollowWithStat(filePath, maxBytes, options))?.bytes ?? null;
}

// ../cindy-source/apps/desktop/src/main/device-link/crossProcessLock.ts
var log = createLogger("device-link:cross-process-lock");
var LOCK_STALE_MS = 1e4;
var LOCK_WAIT_MS = 3e3;
var LOCK_RETRY_MS = 40;
var MAX_TAKEOVERS = 3;
var LOCK_HEARTBEAT_MS = 2e3;
var LEGACY_PID_REUSE_TOLERANCE_MS = 2e3;
var REMOVE_RETRY_ATTEMPTS = 3;
var EMPTY_DIR_REMOVE_RETRY_ATTEMPTS = 5;
var RELEASE_GATE_WAIT_MS = 3e3;
var execFileAsync = promisify(execFile);
var processIdentityProbeOverride = null;
var pendingAdvisoryRecovery = /* @__PURE__ */ new Map();
var pendingOwnGateCleanup = /* @__PURE__ */ new Set();
function gateReleaseMarkerPath(gatePath) {
  return `${gatePath}.released`;
}
async function withCrossProcessLock(lockPath, opts, task, signal) {
  const deadline = Date.now() + (opts.waitMs ?? LOCK_WAIT_MS);
  let held = false;
  let reason = "unavailable";
  let takeovers = 0;
  let ownLock = null;
  for (; ; ) {
    signal?.throwIfAborted();
    await recoverPendingAdvisoryLock(lockPath);
    if (await ordinaryReclaimInProgress(lockPath)) {
      reason = "busy";
      if (Date.now() >= deadline) break;
      await sleep(LOCK_RETRY_MS);
      continue;
    }
    try {
      ownLock = await publishAdvisoryLock(lockPath);
      if (await ordinaryReclaimInProgress(lockPath)) {
        await releaseAdvisoryLock(lockPath, opts.label, ownLock);
        ownLock = null;
        reason = "busy";
        if (Date.now() >= deadline) break;
        await sleep(LOCK_RETRY_MS);
        continue;
      }
      held = true;
      break;
    } catch (error) {
      const code = error?.code;
      if (code !== "EEXIST" && code !== "EBUSY" && code !== "EPERM" && code !== "EACCES") {
        reason = "unavailable";
        break;
      }
      const stale = takeovers < MAX_TAKEOVERS ? await inspectStaleAdvisoryLock(lockPath) : null;
      if (stale) {
        takeovers += 1;
        const takeover = await quarantineAdvisoryLock(lockPath, stale);
        if (takeover === "taken" || takeover === "changed") continue;
        reason = "busy";
        break;
      }
      if (Date.now() >= deadline) {
        reason = "busy";
        break;
      }
      await sleep(LOCK_RETRY_MS);
    }
  }
  const heartbeat = held ? setInterval(() => {
    const now = /* @__PURE__ */ new Date();
    void fsp.utimes(lockPath, now, now).catch(() => void 0);
  }, LOCK_HEARTBEAT_MS) : null;
  heartbeat?.unref?.();
  try {
    signal?.throwIfAborted();
    return await task(held ? { held: true } : { held: false, reason });
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    if (held && ownLock) await releaseAdvisoryLock(lockPath, opts.label, ownLock);
  }
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function inspectStaleLock(lockPath, allowMalformedTakeover = false, requireCompleteRecord = false) {
  let stat;
  try {
    stat = await fsp.stat(lockPath);
  } catch {
    return null;
  }
  const record = await readLockRecord(lockPath, requireCompleteRecord);
  if (record === "missing" || record === "unreadable") return null;
  if (typeof record !== "string" && record.state === "released") {
    return { kind: "record", record };
  }
  if (Date.now() - stat.mtimeMs <= LOCK_STALE_MS) return null;
  if (record === "malformed") {
    return allowMalformedTakeover ? { kind: "malformed", identity: malformedLockIdentity(stat) } : null;
  }
  const createdAtMs = Number.isFinite(stat.birthtimeMs) && stat.birthtimeMs > 0 ? stat.birthtimeMs : Number.isFinite(stat.mtimeMs) && stat.mtimeMs > 0 ? stat.mtimeMs : null;
  return await isRecordOwnerActive(record, createdAtMs) ? null : { kind: "record", record };
}
async function inspectStaleAdvisoryLock(lockPath) {
  let stat;
  try {
    stat = await fsp.lstat(lockPath);
  } catch {
    return null;
  }
  if (Date.now() - stat.mtimeMs <= LOCK_STALE_MS) return null;
  const record = await readAdvisoryLockRecord(lockPath);
  if (record === "unreadable") return null;
  if (record === null) {
    return {
      identity: malformedLockIdentity(stat),
      record: null
    };
  }
  try {
    process.kill(record.pid, 0);
    return null;
  } catch (error) {
    const code = error?.code;
    if (code !== "ESRCH") return null;
  }
  return {
    identity: malformedLockIdentity(stat),
    record
  };
}
async function publishAdvisoryLock(lockPath) {
  const nonce = crypto.randomUUID();
  let handle = null;
  let created = false;
  try {
    handle = await fsp.open(lockPath, "wx");
    created = true;
    await handle.writeFile(
      JSON.stringify({ pid: process.pid, startedAt: Date.now(), nonce }),
      "utf8"
    );
    await handle.close();
    handle = null;
    return { nonce };
  } catch (error) {
    await handle?.close().catch(() => void 0);
    if (created) await fsp.rm(lockPath, { force: true }).catch(() => void 0);
    throw error;
  }
}
async function readAdvisoryLockRecord(lockPath) {
  let raw;
  try {
    raw = await fsp.readFile(lockPath, "utf8");
  } catch (error) {
    const code = error?.code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    return "unreadable";
  }
  try {
    const value = JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const pid = value.pid;
      const nonce = value.nonce;
      if (typeof pid === "number" && Number.isInteger(pid) && pid > 0) {
        return {
          pid,
          nonce: typeof nonce === "string" && nonce !== "" ? nonce : null
        };
      }
    }
  } catch {
  }
  return null;
}
function sameAdvisoryCandidate(left, right) {
  if (!left) return false;
  return sameMalformedLockIdentity(left.identity, right.identity) && left.record?.pid === right.record?.pid && left.record?.nonce === right.record?.nonce;
}
async function quarantineAdvisoryLock(lockPath, expected) {
  const gate = await acquireAdvisoryReclaimGate(lockPath, 0);
  if (!gate) return "busy";
  const quarantinePath = `${lockPath}.stale-${process.pid}-${crypto.randomUUID()}`;
  try {
    const current = await inspectStaleAdvisoryLock(lockPath);
    if (!sameAdvisoryCandidate(current, expected)) return "changed";
    try {
      await fsp.rename(lockPath, quarantinePath);
    } catch (error) {
      const code = error?.code;
      return code === "ENOENT" || code === "ENOTDIR" ? "changed" : "failed";
    }
    const moved = await inspectAdvisoryCandidate(quarantinePath);
    if (!sameAdvisoryCandidate(moved, expected)) {
      await restoreMovedPathSafely(quarantinePath, lockPath);
      return "failed";
    }
    await removePathWithRetry(quarantinePath);
    return await pathExists(quarantinePath) ? "failed" : "taken";
  } finally {
    await releaseAdvisoryReclaimGate(gate);
  }
}
async function inspectAdvisoryCandidate(lockPath) {
  let stat;
  try {
    stat = await fsp.lstat(lockPath);
  } catch {
    return null;
  }
  const record = await readAdvisoryLockRecord(lockPath);
  if (record === "unreadable") return null;
  return {
    identity: malformedLockIdentity(stat),
    record
  };
}
async function releaseAdvisoryLock(lockPath, label, lock) {
  const gate = await acquireAdvisoryReclaimGate(lockPath);
  if (!gate) {
    pendingAdvisoryRecovery.set(lockPath, lock.nonce);
    log.warn(`${label} lock release gate is busy; leaving a recoverable owner record`);
    return;
  }
  const releasePath = `${lockPath}.release-${process.pid}-${crypto.randomUUID()}`;
  try {
    const current = await readAdvisoryLockRecord(lockPath);
    if (current === "unreadable" || current === null || current.nonce !== lock.nonce) {
      log.warn(`${label} lock was taken over; leaving it to its new owner`);
      return;
    }
    try {
      await fsp.rename(lockPath, releasePath);
    } catch {
      pendingAdvisoryRecovery.set(lockPath, lock.nonce);
      return;
    }
    const moved = await readAdvisoryLockRecord(releasePath);
    if (moved !== "unreadable" && moved !== null && moved.nonce === lock.nonce) {
      pendingAdvisoryRecovery.delete(lockPath);
      await removePathWithRetry(releasePath);
    } else {
      await restoreMovedPathSafely(releasePath, lockPath);
      log.warn(`${label} lock identity changed during release; preserving the isolated record`);
    }
  } finally {
    await releaseAdvisoryReclaimGate(gate);
  }
}
async function recoverPendingAdvisoryLock(lockPath) {
  const nonce = pendingAdvisoryRecovery.get(lockPath);
  if (!nonce) return;
  const current = await readAdvisoryLockRecord(lockPath);
  if (current === "unreadable") return;
  if (current === null || current.nonce !== nonce) {
    pendingAdvisoryRecovery.delete(lockPath);
    return;
  }
  await releaseAdvisoryLock(lockPath, "advisory recovery", { nonce });
}
async function ordinaryReclaimInProgress(lockPath) {
  await cleanupPendingOwnGates();
  return reclaimInProgress(lockPath);
}
async function waitForReclaimGatePathRetry(error, deadline) {
  const code = error?.code;
  if (code !== "ENOENT" && code !== "ENOTDIR" && code !== "EBUSY" && code !== "EPERM" && code !== "EACCES") {
    return false;
  }
  const remainingMs = deadline - Date.now();
  if (remainingMs <= 0) return false;
  await sleep(Math.min(LOCK_RETRY_MS, remainingMs));
  return true;
}
async function acquireAdvisoryReclaimGate(lockPath, waitMs = RELEASE_GATE_WAIT_MS) {
  await cleanupPendingOwnGates();
  const deadline = Date.now() + waitMs;
  const dirPath = reclaimGateDirPath(lockPath);
  do {
    if (await legacyReclaimInProgress(lockPath)) {
      if (Date.now() >= deadline) return null;
      await sleep(LOCK_RETRY_MS);
      continue;
    }
    try {
      await fsp.mkdir(dirPath, { recursive: true });
    } catch (error) {
      if (await waitForReclaimGatePathRetry(error, deadline)) continue;
      return null;
    }
    const nonce = crypto.randomUUID();
    const filePath = path2.join(dirPath, `gate-${process.pid}-${nonce}.json`);
    let handle = null;
    try {
      handle = await fsp.open(filePath, "wx");
      await handle.writeFile(JSON.stringify({
        pid: process.pid,
        startedAt: Date.now(),
        nonce,
        processStartIdentity: estimateCurrentProcessIdentity().key,
        state: "held"
      }), "utf8");
      await handle.close();
      handle = null;
    } catch (error) {
      await handle?.close().catch(() => void 0);
      await removePathWithRetry(filePath);
      if (await waitForReclaimGatePathRetry(error, deadline)) continue;
      return null;
    }
    const heartbeat = setInterval(() => {
      const now = /* @__PURE__ */ new Date();
      void fsp.utimes(filePath, now, now).catch(() => void 0);
    }, LOCK_HEARTBEAT_MS);
    heartbeat.unref?.();
    const gate = { dirPath, filePath, nonce, heartbeat };
    for (; ; ) {
      const winner = await findActiveReclaimGate(dirPath);
      if (winner === filePath) return gate;
      if (winner === null || Date.now() >= deadline) {
        await releaseAdvisoryReclaimGate(gate);
        break;
      }
      await sleep(LOCK_RETRY_MS);
    }
    if (Date.now() >= deadline) return null;
  } while (true);
}
async function releaseAdvisoryReclaimGate(gate) {
  clearInterval(gate.heartbeat);
  const current = await readLockRecord(gate.filePath, true);
  if (typeof current !== "string" && current.nonce === gate.nonce) {
    await removePathWithRetry(gate.filePath);
    if (await pathExists(gate.filePath)) {
      await publishGateReleaseMarker(gate.filePath, gate.nonce).catch((error) => {
        log.warn("advisory reclaim gate release marker could not be published", error);
      });
    }
  }
  if (await pathExists(gate.filePath)) {
    pendingOwnGateCleanup.add(gate.filePath);
  } else {
    await removePathWithRetry(gateReleaseMarkerPath(gate.filePath));
  }
  await removeEmptyDirectoryWithRetry(gate.dirPath);
}
async function readLockRecord(lockPath, requireCompleteRecord = false) {
  const lockDir = path2.dirname(lockPath);
  let lockRealDir;
  try {
    lockRealDir = await fsp.realpath(lockDir);
  } catch (error) {
    const code = error?.code;
    if (code === "ENOENT" || code === "ENOTDIR") return "missing";
    return "unreadable";
  }
  let bytes;
  try {
    bytes = await readBoundedFileNoFollow(lockPath, 4 * 1024, {
      containWithin: lockRealDir,
      nonBlocking: true
    });
  } catch (error) {
    const code = error?.code;
    if (code === "ENOENT" || code === "ENOTDIR") return "missing";
    return "unreadable";
  }
  if (bytes === null) return "unreadable";
  const raw = bytes.toString("utf8");
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "malformed";
    const value = parsed;
    if (typeof value.pid !== "number" || !Number.isInteger(value.pid) || value.pid <= 0 || typeof value.startedAt !== "number" || !Number.isFinite(value.startedAt)) {
      return "malformed";
    }
    const noncePresent = Object.prototype.hasOwnProperty.call(value, "nonce");
    const identityPresent = Object.prototype.hasOwnProperty.call(value, "processStartIdentity");
    const statePresent = Object.prototype.hasOwnProperty.call(value, "state");
    if (requireCompleteRecord && (!noncePresent || typeof value.nonce !== "string" || !isValidNonce(value.nonce) || !identityPresent || typeof value.processStartIdentity !== "string" || parseRecordedProcessStartMs(value.processStartIdentity) === null || !statePresent || value.state !== "held" && value.state !== "released")) {
      return "malformed";
    }
    if (noncePresent && value.nonce !== null && (typeof value.nonce !== "string" || value.nonce === "")) {
      return "malformed";
    }
    if (identityPresent && value.processStartIdentity !== null && (typeof value.processStartIdentity !== "string" || value.processStartIdentity === "" || parseRecordedProcessStartMs(value.processStartIdentity) === null)) {
      return "malformed";
    }
    if (statePresent && value.state !== "held" && value.state !== "released") {
      return "malformed";
    }
    return {
      pid: value.pid,
      startedAt: value.startedAt,
      nonce: typeof value.nonce === "string" && value.nonce !== "" ? value.nonce : null,
      processStartIdentity: typeof value.processStartIdentity === "string" && value.processStartIdentity !== "" ? value.processStartIdentity : null,
      state: value.state === "released" ? "released" : "held"
    };
  } catch {
    return "malformed";
  }
}
async function reclaimInProgress(lockPath, requireProcessIdentity = true) {
  if (await legacyReclaimInProgress(lockPath)) return true;
  return await findActiveReclaimGate(
    reclaimGateDirPath(lockPath),
    requireProcessIdentity
  ) !== null;
}
async function legacyReclaimInProgress(lockPath) {
  const gatePath = `${lockPath}.reclaim`;
  let exists = true;
  try {
    await fsp.stat(gatePath);
  } catch (error) {
    const code = error.code;
    exists = code !== "ENOENT" && code !== "ENOTDIR";
  }
  if (!exists) return false;
  const expected = await inspectStaleLock(gatePath, false);
  if (!expected) return true;
  const quarantinePath = `${gatePath}-stale-${process.pid}-${crypto.randomUUID()}`;
  try {
    await fsp.rename(gatePath, quarantinePath);
  } catch {
    return true;
  }
  let result = true;
  try {
    if (!await pathMatchesStaleCandidate(quarantinePath, expected)) {
      await restoreMovedPathSafely(quarantinePath, gatePath);
      result = true;
    } else {
      result = false;
    }
  } finally {
    if (await pathExists(quarantinePath) && await pathMatchesStaleCandidate(quarantinePath, expected)) {
      await removePathWithRetry(quarantinePath);
    }
  }
  return result;
}
function reclaimGateDirPath(lockPath) {
  return `${lockPath}.reclaim.d`;
}
async function cleanupPendingOwnGates() {
  for (const file of [...pendingOwnGateCleanup]) {
    await removePathWithRetry(file);
    if (!await pathExists(file)) {
      await removePathWithRetry(gateReleaseMarkerPath(file));
      pendingOwnGateCleanup.delete(file);
    }
  }
}
async function findActiveReclaimGate(dirPath, requireProcessIdentity = true) {
  let entries;
  try {
    entries = await fsp.readdir(dirPath);
  } catch (error) {
    const code = error.code;
    return code === "ENOENT" || code === "ENOTDIR" ? null : dirPath;
  }
  const active = [];
  for (const entry of entries) {
    if (!entry.startsWith("gate-") || !entry.endsWith(".json")) continue;
    const filePath = path2.join(dirPath, entry);
    let stat;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      continue;
    }
    const record = await readLockRecord(filePath, requireProcessIdentity);
    if (record === "missing") continue;
    const expectedNonce = typeof record !== "string" ? record.nonce ?? void 0 : void 0;
    if (await hasValidGateReleaseMarker(filePath, expectedNonce)) {
      await removePathWithRetry(filePath);
      if (!await pathExists(filePath)) {
        await removePathWithRetry(gateReleaseMarkerPath(filePath));
      }
      continue;
    }
    if (typeof record === "string") {
      const fresh2 = Date.now() - stat.mtimeMs <= LOCK_STALE_MS;
      if (fresh2 || requireProcessIdentity && await isMalformedGateOwnerActive(filePath, stat)) return filePath;
      await removePathWithRetry(filePath);
      if (await pathExists(filePath)) return filePath;
      continue;
    }
    if (record.state === "released") {
      await removePathWithRetry(filePath);
      continue;
    }
    const fresh = Date.now() - stat.mtimeMs <= LOCK_STALE_MS;
    const createdAtMs = Number.isFinite(stat.birthtimeMs) && stat.birthtimeMs > 0 ? stat.birthtimeMs : Number.isFinite(stat.mtimeMs) && stat.mtimeMs > 0 ? stat.mtimeMs : null;
    if (fresh || await isRecordOwnerActive(record, createdAtMs)) {
      active.push({ filePath, record });
    } else {
      await removePathWithRetry(filePath);
    }
  }
  active.sort((left, right) => left.record.startedAt - right.record.startedAt || (left.record.nonce ?? "").localeCompare(right.record.nonce ?? "") || left.filePath.localeCompare(right.filePath));
  return active[0]?.filePath ?? null;
}
async function isMalformedGateOwnerActive(filePath, stat) {
  const match = /^gate-(\d+)-[0-9a-f-]+\.json$/i.exec(path2.basename(filePath));
  if (!match) return true;
  const pid = Number(match[1]);
  if (!Number.isInteger(pid) || pid <= 0) return true;
  const createdAtMs = Number.isFinite(stat.birthtimeMs) && stat.birthtimeMs > 0 ? stat.birthtimeMs : stat.mtimeMs;
  return isRecordOwnerActive(
    {
      pid,
      startedAt: stat.mtimeMs,
      nonce: null,
      processStartIdentity: null,
      state: "held"
    },
    createdAtMs
  );
}
function sameRecord(left, right) {
  return left.pid === right.pid && left.startedAt === right.startedAt && left.nonce === right.nonce && left.processStartIdentity === right.processStartIdentity && left.state === right.state;
}
function malformedLockIdentity(stat) {
  return {
    dev: Number(stat.dev),
    ino: Number(stat.ino),
    size: Number(stat.size),
    mtimeMs: stat.mtimeMs
  };
}
function sameMalformedLockIdentity(left, right) {
  return left.dev === right.dev && left.ino === right.ino && left.size === right.size && left.mtimeMs === right.mtimeMs;
}
async function pathMatchesStaleCandidate(file, expected, requireCompleteRecord = false) {
  if (expected.kind === "record") {
    const moved = await readLockRecord(file, requireCompleteRecord);
    return typeof moved !== "string" && sameRecord(moved, expected.record);
  }
  try {
    const [stat, moved] = await Promise.all([fsp.stat(file), readLockRecord(file)]);
    return moved === "malformed" && sameMalformedLockIdentity(malformedLockIdentity(stat), expected.identity);
  } catch {
    return false;
  }
}
async function isRecordOwnerActive(record, lockCreatedAtMs) {
  try {
    process.kill(record.pid, 0);
  } catch (error) {
    const code = error?.code;
    if (code === "ESRCH") return false;
    if (code === "EPERM" || code === "EACCES") return true;
  }
  const identityProbe = processIdentityProbeOverride ? await processIdentityProbeOverride(record.pid) : await probeProcessIdentity(record.pid);
  if (identityProbe.status === "missing") return false;
  if (identityProbe.status === "unavailable") return true;
  const currentIdentity = identityProbe.identity;
  if (record.processStartIdentity) {
    return processIdentitiesMatch(record.processStartIdentity, currentIdentity);
  }
  if (record.pid === process.pid) return true;
  return true;
}
async function probeProcessIdentity(pid, runCommand = execFileAsync) {
  if (process.platform === "win32") {
    const fromPowershell = await readWindowsIdentityWithPowershell(pid, runCommand);
    if (fromPowershell.status !== "unavailable") return fromPowershell;
    const fromWmic = await readWindowsIdentityWithWmic(pid, runCommand);
    return fromWmic;
  }
  try {
    const { stdout } = await runCommand(
      "ps",
      ["-p", String(pid), "-o", "lstart="],
      {
        encoding: "utf8",
        timeout: 5e3,
        env: { ...process.env, LC_ALL: "C", TZ: "UTC0" }
      }
    );
    const value = stdout.trim().replace(/\s+/g, " ");
    if (!value) return { status: "unavailable" };
    const parsed = Date.parse(`${value} UTC`);
    const identity = processIdentityFromStartMs(parsed, value);
    return identity ? { status: "found", identity } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}
async function readWindowsIdentityWithPowershell(pid, runCommand) {
  try {
    const powershell = `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
    const script = `$p = Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}" -ErrorAction Stop; if ($null -eq $p) { 'MISSING' } else { $p.CreationDate.ToUniversalTime().Ticks }`;
    const { stdout } = await runCommand(
      powershell,
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script],
      { encoding: "utf8", timeout: 5e3, windowsHide: true }
    );
    const value = stdout.trim();
    if (value === "MISSING") return { status: "missing" };
    if (!/^\d+$/.test(value)) return { status: "unavailable" };
    const ticks = Number(value);
    const identity = processIdentityFromStartMs(ticks / 1e4 - 621355968e5);
    return identity ? { status: "found", identity } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}
async function readWindowsIdentityWithWmic(pid, runCommand) {
  try {
    const wmic = `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\wbem\\WMIC.exe`;
    const { stdout } = await runCommand(
      wmic,
      ["process", "where", `ProcessId=${pid}`, "get", "CreationDate", "/value"],
      { encoding: "utf8", timeout: 5e3, windowsHide: true }
    );
    const match = stdout.match(/CreationDate=(\d{14})\.(\d{1,6})([+-]\d{3})/i);
    if (!match) {
      return /^\s*No Instance\(s\) Available\.\s*$/i.test(stdout) ? { status: "missing" } : { status: "unavailable" };
    }
    const stamp = match[1];
    const micros = match[2].padEnd(6, "0");
    const offsetMinutes = Number(match[3]);
    const localMs = Date.UTC(
      Number(stamp.slice(0, 4)),
      Number(stamp.slice(4, 6)) - 1,
      Number(stamp.slice(6, 8)),
      Number(stamp.slice(8, 10)),
      Number(stamp.slice(10, 12)),
      Number(stamp.slice(12, 14)),
      Number(micros.slice(0, 3))
    );
    const identity = processIdentityFromStartMs(localMs - offsetMinutes * 6e4);
    return identity ? { status: "found", identity } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}
function estimateCurrentProcessIdentity() {
  return processIdentityFromStartMs(Date.now() - process.uptime() * 1e3);
}
function processIdentityFromStartMs(startedAtMs, legacyKey) {
  if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) return null;
  const normalized = Math.round(startedAtMs);
  return { key: legacyKey ?? `start-ms:${normalized}`, startedAtMs: normalized };
}
function isValidNonce(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function parseRecordedProcessStartMs(key) {
  const normalized = /^start-ms:(\d+)$/.exec(key);
  if (normalized) {
    const value = Number(normalized[1]);
    return value > 0 && Number.isFinite(value) ? value : null;
  }
  if (/^\d{15,}$/.test(key)) {
    const ticks = Number(key);
    const value = ticks / 1e4 - 621355968e5;
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  const parsed = Date.parse(`${key} UTC`);
  return Number.isFinite(parsed) ? parsed : null;
}
function processIdentitiesMatch(recordedKey, current) {
  if (recordedKey === current.key) return true;
  const recordedStartedAtMs = parseRecordedProcessStartMs(recordedKey);
  return recordedStartedAtMs !== null && current.startedAtMs !== null && Math.abs(recordedStartedAtMs - current.startedAtMs) <= LEGACY_PID_REUSE_TOLERANCE_MS;
}
async function writeAllAt(handle, text) {
  const bytes = Buffer.from(text, "utf8");
  let offset = 0;
  while (offset < bytes.byteLength) {
    const result = await handle.write(bytes, offset, bytes.byteLength - offset, offset);
    if (result.bytesWritten <= 0) throw new Error("lock record write made no progress");
    offset += result.bytesWritten;
  }
}
async function publishGateReleaseMarker(gatePath, nonce) {
  const markerPath = gateReleaseMarkerPath(gatePath);
  let handle = null;
  try {
    handle = await fsp.open(markerPath, "wx");
    await writeAllAt(handle, JSON.stringify({
      gateFile: path2.basename(gatePath),
      nonce
    }));
    await handle.sync();
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (!await hasValidGateReleaseMarker(gatePath, nonce)) throw error;
  } finally {
    await handle?.close().catch(() => void 0);
  }
}
async function hasValidGateReleaseMarker(gatePath, expectedNonce) {
  const markerPath = gateReleaseMarkerPath(gatePath);
  const gateDir = path2.dirname(gatePath);
  let gateRealDir;
  try {
    gateRealDir = await fsp.realpath(gateDir);
  } catch {
    return false;
  }
  let bytes;
  try {
    bytes = await readBoundedFileNoFollow(markerPath, 4 * 1024, {
      containWithin: gateRealDir,
      nonBlocking: true
    });
  } catch {
    return false;
  }
  if (bytes === null) return false;
  try {
    const value = JSON.parse(bytes.toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const obj = value;
    if (obj.gateFile !== path2.basename(gatePath)) return false;
    if (typeof obj.nonce !== "string" || !isValidNonce(obj.nonce)) return false;
    if (expectedNonce !== void 0 && obj.nonce !== expectedNonce) return false;
    return true;
  } catch {
    return false;
  }
}
async function pathExists(file) {
  try {
    await fsp.stat(file);
    return true;
  } catch {
    return false;
  }
}
async function restoreMovedPathSafely(from, to) {
  try {
    await fsp.link(from, to);
    await removePathWithRetry(from);
  } catch (error) {
    if (error?.code !== "EEXIST") return;
  }
}
async function removePathWithRetry(file) {
  for (let attempt = 0; attempt < REMOVE_RETRY_ATTEMPTS; attempt += 1) {
    try {
      await fsp.rm(file, { force: true });
      return;
    } catch (error) {
      const code = error.code;
      if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") return;
      if (attempt + 1 < REMOVE_RETRY_ATTEMPTS) await sleep(LOCK_RETRY_MS * (attempt + 1));
    }
  }
}
async function removeEmptyDirectoryWithRetry(dir) {
  for (let attempt = 0; attempt < EMPTY_DIR_REMOVE_RETRY_ATTEMPTS; attempt += 1) {
    try {
      await fsp.rmdir(dir);
      return;
    } catch (error) {
      const code = error.code;
      if (code === "ENOENT" || code === "ENOTDIR") return;
      if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES" && code !== "ENOTEMPTY") {
        return;
      }
      if (attempt + 1 < EMPTY_DIR_REMOVE_RETRY_ATTEMPTS) {
        await sleep(LOCK_RETRY_MS * (attempt + 1));
      }
    }
  }
}

// ../cindy-source/packages/auth-client/src/client.ts
import { z as z2 } from "zod";

// ../cindy-source/packages/auth-client/src/types.ts
import { z } from "zod";
var authRegionSchema = z.enum(["cn", "global"]);
var socialProviderSchema = z.enum(["apple", "google", "wechat"]);
var membershipSchema = z.object({
  tapdbChargeAlias: z.string().optional(),
  tapdbUsageAlias: z.string().optional(),
  id: z.string().min(1),
  passportId: z.string().min(1).optional(),
  kind: z.enum(["personal", "org"]),
  role: z.enum(["owner", "admin", "member"]),
  displayName: z.string(),
  // 用户自助设置的头像(auth-server PATCH /api/me/profile);null = 未设置。
  // optional 兼容尚未升级的旧 auth-server 响应(缺字段不整份拒绝)。
  avatarUrl: z.string().nullable().optional(),
  email: z.string().nullable(),
  orgId: z.string().nullable(),
  orgName: z.string().nullable(),
  // 企业实名与部门(auth-server GET /api/me 组织身份新增);personal 或未升级服务端省略。
  enterpriseName: z.string().nullable().optional(),
  department: z.string().nullable().optional(),
  departmentPath: z.array(z.string()).nullable().optional(),
  // 企业 logo(auth console 组织设置上传);personal 或未设置 = null。
  // optional 兼容尚未升级的旧 auth-server 响应(缺字段不整份拒绝)。
  orgLogoUrl: z.string().nullable().optional()
});
var captchaRequiredActionSchema = z.enum([
  "email_request_code",
  "phone_request_code"
]);
var captchaConfigSchema = z.object({
  provider: z.literal("turnstile"),
  siteKey: z.string().min(1),
  // 服务端可 append-only 扩展动作；当前客户端预认邮箱与短信发码，其他未知
  // 动作忽略，避免一个未来动作让整份 providers 响应解析失败。
  requiredFor: z.array(z.string()).transform(
    (actions) => actions.filter(
      (action) => captchaRequiredActionSchema.safeParse(action).success
    )
  )
});
var providerConfigSchema = z.object({
  region: authRegionSchema,
  attribution: z.enum(["phone", "email"]),
  email: z.boolean(),
  phone: z.boolean(),
  social: z.array(socialProviderSchema),
  // optional 兼容尚未升级的旧 auth-server 响应(缺字段不整份拒绝)。
  captcha: captchaConfigSchema.optional()
});
var ssoOrgConnectionSchema = z.object({
  connectionId: z.string().min(1),
  protocol: z.enum(["oidc", "saml", "cas"]),
  connectionName: z.string()
});
var ssoOrgDiscoverySchema = z.object({
  region: authRegionSchema,
  orgName: z.string(),
  // 不设 min(1)：服务端对「企业存在但未启用 SSO」可能返回 200 + connections:[]。
  // 让空数组通过 schema 校验，由 CindyAuthClient.discoverSsoOrg 显式映射成精确的
  // ORG_SSO_NOT_FOUND，而不是被当成 INVALID_RESPONSE 落到通用错误文案。
  connections: z.array(ssoOrgConnectionSchema)
});
var loginMethodSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("email_code") }),
  z.object({
    type: z.literal("sso"),
    connectionId: z.string().min(1),
    protocol: z.enum(["oidc", "saml", "cas"]),
    orgName: z.string(),
    connectionName: z.string(),
    ssoRequired: z.boolean()
  })
]);
var tokenPairSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  membership: membershipSchema
});
var accountTokenPairSchema = z.object({
  accountToken: z.string().min(1),
  accountRefreshToken: z.string().min(1)
});
var optionalAccountTokenFields = {
  accountToken: z.string().min(1).optional(),
  accountRefreshToken: z.string().min(1).optional(),
  accountDeletionRestored: z.literal(true).optional()
};
var okOutcomeSchema = tokenPairSchema.extend({
  status: z.literal("ok"),
  ...optionalAccountTokenFields
});
var selectAccountOutcomeSchema = z.object({
  status: z.literal("select_account"),
  loginTicket: z.string().min(1),
  accounts: z.array(membershipSchema).min(1),
  ...optionalAccountTokenFields
});
var bindingRequiredOutcomeSchema = z.object({
  status: z.literal("binding_required"),
  bindType: z.enum(["phone", "email"]),
  bindTicket: z.string().min(1)
});
var ssoVerificationRequiredOutcomeSchema = z.object({
  status: z.literal("sso_verification_required"),
  verificationTicket: z.string().min(1),
  channel: z.enum(["email", "sms"]),
  targetMasked: z.string().min(1)
});
var signupRequiredOutcomeSchema = z.object({
  status: z.literal("signup_required"),
  signupTicket: z.string().min(1),
  channel: z.string().min(1).max(32),
  targetMasked: z.string().min(1).optional()
});
var loginOutcomeSchema = z.discriminatedUnion("status", [
  okOutcomeSchema,
  selectAccountOutcomeSchema,
  bindingRequiredOutcomeSchema,
  ssoVerificationRequiredOutcomeSchema,
  signupRequiredOutcomeSchema
]).superRefine((outcome, ctx) => {
  if (outcome.status !== "ok" && outcome.status !== "select_account") return;
  if (Boolean(outcome.accountToken) !== Boolean(outcome.accountRefreshToken)) {
    ctx.addIssue({
      code: "custom",
      message: "accountToken and accountRefreshToken must be returned together"
    });
  }
});
var qrRegionSchema = authRegionSchema;
var qrExpiresAtSchema = z.string().min(1);
var qrLoginHandoffCreatedSchema = z.object({
  handoffId: z.string().min(1),
  scanToken: z.string().min(1),
  expiresAt: qrExpiresAtSchema,
  region: qrRegionSchema
});
var qrRequesterInfoSchema = z.object({
  clientType: z.enum(["desktop", "mobile", "web"]),
  deviceName: z.string().optional(),
  platform: z.string().optional()
});
var qrLoginPollSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending"), expiresAt: qrExpiresAtSchema }),
  z.object({ status: z.literal("denied") }),
  z.object({ status: z.literal("expired") }),
  z.object({ status: z.literal("approved"), outcome: loginOutcomeSchema })
]);
var qrHandoffStateSchema = z.union([
  z.object({
    status: z.enum(["pending", "claimed", "approved", "denied"]),
    expiresAt: qrExpiresAtSchema,
    requester: qrRequesterInfoSchema.optional()
  }),
  z.object({ status: z.literal("expired") })
]);
var accountMembershipSchema = membershipSchema.extend({
  orgSlug: z.string().nullable()
});
var meResponseSchema = z.object({
  membership: membershipSchema.extend({
    // Only a fresh response for the active organization can grant this capability.
    companyTokenReporting: z.object({ participating: z.boolean(), models: z.array(z.string()), orgRevision: z.number().int().nonnegative(), memberRevision: z.number().int().nonnegative() }).optional().catch(void 0)
  }),
  passportId: z.string().min(1),
  identities: z.array(membershipSchema)
});
var accountDeletionAvailabilitySchema = z.object({
  available: z.boolean(),
  verification: z.object({
    channel: z.enum(["email", "sms"]),
    maskedTarget: z.string().min(1)
  }).optional(),
  manualAppleRevocationRequired: z.boolean()
});
var accountDeletionChallengeSchema = z.object({
  challengeId: z.string().min(1),
  receiptToken: z.string().min(1),
  channel: z.enum(["email", "sms"]),
  maskedTarget: z.string().min(1),
  expiresAt: z.string().datetime()
});
var accountDeletionStatusSchema = z.object({
  status: z.enum(["pending", "processing", "completed", "cancelled"]),
  requestedAt: z.string().datetime(),
  deleteAfter: z.string().datetime(),
  processingAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  cancelledAt: z.string().datetime().optional()
});
var accountContactSchema = z.object({
  id: z.string().min(1).optional(),
  type: z.enum(["email", "phone"]),
  value: z.string().min(1),
  verifiedAt: z.string(),
  changeable: z.boolean().optional()
});
var accountIdentitiesSchema = z.object({
  contacts: z.array(accountContactSchema)
});
var contactChangeCodeSentSchema = z.object({
  status: z.literal("sent"),
  channel: z.enum(["email", "sms"]),
  maskedTarget: z.string().min(1)
});
var contactChangeTicketSchema = z.object({
  changeTicket: z.string().min(1),
  type: z.enum(["email", "phone"]),
  expiresAt: z.string().datetime()
});
var contactChangeConfirmedSchema = z.object({
  status: z.literal("ok"),
  contact: accountContactSchema
});
var desktopAuthorizationPollSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending") }),
  z.object({ status: z.literal("ok"), code: z.string().min(1) }),
  z.object({ status: z.literal("error"), error: z.string().min(1) }),
  z.object({ status: z.literal("expired") })
]);

// ../cindy-source/packages/auth-client/src/client.ts
var errorResponseSchema = z2.object({
  error: z2.object({ code: z2.string().optional(), message: z2.string().optional() }).optional(),
  code: z2.string().optional(),
  message: z2.string().optional()
});

// ../cindy-source/packages/auth-client/src/accountMetadata.ts
function accountVaultKey(realm, membershipId) {
  return JSON.stringify([realm, membershipId]);
}
function storedAccountMetadataFromMembership(membership, passportId) {
  return {
    membershipId: membership.id,
    passportId,
    displayName: membership.displayName,
    email: membership.email,
    avatarUrl: membership.avatarUrl ?? null,
    kind: membership.kind,
    role: membership.role,
    orgId: membership.orgId,
    orgName: membership.orgName,
    orgLogoUrl: membership.orgLogoUrl ?? null
  };
}

// ../cindy-source/packages/auth-client/src/sessionRealm.ts
import { z as z3 } from "zod";
var authSessionRecordSchema = z3.object({
  version: z3.literal(1),
  realm: authRegionSchema,
  refreshToken: z3.string().min(1)
});
var accountDeletionReceiptRecordV1Schema = z3.object({
  version: z3.literal(1),
  realm: authRegionSchema,
  receiptToken: z3.string().min(1)
});
var accountDeletionReceiptRecordV2Schema = z3.object({
  version: z3.literal(2),
  realm: authRegionSchema,
  receiptToken: z3.string().min(1),
  authIdentity: z3.string().min(1)
});
var accountDeletionReceiptRecordSchema = z3.discriminatedUnion(
  "version",
  [accountDeletionReceiptRecordV1Schema, accountDeletionReceiptRecordV2Schema]
);

// ../cindy-source/packages/auth-client/src/qrLoginPayload.ts
import { z as z4 } from "zod";
var wireSchema = z4.object({
  v: z4.literal(1),
  k: z4.literal("h"),
  r: authRegionSchema,
  i: z4.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  t: z4.string().regex(/^[A-Za-z0-9_-]{32,256}$/),
  n: z4.string().max(64).optional(),
  p: z4.string().max(16).optional()
});

// ../cindy-source/apps/desktop/src/main/authAccountLogoutPolicy.ts
function loggedOutAccountKeySet(vault) {
  return new Set(vault.loggedOutAccountKeys ?? []);
}
function restoreLoggedOutVaultAccount(vault, accountKey) {
  if (!vault.loggedOutAccountKeys?.includes(accountKey)) return;
  const remaining = vault.loggedOutAccountKeys.filter((key) => key !== accountKey);
  if (remaining.length > 0) {
    vault.loggedOutAccountKeys = remaining;
  } else {
    delete vault.loggedOutAccountKeys;
  }
}

// ../cindy-source/apps/desktop/src/main/authRefreshCommit.ts
var AUTH_ACCOUNT_VAULT_LOCK_FILE = ".cindy-auth-accounts-v1.lock";
function writeResourceSessionToVault(vault, pair, realm, passportId, options = {}) {
  const key = accountVaultKey(realm, pair.membership.id);
  if (options.restoreLoggedOutAccount) restoreLoggedOutVaultAccount(vault, key);
  vault.resources[key] = {
    realm,
    refreshToken: pair.refreshToken,
    metadata: storedAccountMetadataFromMembership(pair.membership, passportId),
    lastUsedAt: options.lastUsedAt ?? Date.now()
  };
  if (options.markActive !== false) {
    delete vault.signedOutAt;
    vault.activeAccountKey = key;
  }
}
function applyRefreshedCredentialsToVault(vault, input) {
  const { pair, realm, requestedRefreshToken } = input;
  const key = accountVaultKey(realm, pair.membership.id);
  const latestSession = input.readStoredSession();
  const requestedTokenStillStored = latestSession?.realm === realm && latestSession.refreshToken === requestedRefreshToken || vault.activeAccountKey === key && vault.resources[key]?.realm === realm && vault.resources[key]?.refreshToken === requestedRefreshToken || realm === input.buildRegion && input.readLegacyResourceRefreshToken() === requestedRefreshToken;
  const canClaimUninitializedVault = input.allowUnclaimedVault === true && vault.activeAccountKey === null && typeof vault.signedOutAt !== "number" && Object.keys(vault.resources).length === 0 && !loggedOutAccountKeySet(vault).has(key);
  const stillOwnsActiveSession = requestedTokenStillStored && (vault.activeAccountKey === key || canClaimUninitializedVault);
  const passportId = pair.membership.passportId;
  if (passportId && (stillOwnsActiveSession || vault.resources[key]?.refreshToken === requestedRefreshToken)) {
    writeResourceSessionToVault(vault, pair, realm, passportId, {
      markActive: stillOwnsActiveSession
    });
  }
  if (stillOwnsActiveSession) return "active";
  return vault.resources[key] ? "inactive" : "discarded";
}
export {
  AUTH_ACCOUNT_VAULT_LOCK_FILE,
  applyRefreshedCredentialsToVault,
  withCrossProcessLock
};
