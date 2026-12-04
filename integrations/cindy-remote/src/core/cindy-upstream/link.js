// Extracted from makecindy/cindy @ e39f54d24165ad2e4d03988e66ed928efda883c2; Apache-2.0. See third-party/CINDY-NOTICE.md.

// ../cindy-source/packages/device-link-protocol/src/sharedTask.ts
var SHARED_TASK_RELAY_CAPABILITY = "shared-task-v2";
function sharedTaskDeviceId(value) {
  if (typeof value !== "string" || value.length < 1 || value.length > 128) throw new Error("Invalid sharedTask device identifier");
  return value;
}
function sharedTaskIdentifier(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)) throw new Error("Invalid sharedTask identifier");
  return value;
}
function endpoint(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid sharedTask endpoint");
  const row2 = value;
  if (row2.role === "host" && row2.memberId === void 0) return { role: "host" };
  if (row2.role === "guest") return { role: "guest", memberId: sharedTaskIdentifier(row2.memberId) };
  throw new Error("Invalid sharedTask endpoint");
}
function parseSharedTaskScope(value, withSource = false) {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const row2 = value;
    const scope = { sharedTaskId: sharedTaskIdentifier(row2.sharedTaskId), target: endpoint(row2.target) };
    if (withSource) {
      scope.source = endpoint(row2.source);
      if (scope.source.role === scope.target.role) return null;
    }
    return scope;
  } catch {
    return null;
  }
}

// ../cindy-source/packages/device-link-protocol/src/providerShare.ts
var PROVIDER_SHARE_RELAY_CAPABILITY = "provider-share-v1";
var PROVIDER_SHARE_DIRECT_SIGNAL_CAPABILITY = "provider-share-direct-signal-v1";
function providerShareIdentifier(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)) throw new Error("Invalid providerShare identifier");
  return value;
}
function endpoint2(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid providerShare endpoint");
  const row2 = value;
  if (row2.role === "host" && row2.memberId === void 0) return { role: "host" };
  if (row2.role === "guest") return { role: "guest", memberId: providerShareIdentifier(row2.memberId) };
  throw new Error("Invalid providerShare endpoint");
}
function parseProviderShareScope(value, withSource = false) {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const row2 = value;
    const scope = { shareId: providerShareIdentifier(row2.shareId), target: endpoint2(row2.target) };
    if (withSource) {
      scope.source = endpoint2(row2.source);
      if (scope.source.role === scope.target.role) return null;
    }
    return scope;
  } catch {
    return null;
  }
}

// ../cindy-source/packages/device-link-protocol/src/protocol.ts
var PROTOCOL_VERSION = 1;
var MAX_FRAME_BYTES = 2 * 1024 * 1024;
var WS_MAX_PAYLOAD_BYTES = 4 * 1024 * 1024;
var ROUTED_KINDS = /* @__PURE__ */ new Set([
  "link-open",
  "link-accept",
  "link-close",
  "invoke",
  "invoke-result",
  "push"
]);
var SERVER_CAPABILITY_NOTIFY = "notify";

// ../cindy-source/packages/device-link/src/providerSharePeer.ts
var TAG = "provider-share";
function key(peer) {
  return JSON.stringify([TAG, peer.shareId, peer.role, peer.role === "guest" ? peer.memberId : null, peer.deviceId]).padEnd(129, "~");
}
function providerShareHostPeer(shareId, deviceId) {
  return key({ shareId: providerShareIdentifier(shareId), role: "host", deviceId: sharedTaskDeviceId(deviceId) });
}
function providerShareGuestPeer(shareId, memberId, deviceId) {
  return key({ shareId: providerShareIdentifier(shareId), role: "guest", memberId: providerShareIdentifier(memberId), deviceId: sharedTaskDeviceId(deviceId) });
}
function parseProviderSharePeer(value) {
  if (typeof value !== "string" || value.length <= 128 || value.length > 2048) return null;
  try {
    const parts = JSON.parse(value.replace(/~+$/, ""));
    if (!Array.isArray(parts) || parts.length !== 5 || parts[0] !== TAG) return null;
    const [, share, role, member, device] = parts;
    const shareId = providerShareIdentifier(share);
    const deviceId = sharedTaskDeviceId(device);
    let peer;
    if (role === "host" && member === null) peer = { shareId, role, deviceId };
    else if (role === "guest") peer = { shareId, role, deviceId, memberId: providerShareIdentifier(member) };
    else return null;
    return key(peer) === value ? peer : null;
  } catch {
    return null;
  }
}
function isProviderSharePeer(value) {
  return parseProviderSharePeer(value) !== null;
}

// ../cindy-source/packages/device-link/src/sharedTaskPeer.ts
function key2(peer) {
  return JSON.stringify([peer.sharedTaskId, peer.role, peer.role === "guest" ? peer.memberId : null, peer.deviceId]).padEnd(129, "~");
}
function sharedTaskHostPeer(sharedTaskId, deviceId) {
  return key2({ sharedTaskId: sharedTaskIdentifier(sharedTaskId), role: "host", deviceId: sharedTaskDeviceId(deviceId) });
}
function sharedTaskGuestPeer(sharedTaskId, memberId, deviceId) {
  return key2({ sharedTaskId: sharedTaskIdentifier(sharedTaskId), role: "guest", memberId: sharedTaskIdentifier(memberId), deviceId: sharedTaskDeviceId(deviceId) });
}
function parseSharedTaskPeer(value) {
  if (typeof value !== "string" || value.length <= 128 || value.length > 2048) return null;
  try {
    const parts = JSON.parse(value.replace(/~+$/, ""));
    if (!Array.isArray(parts) || parts.length !== 4) return null;
    const [task, role, member, device] = parts;
    const sharedTaskId = sharedTaskIdentifier(task);
    const deviceId = sharedTaskDeviceId(device);
    let peer;
    if (role === "host" && member === null) peer = { sharedTaskId, role, deviceId };
    else if (role === "guest") peer = { sharedTaskId, role, deviceId, memberId: sharedTaskIdentifier(member) };
    else return null;
    return key2(peer) === value ? peer : null;
  } catch {
    return null;
  }
}
function isSharedTaskPeer(value) {
  return parseSharedTaskPeer(value) !== null;
}

// ../cindy-source/packages/device-link/src/protocol.ts
function isScopedPeer(value) {
  return isSharedTaskPeer(value) || isProviderSharePeer(value);
}
var DeviceLinkError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "DeviceLinkError";
  }
  code;
  /**
   * true = 该错误击中的是一条**已发出**的 in-flight 请求(断连时被 failAllPending
   * 批量 reject):请求帧可能已送达对端,只是响应丢了。控制端的自动重试逻辑必须
   * 区分它与「发送前本地拒绝」(未置位)——对非幂等操作(如 enqueue)盲重前者
   * 会造成对端重复执行。
   */
  inFlight;
};
var DeviceLinkUnsentInvokeError = class extends DeviceLinkError {
  constructor() {
    super("BACKPRESSURE", "unsent invoke yielded to an available route");
    this.inFlight = false;
  }
};

// ../cindy-source/packages/device-link/src/sessionDeletion.ts
var SESSION_DELETE_STATUS_CHANNEL = "local-db:sessions:delete-status:v1";

// ../cindy-source/packages/device-link/src/filePeerRuntime.ts
var RPC_BODY_MAX_BYTES = 1024 * 1024;

// ../cindy-source/packages/device-link/src/filePeer.ts
var FILE_PEER_CHANNEL = "device-link:file-peer";
var FILE_PEER_RANGE_BYTES = 1024 * 1024;
var FILE_PEER_CHUNK_BYTES = 16 * 1024;
var FILE_PEER_MAX_BYTES = 2 * 1024 * 1024 * 1024;
var FILE_PEER_IDLE_MS = 5 * 6e4;
var FILE_PEER_WRITE_BATCH_BYTES = 256 * 1024;
var FILE_PEER_STREAM_RPC_MAX_TIMEOUT_MS = 60 * 6e4;
var STREAM_RPC_MAX_PAYLOAD = 4 * 1024 * 1024;
var STREAM_RPC_MAX_BODY_BASE64 = Math.ceil(RPC_BODY_MAX_BYTES / 3) * 4;

// ../cindy-source/packages/device-link/src/machineStatus.ts
var MACHINE_STATUS_CHANNEL = "maker:machine:status";

// ../cindy-source/packages/device-link/src/agentNetSwitch.ts
var AGENT_NET_SWITCH_CHANNEL = "device-link:agent-net-switch:v1";
var AGENT_NET_SWITCH_TIMEOUT_MS = 15e3;

// ../cindy-source/packages/device-link/src/sshAccess.ts
var SSH_ACCESS_CHANNEL = "device-link:ssh-access:v1";
var SSH_ACCESS_ANNOUNCE_CHANNEL = "device-link:ssh-access:announce";
var SSH_ACCESS_MAX_KEY_TEXT_CHARS = 4096;
var KEY_A = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJfYPtO9L0UmsOJcs+BJ3iMNHFGtQIONiQHLRdZfuvr7";
var KEY_B = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMaGP9ZBWsUOAER5H5Zf4eYmzMBURk1Zj2heBDSMKSOi";
var ENDPOINT = {
  user: "ubuntu",
  port: 22,
  addresses: [{ kind: "public", host: "203.0.113.7" }, { kind: "lan", host: "10.0.0.5" }, { kind: "mdns", host: "studio.local" }],
  hostKeys: [KEY_B]
};
var SSH_ACCESS_EXAMPLES = {
  publicKey: {
    valid: [
      { input: KEY_A, expected: { publicKey: KEY_A, comment: null } },
      { input: `${KEY_A} dash@laptop
`, expected: { publicKey: KEY_A, comment: "dash@laptop" } },
      { input: `  ${KEY_B}	work key  `, expected: { publicKey: KEY_B, comment: "work key" } }
    ],
    invalid: [
      "",
      `from="10.0.0.1" ${KEY_A}`,
      `command="/bin/true" ${KEY_A}`,
      `${KEY_A}
${KEY_B}`,
      `${KEY_A}\r
\r
`,
      `${KEY_A} bad\0comment`,
      "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAAAgQDP863DXU2kt+JxGl4OIGkm5niIiGGWywhJGTjR7FoN",
      "sk-ssh-ed25519@openssh.com AAAAGnNrLXNzaC1lZDI1NTE5QG9wZW5zc2guY29tAAAAIJfYPtO9L0UmsOJcs+BJ3iMNHFGtQIONiQHLRdZfuvr7",
      // Truncated, padded and wrong-header blobs.
      "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJfYPtO9L0UmsOJcs+BJ3iMNHFGtQIONiQHLRdZfuvr",
      "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJfYPtO9L0UmsOJcs+BJ3iMNHFGtQIONiQHLRdZfuvr7==",
      "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAQJfYPtO9L0UmsOJcs+BJ3iMNHFGtQIONiQHLRdZfuvr7",
      `${KEY_A} ${"x".repeat(SSH_ACCESS_MAX_KEY_TEXT_CHARS)}`
    ]
  },
  request: {
    valid: [
      { input: { action: "status" }, expected: { action: "status" } },
      { input: { action: "status", future: true }, expected: { action: "status" } },
      { input: { action: "enroll", requestId: "enroll-0001", publicKey: KEY_A }, expected: { action: "enroll", requestId: "enroll-0001", publicKey: KEY_A } },
      { input: { action: "withdraw", requestId: "withdraw_0001" }, expected: { action: "withdraw", requestId: "withdraw_0001" } }
    ],
    invalid: [
      null,
      [],
      { action: "unknown" },
      { action: "enroll", requestId: "short", publicKey: KEY_A },
      { action: "enroll", requestId: "enroll-0001", publicKey: `${KEY_A} comment` },
      { action: "enroll", requestId: "enroll-0001", publicKey: `${KEY_A}
` },
      { action: "enroll", requestId: "enroll-0001", publicKey: `no-pty ${KEY_A}` },
      { action: "enroll", requestId: "enroll-0001" },
      { action: "withdraw", requestId: "has space 0001" },
      { action: "withdraw" }
    ]
  },
  status: {
    valid: [
      {
        input: { version: 1, enabled: true, blocked: null, authorized: true, revision: 42, endpoint: ENDPOINT },
        expected: { version: 1, enabled: true, blocked: null, authorized: true, revision: 42, endpoint: ENDPOINT }
      },
      {
        // A newer target: unknown fields, an unknown block reason and an unknown address kind degrade instead of failing.
        input: {
          version: 2,
          enabled: true,
          blocked: "NEW_REASON",
          authorized: false,
          revision: 0,
          extra: { a: 1 },
          endpoint: { ...ENDPOINT, addresses: [{ kind: "relay", host: "r.example.com" }, { kind: "lan", host: "fd00::5" }] }
        },
        expected: {
          version: 2,
          enabled: true,
          blocked: "UNKNOWN",
          authorized: false,
          revision: 0,
          endpoint: { ...ENDPOINT, addresses: [{ kind: "lan", host: "fd00::5" }] }
        }
      },
      {
        // Values that would inject SSH config lines are dropped; an invalid user drops the whole endpoint.
        input: {
          version: 1,
          enabled: true,
          blocked: null,
          authorized: true,
          revision: 7,
          endpoint: { ...ENDPOINT, addresses: [{ kind: "lan", host: "a.local\nProxyCommand evil" }], hostKeys: [`${KEY_A}
Host *`] }
        },
        expected: {
          version: 1,
          enabled: true,
          blocked: null,
          authorized: true,
          revision: 7,
          endpoint: { ...ENDPOINT, addresses: [], hostKeys: [] }
        }
      },
      {
        input: { version: 1, enabled: true, blocked: null, authorized: true, revision: 8, endpoint: { ...ENDPOINT, user: "root\nHost *" } },
        expected: { version: 1, enabled: true, blocked: null, authorized: true, revision: 8, endpoint: null }
      },
      {
        input: { version: 1, enabled: false, blocked: "PLATFORM_UNSUPPORTED", authorized: false, revision: 3, endpoint: null },
        expected: { version: 1, enabled: false, blocked: "PLATFORM_UNSUPPORTED", authorized: false, revision: 3, endpoint: null }
      }
    ],
    invalid: [
      null,
      { enabled: "yes", blocked: null, authorized: true, revision: 1, endpoint: null },
      { enabled: true, blocked: null, authorized: true, revision: -1, endpoint: null },
      { enabled: true, blocked: null, authorized: true, revision: 1.5, endpoint: null },
      { enabled: true, blocked: null, revision: 1, endpoint: null }
    ]
  },
  announce: {
    valid: [
      { input: { version: 1, enabled: true, revision: 9, authorized: false }, expected: { version: 1, enabled: true, revision: 9, authorized: false } },
      { input: { enabled: false, revision: 0, authorized: false, extra: "x" }, expected: { version: 1, enabled: false, revision: 0, authorized: false } }
    ],
    invalid: [null, { enabled: true, revision: "9", authorized: false }, { enabled: true, revision: 9 }]
  }
};

// ../cindy-source/packages/device-link/src/peerAppUpdate.ts
var PEER_APP_UPDATE_CHANNEL = "device-link:peer-app-update:v1";
var PEER_APP_UPDATE_TIMEOUT_MS = 2e4;

// ../cindy-source/packages/device-link/src/deviceRemoteSettings.ts
var DEVICE_REMOTE_SETTINGS_CHANNEL = "device-link:remote-settings:v1";
var DEVICE_REMOTE_SETTINGS_TIMEOUT_MS = 3e4;

// ../cindy-source/packages/device-link/src/voiceCall.ts
var DL_VOICE_CALL_CHANNEL = "device-link:voice:call";
var DL_VOICE_CALL_EVENT_CHANNEL = "device-link:voice:call:event";

// ../cindy-source/packages/device-link/src/providerGroup.ts
var PROVIDER_GROUP_REMOTE_CHANNEL = "provider-group:remote";
var PROVIDER_GROUP_CHANGED_CHANNEL = "provider-group:changed";

// ../cindy-source/packages/device-link/src/remoteAgent.ts
var REMOTE_AGENT_CHANNEL = "maker:remote-agent:v1";
var REMOTE_AGENT_KINDS = ["claude-code", "codex", "pi"];
var REMOTE_AGENT_PLUGIN_ENGINE_KIND = "acp";
var REMOTE_AGENT_ENGINE_KINDS = [...REMOTE_AGENT_KINDS, REMOTE_AGENT_PLUGIN_ENGINE_KIND];
var REMOTE_AGENT_UPLOAD_CHUNK_BYTES = 512 * 1024;
var REMOTE_AGENT_MAX_PAYLOAD_BYTES = 64 * 1024 * 1024;
var REMOTE_AGENT_MAX_UPLOAD_CHUNKS = REMOTE_AGENT_MAX_PAYLOAD_BYTES / REMOTE_AGENT_UPLOAD_CHUNK_BYTES;
var REMOTE_AGENT_MAX_INLINE_PAYLOAD_CHARS = 1024 * 1024;
var REMOTE_AGENT_READ_MAX_BYTES = 512 * 1024;
var REMOTE_AGENT_POLL_MAX_BYTES = 1536 * 1024;
var REMOTE_AGENT_POLL_MIN_BYTES = 64 * 1024;
var REMOTE_AGENT_READ_WAIT_MS = 1e4;
var REMOTE_AGENT_MAX_POLL_RUNS = 64;
var REMOTE_AGENT_IDLE_RECLAIM_MAX_MINUTES = 1440;
var REMOTE_AGENT_CALLBACKS = [
  "onTranscriptUserEntry",
  "onInvalidResumeSession",
  "onInteractionStateChange"
];
var REMOTE_AGENT_MAX_PUSH_CHARS = 3 * 1024 * 1024;
var REMOTE_AGENT_MAX_MANAGED_SKILLS = 512;
var MANAGED_SKILL_COMMAND = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}:[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
var SHA256_HEX = /^[0-9a-f]{64}$/;
function parseManagedSkillCaps(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const digests = value.digests;
  const out = {};
  if (digests && typeof digests === "object" && !Array.isArray(digests)) {
    for (const [command, digest] of Object.entries(digests).slice(0, REMOTE_AGENT_MAX_MANAGED_SKILLS)) {
      if (MANAGED_SKILL_COMMAND.test(command) && typeof digest === "string" && SHA256_HEX.test(digest)) out[command] = digest;
    }
  }
  return { managedSkills: { digests: out } };
}
var ID = /^[0-9a-f-]{36}$/;
var CONN_ID = /^[A-Za-z0-9_-]{1,64}$/;
var HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,128}$/;
var MAX_HEADERS = 64;
var MAX_HEADER_VALUE = 8192;
var MAX_PATH = 2048;
var MAX_MESSAGE = 2048;
var BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
function invalid() {
  throw new Error("REMOTE_AGENT_INVALID");
}
function record(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value;
}
function id(value) {
  if (typeof value !== "string" || !ID.test(value)) invalid();
  return value;
}
function count(value, max) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) invalid();
  return value;
}
function base64Chars(bytes) {
  return Math.ceil(bytes / 3) * 4;
}
function base64(value, maxBytes) {
  if (typeof value !== "string" || value.length > base64Chars(maxBytes) || !BASE64.test(value)) invalid();
  return value;
}
function oneOf(value, allowed) {
  if (typeof value !== "string" || !allowed.includes(value)) invalid();
  return value;
}
function isRemoteAgentReadInvoke(channel2, args) {
  if (channel2 !== REMOTE_AGENT_CHANNEL) return false;
  const request = args?.[0];
  return !!request && typeof request === "object" && request.op === "poll";
}
function remoteAgentInvokeHoldMs(channel2, args) {
  if (!isRemoteAgentReadInvoke(channel2, args)) return 0;
  const waitMs = args[0].waitMs;
  if (waitMs === void 0) return REMOTE_AGENT_READ_WAIT_MS;
  return Number.isSafeInteger(waitMs) && waitMs >= 0 ? Math.min(waitMs, REMOTE_AGENT_READ_WAIT_MS) : 0;
}
var READ_RESULT_ACCEPT_BYTES = 2 * 1024 * 1024;
function parseRemoteAgentCaps(value) {
  const v = record(value);
  const agents = Array.isArray(v.agents) ? v.agents.flatMap((item) => {
    const entry = item && typeof item === "object" ? item : null;
    if (!entry || !REMOTE_AGENT_KINDS.includes(entry.kind)) return [];
    return [{ kind: entry.kind, available: entry.available === true }];
  }) : [];
  const caps = {
    ...v.runtimeSelectionReceipt === true ? { runtimeSelectionReceipt: true } : {},
    ...v.companyTokenReporting === true ? { companyTokenReporting: true } : {},
    version: count(v.version, 1e3),
    agents,
    maxRuns: count(v.maxRuns, 1e3),
    ...typeof v.runCapacityAvailable === "boolean" ? { runCapacityAvailable: v.runCapacityAvailable } : {},
    uploadChunkBytes: count(v.uploadChunkBytes, REMOTE_AGENT_UPLOAD_CHUNK_BYTES),
    maxPayloadBytes: count(v.maxPayloadBytes, Number.MAX_SAFE_INTEGER),
    ...v.virtualWorkspace === true ? { virtualWorkspace: true } : {},
    ...v.localApplication === true ? { localApplication: true } : {},
    ...v.nativeFork === true ? { nativeFork: true } : {},
    ...v.nativeHistoryTransfer === true ? { nativeHistoryTransfer: true } : {},
    ...v.nativeHistoryBackup === true ? { nativeHistoryBackup: true } : {},
    ...v.imageRecovery === true ? { imageRecovery: true } : {},
    ...v.imageRecoveryRelay === true ? { imageRecoveryRelay: true } : {},
    ...v.sharedImageGeneration === true ? { sharedImageGeneration: true } : {},
    ...v.sharedBuiltinOpenAiImage === true ? { sharedBuiltinOpenAiImage: true } : {},
    ...v.pluginEngines === true ? { pluginEngines: true } : {},
    ...v.guestRelay === true ? { guestRelay: true } : {},
    ...v.directGuestExecution === true ? { directGuestExecution: true } : {},
    ...v.directGuestStandby === true ? { directGuestStandby: true } : {},
    ...v.linkedShareExecutor === true ? { linkedShareExecutor: true } : {},
    ...v.groupContinuity === true ? { groupContinuity: true } : {},
    ...v.relayModelAccess === true ? { relayModelAccess: true } : {},
    ...v.reshareConsent === true ? { reshareConsent: true } : {},
    ...v.reshareBatch === true ? { reshareBatch: true } : {},
    // 可选能力：不合法时当作没声明，不让整个 caps 作废。
    ...Number.isSafeInteger(v.idleReclaimMinutes) && v.idleReclaimMinutes >= 0 && v.idleReclaimMinutes <= REMOTE_AGENT_IDLE_RECLAIM_MAX_MINUTES ? { idleReclaimMinutes: v.idleReclaimMinutes } : {},
    ...v.subscriptionFastPolicy === true ? { subscriptionFastPolicy: true } : {},
    ...v.subscriptionFastPolicyCache === true ? { subscriptionFastPolicyCache: true } : {},
    ...parseManagedSkillCaps(v.managedSkills)
  };
  if (caps.version < 1 || caps.maxRuns < 1 || caps.uploadChunkBytes < 1) invalid();
  return caps;
}
function parseRemoteAgentReadResult(value) {
  const v = record(value);
  const result = { cursor: count(v.cursor, Number.MAX_SAFE_INTEGER) };
  if (v.from !== void 0) {
    result.from = count(v.from, Number.MAX_SAFE_INTEGER);
    if (result.from > result.cursor) invalid();
  }
  if (v.data !== void 0) result.data = base64(v.data, READ_RESULT_ACCEPT_BYTES);
  if (v.done !== void 0) {
    if (v.done !== true) invalid();
    result.done = true;
  }
  return result;
}
function parseRemoteAgentPollResult(value) {
  const v = record(value);
  if (!Array.isArray(v.runs) || v.runs.length > REMOTE_AGENT_MAX_POLL_RUNS) invalid();
  return {
    runs: v.runs.map((item) => {
      const entry = record(item);
      return {
        runId: id(entry.runId),
        ...parseRemoteAgentReadResult(entry),
        ...entry.missing === true ? { missing: true } : {}
      };
    })
  };
}
function errorInfo(value) {
  const v = record(value);
  return {
    code: typeof v.code === "string" ? v.code.slice(0, 128) : "INTERNAL",
    message: typeof v.message === "string" ? v.message.slice(0, MAX_MESSAGE) : "",
    ...typeof v.name === "string" && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v.name) ? { name: v.name } : {}
  };
}
function headerList(value) {
  if (!Array.isArray(value) || value.length > MAX_HEADERS) invalid();
  return value.map((entry) => {
    if (!Array.isArray(entry) || entry.length !== 2) invalid();
    const [name, headerValue] = entry;
    if (typeof name !== "string" || !HEADER_NAME.test(name)) invalid();
    if (typeof headerValue !== "string" || headerValue.length > MAX_HEADER_VALUE || /[\r\n\0]/.test(headerValue)) invalid();
    return [name, headerValue];
  });
}
function reverseRequest(value) {
  const v = record(value);
  switch (v.type) {
    case "model-access":
      if (v.model !== void 0 && (typeof v.model !== "string" || !v.model || v.model.length > 512)) invalid();
      return { type: "model-access", ...typeof v.model === "string" ? { model: v.model } : {} };
    case "interaction":
      return { type: "interaction", request: v.request };
    case "http": {
      if (typeof v.method !== "string" || !/^[A-Z]{3,7}$/.test(v.method)) invalid();
      if (typeof v.path !== "string" || !v.path.startsWith("/") || v.path.length > MAX_PATH || /[\s\0]/.test(v.path)) invalid();
      return {
        type: "http",
        method: v.method,
        path: v.path,
        headers: headerList(v.headers),
        ...v.body !== void 0 ? { body: base64(v.body, REMOTE_AGENT_MAX_PAYLOAD_BYTES) } : {}
      };
    }
    case "callback":
      return {
        type: "callback",
        name: oneOf(v.name, REMOTE_AGENT_CALLBACKS),
        args: Array.isArray(v.args) ? v.args : []
      };
    default:
      invalid();
  }
}
function parseRemoteAgentStreamItem(line) {
  let parsed;
  try {
    parsed = JSON.parse(line);
  } catch {
    invalid();
  }
  const v = record(parsed);
  switch (v.t) {
    case "started":
      return { t: "started", handle: record(v.handle) };
    case "start-failed":
      return { t: "start-failed", error: errorInfo(v.error) };
    case "event":
      return { t: "event", event: v.event };
    case "state":
      return { t: "state", state: record(v.state) };
    case "result":
      return v.ok === true ? { t: "result", callId: id(v.callId), ok: true, ...v.value !== void 0 ? { value: v.value } : {} } : { t: "result", callId: id(v.callId), ok: false, error: errorInfo(v.error) };
    case "request":
      return { t: "request", requestId: id(v.requestId), request: reverseRequest(v.request) };
    case "cancel":
      return { t: "cancel", requestId: id(v.requestId) };
    case "ws": {
      if (typeof v.connId !== "string" || !CONN_ID.test(v.connId)) invalid();
      const kind = oneOf(v.kind, ["open", "message", "close"]);
      return {
        t: "ws",
        connId: v.connId,
        kind,
        ...typeof v.path === "string" && v.path.length <= MAX_PATH ? { path: v.path } : {},
        ...typeof v.data === "string" ? { data: v.data } : {}
      };
    }
    case "closed":
      return {
        t: "closed",
        reason: typeof v.reason === "string" ? v.reason.slice(0, 128) : "unknown",
        ...v.error !== void 0 ? { error: errorInfo(v.error) } : {},
        ...v.idleReclaimed === true ? { idleReclaimed: true } : {}
      };
    default:
      return null;
  }
}

// ../cindy-source/packages/device-link/src/orcaRemoteWorker.ts
var ORCA_REMOTE_WORKER_CAPS_CHANNEL = "maker:orca:remote-worker:caps";
var ORCA_REMOTE_WORKER_MODELS_CHANNEL = "maker:orca:remote-worker:models";
var ORCA_REMOTE_WORKER_OPEN_CHANNEL = "maker:orca:remote-worker:open";
var ORCA_REMOTE_WORKER_ARCHIVE_CHANNEL = "maker:orca:remote-worker:archive";
var ORCA_REMOTE_WORKER_RELEASE_CHANNEL = "maker:orca:remote-worker:release";
var ORCA_REMOTE_WORKER_BRIDGE_CHANNEL = "maker:orca:remote-worker:bridge";
var ORCA_EXECUTION_DEVICES_CHANNEL = "maker:orca:execution-devices";
var ORCA_REMOTE_WORKER_OPEN_TIMEOUT_MS = 6e4;

// ../cindy-source/packages/device-link/src/taskMigration.ts
var TASK_MIGRATION_CHANNEL = "maker:task-copy";
var TASK_MIGRATION_ESTIMATE_TIMEOUT_MS = 3 * 6e4;
var TASK_MIGRATION_RECEIVE_TIMEOUT_MS = 30 * 6e4;

// ../cindy-source/packages/device-link/src/setupSnapshot.ts
var SETUP_SNAPSHOT_CHANNEL = "maker:setup-snapshot";
var SETUP_SNAPSHOT_TIMEOUT_MS = 6e4;
var SETUP_SNAPSHOT_LIMITS = {
  settingsGroups: 64,
  settingsGroupBytes: 64 * 1024,
  rendererPrefs: 128,
  rendererPrefBytes: 64 * 1024,
  plugins: 300,
  pluginSources: 32,
  skills: 500,
  mcpServers: 100,
  providers: 64,
  providerBytes: 128 * 1024,
  builtinTools: 64,
  hints: 64,
  sshHosts: 200
};

// ../cindy-source/packages/device-link/src/setupTransfer.ts
var SETUP_TRANSFER_CHANNEL = "maker:setup-transfer";
var SETUP_TRANSFER_SKILL_CHUNK_BYTES = 700 * 1024;
var SETUP_TRANSFER_SKILL_MAX_BYTES = 10 * 1024 * 1024;
var SETUP_TRANSFER_TIMEOUT_MS = 5 * 6e4;
var SETUP_TRANSFER_CONFIRM_MS = 2 * 6e4;
var MAX_SKILL_CHUNK_BASE64_LEN = Math.ceil(SETUP_TRANSFER_SKILL_CHUNK_BYTES / 3) * 4;

// ../cindy-source/packages/device-link/src/companionCloud.ts
var COMPANION_CLOUD_CAPS_CHANNEL = "maker:companion-cloud:caps";
var COMPANION_CLOUD_LEGACY_SKILL_MAX_BODY_BYTES = 64 * 1024;
var COMPANION_LIVE_CHANNEL = "maker:companion-live:read";
var COMPANION_CLOUD_TARGETS_CHANNEL = "maker:companion-cloud:targets";
var COMPANION_CLOUD_HAND_OVER_CHANNEL = "maker:companion-cloud:hand-over";
var COMPANION_CLOUD_HAND_OVER_TIMEOUT_MS = 7 * 6e4;
var COMPANION_CLOUD_MERGE_CHANNEL = "maker:companion-cloud:merge";
var COMPANION_CLOUD_MERGE_TIMEOUT_MS = 10 * 6e4;
var COMPANION_CLOUD_FLUSH_CHANNEL = "maker:companion-cloud:flush";

// ../cindy-source/packages/device-link/src/remoteResources.ts
var REMOTE_RESOURCE_MANIFEST_CHANNEL = "maker:remote-resources:manifest";
var REMOTE_RESOURCE_LIST_CHANNEL = "maker:remote-resources:list";
var REMOTE_RESOURCE_GET_CHANNEL = "maker:remote-resources:get";
var REMOTE_RESOURCE_INVOKE_CHANNEL = "maker:remote-resources:invoke";
var REMOTE_RESOURCE_CHANGED_CHANNEL = "maker:remote-resources:changed";
var REMOTE_RESOURCE_CHANNELS = [
  REMOTE_RESOURCE_MANIFEST_CHANNEL,
  REMOTE_RESOURCE_LIST_CHANNEL,
  REMOTE_RESOURCE_GET_CHANNEL,
  REMOTE_RESOURCE_INVOKE_CHANNEL
];
var MAX_ACTION_INPUT_BYTES = 64 * 1024;

// ../cindy-source/packages/device-link/src/topics.ts
var TASK_ACTIVITY_SNAPSHOT = "agent-island:task-activity";
var SESSION_ACTIVITY_CHANNEL = "local-db:sessions:activity";
var SESSION_SYNC_CHANNEL = "maker:session-sync";
var MAKER_EVENT_BATCH_CHANNEL = "maker:event:batch";
var PLUGIN_ENGINES_CHANGED_CHANNEL = "maker:plugin-engines:changed";
var CONTROLLED_PLUGIN_ENGINES_CHANGED_CHANNEL = "maker:controlled-plugin-engines:changed";

// ../cindy-source/packages/device-link/src/remoteDesktopIce.ts
var REMOTE_DESKTOP_ICE_CONFIG_TIMEOUT_MS = 8e3;
var REMOTE_DESKTOP_OFFER_BUDGET = {
  captureReadyMs: 1e4,
  platformStatusMs: 8e3,
  // Windows Node-API probe: pipe open 3s, write 5s, and ready read 5s.
  platformHandshakeMs: 13e3,
  sourcesMs: 5e3,
  hostMs: 18e3
};
var REMOTE_DESKTOP_INVOKE_MS = REMOTE_DESKTOP_OFFER_BUDGET.captureReadyMs + REMOTE_DESKTOP_OFFER_BUDGET.platformStatusMs + REMOTE_DESKTOP_OFFER_BUDGET.platformHandshakeMs + REMOTE_DESKTOP_OFFER_BUDGET.sourcesMs + REMOTE_DESKTOP_OFFER_BUDGET.hostMs + 5e3;
var REMOTE_DESKTOP_NETWORK = {
  iceConfigMs: REMOTE_DESKTOP_ICE_CONFIG_TIMEOUT_MS,
  iceConfigBridgeMs: 500,
  maxCandidates: 128,
  batchSize: 16,
  pollMs: 250,
  exchangeMs: 3e4,
  disconnectedMs: 5e3,
  answerMs: REMOTE_DESKTOP_INVOKE_MS + 2e3,
  connectMs: 15e3,
  legacyGatherMs: 5e3,
  stableMs: 3e4,
  retryMs: [1e3, 3e3, 8e3]
};

// ../cindy-source/packages/device-link/src/allowlist.ts
var DL_SUBSCRIBE_CHANNEL = "device-link:subscribe";
var DL_UNSUBSCRIBE_CHANNEL = "device-link:unsubscribe";
var DL_HISTORY_MESSAGES_CHANNEL = "local-db:history:messages";
var DL_HISTORY_QUERY_CHANNEL = "local-db:history:query";
var DL_SESSION_HANDOFF_CHANNEL = "maker:session:handoff";
var DL_SESSION_REFERENCE_CAPABILITY_CHANNEL = "maker:input:session-reference-capability";
var DL_MEDIA_FETCH_CHANNEL = "device-link:media:fetch";
var DL_USAGE_WIDGET_SNAPSHOT_CHANNEL = "device-link:usage-widget:snapshot:v1";
var DL_VOICE_TRANSCRIBE_CHANNEL = "device-link:voice:transcribe";
var DL_VOICE_CREDENTIAL_SYNC_CHANNEL = "device-link:voice:credential-sync";
var DL_TELEGRAM_STATUS_CHANNEL = "device-link:telegram:status";
var DL_TELEGRAM_SET_ONLINE_CHANNEL = "device-link:telegram:set-online";
var DL_VOICE_DICTIONARY_LEARNING_CHANNEL = "device-link:voice:dictionary-learning";
var DL_VOICE_DICTIONARY_GET_CHANNEL = "device-link:voice:dictionary:get";
var DL_VOICE_DICTIONARY_MUTATE_CHANNEL = "device-link:voice:dictionary:mutate";
var CORE_INVOKE_CHANNELS = [
  // —— 会话生命周期 ——
  "maker:create-session",
  "maker:close-session",
  "maker:abort-session",
  "maker:send",
  // Task-bound official MCP App bridge. No credentials or arbitrary endpoint selection.
  "maker:mcp-apps:v1",
  // Answer-component plugin calls: the task's computer resolves the plugin, runs the
  // task's own permission check and executes; a viewer cannot pick another computer.
  "maker:answer-plugin-call:v1",
  DL_SESSION_HANDOFF_CHANNEL,
  "maker:steer",
  // 控制端输入框开始打字时，请被控端提前启动该任务的 Agent。被控端只对普通任务、
  // 本机运行的 Agent 生效，限量并空闲回收；旧被控端 CHANNEL_NOT_ALLOWED → 控制端静默忽略。
  "maker:session:prewarm",
  "maker:list-active",
  "maker:any-session-in-turn",
  "maker:session-in-turn",
  // Review evidence and the Reviewer session are created on the data-owning
  // device. The handler remains host-owned; this only permits the explicit
  // start request to cross the device-link tunnel.
  "maker:review:start",
  // —— 输入队列(input queue 全集,无本机副作用)——
  DL_SESSION_REFERENCE_CAPABILITY_CHANNEL,
  "maker:input:get-projection",
  "maker:input:enqueue",
  "maker:input:compact",
  // 手动压缩(pi 原生 compact,capability-aware):上下文环 / 会话菜单对远程 pi 会话
  // 隧道到被控端执行。业务 handler 无 sender / 本机 UI 副作用,真相在被控端。
  // 长 LLM 摘要请求可能远超默认 30s → INVOKE_TIMEOUT_OVERRIDES_MS 覆盖(见下)。
  "maker:compact-session",
  "maker:input:steer",
  "maker:input:stop",
  "maker:input:resume",
  "maker:images:retry",
  "maker:input:retry-last-error",
  "maker:input:clear-error",
  "maker:input:cancel-usage-limit-wait",
  "maker:input:remove",
  "maker:input:update-text",
  // 整条内容替换(文本+附件),手机端排队消息复用 composer 编辑;老被控端无 handler →
  // CHANNEL_NOT_ALLOWED,控制端按「仅文本变化降级 update-text / 附件变化提示升级」处理。
  "maker:input:update-content",
  "maker:input:move",
  "maker:input:set-expanded",
  "maker:input:set-interaction-lock",
  "maker:input:set-edit-lock",
  "maker:input:set-hold",
  "maker:input:clear-session",
  // device-link:auth error 重试失败/放弃时控制端调此补落被控端 DB;被控端 main 执行无 sender 依赖。
  "maker:persist-turn-error-deferred",
  // —— 交互审批(permission / ask / plan)——
  "maker:resolve-interaction",
  // 打开/重连/刷新会话时拉当前挂起交互快照,重建可操作面板(只读)。
  "maker:get-pending-interactions",
  // —— 运行时切换 ——
  "maker:set-model",
  // 同一会话 Claude Code / Codex 切换采用 pending intent：写入口只登记意图，
  // 只读入口供控制端重连后恢复 main 权威状态；两者都无 event.sender / 本机 UI 副作用。
  "maker:switch-session-agent",
  "maker:get-session-agent-switch-intent",
  "maker:set-effort",
  "maker:set-permission-mode",
  "maker:set-fast-mode",
  // Pi 本机模型思考开关。runtime-only，无 session 列；老被控端无 handler →
  // CHANNEL_NOT_ALLOWED，控制端按 capabilities.thinkingToggle 隐藏入口。
  "maker:set-thinking-enabled",
  // 计划模式一级开关(runtime-only, 持久化经 dispatch persistRemoteSetting 回流)。
  // 老被控端无 handler → CHANNEL_NOT_ALLOWED → 控制端 UI 本就按 capabilities.planMode 缺失隐藏入口。
  "maker:set-plan-mode",
  // 任务级工作上下文窗口档位(会话级设置, 无本机 shell/UI 副作用; 控制端 DB 是被控端那份,
  // 写本机不生效)。被控端落库并应用到活实例。老被控端无 handler → CHANNEL_NOT_ALLOWED
  // → 控制端提示「该设备版本不支持」并保留原档位。
  "maker:set-context-window-budget",
  // 任务级窗口边界的只读查询(路由默认/物理上限/该路由模型级上限):控制端打开远程档位
  // 菜单时拉一次,才能给出「更大」的档位。无 event.sender / 无本机副作用,不写任何存储。
  // 老被控端无 handler → CHANNEL_NOT_ALLOWED → 控制端退回「只允许收紧」。
  "maker:get-context-window-bounds",
  // Same-account, read-only native window numbers. No config contents, paths or
  // credentials; no settings writes. Old hosts reject this channel as unsupported.
  "maker:model-context-limit:get",
  "maker:set-extra-dirs",
  "maker:set-writable-dirs",
  // Pi 原生分支树:只读快照 + 当前会话内导航。导航业务 handler 在被控端原子同步
  // SDK leaf 与 SQLite 可见时间线，不依赖 sender/窗口，真相也只在被控端。
  "maker:get-session-tree",
  "maker:navigate-session-tree",
  // 会话「非选中模型」effort/fast 写穿(控制端 → 被控端):控制端纯显示,改非选中行的预设记忆时
  // 通知被控端,被控端调它原来的本地 setter(setSessionModelEffort/Fast)写真实存储。选中模型仍走
  // maker:set-model/effort/fast-mode + sessions:patched,不经此 channel。被控端转发给自身 renderer
  // 执行(无 sender 依赖、无本机副作用)。老被控端无 handler → CHANNEL_NOT_ALLOWED → 控制端吞掉降级。
  "maker:set-session-model-pref",
  // —— 模型组(model-groups.md §6.3)——
  // 手机与远程控制的电脑在被控电脑上新建 / 换模型时列出那台的模式，由那台按自己的规则选来源、提交选路记录、
  // 记下任务用着哪个来源、在任务里写说明(远程不能裸写消息，说明由被控端代写)。被控端只接受同账号本人
  // 控制的设备(分享来的任务等受限控制端拒绝)；改模式(model-groups:set)只在本机，不进表。
  // 数据真相在被控端，无 sender 依赖、无本机 UI 副作用。老被控端无此准入 → CHANNEL_NOT_ALLOWED →
  // 控制端按「那台电脑不支持模型组」隐藏入口。
  "model-groups:get",
  "model-groups:resolve",
  "model-groups:commit",
  "model-groups:bind-session",
  "model-groups:unbind-session",
  "model-groups:get-session-binding",
  "model-groups:switch-offer",
  "model-groups:route-note",
  // —— 能力查询 ——
  "maker:get-capabilities",
  "maker:list-available-agents",
  // 插件提供的执行引擎(docs/plans/acp-plugin-bridge.md，只读)：手机在被控电脑上新建 / 切换到插件
  // 引擎时读那台的引擎列表(名称、图标、模型、思考深度、工作模式)；刷新只请那台的插件重新上报模型
  // (插件各自冷却)。数据真相在被控端，无 sender 依赖、无本机 UI 副作用。老被控端无此准入 →
  // CHANNEL_NOT_ALLOWED → 控制端按「没有插件引擎」隐藏入口。
  "maker:list-plugin-engines",
  "maker:refresh-plugin-engines",
  "maker:get-plugin-engine-usage",
  // device-link 远程草稿镜像(只读):控制端为被控设备新建项目草稿时,读被控端**当前 New Maker
  // 草稿**在该 vendor 的完整选择(model/effort/fast/permission/source),1:1 seed 控制端草稿。
  // 数据真相在被控端(其 renderer 草稿),无 sender 依赖、无本机副作用 → 准入。老被控端无此 handler
  // → 控制端收 CHANNEL_NOT_ALLOWED → 回退被控端 capabilities 默认。
  "maker:get-new-maker-defaults",
  "maker:model-favorites:get",
  "maker:model-favorites:apply",
  // 协同创建 Worker 的角色清单与每个角色的记忆(任务文字、权限、模型路线):真相在被控端当前账号,
  // 手机与远程控制的电脑只读写这一份。get 读被控端 renderer 镜像给 main 的快照;apply 只接受
  // 「记下一次创建 / 移除一个角色」两种操作,由被控端转给自身 renderer 写回真源(无 sender 依赖、
  // 无本机 UI 副作用)。老被控端无此 handler → 控制端收 CHANNEL_NOT_ALLOWED → 只显示内置角色、不记忆。
  "maker:worker-roles:get",
  "maker:worker-roles:apply",
  "maker:worker-permission-preference",
  // device-link 草稿「每个模型 effort/fast」写穿(控制端 → 被控端):控制端在远程项目草稿里改
  // 选中 / 非选中模型的 effort/fast 时通知被控端,被控端调它原来的本地 setter(setEffortForModel /
  // setFastModeForModel)写真实草稿;被控端 newMakerDraft 变更自动经既有 maker:sync-new-maker-draft
  // re-mirror 回 main 并广播。被控端转发给自身 renderer 执行(无 sender 依赖、无本机副作用)。
  // 老被控端无 handler → CHANNEL_NOT_ALLOWED → 控制端吞掉,退回一次性 pull 行为。
  "maker:apply-new-maker-draft-pref",
  // device-link 草稿「新建会话默认启用 worktree」写穿(控制端 → 被控端):worktree 勾选记忆是
  // 被控端 newMakerDraft 的 vendor 无关根字段,「这台工作端新建会话是否默认进 worktree」的真相
  // 在被控端。被控端 handler 校验布尔后转发给自身 renderer 写真实草稿(无 sender 依赖、无本机
  // UI 副作用);回读经 maker:get-new-maker-defaults + NEW_MAKER_DRAFT_CHANGED 回流。
  // 老被控端无 handler → CHANNEL_NOT_ALLOWED → 控制端吞掉降级(勾选仅本次草稿生效)。
  "maker:apply-new-maker-worktree-pref",
  // device-link 新建 worktree 源分支镜像:branch 选择属于被控端 canonical baseRepo,
  // 控制端先按 repo 拉取、显式选择时写穿，被控端返回/广播带 revision 的权威 snapshot。
  // GET 只读 main 内存镜像；APPLY 只更新该 repo 的 future-session 偏好，不执行 git/fs。
  "maker:get-new-maker-worktree-branch-pref",
  "maker:apply-new-maker-worktree-branch-pref",
  // 被控端侧栏项目顺序(显示偏好,真相在被控端 Main)。GET 只读;APPLY 写被控端
  // owner 作用域快照。不用 `:set` 后缀(全局设置写禁模式)。老被控端无 handler
  // → CHANNEL_NOT_ALLOWED → 控制端吞掉,回退本机/按时间。
  "sidebar-settings:get-project-order",
  "sidebar-settings:apply-project-order",
  // Host-owned project names are read-only on controllers. Local overrides and write channels stay local.
  "sidebar-settings:get-project-aliases",
  "sidebar-settings:set-project-info",
  "sidebar-settings:get-project-icon-image",
  "sidebar-settings:get-project-auto-icon",
  // 模型供应商目录(只读):远程会话的模型选择器据此 1:1 镜像被控端的「供应商+模型」结构。
  // 被控端 dispatch 在返回前剥离 routing 等执行字段(见 device-link/dispatch.ts),只回显示用字段。
  "maker:provider:list",
  // 供应商分享(只读):被控电脑收到的、别人分享给它的供应商目录(经被控电脑代读，手机读不到
  // 另一个账号的电脑)。只回显示用字段，供手机模型列表的远程供应商区域使用。
  "maker:provider-share:received-catalogs",
  // PROVIDER_SHARE_RECEIVED_CATALOGS_CHANNEL
  "maker:model-catalog:read",
  // Same-account task-host discovery + fixed read-only catalog/readiness operations.
  // Git safety 设置(只读):远程 Codex Rewind 入口必须按被控端是否会创建 safety snapshot
  // 决定显隐。SET/RESET 不放行,控制端不能改被控端全局偏好。
  "maker:git-safety:get",
  // 会话标题旁的 Git / GitHub 上下文(分支、PR 引用与实时状态)必须在被控端查询,
  // 因为控制端本地没有远端 session 的 DB、工作目录或 gh 登录态。
  "git-context:get-for-session",
  "git-context:pr-refs:list",
  "git-context:pr-refs:manage",
  "git-context:pr-status",
  "git-context:mr-status",
  "git-context:github-read",
  // —— 通用远程资源面——
  // 固定的 manifest / list / get / invoke 入口。业务模块只在被控端 provider
  // registry 注册资源与动作，后续新增模块或动作不再扩张 device-link channel 表。
  ...REMOTE_RESOURCE_CHANNELS,
  "maker:settings:navigate",
  // —— 读模型(被控端本地 DB 是数据真相)——
  "local-db:sessions:list",
  "local-db:task-tags:execute",
  "local-db:sessions:get",
  // Only authorized same-account controllers can check a committed deletion.
  SESSION_DELETE_STATUS_CHANNEL,
  // Bounded metadata reconciliation. Old hosts reject this; controllers fall back to GET.
  "local-db:sessions:get-many",
  // Read-only indexed task search for the remote Composer @ palette and the
  // controller sidebar task search. Older controlled clients reject this
  // channel and the controller falls back to the bounded legacy sessions:list
  // projection.
  "local-db:conversations:search",
  DL_HISTORY_MESSAGES_CHANNEL,
  DL_HISTORY_QUERY_CHANNEL,
  "local-db:messages:list",
  // Read-only visible history and recoverable work ranges; same session authorization as list.
  "local-db:messages:view",
  "local-db:messages:work-details",
  "local-db:messages:view-intent",
  // 会话内搜索跳转定位(loadAroundMessage):只读,与 messages:list 同安全级。
  "local-db:messages:around",
  // 以 message clientId 定位上下文,供移动端轻量跳转 / fork 来源定位；只读,与 messages:around 同安全级。
  "local-db:messages:around-client-id",
  // 订阅形态会话「本会话价值」历史汇总(assistant agent_meta 估算值求和):只读聚合,
  // 无 sender 依赖、无副作用,与 messages:list 同安全级。控制端底部 $ chip 的历史初值
  // 必须查被控端(查本机是空库恒 0);老被控端无此 channel → CHANNEL_NOT_ALLOWED →
  // 控制端吞错,仅靠已加载消息 + 实时 turn-cost 推送呈现部分值。
  "local-db:messages:estimatedSessionValue",
  "local-db:recent-workdirs:list",
  // Host-owned project display names. No remote mutation of viewer preferences.
  "local-db:project-aliases:list",
  // 窄口径写:从被控端「最近项目」列表移除一条(专用 handler,path 归一后按主键删,
  // 幂等,不动 sessions / 磁盘)。控制端项目选择器的删除入口与本机语义对等;
  // 老被控端无此 handler → CHANNEL_NOT_ALLOWED → 控制端隐藏/忽略删除能力即可。
  "local-db:recent-workdirs:remove",
  // 窄口径元数据写:仅 status / title / pinnedAt(归档/删除/恢复/重命名/置顶)。专用
  // handler、白名单字段、不是裸 update(update 写任意字段、不放行)。支撑远程删/归档/改名/置顶对等。
  "local-db:sessions:patch-meta",
  "local-db:sessions:project-archive",
  // Atomic empty-task cleanup; older hosts reject the channel without deleting anything.
  "local-db:sessions:discard-unused",
  // 只读:「疑似中断」(startedAt > endedAt)的 active 会话 id(错误红点数据源)。
  // 与 sessions:list 同安全级。
  "local-db:sessions:interrupted-pending",
  // 窄口径写:中断提示的「继续/忽略」—— 仅写 sessions.last_turn_ended_at = now
  // (专用 handler,单字段幂等,不是裸 update)。远程会话的确认必须落被控端 DB,
  // 否则重开会话提示复活。老被控端无此 handler → CHANNEL_NOT_ALLOWED → 控制端
  // 吞错退化为本视图内存隐藏。
  "local-db:sessions:ack-interrupted",
  // 窄口径写:error-tail-banner 的「关闭/忽略」——仅把 role='error' 行的 content
  // merge dismissed:true(handler 内校验 role,原字段保留,不是裸 updateContent,
  // updateContent 本身不放行)。远程会话的忽略必须落被控端 DB,否则重连/重拉后
  // 红条复活。老被控端无此 handler → CHANNEL_NOT_ALLOWED → 控制端吞错退化为
  // 本视图内存隐藏。
  "local-db:messages:dismiss-error",
  // 消息菜单单条内容删除:在被控端清旧原生上下文并写 context rebuild handoff。
  "maker:message:delete",
  // 订阅控制帧(push 驱动):被控端 dispatch 拦截执行,不落到 ipcMain handler。
  // 列入 allowlist 作契约登记 + 老被控端不识别时回 CHANNEL_NOT_ALLOWED 供控制端探测能力(回退 poll)。
  DL_SUBSCRIBE_CHANNEL,
  DL_UNSUBSCRIBE_CHANNEL,
  // 入方向媒体取件(被控端 dispatch 拦截执行,不落 ipcMain handler;契约登记 + 能力探测)。
  DL_MEDIA_FETCH_CHANNEL,
  FILE_PEER_CHANNEL,
  TASK_MIGRATION_CHANNEL,
  // 新电脑设置(docs/product-rules/new-device-setup-migration.md):同账号新电脑读取这台电脑的
  // 非秘密配置快照(只读，被控端 dispatch 拦截执行)。不含密钥、OAuth、IM 凭证、登录与系统授权，
  // 不写被控端任何状态；共享任务访客与供应商分享受邀者在 dispatch 再拒一次。老版本无 handler →
  // CHANNEL_NOT_ALLOWED，新电脑提示更新那台电脑。
  SETUP_SNAPSHOT_CHANNEL,
  // 新电脑设置的密钥与 SSH 一步(同一规则页):新电脑请求复制指定连接的密钥、为它的新 SSH 公钥
  // 在这台电脑能连上的服务器上授权。被控端必须由人在本机确认(显示请求电脑、逐项名称与校验码)
  // 后才执行;密钥只以本次请求的临时公钥加密返回。OAuth 登录与私钥不经此通道。同样只给同账号电脑。
  SETUP_TRANSFER_CHANNEL,
  // 远程切换连接方式(docs/product-rules/agent-net.md「远程切换其他电脑的连接方式」,2026-11-12 用户确认):
  // 同账号电脑问这台电脑能不能打开 Agent-Net,并请它打开 / 关闭自己的「Agent-Net (Beta)」开关。
  // 开了远程控制的电脑本来就能被远程跑 Agent,不多给权限;「仅使用 Agent-Net」从不远程改。被控端 dispatch
  // 拦截执行，只给同账号电脑(共享任务访客与供应商分享受邀者再拒一次)。打开后必须在期限内经 Agent-Net
  // 收到同一发起端的确认，否则被控端自己退回。老版本无 handler → CHANNEL_NOT_ALLOWED,发起端显示需要更新。
  AGENT_NET_SWITCH_CHANNEL,
  // 允许我的其他设备 SSH 到这台电脑(docs/dev-rules/protocol-compatibility/device-link-ssh-access.md，2026-11-26 用户确认):
  // 同账号电脑读这台电脑的 SSH 状态与连接地址，登记 / 撤回它自己的 Cindy 专用 ed25519 公钥。准入论证同 desktop-cmd:run:
  // 同账号 + 被控端打开「允许同账号设备控制本机」且未撤销时，控制端本就能在这台电脑上执行任意命令(包括自己往
  // authorized_keys 写公钥)，SSH 不多给权限；被控端只改 Cindy 管理的那一段，本机 SSH 设置关着时拒绝登记。被控端 dispatch
  // 拦截执行，只给同账号电脑：共享任务访客、供应商分享受邀者与手机返回 CHANNEL_NOT_ALLOWED。老版本无此 channel →
  // CHANNEL_NOT_ALLOWED，控制端按对方版本记住「需要更新」，版本变化前不再重试。
  SSH_ACCESS_CHANNEL,
  // 远程检查并触发同账号电脑的应用更新(2026-11-26 用户确认):只提供 status 只读检查与锁定
  // expectedVersion 的 install 触发，走对端既有的 updateService 内置更新链路；裸 update-* IPC
  // 仍然永不放行。被控端 dispatch 拦截执行，只给同账号电脑(共享任务访客与供应商分享受邀者再拒一次)。
  // 老版本无 handler → CHANNEL_NOT_ALLOWED，卡片不显示更新图标。
  PEER_APP_UPDATE_CHANNEL,
  // 远程读写同账号电脑的 Cindy 设置（通用、个性化、供应商、IM 机器人、工具、存储等）：复用既有
  // host-settings 修订号/操作日志与 management 票据模型，被控端 dispatch 拦截执行，只给同账号电脑
  // （共享任务访客与供应商分享受邀者返回 CHANNEL_NOT_ALLOWED）。老版本无 handler → CHANNEL_NOT_ALLOWED，
  // 控制端降级只展示既有可用页签（定时任务、插件与技能）。
  DEVICE_REMOTE_SETTINGS_CHANNEL,
  // 远程 Agent(被控端 dispatch 拦截执行，不落 ipcMain handler)：在被控端用它自己的登录与
  // 供应商运行 Agent，文件、命令与 Cindy 工具回到控制端执行。准入同 fs:list-dir 的论证：
  // 同账号 + 被控端显式打开远程控制时，控制端本就能驱动被控端的 Agent；不进共享任务白名单。
  REMOTE_AGENT_CHANNEL,
  // 供应商组(被控端 dispatch 拦截执行，不落 ipcMain handler)：同账号电脑问组所在电脑该用组里哪台、
  // 报告运行中的任务与需要冷却的电脑。只给同账号，分享受邀者与共享任务访客在 dispatch 再拒一次。
  PROVIDER_GROUP_REMOTE_CHANNEL,
  // 出方向语音转写(被控端 dispatch 拦截执行,不落 ipcMain handler;复用被控端 ASR 配置)。
  DL_VOICE_TRANSCRIBE_CHANNEL,
  // 临时 voice credential 同步(被控端 dispatch 拦截执行,不落 ipcMain handler;禁止泛化)。
  DL_VOICE_CREDENTIAL_SYNC_CHANNEL,
  // voice dictionary learning evidence 回写(被控端 dispatch 拦截执行,不落 ipcMain handler)。
  DL_VOICE_DICTIONARY_LEARNING_CHANNEL,
  // 手机拉取被控桌面的词典只读快照(被控端 dispatch 拦截执行,不落 ipcMain handler;
  // 老被控端不识别时回 CHANNEL_NOT_ALLOWED,手机据此回退到「无词典」而不是报错)。
  DL_VOICE_DICTIONARY_GET_CHANNEL,
  // 手机编辑被控桌面的个人词典（增/改/删词条与别名），由桌面 CRDT 落盘并同步全端；
  // 仅同账号本人，老被控端回 CHANNEL_NOT_ALLOWED，手机降级为只读缓存视图。
  DL_VOICE_DICTIONARY_MUTATE_CHANNEL,
  // 手机端发起同账号电脑上伙伴的原生实时语音通话(被控端 dispatch 拦截执行，不落通用
  // voice-conversation:* ipcMain；模型凭证与任务上下文始终留在被控电脑 Main)。
  // 仅同账号本人；共享任务访客与供应商分享受邀者由 dispatch 拒绝；老被控端回
  // CHANNEL_NOT_ALLOWED，手机据此提示升级电脑版。
  DL_VOICE_CALL_CHANNEL
];
var EXTENDED_INVOKE_CHANNELS = [
  // —— Scheduler(读 + 改 schedule 都在被控端执行才有意义)——
  "maker:schedule:list",
  "maker:schedule:get",
  "maker:schedule:create",
  "maker:schedule:update",
  "maker:schedule:delete",
  "maker:schedule:pause",
  "maker:schedule:resume",
  "maker:schedule:run-now",
  "maker:schedule:list-runs",
  "maker:schedule:list-sidebar-index-runs",
  "maker:schedule:list-cost-summaries",
  "maker:schedule:delete-run",
  "maker:schedule:get-runtime-state",
  "maker:schedule:get-inflight-count",
  "maker:schedule:get-unread-count",
  "maker:schedule:mark-run-read",
  "maker:schedule:mark-all-runs-read",
  "maker:schedule:mark-schedule-runs-read",
  "maker:schedule:list-templates",
  "maker:schedule:create-from-template",
  // script 任务能力选择器的可用性探测:纯只读查询,意识状态在被控端才有意义
  "maker:schedule:script-capability-status",
  // Status only: webhook-set-secret carries a credential and webhook-rotate-url replaces the
  // address; both stay on the computer that runs the schedule.
  "maker:schedule:webhook-status",
  "maker:schedule:webhook-receiver",
  // 同账号查看和释放云端地址；不携带密钥、不执行任务，不要求旧设备在线。
  "maker:schedule:webhook-account",
  "maker:schedule:webhook-release",
  "maker:schedule:webhook-restore",
  // —— 会话未读已读回执(控制端真实展示会话内容后,把被控端的会话未读态清掉)——
  // 准入:会话粒度状态操作(与 mark-run-read 同类),无 event.sender 依赖、无 shell/UI
  // 副作用;语义在被控端执行才正确(灵动岛 / Dock 角标 / 侧栏红绿点的未读真相都在被控端
  // main)。老被控端无此 channel → CHANNEL_NOT_ALLOWED → 控制端吞掉降级(仅本地清点)。
  "notification:clear-session-attention",
  // Completed-card action, guarded by an owner-issued token before any mutation.
  // Old hosts reject this channel; callers must not fall back to unguarded writes.
  TASK_ACTIVITY_SNAPSHOT,
  "agent-island:completion-action",
  // —— Project automation ——
  "maker:project-automation:reconcile",
  "maker:project-automation:pending-imports",
  "maker:project-automation:list-consents",
  "maker:project-automation:revoke-consent",
  "maker:project-automation:upsert-schedule",
  "maker:project-automation:remove-schedule",
  // —— Orca 协同(Lead 控多 Worker;在被控端进程内编排)——
  "maker:worker:create",
  "maker:worker:dispatch-ui-assignment",
  "maker:worker:list",
  "maker:worker:switch-focus",
  "maker:worker:idle",
  "maker:worker:acknowledge-done",
  "maker:worker:archive",
  "maker:worker:update",
  "maker:team:end",
  "maker:session:enable-orca",
  "maker:session:disable-orca",
  "maker:mark-orca-role",
  "maker:collaboration-settings:get",
  "local-db:orca-workflows:get-by-lead",
  "local-db:orca-workflows:get-by-worker-session",
  "local-db:orca-workflows:list-workers-by-lead",
  // 协同远端 Worker：本机作为运行设备，承接另一台电脑上 Lead 派来的 Worker 任务。
  // 准入同 maker:create-session：同账号 + 本机开启远程控制时控制端本就能在这里建任务；
  // 业务 handler 不依赖 sender、无本机 UI 副作用；来源电脑取 server 盖章的 src。
  // 老版本无 handler → CHANNEL_NOT_ALLOWED，控制端提示更新而不回退普通建任务。
  ORCA_REMOTE_WORKER_CAPS_CHANNEL,
  ORCA_REMOTE_WORKER_BRIDGE_CHANNEL,
  ORCA_REMOTE_WORKER_MODELS_CHANNEL,
  ORCA_REMOTE_WORKER_OPEN_CHANNEL,
  ORCA_REMOTE_WORKER_ARCHIVE_CHANNEL,
  ORCA_REMOTE_WORKER_RELEASE_CHANNEL,
  // 远程控制 Lead 所在电脑时，读取那台视角下可选的运行设备(只读，真相在被控端)。
  ORCA_EXECUTION_DEVICES_CHANNEL,
  // 云端伙伴：交出伙伴前探测目标电脑是否支持接手(只读常量，无 sender 依赖、无本机 UI 副作用)。
  // 老版本无 handler → CHANNEL_NOT_ALLOWED，交出方拒绝该目标。
  // 这台电脑此刻的资源情况(只读，真相在被控端，无 sender 依赖、无 UI 副作用)。不进 sharedTask 访客白名单；
  // 老版本无 handler → CHANNEL_NOT_ALLOWED，控制端显示需要更新。
  MACHINE_STATUS_CHANNEL,
  COMPANION_CLOUD_CAPS_CHANNEL,
  // 插件「查看伙伴」跨电脑读取(只读)：主力电脑返回本机可见伙伴的插件视图(状态、工作阶段、当前步骤、
  // 待处理请求标题、最新回复)。同账号且主力电脑开启远程控制时，控制端本就能经 sessions / messages 通道读到这些
  // 对话内容，此处不扩大可见范围；handler 不依赖 sender、无本机 UI 副作用，不进 sharedTask 访客白名单。
  // 老版本无 handler → CHANNEL_NOT_ALLOWED，查看端退回伙伴列表里的状态。
  COMPANION_LIVE_CHANNEL,
  // 云端伙伴：在任一台电脑上更换伙伴的主力电脑。只读读取主力电脑视角的可接手电脑，以及请主力电脑
  // 交出伙伴(写)。准入同本机伙伴设置的「主力电脑」一行：同账号 + 主力电脑开启远程控制时控制端本就
  // 能远程改这个伙伴；交出走被控端同一业务流程(同步、忙碌检查、比较后改主力电脑)，handler 不依赖
  // sender、无本机 UI 副作用。仅同账号远控，不进 sharedTask 访客白名单。老版本无 handler →
  // CHANNEL_NOT_ALLOWED；控制端按 caps 版本隐藏入口。
  COMPANION_CLOUD_TARGETS_CHANNEL,
  COMPANION_CLOUD_HAND_OVER_CHANNEL,
  // 云端伙伴：请保留的那个 Cindy 所在电脑合并其他 Cindy（写；同账号远控，准入同上，业务 handler 只在
  // 本机运行保留的那个 Cindy 时执行）。合并前请各来源 Cindy 的主力电脑先同步（写，只上传、不改主力电脑）。
  COMPANION_CLOUD_MERGE_CHANNEL,
  COMPANION_CLOUD_FLUSH_CHANNEL,
  // —— Rewind / Fork / Title / Context ——
  "maker:rewind:preview",
  "maker:rewind:commit",
  // Shared action via dispatch injection; local IPC retains its trusted-renderer guard.
  "maker:turn-change-set:apply",
  "maker:fork",
  // Independent history branch on the task's host; same authority as fork.
  "maker:side-chat:v1",
  "maker:side-chat:list:v1",
  "maker:fork-strip-encrypted",
  "maker:generate-title",
  // 重命名输入框 Magic 按钮:被控端读自己 DB 里的最新对话素材、用自己的 provider 凭证
  // 重生成标题(与 generate-title 同一 oneShot 通道)。老被控端无此 channel →
  // CHANNEL_NOT_ALLOWED → 控制端按生成失败提示。
  "maker:regenerate-title",
  // 输入框推荐提示词：在被控端读取会话素材并使用被控端模型凭证生成。
  "maker:predict-prompt",
  "maker:get-context-usage",
  // workflow 逐 agent 进度树(只读):handler 纯 fs 读 Claude Code workflow 记录文件,
  // 无 event.sender 依赖、无副作用;记录文件真相在被控端 HOME(控制端本机读必落空)。
  // 老被控端无此 channel → CHANNEL_NOT_ALLOWED → 控制端降级为无数据(回退 workflow 级
  // 卡片)。不进 INVOKE_TIMEOUT_OVERRIDES_MS:读小 JSON,默认 30s 足够。
  "maker:get-workflow-progress",
  // 后台命令输出尾部(只读):入参 (sessionId, taskId),handler 按被控端活跃会话的
  // 后台任务登记解析 SDK `.output` 路径并只读末尾一段,控制端无法指定路径;
  // 无 event.sender 依赖、无副作用;输出文件真相在被控端(控制端本机读必落空)。
  // 老被控端无此 channel → CHANNEL_NOT_ALLOWED → 控制端不显示「最近输出」。
  "maker:background-task:output-tail",
  // 会话仍在运行的后台任务快照(只读):handler 只查活跃会话内存句柄的任务列表,
  // 无 event.sender 依赖、无副作用;任务真身在被控端(控制端 main 无该会话 handle,
  // 本机查必空)。后台任务面板挂载水合用。老被控端无此 channel → CHANNEL_NOT_ALLOWED
  // → 控制端降级空表(面板退化为事件流 + 消息扫描两源)。
  "maker:session-background-tasks:list",
  "maker:session-background-activity",
  // 后台任务停止(写):单个任务精确停止 / 会话级「全部停止」。handler 只按 sessionId
  // (+ taskId)操作被控端活跃会话,无 event.sender 依赖、无本机 UI 副作用;任务真身在
  // 被控端,控制端本机调用只会假成功。仅同账号远控,不进 sharedTask 访客白名单。
  // 老被控端无此 channel → CHANNEL_NOT_ALLOWED → 控制端提示升级被控端。
  "maker:agent-task:stop",
  "maker:session-background-tasks:stop",
  // Durable PI Subagent truth and process handles live on the data-owning device.
  // Reads and exact controls must execute there; the controller must never fall
  // back to its own pi-agent-home for a remote task.
  "local-db:subagent-runs:list",
  "local-db:subagent-runs:detail",
  "local-db:subagent-runs:transcript",
  "maker:pi-subagent:control",
  // —— Goal(目标模式;goal 状态机在被控端 GoalController 执行才有意义)——
  "maker:goal:set",
  "maker:goal:clear",
  "maker:goal:get-status",
  "maker:goal:pause",
  "maker:goal:resume",
  "maker:goal:update",
  // —— Agent 状态 / 用量(只读)——
  "maker:agent:status",
  "maker:agent:binary-version",
  "maker:auth:get-state",
  "maker:usage:today",
  "maker:usage:account",
  // Codex app-server 官方控制面:额度/reset 次数读取 + 经 desktop 账号绑定 offer 的
  // 人工 reset。mutation 不接收 creditId,不能泛化成任意账号/凭证控制入口。
  "maker:usage:codex-rate-limits",
  // Owner-only native subscription profile management; no credentials cross this channel.
  "maker:subscription-accounts",
  "maker:subscription-pool:quota",
  "maker:usage:codex-rate-limit-reset",
  "maker:usage:codex-reset-auto-use",
  // 桌面小组件快照（只读，被控端 dispatch 拦截；准入同上方用量只读通道）。
  DL_USAGE_WIDGET_SNAPSHOT_CHANNEL,
  // Claude 订阅账号余量快照(只读,cached-first):控制端远程会话状态栏 chip 显示
  // 被控端订阅的 5h/周/分模型窗口剩余(数据真相在被控端 —— turn 在被控端消耗其
  // 订阅额度)。快照只含利用率百分比、reset 时间与账号归属指纹(单向 scrypt 哈希,
  // 与本机 renderer 收到的广播 payload 同形),不含凭证材料。无 sender 依赖、无副
  // 作用;老被控端无此 channel → CHANNEL_NOT_ALLOWED → 控制端降级为原「仅会话
  // 金额」占位显示。
  "maker:usage:claude-subscription",
  // xAI(SuperGrok)订阅周用量快照(只读):与 claude-subscription 同定位。该 channel
  // 的 ipcMain handler 挂了 assertTrustedSender(合成 event 必然不可信,那道闸不为
  // 远程放宽)—— 与 device-link:telegram:* 同先例,由被控端 dispatch 在通用 dispatch
  // 前拦截、直读 usage reader,不进 ipcMain。列入 allowlist 作契约登记 + 老被控端
  // CHANNEL_NOT_ALLOWED 供控制端探测降级。
  "maker:usage:xai-subscription",
  // Same-account read-only Kimi quota; no secrets, arbitrary endpoints, shared-task or share guests.
  // Old hosts reject the channel; callers never fall back to their local account.
  "maker:usage:zhipu-coding-plan",
  "maker:usage:kimi-coding",
  "maker:usage:opencode-go",
  // cc 默认路由会话的生效计费路由观察值(只读,'gateway' | 'subscription' | null):
  // 控制端远程会话据此判定订阅 / 网关显示形态 —— 路由真值在被控端 proxy 的按请求
  // 观察 registry 里,控制端拿本机凭证状态重算必然张冠李戴。入参 sessionId,无
  // sender 依赖、无副作用;老被控端 CHANNEL_NOT_ALLOWED → 控制端对默认路由远程
  // 会话维持「仅会话金额」占位(与旧行为一致)。
  "maker:claude-session-route:get",
  // 模型单价表(只读,main 侧 Model Access model-groups 投影缓存):控制端模型选择器展示
  // 被控端视角的单价(与被控端桌面 tooltip 同源)。无 sender 依赖、无副作用;老被控端无此 channel
  // → CHANNEL_NOT_ALLOWED → 控制端隐藏价格(与桌面「无价不显示」口径一致)。
  "maker:usage:model-pricing",
  // 用量历史跨设备合并(只读):同账号另一台电脑读取被控端 daily_spend / daily_model_usage
  // 原始行,合并进它自己的「所有设备」用量历史。数据真相在被控端;只含按天 × 模型聚合的
  // token 与金额,不含会话、消息或凭证。入参仅可选 sinceDay(YYYY-MM-DD),无 sender 依赖、
  // 无副作用;响应 gzip 编码,超帧预算回结构化 oversize。老被控端无此 channel →
  // CHANNEL_NOT_ALLOWED → 控制端把该设备标为「版本过旧」,不影响其它设备。
  "maker:usage:device-rows",
  // 网关 API key **presence-only** 探测:只回 { present: boolean },不回、也永不扩展为读取
  // 密钥材料 —— 这是「账号与密钥永不放行」大类下的窄口径例外(同 DL_VOICE_CREDENTIAL_SYNC
  // 的例外定位,禁止泛化)。用途:控制端模型选择器判断折扣版(codex/)是否该置灰,判定依据
  // 在被控端(key 存被控端 safeStorage、请求也从被控端发)。老被控端无此 channel →
  // CHANNEL_NOT_ALLOWED → 控制端按 unknown 处理(不置灰)。
  "maker:api-key:present",
  // —— Memory 读(写全局设置不放行)——
  // Teammate directory: handlers explicitly recognize the authorized device-link
  // context and return only identity/status/canonical task, without local paths,
  // memory, prompts, configuration, or native UI/file mutations.
  "local-db:bots:list",
  "local-db:bots:get",
  // Same-account opted-in controllers: private topic summaries and idempotent creation.
  // Existing Bot/root ownership and permission inheritance apply; no sender, UI or shell use.
  // Older hosts omit dmThreadsSupported; clients keep the canonical chat usable.
  "local-db:bots:dm-thread:list",
  "local-db:bots:dm-thread:ensure",
  // 伙伴自主跟进的工作台「一眼」：只读宿主内存状态表的投影（任务标题、等你的一句话摘要、
  // 分钟数、设备名），不含工作目录、提示词、工具入参或代输入值；handler 只放远程可见的伙伴。
  // 放行标准：① 只读 ② 同账号已授权控制端本就能经 maker:list-active / sessions:get-many 看到
  // 同样的任务标题与状态 ③ 没有任何写入或本机特权动作。设置读写（settings-*）不放行。
  "local-db:bots:autonomy:glance",
  // Same-account opted-in controllers read a companion's old task cards (read-only; cancel stays
  // for older controllers and answers UNSUPPORTED_CAPABILITY) and a participant-checked private
  // thread. No profile mutation.
  "maker:bot-delegations:list",
  "maker:bot-delegation:cancel",
  "maker:bot-direct-message-thread:get",
  "maker:memory:get",
  "maker:memory:get-settings",
  // —— 命令 / 技能 / at 资源 列举(只读)——
  "maker:list-desktop-commands",
  "maker:list-agent-commands",
  "maker:list-agent-skills",
  "maker:list-customizations",
  "maker:scan-at-resources",
  // —— 插件列表(只读)——
  // Public composer metadata only; no paths, secrets, lifecycle writes or shared guests.
  "ghosts:composer-list",
  "maker:plugins:list",
  // 单个插件的启停状态(只读)。与 maker:plugins:list 同类,差别只在它不跳过
  // HOSTED_ELSEWHERE 插件、且按 id 精确查。准入三条:handler 只读 settings + 项目
  // `.cindy/plugins.json`,不依赖 event.sender、无 UI/shell 副作用;插件启停真相在
  // 被控端(控制端拿被控端的路径查自己本机只会读到自己的用户级开关,判定可能与被控端
  // main 的 assertCollabProjectEnabled 相反 —— issue #1170 的「入口能点但走不完」)。
  // 用途:device-link 项目的协同入口按被控端的项目级 collab 开关置灰。老被控端无此
  // channel → CHANNEL_NOT_ALLOWED → 控制端 fail-closed 置灰并提示设备版本过旧。
  "maker:plugins:get-state",
  // —— 路径解析(被控端解析语义正确;新建会话选目录用)——
  "fs:resolve-path",
  "fs:resolve-path-batch",
  // —— 本机目录浏览(「添加远程项目」逐级选被控端项目目录用)——
  // 准入:只读目录枚举 + mkdir -p,**无**文件写/删/exec;且 device-link 已是同账号 +
  // remoteControlEnabled 显式 opt-in,控制端本就能在 workingDir 跑 agent(可执行任意命令),
  // 故列目录/建目录落在既有信任域内,不扩大攻击面。见 apps/desktop/src/main/fsBrowse/ipc.ts。
  "fs:list-dir",
  "fs:stat-path",
  "fs:mkdir-p",
  // —— 远程文件浏览(右侧栏 / doc 模式,读写增删 + 文件名索引 + 非流式搜索)——
  // 单聚合 channel:被控端专用 handler(见 apps/desktop/src/main/file-browser/device-op.ts),
  // 不复用依赖 event.sender 的既有 file-browser handler。准入:
  //  - workdir 参数先实时探测被控端本地可访问性,再结合 SSH session 归属解析
  //    唯一执行端点；本地 / SSH 或多 SSH 歧义时 fail closed。路径穿越在
  //    scanner 层拦(assertInsideWorkdir + realpath)。
  //  - device-link 已是同账号 + remoteControlEnabled 显式 opt-in,控制端本就能在
  //    workingDir 跑 agent(任意读写/exec),文件浏览不扩大攻击面(fs:list-dir 同款论证)。
  //  - readFile 结果超帧限前被控端预判回结构化 oversize,不裸炸 FRAME_TOO_LARGE。
  //  - 老被控端无此 channel → CHANNEL_NOT_ALLOWED,控制端渲染"设备版本过旧"占位。
  "file-browser:remote-op",
  // —— 远程 git 审查(右侧栏审查面板,只读)——
  // 单聚合 channel:被控端专用 handler(见 apps/desktop/src/main/git-review/device-op.ts),
  // 不复用本机 renderer 的 git-review:* handler。准入:
  //  - 只读 git 数据(status / diff / commit 列表 / 文件 diff / 图片与 Markdown 预览),
  //    **不放行任何写 op**(stage / discard / commit / push 不在被控端 handler 实现)。
  //  - 入参只有 sessionId + 结构化查询字段,不接受任何客户端路径:workdir 一律由被控端
  //    resolveReviewScope 从它自己的 session 记录解析,路径越界在 fsPathGuard 层拦。
  //  - device-link 已是同账号 + remoteControlEnabled 显式 opt-in,控制端本就能在
  //    workingDir 跑 agent(任意读/exec),只读 git 数据不扩大攻击面(fs:list-dir 同款论证)。
  //  - 响应超帧限前被控端预判:先 gzip,仍超回结构化 OVERSIZE,不裸炸 FRAME_TOO_LARGE。
  //  - 老被控端无此 channel → CHANNEL_NOT_ALLOWED,控制端渲染"设备版本过旧"占位。
  "git-review:remote-op",
  // —— 窄口径文本预览(消息附件 / tool 文件引用只读查看)——
  // 不是裸文件读:handler 要求绝对路径,复用系统目录 blocklist,10MB 上限,
  // 并用 reason 明确 oversize / not_found / forbidden。见 bootstrap-electron text-file:read-preview。
  "text-file:read-preview",
  // —— /learn 远程(learn-host 全流程在被控端:证据查它自己的 DB、staging 在它的
  // userData、skill 落它的 ~/.agents/skills;语义在被控端执行才正确)——
  // learn:apply 写被控端 skill 目录的越权论证:提案由被控端 staging 校验 + redaction
  // 双程扫描后生成,且 device-link 已是同账号 + remoteControlEnabled 显式 opt-in,
  // 控制端本就能经 agent 会话在被控端写文件,不扩大攻击面。入参只有 runId / 结构化
  // 请求体,不接受任何客户端路径(staging 路径全部由被控端生成)。
  "learn:start",
  "learn:list-runs",
  "learn:get-proposal-diff",
  "learn:apply",
  "learn:discard",
  "learn:cancel",
  // —— /cmd 远程(远程会话的 shell 命令在被控端 workingDir 执行才是正确语义)——
  // handler 对 cwd 走 remote-workdir-guard 实时可访问性探测,
  // 准入论证同 fs:list-dir:同账号 + 显式 opt-in 下控制端本就能驱动 agent 执行任意命令。
  "desktop-cmd:run",
  // —— Worktree(为被控端项目预建独立 git worktree;git/fs 语义在被控端执行才正确——
  // 控制端本机 git 探测被控端路径必然误报"不是 git 仓库")——
  // 准入:detect-cwd / list-branches / suggest-name 是只读 git 探测,无写副作用;
  // create 只在 baseRepo/.cindy-worktrees/<name> 下派生新目录(name 经被控端
  // validateWorktreeName 白名单校验,不接受任意路径),且 baseRepo 在被控端 dispatch
  // 层过 remote-workdir-guard 同款收敛(见 dispatch.ts PATH_GUARDED)。device-link
  // 已是同账号 + remoteControlEnabled 显式 opt-in,控制端本就能在项目目录跑 agent
  // (任意 exec),不扩大攻击面。removal-preview 只读、用于删除前警告；通用删除路径仍不放行。
  // discard-precreated 是唯一窄删除例外：常规收 sessionId + create 回包的精确 path；
  // 若手机在 create 回包前退出，则收其在 create 前已持久化、并与被控端 worktree
  // 元数据精确匹配的随机 recoveryKey。两路都重新核对 store 归属、无 DB/live
  // session、无 dirty/keep/live-ref 后才删；recoveryKey create/discard 另按 sessionId
  // 串行，且本口与 maker:create-session 共用 session 锁，专门补偿两步创建的失败窗口。
  // 老被控端无这些 channel → CHANNEL_NOT_ALLOWED → 控制端按对应能力降级。
  "worktree:detect-cwd",
  "worktree:list-branches",
  // Sync status is local-only; sync mutates only by explicit fetch + fast-forward.
  // sync-branch baseRepo also passes dispatch PATH_GUARDED_CHANNELS.
  "worktree:checkout",
  "worktree:branch-sync-status",
  "worktree:sync-branch",
  "worktree:suggest-name",
  "worktree:create",
  "worktree:discard-precreated",
  "worktree:cancel-precreated",
  "worktree:removal-preview",
  "worktree:restore-status",
  "worktree:restore-for-session",
  // —— 个人 Telegram bot 跨设备上下线(准入论证见上方 DL_TELEGRAM_* 常量注释)——
  // 两条都由被控端 dispatch 拦截执行, 不是 ipcMain handler。
  DL_TELEGRAM_STATUS_CHANNEL,
  DL_TELEGRAM_SET_ONLINE_CHANNEL
];
var REMOTE_INVOKE_ALLOWLIST = /* @__PURE__ */ new Set([
  // Same-account owner controls only; guest task dispatch has its own deny-by-default gate.
  "maker:shared-task",
  // Dedicated Host-only OAuth transaction. Args/replies are never forwarded to Renderer.
  "device-link:plugin-oauth:v3",
  "device-link:remote-desktop:v1",
  ...CORE_INVOKE_CHANNELS,
  ...EXTENDED_INVOKE_CHANNELS
]);
var PUSH_FORWARD_ALLOWLIST = /* @__PURE__ */ new Set([
  // Older hosts still push task-card changes; this host no longer emits it.
  "maker:bot-delegation:changed",
  // 伙伴自主跟进状态变化（payload 只有 { botIds? }，节流 ≤1 次/秒），控制端据此重读「一眼」。
  "maker:bot-autonomy:changed",
  "maker:bot-direct-message:changed",
  // maker-ipc MAKER_PUSH
  "maker:event",
  "maker:history-view-changed",
  // Running work item replacement for controllers whose latest view read asked for work lines.
  "maker:history-work-patch",
  // Device-level runtime Agent roster changes; controllers refresh their local availability cache.
  "maker:agents:changed",
  "maker:model-catalog:changed",
  PROVIDER_GROUP_CHANGED_CHANNEL,
  // Empty invalidation push when this device's remote-visible plugin engine view changes.
  // The full local `maker:plugin-engines-changed` broadcast carries icons and settings-only fields and stays local.
  PLUGIN_ENGINES_CHANGED_CHANNEL,
  // Non-forwardable routed plugin-engine invalidation emitted by a task host for sibling source changes.
  CONTROLLED_PLUGIN_ENGINES_CHANGED_CHANNEL,
  // Host-owned resource provider 的通用失效通知；payload 只含 collection/ref/revision。
  REMOTE_RESOURCE_CHANGED_CHANNEL,
  "maker:status-changed",
  "maker:input:projection",
  "maker:interaction-request",
  "maker:interaction-dismissed",
  // Claude Auto classifier 故障后降级到 ask;payload 带 sessionId,控制端显示同款提示。
  "maker:auto-permission:fallback",
  // Deferred model-provider outcome. Both payloads contain only task identity
  // and selected route or a bounded failure code; no native error text.
  "maker:session-credential-switch-applied",
  "maker:session-credential-switch-failed",
  // 被控端 active-catalog revision 变化：控制端按 deviceId 驱逐并重拉 provider 目录。
  "maker:provider:changed",
  // 注:maker:auth:state-changed 曾在此 —— 但发射点不 tap、控制端也不消费(被控端 agent 鉴权
  // 状态推给控制端语义存疑),是死条目,已移除避免误导。真要转发需先想清控制端如何路由。
  "maker:schedule:event",
  "maker:project-automation:event",
  "maker:orca:worker-changed",
  // goal 状态变化(payload 顶层 sessionId → 路由到 session:<id> topic,打开该会话的控制端可见)
  "maker:goal:status-changed",
  // Bounded historical-turn summary only; full patches are fetched through git-review:remote-op.
  "maker:turn-change-set:updated",
  "usage:message-turn-cost",
  // 本轮模型降级标记(payload 顶层 sessionId → 默认路由到 session:<id> topic):
  // 控制端把 agent_meta.modelMismatch 实时 patch 进已打开的远程会话消息流。
  "usage:message-model-mismatch",
  // session 终身累计 cost / token(topics.ts 归入 sessions topic:列表订阅常开,会话
  // 未打开也保持镜像新鲜):被控端 sessionSpendBroadcaster 走裸 UPDATE 落库、不发
  // sessions:patched,控制端远程会话底部 $ chip 依赖这两条把累计值镜像成被控端真相。
  "usage:session-spend-changed",
  "usage:session-tokens-changed",
  // Claude 订阅账号余量变化(账号级,无 sessionId → topics.ts 归入 sessions topic):
  // 控制端远程会话 chip 据此实时镜像被控端订阅窗口剩余。推送频率有上限:被控端
  // headers 观察器按 (5h,7d,status) 签名去抖、端点刷新 180s 节流,只有数值变化才
  // 广播,不随 turn 内逐请求刷帧。
  "usage:claude-subscription-changed",
  "subscription-accounts:changed",
  // Codex 账号订阅用量变化(账号级组合 payload:app-server 桶表 + WHAM web 槽):
  // 控制端远程 codex / chatgpt-bridge 会话 chip 镜像被控端限额窗口。频率上限:
  // app-server 每 turn 记录一次、WHAM 后台刷新 10s 节流。
  "usage:codex-account-changed",
  // Same provider-scoped payloads consumed by the local usage hooks.
  "usage:codex-provider-account-changed",
  "usage:subscription-provider-account-changed",
  // Claude 网关配额变化(LiteLLM 月度/今日,账号级):控制端远程网关形态会话 chip
  // 镜像被控端 daily/monthly。被控端刷新自带 10s 节流 + turn-done 触发。
  "usage:claude-account-changed",
  // xAI 订阅周用量变化(账号级):同上定位;被控端周用量刷新低频。
  "usage:xai-subscription-changed",
  // xAI 限流头快照(账号级,纯内存瞬时值):tooltip 尽力显示;bridge 每成功请求
  // 至多一帧,xai/ 会话低频。
  "usage:xai-rate-limit-changed",
  // 独立 xAI 账号的限流头({ providerId, snapshot }):与 codex-provider 同口径按账号分路。
  "usage:xai-provider-rate-limit-changed",
  // cc 默认路由会话路由观察值变化(payload 顶层 sessionId → session:<id> topic,
  // 打开该会话的控制端可见;每会话生命周期通常仅一次)。
  "maker:claude-session-route-changed",
  // local-db 推送(读模型增量)
  "local-db:sessions:created",
  "local-db:task-tags:changed",
  "local-db:sessions:patched",
  TASK_ACTIVITY_SNAPSHOT,
  SESSION_ACTIVITY_CHANNEL,
  SESSION_SYNC_CHANNEL,
  "local-db:messages:created",
  "local-db:messages:deleted",
  // 被控端 Subagent 记录变化(payload 顶层 sessionId → session:<id> topic):控制端的
  // Subagent 页签发现据此重读一次,不再每 5 秒轮询 local-db:subagent-runs:list。
  "local-db:subagent-runs:changed",
  // 被控端 terminal error 落库脏信号:控制端据此把已加载历史的远程会话标脏,下次打开重拉。
  "local-db:session:error-persisted",
  // 被控端项目手动顺序变化:控制端 / 手机首页按被控端正本重排。
  "sidebar-settings:project-order-changed",
  "local-db:project-aliases:changed",
  // 被控端「当前 New Maker 草稿」全量变更:被控端草稿 effort/fast/选中 等任意变化时广播,
  // 控制端的远程项目草稿据此实时刷新显示镜像(remoteDraftState)。账号 / 全局级、无 sessionId →
  // topics.ts 的 ACCOUNT_CHANNELS 把它并入 `sessions` topic(控制端按设备订阅 sessions)。
  "maker:new-maker-draft:changed",
  "maker:model-favorites:changed",
  // 被控端 repo-scoped worktree 源分支选择变化；无 sessionId，topics.ts 按账号级
  // 并入 sessions topic，控制端再按来源 deviceId + payload.baseRepo 精确消费。
  "maker:new-maker-worktree-branch:changed",
  // 被控端会话「非选中模型」effort/fast 变更:被控端本地改 / 应用控制端写后广播,带 sessionId →
  // 默认路由到 session:<id> topic;控制端打开该远程会话时已订阅,据此刷新显示镜像。
  "maker:session-model-pref:changed",
  // /learn run 状态机流转:payload = { type:'state-changed', run }(账号级,不绑单会话)→
  // topics.ts 的 ACCOUNT_CHANNELS 并入 `sessions` topic,随设备列表订阅到达(状态卡 / 审查
  // 面板可能在触发会话与蒸馏会话两处打开,按 run 内的 sessionId 路由会漏一边)。
  "learn:event"
]);
var INVOKE_TIMEOUT_OVERRIDES_MS = {
  // Evidence collection may include git diff and bounded artifact reads before
  // the host can acknowledge the newly-created Reviewer session.
  "maker:review:start": 9e4,
  // Two Git preflight/apply stages each allow 30s, plus snapshot and queue overhead.
  "maker:turn-change-set:apply": 9e4,
  [FILE_PEER_CHANNEL]: 3e4,
  // Capture renderer readiness + source enumeration + offer, then reply delivery.
  "device-link:remote-desktop:v1": REMOTE_DESKTOP_INVOKE_MS,
  // 被控端 CMD_TIMEOUT_MS(30s)+ CMD_KILL_GRACE_MS(5s)+ 5s 回程余量
  "desktop-cmd:run": 4e4,
  // 被控端 worktree:create 原生路径含 git worktree add(--no-checkout)+ 白名单文件选择性
  // checkout + .claude/.sivi 拷贝,数秒返回;仓库使用 Multibox 时同步克隆整个工作区与引擎
  // 缓存才返回(2026-11-16 实测 Unity 项目 28 万文件 67–88s,Multibox 文档同规模最慢 103s,
  // NTFS 复制模式更慢)。控制端在此期间显示创建中,给 5 分钟执行预算 + 回程余量。
  // 旧控制端仍按 60s 超时,超时后走既有预创建补偿;被控端执行不受此值影响。
  "worktree:create": 3e5,
  "worktree:restore-for-session": 3e5,
  // 被控端 await agent.startSession:Codex app-server 冷启动 + thread/start 没有更短
  // deadline,机器高负载时实测 41.6s / 42.4s(2026-11-18)。默认 30s 会让控制端先超时:
  // 被控端照样建完任务,控制端却当失败处理,首条消息没发、用户重试又建一个新任务,
  // 旧的空任务永久滞留。给 2 分钟执行预算;被控端执行不受此值影响。
  "maker:create-session": 12e4,
  // User-triggered fetch (30s) plus local probes and process cleanup. Never replay.
  "worktree:sync-branch": 9e4,
  // 可能先等待同 sessionId 的晚到 create 释放互斥锁，再执行 git worktree remove。
  "worktree:discard-precreated": 6e4,
  "worktree:cancel-precreated": 6e4,
  // pi 手动压缩调 LLM 生成摘要,大上下文 + 网关排队可达分钟级(core 侧
  // PI_COMPACT_TIMEOUT_MS = 10min);默认 30s 隧道超时会截断远程压缩请求,
  // 用户在控制端看到的就是「无反馈失败」。给足执行预算 + 回程余量:
  // 被控端在请求穿过 relay 后才开始跑 PI_COMPACT_TIMEOUT_MS,控制端若只给相同
  // 10min,压缩恰好到预算上限时会先 INVOKE_TIMEOUT,被误判为「设备无响应」并
  // 可能触发 peer-link 恢复(codex P2)——同 desktop-cmd:run 模式加 1min 余量。
  "maker:compact-session": 11 * 6e4,
  // Persist drain + credentials refresh + 12s model request + return delivery.
  // Shared by desktop/mobile; only this invoke gets the longer wait, no peer reset.
  "maker:predict-prompt": 45e3,
  // A component call can wait for the user to confirm on any device, then for the
  // plugin (the task's computer stops at 5 min); a shorter wait would report a
  // delivered submission as failed and invite a duplicate click.
  "maker:answer-plugin-call:v1": 5 * 6e4 + 3e4,
  // 被控端先等 Lead history 最多 30s，再 resume/queue Worker；默认 30s 会与服务端
  // deadline 对撞，把边沿成功误报成 DEVICE_LINK_TIMEOUT。留出派发和回程余量。
  "maker:worker:dispatch-ui-assignment": 65e3,
  // 被控端要等目标任务的发送锁、必要时恢复 Agent（冷启动 / SSH 就绪）后才回执；默认 30s 会把
  // 已经送达的慢恢复报成「结果未知」，调用方重发就成了重复消息。
  [DL_SESSION_HANDOFF_CHANNEL]: 65e3,
  // 运行设备准备工作目录并启动 Worker 的 Agent，可能超过默认 30s。
  [ORCA_REMOTE_WORKER_OPEN_CHANNEL]: ORCA_REMOTE_WORKER_OPEN_TIMEOUT_MS,
  // 交出伙伴先把积压对话与全部资料传到服务器，再改主力电脑。
  [COMPANION_CLOUD_HAND_OVER_CHANNEL]: COMPANION_CLOUD_HAND_OVER_TIMEOUT_MS,
  [COMPANION_CLOUD_MERGE_CHANNEL]: COMPANION_CLOUD_MERGE_TIMEOUT_MS,
  [COMPANION_CLOUD_FLUSH_CHANNEL]: COMPANION_CLOUD_HAND_OVER_TIMEOUT_MS,
  // 设置快照要读插件、技能并等那台电脑的窗口回答界面偏好，可能超过默认 30s。
  [SETUP_SNAPSHOT_CHANNEL]: SETUP_SNAPSHOT_TIMEOUT_MS,
  // 要等那台电脑上的人确认(最多 2 分钟),再逐台连接 SSH 服务器授权新公钥。
  [SETUP_TRANSFER_CHANNEL]: SETUP_TRANSFER_TIMEOUT_MS,
  [AGENT_NET_SWITCH_CHANNEL]: AGENT_NET_SWITCH_TIMEOUT_MS,
  [PEER_APP_UPDATE_CHANNEL]: PEER_APP_UPDATE_TIMEOUT_MS,
  [DEVICE_REMOTE_SETTINGS_CHANNEL]: DEVICE_REMOTE_SETTINGS_TIMEOUT_MS,
  // listing tier 轻量 DB 读:毫秒级查询,12s 仍等不到只能是链路问题,快速失败喂给熔断器。
  // 12s 同时覆盖被控端冷启动 DB 迁移的常见时长(那类失败是快速返回的 DbClient not ready,
  // 不吃满超时),不会误伤首拉重试。
  "local-db:sessions:list": 12e3,
  "local-db:sessions:get": 12e3,
  [SESSION_DELETE_STATUS_CHANNEL]: 12e3,
  "local-db:sessions:get-many": 12e3
};

// ../cindy-source/packages/device-link/src/remoteClipboard.ts
var CLIPBOARD_CHUNK_CHARS = 64 * 1024;
var CLIPBOARD_MAX_CHARS = 32 * 1024 * 1024;

// ../cindy-source/packages/device-link/src/remoteDesktop.ts
var DESKTOP_KEY_CODES = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((key3) => `Key${key3}`),
  ..."0123456789".split("").map((key3) => `Digit${key3}`),
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
  "Enter",
  "Escape",
  "Tab",
  "Space",
  "Backspace",
  "Delete",
  "Insert",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ControlLeft",
  "AltLeft",
  "MetaLeft",
  "Minus",
  "Equal",
  "BracketLeft",
  "BracketRight",
  "Backslash",
  "Semicolon",
  "Quote",
  "Backquote",
  "Comma",
  "Period",
  "Slash"
];
var codes = new Set(DESKTOP_KEY_CODES);

// ../cindy-source/packages/device-link/src/invokePolicy.ts
var BACKGROUND_INVOKE_CHANNELS = /* @__PURE__ */ new Set([
  // Shared/device model pickers preload these together (including one capability
  // read per engine). They must use the existing background cap rather than fill
  // all ordinary slots and delay navigation or live model/context mutations.
  "maker:provider:list",
  "maker:get-capabilities",
  // 同一批模型选择器预读：插件引擎列表与刷新请求。
  "maker:list-plugin-engines",
  // 同一批预读：被控电脑的模型组列表与任务托管状态/换源提议(只读)。
  "model-groups:get",
  "model-groups:get-session-binding",
  "model-groups:switch-offer",
  "maker:refresh-plugin-engines",
  "maker:get-plugin-engine-usage",
  "maker:list-available-agents",
  "maker:agent:status",
  "maker:model-context-limit:get",
  "git-context:pr-refs:list",
  "git-context:pr-status",
  "git-context:mr-status",
  "maker:schedule:list-sidebar-index-runs",
  "maker:usage:device-rows",
  "maker:usage:zhipu-coding-plan",
  // Authorized display-only quota/history; never starts a model task.
  "provider-share:insights:v1",
  // A guest moving a Device Link share to Agent-Net in the background; nobody waits on it.
  "provider-share:agent-net-link:v1",
  // 远程任务状态栏的定时复查(每 15 秒两次只读);后台任务面板挂载水合同用,可让位于用户操作。
  "maker:session-background-activity",
  "maker:session-background-tasks:list",
  // Next-prompt suggestion after a turn completes: a model request the host answers in
  // ~2 s. Nobody waits on it, so it must not hold a foreground slot while the user sends.
  "maker:predict-prompt",
  "sidebar-settings:get-project-order",
  // 打字时的 Agent 预热是尽力而为的提示，排在用户正在等待的请求之后。
  "maker:session:prewarm",
  // SSH access status reads and key enrolment run in the background after an announce; nobody waits on them.
  SSH_ACCESS_CHANNEL
]);
function isBackgroundInvoke(channel2, args) {
  if (BACKGROUND_INVOKE_CHANNELS.has(channel2)) return true;
  if (channel2 !== PROVIDER_GROUP_REMOTE_CHANNEL) return false;
  const request = args?.[0];
  if (!request || typeof request !== "object" || Array.isArray(request)) return false;
  const row2 = request;
  return row2.action === "view" && row2.display !== void 0 || row2.action === "manage-share" && row2.command?.action === "quota-account";
}
var INTERACTIVE_INVOKE_CHANNELS = /* @__PURE__ */ new Set([
  "maker:send",
  "maker:abort-session",
  "maker:input:enqueue",
  "maker:input:steer",
  "maker:input:stop",
  "maker:input:resume",
  "maker:input:retry-last-error",
  "maker:input:remove",
  "maker:resolve-interaction",
  "maker:agent-task:stop"
]);
function isInteractiveInvoke(channel2, args) {
  if (INTERACTIVE_INVOKE_CHANNELS.has(channel2)) return true;
  if (channel2 === DL_VOICE_CALL_CHANNEL) {
    const request2 = args?.[0];
    if (!request2 || typeof request2 !== "object" || Array.isArray(request2)) return false;
    const op2 = request2.op;
    return op2 === "start" || op2 === "play-opening-greeting" || op2 === "audio" || op2 === "finish-utterance" || op2 === "set-muted" || op2 === "interrupt" || op2 === "set-question" || op2 === "ping" || op2 === "end";
  }
  if (channel2 !== REMOTE_AGENT_CHANNEL) return false;
  const request = args?.[0];
  if (!request || typeof request !== "object" || Array.isArray(request)) return false;
  const { op, method, payload } = request;
  if (op === "reply" && payload && typeof payload === "object" && "json" in payload) {
    const reply = payload.json;
    return !!reply && typeof reply === "object" && "type" in reply && (reply.type === "interaction" || reply.type === "callback" || reply.type === "error");
  }
  if (op === "close") return true;
  return op === "call" && (method === "send" || method === "steer" || method === "abort" || method === "requestGracefulStop" || method === "stopBackgroundTask");
}
function resolveInvokePriority(channel2, backgroundHint, args) {
  if (isInteractiveInvoke(channel2, args)) return "interactive";
  return backgroundHint ?? isBackgroundInvoke(channel2, args) ? "background" : "foreground";
}
function bypassInvokeScheduling(payload) {
  if (payload.channel === "device-link:subscribe" || payload.channel === "device-link:unsubscribe") return true;
  const request = payload.args?.[0];
  if (payload.channel === DL_VOICE_CALL_CHANNEL && !!request && typeof request === "object" && "op" in request && (request.op === "ping" || request.op === "interrupt" || request.op === "end")) {
    return true;
  }
  return payload.channel === "device-link:remote-desktop:v1" && !!request && typeof request === "object" && "op" in request && request.op === "heartbeat";
}
var PROJECT_CLONE_INVOKE_TIMEOUT_MS = 61 * 6e4;
var PEER_RESET_RETRYABLE_READ_CHANNELS = /* @__PURE__ */ new Set([
  "worktree:restore-status",
  "local-db:sessions:list",
  "local-db:sessions:get",
  "local-db:sessions:get-many",
  "local-db:conversations:search",
  "local-db:history:messages",
  "local-db:messages:list",
  "local-db:messages:view",
  "local-db:messages:work-details",
  "local-db:messages:around",
  "local-db:messages:around-client-id",
  "local-db:messages:estimatedSessionValue",
  "local-db:recent-workdirs:list",
  "local-db:subagent-runs:list",
  "local-db:subagent-runs:detail",
  "local-db:subagent-runs:transcript",
  "local-db:bots:list",
  "local-db:bots:get",
  "local-db:orca-workflows:get-by-lead",
  "local-db:orca-workflows:get-by-worker-session",
  "local-db:orca-workflows:list-workers-by-lead"
]);
function isPeerResetRetryableInvoke(channel2, args) {
  return isPeerResetRetryableReadChannel(channel2) || isRemoteAgentReadInvoke(channel2, args);
}
function invokeIntendedHoldMs(channel2, args) {
  return remoteAgentInvokeHoldMs(channel2, args);
}
function isPeerResetRetryableReadChannel(channel2) {
  return PEER_RESET_RETRYABLE_READ_CHANNELS.has(channel2);
}
var COALESCIBLE_LISTING_CHANNELS = /* @__PURE__ */ new Set([
  "local-db:sessions:list",
  "maker:get-capabilities",
  "maker:provider:list",
  "maker:git-safety:get",
  "maker:schedule:list-sidebar-index-runs"
]);
var CONTROLLER_COALESCIBLE_LISTING_CHANNELS = /* @__PURE__ */ new Set([
  "local-db:sessions:list",
  "maker:get-capabilities",
  "maker:provider:list",
  "maker:schedule:list-sidebar-index-runs"
]);
var MAX_LISTING_KEY_CHARS = 4 * 1024;
var SESSION_LIST_DEFAULT_LIMIT = 20;
var SESSION_LIST_MAX_LIMIT = 1e3;
function normalizeRemoteListingArgsKey(channel2, args, options) {
  const allowed = options?.allowedChannels ?? COALESCIBLE_LISTING_CHANNELS;
  if (!channel2 || !allowed.has(channel2)) return null;
  const rawArgs = args ?? [];
  if (channel2 !== "local-db:sessions:list") {
    let serialized2;
    try {
      serialized2 = JSON.stringify(rawArgs);
    } catch {
      return null;
    }
    const key4 = `${channel2}\0${serialized2}`;
    return key4.length <= MAX_LISTING_KEY_CHARS ? { key: key4, fresh: false } : null;
  }
  const rawLimit = rawArgs[0];
  const rawStatus = rawArgs[1];
  const rawOptions = rawArgs[2];
  const validLimit = rawLimit === void 0 || rawLimit === null || typeof rawLimit === "number";
  const validStatus = rawStatus === void 0 || rawStatus === null || typeof rawStatus === "string";
  const plainOptions = rawOptions === void 0 || rawOptions === null ? void 0 : typeof rawOptions === "object" && !Array.isArray(rawOptions) ? rawOptions : null;
  if (rawArgs.length > 3 || !validLimit || !validStatus || plainOptions === null) {
    return null;
  }
  const limit = rawLimit === void 0 || rawLimit === null ? SESSION_LIST_DEFAULT_LIMIT : Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.max(Math.floor(rawLimit), 1), SESSION_LIST_MAX_LIMIT) : rawLimit;
  const status = rawStatus === "active" || rawStatus === "archived" ? rawStatus : rawStatus === void 0 || rawStatus === null || rawStatus === "all" ? "all" : rawStatus;
  const fresh = plainOptions?.fresh === true;
  const includePinned = plainOptions?.includePinned === true;
  const extraEntries = [];
  if (plainOptions) {
    for (const key4 of Object.keys(plainOptions).sort()) {
      const value = plainOptions[key4];
      if (value === void 0) continue;
      if (key4 === "fresh" && typeof value === "boolean") continue;
      if (key4 === "includePinned" && typeof value === "boolean") continue;
      if (!options?.preserveWireEncodingFlags && key4 === "tagCatalog" && value === 1) continue;
      extraEntries.push([key4, value]);
    }
  }
  let serialized;
  try {
    serialized = JSON.stringify(
      extraEntries.length > 0 ? [limit, status, includePinned, Object.fromEntries(extraEntries)] : [limit, status, includePinned]
    );
  } catch {
    return null;
  }
  const key3 = `${channel2}\0${serialized}`;
  return key3.length <= MAX_LISTING_KEY_CHARS ? { key: key3, fresh } : null;
}

// ../cindy-source/packages/device-link/src/stallDiagnostics.ts
var PROVIDER_SHARE_INSIGHTS_DIAGNOSTIC_CHANNEL = "provider-share:insights:v1";
function diagnosticChannel(channel2) {
  return channel2 === PROVIDER_SHARE_INSIGHTS_DIAGNOSTIC_CHANNEL || REMOTE_INVOKE_ALLOWLIST.has(channel2) ? channel2 : "unknown";
}
function shortDeviceRef(id2) {
  if (!id2) return "unknown";
  const split = id2.lastIndexOf("-");
  if (split > 0 && split <= 48) {
    const tail = id2.slice(split + 1);
    if (/^[a-f\d]{16,}$/i.test(tail)) return id2.slice(0, split + 1) + tail.slice(0, 8);
  }
  return id2.slice(0, 8);
}
function diagnosticRef(id2) {
  id2 = id2 && (parseSharedTaskPeer(id2)?.deviceId ?? parseProviderSharePeer(id2)?.deviceId ?? id2);
  return id2 && /^[a-z\d-]{8,128}$/i.test(id2) ? shortDeviceRef(id2) : "unknown";
}
function diagnosticOperation(payload) {
  if (payload.channel === REMOTE_AGENT_CHANNEL) {
    const input2 = payload.args?.[0];
    if (!input2 || typeof input2 !== "object") return "other-remote-agent";
    const { op, method } = input2;
    switch (op) {
      case "caps":
      case "open":
      case "poll":
      case "upload":
      case "reply":
      case "push":
      case "close":
      case "allocate":
      case "direct-locate":
      case "direct-switch":
      case "direct-release":
        return op;
      case "call":
        switch (method) {
          case "send":
          case "steer":
          case "abort":
          case "requestGracefulStop":
          case "setModel":
            return `call:${method}`;
          default:
            return "call:other";
        }
      default:
        return "other-remote-agent";
    }
  }
  if (payload.channel !== "maker:remote-resources:invoke") return diagnosticChannel(payload.channel);
  const input = payload.args?.[0];
  if (!input || typeof input !== "object") return "unknown";
  const action = input.actionId;
  return action === "management:snapshot" || action === "management:ui-consent" ? action : "other-resource-action";
}
var StallDiagnostics = class {
  constructor(emit) {
    this.emit = emit;
  }
  emit;
  samples = /* @__PURE__ */ new Map();
  sequence = 0;
  instance = Math.random().toString(16).slice(2, 10);
  omitted = /* @__PURE__ */ new Map();
  relayTraffic = /* @__PURE__ */ new Map();
  timer;
  armFlush() {
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), 3e4);
    this.timer.unref?.();
  }
  /** Channel must be a fixed label from backlogLabel. Aggregate without per-frame logging. */
  countRelayTraffic(channel2, event, count2 = 1) {
    let counts = this.relayTraffic.get(channel2);
    if (!counts) {
      counts = { firstFrames: 0, replayFrames: 0, beforeWriteTimeouts: 0 };
      this.relayTraffic.set(channel2, counts);
    }
    counts[event] += count2;
    this.armFlush();
  }
  record(stage, fields) {
    try {
      this.armFlush();
      const key3 = stage === "admission" ? `${stage}:${fields.reason}` : ["request", "execution", "send", "heartbeat"].includes(stage) ? `${stage}:${fields.outcome}` : stage;
      const count2 = this.samples.get(key3) ?? 0;
      this.samples.set(key3, count2 + 1);
      if (count2 >= 4) {
        this.omitted.set(key3, (this.omitted.get(key3) ?? 0) + 1);
        return;
      }
      const event = ++this.sequence;
      const entries = Object.entries(fields).flatMap(([key4, value]) => JSON.stringify(value ?? null).length > 1200 && value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value).map(([child, v]) => [`${key4}.${child}`, v]) : [[key4, value]]);
      let data = {};
      const pieces = [];
      const write = () => {
        pieces.push(data);
        data = {};
      };
      for (const [key4, value] of entries) {
        if (Object.keys(data).length && JSON.stringify({ ...data, [key4]: value }).length > 1600) write();
        data[key4] = value;
      }
      write();
      pieces.forEach((piece, index) => this.emit(`device-link diagnostic ${JSON.stringify({
        stage,
        instance: this.instance,
        event,
        part: index + 1,
        parts: pieces.length,
        ...piece
      })}`));
    } catch {
    }
  }
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = void 0;
    const traffic = [...this.relayTraffic];
    this.relayTraffic.clear();
    if (traffic.some(([, counts]) => counts.replayFrames || counts.beforeWriteTimeouts)) {
      const totalCount = (counts) => counts.firstFrames + counts.replayFrames + counts.beforeWriteTimeouts;
      traffic.sort(([, a], [, b]) => totalCount(b) - totalCount(a));
      const omitted = traffic.slice(10).reduce((total, [, counts]) => ({
        firstFrames: total.firstFrames + counts.firstFrames,
        replayFrames: total.replayFrames + counts.replayFrames,
        beforeWriteTimeouts: total.beforeWriteTimeouts + counts.beforeWriteTimeouts
      }), { firstFrames: 0, replayFrames: 0, beforeWriteTimeouts: 0 });
      try {
        this.emit(`device-link diagnostic ${JSON.stringify({
          stage: "relay-traffic",
          instance: this.instance,
          channels: Object.fromEntries(traffic.slice(0, 10)),
          omitted
        })}`);
      } catch {
      }
    }
    if (this.omitted.size) {
      try {
        this.emit(`device-link diagnostic ${JSON.stringify({ stage: "suppressed", instance: this.instance, counts: Object.fromEntries(this.omitted) })}`);
      } catch {
      }
    }
    this.samples.clear();
    this.omitted.clear();
  }
};
var MAX_PENDING_PING_TIMESTAMPS = 8;
var RelayHeartbeatMeasurements = class {
  constructor(diagnostics) {
    this.diagnostics = diagnostics;
    this.summaryTimer = setInterval(() => this.flushSummary(), 5 * 6e4);
    this.summaryTimer.unref?.();
  }
  diagnostics;
  lastRelayRttMs = null;
  sentAt = [];
  // The server replies in order. Each evicted timestamp still has a pong on the wire.
  untrackedPongs = 0;
  samples = [];
  overdue = 0;
  dropped = 0;
  summaryTimer;
  stop() {
    this.flushSummary();
    clearInterval(this.summaryTimer);
  }
  sentPing(now) {
    const oldest = this.sentAt[0];
    if (oldest !== void 0) {
      this.overdue++;
      this.diagnostics.record("heartbeat", {
        outcome: "overdue",
        oldestTrackedAgeMs: Math.round(now - oldest),
        pending: this.sentAt.length + this.untrackedPongs,
        untracked: this.untrackedPongs
      });
    }
    if (this.sentAt.length === MAX_PENDING_PING_TIMESTAMPS) {
      this.sentAt.shift();
      this.untrackedPongs++;
      this.dropped++;
    }
    this.sentAt.push(now);
  }
  /** Withdraw a registration whose ping was never written. An evicted older
   * ping was already on the wire, so its untracked pong stays expected. */
  cancelPing(sentAt) {
    if (this.sentAt[this.sentAt.length - 1] === sentAt) this.sentAt.pop();
  }
  receivedPong(now) {
    if (this.untrackedPongs > 0) {
      this.untrackedPongs--;
      return;
    }
    const oldest = this.sentAt.shift();
    if (oldest === void 0) return;
    const rttMs = Math.max(0, Math.round(now - oldest));
    this.lastRelayRttMs = rttMs;
    this.samples.push(rttMs);
    if (rttMs >= 3e3) {
      this.diagnostics.record("heartbeat", { outcome: "slow", rttMs, pending: this.sentAt.length });
    }
  }
  flushSummary() {
    const count2 = this.samples.length;
    if (!count2 && !this.overdue && !this.dropped) return;
    this.samples.sort((a, b) => a - b);
    const medianMs = count2 ? Math.round((this.samples[Math.floor((count2 - 1) / 2)] + this.samples[Math.floor(count2 / 2)]) / 2) : null;
    const summary = {
      samples: count2,
      medianMs,
      maxMs: this.samples[count2 - 1] ?? null,
      overdue: this.overdue,
      dropped: this.dropped
    };
    this.samples.length = 0;
    this.overdue = 0;
    this.dropped = 0;
    this.diagnostics.record("heartbeat-summary", summary);
  }
};

// ../cindy-source/packages/device-link/src/invokeScheduler.ts
var MAX_ACTIVE = 12;
var MAX_BACKGROUND_ACTIVE = 4;
var INTERACTIVE_EXTRA_ACTIVE = 2;
var MAX_QUEUED = 128;
var MAX_BACKGROUND_QUEUED = 96;
function capacityKey(peerId) {
  return parseSharedTaskPeer(peerId)?.deviceId ?? parseProviderSharePeer(peerId)?.deviceId ?? peerId;
}
var InvokeScheduler = class {
  constructor(isPressured = () => false, observe, now = () => performance.now()) {
    this.isPressured = isPressured;
    this.observe = observe;
    this.now = now;
  }
  isPressured;
  observe;
  now;
  peers = /* @__PURE__ */ new Map();
  snapshot(peerId) {
    const peer = this.peers.get(capacityKey(peerId));
    const now = this.now();
    const summarize = (jobs) => {
      const groups = /* @__PURE__ */ new Map();
      for (const job of jobs) {
        const channel2 = diagnosticChannel(job.diagnostic?.channel ?? "unknown");
        const key3 = `${channel2}:${job.priority}:${job.diagnostic?.source ?? "client"}`;
        const age = Math.round(Math.max(0, now - (job.startedAt ?? job.queuedAt)));
        const group = groups.get(key3) ?? { channel: channel2, priority: job.priority, count: 0, oldestMs: -1, request: "unknown", source: job.diagnostic?.source ?? "client" };
        group.count++;
        if (age > group.oldestMs) {
          group.oldestMs = age;
          group.request = diagnosticRef(job.diagnostic?.request);
        }
        groups.set(key3, group);
      }
      const ranked = [...groups.values()].sort((a, b) => b.oldestMs - a.oldestMs || b.count - a.count);
      return { top: ranked.slice(0, 3), omittedGroups: Math.max(0, ranked.length - 3) };
    };
    return {
      active: peer?.active ?? 0,
      backgroundActive: peer?.background ?? 0,
      queued: peer?.jobs.length ?? 0,
      running: summarize(peer?.running ?? []),
      waiting: summarize(peer?.jobs ?? [])
    };
  }
  report(peer, reason, diagnostic, waitMs) {
    if (!this.observe) return;
    try {
      this.observe(peer, reason, {
        ...this.snapshot(peer),
        channel: diagnosticChannel(diagnostic?.channel ?? "unknown"),
        request: diagnosticRef(diagnostic?.request),
        source: diagnostic?.source ?? "client",
        waitMs
      });
    } catch {
    }
  }
  run(peerId, priority, waitMs, run, diagnostic) {
    const resolved = typeof priority === "boolean" ? priority ? "background" : "foreground" : priority;
    const background = resolved === "background";
    const deviceId = capacityKey(peerId);
    let peer = this.peers.get(deviceId);
    if (!peer) {
      peer = { active: 0, background: 0, jobs: [], running: /* @__PURE__ */ new Set() };
      this.peers.set(deviceId, peer);
    }
    const state = peer;
    if (state.jobs.length >= (background ? MAX_BACKGROUND_QUEUED : MAX_QUEUED) && !(resolved === "interactive" && state.active < MAX_ACTIVE + INTERACTIVE_EXTRA_ACTIVE)) {
      this.report(peerId, "full", diagnostic);
      return Promise.reject(
        new DeviceLinkError(
          "BACKPRESSURE",
          "local remote invoke queue is full"
        )
      );
    }
    return new Promise((resolve, reject) => {
      const queuedAt = Date.now();
      const job = {
        peerId,
        priority: resolved,
        diagnostic,
        queuedAt: this.now(),
        cancel: (error) => {
          clearTimeout(timer);
          reject(new DeviceLinkError(error.code, error.message));
        },
        start: () => {
          clearTimeout(timer);
          if (Date.now() - queuedAt >= waitMs) {
            this.report(peerId, "expired", diagnostic, Math.round(this.now() - job.queuedAt));
            reject(
              new DeviceLinkError(
                "BACKPRESSURE",
                "remote invoke expired before dispatch"
              )
            );
            return;
          }
          state.active++;
          job.startedAt = this.now();
          state.running.add(job);
          if (background) state.background++;
          if (job.startedAt - job.queuedAt >= 1e3) this.report(peerId, "slow", diagnostic, Math.round(job.startedAt - job.queuedAt));
          let result;
          try {
            result = run();
          } catch (error) {
            result = Promise.reject(error);
          }
          void result.then(resolve, reject).finally(() => {
            state.active--;
            state.running.delete(job);
            if (background) state.background--;
            this.drain(deviceId, state);
          });
        }
      };
      const timer = setTimeout(() => {
        const index = state.jobs.indexOf(job);
        if (index < 0) return;
        this.report(peerId, "expired", diagnostic, Math.round(this.now() - job.queuedAt));
        state.jobs.splice(index, 1);
        job.cancel(
          new DeviceLinkError(
            "BACKPRESSURE",
            "remote invoke expired before dispatch"
          )
        );
        this.drain(deviceId, state);
      }, waitMs);
      state.jobs.push(job);
      this.drain(deviceId, state);
    });
  }
  hasQueued(peerId) {
    const state = this.peers.get(capacityKey(peerId));
    return !!state && state.jobs.some((job) => job.peerId === peerId);
  }
  /** Keep active slots until their promises settle, including across reconnects. */
  cancel(peerId, error) {
    const deviceId = capacityKey(peerId);
    const state = this.peers.get(deviceId);
    if (!state) return;
    const cancelled = state.jobs.filter((job) => job.peerId === peerId);
    state.jobs = state.jobs.filter((job) => job.peerId !== peerId);
    for (const job of cancelled) job.cancel(error);
    this.drain(deviceId, state);
  }
  clear(error, keep) {
    for (const [deviceId, state] of this.peers) {
      for (const job of state.jobs.splice(0)) {
        if (keep?.(job.peerId)) state.jobs.push(job);
        else job.cancel(error);
      }
      this.drain(deviceId, state);
    }
  }
  /**
   * Admission order: interactive (own allowance, always first), then foreground, then
   * background under its own cap. A queue is drained front to back within one priority,
   * so two sends still go out in the order they were made.
   */
  drain(deviceId, state) {
    while (state.jobs.length) {
      let index = -1;
      if (state.active < MAX_ACTIVE + INTERACTIVE_EXTRA_ACTIVE) {
        index = state.jobs.findIndex((job) => job.priority === "interactive");
      }
      if (index < 0 && state.active < MAX_ACTIVE) {
        index = state.jobs.findIndex((job) => job.priority === "foreground");
        if (index < 0) {
          index = state.jobs.findIndex((job) => job.priority === "background");
          const limit = index >= 0 && this.isPressured(state.jobs[index].peerId) ? 1 : MAX_BACKGROUND_ACTIVE;
          if (index >= 0 && state.background >= limit) index = -1;
        }
      }
      if (index < 0) break;
      state.jobs.splice(index, 1)[0].start();
    }
    if (!state.active && !state.jobs.length) this.peers.delete(deviceId);
  }
};

// ../cindy-source/packages/device-link/src/metadataContinuity.ts
var PROVIDER_METADATA_TRUST_MS = 30 * 6e4;
var CATALOG_SOURCE_PUSH_CHANNELS = /* @__PURE__ */ new Set([
  "maker:provider:changed",
  "maker:agents:changed",
  "maker:model-catalog:changed",
  PROVIDER_GROUP_CHANGED_CHANNEL
]);
var SNAPSHOT_CHARACTER_BUDGET = 8 * 1024 * 1024;

// ../cindy-source/packages/device-link/src/listingReadCoalescer.ts
var MAX_FLIGHT_SLOTS = 256;
var CATALOG_LISTING_CHANNELS = /* @__PURE__ */ new Set([
  "maker:provider:list",
  "maker:get-capabilities"
]);
function admissionBudgetMs(budgetMs) {
  return Math.min(Math.max(1, Math.round(budgetMs)), 3e4);
}
var ListingFlightAllCancelledError = class extends Error {
  constructor() {
    super("all listing waiters cancelled before dispatch");
  }
};
function cloneInvokeResult(result) {
  if (typeof globalThis.structuredClone === "function") {
    try {
      return globalThis.structuredClone(result);
    } catch {
    }
  }
  return JSON.parse(JSON.stringify(result));
}
function cloneFlightFailureForWaiter(error) {
  if (error instanceof DeviceLinkUnsentInvokeError) {
    return new DeviceLinkUnsentInvokeError();
  }
  if (error instanceof DeviceLinkError) {
    return Object.assign(new DeviceLinkError(error.code, error.message), {
      ...error.inFlight !== void 0 ? { inFlight: error.inFlight } : {}
    });
  }
  return error;
}
function ensureFreshSessionListPayload(payload, requireFresh) {
  if (!requireFresh || payload.channel !== "local-db:sessions:list") return payload;
  const rawArgs = payload.args ? [...payload.args] : [];
  const opts = rawArgs[2];
  if (opts && typeof opts === "object" && !Array.isArray(opts)) {
    if (opts.fresh === true) return payload;
    rawArgs[2] = { ...opts, fresh: true };
  } else if (opts === void 0 || opts === null) {
    while (rawArgs.length < 2) rawArgs.push(null);
    rawArgs[2] = { fresh: true };
  } else {
    return payload;
  }
  return { ...payload, args: rawArgs };
}
var RemoteListingReadCoalescer = class {
  constructor(now = () => globalThis.performance?.now?.() ?? Date.now()) {
    this.now = now;
  }
  now;
  slots = /* @__PURE__ */ new Map();
  peerCatalogEpochs = /* @__PURE__ */ new Map();
  run(scopeKey, dst, payload, priority, effectiveTimeoutMs, options, scheduleAndExecute, runWire) {
    if (options?.noResultCache || options?.onRequestWritten || priority === "interactive" || isScopedPeer(dst)) return null;
    const normalized = normalizeRemoteListingArgsKey(payload.channel, payload.args, {
      allowedChannels: CONTROLLER_COALESCIBLE_LISTING_CHANNELS
    });
    if (!normalized) return null;
    const rerouteMode = typeof options?.canRerouteBeforeWrite === "function" ? "reroute" : "direct";
    const catalogEpoch = CATALOG_LISTING_CHANNELS.has(payload.channel) ? this.peerCatalogEpochs.get(dst) ?? 0 : 0;
    const baseKey = `${scopeKey}\0${dst}\0${rerouteMode}\0${catalogEpoch}\0${normalized.key}`;
    const fgKey = `${baseKey}\0foreground`;
    const bgKey = `${baseKey}\0background`;
    const existingSlot = priority === "background" ? this.slots.get(fgKey) ?? this.slots.get(bgKey) : this.slots.get(fgKey);
    if (existingSlot && !existingSlot.active.settled) {
      if (!existingSlot.active.dispatched) {
        if (this.now() + admissionBudgetMs(effectiveTimeoutMs) > existingSlot.active.admissionDeadlineAt) {
          return null;
        }
        if (normalized.fresh) existingSlot.active.requireFresh = true;
        return this.attachWaiter(existingSlot, existingSlot.active, effectiveTimeoutMs, options, false);
      }
      if (!normalized.fresh && !existingSlot.followUp) {
        return this.attachWaiter(existingSlot, existingSlot.active, effectiveTimeoutMs, options, false);
      }
      if (!existingSlot.followUp) {
        existingSlot.followUp = this.createFlight(
          existingSlot.key,
          dst,
          existingSlot.active.priority,
          payload,
          normalized.fresh,
          scheduleAndExecute,
          runWire
        );
      } else if (normalized.fresh) {
        existingSlot.followUp.requireFresh = true;
      }
      return this.attachWaiter(existingSlot, existingSlot.followUp, effectiveTimeoutMs, options, true);
    }
    if (this.slots.size >= MAX_FLIGHT_SLOTS) return null;
    const flightPriority = priority === "background" ? "background" : "foreground";
    const slotKey = flightPriority === "background" ? bgKey : fgKey;
    const flight = this.createFlight(
      slotKey,
      dst,
      flightPriority,
      payload,
      normalized.fresh,
      scheduleAndExecute,
      runWire
    );
    const slot = { key: slotKey, dst, active: flight, followUp: null };
    this.slots.set(slotKey, slot);
    const waiterPromise = this.attachWaiter(slot, flight, effectiveTimeoutMs, options, false);
    this.launchFlight(slot, flight);
    return waiterPromise;
  }
  onSourcePush(dst, pushChannel) {
    if (!CATALOG_SOURCE_PUSH_CHANNELS.has(pushChannel)) return;
    let hasActiveCatalogSlot = false;
    for (const slot of this.slots.values()) {
      if (slot.dst === dst && CATALOG_LISTING_CHANNELS.has(slot.active.basePayload.channel)) {
        hasActiveCatalogSlot = true;
        break;
      }
    }
    if (!hasActiveCatalogSlot) return;
    const nextEpoch = (this.peerCatalogEpochs.get(dst) ?? 0) + 1;
    this.peerCatalogEpochs.delete(dst);
    this.peerCatalogEpochs.set(dst, nextEpoch);
    if (this.peerCatalogEpochs.size > MAX_FLIGHT_SLOTS) {
      const oldest = this.peerCatalogEpochs.keys().next().value;
      if (oldest !== void 0) this.peerCatalogEpochs.delete(oldest);
    }
  }
  cancelPeer(dst, error) {
    let hasRemainingCatalogSlot = false;
    for (const [key3, slot] of this.slots) {
      if (slot.dst !== dst) continue;
      if (slot.followUp) {
        this.rejectFlightWaiters(slot.followUp, error);
        slot.followUp = null;
      }
      if (!slot.active.dispatched) {
        this.rejectFlightWaiters(slot.active, error);
        this.slots.delete(key3);
      } else if (CATALOG_LISTING_CHANNELS.has(slot.active.basePayload.channel)) {
        hasRemainingCatalogSlot = true;
      }
    }
    if (!hasRemainingCatalogSlot) this.peerCatalogEpochs.delete(dst);
  }
  clear(error) {
    for (const [, slot] of this.slots) {
      this.rejectFlightWaiters(slot.active, error);
      if (slot.followUp) this.rejectFlightWaiters(slot.followUp, error);
    }
    this.slots.clear();
    this.peerCatalogEpochs.clear();
  }
  createFlight(slotKey, dst, priority, basePayload, requireFresh, scheduleAndExecute, runWire) {
    return {
      slotKey,
      dst,
      priority,
      basePayload,
      requireFresh,
      dispatched: false,
      admissionDeadlineAt: 0,
      wireDeadlineAt: null,
      settled: false,
      waiters: [],
      scheduleAndExecute,
      runWire
    };
  }
  waiterRemainingBudgetMs(waiter, now) {
    return waiter.waitedBehindPriorFlight ? waiter.callDeadlineAt - now : waiter.timeoutMs;
  }
  launchFlight(slot, flight) {
    const now = this.now();
    this.expireOverdueWaiters(flight, now);
    const live = flight.waiters.filter((w) => !w.settled);
    if (live.length === 0) {
      this.advanceSlot(slot, flight);
      return;
    }
    const admissionBudgets = live.map((w) => admissionBudgetMs(this.waiterRemainingBudgetMs(w, now)));
    const slotBudgetMs = Math.max(...admissionBudgets);
    flight.admissionDeadlineAt = now + slotBudgetMs;
    if (live.length > 1) {
      live.forEach((waiter, idx) => {
        const budget = admissionBudgets[idx];
        if (budget < slotBudgetMs) {
          this.armWaiterTimer(slot, flight, waiter, budget, waiter.everDispatched);
        }
      });
    }
    void flight.scheduleAndExecute(flight.priority, slotBudgetMs, async () => {
      const dispatchNow = this.now();
      flight.dispatched = true;
      const active = this.validateAndPrepareDispatchedWaiters(flight, dispatchNow);
      if (active.length === 0) {
        throw new ListingFlightAllCancelledError();
      }
      const wireBudgets = active.map((w) => Math.max(1, Math.round(w.activeDeadlineAt - dispatchNow)));
      const initialWireTimeoutMs = Math.max(...wireBudgets);
      flight.wireDeadlineAt = dispatchNow + initialWireTimeoutMs;
      this.syncDispatchedWaiterTimers(slot, flight, dispatchNow);
      const reroute = active.every((w) => typeof w.canRerouteBeforeWrite === "function") ? () => flight.waiters.filter((w) => !w.settled).every((w) => w.canRerouteBeforeWrite?.() === true) : void 0;
      return flight.runWire({
        payload: ensureFreshSessionListPayload(flight.basePayload, flight.requireFresh),
        timeoutMs: initialWireTimeoutMs,
        canRerouteBeforeWrite: reroute,
        recheckBeforeRetry: () => {
          const surviving = this.recheckWaitersForRetry(flight);
          if (surviving.length === 0) throw new ListingFlightAllCancelledError();
        },
        setUnderlyingControls: (controls) => {
          flight.underlyingControls = controls;
          if (flight.waiters.every((w) => w.settled)) {
            controls.cancel();
            return;
          }
          this.syncDispatchedWaiterTimers(slot, flight, this.now());
        }
      });
    }).then(
      (result) => {
        flight.settled = true;
        const surviving = flight.waiters.filter((w) => !w.settled);
        surviving.forEach((waiter, index) => {
          this.clearWaiterTimer(waiter);
          waiter.settled = true;
          waiter.resolve(surviving.length > 1 && index < surviving.length - 1 ? cloneInvokeResult(result) : result);
        });
        this.advanceSlot(slot, flight);
      },
      (error) => {
        flight.settled = true;
        if (!(error instanceof ListingFlightAllCancelledError)) {
          const settledAt = this.now();
          const isTimeout = error instanceof DeviceLinkError && error.code === "INVOKE_TIMEOUT";
          const wireDeadlineAt = flight.wireDeadlineAt;
          for (const waiter of flight.waiters) {
            if (waiter.settled) continue;
            this.clearWaiterTimer(waiter);
            const remainingMs = waiter.callDeadlineAt - settledAt;
            const outlivedFlightBudget = isTimeout && wireDeadlineAt !== null && waiter.activeDeadlineAt > wireDeadlineAt && remainingMs > 0;
            if (outlivedFlightBudget) {
              waiter.waitedBehindPriorFlight = true;
              if (!slot.followUp) {
                slot.followUp = this.createFlight(
                  slot.key,
                  slot.dst,
                  flight.priority,
                  flight.basePayload,
                  flight.requireFresh,
                  flight.scheduleAndExecute,
                  flight.runWire
                );
              }
              waiter.joinedAfterDispatch = slot.followUp.dispatched;
              slot.followUp.waiters.push(waiter);
              this.armWaiterTimer(slot, slot.followUp, waiter, Math.max(1, Math.round(remainingMs)), waiter.everDispatched);
              continue;
            }
            waiter.settled = true;
            waiter.reject(cloneFlightFailureForWaiter(error));
          }
        }
        this.advanceSlot(slot, flight);
      }
    );
  }
  advanceSlot(slot, finished) {
    if (this.slots.get(slot.key) !== slot || slot.active !== finished) return;
    finished.settled = true;
    while (slot.followUp) {
      const next = slot.followUp;
      slot.followUp = null;
      this.expireOverdueWaiters(next, this.now());
      const live = next.waiters.filter((w) => !w.settled);
      if (live.length === 0) {
        next.settled = true;
        continue;
      }
      slot.active = next;
      this.launchFlight(slot, next);
      return;
    }
    this.slots.delete(slot.key);
    if (CATALOG_LISTING_CHANNELS.has(finished.basePayload.channel) && this.peerCatalogEpochs.has(slot.dst)) {
      let hasRemaining = false;
      for (const other of this.slots.values()) {
        if (other.dst === slot.dst && CATALOG_LISTING_CHANNELS.has(other.active.basePayload.channel)) {
          hasRemaining = true;
          break;
        }
      }
      if (!hasRemaining) this.peerCatalogEpochs.delete(slot.dst);
    }
  }
  rejectFlightWaiters(flight, error) {
    flight.settled = true;
    for (const waiter of flight.waiters) {
      if (waiter.settled) continue;
      this.clearWaiterTimer(waiter);
      waiter.settled = true;
      waiter.reject(new DeviceLinkError(error.code, error.message));
    }
    flight.underlyingControls?.cancel();
  }
  attachWaiter(slot, flight, timeoutMs, options, isFollowUp) {
    if (flight.dispatched) {
      try {
        options?.preSend?.();
        options?.beforeDispatch?.();
      } catch (err) {
        return Promise.reject(err);
      }
    }
    const enqueuedAt = this.now();
    if (timeoutMs <= 0) {
      const inFlight = flight.dispatched && (flight.underlyingControls ? flight.underlyingControls.isInFlight() : true);
      const err = new DeviceLinkError(
        inFlight ? "INVOKE_TIMEOUT" : "BACKPRESSURE",
        `no invoke-result within ${timeoutMs}ms`
      );
      err.inFlight = inFlight;
      return Promise.reject(err);
    }
    return new Promise((resolve, reject) => {
      const callDeadlineAt = enqueuedAt + timeoutMs;
      const waiter = {
        settled: false,
        enqueuedAt,
        timeoutMs,
        callDeadlineAt,
        activeDeadlineAt: callDeadlineAt,
        waitedBehindPriorFlight: isFollowUp,
        joinedAfterDispatch: flight.dispatched,
        everDispatched: flight.dispatched,
        timer: null,
        preSend: options?.preSend,
        beforeDispatch: options?.beforeDispatch,
        canRerouteBeforeWrite: options?.canRerouteBeforeWrite,
        resolve,
        reject
      };
      flight.waiters.push(waiter);
      if (flight.dispatched) {
        this.syncDispatchedWaiterTimers(slot, flight, enqueuedAt);
      } else if (isFollowUp) {
        this.armWaiterTimer(slot, flight, waiter, Math.max(1, Math.round(timeoutMs)), false);
      } else if (flight.waiters.filter((w) => !w.settled).length > 1) {
        const live = flight.waiters.filter((w) => !w.settled);
        const maxAdmission = Math.max(...live.map((w) => admissionBudgetMs(w.callDeadlineAt - enqueuedAt)));
        for (const w of live) {
          const remaining = admissionBudgetMs(w.callDeadlineAt - enqueuedAt);
          if (remaining < maxAdmission && !w.timer) {
            this.armWaiterTimer(slot, flight, w, remaining, w.everDispatched);
          }
        }
      }
    });
  }
  syncDispatchedWaiterTimers(slot, flight, now) {
    const live = flight.waiters.filter((w) => !w.settled);
    if (live.length === 0) return;
    const wireDeadlineAt = flight.wireDeadlineAt;
    const controls = flight.underlyingControls;
    for (const waiter of live) {
      if (controls && wireDeadlineAt !== null && (!waiter.joinedAfterDispatch || controls.sharesProgressTimeout) && waiter.activeDeadlineAt >= wireDeadlineAt) {
        this.clearWaiterTimer(waiter);
        continue;
      }
      const remaining = Math.round(waiter.activeDeadlineAt - now);
      if (remaining <= 0) {
        this.expireWaiterNow(slot, flight, waiter, controls?.isInFlight() ?? true);
      } else {
        this.armWaiterTimer(slot, flight, waiter, remaining, true);
      }
    }
  }
  expireOverdueWaiters(flight, now) {
    for (const waiter of flight.waiters) {
      if (waiter.settled) continue;
      if (this.waiterRemainingBudgetMs(waiter, now) > 0) continue;
      this.clearWaiterTimer(waiter);
      waiter.settled = true;
      const err = waiter.everDispatched ? new DeviceLinkError("INVOKE_TIMEOUT", `no invoke-result within ${waiter.timeoutMs}ms`) : new DeviceLinkError("BACKPRESSURE", `request expired before socket write within ${waiter.timeoutMs}ms`);
      err.inFlight = waiter.everDispatched;
      waiter.reject(err);
    }
  }
  validateAndPrepareDispatchedWaiters(flight, dispatchNow) {
    const active = [];
    for (const waiter of flight.waiters) {
      if (waiter.settled) continue;
      const budgetMs = this.waiterRemainingBudgetMs(waiter, dispatchNow);
      if (budgetMs <= 0) {
        this.clearWaiterTimer(waiter);
        waiter.settled = true;
        const err = waiter.everDispatched ? new DeviceLinkError("INVOKE_TIMEOUT", `no invoke-result within ${waiter.timeoutMs}ms`) : new DeviceLinkError("BACKPRESSURE", `request expired before socket write within ${waiter.timeoutMs}ms`);
        err.inFlight = waiter.everDispatched;
        waiter.reject(err);
        continue;
      }
      try {
        waiter.preSend?.();
        waiter.beforeDispatch?.();
      } catch (err) {
        this.clearWaiterTimer(waiter);
        waiter.settled = true;
        waiter.reject(err);
        continue;
      }
      waiter.everDispatched = true;
      waiter.activeDeadlineAt = dispatchNow + budgetMs;
      active.push(waiter);
    }
    return active;
  }
  recheckWaitersForRetry(flight) {
    const active = [];
    for (const waiter of flight.waiters) {
      if (waiter.settled) continue;
      try {
        waiter.preSend?.();
        waiter.beforeDispatch?.();
        active.push(waiter);
      } catch (err) {
        this.clearWaiterTimer(waiter);
        waiter.settled = true;
        waiter.reject(err);
      }
    }
    return active;
  }
  expireWaiterNow(slot, flight, waiter, inFlight) {
    this.clearWaiterTimer(waiter);
    if (waiter.settled || flight.settled) return;
    waiter.settled = true;
    const effectiveInFlight = flight.dispatched ? flight.underlyingControls ? flight.underlyingControls.isInFlight() : inFlight : inFlight;
    const err = effectiveInFlight ? new DeviceLinkError("INVOKE_TIMEOUT", `no invoke-result within ${waiter.timeoutMs}ms`) : new DeviceLinkError("BACKPRESSURE", `request expired before socket write within ${waiter.timeoutMs}ms`);
    err.inFlight = effectiveInFlight;
    waiter.reject(err);
    if (flight.waiters.every((w) => w.settled)) {
      if (flight === slot.active && flight.dispatched) {
        flight.settled = true;
        flight.underlyingControls?.cancel();
        this.advanceSlot(slot, flight);
      } else if (flight === slot.followUp) {
        flight.settled = true;
        slot.followUp = null;
      }
    }
  }
  armWaiterTimer(slot, flight, waiter, delayMs, inFlight) {
    this.clearWaiterTimer(waiter);
    waiter.timer = setTimeout(() => {
      waiter.timer = null;
      this.expireWaiterNow(slot, flight, waiter, inFlight);
    }, Math.max(0, delayMs));
    waiter.timer.unref?.();
  }
  clearWaiterTimer(waiter) {
    if (!waiter.timer) return;
    clearTimeout(waiter.timer);
    waiter.timer = null;
  }
};

// ../cindy-source/packages/device-link/src/sessionMessageReuse.ts
var MESSAGE_BODY_FORMAT = "message-bodies-v1";
var MAX_BODIES = 256;
var MAX_BYTES = 8 * 1024 * 1024;
var MAX_LIST_MESSAGE_CHARS = 2e5;
var messageRecord = (value) => !!value && typeof value === "object" && !Array.isArray(value);
function isReusableMessage(row2) {
  return messageRecord(row2) && typeof row2.id === "string" && row2.id.length > 0 && (row2.role === "assistant" || row2.role === "user") && (typeof row2.content === "string" ? row2.content.length <= MAX_LIST_MESSAGE_CHARS : messageRecord(row2.content) && typeof row2.content.text === "string" && row2.content.text.length <= MAX_LIST_MESSAGE_CHARS && Object.keys(row2.content).every((key3) => key3 === "text"));
}
function mapMessageBodies(value, map) {
  if (Array.isArray(value))
    return value.map((row2) => messageRecord(row2) ? map(row2) : row2);
  if (!messageRecord(value)) return value;
  if (Array.isArray(value.items))
    return {
      ...value,
      items: value.items.map(function item(value2) {
        if (!messageRecord(value2)) return value2;
        if (value2.type === "messages" && Array.isArray(value2.messages))
          return { ...value2, messages: mapMessageBodies(value2.messages, map) };
        if (value2.type === "work" && Array.isArray(value2.children))
          return { ...value2, children: value2.children.map(item) };
        return value2;
      })
    };
  if (Array.isArray(value.messages))
    return { ...value, messages: mapMessageBodies(value.messages, map) };
  return value;
}
var readChannels = /* @__PURE__ */ new Set([
  "local-db:messages:list",
  "local-db:messages:view"
]);
var SessionMessageReuse = class {
  bodies = /* @__PURE__ */ new Map();
  bytes = 0;
  generation = 0;
  clear() {
    this.bodies.clear();
    this.bytes = 0;
    this.generation++;
  }
  remember(peer, session, row2) {
    if (!isReusableMessage(row2) || typeof row2.remoteBodyVersion !== "string" || !/^[a-f0-9]{64}$/.test(row2.remoteBodyVersion))
      return;
    const key3 = JSON.stringify([peer, session, row2.id]);
    const previous = this.bodies.get(key3);
    if (previous) this.bytes -= previous.body.contentJson.length * 2;
    this.bodies.delete(key3);
    const contentJson = JSON.stringify(row2.content);
    this.bodies.set(key3, {
      peer,
      session,
      body: { id: row2.id, version: row2.remoteBodyVersion, contentJson }
    });
    this.bytes += contentJson.length * 2;
    while (this.bodies.size > MAX_BODIES || this.bytes > MAX_BYTES) {
      const first = this.bodies.entries().next().value;
      this.bytes -= first[1].body.contentJson.length * 2;
      this.bodies.delete(first[0]);
    }
  }
  receive(peer, channel2, payload) {
    if (!messageRecord(payload) || typeof payload.sessionId !== "string")
      return;
    if (channel2 === "local-db:messages:created" && messageRecord(payload.message)) {
      this.remember(peer, payload.sessionId, payload.message);
    }
    if (channel2 === "local-db:messages:deleted" || channel2 === "local-db:session:error-persisted" || channel2 === "local-db:sessions:patched" && messageRecord(payload.patch) && ("clearedAt" in payload.patch || payload.patch.status === "deleted" || payload.patch.status === "archived")) {
      for (const [key3, entry] of this.bodies) {
        if (entry.peer !== peer || entry.session !== payload.sessionId)
          continue;
        this.bytes -= entry.body.contentJson.length * 2;
        this.bodies.delete(key3);
      }
    }
  }
  prepare(peer, payload) {
    const session = payload.args?.[0];
    if (!readChannels.has(payload.channel) || typeof session !== "string" || payload.args[1] != null && !messageRecord(payload.args[1]))
      return { payload, decode: (value) => value };
    const snapshot = /* @__PURE__ */ new Map();
    for (const entry of this.bodies.values()) {
      if (entry.peer === peer && entry.session === session)
        snapshot.set(entry.body.id, entry.body);
    }
    const generation = this.generation;
    const args = [...payload.args];
    args[1] = {
      ...args[1] ?? {},
      messageBodies: {
        version: 1,
        known: [...snapshot.values()].map(({ id: id2, version }) => [id2, version])
      }
    };
    return {
      payload: { ...payload, args },
      decode: (value) => {
        const packed = messageRecord(value) && value.format === MESSAGE_BODY_FORMAT;
        const decoded = mapMessageBodies(
          packed ? value.value : value,
          (row2) => {
            let restored = row2;
            if (packed && !Object.prototype.hasOwnProperty.call(row2, "content")) {
              const body = snapshot.get(String(row2.id));
              if (!body || row2.remoteBodyVersion !== body.version)
                throw new Error("Missing remote message body");
              restored = { ...row2, content: JSON.parse(body.contentJson) };
            }
            if (generation === this.generation)
              this.remember(peer, session, restored);
            return restored;
          }
        );
        return decoded;
      }
    };
  }
};

// ../cindy-source/packages/device-link/src/historyViewDelta.ts
var HISTORY_VIEW_DELTA_VERSION = 1;
var HISTORY_VIEW_DELTA_SAME = "same";
var CHANNEL = "local-db:messages:view";
var MAX_TOKEN_CHARS = 64;
var MAX_ENTRIES = 16;
var MAX_CHARS = 4 * 1024 * 1024;
var MAX_PAGE_CHARS = 2 * 1024 * 1024;
var HistoryViewDeltaMiss = class extends Error {
  constructor(reason) {
    super(`history view delta miss: ${reason}`);
    this.name = "HistoryViewDeltaMiss";
  }
};
function isHistoryViewDeltaMiss(error) {
  return error instanceof HistoryViewDeltaMiss;
}
function swapSummary(summary, swap) {
  if (!messageRecord(summary)) throw new HistoryViewDeltaMiss("work item without summary");
  const next = { ...summary, revision: swap(summary.revision) };
  if (summary.preview !== void 0) next.preview = swapSummary(summary.preview, swap);
  return next;
}
function swapItem(item, swap) {
  if (!messageRecord(item)) return item;
  if (item.type === "work" && Array.isArray(item.children)) {
    return { ...item, children: item.children.map((child) => swapItem(child, swap)) };
  }
  if (item.type === "work") return { ...item, summary: swapSummary(item.summary, swap) };
  if (item.type === "messages" && item.deferred !== void 0) return { ...item, deferred: swapSummary(item.deferred, swap) };
  return item;
}
function stripHistoryRevisionSuffix(item, suffix) {
  if (!suffix) return item;
  return swapItem(item, (revision) => {
    if (typeof revision !== "string" || !revision.endsWith(suffix)) throw new HistoryViewDeltaMiss("revision without page suffix");
    return revision.slice(0, revision.length - suffix.length);
  });
}
function appendHistoryRevisionSuffix(item, suffix) {
  if (!suffix) return item;
  return swapItem(item, (revision) => {
    if (typeof revision !== "string") throw new HistoryViewDeltaMiss("summary without revision");
    return revision + suffix;
  });
}
var HistoryViewDeltaCache = class {
  entries = /* @__PURE__ */ new Map();
  chars = 0;
  generation = 0;
  clear() {
    this.entries.clear();
    this.chars = 0;
    this.generation++;
  }
  /** Same invalidation as message body reuse: a cleared or removed task drops its pages. */
  receive(peer, channel2, payload) {
    if (!messageRecord(payload) || typeof payload.sessionId !== "string") return;
    const patch = messageRecord(payload.patch) ? payload.patch : null;
    if (channel2 !== "local-db:messages:deleted" && channel2 !== "local-db:session:error-persisted" && !(channel2 === "local-db:sessions:patched" && patch && ("clearedAt" in patch || patch.status === "deleted" || patch.status === "archived"))) return;
    for (const [key3, entry] of this.entries) {
      if (entry.peer === peer && entry.session === payload.sessionId) this.delete(key3);
    }
  }
  delete(key3) {
    const entry = this.entries.get(key3);
    if (!entry) return;
    this.chars -= entry.chars;
    this.entries.delete(key3);
  }
  store(key3, entry) {
    this.delete(key3);
    if (entry.chars > MAX_PAGE_CHARS) return;
    this.entries.set(key3, entry);
    this.chars += entry.chars;
    while (this.entries.size > MAX_ENTRIES || this.chars > MAX_CHARS) {
      this.delete(this.entries.keys().next().value);
    }
  }
  /**
   * Prepare one read. `full` omits the base (the retry after a miss) but still opts in,
   * so the Host can name the fresh page.
   */
  prepare(peer, payload, full = false) {
    const session = payload.args?.[0];
    const options = payload.args?.[1];
    if (payload.channel !== CHANNEL || typeof session !== "string" || options != null && !messageRecord(options) || options?.before != null) {
      return { payload, decode: (value) => value };
    }
    const { messageBodies: _bodies, historyDelta: _delta, ...rest } = options ?? {};
    const key3 = JSON.stringify([peer, session, rest.lazyDetails === true]);
    const snapshot = full ? void 0 : this.entries.get(key3);
    const generation = this.generation;
    const args = [...payload.args];
    args[1] = {
      ...snapshot ? rest : options ?? {},
      historyDelta: { version: HISTORY_VIEW_DELTA_VERSION, ...snapshot ? { base: snapshot.token } : {} }
    };
    return {
      payload: { ...payload, args },
      decode: (value) => {
        if (!messageRecord(value) || !Array.isArray(value.items)) return value;
        const { historyDelta: rawDelta, ...page } = value;
        const delta = messageRecord(rawDelta) && rawDelta.version === HISTORY_VIEW_DELTA_VERSION ? rawDelta : null;
        const suffix = typeof delta?.revisionSuffix === "string" && delta.revisionSuffix ? delta.revisionSuffix : void 0;
        const kept = [];
        const items = [];
        for (const item of value.items) {
          if (!messageRecord(item) || item.type !== HISTORY_VIEW_DELTA_SAME) {
            kept.push(null);
            items.push(item);
            continue;
          }
          if (!delta?.base || !snapshot || delta.base !== snapshot.token) throw new HistoryViewDeltaMiss("unknown base");
          if (snapshot.suffixed !== !!suffix) throw new HistoryViewDeltaMiss("revision suffix changed shape");
          const from = item.from, count2 = item.count;
          if (!Number.isSafeInteger(from) || !Number.isSafeInteger(count2) || from < 0 || count2 < 1 || from + count2 > snapshot.items.length) throw new HistoryViewDeltaMiss("missing base item");
          for (const stored of snapshot.items.slice(from, from + count2)) {
            kept.push(stored);
            items.push(appendHistoryRevisionSuffix(JSON.parse(stored.json), suffix));
          }
        }
        const restored = { ...page, items };
        if (delta && typeof delta.token === "string" && delta.token.length <= MAX_TOKEN_CHARS && generation === this.generation) {
          const seen = /* @__PURE__ */ new Set();
          const stored = [];
          let chars = 0;
          try {
            items.forEach((item, index) => {
              const itemKey = messageRecord(item) && typeof item.key === "string" ? item.key : null;
              if (itemKey === null || seen.has(itemKey)) throw new HistoryViewDeltaMiss("page cannot be a base");
              seen.add(itemKey);
              const entry = kept[index] ?? { key: itemKey, json: JSON.stringify(stripHistoryRevisionSuffix(item, suffix)) };
              stored.push(entry);
              chars += entry.json.length;
            });
          } catch (error) {
            if (!isHistoryViewDeltaMiss(error)) throw error;
            this.delete(key3);
            return restored;
          }
          this.store(key3, { peer, session, token: delta.token, suffixed: !!suffix, items: stored, chars });
        }
        return restored;
      }
    };
  }
};

// ../cindy-source/packages/device-link/src/transport.ts
var DEVICE_LINK_CAPABILITY_RELIABLE_TRANSPORT = "reliable-transport-v1";
var DEVICE_LINK_CAPABILITY_TRANSPORT_TIMEOUT_CLOSE = "transport-timeout-close-v1";
var DEVICE_LINK_CAPABILITY_RELIABLE_LINK_CONFIRM = "reliable-link-confirm-v1";
var DEVICE_LINK_CAPABILITY_GITHUB_READ_V1 = "github-read-v1";
var DEVICE_LINK_TRANSPORT_ACK_CHANNEL = "__cindy/device-link/transport-ack";
var DEVICE_LINK_CAPABILITY_TRANSPORT_ACK_V2 = "transport-ack-v2";
var DEVICE_LINK_CAPABILITY_READ_DEADLINE_V1 = "read-deadline-v1";
var MAX_TRANSPORT_READ_DEADLINE_MS = 36e5;
var TRANSPORT_ACK_STREAM_PREFIX_CHARS = 12;
var TRANSPORT_DELAYED_ACK_MS = 200;
var TRANSPORT_DELAYED_ACK_MESSAGES = 2;
var TRANSPORT_DELAYED_ACK_BYTES = 32 * 1024;
var MAX_TRANSPORT_CHUNK_BYTES = 128 * 1024;
var MAX_TRANSPORT_SEGMENTS = 64;
var MAX_TRANSPORT_MESSAGE_BYTES = 4 * 1024 * 1024;
var MAX_TRANSPORT_REASSEMBLY_BYTES = 16 * 1024 * 1024;
var MAX_TRANSPORT_REASSEMBLIES = 16;
var MAX_TRANSPORT_SEQUENCE_WINDOW = 64;
var MAX_TRANSPORT_PENDING_MESSAGES = 64;
var MAX_TRANSPORT_PENDING_BYTES = 16 * 1024 * 1024;
var MAX_TRANSPORT_WEBSOCKET_BUFFERED_BYTES = 8 * 1024 * 1024;
var TRANSPORT_RETRY_INTERVAL_MS = 2e3;
var TRANSPORT_MAX_RETRY_ATTEMPTS = 5;
var TRANSPORT_RETRY_PASS_BUDGET = 8;
var TRANSPORT_PENDING_PUSH_MAX_AGE_MS = 5 * 6e4;
var TRANSPORT_ADAPTIVE_RETRY_MAX_MS = 1e4;
function updateDeliveryEstimate(estimate, bytes, elapsedMs) {
  if (bytes < 64 * 1024 || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return;
  const sample = bytes / elapsedMs;
  const previous = estimate.deliveryBytesPerMs;
  estimate.deliveryBytesPerMs = previous === void 0 ? sample : Math.min(sample, previous * 0.75 + sample * 0.25);
}
function updateRetransmitEstimate(estimate, sampleMs) {
  const sample = Math.min(TRANSPORT_ADAPTIVE_RETRY_MAX_MS, Math.max(0, sampleMs));
  if (estimate.srttMs === null) {
    estimate.srttMs = sample;
    estimate.rttVarMs = sample / 2;
    return;
  }
  estimate.rttVarMs = 0.75 * estimate.rttVarMs + 0.25 * Math.abs(estimate.srttMs - sample);
  estimate.srttMs = 0.875 * estimate.srttMs + 0.125 * sample;
}
function retransmitBaseMs(estimate, configuredMs) {
  if (estimate.srttMs === null) return configuredMs;
  const adaptive = Math.min(
    TRANSPORT_ADAPTIVE_RETRY_MAX_MS,
    estimate.srttMs + 4 * estimate.rttVarMs
  );
  return Math.max(configuredMs, adaptive);
}
function reliableRetryDelayMs(estimate, configuredMs, sizeIntervals, attempts, bytes = 0) {
  const backoff = Math.min(4, 2 ** Math.max(0, attempts - 1));
  const measuredDelivery = bytes >= 64 * 1024 && estimate.deliveryBytesPerMs ? bytes / estimate.deliveryBytesPerMs * 1.5 : 0;
  const delivery = Math.min(
    12e4,
    Math.max(configuredMs * sizeIntervals, measuredDelivery) * (bytes > 512 * 1024 ? backoff : 1)
  );
  return Math.max(delivery, retransmitBaseMs(estimate, configuredMs) * backoff);
}
var TRANSPORT_MARKER = "__cindyDeviceLinkTransport";
var TRANSPORT_SKIP_MARKER = "__cindyDeviceLinkTransportSkip";
var TRANSPORT_VERSION = 1;
function byteLength(text2) {
  let bytes = 0;
  for (let index = 0; index < text2.length; index += 1) {
    const codePoint = text2.codePointAt(index);
    if (codePoint > 65535) index += 1;
    bytes += codePoint <= 127 ? 1 : codePoint <= 2047 ? 2 : codePoint <= 65535 ? 3 : 4;
  }
  return bytes;
}
function splitUtf8(text2, maxBytes) {
  if (maxBytes <= 0) throw new Error("maxBytes must be positive");
  const chunks = [];
  let chunkStart = 0;
  let offset = 0;
  let chunkBytes = 0;
  for (const char of text2) {
    const codePoint = char.codePointAt(0);
    const charBytes = codePoint <= 127 ? 1 : codePoint <= 2047 ? 2 : codePoint <= 65535 ? 3 : 4;
    if (offset > chunkStart && chunkBytes + charBytes > maxBytes) {
      chunks.push(text2.slice(chunkStart, offset));
      chunkStart = offset;
      chunkBytes = 0;
    }
    if (charBytes > maxBytes) throw new Error("transport chunk size is smaller than one code point");
    offset += char.length;
    chunkBytes += charBytes;
  }
  if (offset > chunkStart || text2.length === 0) chunks.push(text2.slice(chunkStart, offset));
  return chunks;
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function makeTransportSkipPayload() {
  return { [TRANSPORT_SKIP_MARKER]: true };
}
function isTransportSkipPayload(payload) {
  return isRecord(payload) && payload[TRANSPORT_SKIP_MARKER] === true;
}
function encodeReliableFrames(env, streamId, seq, baseSeq = 1, deadlineMs) {
  if (!streamId || !Number.isSafeInteger(seq) || seq <= 0 || !Number.isSafeInteger(baseSeq) || baseSeq <= 0 || baseSeq > seq) {
    throw new Error("invalid transport stream metadata");
  }
  const validDeadlineMs = typeof deadlineMs === "number" && Number.isSafeInteger(deadlineMs) && deadlineMs > 0 && deadlineMs <= MAX_TRANSPORT_READ_DEADLINE_MS ? deadlineMs : void 0;
  const json = JSON.stringify(env.payload);
  if (typeof json !== "string") throw new Error("transport payload is not JSON serializable");
  const totalBytes = byteLength(json);
  if (totalBytes > MAX_TRANSPORT_MESSAGE_BYTES) {
    throw new Error(`transport payload exceeds ${MAX_TRANSPORT_MESSAGE_BYTES} bytes`);
  }
  const chunks = splitUtf8(json, MAX_TRANSPORT_CHUNK_BYTES);
  if (chunks.length > MAX_TRANSPORT_SEGMENTS) {
    throw new Error(`transport payload exceeds ${MAX_TRANSPORT_SEGMENTS} segments`);
  }
  return chunks.map((data, index) => {
    const meta = {
      version: TRANSPORT_VERSION,
      streamId,
      seq,
      ...baseSeq > 1 ? { baseSeq } : {},
      ...validDeadlineMs !== void 0 && index === 0 ? { deadlineMs: validDeadlineMs } : {},
      ...chunks.length > 1 ? { segment: { index, total: chunks.length, totalBytes } } : {}
    };
    return {
      ...env,
      payload: {
        [TRANSPORT_MARKER]: meta,
        data
      }
    };
  });
}
function parseTransportPayload(payload) {
  if (!isRecord(payload)) return null;
  const rawMeta = payload[TRANSPORT_MARKER];
  if (!isRecord(rawMeta) || rawMeta.version !== TRANSPORT_VERSION) return null;
  const streamId = rawMeta.streamId;
  const seq = rawMeta.seq;
  const baseSeq = rawMeta.baseSeq === void 0 ? 1 : rawMeta.baseSeq;
  if (typeof streamId !== "string" || streamId.length < 1 || streamId.length > 128 || typeof seq !== "number" || !Number.isSafeInteger(seq) || seq <= 0 || typeof baseSeq !== "number" || !Number.isSafeInteger(baseSeq) || baseSeq <= 0 || baseSeq > seq || typeof payload.data !== "string") {
    return null;
  }
  const deadlineMs = typeof rawMeta.deadlineMs === "number" && Number.isSafeInteger(rawMeta.deadlineMs) && rawMeta.deadlineMs > 0 && rawMeta.deadlineMs <= MAX_TRANSPORT_READ_DEADLINE_MS ? rawMeta.deadlineMs : void 0;
  const segment = rawMeta.segment;
  if (segment !== void 0) {
    if (!isRecord(segment)) return null;
    const index = segment.index;
    const total = segment.total;
    const totalBytes = segment.totalBytes;
    if (typeof index !== "number" || typeof total !== "number" || typeof totalBytes !== "number" || !Number.isSafeInteger(index) || !Number.isSafeInteger(total) || !Number.isSafeInteger(totalBytes) || index < 0 || total < 2 || index >= total || total > MAX_TRANSPORT_SEGMENTS || totalBytes < 0 || totalBytes > MAX_TRANSPORT_MESSAGE_BYTES || totalBytes <= MAX_TRANSPORT_CHUNK_BYTES || totalBytes > total * MAX_TRANSPORT_CHUNK_BYTES) {
      return null;
    }
    return {
      meta: {
        version: TRANSPORT_VERSION,
        streamId,
        seq,
        ...baseSeq > 1 ? { baseSeq } : {},
        ...deadlineMs !== void 0 ? { deadlineMs } : {},
        segment: {
          index,
          total,
          totalBytes
        }
      },
      data: payload.data
    };
  }
  return {
    meta: {
      version: TRANSPORT_VERSION,
      streamId,
      seq,
      ...baseSeq > 1 ? { baseSeq } : {},
      ...deadlineMs !== void 0 ? { deadlineMs } : {}
    },
    data: payload.data
  };
}
function decodeTransportJson(json, expectedBytes) {
  if (expectedBytes !== void 0 && byteLength(json) !== expectedBytes) {
    throw new Error("transport payload byte length mismatch");
  }
  return JSON.parse(json);
}
function makeTransportAck(dst, streamId, ackSeq, linkRequestId, compact = false, delayed = false) {
  return {
    v: PROTOCOL_VERSION,
    kind: "push",
    dst,
    payload: {
      channel: DEVICE_LINK_TRANSPORT_ACK_CHANNEL,
      payload: compact ? {
        s: streamId.slice(0, TRANSPORT_ACK_STREAM_PREFIX_CHARS),
        a: ackSeq,
        ...linkRequestId ? { l: linkRequestId.slice(0, TRANSPORT_ACK_STREAM_PREFIX_CHARS) } : {},
        ...delayed ? { d: 1 } : {}
      } : {
        streamId,
        ackSeq,
        ...linkRequestId ? { linkRequestId } : {},
        // 只有声明了 transport-ack-v2 的对端会收到被延后的 ACK，旧端看不到这个字段。
        ...delayed ? { delayed: true } : {}
      }
    }
  };
}
function parseTransportAck(env) {
  if (env.kind !== "push" || !isRecord(env.payload)) return null;
  if (env.payload.channel !== DEVICE_LINK_TRANSPORT_ACK_CHANNEL) return null;
  const payload = env.payload.payload;
  if (isRecord(payload) && payload.streamId === void 0 && typeof payload.s === "string") {
    const prefix = payload.s;
    const seq = payload.a;
    const link = payload.l;
    if (prefix.length < 8 || prefix.length > 128 || typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) return null;
    if (link !== void 0 && (typeof link !== "string" || link.length < 8 || link.length > 128)) return null;
    return {
      streamId: prefix,
      ackSeq: seq,
      streamPrefix: true,
      ...link !== void 0 ? { linkRequestId: link } : {},
      ...payload.d === 1 ? { delayed: true } : {}
    };
  }
  const streamId = isRecord(payload) ? payload.streamId : void 0;
  const ackSeq = isRecord(payload) ? payload.ackSeq : void 0;
  const linkRequestId = isRecord(payload) ? payload.linkRequestId : void 0;
  if (typeof streamId !== "string" || typeof ackSeq !== "number" || !Number.isSafeInteger(ackSeq) || ackSeq < 0 || linkRequestId !== void 0 && (typeof linkRequestId !== "string" || linkRequestId.length < 1 || linkRequestId.length > 256)) {
    return null;
  }
  return {
    ...isRecord(payload) && payload.delayed === true ? { delayed: true } : {},
    streamId,
    ackSeq,
    ...typeof linkRequestId === "string" ? { linkRequestId } : {}
  };
}

// ../cindy-source/packages/device-link/src/invokeDelta.ts
var INVOKE_DELTA_CHANNELS = /* @__PURE__ */ new Set(["local-db:sessions:list"]);
function isInvokeDeltaChannel(channel2) {
  return typeof channel2 === "string" && INVOKE_DELTA_CHANNELS.has(channel2);
}
var MAX_DELTA_RATIO = 0.5;
var MAX_DEPTH = 2;
var isPlainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
function samePlainKeys(a, b) {
  const left = Object.keys(a);
  const right = Object.keys(b);
  return left.length === right.length && left.every((key3, index) => key3 === right[index]);
}
function diff(base, next, depth) {
  if (depth < MAX_DEPTH && Array.isArray(base) && Array.isArray(next)) {
    const byText = /* @__PURE__ */ new Map();
    base.forEach((element, index) => {
      const text2 = JSON.stringify(element);
      if (!byText.has(text2)) byText.set(text2, index);
    });
    let reused = 0;
    let inPlace = base.length === next.length;
    const a = next.map((element, position) => {
      const index = byText.get(JSON.stringify(element));
      if (index === void 0) {
        inPlace = false;
        return [element];
      }
      reused += 1;
      if (index !== position) inPlace = false;
      return index;
    });
    if (inPlace) return void 0;
    return reused > 0 ? { a } : { s: next };
  }
  if (depth < MAX_DEPTH && isPlainObject(base) && isPlainObject(next) && samePlainKeys(base, next)) {
    const o = {};
    let changed = false;
    for (const key3 of Object.keys(next)) {
      const child = diff(base[key3], next[key3], depth + 1);
      if (child) {
        o[key3] = child;
        changed = true;
      }
    }
    return changed ? { o } : void 0;
  }
  return JSON.stringify(base) === JSON.stringify(next) ? void 0 : { s: next };
}
function apply(base, patch, depth, budget) {
  if (patch === void 0) return base;
  if (!isPlainObject(patch)) throw new Error("invalid delta patch");
  if ("s" in patch) return patch.s;
  if (depth >= MAX_DEPTH) throw new Error("delta patch too deep");
  if ("a" in patch) {
    if (!Array.isArray(base) || !Array.isArray(patch.a)) throw new Error("invalid array delta");
    const lengths = /* @__PURE__ */ new Map();
    return patch.a.map((entry) => {
      if (typeof entry === "number") {
        if (!Number.isInteger(entry) || entry < 0 || entry >= base.length) throw new Error("invalid array delta index");
        let length = lengths.get(entry);
        if (length === void 0) {
          length = JSON.stringify(base[entry])?.length ?? 4;
          lengths.set(entry, length);
        }
        budget.left -= length;
        if (budget.left < 0) throw new Error("delta result too large");
        return base[entry];
      }
      if (!Array.isArray(entry) || entry.length !== 1) throw new Error("invalid array delta element");
      return entry[0];
    });
  }
  if ("o" in patch) {
    if (!isPlainObject(base) || !isPlainObject(patch.o)) throw new Error("invalid object delta");
    for (const key3 of Object.keys(patch.o)) {
      if (!Object.prototype.hasOwnProperty.call(base, key3)) throw new Error("invalid object delta key");
    }
    const result = {};
    for (const key3 of Object.keys(base)) {
      const child = Object.prototype.hasOwnProperty.call(patch.o, key3) ? patch.o[key3] : void 0;
      result[key3] = apply(base[key3], child, depth + 1, budget);
    }
    return result;
  }
  throw new Error("invalid delta patch");
}
var SAMPLE_POINTS = 8192;
function sampleInvokeResultText(text2) {
  const step = Math.max(1, Math.floor(text2.length / SAMPLE_POINTS));
  let hash = (2166136261 ^ text2.length) >>> 0;
  for (let index = 0; index < text2.length; index += step) hash = Math.imul(hash ^ text2.charCodeAt(index), 16777619);
  return Math.imul(hash ^ text2.charCodeAt(text2.length - 1), 16777619) >>> 0;
}
function applyInvokeResultPatchValue(baseText, patch, maxChars) {
  const value = apply(JSON.parse(baseText), patch, 0, { left: maxChars });
  const text2 = JSON.stringify(value);
  if (typeof text2 !== "string" || text2.length > maxChars) throw new Error("delta result too large");
  return { value, text: text2 };
}
function applyInvokeResultPatch(baseText, patch, maxChars) {
  return applyInvokeResultPatchValue(baseText, patch, maxChars).text;
}
function computeInvokeResultPatch(baseText, nextText, maxChars) {
  let base;
  let next;
  try {
    base = JSON.parse(baseText);
    next = JSON.parse(nextText);
  } catch {
    return null;
  }
  const patch = diff(base, next, 0);
  if (!patch || "s" in patch) return null;
  if (JSON.stringify(patch).length > nextText.length * MAX_DELTA_RATIO) return null;
  try {
    if (applyInvokeResultPatch(baseText, patch, maxChars) !== nextText) return null;
  } catch {
    return null;
  }
  return patch;
}
var MAX_BASE_ENTRIES = 32;
var MAX_BASE_ENTRIES_PER_PEER = 4;
var MAX_BASE_CHARS = 4 * 1024 * 1024;
var MAX_BASE_CHARS_PER_PEER = MAX_BASE_CHARS / 2;
function slotCharCount(slot) {
  let total = slot.latest.text.length;
  if (slot.confirmed && slot.confirmed.tag !== slot.latest.tag) {
    total += slot.confirmed.text.length;
  }
  if (slot.previous && slot.previous.tag !== slot.latest.tag && slot.previous.tag !== slot.confirmed?.tag) {
    total += slot.previous.text.length;
  }
  return total;
}
var InvokeDeltaBases = class {
  entries = /* @__PURE__ */ new Map();
  chars = 0;
  get(src, requestKey, expectedTag) {
    const slot = this.entries.get(`${src}\0${requestKey}`);
    if (!slot) return void 0;
    if (expectedTag === void 0) return slot.latest;
    if (slot.latest.tag === expectedTag) return slot.latest;
    if (slot.confirmed?.tag === expectedTag) return slot.confirmed;
    if (slot.previous?.tag === expectedTag) return slot.previous;
    return void 0;
  }
  remember(src, requestKey, tag, text2, matchedClientTag) {
    const key3 = `${src}\0${requestKey}`;
    const existing = this.entries.get(key3);
    if (existing) {
      this.chars -= slotCharCount(existing);
      this.entries.delete(key3);
    }
    if (text2.length > MAX_BASE_CHARS_PER_PEER) return;
    const latest = { tag, text: text2 };
    let confirmed;
    if (matchedClientTag !== void 0 && matchedClientTag !== tag && existing) {
      if (existing.latest.tag === matchedClientTag) confirmed = existing.latest;
      else if (existing.confirmed?.tag === matchedClientTag) confirmed = existing.confirmed;
      else if (existing.previous?.tag === matchedClientTag) confirmed = existing.previous;
    }
    let previous = existing && existing.latest.tag !== tag && existing.latest.tag !== confirmed?.tag ? existing.latest : existing?.previous && existing.previous.tag !== tag && existing.previous.tag !== confirmed?.tag ? existing.previous : void 0;
    let slot = {
      ...confirmed ? { confirmed } : {},
      ...previous ? { previous } : {},
      latest
    };
    if (slotCharCount(slot) > MAX_BASE_CHARS_PER_PEER && previous) {
      previous = void 0;
      slot = { ...confirmed ? { confirmed } : {}, latest };
    }
    if (slotCharCount(slot) > MAX_BASE_CHARS_PER_PEER && confirmed) {
      confirmed = void 0;
      slot = { latest };
    }
    this.entries.set(key3, slot);
    this.chars += slotCharCount(slot);
    const prefix = `${src}\0`;
    const own = [...this.entries].filter(([entry]) => entry.startsWith(prefix));
    let ownChars = own.reduce((sum, [, entry]) => sum + slotCharCount(entry), 0);
    for (let i = 0; i < own.length - 1 && (own.length - i > MAX_BASE_ENTRIES_PER_PEER || ownChars > MAX_BASE_CHARS_PER_PEER); i++) {
      ownChars -= slotCharCount(own[i][1]);
      this.delete(own[i][0]);
    }
    while (this.entries.size > MAX_BASE_ENTRIES || this.chars > MAX_BASE_CHARS) {
      this.delete(this.entries.keys().next().value);
    }
  }
  delete(key3) {
    const entry = this.entries.get(key3);
    if (!entry) return;
    this.chars -= slotCharCount(entry);
    this.entries.delete(key3);
  }
  /** 控制端被撤销、踢出或本机关闭远控时，立即释放它的基准；普通断线保留。 */
  forgetPeer(src) {
    const prefix = `${src}\0`;
    for (const key3 of [...this.entries.keys()]) if (key3.startsWith(prefix)) this.delete(key3);
  }
  clear() {
    this.entries.clear();
    this.chars = 0;
  }
};

// ../cindy-source/packages/device-link/src/invokeTransfer.ts
var MAX_UNVERIFIED_DELTAS = 8;
var INVOKE_TRANSFER_MIN_CHARS = 4 * 1024;
var INVOKE_TRANSFER_MIN_GZIP_BYTES = 1024;
var INVOKE_TRANSFER_GZIP_WRAPPER_BYTES = 48;
var INVOKE_DELTA_GZIP_WRAPPER_BYTES = 16;
var INVOKE_TRANSFER_MAX_CHARS = 4 * 1024 * 1024;
var MAX_TAG_CHARS = 128;
var MAX_RETIRED_REQUEST_IDS = 8;
var MAX_RETIRED_PEERS = 64;
var MAX_CACHE_KEY_CHARS = 4 * 1024;
var MAX_CACHE_ENTRIES = 32;
var MAX_CACHE_CHARS = INVOKE_TRANSFER_MAX_CHARS;
var MAX_INBOUND_OPTIONS = 512;
function parseInvokeTransferOptions(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value;
  const options = {};
  if (raw.gzip === 1) options.gzip = 1;
  if (typeof raw.ifNoneMatch === "string" && raw.ifNoneMatch.length > 0 && raw.ifNoneMatch.length <= MAX_TAG_CHARS) {
    options.ifNoneMatch = raw.ifNoneMatch;
  }
  if (raw.delta === 1) options.delta = 1;
  if (Array.isArray(raw.retired)) {
    const retired = [];
    const seen = /* @__PURE__ */ new Set();
    for (const item of raw.retired) {
      if (typeof item !== "string" || item.length === 0 || item.length > MAX_TAG_CHARS || seen.has(item)) continue;
      seen.add(item);
      retired.push(item);
      if (retired.length >= MAX_RETIRED_REQUEST_IDS) break;
    }
    if (retired.length > 0) options.retired = retired;
  }
  return options.gzip || options.ifNoneMatch || options.delta || options.retired ? options : null;
}
var RetiredInvokeTracker = class {
  peers = /* @__PURE__ */ new Map();
  note(dst, requestId) {
    if (!dst || !requestId || requestId.length > MAX_TAG_CHARS) return;
    let list2 = this.peers.get(dst);
    if (!list2) {
      list2 = [];
      this.peers.set(dst, list2);
      if (this.peers.size > MAX_RETIRED_PEERS) {
        this.peers.delete(this.peers.keys().next().value);
      }
    } else {
      this.peers.delete(dst);
      this.peers.set(dst, list2);
    }
    const existing = list2.indexOf(requestId);
    if (existing >= 0) list2.splice(existing, 1);
    list2.push(requestId);
    while (list2.length > MAX_RETIRED_REQUEST_IDS) list2.shift();
  }
  peek(dst) {
    const list2 = this.peers.get(dst);
    return list2 && list2.length > 0 ? [...list2] : void 0;
  }
  acknowledge(dst, ids) {
    const list2 = this.peers.get(dst);
    if (!list2 || ids.length === 0) return;
    const acked = new Set(ids);
    const remaining = list2.filter((id2) => !acked.has(id2));
    if (remaining.length === 0) this.peers.delete(dst);
    else this.peers.set(dst, remaining);
  }
  clear(dst) {
    if (dst !== void 0) this.peers.delete(dst);
    else this.peers.clear();
  }
};
function encodeInvokeResultTransfer(options, payload, codec, deltaContext) {
  if (!payload.ok || payload.transfer) return payload;
  let text2;
  try {
    text2 = JSON.stringify(payload.result);
  } catch {
    return payload;
  }
  if (text2 === void 0 || text2.length > INVOKE_TRANSFER_MAX_CHARS) return payload;
  const taggable = text2.length >= INVOKE_TRANSFER_MIN_CHARS;
  const bytes = options.gzip === 1 ? byteLength(text2) : 0;
  const compressible = options.gzip === 1 && bytes >= INVOKE_TRANSFER_MIN_GZIP_BYTES;
  if (!taggable && !compressible) return payload;
  const tag = taggable ? codec.contentTag?.(text2) : void 0;
  const requestKey = options.requestKey;
  const delta = deltaContext && requestKey && tag !== void 0 ? { ...deltaContext, requestKey } : void 0;
  if (tag !== void 0 && options.ifNoneMatch === tag) {
    delta?.bases.remember(delta.src, delta.requestKey, tag, text2, tag);
    return { ok: true, result: null, transfer: { tag, notModified: true } };
  }
  if (delta && tag !== void 0) {
    const base = options.ifNoneMatch ? delta.bases.get(delta.src, delta.requestKey, options.ifNoneMatch) : void 0;
    delta.bases.remember(delta.src, delta.requestKey, tag, text2, base ? options.ifNoneMatch : void 0);
    const patch = base?.tag === options.ifNoneMatch && base ? computeInvokeResultPatch(base.text, text2, INVOKE_TRANSFER_MAX_CHARS) : null;
    if (patch) {
      return { ok: true, result: null, transfer: { tag, delta: encodeDelta(options, base.tag, text2, patch, codec) } };
    }
  }
  const gzipBase64 = compressible ? gzipWhenSmaller(text2, bytes, INVOKE_TRANSFER_GZIP_WRAPPER_BYTES, codec) : void 0;
  if (gzipBase64 !== void 0) {
    return { ok: true, result: null, transfer: { ...tag ? { tag } : {}, gzipBase64 } };
  }
  return tag ? { ...payload, transfer: { tag } } : payload;
}
function gzipWhenSmaller(text2, bytes, wrapperBytes, codec) {
  if (bytes < INVOKE_TRANSFER_MIN_GZIP_BYTES || !codec.gzipBase64) return void 0;
  const gzipBase64 = codec.gzipBase64(text2);
  return gzipBase64.length + wrapperBytes < bytes * 0.9 ? gzipBase64 : void 0;
}
function encodeDelta(options, base, text2, patch, codec) {
  const check = { base, length: text2.length, sample: sampleInvokeResultText(text2) };
  const patchText = JSON.stringify(patch);
  const patchBytes = options.gzip === 1 ? byteLength(patchText) : 0;
  const gzipBase64 = gzipWhenSmaller(patchText, patchBytes, INVOKE_DELTA_GZIP_WRAPPER_BYTES, codec);
  return gzipBase64 !== void 0 ? { ...check, gzipBase64 } : { ...check, patch };
}
var InboundInvokeTransferOptions = class {
  options = /* @__PURE__ */ new Map();
  record(src, requestId, payload) {
    const invoke = payload;
    const parsed = parseInvokeTransferOptions(invoke?.transfer);
    if (!parsed) return;
    const transfer = parsed;
    if (parsed.delta && isInvokeDeltaChannel(invoke?.channel)) {
      const requestKey = invokeRequestKey(invoke);
      if (requestKey) transfer.requestKey = requestKey;
    }
    const key3 = `${src}\0${requestId}`;
    this.options.delete(key3);
    this.options.set(key3, transfer);
    while (this.options.size > MAX_INBOUND_OPTIONS) {
      this.options.delete(this.options.keys().next().value);
    }
  }
  get(src, requestId) {
    return this.options.get(`${src}\0${requestId}`);
  }
  clear() {
    this.options.clear();
  }
};
function decodeClock() {
  return globalThis.performance?.now?.() ?? Date.now();
}
var InvokeResultCache = class {
  constructor(codec) {
    this.codec = codec;
  }
  codec;
  entries = /* @__PURE__ */ new Map();
  chars = 0;
  /** Bumped by clear(): a decode that finishes after it must not put its result back. */
  epoch = 0;
  prepare(dst, payload, noResultCache = false) {
    const key3 = noResultCache ? null : cacheKey(dst, payload);
    const epoch = this.epoch;
    const cached = key3 ? this.entries.get(key3) : void 0;
    const transfer = {};
    if (this.codec?.gunzipBase64) transfer.gzip = 1;
    if (cached && (cached.unverified ?? 0) < MAX_UNVERIFIED_DELTAS) transfer.ifNoneMatch = cached.tag;
    if (key3 && transfer.gzip && isInvokeDeltaChannel(payload.channel)) transfer.delta = 1;
    const prepared = transfer.gzip || transfer.ifNoneMatch || transfer.delta ? { ...payload, transfer } : payload;
    const state = { deltaFailed: false };
    return {
      payload: prepared,
      decode: (result, observe) => this.decode(key3, epoch, cached, result, observe, state),
      retryWithoutBase: () => state.deltaFailed
    };
  }
  clear() {
    this.entries.clear();
    this.chars = 0;
    this.epoch += 1;
  }
  /** 保留已有条目，但停止前在途的解码不再写回（停连保留缓存时用）。 */
  fence() {
    this.epoch += 1;
  }
  decode(key3, epoch, cached, result, observe, state) {
    if (!result.ok || !result.transfer) return result;
    const transfer = result.transfer;
    const failed = (err) => ({
      ok: false,
      error: {
        code: "IPC_ERROR",
        message: `[INTERNAL] invalid invoke result transfer: ${err instanceof Error ? err.message : String(err)}`
      }
    });
    const startedAt = decodeClock();
    const parsed = (text3) => {
      const inflatedAt = decodeClock();
      let value;
      try {
        value = JSON.parse(text3);
      } catch (err) {
        return failed(err);
      }
      try {
        observe?.({ inflateMs: inflatedAt - startedAt, parseMs: decodeClock() - inflatedAt });
      } catch {
      }
      return this.finishDecode(key3, epoch, transfer, text3, value);
    };
    if (transfer.notModified) {
      if (!cached || cached.tag !== transfer.tag) return failed(new Error("unexpected notModified"));
      return this.finishDecodeParsed(parsed(cached.text), key3, cached.unverified);
    }
    if (transfer.delta) {
      return this.decodeDelta(key3, cached, transfer, (text3, value, inflatedAt) => {
        try {
          observe?.({ inflateMs: inflatedAt - startedAt, parseMs: decodeClock() - inflatedAt });
        } catch {
        }
        const unverified = this.codec?.contentTag ? 0 : (cached?.unverified ?? 0) + 1;
        return this.finishDecode(key3, epoch, transfer, text3, value, unverified);
      }, state);
    }
    if (typeof transfer.gzipBase64 === "string") {
      if (this.codec?.gunzipBase64Async) {
        return this.codec.gunzipBase64Async(transfer.gzipBase64, INVOKE_TRANSFER_MAX_CHARS).then(parsed, failed);
      }
      if (!this.codec?.gunzipBase64) return failed(new Error("unexpected gzip result"));
      let text3;
      try {
        text3 = this.codec.gunzipBase64(transfer.gzipBase64, INVOKE_TRANSFER_MAX_CHARS);
      } catch (err) {
        return failed(err);
      }
      return parsed(text3);
    }
    let text2;
    try {
      text2 = JSON.stringify(result.result);
    } catch (err) {
      return failed(err);
    }
    return this.finishDecode(key3, epoch, transfer, text2, result.result, this.codec?.contentTag ? 0 : 1);
  }
  /** notModified 沿用基准的校验状态（finishDecode 会按 transfer.tag 重新记一次）。 */
  finishDecodeParsed(result, key3, unverified) {
    if (result.ok && key3 && unverified) {
      const entry = this.entries.get(key3);
      if (entry) entry.unverified = unverified;
    }
    return result;
  }
  /**
   * 增量只能从发请求时固定的那份基准还原。任何失败都丢掉该基准并标记可重试：
   * 调用方（DeviceLinkClient）对同一只读请求不带基准重发一次，拿全文。
   */
  decodeDelta(key3, cached, transfer, finish, state) {
    const delta = transfer.delta;
    const failed = (err) => {
      if (key3 && this.entries.get(key3) === cached) this.forget(key3);
      if (state) state.deltaFailed = true;
      return {
        ok: false,
        error: {
          code: "IPC_ERROR",
          message: `[INTERNAL] invalid invoke result delta: ${err instanceof Error ? err.message : String(err)}`
        }
      };
    };
    const rebuild = (patch, inflatedAt = decodeClock()) => {
      try {
        if (!cached || cached.tag !== delta.base) throw new Error("unexpected delta base");
        const { text: text2, value } = applyInvokeResultPatchValue(cached.text, patch, INVOKE_TRANSFER_MAX_CHARS);
        if (text2.length !== delta.length) throw new Error("delta length mismatch");
        if (sampleInvokeResultText(text2) !== delta.sample) throw new Error("delta sample mismatch");
        if (this.codec?.contentTag && this.codec.contentTag(text2) !== transfer.tag) throw new Error("delta tag mismatch");
        return finish(text2, value, inflatedAt);
      } catch (err) {
        return failed(err);
      }
    };
    if (typeof delta.gzipBase64 === "string") {
      const parsePatch = (text3) => {
        const inflatedAt = decodeClock();
        try {
          return rebuild(JSON.parse(text3), inflatedAt);
        } catch (err) {
          return failed(err);
        }
      };
      if (this.codec?.gunzipBase64Async) {
        return this.codec.gunzipBase64Async(delta.gzipBase64, INVOKE_TRANSFER_MAX_CHARS).then(parsePatch, failed);
      }
      if (!this.codec?.gunzipBase64) return failed(new Error("unexpected gzip delta"));
      let text2;
      try {
        text2 = this.codec.gunzipBase64(delta.gzipBase64, INVOKE_TRANSFER_MAX_CHARS);
      } catch (err) {
        return failed(err);
      }
      return parsePatch(text2);
    }
    return rebuild(delta.patch);
  }
  forget(key3) {
    const entry = this.entries.get(key3);
    if (!entry) return;
    this.chars -= entry.text.length;
    this.entries.delete(key3);
  }
  finishDecode(key3, epoch, transfer, text2, value, unverified = 0) {
    if (key3 && epoch === this.epoch) {
      if (typeof transfer.tag === "string" && transfer.tag.length <= MAX_TAG_CHARS) {
        this.remember(key3, { tag: transfer.tag, text: text2, ...unverified ? { unverified } : {} });
      } else {
        this.forget(key3);
      }
    }
    return { ok: true, result: value };
  }
  remember(key3, entry) {
    const previous = this.entries.get(key3);
    if (previous) {
      this.chars -= previous.text.length;
      this.entries.delete(key3);
    }
    if (entry.text.length > MAX_CACHE_CHARS) return;
    this.entries.set(key3, entry);
    this.chars += entry.text.length;
    while (this.entries.size > MAX_CACHE_ENTRIES || this.chars > MAX_CACHE_CHARS) {
      const [oldestKey, oldest] = this.entries.entries().next().value;
      this.chars -= oldest.text.length;
      this.entries.delete(oldestKey);
    }
  }
};
function invokeRequestKey(payload) {
  if (payload.channel === "local-db:sessions:list") {
    const normalized = normalizeRemoteListingArgsKey(payload.channel, payload.args, {
      preserveWireEncodingFlags: true
    });
    if (normalized) return normalized.key.length <= MAX_CACHE_KEY_CHARS ? normalized.key : null;
  }
  let args;
  try {
    args = JSON.stringify(payload.args ?? []);
  } catch {
    return null;
  }
  const key3 = `${payload.channel}\0${args}`;
  return key3.length <= MAX_CACHE_KEY_CHARS ? key3 : null;
}
function cacheKey(dst, payload) {
  const request = invokeRequestKey(payload);
  const key3 = request ? `${dst}\0${request}` : null;
  return key3 && key3.length <= MAX_CACHE_KEY_CHARS ? key3 : null;
}

// ../cindy-source/packages/device-link/src/pushTransferDictionary.ts
var FRAGMENTS = [
  // 低频：其它 Agent 与投影标记。
  '"source":"pi"',
  '"source":"codex"',
  '"agentKind":"codex"',
  '"agentKind":"pi"',
  '"remoteContentTruncated":true',
  '"mobileToolResultProjected":true',
  "\\n[remote content truncated]",
  '"outputOmitted":true',
  '"inputSummary":"',
  '"processMedia":[',
  // 任务列表与状态推送。
  '{"sessionId":"","patch":{"title":"","status":"archived"}}',
  '{"sessionId":"","activity":{"status":"idle","isRunning":false,"updatedAt":,"unread":false,"title":"","lastMessagePreview":""}}',
  '{"sessionId":"","status":"idle"}',
  '{"sessionId":"","status":"running"}',
  '{"sessionId":""}',
  // 轮次收尾与用量。
  '{"type":"done","data":{"type":"result","subtype":"success","is_error":false,"duration_ms":,"num_turns":,"result":"","stop_reason":"end_turn","total_cost_usd":,"usage":{"input_tokens":,"output_tokens":,"cache_read_input_tokens":,"cache_creation_input_tokens":},"modelUsage":{},"requestUsage":{},"usageSegments":[],"usageSegmentsComplete":true},"source":"claude-code"}',
  '{"type":"status","data":{"status":"Done","tokenUsage":,"contextTokens":,"contextWindow":,"outputTokens":,"durationMs":,"tokenSpeed":,"generationReliable":false,"generationActive":false,"requestUsage":{"epoch":,"models":[{"model":"claude-","inputTokens":,"outputTokens":,"cacheReadTokens":,"cacheCreateTokens":}]},"isRunning":false},"source":"claude-code"}',
  '{"type":"usage","data":{"inputTokens":,"outputTokens":,"cacheReadTokens":,"cacheCreationTokens":,"contextTokens":,"contextWindow":}}',
  // 消息行（local-db:messages:created）。
  '{"sessionId":"","message":{"id":"","rowid":,"clientId":"","sessionId":"","role":"tool_result","content":"","toolUseId":"toolu_","agentMeta":{"uuid":"","sdkSessionId":"","model":"claude-","requestId":"req_"},"agentKind":"cc","createdAt":"2026-"}}',
  '"role":"user"',
  '"role":"thinking"',
  '"role":"tool_use","content":{"toolName":"","input":{}}',
  '"role":"assistant"',
  // 工具事件。
  '{"type":"tool_result_full","data":{"toolUseId":"toolu_","fullText":""}}',
  '{"type":"tool_result","data":{"summary":"","toolUseIds":["toolu_"]}}',
  '{"type":"tool_result","data":{"toolUseId":"toolu_","content":"","isError":false},"source":"claude-code"}',
  '"toolName":"TodoWrite","input":{"todos":[{"content":"","status":"pending","activeForm":""}]}',
  '"toolName":"Write","input":{"file_path":"","content":""}',
  '"toolName":"Edit","input":{"file_path":"","old_string":"","new_string":"","replace_all":false}',
  '"toolName":"Grep","input":{"pattern":"","path":"","output_mode":"content","-n":true}',
  '"toolName":"Read","input":{"file_path":""}',
  '{"type":"tool_use","data":{"toolUseId":"toolu_","toolName":"Bash","input":{"command":"","description":""}},"source":"claude-code"}',
  // 思考与正文增量（最常见，放在最后）。
  '{"type":"status","data":{"status":"Generating...","isRunning":true},"source":"claude-code"}',
  '{"type":"thinking","data":{"stage":"start","blockId":"thinking-","startedAt":}',
  '{"type":"thinking","data":{"stage":"final","blockId":"thinking-","text":"","durationMs":}',
  '{"type":"thinking","data":{"stage":"delta","blockId":"thinking-","text":""},"source":"claude-code"',
  '{"type":"text","data":{"text":"","isFinal":true},"source":"claude-code"',
  '{"sessionId":"","events":[{"sessionId":"","event":{"type":"text","data":{"text":"","isFinal":false},"source":"claude-code","agentMeta":{"uuid":"","sdkSessionId":"","model":"claude-","requestId":"req_"},"turnOrigin":{"kind":"user"},"turnAttemptToken":},"persistId":""}]}'
];
var PUSH_TRANSFER_DICTIONARY_V1 = FRAGMENTS.join("");
if (!/^[\x20-\x7e]*$/.test(PUSH_TRANSFER_DICTIONARY_V1)) {
  throw new Error("PUSH_TRANSFER_DICTIONARY_V1 must be printable ASCII");
}

// ../cindy-source/packages/device-link/src/pushTransfer.ts
var DEVICE_LINK_CAPABILITY_PUSH_DEFLATE_V1 = "push-deflate-v1";
var PUSH_TRANSFER_DICTIONARIES = [
  { id: 1, capability: DEVICE_LINK_CAPABILITY_PUSH_DEFLATE_V1, dictionary: PUSH_TRANSFER_DICTIONARY_V1 }
];
function pushDeflateCapabilities() {
  return PUSH_TRANSFER_DICTIONARIES.map((entry) => entry.capability);
}
function acceptedPushDeflateDictionaries(capabilities) {
  return PUSH_TRANSFER_DICTIONARIES.filter((entry) => capabilities.includes(entry.capability)).map((entry) => entry.id);
}
function dictionaryById(id2) {
  return PUSH_TRANSFER_DICTIONARIES.find((entry) => entry.id === id2)?.dictionary;
}
var PUSH_TRANSFER_MIN_BYTES = 256;
var PUSH_TRANSFER_MAX_BYTES = 512 * 1024;
var PUSH_TRANSFER_MAX_CHARS = PUSH_TRANSFER_MAX_BYTES;
function encodePushTransfer(push, codec, dict) {
  if (push.channel === DL_VOICE_CALL_EVENT_CHANNEL && push.payload && typeof push.payload === "object" && push.payload.event?.type === "realtime-audio-chunk") {
    return push;
  }
  const dictionary = dictionaryById(dict);
  if (!dictionary || !codec.deflateRawBase64 || push.payload === null || push.payload === void 0) return push;
  let text2;
  try {
    text2 = JSON.stringify(push.payload);
  } catch {
    return push;
  }
  if (text2 === void 0 || text2.length > PUSH_TRANSFER_MAX_BYTES) return push;
  const bytes = byteLength(text2);
  if (bytes < PUSH_TRANSFER_MIN_BYTES || bytes > PUSH_TRANSFER_MAX_BYTES) return push;
  const deflateBase64 = codec.deflateRawBase64(text2, dictionary);
  const wrapper = ENCODED_WRAPPER_BYTES + (dict !== 1 ? ENCODED_DICT_FIELD_BYTES : 0);
  if (deflateBase64.length + wrapper >= byteLength(JSON.stringify(text2)) * 0.9) return push;
  return {
    channel: push.channel,
    payload: null,
    transfer: { deflateBase64, ...dict !== 1 ? { dict } : {} },
    ...push.ownerStamp ? { ownerStamp: push.ownerStamp } : {}
  };
}
function encodedPushDictionary(push) {
  const dict = push.transfer.dict;
  if (dict === void 0) return 1;
  return typeof dict === "number" && Number.isSafeInteger(dict) && dict > 0 ? dict : -1;
}
var ENCODED_WRAPPER_BYTES = 48;
var ENCODED_DICT_FIELD_BYTES = 14;
function isEncodedPushPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const push = value;
  if (push.payload !== null || typeof push.channel !== "string") return false;
  const transfer = push.transfer;
  return !!transfer && typeof transfer === "object" && !Array.isArray(transfer) && typeof transfer.deflateBase64 === "string";
}
function decodePushTransfer(push, codec) {
  if (!codec?.inflateRawBase64) return { ok: false, reason: "no deflate decoder" };
  const dictionary = dictionaryById(encodedPushDictionary(push));
  if (!dictionary) return { ok: false, reason: `unknown dictionary ${String(push.transfer.dict)}` };
  let payload;
  try {
    payload = JSON.parse(codec.inflateRawBase64(push.transfer.deflateBase64, PUSH_TRANSFER_MAX_CHARS, dictionary));
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
  return {
    ok: true,
    push: {
      channel: push.channel,
      payload,
      ...push.ownerStamp ? { ownerStamp: push.ownerStamp } : {}
    }
  };
}

// ../cindy-source/packages/device-link/src/sharedTaskEnvelope.ts
function peerKey(task, endpoint3, device) {
  const id2 = sharedTaskDeviceId(device);
  return endpoint3.role === "host" ? sharedTaskHostPeer(task, id2) : sharedTaskGuestPeer(task, endpoint3.memberId, id2);
}
function encodeSharedTaskEnvelope(env, supportsScope) {
  const peer = parseSharedTaskPeer(env.dst);
  if (!peer) {
    if (env.sharedTask !== void 0) throw new DeviceLinkError("BAD_REQUEST", "shared scope requires a scoped local peer");
    if (env.dst !== void 0) sharedTaskDeviceId(env.dst);
    return env;
  }
  if (!supportsScope) throw new DeviceLinkError("VERSION_MISMATCH", "shared task routing requires " + SHARED_TASK_RELAY_CAPABILITY);
  if (!ROUTED_KINDS.has(env.kind)) throw new DeviceLinkError("BAD_REQUEST", "invalid shared task frame kind");
  const { src: _src, sharedTask: _scope, ...frame } = env;
  return { ...frame, dst: peer.deviceId, sharedTask: {
    sharedTaskId: peer.sharedTaskId,
    target: peer.role === "host" ? { role: "host" } : { role: "guest", memberId: peer.memberId }
  } };
}
function decodeSharedTaskEnvelope(env, supportsScope) {
  try {
    if (env.sharedTask === void 0) {
      if (env.src !== void 0) sharedTaskDeviceId(env.src);
      if (env.dst !== void 0) sharedTaskDeviceId(env.dst);
      if (env.kind === "relay-error") {
        const dst = env.payload?.dst;
        if (dst !== void 0) sharedTaskDeviceId(dst);
      }
      return env;
    }
    if (!supportsScope || !ROUTED_KINDS.has(env.kind) && env.kind !== "relay-error") return null;
    const scope = parseSharedTaskScope(env.sharedTask, env.kind !== "relay-error");
    if (!scope) return null;
    if (env.kind === "relay-error") {
      const payload = env.payload;
      if (!payload || typeof payload !== "object") return null;
      return { ...env, payload: { ...payload, dst: peerKey(scope.sharedTaskId, scope.target, payload.dst) } };
    }
    return {
      ...env,
      src: peerKey(scope.sharedTaskId, scope.source, env.src),
      dst: peerKey(scope.sharedTaskId, scope.target, env.dst)
    };
  } catch {
    return null;
  }
}

// ../cindy-source/packages/device-link/src/providerShareEnvelope.ts
function peerKey2(share, endpoint3, device) {
  const id2 = sharedTaskDeviceId(device);
  return endpoint3.role === "host" ? providerShareHostPeer(share, id2) : providerShareGuestPeer(share, endpoint3.memberId, id2);
}
function encodeProviderShareEnvelope(env, supportsScope) {
  const peer = parseProviderSharePeer(env.dst);
  if (!peer) return null;
  if (!supportsScope) throw new DeviceLinkError("VERSION_MISMATCH", "provider share routing requires " + PROVIDER_SHARE_RELAY_CAPABILITY);
  if (!ROUTED_KINDS.has(env.kind)) throw new DeviceLinkError("BAD_REQUEST", "invalid provider share frame kind");
  const { src: _src, sharedTask: _task, providerShare: _scope, ...frame } = env;
  return { ...frame, dst: peer.deviceId, providerShare: {
    shareId: peer.shareId,
    target: peer.role === "host" ? { role: "host" } : { role: "guest", memberId: peer.memberId }
  } };
}
function decodeProviderShareEnvelope(env, supportsScope) {
  try {
    if (!supportsScope || env.sharedTask !== void 0 || !ROUTED_KINDS.has(env.kind) && env.kind !== "relay-error") return null;
    const scope = parseProviderShareScope(env.providerShare, env.kind !== "relay-error");
    if (!scope) return null;
    if (env.kind === "relay-error") {
      const payload = env.payload;
      if (!payload || typeof payload !== "object") return null;
      return { ...env, payload: { ...payload, dst: peerKey2(scope.shareId, scope.target, payload.dst) } };
    }
    return {
      ...env,
      src: peerKey2(scope.shareId, scope.source, env.src),
      dst: peerKey2(scope.shareId, scope.target, env.dst)
    };
  } catch {
    return null;
  }
}
function encodeScopedEnvelope(env, support) {
  const provider = encodeProviderShareEnvelope(env, support.providerShare);
  if (provider) return provider;
  if (env.providerShare !== void 0) throw new DeviceLinkError("BAD_REQUEST", "provider share scope requires a scoped local peer");
  return encodeSharedTaskEnvelope(env, support.sharedTask);
}
function decodeScopedEnvelope(env, support) {
  if (env.providerShare !== void 0) return decodeProviderShareEnvelope(env, support.providerShare);
  return decodeSharedTaskEnvelope(env, support.sharedTask);
}

// ../cindy-source/packages/device-link/src/peerOfflineGate.ts
var PEER_OFFLINE_PROBE_BASE_MS = 15e3;
var PEER_OFFLINE_PROBE_MAX_MS = 12e4;
var PeerOfflineGate = class {
  constructor(now) {
    this.now = now;
  }
  now;
  peers = /* @__PURE__ */ new Map();
  /** relay 判定离线：未关闸时关闸并开始第一个窗口；已关闸时保持原窗口（重复信号不延长等待）。 */
  markOffline(deviceId) {
    if (this.peers.has(deviceId)) return;
    this.peers.set(deviceId, { probes: 0, nextProbeAt: this.now() + PEER_OFFLINE_PROBE_BASE_MS });
  }
  /** 对端重新可达的任何证据都立即开闸。 */
  markReachable(deviceId) {
    return this.peers.delete(deviceId);
  }
  /** relay 连接重建后旧的离线判断失效；hello 后的 presence 会重新告知在线对端。 */
  clear() {
    this.peers.clear();
  }
  isGated(deviceId) {
    return this.peers.has(deviceId);
  }
  /**
   * 出站前判定。窗口到期时只放行一笔探测并立刻推后下一个窗口，同一时刻多个轮询
   * 不会一起触网；探测成功由入站帧开闸，失败由 DEVICE_OFFLINE 保持关闸。
   */
  admit(deviceId) {
    const state = this.peers.get(deviceId);
    if (!state) return "open";
    const now = this.now();
    if (now < state.nextProbeAt) return "blocked";
    state.probes += 1;
    state.nextProbeAt = now + Math.min(
      PEER_OFFLINE_PROBE_MAX_MS,
      PEER_OFFLINE_PROBE_BASE_MS * 2 ** state.probes
    );
    return "probe";
  }
};

// ../cindy-source/packages/device-link/src/sessionListTransport.ts
var channel = "local-db:sessions:list";
var format = "session-tag-catalog-v1";
var record2 = (value) => !!value && typeof value === "object" && !Array.isArray(value);
function requestSessionTagCatalog(payload) {
  if (payload.channel !== channel) return payload;
  const args = [...payload.args ?? []];
  if (args[2] != null && !record2(args[2])) return payload;
  args[2] = {
    ...args[2],
    tagCatalog: 1
  };
  return { ...payload, args };
}
function decodeSessionTagCatalog(name, value) {
  if (name !== channel || Array.isArray(value)) return value;
  if (!record2(value) || value.format === void 0) return value;
  if (!record2(value) || value.format !== format || !Array.isArray(value.sessions) || !Array.isArray(value.tags))
    throw new Error("Invalid session tag catalog");
  const tags = value.tags;
  return value.sessions.map((row2) => {
    if (!record2(row2)) throw new Error("Invalid session row");
    if (!Object.prototype.hasOwnProperty.call(row2, "tagIds")) return row2;
    if (!Array.isArray(row2.tagIds) || Object.prototype.hasOwnProperty.call(row2, "tags"))
      throw new Error("Invalid session tag references");
    const resolved = row2.tagIds.map((id2) => {
      if (!Number.isInteger(id2) || id2 < 0 || id2 >= tags.length || !record2(tags[id2]))
        throw new Error("Invalid session tag reference");
      return tags[id2];
    });
    const { tagIds: _ids, ...rest } = row2;
    return { ...rest, tags: resolved };
  });
}
var speedChannels = /^(?:local-db:(?:sessions|bots):|maker:(?:list-active$|get-new-maker-defaults$|new-maker-draft:changed$|model-favorites:|schedule:|session-model-pref:|session-sync$))/;
var speedContainers = /* @__PURE__ */ new Set([
  "sessions",
  "session",
  "items",
  "value",
  "patch",
  "state",
  "runtime",
  "runtimeBaseline",
  "runtimeEffective",
  "pendingMutation",
  "profile",
  "effectiveProfile",
  "baseline",
  "modelChain",
  "modelChainOverride",
  "modelOverride",
  "favorites",
  "capabilities",
  "claudeCode",
  "codex",
  "pi"
]);
function encodeModelSpeedPayload(channel2, value) {
  return channel2 && speedChannels.test(channel2) ? mapModelSpeed(value, false) : value;
}
function decodeModelSpeedPayload(channel2, value) {
  return channel2 && speedChannels.test(channel2) ? mapModelSpeed(value, true) : value;
}
function mapModelSpeed(value, decode, depth = 0) {
  if (depth > 16) return value;
  if (Array.isArray(value)) {
    const next2 = value.map((item) => mapModelSpeed(item, decode, depth + 1));
    return next2.some((item, i) => item !== value[i]) ? next2 : value;
  }
  if (!record2(value)) return value;
  let next = value;
  const write = (key3, field) => {
    if (next === value) next = { ...value };
    next[key3] = field;
  };
  for (const key3 of ["fastMode", "fast"]) {
    const tier = `${key3}Tier`;
    if (decode ? value[key3] === true && value[tier] === "ultrafast" : value[key3] === "ultrafast") {
      write(key3, decode ? "ultrafast" : true);
      if (decode) delete next[tier];
      else write(tier, "ultrafast");
    }
  }
  for (const key3 of ["fastModeByModel", "fastByModel"]) {
    const values = value[key3];
    if (!record2(values)) continue;
    const tierKey = `${key3}Tiers`;
    const tiers = record2(value[tierKey]) ? value[tierKey] : {};
    const mapped = { ...values };
    const mappedTiers = { ...tiers };
    let changed = false;
    for (const [model, speed] of Object.entries(values)) {
      if (decode ? speed === true && tiers[model] === "ultrafast" : speed === "ultrafast") {
        mapped[model] = decode ? "ultrafast" : true;
        if (decode) delete mappedTiers[model];
        else mappedTiers[model] = "ultrafast";
        changed = true;
      }
    }
    if (changed) {
      write(key3, mapped);
      if (Object.keys(mappedTiers).length) write(tierKey, mappedTiers);
      else delete next[tierKey];
    }
  }
  const memory = value.providerModelMemory;
  if (record2(memory)) {
    const slots = Object.fromEntries(Object.entries(memory).map(([key3, slot]) => [key3, mapModelSpeed(slot, decode, depth + 1)]));
    if (Object.keys(slots).some((key3) => slots[key3] !== memory[key3])) {
      write("providerModelMemory", slots);
    }
  }
  for (const key3 of speedContainers) {
    if (!Object.prototype.hasOwnProperty.call(value, key3)) continue;
    const child = mapModelSpeed(value[key3], decode, depth + 1);
    if (child !== value[key3]) write(key3, child);
  }
  return next;
}

// ../cindy-source/packages/device-link/src/congestionSendBudget.ts
var CongestionSendBudget = class {
  constructor(capacity = 8, intervalMs = 250, allowOverflow = true, maxAtomicHeadFrames) {
    this.capacity = capacity;
    this.intervalMs = intervalMs;
    this.allowOverflow = allowOverflow;
    this.maxAtomicHeadFrames = maxAtomicHeadFrames;
  }
  capacity;
  intervalMs;
  allowOverflow;
  maxAtomicHeadFrames;
  window = -1;
  spent = 0;
  turn = -1;
  turnAt = -Infinity;
  byPeer = /* @__PURE__ */ new Map();
  blockedAt = null;
  // Strict mode meters a rolling interval. Fixed wall-clock buckets can admit
  // two full bursts a fraction of a millisecond apart at a bucket boundary.
  // At most capacity entries: each reservation costs at least one frame.
  reservations = [];
  synchronousSpent = 0;
  yieldTimer = null;
  /** Admission denials are pressure evidence even if ACKs drain the queue later. */
  get lastBlockedAt() {
    return this.blockedAt;
  }
  reset() {
    this.window = -1;
    this.spent = 0;
    this.turn = -1;
    this.turnAt = -Infinity;
    this.byPeer.clear();
    this.blockedAt = null;
    this.reservations.length = 0;
    if (this.yieldTimer !== null) clearTimeout(this.yieldTimer);
    this.yieldTimer = null;
    this.synchronousSpent = 0;
  }
  /** Settle the synchronous send attempt: only frames actually written cost credit. */
  refund(peer, unsentFrames) {
    this.spent = Math.max(0, this.spent - unsentFrames);
    const remaining = Math.max(0, (this.byPeer.get(peer) ?? 0) - unsentFrames);
    if (remaining > 0) this.byPeer.set(peer, remaining);
    else this.byPeer.delete(peer);
    if (!this.allowOverflow) {
      this.synchronousSpent = Math.max(0, this.synchronousSpent - unsentFrames);
      for (let i = this.reservations.length - 1; i >= 0 && unsentFrames > 0; i--) {
        const entry = this.reservations[i];
        if (entry.peer !== peer) continue;
        const refund = Math.min(unsentFrames, entry.frames);
        entry.frames -= refund;
        unsentFrames -= refund;
        if (entry.frames === 0) this.reservations.splice(i, 1);
      }
    }
  }
  /** Keep an atomic reservation until after its final physical write. Encoding
   * and synchronous socket writes may themselves take longer than an interval. */
  noteWrite(peer, now) {
    if (this.allowOverflow) return;
    for (let i = this.reservations.length - 1; i >= 0; i--) {
      const entry = this.reservations[i];
      if (entry.peer === peer) {
        entry.at = Math.max(entry.at, now);
        return;
      }
    }
  }
  take(peer, frames, peers, now) {
    if (!this.canTake(peer, frames, peers, now)) return false;
    this.spent += frames;
    this.byPeer.set(peer, (this.byPeer.get(peer) ?? 0) + frames);
    if (!this.allowOverflow) {
      this.reservations.push({ peer, frames, at: now });
      this.synchronousSpent += frames;
      if (this.yieldTimer === null) this.yieldTimer = setTimeout(() => {
        this.yieldTimer = null;
        this.synchronousSpent = 0;
      }, 0);
    }
    return true;
  }
  /** Check admission without reserving credit; take uses exactly the same gate. */
  canTake(peer, frames, peers, now) {
    if (!this.allowOverflow && this.synchronousSpent + frames > this.capacity) return this.block(now);
    if (!this.allowOverflow) {
      while (this.reservations.length && now - this.reservations[0].at >= this.intervalMs) {
        const expired = this.reservations.shift();
        this.spent -= expired.frames;
        const remaining = (this.byPeer.get(expired.peer) ?? 0) - expired.frames;
        if (remaining > 0) this.byPeer.set(expired.peer, remaining);
        else this.byPeer.delete(expired.peer);
      }
    }
    const window = Math.floor(now / this.intervalMs);
    if (!this.allowOverflow && this.spent < this.capacity && now - this.turnAt >= this.intervalMs) {
      this.turn++;
      this.turnAt = now;
    }
    if (window !== this.window) {
      if (this.allowOverflow) {
        this.spent = this.window >= 0 && window > this.window ? Math.max(0, this.spent - this.capacity * (window - this.window)) : 0;
        this.byPeer.clear();
      }
      if (this.allowOverflow && this.spent < this.capacity) this.turn++;
      this.window = window;
    }
    const index = peers.indexOf(peer);
    const count2 = Math.max(1, peers.length);
    const fairCapacity = !this.allowOverflow && count2 > 1 ? Math.max(1, this.capacity - Math.max(frames, this.maxAtomicHeadFrames?.() ?? 1) + 1) : this.capacity;
    const offset = (Math.max(0, index) - this.turn % count2 + count2) % count2;
    if (offset >= fairCapacity) return this.block(now);
    const share = Math.max(1, Math.floor(fairCapacity / Math.min(fairCapacity, count2)));
    const used = this.byPeer.get(peer) ?? 0;
    if (frames > share) {
      if (offset !== 0 || used !== 0 || this.spent >= this.capacity) return this.block(now);
    } else if (this.spent + frames > this.capacity || used + frames > share) return this.block(now);
    if (!this.allowOverflow && this.spent + frames > this.capacity) return this.block(now);
    return true;
  }
  block(now) {
    this.blockedAt = now;
    return false;
  }
};

// ../cindy-source/packages/device-link/src/transportBacklog.ts
var BACKLOG_WARN_MESSAGES = 48;
var BACKLOG_WARN_BYTES = 4 * 1024 * 1024;
var BACKLOG_WARN_INTERVAL_MS = 3e4;
var TOP_CHANNELS = 6;
var TOP_PEERS = 5;
function isBacklogChannel(channel2) {
  return typeof channel2 === "string" && (channel2 === PROVIDER_SHARE_INSIGHTS_DIAGNOSTIC_CHANNEL || REMOTE_INVOKE_ALLOWLIST.has(channel2) || PUSH_FORWARD_ALLOWLIST.has(channel2));
}
function knownChannel(channel2) {
  return isBacklogChannel(channel2) ? channel2 : "unknown";
}
function backlogLabel(env, replyChannel) {
  if (env.kind === "invoke-result") return `result:${knownChannel(replyChannel)}`;
  if (env.kind === "invoke" || env.kind === "push") {
    return `${env.kind}:${knownChannel(env.payload?.channel)}`;
  }
  return env.kind;
}
function summarizeQueuedChannels(entries) {
  const counts = /* @__PURE__ */ new Map();
  for (const { diagChannel = "unknown" } of entries) {
    counts.set(diagChannel, (counts.get(diagChannel) ?? 0) + 1);
  }
  return [...counts].map(([label, count2]) => `${label}=${count2}`).join(",");
}
var kib = (bytes) => Math.round(bytes / 1024);
function backlogPeerTag(id2) {
  const share = parseProviderSharePeer(id2);
  if (share) return `share:${shortDeviceRef(share.deviceId)}`;
  const task = parseSharedTaskPeer(id2);
  if (task) return `task:${shortDeviceRef(task.deviceId)}`;
  return shortDeviceRef(id2);
}
function splitByPath(peer) {
  const split = { relayCount: 0, relayBytes: 0, directCount: 0, directBytes: 0 };
  for (const entry of peer.pending.values()) {
    if (entry.path === "direct") {
      split.directCount++;
      split.directBytes += entry.bytes;
    } else {
      split.relayCount++;
      split.relayBytes += entry.bytes;
    }
  }
  return split;
}
function summarizeBacklog(dst, peers, reason) {
  const focus = peers.get(dst);
  const channels = /* @__PURE__ */ new Map();
  for (const entry of focus?.pending.values() ?? []) {
    const label = entry.diagChannel ?? "unlabeled";
    const total = channels.get(label) ?? { count: 0, bytes: 0 };
    total.count++;
    total.bytes += entry.bytes;
    channels.set(label, total);
  }
  const top = [...channels].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, TOP_CHANNELS).map(([label, total]) => `${label}=${total.count}/${kib(total.bytes)}KiB`);
  const focusSplit = focus ? splitByPath(focus) : { directCount: 0, directBytes: 0 };
  const others = [...peers].filter(([id2]) => id2 !== dst).map(([id2, peer]) => ({ tag: backlogPeerTag(id2), ...splitByPath(peer) }));
  const relayOthers = others.filter((peer) => peer.relayCount > 0).sort((a, b) => b.relayBytes - a.relayBytes);
  const relayBytes = relayOthers.reduce((sum, peer) => sum + peer.relayBytes, 0);
  const directCount = others.reduce((sum, peer) => sum + peer.directCount, 0);
  const directBytes = others.reduce((sum, peer) => sum + peer.directBytes, 0);
  const relayTop = relayOthers.slice(0, TOP_PEERS).map((peer) => `${peer.tag}=${peer.relayCount}/${kib(peer.relayBytes)}KiB`);
  return `device-link send backlog ${reason} dst=${backlogPeerTag(dst)} pending=${focus?.pending.size ?? 0}/${kib(focus?.pendingBytes ?? 0)}KiB direct=${focusSplit.directCount}/${kib(focusSplit.directBytes)}KiB top=[${top.join(",")}] otherPeers=${relayOthers.length}/${kib(relayBytes)}KiB [${relayTop.join(",")}] otherDirect=${directCount}/${kib(directBytes)}KiB`;
}
var BacklogWarnLimiter = class {
  constructor(intervalMs = BACKLOG_WARN_INTERVAL_MS) {
    this.intervalMs = intervalMs;
  }
  intervalMs;
  lastAt = /* @__PURE__ */ new Map();
  shouldWarn(key3, now) {
    const last = this.lastAt.get(key3);
    if (last !== void 0 && now - last < this.intervalMs) return false;
    this.lastAt.delete(key3);
    this.lastAt.set(key3, now);
    if (this.lastAt.size > 256) this.lastAt.delete(this.lastAt.keys().next().value);
    return true;
  }
};

// ../cindy-source/packages/device-link/src/pluginSyncProtocol.ts
var PLUGIN_SYNC_CHANNEL = "device-link:plugin-sync:v1";
var PLUGIN_SYNC_MAX_BYTES = 64 * 1024;

// ../cindy-source/packages/device-link/src/selfHostedRelayAuth.ts
var RELAY_FRAME_MAX_SKEW_MS = 10 * 60 * 1e3;
var MAX_ID_LENGTH = 256;
var RELAY_AUTH_CHANNEL = "device-link:relay-auth";
function relayAuthHandshake(frame) {
  if (frame.kind !== "push" || !isShortId(frame.id) || !frame.payload || typeof frame.payload !== "object") return null;
  const payload = frame.payload;
  if (payload.channel !== RELAY_AUTH_CHANNEL || Object.keys(payload).length !== 2 || !payload.payload || typeof payload.payload !== "object" || Array.isArray(payload.payload)) return null;
  const body = payload.payload;
  return Object.keys(body).length === 1 && (body.type === "request" || body.type === "response") ? body.type : null;
}
var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
var ALPHABET_INDEX = new Int16Array(128).fill(-1);
for (let i = 0; i < ALPHABET.length; i++) ALPHABET_INDEX[ALPHABET.charCodeAt(i)] = i;
function isShortId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

// ../cindy-source/packages/device-link/src/directCapacity.ts
var DIRECT_LINK_MAX_PEERS = 16;
var DIRECT_LINK_DESKTOP_MAX_PEERS = 64;
var DIRECT_LINK_IDLE_MS = 5 * 6e4;
var DIRECT_LINK_SHARE_IDLE_MS = 6e4;
var DIRECT_LINK_SHARE_STANDBY_IDLE_MS = 15e3;
var MAX_WAITERS = 256;
var DirectCapacityError = class extends Error {
  constructor(code = "DIRECT_CAPACITY_FULL") {
    super(code);
    this.code = code;
  }
  code;
};
var DirectCapacityPool = class {
  constructor(limit = DIRECT_LINK_MAX_PEERS, reserved = 0) {
    this.limit = limit;
    this.reserved = reserved;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > DIRECT_LINK_DESKTOP_MAX_PEERS || !Number.isSafeInteger(reserved) || reserved < 0 || 2 * reserved > limit) throw new Error("DIRECT_CAPACITY_INVALID");
  }
  limit;
  reserved;
  active = /* @__PURE__ */ new Map();
  waiting = /* @__PURE__ */ new Map();
  reclaimers = /* @__PURE__ */ new Set();
  reclaiming = false;
  scheduled = false;
  serving;
  next = "device";
  snapshot() {
    let device = 0;
    for (const kind of this.active.values()) if (kind === "device") device++;
    return {
      active: this.active.size,
      limit: this.limit,
      reserved: this.reserved,
      queued: this.waiting.size,
      device,
      share: this.active.size - device
    };
  }
  available(kind, counts = this.snapshot()) {
    return counts.active < this.limit && counts[kind] < this.limit - this.reserved;
  }
  canAdmitAfterRelease(waiting, candidate, counts = this.snapshot()) {
    return counts.active - 1 < this.limit && counts[waiting] - (waiting === candidate ? 1 : 0) < this.limit - this.reserved;
  }
  hasAvailable(kind) {
    return this.available(kind);
  }
  /** Retire an idle channel only when its slot can actually serve a waiting class. */
  needsSlotFrom(kind) {
    const counts = this.snapshot();
    return [...this.waiting.values()].some((waiting) => !this.available(waiting, counts) && this.canAdmitAfterRelease(waiting, kind, counts));
  }
  registerReclaimer(reclaimer) {
    this.reclaimers.add(reclaimer);
    return () => {
      this.reclaimers.delete(reclaimer);
    };
  }
  /** Synchronously retire at most one eligible idle channel across clients sharing this pool
   * so `waitingKind` can acquire a slot without waiting for periodic idle sweeps. */
  reclaimFor(waitingKind) {
    if (this.reclaiming) return false;
    const counts = this.snapshot();
    if (this.available(waitingKind, counts)) return true;
    this.reclaiming = true;
    try {
      let best = null;
      const canAdmit = (candidateKind) => this.canAdmitAfterRelease(waitingKind, candidateKind, counts);
      for (const reclaimer of this.reclaimers) {
        let candidate = null;
        try {
          candidate = reclaimer(canAdmit);
        } catch {
          continue;
        }
        if (!candidate || !canAdmit(candidate.kind)) continue;
        if (!best || candidate.priority < best.priority || candidate.priority === best.priority && candidate.touched < best.touched) {
          best = candidate;
        }
      }
      return best ? best.reclaim() : false;
    } finally {
      this.reclaiming = false;
    }
  }
  acquire(id2, kind) {
    if (this.active.has(id2)) throw new Error("DIRECT_CONNECTION_EXISTS");
    if (!this.available(kind) || !this.serving && [...this.waiting.values()].some((k) => this.available(k))) {
      throw new DirectCapacityError();
    }
    this.active.set(id2, kind);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active.delete(id2);
      this.wake();
    };
  }
  wait(kind, callback) {
    if (this.waiting.size >= MAX_WAITERS) throw new DirectCapacityError("DIRECT_QUEUE_FULL");
    this.waiting.set(callback, kind);
    this.wake();
    return () => {
      this.waiting.delete(callback);
      this.wake();
    };
  }
  wake() {
    if (this.scheduled) return;
    this.scheduled = true;
    void Promise.resolve().then(() => {
      this.scheduled = false;
      const candidates = new Map(this.waiting);
      while (candidates.size) {
        const entries = [...candidates];
        const entry = entries.find(([, k]) => k === this.next && this.available(k)) ?? entries.find(([, k]) => this.available(k));
        if (!entry) break;
        const [callback, kind] = entry;
        candidates.delete(callback);
        if (!this.waiting.delete(callback)) continue;
        this.next = kind === "device" ? "share" : "device";
        this.serving = callback;
        try {
          callback();
        } finally {
          this.serving = void 0;
        }
      }
    });
  }
};

// ../cindy-source/packages/device-link/src/directNegotiation.ts
var DIRECT_LINK_CAPABILITY = "direct-link-v1";
var PROVIDER_SHARE_DIRECT_CAPABILITY = "provider-share-direct-v1";
var DIRECT_LINK_SIGNAL = "device-link:direct-signal";
var DIRECT_LINK_TIMEOUT_MS = 15e3;
var DIRECT_LINK_RETRY_BASE_MS = 5e3;
var DIRECT_LINK_RETRY_MAX_MS = 6e4;
var DIRECT_LINK_RETRY_EXTENDED_MAX_MS = 6e5;
var DIRECT_LINK_EXTENDED_BACKOFF_AFTER = 5;
var DIRECT_LINK_MAX_SDP = 128 * 1024;
function parseDirectSignal(value) {
  if (!value || typeof value !== "object") return null;
  const v = value;
  if (v.action !== "offer" && v.action !== "answer" && v.action !== "close" || typeof v.id !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(v.id) || typeof v.stream !== "string" || v.stream.length > 128 || !v.stream || typeof v.targetStream !== "string" || v.targetStream.length > 128 || !v.targetStream) return null;
  if (v.action !== "close" && (typeof v.sdp !== "string" || !v.sdp || v.sdp.length > DIRECT_LINK_MAX_SDP)) return null;
  return {
    action: v.action,
    id: v.id,
    stream: v.stream,
    targetStream: v.targetStream,
    ...v.action !== "close" ? { sdp: v.sdp } : {}
  };
}
var DIRECT_LINK_SHARE_IDLE_CHECK_MS = 15e3;
var MAX_TRACKED_SHARE_HINTS = 512;
var DirectLinkNegotiator = class {
  constructor(deps) {
    this.deps = deps;
  }
  deps;
  peers = /* @__PURE__ */ new Map();
  recentWorkload = /* @__PURE__ */ new Map();
  retiredShareAt = /* @__PURE__ */ new Map();
  localCapacity = new DirectCapacityPool();
  unregisterReclaimer;
  ready(peerId) {
    if (!this.deps.streams(peerId) || this.deps.canSignal?.(peerId) === false) return;
    const self = this.deps.identity();
    const physicalPeer = this.deps.peerDeviceId ? this.deps.peerDeviceId(peerId) : peerId;
    if (!self || !physicalPeer || self >= physicalPeer) return;
    let peer = this.peers.get(peerId);
    if (!peer) {
      if (!this.makeRoom()) {
        this.rejected(peerId);
        return;
      }
      const now = Date.now();
      peer = { failures: 0, touched: now, hasWorkload: this.hasRecentWorkload(peerId, now) || this.deps.isBusy?.(peerId) === true };
      this.peers.set(peerId, peer);
      if (this.kind(peerId) === "share") this.ensureReclaimer();
    }
    if (peer.attempt || peer.retry || peer.waiting) return;
    this.start(peerId, peer);
  }
  /** Business traffic wakes a retired path; negotiation/retry alone is not activity. */
  activity(peerId) {
    const now = Date.now();
    this.rememberWorkload(peerId, now);
    this.retiredShareAt.delete(peerId);
    const peer = this.peers.get(peerId);
    if (peer) {
      peer.touched = now;
      peer.hasWorkload = true;
      if (peer.waiting && this.canReclaimFor(peerId, peer)) {
        this.capacity.reclaimFor(this.kind(peerId));
      }
    } else this.ready(peerId);
  }
  start(peerId, peer, offer, allowReclaim = true) {
    if (this.peers.get(peerId) !== peer || !this.deps.streams(peerId) || this.deps.canSignal?.(peerId) === false) {
      this.forget(peerId);
      return;
    }
    if (Date.now() - peer.touched >= this.idleMs(peerId, peer) && !this.deps.isBusy?.(peerId)) {
      this.forget(peerId);
      return;
    }
    if (offer && Date.now() >= (peer.offerExpiresAt ?? 0)) {
      this.forget(peerId);
      return;
    }
    if (peer.attempt || peer.waiting) return;
    const attempt = this.createAttempt(peerId, peer, offer?.id ?? this.deps.id(), offer, allowReclaim);
    if (!attempt) return;
    void (offer ? attempt.session.accept(offer.sdp) : attempt.session.offer()).then((sdp) => {
      if (this.current(peerId, peer, attempt)) this.send(peerId, attempt, offer ? "answer" : "offer", sdp);
    }).catch((error) => this.failedOperation(peerId, peer, attempt, error, offer, allowReclaim));
  }
  receive(peerId, signal) {
    if (this.deps.canSignal?.(peerId) === false) return;
    const streams = this.deps.streams(peerId);
    if (!streams || signal.stream !== streams.remote || signal.targetStream !== streams.local) return;
    let peer = this.peers.get(peerId);
    if (signal.action === "offer") {
      const self = this.deps.identity();
      const physicalPeer = this.deps.peerDeviceId ? this.deps.peerDeviceId(peerId) : peerId;
      if (!self || !physicalPeer || physicalPeer >= self) return;
      const now = Date.now();
      const hasWorkload = this.hasRecentWorkload(peerId, now) || this.deps.isBusy?.(peerId) === true;
      if (!peer) {
        if (this.kind(peerId) === "share" && !hasWorkload && this.isRecentlyRetiredShare(peerId, now) && !this.capacity.hasAvailable("share")) return;
        if (!this.makeRoom()) {
          this.rejected(peerId);
          return;
        }
        this.retiredShareAt.delete(peerId);
        peer = { failures: 0, touched: now, hasWorkload };
        this.peers.set(peerId, peer);
        if (this.kind(peerId) === "share") this.ensureReclaimer();
      } else if (hasWorkload) {
        peer.hasWorkload = true;
      }
      if (peer.attempt?.id === signal.id) return;
      if (peer.attempt) return;
      if (peer.waiting) return;
      peer.offerExpiresAt = now + DIRECT_LINK_TIMEOUT_MS;
      this.start(peerId, peer, signal);
    } else if (peer?.attempt?.id === signal.id) {
      const attempt = peer.attempt;
      if (signal.action === "close") this.fail(peerId, peer, attempt, false);
      else if (this.deps.identity() < (this.deps.peerDeviceId ? this.deps.peerDeviceId(peerId) ?? "" : peerId)) {
        void attempt.session.answer(signal.sdp).catch(() => this.fail(peerId, peer, attempt, true, "runtime-failed"));
      }
    } else if (signal.action === "close" && peer?.waiting?.offer?.id === signal.id) {
      this.forget(peerId);
    }
  }
  forget(peerId) {
    this.recentWorkload.delete(peerId);
    const peer = this.peers.get(peerId);
    if (!peer) return;
    this.peers.delete(peerId);
    clearTimeout(peer.retry);
    peer.waiting?.cancel();
    clearTimeout(peer.waiting?.timer);
    const attempt = peer.attempt;
    peer.attempt = void 0;
    if (attempt) {
      clearTimeout(attempt.timer);
      clearTimeout(attempt.idleTimer);
      attempt.release?.();
      attempt.handle?.closed();
      attempt.session.close();
    }
  }
  clear() {
    for (const id2 of this.peers.keys()) this.forget(id2);
    this.recentWorkload.clear();
    this.retiredShareAt.clear();
    this.unregisterReclaimer?.();
    this.unregisterReclaimer = void 0;
  }
  /** The local network changed, so a path that kept failing may work now: retry from the first step. */
  networkChanged() {
    for (const [peerId, peer] of this.peers) {
      if (!peer.retry) continue;
      clearTimeout(peer.retry);
      peer.retry = void 0;
      peer.failures = 0;
      this.retry(peerId, peer);
    }
  }
  get capacity() {
    return this.deps.runtime.capacity ?? this.localCapacity;
  }
  kind(peer) {
    return this.deps.kind?.(peer) ?? "device";
  }
  ensureReclaimer() {
    if (!this.unregisterReclaimer) {
      this.unregisterReclaimer = this.capacity.registerReclaimer((canAdmit) => this.findReclaimableShare(canAdmit));
    }
  }
  idleMs(peerId, peer) {
    if (this.kind(peerId) !== "share") return DIRECT_LINK_IDLE_MS;
    return peer.hasWorkload ? DIRECT_LINK_SHARE_IDLE_MS : DIRECT_LINK_SHARE_STANDBY_IDLE_MS;
  }
  touchOnFrame(peerId) {
    return !(this.deps.shareActivityTracked && this.kind(peerId) === "share");
  }
  rememberWorkload(peerId, now) {
    this.recentWorkload.delete(peerId);
    this.recentWorkload.set(peerId, now);
    while (this.recentWorkload.size > MAX_TRACKED_SHARE_HINTS) {
      this.recentWorkload.delete(this.recentWorkload.keys().next().value);
    }
  }
  hasRecentWorkload(peerId, now = Date.now()) {
    const recorded = this.recentWorkload.get(peerId);
    if (recorded === void 0) return false;
    const ttl = this.kind(peerId) === "share" ? DIRECT_LINK_SHARE_IDLE_MS : DIRECT_LINK_IDLE_MS;
    if (now - recorded < ttl) return true;
    this.recentWorkload.delete(peerId);
    return false;
  }
  rememberRetiredShare(peerId, now) {
    this.retiredShareAt.delete(peerId);
    this.retiredShareAt.set(peerId, now);
    while (this.retiredShareAt.size > MAX_TRACKED_SHARE_HINTS) {
      this.retiredShareAt.delete(this.retiredShareAt.keys().next().value);
    }
  }
  isRecentlyRetiredShare(peerId, now = Date.now()) {
    const retired = this.retiredShareAt.get(peerId);
    if (retired === void 0) return false;
    if (now - retired < DIRECT_LINK_IDLE_MS) return true;
    this.retiredShareAt.delete(peerId);
    return false;
  }
  canReclaimFor(peerId, peer) {
    if (this.kind(peerId) !== "share") return true;
    return peer.hasWorkload || this.deps.isBusy?.(peerId) === true;
  }
  isIdleReclaimable(peerId, peer, attempt, now = Date.now()) {
    return attempt.opened && now - peer.touched >= this.idleMs(peerId, peer) && !this.deps.isBusy?.(peerId) && attempt.session.bufferedAmount === 0;
  }
  findReclaimableShare(canAdmit) {
    if (!canAdmit("share")) return null;
    const now = Date.now();
    let best = null;
    for (const [peerId2, peer2] of this.peers) {
      if (this.kind(peerId2) !== "share") continue;
      const attempt2 = peer2.attempt;
      if (!attempt2 || !this.isIdleReclaimable(peerId2, peer2, attempt2, now)) continue;
      const priority2 = peer2.hasWorkload ? 1 : 0;
      if (!best || priority2 < best.priority || priority2 === best.priority && peer2.touched < best.touched) {
        best = { peerId: peerId2, peer: peer2, attempt: attempt2, priority: priority2, touched: peer2.touched };
      }
    }
    if (!best) return null;
    const { peerId, peer, attempt, priority, touched } = best;
    return {
      kind: "share",
      priority,
      touched,
      reclaim: () => {
        if (!this.current(peerId, peer, attempt) || !this.isIdleReclaimable(peerId, peer, attempt)) return false;
        this.retireIdle(peerId, peer, attempt);
        return true;
      }
    };
  }
  retireIdle(peerId, peer, attempt) {
    this.diagnose(peerId, peer, "idle-retired");
    if (this.kind(peerId) === "share") this.rememberRetiredShare(peerId, Date.now());
    this.forget(peerId);
    try {
      this.send(peerId, attempt, "close");
    } catch {
    }
  }
  diagnose(peerId, peer, reason) {
    const now = Date.now();
    const previous = peer.diagnostics?.[reason];
    if (previous !== void 0 && now - previous < 6e4) return;
    (peer.diagnostics ??= {})[reason] = now;
    try {
      this.deps.diagnostic?.(peerId, { reason, kind: this.kind(peerId), ...this.capacity.snapshot() });
    } catch {
    }
  }
  rejected(peerId) {
    this.diagnose(peerId, { failures: 0, touched: Date.now(), hasWorkload: false }, "queue-full");
  }
  makeRoom() {
    if (this.peers.size < 256) return true;
    for (const [id2, peer] of this.peers) if (!peer.attempt && Date.now() - peer.touched >= this.idleMs(id2, peer)) {
      this.forget(id2);
      return true;
    }
    return false;
  }
  wait(peerId, peer, offer) {
    if (this.peers.get(peerId) !== peer || peer.waiting) return;
    try {
      const offerExpiresAt = peer.offerExpiresAt ?? 0;
      const cancel = this.capacity.wait(this.kind(peerId), () => {
        if (this.peers.get(peerId) !== peer) return;
        clearTimeout(peer.waiting?.timer);
        peer.waiting = void 0;
        const streams = this.deps.streams(peerId);
        if (offer && (Date.now() >= offerExpiresAt || streams?.local !== offer.targetStream || streams.remote !== offer.stream)) {
          this.forget(peerId);
          return;
        }
        this.start(peerId, peer, offer);
      });
      const expire = () => {
        if (this.peers.get(peerId) !== peer || !peer.waiting) return;
        const limit = this.idleMs(peerId, peer);
        if (!offer && (this.deps.isBusy?.(peerId) || Date.now() - peer.touched < limit)) {
          peer.waiting.timer = setTimeout(expire, this.deps.isBusy?.(peerId) ? 6e4 : Math.max(1, limit - (Date.now() - peer.touched)));
        } else this.forget(peerId);
      };
      const timer = setTimeout(expire, offer ? Math.max(1, offerExpiresAt - Date.now()) : Math.max(1, this.idleMs(peerId, peer) - (Date.now() - peer.touched)));
      peer.waiting = { cancel, timer, offer };
      this.diagnose(peerId, peer, "capacity-full");
    } catch {
      this.diagnose(peerId, peer, "queue-full");
      this.forget(peerId);
    }
  }
  current(peerId, peer, attempt) {
    const streams = this.deps.streams(peerId);
    return this.peers.get(peerId) === peer && peer.attempt === attempt && streams?.local === attempt.localStream && streams.remote === attempt.remoteStream;
  }
  createAttempt(peerId, peer, id2, offer, allowReclaim = true) {
    const streams = this.deps.streams(peerId);
    if (!streams) return null;
    let attempt;
    let release;
    try {
      if (!this.deps.runtime.capacity) release = this.localCapacity.acquire(id2, this.kind(peerId));
      const session = this.deps.runtime.create(id2, {
        open: () => {
          if (!this.current(peerId, peer, attempt) || attempt.opened) return;
          clearTimeout(attempt.timer);
          attempt.opened = true;
          this.diagnose(peerId, peer, "connected");
          attempt.timer = setTimeout(() => {
            if (this.current(peerId, peer, attempt)) peer.failures = 0;
          }, 6e4);
          const channel2 = {
            send: (text2) => {
              if (this.touchOnFrame(peerId)) peer.touched = Date.now();
              session.send(text2);
            },
            get bufferedAmount() {
              return session.bufferedAmount;
            },
            close: (reason) => this.fail(
              peerId,
              peer,
              attempt,
              true,
              reason === "send-failed" || reason === "ack-timeout" || reason === "buffer-timeout" ? reason : "channel-closed"
            )
          };
          attempt.handle = this.deps.attach(peerId, channel2);
          this.watchIdle(peerId, peer, attempt);
        },
        message: (text2) => {
          if (this.current(peerId, peer, attempt)) {
            if (this.touchOnFrame(peerId)) peer.touched = Date.now();
            attempt.handle?.receive(text2);
          }
        },
        drained: () => {
          if (this.current(peerId, peer, attempt)) attempt.handle?.drained();
        },
        closed: (reason) => this.fail(peerId, peer, attempt, true, reason)
      }, { kind: this.kind(peerId) });
      attempt = { id: id2, localStream: streams.local, remoteStream: streams.remote, session, opened: false, release };
      peer.attempt = attempt;
      attempt.timer = setTimeout(
        () => this.fail(peerId, peer, attempt, true, "negotiation-timeout"),
        offer ? Math.max(1, (peer.offerExpiresAt ?? 0) - Date.now()) : DIRECT_LINK_TIMEOUT_MS
      );
      return attempt;
    } catch (error) {
      release?.();
      if (error instanceof DirectCapacityError) {
        if (allowReclaim && this.canReclaimFor(peerId, peer) && this.capacity.reclaimFor(this.kind(peerId))) {
          return this.createAttempt(peerId, peer, id2, offer, false);
        }
        this.wait(peerId, peer, offer);
      } else {
        this.diagnose(peerId, peer, "runtime-unavailable");
        this.retry(peerId, peer);
      }
      return null;
    }
  }
  failedOperation(peerId, peer, attempt, error, offer, allowReclaim = true) {
    if (error instanceof DirectCapacityError && this.current(peerId, peer, attempt)) {
      peer.attempt = void 0;
      clearTimeout(attempt.timer);
      attempt.release?.();
      attempt.session.close();
      if (allowReclaim && this.canReclaimFor(peerId, peer) && this.capacity.reclaimFor(this.kind(peerId))) {
        this.start(peerId, peer, offer, false);
        return;
      }
      this.wait(peerId, peer, offer);
    } else {
      const message = error instanceof Error ? error.message : "";
      this.fail(peerId, peer, attempt, true, message === "DIRECT_RUNTIME_TIMEOUT" ? "runtime-timeout" : message === "DIRECT_RUNTIME_UNAVAILABLE" || message === "DIRECT_RUNTIME_CLOSED" ? "runtime-unavailable" : "runtime-failed");
    }
  }
  watchIdle(peerId, peer, attempt) {
    const kind = this.kind(peerId);
    attempt.idleTimer = setTimeout(() => {
      if (!this.current(peerId, peer, attempt)) return;
      if (this.capacity.needsSlotFrom(kind) && this.isIdleReclaimable(peerId, peer, attempt)) {
        this.retireIdle(peerId, peer, attempt);
      } else this.watchIdle(peerId, peer, attempt);
    }, kind === "share" ? DIRECT_LINK_SHARE_IDLE_CHECK_MS : 6e4);
  }
  send(peerId, attempt, action, sdp) {
    if (sdp && sdp.length > DIRECT_LINK_MAX_SDP) throw new Error("DIRECT_SDP_TOO_LARGE");
    this.deps.signal(peerId, {
      action,
      id: attempt.id,
      stream: attempt.localStream,
      targetStream: attempt.remoteStream,
      ...sdp ? { sdp } : {}
    });
  }
  fail(peerId, peer, attempt, notify = true, reason = "channel-closed") {
    if (this.peers.get(peerId) !== peer || peer.attempt !== attempt) return;
    peer.attempt = void 0;
    clearTimeout(attempt.timer);
    clearTimeout(attempt.idleTimer);
    attempt.release?.();
    this.diagnose(peerId, peer, reason);
    attempt.handle?.closed();
    attempt.session.close();
    if (notify) {
      try {
        this.send(peerId, attempt, "close");
      } catch {
      }
    }
    this.retry(peerId, peer);
  }
  retry(peerId, peer) {
    if (Date.now() - peer.touched >= this.idleMs(peerId, peer) && !this.deps.isBusy?.(peerId)) {
      this.forget(peerId);
      return;
    }
    if (this.peers.get(peerId) !== peer || peer.retry) return;
    if (!this.deps.streams(peerId) || !this.deps.identity() || this.deps.identity() >= (this.deps.peerDeviceId ? this.deps.peerDeviceId(peerId) ?? "" : peerId)) {
      this.forget(peerId);
      return;
    }
    const attemptIndex = peer.failures++;
    const ceiling = attemptIndex >= DIRECT_LINK_EXTENDED_BACKOFF_AFTER ? DIRECT_LINK_RETRY_EXTENDED_MAX_MS : DIRECT_LINK_RETRY_MAX_MS;
    const backoff = Math.min(ceiling, DIRECT_LINK_RETRY_BASE_MS * 2 ** Math.min(attemptIndex, 7));
    const delay = Math.floor(backoff * (0.8 + Math.random() * 0.2));
    peer.retry = setTimeout(() => {
      peer.retry = void 0;
      if (this.peers.get(peerId) === peer) {
        if (Date.now() - peer.touched >= this.idleMs(peerId, peer) && !this.deps.isBusy?.(peerId)) this.forget(peerId);
        else this.start(peerId, peer);
      }
    }, delay);
  }
};

// ../cindy-source/packages/device-link/src/directPath.ts
var DIRECT_PATH_HIGH_WATER_BYTES = 1024 * 1024;
var PROVIDER_SHARE_DIRECT_LEASE_MS = 30 * 6e4;
var DIRECT_PATH_SIGNALING_GRACE_MS = 30 * 6e4;

// ../cindy-source/packages/device-link/src/client.ts
var ALL_SCOPES = { sharedTask: true, providerShare: true };
var DUPLICATE_CONNECTION_CLOSE_CODE = 4409;
var RELAY_RESTART_CLOSE_CODE = 1012;
var RELAY_RESTART_CLOSE_REASON = "service restart";
var RELAY_NOT_CURRENT_CLOSE_REASON = "connection no longer current";
var RELAY_RESTART_PACING_MS = 1e4;
var RELAY_TRY_AGAIN_LATER_CLOSE_CODE = 1013;
var COALESCIBLE_PUSH_CHANNELS = /* @__PURE__ */ new Set([
  "maker:event",
  MAKER_EVENT_BATCH_CHANNEL
]);
var PUSH_ADMISSION_DROP_LOG_INTERVAL_MS = 5e3;
var MAX_OUTBOUND_ROUTE_IDS_PER_PEER = 1024;
var MAX_OUTBOUND_ROUTE_IDS_TOTAL = 16384;
var MAX_OUTBOUND_ROUTE_GENERATION_RUNS_PER_ID = 256;
var MAX_SETTLED_OUTBOUND_ROUTE_IDS_PER_PEER = 1024;
var MAX_SETTLED_OUTBOUND_ROUTE_IDS_TOTAL = 16384;
var MAX_PROVIDER_SHARE_SIGNAL_ROUTE_IDS = 16384;
var PROVIDER_SHARE_SIGNAL_ROUTE_TTL_MS = 2 * 6e4;
function isCoalesciblePushChannel(channel2) {
  return COALESCIBLE_PUSH_CHANNELS.has(channel2);
}
function isCoalesciblePushEnvelope(env) {
  if (env.kind !== "push") return false;
  const payload = env.payload;
  return typeof payload?.channel === "string" && isCoalesciblePushChannel(payload.channel);
}
var HANDSHAKE_TIMEOUT_WIDEN_AFTER = 2;
var STALE_LINK_NOTIFY_THROTTLE_MS = 3e4;
var SLOW_REQUEST_WARN_MS = 1e3;
var SYSTEM_SUSPEND_RECONNECT_HOLD_MS = 6e4;
var SERVER_RETRY_MAX_WAIT_MS = 10 * 6e4;
function serverRetryWaitFromError(err, now) {
  const retryAt = err?.retryAt;
  if (typeof retryAt !== "number" || !Number.isFinite(retryAt) || retryAt <= now) return 0;
  return Math.min(retryAt - now, SERVER_RETRY_MAX_WAIT_MS);
}
var REQUEST_SEND_WAIT_MAX_MS = 1e4;
var SOCKET_DATA_HIGH_WATER_BYTES = 512 * 1024;
var SOCKET_DATA_LOW_WATER_BYTES = 128 * 1024;
var SOCKET_CONTROL_RESERVE_BYTES = 64 * 1024;
var SOCKET_SEND_CREDIT_BYTES = 64 * 1024;
var RELAY_BURST_INTERVAL_MS = 25;
var RELIABLE_ACK_BATCH_MESSAGES = 2;
var RELIABLE_ACK_BATCH_BYTES = 256 * 1024;
var RECOVERY_TRACE_WINDOW_MS = 3e4;
var RELIABLE_RETRY_BYTES_PER_INTERVAL = 16 * 1024;
var RELIABLE_UNDERLAY_ACK_PATIENCE_MS = 12e4;
var RELIABLE_UNDERLAY_ALIVE_WINDOW_MS = 1e4;
var RELIABLE_RETRY_MAX_SIZE_INTERVALS = 60;
var SHORT_LIVED_STREAK_LIMIT = 3;
var MAX_LEGACY_INBOUND_FRAMES = 128;
var MAX_LEGACY_INBOUND_BYTES = 16 * 1024 * 1024;
var MAX_PENDING_INBOUND_LINK_OFFERS = 64;
var MAX_UNLINKED_LEGACY_RESPONSE_IDS = 128;
function createRequestId() {
  const cryptoLike = globalThis.crypto;
  if (typeof cryptoLike?.randomUUID === "function") {
    return cryptoLike.randomUUID();
  }
  if (typeof cryptoLike?.getRandomValues === "function") {
    const bytes = cryptoLike.getRandomValues(new Uint8Array(16));
    bytes[6] = bytes[6] & 15 | 64;
    bytes[8] = bytes[8] & 63 | 128;
    return uuidFromBytes(bytes);
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === "x" ? n : n & 3 | 8).toString(16);
  });
}
function uuidFromBytes(bytes) {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
var LINK_OPEN_LOST = "LINK_OPEN_LOST";
var DEFAULT_TIMING = {
  reconnectBaseMs: 1e3,
  reconnectMaxMs: 3e4,
  reconnectStableResetMs: 1e4,
  pingIntervalMs: 2e4,
  // 允许弱网在一个额外周期内恢复；真正无响应仍由连续 miss + 无入站流量判定。
  pongMissLimit: 3,
  requestTimeoutMs: 3e4,
  getTokenTimeoutMs: 15e3,
  handshakeTimeoutMs: 15e3,
  transportRetryIntervalMs: TRANSPORT_RETRY_INTERVAL_MS,
  transportMaxRetryAttempts: TRANSPORT_MAX_RETRY_ATTEMPTS,
  transportRetryPassBudget: TRANSPORT_RETRY_PASS_BUDGET,
  presenceRetryIntervalMs: 500,
  stalledLinkPendingMaxAgeMs: 6e4,
  congestionBackoffBaseMs: 5e3,
  congestionBackoffMaxMs: 3e4,
  congestionStableResetMs: 15 * 6e4,
  duplicateIdentityCooldownBaseMs: 5e3,
  duplicateIdentityCooldownMaxMs: 6e4,
  duplicateIdentityStreakResetMs: 5 * 6e4
};
function normalizeRetryPassBudget(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return TRANSPORT_RETRY_PASS_BUDGET;
  const floored = Math.floor(value);
  return floored >= 1 ? floored : TRANSPORT_RETRY_PASS_BUDGET;
}
function normalizeTransportRetryInterval(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return TRANSPORT_RETRY_INTERVAL_MS;
  }
  return value;
}
function normalizeTransportRetryAttempts(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return TRANSPORT_MAX_RETRY_ATTEMPTS;
  const floored = Math.floor(value);
  return floored >= 1 ? floored : TRANSPORT_MAX_RETRY_ATTEMPTS;
}
function normalizeCongestionStableResetMs(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_TIMING.congestionStableResetMs;
  }
  const floored = Math.floor(value);
  return floored >= 1 ? floored : DEFAULT_TIMING.congestionStableResetMs;
}
function computeReconnectDelayMs(input) {
  const attempt = Number.isFinite(input.attempt) ? Math.max(0, Math.floor(input.attempt)) : 0;
  const streak = Number.isFinite(input.congestionCloseStreak) ? Math.max(0, Math.floor(input.congestionCloseStreak)) : 0;
  const random = Number.isFinite(input.random) ? Math.min(Math.max(input.random, 0), 1) : 0;
  const base = Math.min(
    input.reconnectBaseMs * 2 ** attempt,
    input.reconnectMaxMs
  );
  const congestionFloor = streak > 0 ? Math.min(
    input.congestionBackoffBaseMs * 2 ** (streak - 1),
    input.congestionBackoffMaxMs
  ) : 0;
  return Math.round(Math.max(base, congestionFloor) * (0.7 + random * 0.3));
}
var DeviceLinkRegistrationRemovedError = class extends Error {
};
function classifyConnectionIssue(code, reason, socketErrorMessage) {
  if (code === 4410) return "device-removed";
  if (code === 4409) return "replaced";
  if (code === 4429) return "too-many-connections";
  if (code === 4400 && /version/i.test(reason ?? "")) return "version-mismatch";
  const detail = `${reason ?? ""} ${socketErrorMessage ?? ""}`;
  if (/\b401\b|unauthorized/i.test(detail)) return "auth-failed";
  return null;
}
function isReplacedByAnotherConnection(code, reason) {
  return code === DUPLICATE_CONNECTION_CLOSE_CODE || code === RELAY_RESTART_CLOSE_CODE && reason === RELAY_NOT_CURRENT_CLOSE_REASON;
}
function computeDuplicateIdentityCooldownMs(input) {
  const streak = Number.isFinite(input.streak) ? Math.max(0, Math.floor(input.streak)) : 0;
  if (streak === 0) return 0;
  return Math.min(input.baseMs * 2 ** (streak - 1), input.maxMs);
}
function isPeerResetRetryableRead(env) {
  if (env.kind !== "invoke") return false;
  const payload = env.payload;
  return typeof payload?.channel === "string" && isPeerResetRetryableInvoke(payload.channel, payload.args);
}
var DeviceLinkClient = class _DeviceLinkClient {
  stallDiagnostics = new StallDiagnostics((message) => this.log.info(message));
  receivedDiagnosticBytes = /* @__PURE__ */ new WeakMap();
  receivedReadExpiresAt = /* @__PURE__ */ new WeakMap();
  invokeScheduler = new InvokeScheduler((id2) => {
    const peer = this.peerTransport.get(id2);
    return (this.ws?.bufferedAmount ?? 0) > SOCKET_DATA_LOW_WATER_BYTES || (peer?.pendingBytes ?? 0) > SOCKET_DATA_LOW_WATER_BYTES || (peer?.pending.size ?? 0) >= MAX_TRANSPORT_REASSEMBLIES / 2;
  }, (dst, reason, snapshot) => {
    this.stallDiagnostics.record("admission", { dst: diagnosticRef(dst), reason, ...snapshot, transport: this.transportDiagnostic(dst) });
  }, () => this.monotonicNow());
  opts;
  timing;
  log;
  ws = null;
  status = "stopped";
  stopped = true;
  reconnectAttempt = 0;
  /**
   * 连续 relay 拥塞断连(1013)计数,驱动重连冷却下限(computeReconnectDelayMs)。
   * 与 reconnectAttempt 生命周期刻意不同:attempt 在稳定在线后归零以恢复快速
   * 重连,本计数只在稳定在线、发送压力消退满 congestionStableResetMs 后清零——拥塞信号不因
   * 「重连握手成功」或短稳定窗而失效,否则现场数分钟一踢时 streak 永远是 1。
   * connectNow / restartConnection(用户显式等待的前台恢复/唤醒)清 attempt
   * 但不清本计数:立即重连可以,但若再被踢,冷却按更深一档生效。
   */
  congestionCloseStreak = 0;
  /** 宿主已确认另一台电脑在用同一设备身份；只影响被顶替后的重连等待。 */
  duplicateIdentityCooldown = false;
  /** 冷却开启期间连续被顶替的次数。 */
  replacedCloseStreak = 0;
  /** 下一次 scheduleReconnect 的等待下限；被顶替且冷却开启时设置，用后清零。 */
  replacedReconnectFloorMs = 0;
  /** 冷却中的重连计时器到点时刻；之前的 connectNow 不提前重连。 */
  replacedCooldownUntil = 0;
  /**
   * 连接工厂最近一次失败时服务端给出的重试期限，墙钟与单调钟各记一份到期时刻(0 = 无),任一到点
   * 即解除：墙钟覆盖系统睡眠，单调钟让系统时间回拨也不能把等待拉长到收到时的期限之外。期限前所有
   * 建连入口都在 connect() 入口被推迟；stop/start 不清除，同一条连接重新启动也不能借此提前重试。
   */
  serverRetryWallUntil = 0;
  serverRetryMonotonicUntil = 0;
  congestionSendBudget = new CongestionSendBudget();
  relayRestartRecovery = null;
  localSendPressure = false;
  localSendBudget = new CongestionSendBudget();
  relayBurstBudget = new CongestionSendBudget(
    64,
    RELAY_BURST_INTERVAL_MS,
    false,
    () => this.maxRelayBurstHeadFrames()
  );
  reconnectTimer = null;
  /** 系统睡眠保持期：存在时不排重连(见 suspendForSystemSleep)。 */
  systemSuspendHoldTimer = null;
  reconnectStableTimer = null;
  congestionStableTimer = null;
  handshakeTimer = null;
  /** 连续握手超时次数;任一次 hello-ack 上线即复位(驱动握手窗口自适应放宽)。 */
  handshakeTimeoutStreak = 0;
  pingTimer = null;
  pongMisses = 0;
  /** Measurement state belongs to one online relay socket. */
  relayHeartbeat = null;
  /** 最近一次收到任何有效 relay 帧的时刻；避免把有业务流量的 socket 误判为僵死。 */
  lastInboundAt = 0;
  /**
   * 最近一次收到任一对端经 relay 转发的隧道帧(含可靠 ACK)的时刻。与 lastInboundAt
   * 分开:relay 自身的 pong / presence 只证明到 relay 的上行活着,证明不了转发方向。
   * 仅供 isRelayWideReliableStall 判定「所有对端同时沉默」。
   */
  lastPeerInboundAt = 0;
  networkChangeTimer = null;
  networkProbeTimer = null;
  networkProbeStartedAt = 0;
  networkChangeHintedAt = 0;
  networkProbeNextAllowedAt = 0;
  connectionStartedAt = 0;
  /**
   * Wall-clock deadline of the current attempt's active watchdog (token wait, then
   * each handshake window). Unlike timers it keeps counting through app suspension.
   */
  connectAttemptDeadlineWallAt = 0;
  /** 当前连接的代号,用于丢弃过期 socket 的事件回调 */
  connEpoch = 0;
  /** 本轮连接的最后一条 socket error message(升级失败 401 只在 error 事件里可见) */
  lastSocketErrorMessage = null;
  /** 最近一次分类出的连接问题;online 清除,普通断线保留(重连中 banner 不闪) */
  connectionIssue = null;
  /** 当前连接第一次进入 online 的时刻；用于断开诊断和短命连接判定。 */
  onlineSinceAt = null;
  /** 连续「握手成功但没撑过稳定期」次数；稳定在线后清零。 */
  shortLivedStreak = 0;
  /** 最近一次 hello-ack 声明的 server 能力集(老 server 无该字段 = 空集) */
  serverCapabilities = [];
  /** 最近一次 hello-ack 回的本设备 deviceId(深链等场景需要自我标识) */
  selfDeviceId = null;
  pending = /* @__PURE__ */ new Map();
  relayChallenges = /* @__PURE__ */ new Map();
  relayChallengeBytes = 0;
  relayChallengeFrames = 0;
  /**
   * 每个控制端/被控端各自维护一个 stream。stream 在 relay 重连时保留，
   * 这样未 ACK 的消息可以在重新 openLink 后继续重发；旧 stream 不会混入
   * 新 peer，因为接收端按 streamId 独立去重。
   */
  peerTransport = /* @__PURE__ */ new Map();
  /** 入站 link-open 只记录提议；host 真正 sendLinkAccept 后才提交能力/stream 基线。 */
  pendingInboundLinkOffers = /* @__PURE__ */ new Map();
  /** transport-timeout 重置通知的待重发计时器(per dst,有界重试)。 */
  timeoutCloseNotifyTimers = /* @__PURE__ */ new Map();
  /** 只串行旧协议业务帧；pong / ACK / 可靠 stream 各自独立，不被慢 handler 堵住。 */
  legacyInboundChain = null;
  legacyInboundFrames = 0;
  legacyInboundBytes = 0;
  /** 断线/stop 后旧 handler 可能永不 settle；新连接必须与其队列 bookkeeping 隔离。 */
  legacyInboundGeneration = 0;
  /** presence 是覆盖语义；背压时只保留每个字段的最新值，避免异常逃逸或无界排队。 */
  pendingPresence = null;
  presenceRetryTimer = null;
  // —— host 订阅 ——
  statusHandlers = /* @__PURE__ */ new Set();
  /** 收到「link 未就绪」可靠帧的通知(30s/peer 节流);host 据此主动重建控制链路。 */
  staleLinkHandlers = /* @__PURE__ */ new Set();
  staleLinkNotifiedAt = /* @__PURE__ */ new Map();
  presenceHandlers = /* @__PURE__ */ new Set();
  frameHandlers = /* @__PURE__ */ new Set();
  peerStreamAcceptedHandlers = /* @__PURE__ */ new Set();
  peerSendProgressHandlers = /* @__PURE__ */ new Set();
  inboundPeerReleasedHandlers = /* @__PURE__ */ new Set();
  issueHandlers = /* @__PURE__ */ new Set();
  replacedHandlers = /* @__PURE__ */ new Set();
  peerRouteStateHandlers = /* @__PURE__ */ new Set();
  peerTransportResetHandlers = /* @__PURE__ */ new Set();
  /** relay 判定离线的同账号对端：本地回绝出站调用，按退避窗口放行探测（见 peerOfflineGate.ts）。 */
  peerOfflineGate = new PeerOfflineGate(() => this.monotonicNow());
  /** Avoid emitting the same authoritative route failure once per queued frame. */
  peerOfflineNotifiedGeneration = /* @__PURE__ */ new Map();
  /**
   * relay-error 回带原帧 id；据此把迟到错误归回消息发出时的 peer link 代次。
   * 未决记录受硬上限保护并参与发送背压；成功确认后直接释放，无法确认交付的
   * best-effort / 超时帧移入不占发送额度的近期历史，迟到错误仍能按原代次归属。
   * 跨 socket 时由 resetLinkStateForReconnect 清空；两份账本都不进入 wire protocol。
   */
  outboundRouteGenerationByPeer = /* @__PURE__ */ new Map();
  settledOutboundRouteGenerationByPeer = /* @__PURE__ */ new Map();
  /** Signal request id -> scoped peer, retained for this socket's relay-error correlation. */
  providerShareSignalRouteIds = /* @__PURE__ */ new Map();
  /**
   * 每台同账号设备至多一条直连通道(见 directPath.ts)。只承载已建立可靠链路上的
   * 数据面帧；没有通道或通道失效时，同一批帧照常走 relay。
   */
  directPaths = /* @__PURE__ */ new Map();
  directPeerSupport = /* @__PURE__ */ new Set();
  /** Bounded anonymous diagnostic identities, never credentials, SDP or addresses. */
  directDiagnostics = /* @__PURE__ */ new Map();
  /** Last explicit same-account control status; blocks new outbound RPCs only. */
  remoteControlDisabled = /* @__PURE__ */ new Set();
  sameAccountDirectGrace = /* @__PURE__ */ new Map();
  /** Relay-authenticated provider-share path leases never survive process/account replacement. */
  providerShareDirectLeases = /* @__PURE__ */ new Map();
  /** Local scoped address learned from the relay, not from an untrusted direct frame. */
  providerShareLocalAddresses = /* @__PURE__ */ new Map();
  directNegotiator;
  peerPathHandlers = /* @__PURE__ */ new Set();
  constructor(opts) {
    this.opts = opts;
    if (opts.directRuntime) this.directNegotiator = new DirectLinkNegotiator({
      runtime: opts.directRuntime,
      identity: () => this.selfDeviceId,
      peerDeviceId: (id2) => parseProviderSharePeer(id2)?.deviceId ?? (isScopedPeer(id2) ? null : id2),
      kind: (id2) => isProviderSharePeer(id2) ? "share" : "device",
      shareActivityTracked: true,
      isBusy: (id2) => {
        const peer = this.peerTransport.get(id2);
        return this.opts.isPeerBusy?.(id2) === true || !!peer?.pending.size || [...this.pending.values()].some((p) => p.dst === id2) || !!peer && [...peer.receive.values()].some((s) => s.deliveringSeq !== null || s.bufferedBytes > 0) || this.isOfflineRetainedDirectPath(id2);
      },
      diagnostic: (id2, event) => this.logDirectDiagnostic(id2, event),
      canSignal: (peer) => this.opts.directRuntimeEnabled?.() !== false && this.status === "online" && (!isProviderSharePeer(peer) || this.hasServerCapability(PROVIDER_SHARE_DIRECT_SIGNAL_CAPABILITY)),
      streams: (id2) => {
        const peer = this.peerTransport.get(id2);
        return this.opts.directRuntimeEnabled?.() !== false && !this.stopped && (!isScopedPeer(id2) || this.hasProviderShareDirectLease(id2)) && this.directPeerSupport.has(id2) && peer?.reliable && peer.receiveReady && this.isPeerSendReady(peer) && peer.remoteStreamId ? { local: peer.streamId, remote: peer.remoteStreamId } : null;
      },
      id: createRequestId,
      signal: (dst, payload) => {
        const scoped = isProviderSharePeer(dst);
        const now = performance.now();
        while (this.providerShareSignalRouteIds.size) {
          const first = this.providerShareSignalRouteIds.entries().next().value;
          if (first[1].expiresAt > now) break;
          this.providerShareSignalRouteIds.delete(first[0]);
        }
        if (scoped && (!this.hasServerCapability(PROVIDER_SHARE_DIRECT_SIGNAL_CAPABILITY) || this.providerShareSignalRouteIds.size >= MAX_PROVIDER_SHARE_SIGNAL_ROUTE_IDS)) return;
        const id2 = scoped ? createRequestId() : void 0;
        if (id2) this.providerShareSignalRouteIds.set(id2, { dst, expiresAt: now + PROVIDER_SHARE_SIGNAL_ROUTE_TTL_MS });
        try {
          this.sendBestEffortRoutedEnvelope({
            v: PROTOCOL_VERSION,
            kind: "push",
            id: id2,
            dst,
            payload: { channel: DIRECT_LINK_SIGNAL, payload }
          });
        } catch (err) {
          if (id2) this.providerShareSignalRouteIds.delete(id2);
          throw err;
        }
      },
      attach: (id2, channel2) => this.attachDirectPath(id2, channel2)
    });
    this.invokeResultCache = new InvokeResultCache(opts.transferCodec);
    this.timing = { ...DEFAULT_TIMING, ...opts.timing };
    this.log = opts.logger ?? {
      debug: () => {
      },
      info: () => {
      },
      warn: () => {
      },
      error: () => {
      }
    };
  }
  logDirectDiagnostic(peerId, event) {
    const now = Date.now();
    let entry = this.directDiagnostics.get(peerId);
    const previous = entry?.logged[event.reason];
    if (previous !== void 0 && now - previous < 6e4) return;
    if (!entry) {
      if (this.directDiagnostics.size >= 256) this.directDiagnostics.delete(this.directDiagnostics.keys().next().value);
      const hash = Promise.resolve().then(async () => {
        if (!globalThis.crypto?.subtle) return "unavailable";
        const bytes = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cindy:direct-peer-v1:${peerId}`));
        return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
      }).catch(() => "unavailable");
      entry = { logged: {}, hash };
      this.directDiagnostics.set(peerId, entry);
    }
    entry.logged[event.reason] = now;
    void entry.hash.then((hash) => {
      this.log.info(`direct transport reason=${event.reason} peerHash=${hash} kind=${event.kind} active=${event.active} limit=${event.limit} queued=${event.queued} device=${event.device} share=${event.share} reserved=${event.reserved}`);
    }).catch(() => {
    });
  }
  // ─── 生命周期 ───────────────────────────────────────────────────────────────
  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.reconnectAttempt = 0;
    this.congestionCloseStreak = 0;
    this.replacedCloseStreak = 0;
    void this.connect("start");
  }
  /**
   * 立即重连:清掉挂起的退避计时器并把退避计数归零,马上发起一次连接。
   *
   * 供"用户正在等"的场景(如移动端回到前台)opt-in,绕开指数退避——
   * 不改默认退避曲线(桌面端断线重连仍走 scheduleReconnect 的 1s→30s)。
   * 已 online 时为空操作,不打断健康连接;stopped 时等价于 start()。
   *
   * 拥塞冷却例外(review P1):relay 刚以 1013 拥塞断连、冷却计时器在跑时,
   * 默认**不** un-park，避免「重连 → 重放洪峰 → 再被踢」的循环。
   * 请求等待只订阅状态，不调用此立即重连入口。
   * 只有显式用户意图(移动端回前台)传 overrideCongestionCooldown 保留立即重连;
   * 被 park 的调用方等冷却计时器到点自然重连(封顶 congestionBackoffMaxMs)。
   */
  connectNow(reason = "connect-now", opts) {
    const suspendHeld = this.systemSuspendHoldTimer !== null;
    this.clearSystemSuspendHold();
    if (this.connectionIssue?.kind === "device-removed") return;
    if (this.status === "online") return;
    if (opts?.keepInFlightAttempt && !suspendHeld && this.status === "connecting" && !this.reconnectTimer && Date.now() < this.connectAttemptDeadlineWallAt) {
      this.log.debug(`connectNow(${reason}) kept in-flight connect attempt`);
      return;
    }
    if (this.stopped) {
      this.congestionCloseStreak = 0;
      this.replacedCloseStreak = 0;
    } else if ((this.congestionCloseStreak > 0 || this.relayRestartRecovery === "waiting") && this.reconnectTimer && !opts?.overrideCongestionCooldown) {
      this.log.debug(
        `connectNow(${reason}) parked: relay reconnect delay active (streak=${this.congestionCloseStreak})`
      );
      return;
    } else if (
      // 身份冲突冷却期间，网络变化等自动触发的立即重连会再把另一台电脑顶下去。
      this.reconnectTimer && Date.now() < this.replacedCooldownUntil && !opts?.overrideCongestionCooldown
    ) {
      this.log.debug(
        `connectNow(${reason}) parked: duplicate device identity cool-down (streak=${this.replacedCloseStreak})`
      );
      return;
    }
    this.stopped = false;
    this.reconnectAttempt = 0;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    void this.connect(reason);
  }
  /**
   * 强制重建连接:与 connectNow 的区别是 **online 也重建**。
   *
   * 供「当前 socket 大概率已经半开假活」的场景(系统睡眠唤醒)使用:睡眠期间
   * TCP 对端早已消失,但本端没收到 close/error、心跳也未累计到判死,状态机仍是
   * online —— connectNow 会直接返回,唤醒后的请求继续写进失效 socket 黑洞约一个
   * 判死周期(~45s)。这里无条件走 connect():它自带丢弃旧 socket、fail 掉
   * in-flight 请求、epoch 递增的完整语义;真在线时代价只是一次 1-2s 的重连抖动,
   * 对刚唤醒的空闲会话可接受。stopped 时不拉起(生命周期仍归 start/stop 管)。
   */
  restartConnection(reason = "restart-connection") {
    this.clearSystemSuspendHold();
    if (this.stopped) return;
    this.reconnectAttempt = 0;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.resetLinkStateForReconnect();
    void this.connect(reason);
  }
  /**
   * host 的整体恢复入口(系统唤醒、换网等):作用于本机全部连接。`keepPrimary` 时不重建主连接
   * (见 RoutedDeviceLinkClient);这里只有这一条。
   */
  restartConnections(reason, options) {
    if (!options?.keepPrimary) this.restartConnection(reason);
  }
  /** host 的整体睡眠入口:作用于本机全部连接(与 restartConnections 对称)。 */
  suspendConnectionsForSystemSleep(reason) {
    this.suspendForSystemSleep(reason);
  }
  /**
   * 系统即将睡眠(host 收到平台 suspend 事件):主动以 1001 正常关闭 relay 连接，
   * 让 relay 立即广播本机离线。不这样做时，对端要等可靠层 ACK 超时(~30s)、
   * 重置链路、再过 60s 弃帧才知道本机已不可达；笔记本合盖后每次短暂唤醒
   * (macOS DarkWake 约 15 分钟一次)都会让对端重走一遍，期间发来的推送和请求
   * 全部白等。
   *
   * 故障半径：只关本机这一条 relay 连接，可靠层 pending 按普通断线保留、唤醒后
   * 重放；不碰对端链路状态，不改 wire 协议(relay 对正常关闭本就立即广播离线)。
   * 保持期内不排重连；restartConnection(唤醒)/ connectNow 解除，stop 一并清除；进程
   * 清醒满 SYSTEM_SUSPEND_RECONNECT_HOLD_MS 仍未解除(睡眠被取消、没有唤醒事件)
   * 时自行重连，不会把本机永久留在离线。
   */
  suspendForSystemSleep(reason = "system-suspend") {
    if (this.stopped) return;
    this.clearSystemSuspendHold();
    this.systemSuspendHoldTimer = setTimeout(() => {
      this.systemSuspendHoldTimer = null;
      if (this.stopped) return;
      this.log.info("system suspend hold expired without resume; reconnecting");
      this.connectNow("system-suspend-expired");
    }, SYSTEM_SUSPEND_RECONNECT_HOLD_MS);
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const ws = this.ws;
    this.ws = null;
    this.connEpoch++;
    if (ws) {
      try {
        ws.close(1001, reason);
      } catch {
        closeOrTerminate(ws);
      }
      this.handleDisconnect(1001, reason);
    } else {
      this.setStatus("connecting");
    }
  }
  clearSystemSuspendHold() {
    if (!this.systemSuspendHoldTimer) return;
    clearTimeout(this.systemSuspendHoldTimer);
    this.systemSuspendHoldTimer = null;
  }
  /** host 的整体恢复入口(回到前台等):作用于本机全部连接。 */
  connectAllNow(reason, opts) {
    this.connectNow(reason, opts);
  }
  /** Network changes are hints, not proof of failure. Probe the shared relay,
   * never an individual peer; any valid inbound frame keeps the socket alive.
   * Repeated hints coalesce without postponing detection indefinitely. Foreground
   * and explicit network transitions bypass the successful-probe cooldown. */
  notifyNetworkChanged(options) {
    if (!this.stopped) this.directNegotiator?.networkChanged();
    this.probeRelayAfterHint(options);
  }
  /** Relay reachability is independent of the source and urgency of a hint. */
  probeRelayAfterHint(options) {
    if (this.stopped || this.networkProbeTimer) return;
    this.networkChangeHintedAt = this.monotonicNow();
    if (this.networkChangeTimer) {
      if (!options?.urgent) return;
      clearTimeout(this.networkChangeTimer);
    }
    const delay = options?.urgent ? 0 : Math.max(
      500,
      this.networkProbeNextAllowedAt - this.networkChangeHintedAt
    );
    this.networkChangeTimer = setTimeout(() => {
      this.networkChangeTimer = null;
      if (this.stopped) return;
      if (this.status !== "online") {
        if (this.reconnectTimer) this.connectNow("network-change");
        return;
      }
      if (this.lastInboundAt > this.networkChangeHintedAt) return;
      const epoch = this.connEpoch;
      const socket = this.ws;
      const startedAt = this.monotonicNow();
      this.networkProbeStartedAt = startedAt;
      this.networkProbeTimer = setTimeout(() => {
        this.networkProbeTimer = null;
        if (this.stopped || this.connEpoch !== epoch || this.ws !== socket) return;
        this.log.info(`network probe timed out (elapsedMs=${this.monotonicNow() - startedAt})`);
        this.restartConnection("network-probe-timeout");
      }, Math.max(DEFAULT_TIMING.handshakeTimeoutMs, this.timing.handshakeTimeoutMs));
      try {
        this.sendHeartbeatPing(startedAt);
      } catch {
        this.log.debug("network probe send deferred; waiting for inbound activity");
      }
    }, delay);
  }
  /** A peer timeout is inconclusive when even the shared relay has gone quiet.
   * Use the existing bounded, single-flight network probe before blaming a peer.
   * Any valid relay traffic settles that probe; one silent peer cannot reset a
   * shared connection that is still serving other peers. */
  confirmRelayForPeerTimeout() {
    if (this.status !== "online") return false;
    if (this.monotonicNow() - this.lastInboundAt <= this.timing.pingIntervalMs) return true;
    this.probeRelayAfterHint({ urgent: true });
    return false;
  }
  clearNetworkProbe() {
    if (this.networkChangeTimer) clearTimeout(this.networkChangeTimer);
    if (this.networkProbeTimer) clearTimeout(this.networkProbeTimer);
    this.networkChangeTimer = null;
    this.networkProbeTimer = null;
    this.networkProbeNextAllowedAt = 0;
  }
  /**
   * 有界等待连接就绪。online 立即 resolve;否则订阅状态变化,在 timeoutMs 内
   * 等到 online 就 resolve,超时 / stopped 则 reject(NOT_CONNECTED)。
   *
   * 所有请求共享既有退避和在途握手，不因新请求到达而重置重连节奏；
   * 否则 4429/1012 等断线后的连续请求会反复清掉计时器，放大建连压力。
   * 已 stopped 时不自动拉起连接
   * (start/stop 仍由宿主生命周期掌管),直接快速失败让上层感知。
   */
  waitUntilOnline(timeoutMs) {
    if (this.status === "online") return Promise.resolve();
    if (this.stopped) {
      return Promise.reject(new DeviceLinkError("NOT_CONNECTED", "client stopped"));
    }
    const timeout = timeoutMs ?? this.timing.requestTimeoutMs;
    return new Promise((resolve, reject) => {
      let off = null;
      const settle = (fn) => {
        if (off) {
          off();
          off = null;
        }
        clearTimeout(timer);
        fn();
      };
      const timer = setTimeout(() => {
        settle(() => reject(new DeviceLinkError("NOT_CONNECTED", `not online within ${timeout}ms`)));
      }, timeout);
      off = this.onStatusChange((s) => {
        if (s === "online") settle(resolve);
        else if (s === "stopped") {
          settle(() => reject(new DeviceLinkError("NOT_CONNECTED", "client stopped")));
        }
      });
    });
  }
  /**
   * `retainResultCache`：控制端暂时停连（手机退后台）时保留 invoke 结果缓存，回来后的
   * 重复读取仍能带 `ifNoneMatch` 换 notModified / 增量。缓存只在内存、按目标设备键控，
   * 只在被控端确认标签相同时才被采用，被控端每次都重新授权执行；账号或中转线路变化时
   * 调用方会换一个新的 client。
   */
  stop(options) {
    this.stopConnection(options?.retainResultCache === true);
    this.stallDiagnostics.flush();
  }
  /** 只停这一条连接:中转移除本设备只影响它自己的线路,host 的 stop 才结束整个 client。 */
  stopConnection(retainResultCache = false) {
    for (const [timer, stream] of this.delayedAckTimers) {
      clearTimeout(timer);
      if (stream.delayedAckTimer !== timer) continue;
      stream.delayedAckTimer = null;
      stream.unackedMessages = 0;
      stream.unackedBytes = 0;
      stream.unackedNonPush = false;
    }
    this.delayedAckTimers.clear();
    this.messageReuse.clear();
    this.historyViewDelta.clear();
    if (retainResultCache) this.invokeResultCache.fence();
    else this.invokeResultCache.clear();
    this.invokeDeltaBases.clear();
    this.inboundInvokeTransfer.clear();
    this.inboundInvokeChannels.clear();
    this.outboundLightweightShareInvokes.clear();
    this.inboundInvokeDeadlines.clear();
    this.retiredReadInvokes.clear();
    this.clearSystemSuspendHold();
    if (this.stopped) return;
    this.stopped = true;
    this.directDiagnostics.clear();
    this.clearTimers();
    this.handshakeTimeoutStreak = 0;
    this.failAllPending(new DeviceLinkError("NOT_CONNECTED", "client stopped"));
    for (const [deviceId, channel2] of this.directPaths) this.closeDirectChannel(deviceId, channel2, "stopped");
    this.directPaths.clear();
    this.clearPeerTransport();
    this.congestionSendBudget.reset();
    this.relayRestartRecovery = null;
    this.localSendPressure = false;
    this.localSendBudget.reset();
    this.relayBurstBudget.reset();
    this.pendingInboundLinkOffers.clear();
    this.staleLinkNotifiedAt.clear();
    this.resetLegacyInboundQueue();
    this.clearPendingPresence();
    const ws = this.ws;
    this.ws = null;
    this.connEpoch++;
    if (ws) {
      try {
        ws.close(1e3, "client stopped");
      } catch {
        closeOrTerminate(ws);
      }
    }
    this.log.info(
      `device-link stopped by host (onlineForMs=${this.onlineSinceAt === null ? "never-online" : Math.max(0, Date.now() - this.onlineSinceAt)})`
    );
    this.onlineSinceAt = null;
    this.shortLivedStreak = 0;
    this.setConnectionIssue(null);
    this.setStatus("stopped");
  }
  getStatus() {
    return this.status;
  }
  /** Recovery may have an independent resource connection even when the main
   * account relay is unavailable. The basic client owns just one connection. */
  hasOnlineConnection() {
    return this.status === "online";
  }
  /** Verified outbound handshake, before recovered business frames are delivered. */
  onPeerStreamAccepted(cb) {
    this.peerStreamAcceptedHandlers.add(cb);
    return () => this.peerStreamAcceptedHandlers.delete(cb);
  }
  /** 目标设备是否已完成 link-open / link-accept，可安全进入 streaming tier。 */
  isLinkReady(dst) {
    const peer = this.peerTransport.get(dst);
    return !!peer && this.isPeerSendReady(peer) && peer.receiveReady;
  }
  /** Even unlinked reads queue behind a previously negotiated reliable link. */
  needsLinkRecovery(dst) {
    const peer = this.peerTransport.get(dst);
    return !!peer?.reliable && !this.isPeerSendReady(peer);
  }
  /** Mirror admission uses the existing authorized path; reliable peers still need send readiness. */
  canSendPush(dst) {
    if (this.status !== "online" && !this.hasOfflineDirectPath(dst)) return false;
    const peer = this.peerTransport.get(dst);
    return !peer || !peer.reliable || this.isPeerSendReady(peer);
  }
  /**
   * 本机是否有仍在等该设备回包的**业务**请求(invoke,等 invoke-result)。
   *
   * 供 host 判定「本机确实在控制该设备」这个**方向**:订阅快照是常态判据,但订阅
   * 可能先于在途请求被退掉(用户关掉最后一个会话视图而请求还没回包)。此时迟到的
   * 可靠 invoke-result —— 尤其大结果无法回退成单帧 legacy —— 仍需要重开链路才能
   * 交付,否则只能一路丢弃到请求超时。
   *
   * 刻意**排除协议请求**(link-open,等 link-accept):
   * - 那不是业务意图的证据。用户在 openLink 等 accept 期间关掉最后一个远程会话
   *   窗口时,退订只清订阅引用、不会取消在途的 link-open;把它算作证据会让之后的
   *   before-link 帧继续重开链路,对端接受就凭空多出非用户发起的受控横幅
   *   (review P1)。
   * - 更根本地,host 的重开动作本身就是发 link-open;把它算进来会自我论证,
   *   形成「重开在途 → 因此有权重开」的闭环。
   *
   * 只反映**出站**方向:pending 里只有本机发起、正在等对端响应的请求;对端控制本机
   * 的入站请求不在其中,所以不会把「纯被控端方向」误判成可重开。
   */
  hasPendingRequestsTo(dst) {
    if (this.invokeScheduler.hasQueued(dst)) return true;
    for (const request of this.pending.values()) {
      if (request.dst === dst && request.expectKind === "invoke-result") return true;
    }
    return false;
  }
  /**
   * 本机是否已显式结束对该设备的**出站**控制(closeLink direction='outbound')。
   *
   * 供 host 一票否决自动重开:用户显式断开后,残留的在途请求(尤其走 legacy 路径、
   * 不在可靠 pending 里因而不被 abandonReliablePending 清掉的那些)与残留订阅都不该
   * 再把链路拉起来 —— 否则对端会再次出现非用户发起的受控横幅(review P1)。
   *
   * 只反映出站方向:入站撤权 / 踢控制端(direction='inbound')不置位,互控时仍存续
   * 的主动控制方向保持可恢复。`openLink`(意图续新)与收到 link-accept 时自动清除。
   */
  isOutboundExplicitlyClosed(dst) {
    return this.peerTransport.get(dst)?.outboundExplicitlyClosed === true;
  }
  onStatusChange(cb) {
    this.statusHandlers.add(cb);
    return () => this.statusHandlers.delete(cb);
  }
  /** Current WebSocket connection generation; useful for host-side stale-event guards. */
  getConnectionEpoch() {
    return this.connEpoch;
  }
  /** Current accepted link generation for one peer within the WebSocket lifecycle. */
  getPeerLinkGeneration(deviceId) {
    return this.peerTransport.get(deviceId)?.linkGeneration ?? 0;
  }
  /** Subscribe to typed peer route lifecycle changes (currently authoritative offline). */
  onPeerRouteStateChanged(cb) {
    this.peerRouteStateHandlers.add(cb);
    return () => this.peerRouteStateHandlers.delete(cb);
  }
  /**
   * 被控端：某个控制端被本机主动关掉（撤销、踢出、关闭远控、退出、用户停止），
   * 为它保留的增量基准可以释放。transport-timeout 与普通断线不触发：重连的控制端
   * 仍能沿用基准拿增量。与本机的列表增量基准在同一处释放（`closeLink`）。
   */
  onInboundPeerReleased(cb) {
    this.inboundPeerReleasedHandlers.add(cb);
    return () => this.inboundPeerReleasedHandlers.delete(cb);
  }
  releaseInboundPeer(dst) {
    this.invokeDeltaBases.forgetPeer(dst);
    const prefix = `${dst}\0`;
    for (const key3 of [...this.inboundInvokeDeadlines.keys()]) {
      if (key3.startsWith(prefix)) this.inboundInvokeDeadlines.delete(key3);
    }
    for (const cb of this.inboundPeerReleasedHandlers) {
      try {
        cb(dst);
      } catch (error) {
        this.log.error("inbound peer release handler threw", error);
      }
    }
  }
  /** 订阅单 peer 可靠传输复位；host 恢复只能影响 `change.deviceId`。 */
  onPeerTransportReset(cb) {
    this.peerTransportResetHandlers.add(cb);
    return () => this.peerTransportResetHandlers.delete(cb);
  }
  getConnectionIssue() {
    return this.connectionIssue;
  }
  /** 每次本连接被同一设备身份的另一条连接顶替时通知(不去重)。 */
  onReplaced(cb) {
    this.replacedHandlers.add(cb);
    return () => this.replacedHandlers.delete(cb);
  }
  /**
   * 宿主确认(或撤销)「另一台电脑在用同一设备身份」。开启后被顶替的重连按
   * duplicateIdentityCooldown* 逐次拉长等待；不停止重连，也不影响其它断开原因。
   * 关闭时清零连续计数，已排上的那次重连照常执行。只由宿主在确认冲突后调用：
   * 普通用户被顶替一次仍按原退避立即重连。
   */
  setDuplicateIdentityCooldown(active) {
    if (this.duplicateIdentityCooldown === active) return;
    this.duplicateIdentityCooldown = active;
    if (!active) {
      this.replacedCloseStreak = 0;
      this.replacedReconnectFloorMs = 0;
      this.replacedCooldownUntil = 0;
    }
  }
  /** 订阅连接问题变化(null = 已恢复/清除)。同类问题重复发生只更新时间戳、不重复通知。 */
  onConnectionIssue(cb) {
    this.issueHandlers.add(cb);
    return () => this.issueHandlers.delete(cb);
  }
  onPresenceChanged(cb) {
    this.presenceHandlers.add(cb);
    return () => this.presenceHandlers.delete(cb);
  }
  /**
   * 接入一条到同账号设备的直连通道(直连优先、中继兜底，见 directPath.ts)。
   *
   * 通道只承载该设备已建立可靠链路上的数据面帧与 ACK；link 控制帧、跨账号范围
   * 与未协商可靠传输的对端始终走 relay。通道断开、写入失败或经它发出的帧过期
   * 未确认时，客户端关闭通道，把仍未确认的帧经 relay 重发；接收端按 seq 去重，
   * 不会重复执行。同一设备再次接入会替换旧通道。
   */
  attachDirectPath(deviceId, channel2) {
    const isActive = () => this.directPaths.get(deviceId) === channel2;
    const handle = {
      receive: (text2) => {
        if (isActive()) this.handleDirectFrame(deviceId, text2);
      },
      drained: () => {
        if (isActive()) this.retryPending(deviceId, { ignoreInterval: false, onlyUnsent: true });
      },
      closed: () => {
        if (isActive()) this.detachDirectPath(deviceId, "channel-closed");
      },
      isActive
    };
    if (this.stopped || !deviceId || deviceId === this.selfDeviceId || isScopedPeer(deviceId) && !this.hasProviderShareDirectLease(deviceId)) {
      this.closeDirectChannel(deviceId, channel2, "not-eligible");
      return handle;
    }
    this.detachDirectPath(deviceId, "replaced");
    this.directPaths.set(deviceId, channel2);
    const moved = this.moveRelayPendingToDirect(deviceId);
    this.log.info(`device-link direct path attached dst=${shortDeviceRef(deviceId)}${moved > 0 ? ` resendViaDirect=${moved}` : ""}`);
    this.emitPeerPathChanged({ deviceId, path: "direct" });
    return handle;
  }
  /**
   * 直连接上时，把仍在 relay 上等待确认的帧改经直连重发。累计 ACK 只能按序推进：
   * relay 上的旧帧没到，经直连送达的后续帧就拿不到确认，会被误判为直连超时撤下
   * (2026-11-04 实测：持续的远程 Agent 流量下，局域网直连每次接上 8–10 秒即因
   * ack-timeout 撤下，一小时 34 次)。接收端按 seq 去重，同一帧经两条路径各到一次
   * 也只执行一次。只作用于这一台设备，不重连 relay、不重建链路。
   */
  moveRelayPendingToDirect(deviceId) {
    const peer = this.peerTransport.get(deviceId);
    if (!peer?.reliable || !this.isPeerSendReady(peer)) return 0;
    const moving = [...peer.pending.values()].filter((pending) => pending.sent && pending.path === "relay");
    if (moving.length === 0) return 0;
    this.stallDiagnostics.record("send", {
      outcome: "moved-to-direct",
      dst: diagnosticRef(deviceId),
      moved: moving.length,
      transport: this.transportDiagnostic(deviceId)
    });
    for (const pending of moving) {
      pending.path = void 0;
      pending.sent = false;
      resetReliableSendRound(pending);
    }
    const moved = moving.length;
    void Promise.resolve().then(() => {
      this.retryPending(deviceId, { ignoreInterval: false, onlyUnsent: true });
      const current = this.peerTransport.get(deviceId);
      if (current?.reliable && this.isPeerSendReady(current) && current.pending.size > 0) {
        this.ensureRetryTimer(deviceId);
      }
    });
    return moved;
  }
  /** 该设备的数据面路径：接入了直连通道即为 'direct'(链路就绪后启用)，否则走 relay。 */
  getPeerPath(deviceId) {
    return this.usableDirectPath(deviceId) ? "direct" : "relay";
  }
  /** Fresh, current authority says the peer accepts outbound control again. */
  noteRemoteControlEnabled(deviceId) {
    if (isScopedPeer(deviceId)) return;
    this.remoteControlDisabled.delete(deviceId);
    if (this.opts.backoffOfflineLinkOpen) this.peerOfflineGate.markReachable(deviceId);
  }
  /** Fresh, current authority says the peer refuses outbound control. */
  noteRemoteControlDisabled(deviceId) {
    if (!isScopedPeer(deviceId)) this.remoteControlDisabled.add(deviceId);
  }
  /** Existing, leased data path usable while the relay is reconnecting. */
  hasOfflineDirectPath(deviceId) {
    return !!this.usableDirectPath(deviceId) && this.isLinkReady(deviceId) && (isProviderSharePeer(deviceId) || this.hasSameAccountDirectGrace(deviceId));
  }
  /**
   * Read-only twin of hasOfflineDirectPath for render-time readiness probes.
   * It never expires, detaches, clears pending work or emits peer path changes;
   * the actual send/subscribe paths still perform their own fail-closed checks.
   */
  peekOfflineDirectPath(deviceId) {
    return this.hasRetainedDirectPathReadOnly(deviceId);
  }
  /**
   * Read-only proof that a direct path and its retention lease/grace are still
   * within both clocks. Unlike usableDirectPath this never expires or detaches.
   */
  hasRetainedDirectPathReadOnly(deviceId) {
    if (this.stopped || !this.directPaths.has(deviceId) || !this.isLinkReady(deviceId)) return false;
    if (isProviderSharePeer(deviceId)) {
      const lease = this.providerShareDirectLeases.get(deviceId);
      return !!lease && Date.now() < lease.wallUntil && this.monotonicNow() < lease.monotonicUntil;
    }
    const grace = this.sameAccountDirectGrace.get(deviceId);
    return !!grace && Date.now() < grace.wallUntil && this.monotonicNow() < grace.monotonicUntil;
  }
  /**
   * A healthy data path retained while signaling to this peer is unavailable.
   * Read-only: unlike usableDirectPath/hasSameAccountDirectGrace it never
   * expires or detaches during a capacity scan, so isBusy has no re-entrancy.
   */
  isOfflineRetainedDirectPath(deviceId) {
    if (!this.hasRetainedDirectPathReadOnly(deviceId)) return false;
    if (isProviderSharePeer(deviceId)) return this.status !== "online";
    const grace = this.sameAccountDirectGrace.get(deviceId);
    return !!grace && (this.status !== "online" || grace.peerOffline);
  }
  /** Repeated signaling loss cannot renew the original deadline. */
  retainDirectPathOnSignalingLoss(deviceId, peerOffline = false) {
    if (this.hasOfflineDirectPath(deviceId)) {
      const grace = this.sameAccountDirectGrace.get(deviceId);
      if (grace && peerOffline) grace.peerOffline = true;
      return true;
    }
    if (!this.opts.retainDirectPathsOnRelayLoss || isScopedPeer(deviceId) || this.stopped || !this.usableDirectPath(deviceId) || !this.isLinkReady(deviceId)) return false;
    const wallUntil = Date.now() + DIRECT_PATH_SIGNALING_GRACE_MS;
    const monotonicUntil = this.monotonicNow() + DIRECT_PATH_SIGNALING_GRACE_MS;
    const timer = setTimeout(() => this.expireSameAccountDirectGrace(deviceId), DIRECT_PATH_SIGNALING_GRACE_MS);
    timer.unref?.();
    this.sameAccountDirectGrace.set(deviceId, { wallUntil, monotonicUntil, timer, peerOffline });
    return true;
  }
  hasSameAccountDirectGrace(deviceId) {
    const grace = this.sameAccountDirectGrace.get(deviceId);
    if (!grace) return false;
    if (Date.now() < grace.wallUntil && this.monotonicNow() < grace.monotonicUntil) return true;
    this.expireSameAccountDirectGrace(deviceId);
    return false;
  }
  clearSameAccountDirectGrace(deviceId) {
    const grace = this.sameAccountDirectGrace.get(deviceId);
    if (grace) clearTimeout(grace.timer);
    this.sameAccountDirectGrace.delete(deviceId);
  }
  expireSameAccountDirectGrace(deviceId) {
    const grace = this.sameAccountDirectGrace.get(deviceId);
    if (!grace) return;
    if (this.directPaths.has(deviceId)) {
      this.detachDirectPath(deviceId, "link-closed");
      return;
    }
    this.clearSameAccountDirectGrace(deviceId);
    if (this.status !== "online" || grace.peerOffline) {
      this.invokeScheduler.cancel(deviceId, new DeviceLinkError("NOT_CONNECTED", "direct signaling grace expired"));
      const peer = this.peerTransport.get(deviceId);
      if (peer) this.markPeerLinkDown(peer);
      this.notifyPeerRouteOffline(deviceId, this.getPeerLinkGeneration(deviceId));
    }
  }
  hasProviderShareDirectLease(deviceId) {
    if (!isProviderSharePeer(deviceId)) return false;
    const lease = this.providerShareDirectLeases.get(deviceId);
    if (!lease) return false;
    if (Date.now() < lease.wallUntil && this.monotonicNow() < lease.monotonicUntil) return true;
    this.expireProviderShareDirectLease(deviceId);
    return false;
  }
  usableDirectPath(deviceId) {
    if (this.sameAccountDirectGrace.has(deviceId) && !this.hasSameAccountDirectGrace(deviceId)) return null;
    if (isScopedPeer(deviceId) && !this.hasProviderShareDirectLease(deviceId)) return null;
    return this.directPaths.get(deviceId) ?? null;
  }
  issueProviderShareDirectLease(deviceId) {
    if (!isProviderSharePeer(deviceId) || !this.directPeerSupport.has(deviceId) || !this.providerShareLocalAddresses.has(deviceId)) return;
    this.clearProviderShareDirectLease(deviceId);
    const wallUntil = Date.now() + PROVIDER_SHARE_DIRECT_LEASE_MS;
    const monotonicUntil = this.monotonicNow() + PROVIDER_SHARE_DIRECT_LEASE_MS;
    const timer = setTimeout(() => this.expireProviderShareDirectLease(deviceId), PROVIDER_SHARE_DIRECT_LEASE_MS);
    timer.unref?.();
    this.providerShareDirectLeases.set(deviceId, { wallUntil, monotonicUntil, timer });
  }
  clearProviderShareDirectLease(deviceId) {
    const lease = this.providerShareDirectLeases.get(deviceId);
    if (lease) clearTimeout(lease.timer);
    this.providerShareDirectLeases.delete(deviceId);
  }
  expireProviderShareDirectLease(deviceId) {
    this.clearProviderShareDirectLease(deviceId);
    this.detachDirectPath(deviceId, "link-closed");
    if (this.status !== "online") {
      const peer = this.peerTransport.get(deviceId);
      if (peer) this.markPeerLinkDown(peer);
    }
  }
  /** 订阅直连与 relay 之间的切换；平台据此在切回 relay 后安排重新建立直连。 */
  onPeerPathChanged(cb) {
    this.peerPathHandlers.add(cb);
    return () => this.peerPathHandlers.delete(cb);
  }
  /** 当前 socket 上最近一次心跳往返；离线或还没测到为 null。只供展示。 */
  getRelayRttMs() {
    return this.relayHeartbeat?.lastRelayRttMs ?? null;
  }
  /**
   * 已协商可靠链路的对端快照：数据路径（直连 / 经 relay）、ACK 估出的往返、链路是否双向就绪。
   * 只读本机状态，不发任何帧；给远程连接拓扑页用。rttMs 只在有可靠消息被 ACK 时更新，闲置链路是“最近测得”。
   */
  getPeerLinkSnapshots() {
    const out = [];
    const now = this.monotonicNow();
    const ago = (at) => at === null ? null : Math.max(0, Math.round(now - at));
    for (const [deviceId, peer] of this.peerTransport) {
      if (!peer.reliable) continue;
      out.push({
        deviceId,
        path: this.getPeerPath(deviceId),
        rttMs: peer.rtt.srttMs === null ? null : Math.round(peer.rtt.srttMs),
        open: this.isPeerLinkReady(peer),
        sentAgoMs: ago(peer.lastBusinessSentAt),
        receivedAgoMs: ago(peer.lastBusinessReceivedAt)
      });
    }
    return out;
  }
  notifyPeerRouteOffline(deviceId, linkGeneration) {
    if (!isScopedPeer(deviceId) && linkGeneration === this.getPeerLinkGeneration(deviceId)) {
      this.peerOfflineGate.markOffline(deviceId);
    }
    const notified = this.peerOfflineNotifiedGeneration.get(deviceId);
    if (notified?.connectionEpoch === this.connEpoch && notified.linkGeneration === linkGeneration) {
      return;
    }
    this.peerOfflineNotifiedGeneration.set(deviceId, {
      connectionEpoch: this.connEpoch,
      linkGeneration
    });
    if (this.peerRouteStateHandlers.size === 0) return;
    const change = {
      deviceId,
      state: "offline",
      connectionEpoch: this.connEpoch,
      linkGeneration
    };
    for (const cb of this.peerRouteStateHandlers) {
      try {
        cb(change);
      } catch (err) {
        this.log.error("device-link peer route state handler failed", err);
      }
    }
  }
  notifyPeerTransportReset(deviceId, seq, linkGeneration) {
    if (this.peerTransportResetHandlers.size === 0) return;
    const change = {
      deviceId,
      reason: "ack-timeout",
      connectionEpoch: this.connEpoch,
      linkGeneration,
      seq
    };
    for (const cb of this.peerTransportResetHandlers) {
      try {
        cb(change);
      } catch (err) {
        this.log.error("device-link peer transport reset handler failed", err);
      }
    }
  }
  markPeerRouteOnline(deviceId, linkGeneration) {
    const peer = this.getPeerTransport(deviceId);
    peer.linkGeneration = linkGeneration ?? peer.linkGeneration + 1;
    this.peerOfflineNotifiedGeneration.delete(deviceId);
    return peer.linkGeneration;
  }
  /** 订阅入站隧道帧(invoke / link-open / link-close / push / 未配对的响应帧) */
  onFrame(cb) {
    this.frameHandlers.add(cb);
    return () => this.frameHandlers.delete(cb);
  }
  /**
   * 订阅「收到某设备的可靠帧但本端 link 未就绪」通知(同一设备 30s 节流)。
   * 控制端 host 据此主动重建控制链路(openLink),打破「发送端等 ACK、
   * 接收端等 link」的相互死锁;被控端 host 忽略即可(link 重建由控制端发起)。
   *
   * 这是该事件的**唯一**出口(#1418 与 #1449 曾各自实现一条,同一代码点双发、
   * 两套节流参数)。刻意只报 deviceId、不附带 peer 的 explicitlyClosed:那是双向
   * 共享位(互控时对端仅关闭它控制本机的方向也会置位),不能用来判断本机的出站
   * 方向该不该恢复 —— 方向判据在 host 侧(是否持有该设备的出站订阅)。
   * Return false when the host has no recovery intent; ignored notifications
   * do not consume the per-peer throttle. Other return values mean handled.
   */
  onReliableFrameBeforeLink(cb) {
    this.staleLinkHandlers.add(cb);
    return () => this.staleLinkHandlers.delete(cb);
  }
  notifyReliableFrameBeforeLink(deviceId) {
    if (this.staleLinkHandlers.size === 0) return;
    const now = this.monotonicNow();
    const last = this.staleLinkNotifiedAt.get(deviceId);
    if (last !== void 0 && now - last < STALE_LINK_NOTIFY_THROTTLE_MS) return;
    let handled = false;
    for (const cb of this.staleLinkHandlers) {
      try {
        if (cb(deviceId) !== false) handled = true;
      } catch (err) {
        this.log.error("reliable-frame-before-link handler threw", err);
      }
    }
    if (handled) this.staleLinkNotifiedAt.set(deviceId, now);
  }
  // ─── 出站 API ───────────────────────────────────────────────────────────────
  /** 部分更新本机 presence(开关 / busy);离线时静默忽略(重连时 hello 会带全量) */
  sendPresence(patch) {
    if (this.status !== "online") return;
    this.pendingPresence = { ...this.pendingPresence, ...patch };
    this.flushPendingPresence();
  }
  /** 最近一次 hello-ack 声明的 server 能力(如 SERVER_CAPABILITY_NOTIFY);老 server = 空集。 */
  /** Cross-account scopes this relay has announced; scoped frames are only sent after announcement. */
  scopeSupport() {
    return {
      sharedTask: this.hasServerCapability(SHARED_TASK_RELAY_CAPABILITY),
      providerShare: this.hasServerCapability(PROVIDER_SHARE_RELAY_CAPABILITY)
    };
  }
  hasServerCapability(capability) {
    return this.serverCapabilities.includes(capability);
  }
  /** 承载这个 peer 的连接。只有一条连接时就是自身,见 RoutedDeviceLinkClient。 */
  connectionFor(_peer) {
    return this;
  }
  /** 承载跨账号 peer 的连接:共享任务与供应商分享的可用性看它的状态与能力。 */
  crossAccountConnection() {
    return this;
  }
  /** 订阅独立跨账号连接的状态。跨账号 peer 在主连接上时不触发,onStatusChange 已覆盖。 */
  onSeparateCrossAccountStatus(_cb) {
    return () => {
    };
  }
  /** 订阅独立跨账号连接的连接问题。这条连接的问题不进 onConnectionIssue,不影响主线路的提示。 */
  onSeparateCrossAccountIssue(_cb) {
    return () => {
    };
  }
  /** 最近一次 hello-ack 回的本设备 deviceId(未上线过为 null)。 */
  getSelfDeviceId() {
    return this.selfDeviceId;
  }
  /**
   * 请求 server 给本账号已注册推送 token 的移动设备发系统推送(fire-and-forget)。
   * 返回是否真的发出:离线或 server 未声明 notify capability 时静默跳过返回 false
   * (旧 server 对未知 kind 是静默黑洞，capability gate 是本地协议包的兼容要求)。
   * 失败(RATE_LIMITED / BAD_REQUEST)由 relay-error 帧回报,经 onFrame 交 host 记日志。
   */
  sendNotify(payload) {
    if (this.status !== "online") return false;
    if (!this.serverCapabilities.includes(SERVER_CAPABILITY_NOTIFY)) return false;
    this.sendEnvelope({
      v: PROTOCOL_VERSION,
      kind: "notify",
      id: createRequestId(),
      payload
    });
    return true;
  }
  admitPeerRequest(dst) {
    if (this.peerOfflineGate.isGated(dst)) {
      if (this.directPaths.has(dst)) this.peerOfflineGate.markReachable(dst);
      else if (this.peerOfflineGate.admit(dst) === "blocked") {
        throw new DeviceLinkError("DEVICE_OFFLINE", "target device offline");
      }
    }
  }
  /** 控制端:向目标设备发起 link-open,等待 link-accept */
  async openLink(dst, payload, timeoutMs) {
    this.getPeerTransport(dst).outboundExplicitlyClosed = false;
    if (this.opts.backoffOfflineLinkOpen) this.admitPeerRequest(dst);
    const linkPayload = this.addLocalCapabilities(dst, payload);
    const id2 = createRequestId();
    const attestation = this.opts.transportAttestation?.(dst, id2);
    const env = await this.request(
      { v: PROTOCOL_VERSION, kind: "link-open", id: id2, dst, payload: attestation && isRecord2(linkPayload) ? { ...linkPayload, transportAttestation: attestation } : linkPayload },
      "link-accept",
      timeoutMs
    );
    return env.payload;
  }
  /**
   * 任一端:解除控制链路(fire-and-forget)。
   *
   * `direction` 声明本次关闭的是哪个控制方向(PeerTransportState 按 deviceId
   * 共享两方向,互控时必须区分):
   * - 'outbound'(默认):本机主动结束**控制对方**(closeRemoteLink / mobile 断开)。
   *   置 outboundExplicitlyClosed —— 此后迟到的 transport-timeout 被拦截,
   *   不再自动重建用户关掉的控制链。
   * - 'inbound':本机结束**对方对本机的控制**(撤权/踢控制端)。不碰
   *   outboundExplicitlyClosed —— 若本机仍在主动控制对方,对方发来的
   *   transport-timeout 仍应触发重建,保留可恢复的主动控制方向。
   */
  closeLink(dst, reason, direction = "outbound") {
    this.cancelTimeoutCloseNotify(dst);
    this.pendingInboundLinkOffers.delete(dst);
    const peer = this.peerTransport.get(dst);
    if (direction === "inbound" && reason !== "transport-timeout") this.releaseInboundPeer(dst);
    if (direction === "inbound") {
      if (isProviderSharePeer(dst)) {
        this.clearProviderShareDirectLease(dst);
        this.detachDirectPath(dst, "link-closed");
      }
      if (peer) {
        this.cancelPendingLinkConfirmation(dst, peer, true);
        peer.linkAcceptedInbound = false;
      }
    } else {
      const localCloseError = new DeviceLinkError("LINK_NOT_OPEN", `control link closed locally (${reason})`);
      this.listingReadCoalescer.cancelPeer(dst, localCloseError);
      this.retiredReadInvokes.clear(dst);
      this.cancelRelayQueuedControl(dst);
      this.rejectPendingLinkOpen(
        dst,
        "LINK_NOT_OPEN",
        `control link closed locally (${reason})`
      );
      if (peer) {
        this.markPeerLinkDown(peer);
        peer.explicitlyClosed = true;
        peer.unlinkedLegacyResponseIds.clear();
        peer.linkAcceptedInbound = false;
        peer.outboundExplicitlyClosed = true;
        peer.reliable = false;
        peer.remoteStreamId = null;
        peer.remoteBaseSeq = 1;
        peer.receive.clear();
        this.abandonReliablePending(dst, `control link closed locally (${reason})`);
      }
    }
    this.detachDirectPath(dst, "link-closed");
    if (this.status !== "online") return;
    try {
      this.sendBestEffortRoutedEnvelope({
        v: PROTOCOL_VERSION,
        kind: "link-close",
        dst,
        payload: { reason }
      });
    } catch (err) {
      this.log.debug(`link-close notification failed for ${shortDeviceRef(dst)}`, err);
    }
  }
  /** 控制端:远程 invoke,等待 invoke-result */
  async invoke(dst, payload, timeoutMs, options) {
    if (this.status !== "online" && !this.hasOfflineDirectPath(dst)) {
      throw new DeviceLinkError("NOT_CONNECTED", "not connected to relay");
    }
    this.admitPeerRequest(dst);
    const priority = resolveInvokePriority(payload.channel, options?.background, payload.args);
    const effectiveTimeoutMs = timeoutMs ?? this.timing.requestTimeoutMs;
    const queuedAt = this.monotonicNow();
    const slotBudgetMs = Math.min(effectiveTimeoutMs, 3e4);
    const executeWire = async (wirePayload, wireTimeoutMs, hooks) => {
      const requestId = createRequestId();
      const effectiveSlotBudgetMs = Math.min(wireTimeoutMs ?? this.timing.requestTimeoutMs, 3e4);
      const admissionMs = Math.round(this.monotonicNow() - queuedAt);
      hooks.checkBeforeSend();
      if (wirePayload.channel === "git-context:github-read" && !this.getPeerTransport(dst).supportsGithubRead) {
        return { ok: false, error: { code: "IPC_ERROR", message: "GITHUB_READ_UNSUPPORTED: update the target computer to use GitHub queries" } };
      }
      if (resolveInvokePriority(wirePayload.channel, options?.background, wirePayload.args) === "background" && (this.networkProbeTimer || this.networkChangeTimer && this.lastInboundAt <= this.networkChangeHintedAt)) {
        throw new DeviceLinkError("BACKPRESSURE", "background refresh paused while checking relay connectivity");
      }
      let decodeStarted = 0;
      let sentId = requestId;
      let requestWritten = false;
      const noteRequestWritten = () => {
        if (requestWritten) return;
        requestWritten = true;
        try {
          options?.onRequestWritten?.();
        } catch (error) {
          this.log.debug("device-link onRequestWritten callback failed", error);
        }
      };
      const sentAt = this.monotonicNow();
      const attempt = async (id2, fullHistory, timeout) => {
        const reuse = this.messageReuse.prepare(dst, wirePayload);
        const delta = isScopedPeer(dst) ? null : this.historyViewDelta.prepare(dst, reuse.payload, fullHistory);
        const tagged = requestSessionTagCatalog(delta?.payload ?? reuse.payload);
        const transfer = isScopedPeer(dst) ? null : this.invokeResultCache.prepare(dst, tagged, options?.noResultCache);
        const retired = isScopedPeer(dst) ? void 0 : this.retiredReadInvokes.peek(dst);
        let outboundPayload = transfer?.payload ?? tagged;
        if (retired && retired.length > 0) {
          outboundPayload = {
            ...outboundPayload,
            transfer: { ...outboundPayload.transfer, retired }
          };
        }
        const env = await this.request(
          { v: PROTOCOL_VERSION, kind: "invoke", dst, payload: outboundPayload },
          "invoke-result",
          timeout,
          true,
          { id: id2, admissionMs, source: options?.diagnosticSource ?? "client", operation: diagnosticOperation(wirePayload) },
          id2 === requestId ? hooks.canRerouteBeforeWrite : void 0,
          {
            onFirstWrite: retired && retired.length > 0 || options?.onRequestWritten ? () => {
              if (retired && retired.length > 0) this.retiredReadInvokes.acknowledge(dst, retired);
              noteRequestWritten();
            } : void 0,
            onCreatedControls: hooks.setUnderlyingControls
          }
        );
        this.reportInvokeMetric(wirePayload, env.payload);
        decodeStarted = this.monotonicNow();
        const result = transfer ? await transfer.decode(env.payload, (timing) => this.reportInvokeDecode(wirePayload, timing)) : env.payload;
        if (transfer?.retryWithoutBase()) return { result, retry: "remaining-budget" };
        if (!result.ok) return { result };
        const restored = reuse.decode(decodeModelSpeedPayload(wirePayload.channel, decodeSessionTagCatalog(wirePayload.channel, result.result)));
        try {
          return { result: { ...result, result: delta ? delta.decode(restored) : restored } };
        } catch (error) {
          if (!isHistoryViewDeltaMiss(error)) throw error;
          this.log.debug(`device-link history delta miss dst=${dst.slice(0, 8)}: ${error.message}`);
          return { retry: "full-timeout", error };
        }
      };
      let outcome = await attempt(requestId, false, wireTimeoutMs);
      if (outcome.retry) {
        const remainingMs = effectiveSlotBudgetMs - Math.round(this.monotonicNow() - sentAt);
        const timeout = outcome.retry === "full-timeout" ? wireTimeoutMs : remainingMs;
        if (outcome.retry === "full-timeout" || remainingMs >= 100) {
          hooks.checkBeforeRetry();
          sentId = createRequestId();
          outcome = await attempt(sentId, outcome.retry === "full-timeout", timeout);
        }
      }
      const decodeMs = Math.round(this.monotonicNow() - decodeStarted);
      if (decodeMs >= 250) this.stallDiagnostics.record("decode", { request: diagnosticRef(sentId), channel: diagnosticChannel(wirePayload.channel), decodeMs });
      if (!("result" in outcome)) throw outcome.error;
      return outcome.result;
    };
    const logAdmissionError = (error) => {
      if (error instanceof DeviceLinkError && error.code === "BACKPRESSURE" && !error.inFlight) {
        this.log.debug(`device-link invoke admission failed dst=${shortDeviceRef(dst)} channel=${payload.channel} priority=${priority} elapsedMs=${Math.round(this.monotonicNow() - queuedAt)} reason=${error.message}`);
      }
      throw error;
    };
    if (!bypassInvokeScheduling(payload)) {
      const scopeKey = `${this.connEpoch}\0${this.opts.frameAuth?.()?.peerChallenge ? "signed" : "plain"}`;
      const coalesced = this.listingReadCoalescer.run(
        scopeKey,
        dst,
        payload,
        priority,
        effectiveTimeoutMs,
        options,
        (flightPriority, flightSlotBudgetMs, exec) => this.invokeScheduler.run(
          dst,
          flightPriority,
          flightSlotBudgetMs,
          exec,
          { channel: payload.channel, request: createRequestId(), source: options?.diagnosticSource ?? "client" }
        ),
        (ctx) => executeWire(ctx.payload, ctx.timeoutMs, {
          checkBeforeSend: () => {
          },
          checkBeforeRetry: () => ctx.recheckBeforeRetry(),
          canRerouteBeforeWrite: ctx.canRerouteBeforeWrite,
          setUnderlyingControls: (controls) => ctx.setUnderlyingControls(controls)
        })
      );
      if (coalesced) return coalesced.catch(logAdmissionError);
    }
    const directGuards = () => {
      options?.preSend?.();
      options?.beforeDispatch?.();
    };
    const send = () => executeWire(payload, timeoutMs, {
      checkBeforeSend: directGuards,
      checkBeforeRetry: directGuards,
      canRerouteBeforeWrite: options?.canRerouteBeforeWrite
    });
    return (bypassInvokeScheduling(payload) ? send() : this.invokeScheduler.run(
      dst,
      priority,
      slotBudgetMs,
      send,
      { channel: payload.channel, request: createRequestId(), source: options?.diagnosticSource ?? "client" }
    )).catch(logAdmissionError);
  }
  /** 被控端:回 invoke-result(对应入站 invoke 的 id) */
  sendInvokeResult(dst, requestId, payload) {
    if (this.isInboundReadInvokeExplicitlyRetired(dst, requestId)) {
      this.log.debug(
        `dropping retired read invoke-result before enqueue dst=${shortDeviceRef(dst)} request=${requestId.slice(0, 8)}`
      );
      this.peerTransport.get(dst)?.unlinkedLegacyResponseIds.delete(requestId);
      return;
    }
    const encodeStarted = this.monotonicNow();
    const transfer = this.opts.transferCodec ? this.inboundInvokeTransfer.get(dst, requestId) : void 0;
    if (transfer) payload = encodeInvokeResultTransfer(transfer, payload, this.opts.transferCodec, { src: dst, bases: this.invokeDeltaBases });
    const peer = this.peerTransport.get(dst);
    const encodeMs = Math.round(this.monotonicNow() - encodeStarted);
    if (encodeMs >= 250) this.stallDiagnostics.record("encode", { request: diagnosticRef(requestId), dst: diagnosticRef(dst), encodeMs });
    const env = { v: PROTOCOL_VERSION, kind: "invoke-result", id: requestId, dst, payload };
    if (peer?.reliable && !this.isPeerSendReady(peer) && this.status === "online") {
      try {
        this.sendPeerEnvelope(env);
      } catch (err) {
        if (!(err instanceof DeviceLinkError && err.code === "BACKPRESSURE")) throw err;
        try {
          this.sendBestEffortRoutedEnvelope(env);
        } catch (directError) {
          if (directError instanceof DeviceLinkError && directError.code === "PAYLOAD_TOO_LARGE") throw err;
          throw directError;
        }
        peer.unlinkedLegacyResponseIds.delete(requestId);
        return;
      }
      try {
        this.sendBestEffortRoutedEnvelope(env);
        peer.unlinkedLegacyResponseIds.delete(requestId);
      } catch (err) {
        if (!(err instanceof DeviceLinkError && err.code === "PAYLOAD_TOO_LARGE")) {
          this.log.debug("unlinked result direct send failed; reliable copy retained", err);
        }
      }
      return;
    }
    const allowClosedLegacyResponse = peer?.unlinkedLegacyResponseIds.has(requestId) === true;
    this.sendPeerEnvelope(env, allowClosedLegacyResponse);
    if (allowClosedLegacyResponse) peer?.unlinkedLegacyResponseIds.delete(requestId);
  }
  /** 被控端:回 link-accept。返回 true 表示这是当前入站链路已应答过的同一 link-open，只原样重发了那个 accept。 */
  sendLinkAccept(dst, requestId, payload) {
    const accepted = this.peerTransport.get(dst);
    const previousAccept = accepted?.acceptedInboundLinkOpen;
    if (accepted && previousAccept?.requestId === requestId && accepted.linkAcceptedInbound) {
      if (this.pendingInboundLinkOffers.get(dst)?.requestId === requestId) this.pendingInboundLinkOffers.delete(dst);
      this.sendBestEffortRoutedEnvelope(previousAccept.envelope);
      this.log.info(`device-link re-sent link-accept for a repeated link-open src=${shortDeviceRef(dst)} request=${requestId.slice(0, 8)}`);
      return true;
    }
    const offer = this.pendingInboundLinkOffers.get(dst);
    const matchingOffer = offer?.requestId === requestId ? offer : void 0;
    const peerSupportsReliable = Array.isArray(matchingOffer?.capabilities) && matchingOffer.capabilities.includes(DEVICE_LINK_CAPABILITY_RELIABLE_TRANSPORT);
    const peerSupportsLinkConfirm = peerSupportsReliable && matchingOffer.capabilities.includes(DEVICE_LINK_CAPABILITY_RELIABLE_LINK_CONFIRM);
    const peer = this.getPeerTransport(dst);
    if (peerSupportsReliable) {
      this.retireExpiredInvokeResults(dst, peer, false);
      this.dropDiscardablePendingPrefix(dst, peer, false, "before link re-establishment replay");
    }
    this.beginRecoveryTrace(dst, requestId);
    const linkGeneration = peer.linkGeneration + 1;
    const accept = {
      v: PROTOCOL_VERSION,
      kind: "link-accept",
      id: requestId,
      dst,
      payload: {
        ...payload,
        ...this.opts.transportAttestation ? { transportAttestation: this.opts.transportAttestation(dst, requestId) } : {},
        ...peerSupportsReliable ? {
          capabilities: this.mergeCapabilities(payload?.capabilities, [
            ...this.opts.transportCapabilities?.() ?? [],
            DEVICE_LINK_CAPABILITY_RELIABLE_TRANSPORT,
            ...this.directNegotiator && this.opts.directRuntimeEnabled?.() !== false && (!isScopedPeer(dst) || isProviderSharePeer(dst) && matchingOffer?.capabilities?.includes(PROVIDER_SHARE_DIRECT_CAPABILITY)) ? [DIRECT_LINK_CAPABILITY] : [],
            ...this.directNegotiator && this.opts.directRuntimeEnabled?.() !== false && isProviderSharePeer(dst) && matchingOffer?.capabilities?.includes(PROVIDER_SHARE_DIRECT_CAPABILITY) ? [PROVIDER_SHARE_DIRECT_CAPABILITY] : [],
            ...peerSupportsLinkConfirm ? [DEVICE_LINK_CAPABILITY_RELIABLE_LINK_CONFIRM] : [],
            ...!isScopedPeer(dst) ? this.transportEncodingCapabilities() : []
          ]),
          transportStreamId: peer.streamId,
          transportBaseSeq: this.getTransportBaseSeq(peer)
        } : {}
      }
    };
    const linkAcceptId = this.sendRoutedEnvelope(accept, linkGeneration);
    this.markPeerRouteOnline(dst, linkGeneration);
    this.logRecoveryStage(dst, "link-accept-sent");
    if (!peerSupportsLinkConfirm && linkAcceptId) {
      this.settleOutboundRouteAttemptsForId(dst, linkAcceptId);
    }
    if (matchingOffer) {
      this.pendingInboundLinkOffers.delete(dst);
      this.setPeerCapabilities(
        dst,
        matchingOffer.capabilities,
        matchingOffer.transportStreamId,
        matchingOffer.transportBaseSeq
      );
      if (peerSupportsReliable) this.issueProviderShareDirectLease(dst);
    } else {
      this.setPeerPushDeflate(dst, peer, []);
    }
    peer.linkAcceptedInbound = true;
    peer.duplicateOpenRepair = null;
    peer.acceptedInboundLinkOpen = { requestId, envelope: accept };
    if (peerSupportsReliable) {
      const resume = this.planReliableSendResume(peer);
      this.commitReliableReceiveReady(dst, peer);
      if (peerSupportsLinkConfirm) {
        this.beginReliableLinkConfirmation(dst, peer, requestId, resume);
      } else {
        this.commitReliableSendResume(dst, peer, resume);
      }
    }
    return false;
  }
  /** 被控端:广播转发 push 帧(fire-and-forget;失败由上层缓冲策略兜底) */
  sendPush(dst, channel2, payload, ownerStamp) {
    payload = encodeModelSpeedPayload(channel2, payload);
    if (this.status !== "online" && !this.hasOfflineDirectPath(dst)) return;
    let pushPayload = {
      channel: channel2,
      payload,
      ...ownerStamp ? { ownerStamp } : {}
    };
    if (channel2 === DEVICE_LINK_TRANSPORT_ACK_CHANNEL) {
      this.sendBestEffortRoutedEnvelope({
        v: PROTOCOL_VERSION,
        kind: "push",
        dst,
        payload: pushPayload
      });
      return;
    }
    const codec = this.opts.transferCodec;
    const peer = this.peerTransport.get(dst);
    if (codec?.deflateRawBase64 && peer?.reliable && peer.pushDeflateDict !== void 0 && !peer.explicitlyClosed && !isScopedPeer(dst)) {
      pushPayload = encodePushTransfer(pushPayload, codec, peer.pushDeflateDict);
    }
    this.sendPeerEnvelope({ v: PROTOCOL_VERSION, kind: "push", dst, payload: pushPayload });
  }
  /**
   * 指定 peer 可靠发送队列中未确认的逻辑消息数(0 = 无积压或未建立可靠传输)。
   * 供上层做**软背压**:可整流的状态镜像流量(如会话活动快照)在窗口
   * (MAX_TRANSPORT_PENDING_MESSAGES)被占满、BACKPRESSURE 变成硬失败之前提前停手,
   * 给 invoke-result 等控制面帧留出余量。只读,不改变任何传输状态。
   */
  getReliableSendQueueDepth(dst) {
    return this.peerTransport.get(dst)?.pending.size ?? 0;
  }
  /**
   * `getReliableSendQueueDepth(dst)` 的每次下降是否都会触发 `onPeerSendProgress(dst)`。
   * Device Link 的队列深度来自可靠窗口 `pending` 条数，每次 ACK / 清理都会主动回调，因此恒为 true。
   */
  hasReliableSendProgress(_dst) {
    return true;
  }
  /** 对端可靠发送队列因 ACK 推进或建链恢复腾出空间时回调，供上层暂存整流队列解除停滞挂起。 */
  onPeerSendProgress(cb) {
    this.peerSendProgressHandlers.add(cb);
    return () => {
      this.peerSendProgressHandlers.delete(cb);
    };
  }
  emitPeerSendProgress(peer) {
    for (const cb of this.peerSendProgressHandlers) {
      try {
        cb(peer);
      } catch (err) {
        this.log.error("device-link peer send progress handler threw", err);
      }
    }
  }
  // ─── 内部:请求配对 ─────────────────────────────────────────────────────────
  invokeMetricChannel(payload) {
    return this.opts.invokeMetrics?.label?.(payload.channel, payload.args) ?? payload.channel;
  }
  reportInvokeMetric(payload, result) {
    try {
      if (!this.opts.invokeMetrics?.enabled()) return;
      const channel2 = this.invokeMetricChannel(payload);
      this.opts.invokeMetrics.record(result === void 0 ? { channel: channel2, phase: "sent" } : {
        channel: channel2,
        phase: "result",
        payloadBytes: byteLength(JSON.stringify(result)),
        notModified: result.ok && result.transfer?.notModified === true,
        gzip: result.ok && typeof result.transfer?.gzipBase64 === "string",
        delta: result.ok && result.transfer?.delta !== void 0
      });
    } catch {
    }
  }
  reportInvokeDecode(payload, timing) {
    try {
      if (!this.opts.invokeMetrics?.enabled()) return;
      this.opts.invokeMetrics.record({ channel: this.invokeMetricChannel(payload), phase: "decoded", ...timing });
    } catch {
    }
  }
  /** 发送请求帧并等待同 id 响应;同 id relay-error 转成 DeviceLinkError reject */
  request(env, expectKind, timeoutMs, allowPeerResetRetry = true, diagnostic, canRerouteBeforeWrite, lifecycle) {
    if (env.dst && this.remoteControlDisabled.has(env.dst)) {
      return Promise.reject(new DeviceLinkError("REMOTE_DISABLED", "remote control is disabled by the target"));
    }
    if (this.status !== "online" && !(env.kind === "invoke" && env.dst && this.hasOfflineDirectPath(env.dst))) {
      return Promise.reject(new DeviceLinkError("NOT_CONNECTED", "not connected to relay"));
    }
    const id2 = diagnostic?.id ?? env.id ?? createRequestId();
    const timeout = timeoutMs ?? this.timing.requestTimeoutMs;
    const startedAt = Date.now();
    const startedMonotonicAt = this.monotonicNow();
    let firstWriteAt;
    const sendWaitMs = env.kind === "invoke" ? Math.min(timeout, REQUEST_SEND_WAIT_MAX_MS) : timeout;
    let deadlineMonotonicAt = startedMonotonicAt + sendWaitMs;
    let deadlineWallAt = startedAt + sendWaitMs;
    const requestDescription = `${this.describeRequest(env, expectKind)} request=${id2.slice(0, 8)}`;
    const invokePayload = env.kind === "invoke" ? env.payload : void 0;
    const slowRequestMs = SLOW_REQUEST_WARN_MS + (invokePayload ? invokeIntendedHoldMs(invokePayload.channel, invokePayload.args) : 0);
    const logFinished = (outcome, err, frame, transportSnapshot) => {
      const elapsedMs = Math.max(0, Math.round(this.monotonicNow() - startedMonotonicAt));
      const wallElapsedMs = Math.max(0, Date.now() - startedAt);
      const replyBytes = frame ? this.receivedDiagnosticBytes.get(frame) : void 0;
      if (outcome === "timeout" || elapsedMs >= slowRequestMs || (replyBytes ?? 0) >= 256 * 1024) {
        this.stallDiagnostics.record("request", {
          request: diagnosticRef(id2),
          dst: diagnosticRef(env.dst),
          channel: diagnosticChannel(env.payload?.channel ?? env.kind),
          operation: diagnostic?.operation,
          source: diagnostic?.source,
          outcome,
          elapsedMs,
          wallElapsedMs,
          admissionMs: diagnostic?.admissionMs ?? 0,
          firstWriteWaitMs: firstWriteAt === void 0 ? null : Math.round(firstWriteAt - startedMonotonicAt),
          afterFirstWriteMs: firstWriteAt === void 0 ? null : Math.round(this.monotonicNow() - firstWriteAt),
          replyBytes: replyBytes ?? null,
          transport: transportSnapshot ?? (env.dst ? this.transportDiagnostic(env.dst) : void 0),
          admission: env.dst ? this.invokeScheduler.snapshot(env.dst) : void 0
        });
      }
      const stages = firstWriteAt === void 0 ? " firstWrite=none" : ` firstWriteWaitMs=${Math.round(firstWriteAt - startedMonotonicAt)} afterFirstWriteMs=${Math.round(this.monotonicNow() - firstWriteAt)}`;
      if (outcome === "timeout") {
        this.log.warn(`device-link request timeout ${requestDescription} elapsed=${elapsedMs}ms${stages} wallElapsedMs=${wallElapsedMs}`);
        return;
      }
      if (outcome === "error") {
        if (err?.code !== "NOT_CONNECTED" || elapsedMs >= SLOW_REQUEST_WARN_MS) {
          this.log.debug(
            `device-link request failed ${requestDescription} code=${err?.code ?? "UNKNOWN"} elapsed=${elapsedMs}ms${stages}`
          );
        }
        return;
      }
      if (elapsedMs >= slowRequestMs) {
        this.log.debug(`device-link request slow ${requestDescription} elapsed=${elapsedMs}ms${stages}`);
      }
    };
    return new Promise((resolve, reject) => {
      const expire = () => {
        if (!this.pending.delete(id2)) return;
        const transportSnapshot = env.dst ? this.transportDiagnostic(env.dst) : void 0;
        clearTimeout(timer);
        if (env.dst) this.settleOutboundRouteAttemptsForId(env.dst, id2);
        if (env.kind === "invoke" && firstWriteAt === void 0) {
          this.stallDiagnostics.countRelayTraffic(backlogLabel(env), "beforeWriteTimeouts");
        }
        if (env.dst && env.kind === "invoke") {
          this.dropReliablePendingForRequest(env.dst, id2);
          if (firstWriteAt !== void 0 && !isScopedPeer(env.dst) && invokePayload && isPeerResetRetryableReadChannel(invokePayload.channel)) {
            this.retiredReadInvokes.note(env.dst, id2);
          }
        }
        logFinished("timeout", void 0, void 0, transportSnapshot);
        const err = firstWriteAt === void 0 ? new DeviceLinkError("BACKPRESSURE", `request expired before socket write within ${sendWaitMs}ms`) : new DeviceLinkError("INVOKE_TIMEOUT", `no ${expectKind} within ${timeout}ms after first socket write`);
        err.inFlight = firstWriteAt !== void 0;
        reject(err);
      };
      let timer = setTimeout(expire, sendWaitMs);
      const pendingRequest = {
        expireIfOverdue: () => {
          if (this.monotonicNow() < deadlineMonotonicAt && Date.now() < deadlineWallAt) return false;
          expire();
          return true;
        },
        noteFirstWrite: () => {
          if (firstWriteAt !== void 0) return;
          firstWriteAt = this.monotonicNow();
          lifecycle?.onFirstWrite?.();
          if (env.kind === "invoke") this.reportInvokeMetric(env.payload);
          deadlineMonotonicAt = Math.min(firstWriteAt + timeout, startedMonotonicAt + sendWaitMs + timeout);
          deadlineWallAt = Math.min(Date.now() + timeout, startedAt + sendWaitMs + timeout);
          clearTimeout(timer);
          timer = setTimeout(expire, Math.max(0, Math.min(
            deadlineMonotonicAt - this.monotonicNow(),
            deadlineWallAt - Date.now()
          )));
          pendingRequest.timer = timer;
        },
        hasWritten: () => firstWriteAt !== void 0,
        resolve: (frame) => {
          clearTimeout(timer);
          logFinished("ok", void 0, frame);
          resolve(frame);
        },
        reject: (err) => {
          clearTimeout(timer);
          const failure = new DeviceLinkError(err.code, err.message);
          failure.inFlight = firstWriteAt !== void 0;
          logFinished("error", failure);
          reject(failure);
        },
        timer,
        expectKind,
        dst: env.dst,
        channel: invokePayload?.channel,
        linkGeneration: env.dst ? this.getPeerLinkGeneration(env.dst) : void 0
      };
      const relaySigningSession = this.opts.frameAuth?.()?.peerChallenge?.session;
      if (env.kind === "link-open" && relaySigningSession) {
        pendingRequest.relayLinkRetry = { envelope: { ...env, id: id2 }, session: relaySigningSession };
      }
      if (env.kind === "link-open") pendingRequest.lostLinkOpen = { envelope: { ...env, id: id2 }, resent: false };
      const roundedReadTimeoutMs = Number.isFinite(timeout) ? Math.ceil(timeout) : Number.POSITIVE_INFINITY;
      if (env.kind === "invoke" && env.dst && !isScopedPeer(env.dst) && invokePayload && isPeerResetRetryableReadChannel(invokePayload.channel) && roundedReadTimeoutMs > 0 && roundedReadTimeoutMs <= MAX_TRANSPORT_READ_DEADLINE_MS) {
        pendingRequest.readDeadlineAfterWriteMs = roundedReadTimeoutMs;
        pendingRequest.firstWrittenMonotonicAt = () => firstWriteAt;
      }
      this.pending.set(id2, pendingRequest);
      if (env.kind === "invoke" && env.dst && isProviderSharePeer(env.dst) && invokePayload && SHARE_LIGHTWEIGHT_INVOKE_CHANNELS.has(invokePayload.channel)) {
        this.rememberOutboundLightweightShareInvoke(env.dst, id2);
      }
      lifecycle?.onCreatedControls?.({
        cancel: () => {
          if (this.pending.get(id2) === pendingRequest) expire();
        },
        isInFlight: () => firstWriteAt !== void 0
      });
      if (allowPeerResetRetry && this.opts.peerResetReadRetry === true && env.dst && isPeerResetRetryableRead(env)) {
        pendingRequest.retryAfterPeerReset = () => {
          if (this.pending.get(id2) !== pendingRequest) return;
          this.pending.delete(id2);
          clearTimeout(timer);
          this.settleOutboundRouteAttemptsForId(env.dst, id2);
          this.dropReliablePendingForRequest(env.dst, id2);
          if (firstWriteAt !== void 0 && !isScopedPeer(env.dst) && invokePayload && isPeerResetRetryableReadChannel(invokePayload.channel)) {
            this.retiredReadInvokes.note(env.dst, id2);
          }
          this.log.info(
            `device-link request peer-reset fast-fail ${requestDescription} action=host-retry-once previousRequest=${id2.slice(0, 8)}`
          );
          const err = new DeviceLinkError(
            "PEER_RESET",
            `peer link reset before ${expectKind}; host may retry this read once`
          );
          pendingRequest.reject(err);
        };
      }
      try {
        const outbound = { ...env, id: id2 };
        if (outbound.kind === "link-open" && outbound.dst) this.beginRecoveryTrace(outbound.dst, id2);
        if (outbound.kind === "invoke" && outbound.dst) {
          const reliable = this.sendPeerEnvelope(outbound, false, canRerouteBeforeWrite);
          if (reliable) {
            const pending = this.pending.get(id2);
            if (pending) {
              pending.reliableDst = outbound.dst;
              if (!pending.hasWritten() && canRerouteBeforeWrite?.()) throw new DeviceLinkUnsentInvokeError();
            }
          }
        } else {
          this.sendRoutedEnvelope(outbound);
          if (outbound.kind === "link-open" && outbound.dst) this.logRecoveryStage(outbound.dst, "link-open-sent");
        }
      } catch (err) {
        this.pending.delete(id2);
        clearTimeout(timer);
        if (err instanceof DeviceLinkUnsentInvokeError && env.dst && !pendingRequest.hasWritten()) {
          this.settleOutboundRouteAttemptsForId(env.dst, id2);
          if (pendingRequest.reliableDst) this.dropReliablePendingForRequest(env.dst, id2);
          reject(err);
          return;
        }
        const deviceLinkErr = err instanceof DeviceLinkError ? err : new DeviceLinkError("INTERNAL", err instanceof Error ? err.message : String(err));
        pendingRequest.reject(deviceLinkErr);
      }
    });
  }
  describeRequest(env, expectKind) {
    const dst = diagnosticRef(env.dst);
    const channel2 = env.kind === "invoke" ? env.payload?.channel : env.kind;
    const operation = env.kind === "invoke" ? ` operation=${diagnosticOperation(env.payload)}` : "";
    return `kind=${env.kind} channel=${channel2 ?? "unknown"} dst=${dst} expect=${expectKind}${operation}`;
  }
  failAllPending(err) {
    this.listingReadCoalescer.clear(err);
    this.invokeScheduler.clear(err);
    for (const pending of this.pending.values()) {
      pending.reject(err);
    }
    this.pending.clear();
  }
  failNonReliablePending(err) {
    this.invokeScheduler.clear(err, (dst) => this.hasOfflineDirectPath(dst));
    for (const [id2, pending] of this.pending) {
      if (pending.reliableDst && (pending.hasWritten() || this.hasOfflineDirectPath(pending.reliableDst))) continue;
      this.pending.delete(id2);
      if (pending.reliableDst) this.dropReliablePendingForRequest(pending.reliableDst, id2);
      pending.reject(err);
    }
  }
  /**
   * ACK 耗尽 / transport-timeout 只说明当前 peer link 不再可用；对幂等读请求，
   * 继续等原 requestTimeoutMs 会把恢复阶段前的 12 秒完整暴露给用户。先结束旧
   * request，再由 Desktop 的既有 link recovery 重开并最多提交一次新 request id。
   */
  retryReadRequestsAfterPeerReset(dst, seq) {
    const candidates = [...this.pending.values()].filter((pending) => pending.dst === dst && pending.expectKind === "invoke-result" && pending.retryAfterPeerReset);
    if (candidates.length === 0) {
      this.log.debug(
        `device-link peer-reset no retryable read request dst=${shortDeviceRef(dst)} seq=${seq}`
      );
      return;
    }
    for (const pending of candidates) {
      this.log.info(
        `device-link peer-reset fast-fail read request dst=${shortDeviceRef(dst)} seq=${seq} action=retry-once`
      );
      pending.retryAfterPeerReset?.();
    }
  }
  /**
   * 对端不再(或不确定是否)声明 push-deflate 时停止编码,并把仍在 pending 的压缩推送原位
   * 换成 skip 占位:同 seq、不留空洞,旧端不会收到 payload 为 null 的推送。链路此刻可发时
   * 立即定向补发,否则由建链后的既有重放按预算推进;推送本就由重连 resync 补偿。
   */
  setPeerPushDeflate(dst, peer, accepted) {
    const retired = [];
    if (peer.acceptsPushDeflate) {
      for (const [seq, pending] of peer.pending) {
        if (pending.envelope.kind === "push" && isEncodedPushPayload(pending.envelope.payload) && !accepted.includes(encodedPushDictionary(pending.envelope.payload))) {
          this.replacePendingWithSkip(peer, seq, pending);
          retired.push(pending);
        }
      }
    }
    const dict = accepted.length > 0 ? Math.max(...accepted) : void 0;
    peer.acceptsPushDeflate = dict !== void 0;
    peer.pushDeflateDict = dict;
    for (const pending of retired) this.sendSkipPlaceholderNow(dst, peer, pending);
  }
  /** 原位换成 skip 占位并重算预留字节;调用方决定是否立即发送。 */
  replacePendingWithSkip(peer, seq, pending) {
    const skipEnvelope = { ...pending.envelope, payload: makeTransportSkipPayload() };
    const skipBytes = this.measureReservedReliableBytes(skipEnvelope, peer.streamId, seq);
    peer.pendingBytes += skipBytes - pending.bytes;
    pending.envelope = skipEnvelope;
    pending.bytes = skipBytes;
    pending.expiresAt = void 0;
    resetReliableSendRound(pending);
    pending.sent = false;
  }
  dropReliablePendingForRequest(dst, requestId) {
    const peer = this.peerTransport.get(dst);
    if (!peer) return;
    for (const [seq, pending] of peer.pending) {
      if (pending.envelope.id !== requestId) continue;
      this.replacePendingWithSkip(peer, seq, pending);
      this.sendSkipPlaceholderNow(dst, peer, pending);
      return;
    }
  }
  /**
   * 立刻发出一个 skip 占位帧(超时 / 永久帧错误后替换原消息用)。前置条件与 retryPending
   * 同源;失败只记 debug —— 它本就是 best-effort 的解堵动作,发不出去时由定时趟次接棒。
   */
  sendSkipPlaceholderNow(dst, peer, pending) {
    if (!peer.reliable || !this.isPeerSendReady(peer) || this.stopped || this.status !== "online" && !this.hasOfflineDirectPath(dst)) return;
    try {
      this.sendReliableFrames(peer, pending);
    } catch (err) {
      this.log.debug(`reliable transport skip placeholder send failed for ${shortDeviceRef(dst)}`, err);
    }
  }
  // ─── 内部:连接管理 ─────────────────────────────────────────────────────────
  async connect(reason) {
    if (this.stopped) return;
    if (this.deferUntilServerRetry(reason)) return;
    this.clearNetworkProbe();
    this.resetLegacyInboundQueue();
    this.connectionStartedAt = this.monotonicNow();
    this.connectAttemptDeadlineWallAt = Date.now() + this.timing.getTokenTimeoutMs + this.effectiveHandshakeTimeoutMs();
    if (this.relayRestartRecovery === "waiting") this.relayRestartRecovery = "handshake";
    this.setStatus("connecting");
    const epoch = ++this.connEpoch;
    this.lastSocketErrorMessage = null;
    this.log.debug(`connecting (reason=${reason})`);
    const prev = this.ws;
    this.ws = null;
    if (prev) {
      this.log.info(
        `discarding live socket for reconnect (reason=${reason}, pending=${this.pending.size}, onlineForMs=${this.onlineSinceAt === null ? "never-online" : Math.max(0, Date.now() - this.onlineSinceAt)})`
      );
      this.onlineSinceAt = null;
      try {
        prev.close(1e3, "reconnecting");
      } catch {
        closeOrTerminate(prev);
      }
      this.failNonReliablePending(
        new DeviceLinkError("NOT_CONNECTED", `connection restarted (${reason})`)
      );
    }
    let token = null;
    try {
      token = await withTimeout(
        this.opts.getToken(),
        this.timing.getTokenTimeoutMs,
        "getToken timed out"
      );
    } catch (err) {
      this.log.warn("getToken failed", err);
    }
    if (this.stopped || epoch !== this.connEpoch) return;
    if (!token) {
      this.scheduleReconnect();
      return;
    }
    let ws;
    try {
      const scheme = typeof this.opts.authorizationScheme === "function" ? this.opts.authorizationScheme() : this.opts.authorizationScheme;
      ws = await this.opts.createWebSocket(this.opts.getWsUrl(), {
        authorization: `${scheme ?? "Bearer"} ${token}`
      });
    } catch (err) {
      if (this.stopped || epoch !== this.connEpoch) {
        this.log.debug?.("stale createWebSocket rejection ignored", err);
        return;
      }
      if (err instanceof DeviceLinkRegistrationRemovedError) {
        this.markRegistrationRemoved();
        return;
      }
      this.log.warn("createWebSocket failed", err);
      const wallNow = Date.now();
      const serverWaitMs = serverRetryWaitFromError(err, wallNow);
      this.serverRetryWallUntil = serverWaitMs > 0 ? wallNow + serverWaitMs : 0;
      this.serverRetryMonotonicUntil = serverWaitMs > 0 ? this.monotonicNow() + serverWaitMs : 0;
      this.scheduleReconnect();
      return;
    }
    if (this.stopped || epoch !== this.connEpoch) {
      try {
        ws.on("error", () => {
        });
        ws.close();
      } catch (err) {
        this.log.debug?.("closing orphan websocket failed", err);
      }
      return;
    }
    this.ws = ws;
    this.localSendPressure = false;
    this.localSendBudget.reset();
    this.relayBurstBudget.reset();
    this.armHandshakeTimeout(epoch);
    ws.on("open", () => {
      if (epoch !== this.connEpoch) return;
      if (this.opts.transportAllowed?.() === false) {
        ws.close(1e3, "transport disabled by host policy");
        return;
      }
      this.armHandshakeTimeout(epoch);
      this.sendEnvelope({ v: PROTOCOL_VERSION, kind: "hello", payload: this.opts.getHello() });
    });
    ws.on("message", (data) => {
      if (epoch !== this.connEpoch) return;
      try {
        this.handleMessage(data.toString());
      } catch (err) {
        this.log.error("device-link inbound frame failed", err);
      }
    });
    ws.on("close", (code, reason2) => {
      if (epoch !== this.connEpoch) return;
      const reasonText = closeReasonToString(reason2);
      this.handleDisconnect(code, reasonText);
    });
    ws.on("error", (err) => {
      if (epoch !== this.connEpoch) return;
      this.lastSocketErrorMessage = err.message;
      this.log.warn("relay connection error", err.message);
    });
  }
  /**
   * 连接世代切换时的链路层复位:link 状态、可靠重试计时器、入站 offer、legacy 队列
   * 与跨世代 presence patch。可靠 pending **保留**(等 link 重建后按原 seq 重放)。
   * handleDisconnect(被动断线)与 restartConnection(主动重建)共用 —— 主动重建
   * 若跳过这段,旧收发 ready 会让 host 侧误以为 link 仍在、跳过 openLink,
   * 随后用旧 stream 在新 socket 上发帧被对端当未建链帧丢弃(review P2)。
   */
  resetLinkStateForReconnect(allowOrdinaryDirectGrace = true) {
    this.peerOfflineGate.clear();
    this.clearPendingPresence();
    this.outboundRouteGenerationByPeer.clear();
    this.settledOutboundRouteGenerationByPeer.clear();
    this.providerShareSignalRouteIds.clear();
    for (const [deviceId, peer] of this.peerTransport) {
      if ((allowOrdinaryDirectGrace || isProviderSharePeer(deviceId)) && this.retainDirectPathOnSignalingLoss(deviceId)) continue;
      this.markPeerLinkDown(peer);
      peer.recoveryNeedsAck = true;
      peer.recoveryFramesSent = 0;
      if (peer.retryTimer) {
        clearInterval(peer.retryTimer);
        peer.retryTimer = null;
      }
    }
    this.pendingInboundLinkOffers.clear();
    this.resetLegacyInboundQueue();
  }
  handleDisconnect(code, reason) {
    const onlineForMs = this.onlineSinceAt === null ? null : Math.max(0, Date.now() - this.onlineSinceAt);
    this.log.info(
      `device-link disconnected (code=${code ?? "n/a"}, reason=${reason || "n/a"}, onlineForMs=${onlineForMs ?? "never-online"})`
    );
    this.trackShortLivedConnection(onlineForMs, code, reason);
    this.onlineSinceAt = null;
    this.clearTimers();
    this.ws = null;
    const kind = classifyConnectionIssue(code, reason, this.lastSocketErrorMessage);
    this.resetLinkStateForReconnect(kind !== "auth-failed" && kind !== "device-removed" && kind !== "replaced" && kind !== "version-mismatch");
    this.failNonReliablePending(new DeviceLinkError("NOT_CONNECTED", "relay connection lost"));
    if (this.stopped) return;
    if (code === 4410) {
      this.markRegistrationRemoved();
      return;
    }
    if (code === DUPLICATE_CONNECTION_CLOSE_CODE) {
      this.log.warn(
        `relay replaced this device connection; keeping reconnect backoff warm${reason ? ` (${reason})` : ""}`
      );
    }
    if (code === RELAY_TRY_AGAIN_LATER_CLOSE_CODE) {
      this.congestionCloseStreak++;
      this.log.warn(
        `relay signalled congestion (close=1013${reason ? `, ${reason}` : ""}); reconnect cool-down engaged (streak=${this.congestionCloseStreak})`
      );
    }
    const serviceRestart = code === RELAY_RESTART_CLOSE_CODE && reason === RELAY_RESTART_CLOSE_REASON;
    if (serviceRestart) this.relayRestartRecovery = "waiting";
    if (kind) {
      this.setConnectionIssue({
        kind,
        closeCode: code,
        detail: reason || this.lastSocketErrorMessage || void 0,
        at: Date.now()
      });
    }
    if (code !== void 0 && isReplacedByAnotherConnection(code, reason)) {
      this.noteReplacedClose(code, onlineForMs);
      if (this.stopped) return;
    }
    this.scheduleReconnect(serviceRestart);
  }
  /** 先通知宿主(它可能据此确认冲突并开启冷却)，再按冷却状态定下一次重连的等待下限。 */
  noteReplacedClose(closeCode, onlineForMs) {
    const event = { closeCode, onlineForMs, at: Date.now() };
    for (const cb of this.replacedHandlers) {
      try {
        cb(event);
      } catch (err) {
        this.log.error("replaced handler threw", err);
      }
    }
    if (!this.duplicateIdentityCooldown) return;
    if (onlineForMs !== null && onlineForMs >= this.timing.duplicateIdentityStreakResetMs) {
      this.replacedCloseStreak = 0;
    }
    this.replacedCloseStreak++;
    this.replacedReconnectFloorMs = computeDuplicateIdentityCooldownMs({
      streak: this.replacedCloseStreak,
      baseMs: this.timing.duplicateIdentityCooldownBaseMs,
      maxMs: this.timing.duplicateIdentityCooldownMaxMs
    });
    this.log.warn(
      `another device uses this device identity; reconnect cool-down engaged (streak=${this.replacedCloseStreak}, floorMs=${this.replacedReconnectFloorMs})`
    );
  }
  /**
   * 握手 watchdog:socket 创建后若在握手窗口内没等到 hello-ack(online),
   * 强制关掉这条连接走退避重连。覆盖两类弱网挂起:TCP/TLS 升级挂死(open 不来)、
   * upgrade 成功但 hello-ack 丢失。
   *
   * 窗口自适应:连续 HANDSHAKE_TIMEOUT_WIDEN_AFTER 次握手超时后窗口翻倍(封顶 2×)。
   * 高 RTT 链路(实测网络响应性可达 ~10s)上 DNS + TCP + TLS + upgrade + hello 可能
   * 恰好超过默认窗口,固定窗口会把「慢但能通」判成永远连不上;翻倍只在连续失败后
   * 生效,一次成功上线即复位,不拖慢正常网络下对真死链的判定。
   */
  armHandshakeTimeout(epoch) {
    if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
    const timeoutMs = this.effectiveHandshakeTimeoutMs();
    this.connectAttemptDeadlineWallAt = Date.now() + timeoutMs;
    this.handshakeTimer = setTimeout(() => {
      this.handshakeTimer = null;
      if (this.stopped || epoch !== this.connEpoch || this.status === "online") return;
      this.handshakeTimeoutStreak++;
      this.log.warn(
        `handshake not completed within ${timeoutMs}ms, forcing reconnect (streak=${this.handshakeTimeoutStreak})`
      );
      const ws = this.ws;
      this.ws = null;
      this.connEpoch++;
      closeOrTerminate(ws);
      this.handleDisconnect(1006, "handshake timeout");
    }, timeoutMs);
  }
  effectiveHandshakeTimeoutMs() {
    return this.handshakeTimeoutStreak >= HANDSHAKE_TIMEOUT_WIDEN_AFTER ? this.timing.handshakeTimeoutMs * 2 : this.timing.handshakeTimeoutMs;
  }
  /**
   * 服务端重试期限未到时推迟这次建连，返回 true。退避计时器、网络变化／前台恢复的 connectNow、
   * 唤醒的 restartConnection 与重新 start 都汇到 connect(),在这里统一拦住，不逐个入口判断。
   * 推迟同样交给 scheduleReconnect 排期：等满期限再追加本档抖动，期限前经历换网或恢复的各端
   * 不会在期限那一刻一起回来。期限只在工厂失败、本条连接没有 socket 时产生，所以推迟不会丢弃在线连接。
   */
  deferUntilServerRetry(reason) {
    if (this.serverRetryWaitMs() <= 0) return false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.log.debug(`connect(${reason}) deferred until server retry deadline`);
    this.scheduleReconnect();
    return true;
  }
  /** 距服务端重试期限还剩多久：墙钟与单调钟取较短者，系统睡眠和时间回拨都不会把等待拉长。 */
  serverRetryWaitMs() {
    return Math.max(0, Math.min(
      this.serverRetryWallUntil - Date.now(),
      this.serverRetryMonotonicUntil - this.monotonicNow()
    ));
  }
  scheduleReconnect(serviceRestart = false) {
    const replacedFloorMs = this.replacedReconnectFloorMs;
    this.replacedReconnectFloorMs = 0;
    if (this.stopped || this.reconnectTimer) return;
    if (this.systemSuspendHoldTimer) {
      this.setStatus("connecting");
      return;
    }
    const random = Math.random();
    const backoff = computeReconnectDelayMs({
      attempt: this.reconnectAttempt,
      congestionCloseStreak: this.congestionCloseStreak,
      reconnectBaseMs: this.timing.reconnectBaseMs,
      reconnectMaxMs: this.timing.reconnectMaxMs,
      congestionBackoffBaseMs: this.timing.congestionBackoffBaseMs,
      congestionBackoffMaxMs: this.timing.congestionBackoffMaxMs,
      random
    });
    const paced = serviceRestart ? Math.max(backoff, Math.round(1e3 + random * 4e3)) : backoff;
    const cooled = replacedFloorMs > 0 ? Math.max(paced, Math.round(replacedFloorMs * (0.7 + random * 0.3))) : paced;
    const serverWaitMs = this.serverRetryWaitMs();
    const delay = serverWaitMs > 0 ? Math.max(cooled, serverWaitMs + paced) : cooled;
    this.replacedCooldownUntil = replacedFloorMs > 0 ? Date.now() + delay : 0;
    this.reconnectAttempt++;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect("backoff-reconnect");
    }, delay);
    this.log.debug(
      `scheduling device-link reconnect in ${delay}ms (attempt=${this.reconnectAttempt}, congestionStreak=${this.congestionCloseStreak}, serverWaitMs=${serverWaitMs})`
    );
    this.setStatus("connecting");
  }
  startHeartbeat() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.pongMisses = 0;
    this.lastInboundAt = this.monotonicNow();
    this.pingTimer = setInterval(() => {
      if (this.status !== "online") return;
      const now = this.monotonicNow();
      if (now - this.lastInboundAt <= this.timing.pingIntervalMs) {
        this.pongMisses = 0;
      }
      this.pongMisses++;
      const idleBudgetMs = this.timing.pingIntervalMs * (this.timing.pongMissLimit + 1);
      if (this.pongMisses > this.timing.pongMissLimit && now - this.lastInboundAt >= idleBudgetMs) {
        this.log.warn(
          `heartbeat lost, forcing reconnect (misses=${this.pongMisses}, idleForMs=${now - this.lastInboundAt})`
        );
        const ws = this.ws;
        this.ws = null;
        this.connEpoch++;
        closeOrTerminate(ws);
        this.handleDisconnect(1006, "heartbeat lost");
        return;
      }
      try {
        this.sendHeartbeatPing(now);
      } catch {
      }
    }, this.timing.pingIntervalMs);
  }
  sendHeartbeatPing(sentAt) {
    const measurement = this.relayHeartbeat;
    measurement?.sentPing(sentAt);
    let written = false;
    try {
      written = this.sendEnvelope({ v: PROTOCOL_VERSION, kind: "ping" });
    } finally {
      if (!written) measurement?.cancelPing(sentAt);
    }
  }
  clearTimers() {
    this.clearNetworkProbe();
    for (const peer of this.relayChallenges.keys()) this.clearRelayChallenge(peer);
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.reconnectStableTimer) {
      clearTimeout(this.reconnectStableTimer);
      this.reconnectStableTimer = null;
    }
    if (this.congestionStableTimer) {
      clearTimeout(this.congestionStableTimer);
      this.congestionStableTimer = null;
    }
    if (this.handshakeTimer) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.presenceRetryTimer) {
      clearTimeout(this.presenceRetryTimer);
      this.presenceRetryTimer = null;
    }
  }
  flushPendingPresence() {
    if (!this.pendingPresence || this.status !== "online") return;
    const patch = this.pendingPresence;
    try {
      this.sendEnvelope({ v: PROTOCOL_VERSION, kind: "presence-set", payload: patch });
      if (this.pendingPresence === patch) this.pendingPresence = null;
    } catch (err) {
      if (err instanceof DeviceLinkError && (err.code === "BACKPRESSURE" || err.code === "NOT_CONNECTED")) {
        if (err.code === "BACKPRESSURE") this.schedulePresenceRetry();
        else this.clearPendingPresence();
        return;
      }
      throw err;
    }
  }
  schedulePresenceRetry() {
    if (this.presenceRetryTimer || !this.pendingPresence) return;
    this.presenceRetryTimer = setTimeout(() => {
      this.presenceRetryTimer = null;
      this.flushPendingPresence();
    }, this.timing.presenceRetryIntervalMs);
    this.presenceRetryTimer.unref?.();
  }
  clearPendingPresence() {
    this.pendingPresence = null;
    if (!this.presenceRetryTimer) return;
    clearTimeout(this.presenceRetryTimer);
    this.presenceRetryTimer = null;
  }
  // ─── 内部:入站分发 ─────────────────────────────────────────────────────────
  handleMessage(raw) {
    if (this.opts.transportAllowed?.() === false) return;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.log.warn("dropping unparseable frame");
      return;
    }
    if (!isKnownInboundEnvelope(parsed)) {
      this.log.warn("dropping invalid device-link frame");
      return;
    }
    const frameAuth = this.opts.frameAuth?.();
    if (typeof parsed.src === "string" && ROUTED_KINDS.has(parsed.kind)) {
      if (frameAuth && !frameAuth.verify(parsed)) {
        this.noteRejectedSignature(parsed.src, parsed.kind);
        if (parsed.src.length > 0 && parsed.src.length <= 256 && frameAuth.peerChallenge && frameAuth.peerChallenge.state(parsed.src) !== "ready") {
          try {
            this.probeRelayChallenge(parsed.src, this.ensureRelayChallenge(parsed.src, frameAuth));
          } catch {
          }
        }
        return;
      }
    }
    const env = decodeScopedEnvelope(parsed, this.scopeSupport());
    if (!env) {
      this.log.warn("dropping invalid device-link routing scope");
      return;
    }
    if (this.opts.scopedPeersOnly && env.src && ROUTED_KINDS.has(env.kind) && !isScopedPeer(env.src)) {
      if (env.kind === "link-open") {
        try {
          this.sendBestEffortRoutedEnvelope({
            v: PROTOCOL_VERSION,
            kind: "link-close",
            dst: env.src,
            payload: { reason: "toggle-off" }
          });
        } catch (err) {
          this.log.debug("link-close for a same-account peer failed", err);
        }
      }
      return;
    }
    const validForHeartbeat = isValidInboundEnvelope(env);
    if (!validForHeartbeat && env.kind !== "invoke" && env.kind !== "link-close") {
      this.log.warn(`dropping invalid device-link frame kind=${env.kind}`);
      return;
    }
    if (validForHeartbeat) {
      this.lastInboundAt = this.monotonicNow();
      if (env.kind === "pong") this.relayHeartbeat?.receivedPong(this.lastInboundAt);
      if (env.src && ROUTED_KINDS.has(env.kind)) {
        this.lastPeerInboundAt = this.lastInboundAt;
        this.peerOfflineGate.markReachable(env.src);
        const sender = this.peerTransport.get(env.src);
        if (sender) sender.lastFrameReceivedAt = this.lastInboundAt;
      }
      if (this.networkProbeTimer) {
        clearTimeout(this.networkProbeTimer);
        this.networkProbeTimer = null;
        this.networkProbeNextAllowedAt = this.lastInboundAt + 3e3;
        this.log.debug(`network probe confirmed relay activity (elapsedMs=${Math.max(0, this.lastInboundAt - this.networkProbeStartedAt)})`);
      }
    }
    if (frameAuth?.peerChallenge && env.src && ROUTED_KINDS.has(env.kind)) {
      const handshake = relayAuthHandshake(env);
      if (handshake === "request") {
        try {
          this.sendEnvelope({
            v: PROTOCOL_VERSION,
            kind: "push",
            id: env.id,
            dst: env.src,
            payload: { channel: RELAY_AUTH_CHANNEL, payload: { type: "response" } }
          });
        } catch {
        }
        this.recoverRelayLinkOpen(env.src, frameAuth);
        return;
      }
      if (handshake === "response") {
        if (frameAuth.peerChallenge.state(env.src) === "ready") this.flushRelayChallenge(env.src, frameAuth);
        return;
      }
    }
    const ack = parseTransportAck(env);
    if (ack) {
      if (env.src) {
        this.handleTransportAck(env.src, ack.streamId, ack.ackSeq, ack.linkRequestId, ack.streamPrefix, ack.delayed);
      }
      return;
    }
    const transport = this.ingestTransportEnvelope(env);
    if (transport.handled) {
      void transport.result?.catch((err) => {
        this.log.error("device-link reliable frame failed", err);
      });
      return;
    }
    if (env.kind === "invoke-result") this.receivedDiagnosticBytes.set(env, byteLength(raw));
    if (isLegacyBusinessFrame(env.kind)) {
      this.enqueueLegacyEnvelope(env);
      return;
    }
    const result = this.dispatchEnvelope(env);
    if (isPromiseLike(result)) {
      void Promise.resolve(result).catch((err) => {
        this.log.error("device-link control frame failed", err);
      });
    }
  }
  enqueueLegacyEnvelope(env) {
    const frameBytes = byteLength(JSON.stringify(env));
    if (this.legacyInboundFrames >= MAX_LEGACY_INBOUND_FRAMES || this.legacyInboundBytes + frameBytes > MAX_LEGACY_INBOUND_BYTES) {
      this.log.warn(
        `dropping legacy device-link frame under backpressure kind=${env.kind} queued=${this.legacyInboundFrames}`
      );
      return;
    }
    const epoch = this.connEpoch;
    const generation = this.legacyInboundGeneration;
    const run = async () => {
      if (this.stopped || epoch !== this.connEpoch || generation !== this.legacyInboundGeneration) return;
      await this.dispatchEnvelope(env);
    };
    this.legacyInboundFrames++;
    this.legacyInboundBytes += frameBytes;
    if (this.legacyInboundChain) {
      this.trackLegacyInbound(this.legacyInboundChain.then(run, run), frameBytes, generation);
      return;
    }
    try {
      const result = this.dispatchEnvelope(env);
      if (isPromiseLike(result)) {
        this.trackLegacyInbound(
          Promise.resolve(result).then(() => void 0),
          frameBytes,
          generation
        );
      } else if (generation === this.legacyInboundGeneration) {
        this.legacyInboundFrames--;
        this.legacyInboundBytes -= frameBytes;
      }
    } catch (err) {
      if (generation === this.legacyInboundGeneration) {
        this.legacyInboundFrames--;
        this.legacyInboundBytes -= frameBytes;
      }
      this.log.error("device-link legacy frame failed", err);
    }
  }
  trackLegacyInbound(task, frameBytes, generation) {
    const tracked = task.catch((err) => {
      this.log.error("device-link legacy frame failed", err);
    }).finally(() => {
      if (generation !== this.legacyInboundGeneration) return;
      this.legacyInboundFrames--;
      this.legacyInboundBytes -= frameBytes;
      if (this.legacyInboundChain === tracked) this.legacyInboundChain = null;
    });
    this.legacyInboundChain = tracked;
  }
  resetLegacyInboundQueue() {
    this.legacyInboundGeneration++;
    this.legacyInboundChain = null;
    this.legacyInboundFrames = 0;
    this.legacyInboundBytes = 0;
  }
  dispatchEnvelope(env) {
    if (this.opts.transportAllowed?.() === false) return false;
    if ((env.kind === "link-open" || env.kind === "link-accept") && env.src && env.id && this.opts.verifyTransportAttestation && !this.opts.verifyTransportAttestation(env.src, env.id, env.payload?.transportAttestation)) {
      const pending = this.pending.get(env.id);
      if (env.kind === "link-accept" && pending?.expectKind === env.kind && pending.dst === env.src) {
        this.pending.delete(env.id);
        pending.reject(new DeviceLinkError("CHANNEL_NOT_ALLOWED", "Untrusted transport mode"));
      }
      return true;
    }
    if (env.src && isBusinessTraffic(env)) {
      const peer = this.peerTransport.get(env.src);
      if (peer) peer.lastBusinessReceivedAt = this.monotonicNow();
    }
    if ((env.kind === "link-open" || env.kind === "link-accept") && env.src && env.dst) {
      const remote = parseProviderSharePeer(env.src);
      const local = parseProviderSharePeer(env.dst);
      if (remote && local && remote.shareId === local.shareId && remote.role !== local.role && local.deviceId === this.selfDeviceId) this.providerShareLocalAddresses.set(env.src, env.dst);
    }
    switch (env.kind) {
      case "hello-ack": {
        const ack = env.payload;
        if (typeof ack?.serverProtocolVersion === "number" && ack.serverProtocolVersion !== PROTOCOL_VERSION) {
          this.log.error(
            `device-link protocol mismatch: server v${ack.serverProtocolVersion}, client v${PROTOCOL_VERSION}; staying offline`
          );
          this.setConnectionIssue({
            kind: "version-mismatch",
            detail: `server v${ack.serverProtocolVersion}, client v${PROTOCOL_VERSION}`,
            at: Date.now()
          });
          this.ws?.close(4400, "protocol version mismatch");
          return true;
        }
        if (this.connectionIssue?.kind !== "unstable") this.setConnectionIssue(null);
        this.serverCapabilities = Array.isArray(ack?.capabilities) ? ack.capabilities.filter((c) => typeof c === "string") : [];
        if (typeof ack?.deviceId === "string" && ack.deviceId) {
          this.selfDeviceId = ack.deviceId;
        }
        if (this.handshakeTimer) {
          clearTimeout(this.handshakeTimer);
          this.handshakeTimer = null;
        }
        this.handshakeTimeoutStreak = 0;
        const wasOnline = this.status === "online";
        if (this.relayRestartRecovery === "handshake") {
          this.relayRestartRecovery = this.monotonicNow() + RELAY_RESTART_PACING_MS;
        }
        this.setStatus("online");
        if (!wasOnline) this.onlineSinceAt = Date.now();
        this.armReconnectStableReset();
        this.armCongestionStableReset();
        this.startHeartbeat();
        if (wasOnline) {
          this.log.info(`duplicate hello-ack while already online (protocol=v${ack.serverProtocolVersion})`);
        } else {
          this.log.info(`device-link online (protocol=v${ack.serverProtocolVersion}, elapsedMs=${Math.max(0, this.monotonicNow() - this.connectionStartedAt)})`);
        }
        return true;
      }
      case "pong":
        this.pongMisses = 0;
        return true;
      case "presence-changed": {
        const snap = env.payload;
        if (!isScopedPeer(snap.deviceId) && snap.online === true) {
          if (snap.remoteControlEnabled === false) this.remoteControlDisabled.add(snap.deviceId);
          else this.remoteControlDisabled.delete(snap.deviceId);
        }
        if (snap.online === false) {
          if (!this.retainDirectPathOnSignalingLoss(snap.deviceId, true)) {
            this.detachDirectPath(snap.deviceId, "peer-offline");
            if (!isScopedPeer(snap.deviceId)) this.peerOfflineGate.markOffline(snap.deviceId);
          }
        } else {
          this.clearSameAccountDirectGrace(snap.deviceId);
          this.peerOfflineGate.markReachable(snap.deviceId);
        }
        for (const cb of this.presenceHandlers) {
          try {
            cb(snap);
          } catch (err) {
            this.log.error("presence handler threw", err);
          }
        }
        return true;
      }
      case "invoke-result":
      case "link-accept": {
        const p = env.id ? this.pending.get(env.id) : void 0;
        if (p?.dst && env.src !== p.dst) return true;
        if (p && p.expectKind === env.kind) {
          if (env.kind === "link-accept" && env.src) {
            const accepted = env.payload;
            this.setPeerCapabilities(
              env.src,
              accepted?.capabilities,
              accepted?.transportStreamId,
              accepted?.transportBaseSeq,
              "outbound-accept"
            );
            this.issueProviderShareDirectLease(env.src);
            const peer = this.getPeerTransport(env.src);
            const acceptedLinkGeneration = this.markPeerRouteOnline(env.src);
            this.logRecoveryStage(env.src, "link-accept-received", ` baseSeq=${peer.remoteBaseSeq}`);
            this.discardOutboundRouteAttemptsBeforeGeneration(
              env.src,
              acceptedLinkGeneration
            );
            peer.outboundExplicitlyClosed = false;
            if (peer.reliable) {
              if (env.src === p.dst && peer.remoteStreamId) {
                for (const cb of this.peerStreamAcceptedHandlers) {
                  try {
                    cb(env.src, peer.remoteStreamId);
                  } catch (error) {
                    this.log.error("peer stream accepted handler threw", error);
                  }
                }
              }
              const resume = this.planReliableSendResume(peer);
              this.commitReliableReceiveReady(env.src, peer);
              this.commitReliableSendResume(env.src, peer, resume);
              if (Array.isArray(accepted?.capabilities) && accepted.capabilities.includes(DEVICE_LINK_CAPABILITY_RELIABLE_LINK_CONFIRM) && env.id) {
                this.sendReliableLinkConfirmation(env.src, env.id, peer);
              }
            }
          }
          if (p.dst && env.id) this.discardOutboundRouteAttemptsForId(p.dst, env.id);
          this.pending.delete(env.id);
          if (env.kind === "invoke-result" && env.src) {
            if (isProviderSharePeer(env.src) && this.isDirectActivityEnvelope(env, env.src, p.channel)) {
              this.directNegotiator?.activity(env.src);
            }
            this.logRecoveryStage(env.src, "first-response-received");
          }
          p.resolve(env);
          return true;
        }
        if (!p && env.kind === "invoke-result") {
          this.log.debug(`device-link late invoke-result src=${shortDeviceRef(env.src)} request=${typeof env.id === "string" ? env.id.slice(0, 8) : "none"}`);
        }
        return this.emitFrame(env);
      }
      case "relay-error": {
        const payload = env.payload;
        if (payload?.code === LINK_OPEN_LOST) {
          if (env.id && !env.src && payload.dst) this.resendLostLinkOpen(env.id, payload.dst);
          return true;
        }
        if (env.id && env.providerShare !== void 0 && payload.dst && this.providerShareSignalRouteIds.get(env.id)?.dst === payload.dst) {
          this.providerShareSignalRouteIds.delete(env.id);
          this.discardOutboundRouteAttemptsForId(payload.dst, env.id);
          return true;
        }
        const pending = env.id ? this.pending.get(env.id) : void 0;
        if (pending && (payload.dst !== void 0 && payload.dst !== pending.dst || isSharedTaskPeer(pending.dst) && env.sharedTask === void 0 || isProviderSharePeer(pending.dst) && env.providerShare === void 0)) return true;
        const routeDeviceId = payload.dst ?? pending?.dst;
        const rememberedGeneration = env.id ? this.consumeOutboundRouteGeneration(env.id, routeDeviceId) : void 0;
        const releasedOrSettledRouteError = !!env.id && rememberedGeneration === void 0 && (pending?.reliableDst !== void 0 || pending?.linkGeneration === void 0);
        const routeLinkGeneration = rememberedGeneration ?? (pending?.reliableDst ? void 0 : pending?.linkGeneration) ?? (routeDeviceId ? this.getPeerLinkGeneration(routeDeviceId) : 0);
        const stalePeerRouteError = !!routeDeviceId && (releasedOrSettledRouteError || routeLinkGeneration < this.getPeerLinkGeneration(routeDeviceId));
        const retainedDirectRoute = payload.code === "DEVICE_OFFLINE" && !!routeDeviceId && !isScopedPeer(routeDeviceId) && !stalePeerRouteError && this.retainDirectPathOnSignalingLoss(routeDeviceId, true);
        const terminalRouteFailure = payload.code === "REMOTE_DISABLED" || payload.code === "DEVICE_OFFLINE" && !retainedDirectRoute;
        if (payload.code === "DEVICE_OFFLINE" && routeDeviceId && !releasedOrSettledRouteError && !retainedDirectRoute) {
          this.notifyPeerRouteOffline(routeDeviceId, routeLinkGeneration);
        }
        if (pending?.reliableDst && terminalRouteFailure && stalePeerRouteError) {
          return true;
        }
        if (env.id && pending) {
          const p = pending;
          this.pending.delete(env.id);
          if (routeDeviceId) this.discardOutboundRouteAttemptsForId(routeDeviceId, env.id);
          if (p.reliableDst) {
            if (terminalRouteFailure && !stalePeerRouteError) {
              this.markPeerLinkDown(this.getPeerTransport(p.reliableDst));
              this.abandonReliablePending(
                p.reliableDst,
                `relay rejected reliable link (${payload.code})`
              );
            } else {
              this.dropReliablePendingForRequest(p.reliableDst, env.id);
            }
          }
          p.reject(new DeviceLinkError(payload.code, payload.message));
          return true;
        }
        if (payload.dst && terminalRouteFailure && !stalePeerRouteError) {
          const peer = this.getPeerTransport(payload.dst);
          this.markPeerLinkDown(peer);
          peer.recoveryNeedsAck = true;
          peer.recoveryFramesSent = 0;
          if (peer.retryTimer) {
            clearInterval(peer.retryTimer);
            peer.retryTimer = null;
          }
        } else if (env.id && payload.dst && (payload.code === "BAD_REQUEST" || payload.code === "PAYLOAD_TOO_LARGE")) {
          this.dropReliablePendingForRequest(payload.dst, env.id);
        }
        if (payload.code === "VERSION_MISMATCH") {
          this.setConnectionIssue({
            kind: "version-mismatch",
            detail: payload.message,
            at: Date.now()
          });
        }
        this.log.warn(
          `relay-error: [${payload.code}] ${payload.message}` + (payload.dst ? ` dst=${shortDeviceRef(payload.dst)}` : "")
        );
        return this.emitFrame(env);
      }
      default:
        if (env.kind === "link-open" && env.src) {
          const open = env.payload;
          if (env.id) {
            this.rememberInboundLinkOffer(env.src, {
              requestId: env.id,
              capabilities: open?.capabilities,
              transportStreamId: open?.transportStreamId,
              transportBaseSeq: open?.transportBaseSeq
            });
          }
        } else if (env.kind === "link-close" && env.src) {
          const close = env.payload;
          if (close?.reason === "transport-timeout") {
            const existing = this.peerTransport.get(env.src);
            if (existing?.outboundExplicitlyClosed) {
              this.log.debug(
                `ignoring late transport-timeout from ${shortDeviceRef(env.src)} after local outbound close`
              );
              return true;
            }
            const peer2 = this.getPeerTransport(env.src);
            this.markPeerLinkDown(peer2);
            this.retryReadRequestsAfterPeerReset(env.src, 0);
            if (peer2.retryTimer) {
              clearInterval(peer2.retryTimer);
              peer2.retryTimer = null;
            }
            return this.emitFrame(env);
          }
          this.pendingInboundLinkOffers.delete(env.src);
          this.rejectPendingLinkOpen(
            env.src,
            close?.reason === "revoked" ? "ACCESS_REVOKED" : "LINK_NOT_OPEN",
            close?.reason === "revoked" ? "access revoked by target device" : "control link closed by peer"
          );
          const peer = this.getPeerTransport(env.src);
          this.markPeerLinkDown(peer);
          peer.explicitlyClosed = true;
          peer.unlinkedLegacyResponseIds.clear();
          this.cancelTimeoutCloseNotify(env.src);
          peer.linkAcceptedInbound = false;
          peer.reliable = false;
          peer.remoteStreamId = null;
          peer.remoteBaseSeq = 1;
          peer.receive.clear();
          this.abandonReliablePending(env.src, "control link closed by peer");
          this.detachDirectPath(env.src, "link-closed");
        } else if (env.kind === "invoke" && env.src && env.id && isUnlinkedLegacyEnvelope(env)) {
          const peer = this.getPeerTransport(env.src);
          if (peer.explicitlyClosed && !this.isPeerLinkReady(peer)) {
            this.rememberUnlinkedLegacyResponse(peer, env.id);
          }
        }
        return this.emitFrame(env);
    }
  }
  /**
   * 可靠传输 wrapper 的接收端状态机：
   * - 同一 stream 只按 seq 连续交付；
   * - 缺片、乱序和重复只进入有界缓存，不会直接污染 host；
   * - 只有 host handler 真正成功后才推进累计 ACK；
   * - handler 失败时保留当前消息并停止后续交付，等待有限重发。
   */
  ingestTransportEnvelope(env, path = "relay") {
    const parsed = parseTransportPayload(env.payload);
    if (!parsed || !env.src || !isReliableKind(env.kind)) return { handled: false };
    const peer = this.getPeerTransport(env.src);
    if (!peer.reliable || !peer.receiveReady) {
      this.log.debug(`dropping reliable payload before link is ready from ${shortDeviceRef(env.src)}`);
      this.notifyReliableFrameBeforeLink(env.src);
      return { handled: true };
    }
    if (peer.remoteStreamId && peer.remoteStreamId !== parsed.meta.streamId) {
      this.log.debug(
        `dropping stale reliable stream from ${shortDeviceRef(env.src)} expected=${peer.remoteStreamId.slice(0, 8)} got=${parsed.meta.streamId.slice(0, 8)}`
      );
      return { handled: true };
    }
    if (!peer.remoteStreamId) peer.remoteStreamId = parsed.meta.streamId;
    peer.lastInboundPath = path;
    const { meta } = parsed;
    this.logRecoveryStage(env.src, "first-reliable-receive", ` seq=${meta.seq} baseSeq=${meta.baseSeq ?? 1}`);
    const stream = this.getReceiveStream(
      peer,
      meta.streamId,
      Math.max(peer.remoteBaseSeq, meta.baseSeq ?? 1)
    );
    const describeRejectedFrame = () => `src=${shortDeviceRef(env.src)} stream=${meta.streamId.slice(0, 8)} seq=${meta.seq} request=${typeof env.id === "string" ? env.id.slice(0, 8) : "none"} kind=${env.kind} next=${stream.lastDeliveredSeq + 1} delivering=${stream.deliveringSeq ?? "none"} ready=${stream.ready.size} assemblies=${stream.assemblies.size} bufferedBytes=${stream.bufferedBytes}`;
    const isSkip = !meta.segment && (() => {
      try {
        return isTransportSkipPayload(decodeTransportJson(parsed.data));
      } catch {
        return false;
      }
    })();
    if (meta.seq <= stream.lastDeliveredSeq) {
      this.sendTransportAck(env.src, meta.streamId, stream.lastDeliveredSeq);
      return { handled: true };
    }
    if (meta.seq > stream.lastDeliveredSeq + MAX_TRANSPORT_SEQUENCE_WINDOW) {
      this.log.warn(`dropping reliable payload reason=receive_window ${describeRejectedFrame()}`);
      this.sendTransportAck(env.src, meta.streamId, stream.lastDeliveredSeq);
      return { handled: true };
    }
    if (stream.ready.has(meta.seq) && !isSkip) {
      this.sendTransportAck(env.src, meta.streamId, stream.lastDeliveredSeq);
      const result2 = this.drainTransportStream(env.src, meta.streamId, stream);
      return { handled: true, result: result2 };
    }
    const segment = meta.segment;
    if (!segment) {
      const bytes = byteLength(parsed.data);
      if (isSkip) {
        this.removeReceiveEntry(stream, meta.seq);
      } else if (stream.assemblies.has(meta.seq)) {
        this.log.warn(`dropping reliable payload with changed segment shape seq=${meta.seq}`);
        this.sendTransportAck(env.src, meta.streamId, stream.lastDeliveredSeq);
        return { handled: true };
      }
      const rejection = bytes > MAX_TRANSPORT_CHUNK_BYTES ? "chunk_too_large" : !this.ensureReceiveCapacity(stream, meta.seq, bytes) ? "receive_capacity_exceeded" : null;
      if (rejection) {
        this.log.warn(`dropping reliable payload reason=${rejection} ${describeRejectedFrame()} incomingBytes=${bytes}`);
        this.sendTransportAck(env.src, meta.streamId, stream.lastDeliveredSeq);
        return { handled: true };
      }
      try {
        decodeTransportJson(parsed.data);
      } catch {
        this.log.warn(`dropping invalid reliable payload seq=${meta.seq}`);
        return { handled: true };
      }
      const receivedAt = this.monotonicNow();
      const readyDeadlineAt = isSkip ? void 0 : this.resolveInboundInvokeDeadlineAt(peer, env, meta, receivedAt);
      stream.ready.set(meta.seq, {
        env,
        json: parsed.data,
        receivedAt,
        readyAt: receivedAt,
        ...readyDeadlineAt !== void 0 ? { readyDeadlineAt } : {}
      });
      stream.bufferedBytes += bytes;
    } else {
      if (segment.totalBytes > MAX_TRANSPORT_REASSEMBLY_BYTES) {
        this.log.warn(`dropping oversized reliable reassembly seq=${meta.seq}`);
        return { handled: true };
      }
      const frameReceivedAt = this.monotonicNow();
      const current = stream.assemblies.get(meta.seq);
      const assembly = current ?? {
        receivedAt: frameReceivedAt,
        kind: env.kind,
        id: env.id,
        src: env.src,
        dst: env.dst,
        total: segment.total,
        totalBytes: segment.totalBytes,
        chunks: /* @__PURE__ */ new Map(),
        bytes: 0
      };
      if (assembly.kind !== env.kind || assembly.id !== env.id || assembly.src !== env.src || assembly.dst !== env.dst || assembly.total !== segment.total || assembly.totalBytes !== segment.totalBytes) {
        stream.bufferedBytes -= assembly.bytes;
        stream.assemblies.delete(meta.seq);
        this.log.warn(`dropping reliable payload with changed segment metadata seq=${meta.seq}`);
        this.sendTransportAck(env.src, meta.streamId, stream.lastDeliveredSeq);
        return { handled: true };
      }
      if (segment.index === 0) {
        const frameDeadlineAt = this.resolveInboundInvokeDeadlineAt(peer, env, meta, frameReceivedAt);
        if (frameDeadlineAt !== void 0) {
          assembly.readyDeadlineAt = assembly.readyDeadlineAt === void 0 ? frameDeadlineAt : Math.max(assembly.readyDeadlineAt, frameDeadlineAt);
        }
      }
      if (!assembly.chunks.has(segment.index)) {
        const bytes = byteLength(parsed.data);
        const rejection = bytes > MAX_TRANSPORT_CHUNK_BYTES ? "chunk_too_large" : assembly.bytes + bytes > assembly.totalBytes ? "declared_size_exceeded" : !this.ensureReceiveCapacity(stream, meta.seq, bytes, true) ? "receive_capacity_exceeded" : null;
        if (rejection) {
          this.log.warn(`dropping reliable payload reason=${rejection} ${describeRejectedFrame()} incomingBytes=${bytes} assembledBytes=${assembly.bytes} declaredBytes=${assembly.totalBytes} segment=${segment.index}/${segment.total}`);
          this.removeReceiveEntry(stream, meta.seq);
          return { handled: true };
        }
        assembly.chunks.set(segment.index, parsed.data);
        assembly.bytes += bytes;
        stream.bufferedBytes += bytes;
        if (isBusinessTraffic(env)) peer.lastBusinessReceivedAt = this.monotonicNow();
      }
      stream.assemblies.set(meta.seq, assembly);
      if (assembly.chunks.size === assembly.total) {
        const json = Array.from({ length: assembly.total }, (_, index) => assembly.chunks.get(index) ?? "").join("");
        stream.assemblies.delete(meta.seq);
        try {
          decodeTransportJson(json, assembly.totalBytes);
        } catch {
          stream.bufferedBytes -= assembly.bytes;
          this.log.warn(`dropping invalid reliable reassembly seq=${meta.seq}`);
          this.sendTransportAck(env.src, meta.streamId, stream.lastDeliveredSeq);
          return { handled: true };
        }
        stream.ready.set(meta.seq, {
          env,
          json,
          receivedAt: assembly.receivedAt,
          readyAt: frameReceivedAt,
          ...assembly.readyDeadlineAt !== void 0 ? { readyDeadlineAt: assembly.readyDeadlineAt } : {}
        });
      }
    }
    const result = this.drainTransportStream(env.src, meta.streamId, stream);
    return { handled: true, result };
  }
  /**
   * 入站协商只读期限不变量（唯一所有者）：
   * - 仅当双方已协商 `read-deadline-v1`、同账号非 scoped 对端且为 `invoke` 时，将携带 `meta.deadlineMs`
   *   的帧（单帧或分片第 0 片）按**该帧自身到达本机的单调时刻 `frameReceivedAt`** 立即换算为本机
   *   绝对截止上界 `Math.max(1, frameReceivedAt + meta.deadlineMs)`；
   * - 重传重复第 0 片或乱序重组（后片先到、第 0 片后到）统一写入 `assembly.readyDeadlineAt` 并取单调不减
   *   上界，绝不把重传剩余预算叠加到更早分片的 `assembly.receivedAt` 上；
   * - 旧端/超长预算省略 `deadlineMs`、以及写操作（由 `rememberInboundInvokeChannel` 白名单复核）永不生成过期时间。
   */
  resolveInboundInvokeDeadlineAt(peer, env, meta, frameReceivedAt) {
    if (peer.acceptsReadDeadline !== true || env.kind !== "invoke" || !env.src || isScopedPeer(env.src) || meta.deadlineMs === void 0) {
      return void 0;
    }
    return Math.max(1, frameReceivedAt + meta.deadlineMs);
  }
  drainTransportStream(src, streamId, stream) {
    if (stream.drain) {
      stream.drainRequested = true;
      return stream.drain;
    }
    const delayAck = this.peerTransport.get(src)?.acceptsAckV2 === true;
    const drain = async () => {
      let deliveredSinceAck = 0;
      let deliveredBytesSinceAck = 0;
      let lastAckSentSeq = stream.lastDeliveredSeq;
      let sentAck = false;
      do {
        stream.drainRequested = false;
        this.applyReceiveStreamBase(stream);
        while (stream.ready.has(stream.lastDeliveredSeq + 1)) {
          if (!this.isReceiveStreamActive(src, streamId, stream)) break;
          const nextSeq = stream.lastDeliveredSeq + 1;
          const ready = stream.ready.get(nextSeq);
          const deliveredBytes = byteLength(ready.json);
          let logical;
          try {
            const payload = decodeTransportJson(ready.json);
            logical = { ...ready.env, payload };
            if (logical.kind === "invoke-result") this.receivedDiagnosticBytes.set(logical, deliveredBytes);
            if (logical.kind === "invoke" && ready.readyDeadlineAt !== void 0) {
              this.receivedReadExpiresAt.set(logical, ready.readyDeadlineAt);
            }
          } catch {
            this.log.warn(`dropping reliable payload decode failure seq=${nextSeq}`);
            break;
          }
          stream.deliveringSeq = nextSeq;
          const assemblyMs = Math.round(ready.readyAt - ready.receivedAt);
          const orderedWaitMs = Math.round(this.monotonicNow() - ready.readyAt);
          if ((logical.kind === "invoke" || logical.kind === "invoke-result") && (assemblyMs >= 250 || orderedWaitMs >= 250)) {
            this.stallDiagnostics.record("receive", {
              request: diagnosticRef(logical.id),
              src: diagnosticRef(src),
              seq: nextSeq,
              assemblyMs,
              orderedWaitMs,
              bytes: deliveredBytes
            });
            this.log.debug(`device-link receive timing kind=${logical.kind} request=${logical.id?.slice(0, 8) ?? "none"} src=${shortDeviceRef(src)} seq=${nextSeq} assemblyMs=${assemblyMs} orderedWaitMs=${orderedWaitMs}`);
          }
          let handled;
          try {
            handled = isTransportSkipPayload(logical.payload) ? true : await this.dispatchEnvelope(logical);
          } finally {
            stream.deliveringSeq = null;
          }
          if (!handled) {
            this.applyReceiveStreamBase(stream);
            if (stream.lastDeliveredSeq >= nextSeq) continue;
            this.log.warn(`reliable payload handler failed seq=${nextSeq}; waiting for retry`);
            break;
          }
          stream.ready.delete(nextSeq);
          stream.bufferedBytes -= deliveredBytes;
          stream.lastDeliveredSeq = nextSeq;
          this.applyReceiveStreamBase(stream);
          deliveredSinceAck += 1;
          deliveredBytesSinceAck += deliveredBytes;
          stream.unackedMessages = (stream.unackedMessages ?? 0) + 1;
          stream.unackedBytes = (stream.unackedBytes ?? 0) + deliveredBytes;
          if (logical.kind !== "push") stream.unackedNonPush = true;
          const delayThisAck = delayAck && !stream.unackedNonPush;
          if ((delayThisAck ? stream.unackedMessages >= TRANSPORT_DELAYED_ACK_MESSAGES || stream.unackedBytes >= TRANSPORT_DELAYED_ACK_BYTES : deliveredSinceAck >= RELIABLE_ACK_BATCH_MESSAGES || deliveredBytesSinceAck >= RELIABLE_ACK_BATCH_BYTES) && this.isReceiveStreamActive(src, streamId, stream)) {
            if (this.sendTransportAck(src, streamId, stream.lastDeliveredSeq)) {
              lastAckSentSeq = stream.lastDeliveredSeq;
              sentAck = true;
            }
            deliveredSinceAck = 0;
            deliveredBytesSinceAck = 0;
          }
        }
      } while (stream.drainRequested);
      if (this.isReceiveStreamActive(src, streamId, stream) && (!sentAck || stream.lastDeliveredSeq !== lastAckSentSeq)) {
        if (delayAck && !stream.unackedNonPush && (stream.unackedMessages ?? 0) > 0) {
          this.scheduleDelayedAck(src, streamId, stream);
        } else {
          this.sendTransportAck(src, streamId, stream.lastDeliveredSeq);
        }
      }
    };
    const task = Promise.resolve().then(drain).finally(() => {
      if (stream.drain === task) stream.drain = null;
    });
    stream.drain = task;
    return task;
  }
  messageReuse = new SessionMessageReuse();
  historyViewDelta = new HistoryViewDeltaCache();
  listingReadCoalescer = new RemoteListingReadCoalescer(() => this.monotonicNow());
  retiredReadInvokes = new RetiredInvokeTracker();
  invokeResultCache;
  inboundInvokeTransfer = new InboundInvokeTransferOptions();
  /** 被控端：各控制端各请求最近一次发出的结果全文，供 `transfer.delta` 回增量。 */
  invokeDeltaBases = new InvokeDeltaBases();
  /** Channel of each recent inbound invoke, so a queued reply can be labelled. Diagnostics only. */
  inboundInvokeChannels = /* @__PURE__ */ new Map();
  /** Bounded IDs of recent outbound lightweight provider-share invokes, so late replies after timeout stay classified. */
  outboundLightweightShareInvokes = /* @__PURE__ */ new Set();
  /** Monotonic expiry ceiling for recent inbound read-only invokes, bounded alongside inboundInvokeChannels. */
  inboundInvokeDeadlines = /* @__PURE__ */ new Map();
  rememberOutboundLightweightShareInvoke(dst, id2) {
    const key3 = `${dst}\0${id2}`;
    this.outboundLightweightShareInvokes.delete(key3);
    this.outboundLightweightShareInvokes.add(key3);
    while (this.outboundLightweightShareInvokes.size > 512) {
      this.outboundLightweightShareInvokes.delete(this.outboundLightweightShareInvokes.values().next().value);
    }
  }
  backlogWarnings = new BacklogWarnLimiter();
  pushDecodeWarnings = new BacklogWarnLimiter();
  /** transport-ack-v2 的延后 ACK 定时器及其 stream；连接停止时一并清掉，stream 也复位。 */
  delayedAckTimers = /* @__PURE__ */ new Map();
  /** 本进程内解不开过压缩推送的对端:之后的 link-open 不再向它声明 push-deflate。 */
  pushDeflateRejectedPeers = /* @__PURE__ */ new Map();
  rememberInboundInvokeChannel(env) {
    const channel2 = env.payload?.channel;
    if (!isBacklogChannel(channel2) && !(typeof channel2 === "string" && SHARE_LIGHTWEIGHT_INVOKE_CHANNELS.has(channel2)) || !env.src || !env.id || env.id.length > 128) return;
    const key3 = `${env.src}\0${env.id}`;
    this.inboundInvokeChannels.delete(key3);
    this.inboundInvokeChannels.set(key3, channel2);
    while (this.inboundInvokeChannels.size > 512) {
      const oldest = this.inboundInvokeChannels.keys().next().value;
      this.inboundInvokeChannels.delete(oldest);
      this.inboundInvokeDeadlines.delete(oldest);
    }
    this.inboundInvokeDeadlines.delete(key3);
    const negotiatedExpiresAt = this.receivedReadExpiresAt.get(env);
    if (negotiatedExpiresAt !== void 0 && !isScopedPeer(env.src) && this.peerTransport.get(env.src)?.acceptsReadDeadline === true && isPeerResetRetryableReadChannel(channel2)) {
      this.inboundInvokeDeadlines.set(key3, negotiatedExpiresAt);
    }
  }
  isInboundReadInvokeExplicitlyRetired(dst, requestId) {
    if (!requestId) return false;
    return this.inboundInvokeDeadlines.get(`${dst}\0${requestId}`) === 0;
  }
  retireInboundReadResults(dst, requestIds) {
    const eligible = /* @__PURE__ */ new Set();
    for (const requestId of requestIds) {
      if (!requestId || requestId.length > 128) continue;
      const key3 = `${dst}\0${requestId}`;
      const channel2 = this.inboundInvokeChannels.get(key3);
      if (channel2 && isPeerResetRetryableReadChannel(channel2)) {
        eligible.add(requestId);
        this.inboundInvokeDeadlines.set(key3, 0);
      }
    }
    if (eligible.size === 0) return 0;
    const peer = this.peerTransport.get(dst);
    if (!peer || peer.pending.size === 0) return 0;
    const replaced = [];
    for (const [seq, pending] of peer.pending) {
      if (pending.envelope.kind !== "invoke-result" || isTransportSkipPayload(pending.envelope.payload) || !pending.envelope.id || !eligible.has(pending.envelope.id)) continue;
      this.replacePendingWithSkip(peer, seq, pending);
      replaced.push(pending);
    }
    for (const pending of replaced) {
      this.sendSkipPlaceholderNow(dst, peer, pending);
    }
    return replaced.length;
  }
  retireExpiredInvokeResults(dst, peer, sendNow = true) {
    if (peer.pending.size === 0) return 0;
    const now = this.monotonicNow();
    const replaced = [];
    for (const [seq, pending] of peer.pending) {
      if (pending.envelope.kind !== "invoke-result" || isTransportSkipPayload(pending.envelope.payload) || pending.expiresAt === void 0 || now < pending.expiresAt) continue;
      this.replacePendingWithSkip(peer, seq, pending);
      replaced.push(pending);
    }
    if (replaced.length > 0) {
      this.log.debug(
        `retired ${replaced.length} expired read invoke-result(s) into transport-skip for peer ${shortDeviceRef(dst)}`
      );
      if (sendNow) {
        for (const pending of replaced) {
          this.sendSkipPlaceholderNow(dst, peer, pending);
        }
      }
    }
    return replaced.length;
  }
  trimStalledReliableQueue(dst, peer, trigger) {
    this.retireExpiredInvokeResults(dst, peer);
    if (peer.sendPhase === "ready") return;
    const oldest = peer.pending.values().next().value;
    const cutoff = this.monotonicNow() - this.timing.stalledLinkPendingMaxAgeMs;
    if (!oldest || oldest.enqueuedAt >= cutoff) return;
    const context = () => `trigger=${trigger} sendPhase=${peer.sendPhase} queue=[${summarizeQueuedChannels(peer.pending.values())}]`;
    if (this.isDiscardablePending(oldest)) {
      this.dropDiscardablePendingPrefix(dst, peer, false, `from stalled queue ${context()}`);
    }
    if (peer.sendPhase !== "down" || peer.pending.size === 0) return;
    for (const pending of peer.pending.values()) {
      if (pending.enqueuedAt >= cutoff || pending.envelope.kind === "invoke-result" && !isTransportSkipPayload(pending.envelope.payload)) return;
    }
    this.log.warn(
      `abandoning ${peer.pending.size} stalled reliable frame(s) for peer ${shortDeviceRef(dst)} (link down > ${this.timing.stalledLinkPendingMaxAgeMs}ms) ${context()}`
    );
    this.abandonReliablePending(dst, "reliable link stalled; pending abandoned");
  }
  /** Name what fills a peer's reliable queue; rate-limited, never changes sending. */
  warnSendBacklog(dst, peer, reason) {
    if (reason === "high" && peer.pending.size < BACKLOG_WARN_MESSAGES && peer.pendingBytes < BACKLOG_WARN_BYTES) return;
    if (!this.backlogWarnings.shouldWarn(`${reason}\0${dst}`, this.monotonicNow())) return;
    this.log.warn(summarizeBacklog(dst, this.peerTransport, reason));
  }
  emitFrame(env) {
    if (env.kind === "push" && env.src && !isScopedPeer(env.src) && isEncodedPushPayload(env.payload)) {
      const decoded = decodePushTransfer(env.payload, this.opts.transferCodec);
      if (!decoded.ok) {
        const failures = (this.pushDeflateRejectedPeers.get(env.src) ?? 0) + 1;
        this.pushDeflateRejectedPeers.delete(env.src);
        this.pushDeflateRejectedPeers.set(env.src, failures);
        if (this.pushDeflateRejectedPeers.size > 256) {
          this.pushDeflateRejectedPeers.delete(this.pushDeflateRejectedPeers.keys().next().value);
        }
        if (this.pushDecodeWarnings.shouldWarn(env.src, this.monotonicNow())) {
          this.log.warn(`device-link undecodable push src=${env.src.slice(0, 8)} channel=${diagnosticChannel(env.payload.channel)} failures=${failures} reason=${decoded.reason}; push-deflate disabled for this peer`);
        }
        return false;
      }
      env = { ...env, payload: decoded.push };
    }
    if (env.kind === "push" && env.payload?.channel === DIRECT_LINK_SIGNAL) {
      const signal = parseDirectSignal(env.payload.payload);
      if (signal && env.src && (!isScopedPeer(env.src) || this.hasProviderShareDirectLease(env.src))) {
        this.directNegotiator?.receive(env.src, signal);
      }
      return true;
    }
    if (env.kind === "invoke") this.rememberInboundInvokeChannel(env);
    if (env.src && this.isDirectActivityEnvelope(env, env.src)) this.directNegotiator?.activity(env.src);
    if (env.kind === "invoke" && env.src && env.id && !isScopedPeer(env.src)) {
      this.inboundInvokeTransfer.record(env.src, env.id, env.payload);
      const inboundTransfer = this.inboundInvokeTransfer.get(env.src, env.id);
      if (inboundTransfer?.retired) {
        this.retireInboundReadResults(
          env.src,
          inboundTransfer.retired.filter((retiredId) => retiredId !== env.id)
        );
      }
    }
    if (env.kind === "push" && env.src) {
      const push = env.payload;
      const decoded = decodeModelSpeedPayload(push.channel, push.payload);
      if (decoded !== push.payload) env = { ...env, payload: { ...push, payload: decoded } };
      this.messageReuse.receive(env.src, push.channel, decoded);
      this.historyViewDelta.receive(env.src, push.channel, decoded);
      this.listingReadCoalescer.onSourcePush(env.src, push.channel);
    }
    let ok = true;
    let chain = null;
    for (const cb of this.frameHandlers) {
      const run = () => {
        try {
          const result = cb(env);
          if (isPromiseLike(result)) {
            return Promise.resolve(result).then(
              () => void 0,
              (err) => {
                this.log.error("frame handler threw", err);
                ok = false;
              }
            );
          }
        } catch (err) {
          this.log.error("frame handler threw", err);
          ok = false;
        }
      };
      if (chain) {
        chain = chain.then(run);
      } else {
        const result = run();
        if (isPromiseLike(result)) chain = result;
      }
    }
    return chain ? chain.then(() => ok) : ok;
  }
  /**
   * Complete messages occupy the bounded sequence window, not unfinished
   * reassembly slots. Recovery can deliver a full window before a missing
   * prefix; sharing the 16-assembly limit drops valid replies until their
   * byte-paced retry (often after the invoke timeout).
   * 接收缓存满时优先保住当前队头。否则未来 seq 占满槽位或字节预算后，
   * 用来补缺口的分片/skip 也进不来，累计 ACK 将永久停住。
   */
  ensureReceiveCapacity(stream, seq, additionalBytes, assembling = false) {
    const fits = () => {
      const hasSlot = stream.ready.has(seq) || stream.assemblies.has(seq);
      const slots = stream.ready.size + stream.assemblies.size + (hasSlot ? 0 : 1);
      const assemblies = stream.assemblies.size + (assembling && !stream.assemblies.has(seq) ? 1 : 0);
      return slots <= MAX_TRANSPORT_SEQUENCE_WINDOW && assemblies <= MAX_TRANSPORT_REASSEMBLIES && stream.bufferedBytes + additionalBytes <= MAX_TRANSPORT_REASSEMBLY_BYTES;
    };
    if (fits()) return true;
    if (seq !== stream.lastDeliveredSeq + 1) return false;
    while (!fits()) {
      const futureSeqs = [
        ...stream.ready.keys(),
        ...stream.assemblies.keys()
      ].filter((bufferedSeq) => bufferedSeq > seq);
      if (futureSeqs.length === 0) return false;
      this.removeReceiveEntry(stream, Math.max(...futureSeqs));
    }
    return true;
  }
  removeReceiveEntry(stream, seq) {
    const assembly = stream.assemblies.get(seq);
    if (assembly) {
      stream.assemblies.delete(seq);
      stream.bufferedBytes -= assembly.bytes;
    }
    const ready = stream.ready.get(seq);
    if (ready) {
      stream.ready.delete(seq);
      stream.bufferedBytes -= byteLength(ready.json);
    }
  }
  isReceiveStreamActive(src, streamId, stream) {
    const peer = this.peerTransport.get(src);
    return !!peer && peer.reliable && peer.receiveReady && peer.remoteStreamId === streamId && peer.receive.get(streamId) === stream && (!this.sameAccountDirectGrace.has(src) || this.hasSameAccountDirectGrace(src));
  }
  isDirectActivityEnvelope(env, peerId, knownChannel2) {
    if (!isProviderSharePeer(peerId)) return true;
    if (env.kind === "invoke") {
      const channel2 = knownChannel2 ?? env.payload?.channel;
      return typeof channel2 !== "string" || !SHARE_LIGHTWEIGHT_INVOKE_CHANNELS.has(channel2);
    }
    if (env.kind === "push") {
      const channel2 = knownChannel2 ?? env.payload?.channel;
      return typeof channel2 !== "string" || !SHARE_LIGHTWEIGHT_PUSH_CHANNELS.has(channel2);
    }
    if (env.kind === "invoke-result") {
      const key3 = env.id ? `${peerId}\0${env.id}` : void 0;
      if (key3 && this.outboundLightweightShareInvokes.has(key3)) return false;
      const channel2 = knownChannel2 ?? (key3 ? this.inboundInvokeChannels.get(key3) : void 0);
      return typeof channel2 !== "string" || !SHARE_LIGHTWEIGHT_INVOKE_CHANNELS.has(channel2);
    }
    return true;
  }
  sendPeerEnvelope(env, allowClosedLegacyResponse = false, canRerouteBeforeWrite) {
    if (env.dst && this.isDirectActivityEnvelope(env, env.dst)) this.directNegotiator?.activity(env.dst);
    if (!env.dst || !isReliableKind(env.kind)) {
      this.sendBestEffortRoutedEnvelope(env);
      return false;
    }
    const routedEnv = env.id ? env : { ...env, id: createRequestId() };
    const peer = this.getPeerTransport(env.dst);
    if (peer.explicitlyClosed && !this.isPeerSendReady(peer) && !isUnlinkedLegacyEnvelope(env) && !allowClosedLegacyResponse) {
      throw new DeviceLinkError("LINK_NOT_OPEN", "control link is closed");
    }
    if (!peer.reliable) {
      this.sendRoutedEnvelope(routedEnv);
      if (!this.pending.has(routedEnv.id)) {
        this.settleOutboundRouteAttemptsForId(env.dst, routedEnv.id);
      }
      return false;
    }
    const replyKey = routedEnv.kind === "invoke-result" && env.id ? `${env.dst}\0${env.id}` : void 0;
    const diagChannel = backlogLabel(routedEnv, replyKey ? this.inboundInvokeChannels.get(replyKey) : void 0);
    this.trimStalledReliableQueue(env.dst, peer, diagChannel);
    const seq = peer.nextSeq;
    let frames;
    let reservedBytes;
    try {
      frames = encodeReliableFrames(
        routedEnv,
        peer.streamId,
        seq,
        this.getTransportBaseSeq(peer)
      );
      reservedBytes = this.measurePendingReservation(routedEnv, peer.streamId, seq);
    } catch (err) {
      throw new DeviceLinkError(
        "PAYLOAD_TOO_LARGE",
        err instanceof Error ? err.message : String(err)
      );
    }
    const hasPendingCapacity = () => peer.pending.size < MAX_TRANSPORT_PENDING_MESSAGES && peer.pendingBytes + reservedBytes <= MAX_TRANSPORT_PENDING_BYTES;
    const additionalFrames = Math.max(1, frames.length);
    const previousBaseSeq = this.getTransportBaseSeq(peer);
    const viaDirect = this.directChannelForSend(env.dst, peer) !== null;
    const burstBudget = this.relayBurstBudgetForSend();
    const burstAllowed = viaDirect || !burstBudget || burstBudget.canTake(
      env.dst,
      additionalFrames,
      this.getRelayBurstPeers(env.dst),
      this.monotonicNow()
    );
    const willSendNow = this.isPeerSendReady(peer) && (!this.isOutsideReceiveWindow(peer, seq) || !hasPendingCapacity()) && !this.shouldHoldRecoverySend(peer, additionalFrames) && burstAllowed && (viaDirect || !this.isRelaySendPaced() || this.congestionSendBudget.canTake(
      env.dst,
      additionalFrames,
      this.getReadyReliablePeers(env.dst),
      this.monotonicNow()
    ));
    if (canRerouteBeforeWrite && (!willSendNow || !hasPendingCapacity()) && canRerouteBeforeWrite()) {
      throw new DeviceLinkUnsentInvokeError();
    }
    if (willSendNow && !viaDirect) {
      const bytes = this.measureReliableFrames(frames);
      if (canRerouteBeforeWrite && !this.canWriteReliableBytes(bytes) && canRerouteBeforeWrite()) throw new DeviceLinkUnsentInvokeError();
      this.assertWebSocketCapacity(bytes);
    }
    if (!hasPendingCapacity()) {
      if (routedEnv.kind === "invoke-result") {
        this.dropDiscardablePendingPrefix(env.dst, peer, false, "to make room for invoke-result");
      } else if (routedEnv.kind === "push" && isCoalesciblePushEnvelope(routedEnv)) {
        this.dropOldestDiscardableForPushAdmission(env.dst, peer, reservedBytes);
      } else {
        this.dropDiscardablePendingPrefix(env.dst, peer, true, "after pending push TTL expiry");
      }
    }
    if (!hasPendingCapacity()) {
      this.warnSendBacklog(env.dst, peer, "full");
      if (routedEnv.kind === "invoke-result" && this.trySendResultPastStalledWindow(routedEnv, peer)) {
        return false;
      }
      throw new DeviceLinkError(
        "BACKPRESSURE",
        `reliable transport buffer is full for peer ${shortDeviceRef(env.dst)}`
      );
    }
    const pending = {
      seq,
      envelope: routedEnv,
      bytes: reservedBytes,
      attempts: 0,
      lastSentAt: 0,
      sent: false,
      enqueuedAt: this.monotonicNow(),
      relaySigningSession: this.opts.frameAuth?.()?.peerChallenge?.session,
      lastBlockedBy: willSendNow ? void 0 : !this.isPeerSendReady(peer) ? "link" : this.isOutsideReceiveWindow(peer, seq) ? "receive-window" : this.shouldHoldRecoverySend(peer, additionalFrames) ? "recovery-ack" : "relay-budget",
      diagChannel,
      expiresAt: replyKey ? this.inboundInvokeDeadlines.get(replyKey) : void 0
    };
    peer.pending.set(seq, pending);
    peer.pendingBytes += reservedBytes;
    peer.nextSeq = seq + 1;
    this.warnSendBacklog(env.dst, peer, "high");
    if (reservedBytes >= 256 * 1024) this.stallDiagnostics.record("send", {
      outcome: "queued",
      request: diagnosticRef(routedEnv.id),
      dst: diagnosticRef(env.dst),
      channel: pending.diagChannel,
      seq,
      bytes: reservedBytes,
      transport: this.transportDiagnostic(env.dst)
    });
    if (!burstAllowed && pending.lastBlockedBy === "relay-budget") {
      pending.lastBlockedBy = "relay-burst";
      this.accelerateRelayBurstDrain(env.dst, peer);
    }
    if (willSendNow) {
      try {
        const sentFrames = this.sendReliableFrames(peer, pending);
        this.noteRecoveryFrames(peer, sentFrames);
      } catch (err) {
        if (!pending.sent) {
          peer.pending.delete(seq);
          peer.pendingBytes -= reservedBytes;
          if (peer.nextSeq === seq + 1) peer.nextSeq = seq;
          throw err;
        }
        this.log.debug(`reliable transport initial send interrupted for ${shortDeviceRef(env.dst)}`, err);
      }
    }
    if (isBusinessTraffic(env)) peer.lastBusinessSentAt = this.monotonicNow();
    if (this.isPeerSendReady(peer)) {
      if (this.getTransportBaseSeq(peer) !== previousBaseSeq) {
        this.retryPending(env.dst, { ignoreInterval: false, onlyUnsent: true });
      }
      this.ensureRetryTimer(env.dst);
    }
    return true;
  }
  /** A full live window cannot evict its head. Only completed replies may bypass
   * it, using the existing legacy result format that callers pair by request id.
   * Never infer a stalled window from unrelated peer traffic or local pacing. */
  trySendResultPastStalledWindow(env, peer) {
    const head = peer.pending.values().next().value;
    if (this.status !== "online" || !this.isPeerSendReady(peer) || !head?.sent || head.firstSentAt === void 0 || head.attempts < 2) return false;
    const dst = env.dst;
    const bytes = this.measureReliableFrames([env]);
    if (bytes > MAX_FRAME_BYTES || !this.canWriteReliableBytes(bytes)) return false;
    const peers = this.getReadyReliablePeers(dst);
    const now = this.monotonicNow();
    const congestionBudget = this.isRelaySendPaced() ? this.congestionSendBudget : null;
    const localBudget = this.localSendPressure ? this.localSendBudget : null;
    const credits = Math.ceil(bytes / SOCKET_SEND_CREDIT_BYTES);
    const burstBudget = this.relayBurstBudgetForSend();
    if (burstBudget && !burstBudget.canTake(dst, 1, this.getRelayBurstPeers(dst), now)) return false;
    if (congestionBudget && !congestionBudget.canTake(dst, 1, peers, now)) return false;
    if (localBudget && !localBudget.canTake(dst, credits, peers, now)) return false;
    if (congestionBudget && !congestionBudget.take(dst, 1, peers, now)) return false;
    if (localBudget && !localBudget.take(dst, credits, peers, now)) {
      congestionBudget?.refund(dst, 1);
      return false;
    }
    let written = false;
    if (burstBudget && !burstBudget.take(dst, 1, this.getRelayBurstPeers(dst), now)) {
      congestionBudget?.refund(dst, 1);
      localBudget?.refund(dst, credits);
      return false;
    }
    try {
      const id2 = this.sendRoutedEnvelope(env, peer.linkGeneration, true);
      written = true;
      if (id2) this.settleOutboundRouteAttemptsForId(dst, id2);
      peer.lastBusinessSentAt = this.monotonicNow();
      return true;
    } catch (error) {
      if (error instanceof DeviceLinkError && error.code === "PAYLOAD_TOO_LARGE") return false;
      throw error;
    } finally {
      if (!written) {
        burstBudget?.refund(dst, 1);
        congestionBudget?.refund(dst, 1);
        localBudget?.refund(dst, credits);
      }
    }
  }
  /**
   * 实际写进 ws 的**帧**数(一条逻辑消息可能分多帧)。
   * 一分片都没写出才抛;中途竞态只返回已上网的帧数,让恢复预算能结算部分突发。
   */
  sendReliableFrames(peer, pending) {
    const frameAuth = this.opts.frameAuth?.();
    if (pending.relaySigningSession !== frameAuth?.peerChallenge?.session) {
      pending.relaySigningSession = frameAuth?.peerChallenge?.session;
      const id2 = pending.envelope.id;
      const request = this.pending.get(id2);
      if (request) {
        this.pending.delete(id2);
        request.reject(new DeviceLinkError("NOT_CONNECTED", "relay signing identity changed"));
      }
      this.dropReliablePendingForRequest(pending.envelope.dst, id2);
      return 0;
    }
    if (pending.envelope.kind === "invoke" && pending.envelope.id && this.pending.get(pending.envelope.id)?.expireIfOverdue()) return 0;
    if (!pending.sent && this.isOutsideReceiveWindow(peer, pending.seq)) {
      pending.lastBlockedBy = "receive-window";
      return 0;
    }
    let outboundDeadlineMs;
    if (peer.acceptsReadDeadline === true && pending.envelope.kind === "invoke" && pending.envelope.id && !isTransportSkipPayload(pending.envelope.payload)) {
      const req = this.pending.get(pending.envelope.id);
      const afterWriteMs = req?.readDeadlineAfterWriteMs;
      if (afterWriteMs !== void 0) {
        const writtenAt = req?.firstWrittenMonotonicAt?.();
        const remaining = writtenAt === void 0 ? afterWriteMs : Math.ceil(writtenAt + afterWriteMs - this.monotonicNow());
        outboundDeadlineMs = Math.min(MAX_TRANSPORT_READ_DEADLINE_MS, Math.max(1, remaining));
      }
    }
    const frames = encodeReliableFrames(
      pending.envelope,
      peer.streamId,
      pending.seq,
      this.getTransportBaseSeq(peer),
      outboundDeadlineMs
    );
    const wireBytes = this.measureReliableFrames(frames);
    const direct = this.directChannelForSend(pending.envelope.dst, peer);
    if (direct) {
      const sentDirect = this.sendReliableFramesDirect(peer, pending, frames, wireBytes, direct);
      if (sentDirect !== null) return sentDirect;
      const head = peer.pending.values().next().value;
      if (head && head !== pending && !head.sent) return 0;
    }
    if (this.status !== "online") {
      pending.lastBlockedBy = "socket";
      return 0;
    }
    if (frameAuth?.peerChallenge && frameAuth.peerChallenge.state(pending.envelope.dst) !== "ready") {
      const dst = pending.envelope.dst;
      this.probeRelayChallenge(dst, this.ensureRelayChallenge(dst, frameAuth));
      pending.lastBlockedBy = "link";
      return 0;
    }
    const peers = this.getReadyReliablePeers(pending.envelope.dst);
    const budgetNow = this.monotonicNow();
    const congestionBudget = this.isRelaySendPaced() ? this.congestionSendBudget : null;
    const burstBudget = this.relayBurstBudgetForSend();
    const burstPeers = burstBudget ? this.getRelayBurstPeers(pending.envelope.dst) : [];
    if (burstBudget && !burstBudget.canTake(pending.envelope.dst, frames.length, burstPeers, budgetNow)) {
      pending.lastBlockedBy = "relay-burst";
      if (!pending.sent) this.accelerateRelayBurstDrain(pending.envelope.dst, peer);
      return 0;
    }
    if (congestionBudget && !congestionBudget.canTake(
      pending.envelope.dst,
      frames.length,
      peers,
      budgetNow
    )) {
      pending.lastBlockedBy = "relay-budget";
      return 0;
    }
    this.assertWebSocketCapacity(wireBytes);
    if (!this.canWriteReliableBytes(wireBytes)) {
      pending.lastBlockedBy = "socket";
      return 0;
    }
    const localBudget = this.localSendPressure ? this.localSendBudget : null;
    const byteCredits = Math.ceil(wireBytes / SOCKET_SEND_CREDIT_BYTES);
    if (localBudget && !localBudget.canTake(
      pending.envelope.dst,
      byteCredits,
      peers,
      budgetNow
    )) {
      pending.lastBlockedBy = "socket-budget";
      return 0;
    }
    if (congestionBudget) {
      if (!congestionBudget.take(
        pending.envelope.dst,
        frames.length,
        peers,
        budgetNow
      )) {
        pending.lastBlockedBy = "relay-budget";
        return 0;
      }
    }
    if (localBudget && !localBudget.take(pending.envelope.dst, byteCredits, peers, budgetNow)) {
      congestionBudget?.refund(pending.envelope.dst, frames.length);
      pending.lastBlockedBy = "socket-budget";
      return 0;
    }
    if (burstBudget && !burstBudget.take(pending.envelope.dst, frames.length, burstPeers, budgetNow)) {
      congestionBudget?.refund(pending.envelope.dst, frames.length);
      localBudget?.refund(pending.envelope.dst, byteCredits);
      pending.lastBlockedBy = "relay-burst";
      if (!pending.sent) this.accelerateRelayBurstDrain(pending.envelope.dst, peer);
      return 0;
    }
    let sent = 0;
    let writtenBytes = 0;
    try {
      this.assertWebSocketCapacity(wireBytes);
      for (const frame of frames) {
        this.sendRoutedEnvelope(frame, peer.linkGeneration, true);
        writtenBytes += byteLength(JSON.stringify(encodeScopedEnvelope(frame, ALL_SCOPES)));
        pending.sent = true;
        sent += 1;
      }
    } catch (err) {
      if (sent === 0) throw err;
      this.log.debug(
        `reliable transport send interrupted after ${sent} frame(s) for seq=${pending.seq}`,
        err
      );
    } finally {
      burstBudget?.refund(pending.envelope.dst, frames.length - sent);
      congestionBudget?.refund(pending.envelope.dst, frames.length - sent);
      localBudget?.refund(pending.envelope.dst, byteCredits - Math.ceil(writtenBytes / SOCKET_SEND_CREDIT_BYTES));
      this.noteReliableWrite(peer, pending, sent, "relay");
    }
    return sent;
  }
  /** 一次物理写出(relay 或直连)之后的统一记账。 */
  noteReliableWrite(peer, pending, sent, path) {
    if (sent <= 0) return;
    if (path === "relay") this.stallDiagnostics.countRelayTraffic(
      pending.diagChannel ?? "unknown",
      pending.writtenPreviously ? "replayFrames" : "firstFrames",
      sent
    );
    pending.writtenPreviously = true;
    const ageMs = Math.round(this.monotonicNow() - pending.enqueuedAt);
    if ((pending.envelope.kind === "invoke" || pending.envelope.kind === "invoke-result") && (ageMs >= 250 || pending.attempts > 0)) {
      this.log.debug(`device-link send timing kind=${pending.envelope.kind} request=${pending.envelope.id?.slice(0, 8) ?? "none"} dst=${shortDeviceRef(pending.envelope.dst)} seq=${pending.seq} path=${path} ${pending.attempts === 0 ? "queueMs" : "ageMs"}=${ageMs} attempt=${pending.attempts + 1} frames=${sent} bytes=${pending.bytes} pending=${peer.pending.size} congestion=${this.congestionCloseStreak} lastBlockedBy=${pending.lastBlockedBy ?? "none"} socketBufferedBytes=${this.ws?.bufferedAmount ?? 0}`);
    }
    pending.lastBlockedBy = void 0;
    pending.sent = true;
    pending.path = path;
    if (pending.attempts === 0) pending.firstSentAt = this.monotonicNow();
    pending.attempts++;
    pending.lastSentAt = Date.now();
    this.logRecoveryStage(pending.envelope.dst, "first-reliable-write", ` seq=${pending.seq} frames=${sent}`);
    if (pending.envelope.kind === "invoke-result") {
      this.logRecoveryStage(pending.envelope.dst, "first-response-write", ` seq=${pending.seq} frames=${sent}`);
    }
  }
  // ─── 内部:直连选路(直连优先、中继兜底) ─────────────────────────────────────
  /** 可靠帧此刻能否走直连：双方已提交可靠链路、本机发送方向就绪且接入了通道。 */
  directChannelForSend(dst, peer) {
    if (!peer.reliable || !this.isPeerSendReady(peer)) return null;
    return this.usableDirectPath(dst);
  }
  /**
   * 经直连写出一条可靠消息的全部分片。返回 null 表示一帧都没写出且通道已撤下，
   * 调用方改走 relay；返回 0 表示暂缓发送或部分写入后已安排从队头恢复。
   */
  sendReliableFramesDirect(peer, pending, frames, wireBytes, channel2) {
    this.assertTransportAllowed();
    const dst = pending.envelope.dst;
    const buffered = channel2.bufferedAmount ?? 0;
    if (buffered > 0 && buffered + wireBytes > DIRECT_PATH_HIGH_WATER_BYTES) {
      const now = this.monotonicNow();
      const waiting = peer.directBufferWait;
      if (!waiting || waiting.channel !== channel2 || buffered < waiting.bytes) {
        peer.directBufferWait = { channel: channel2, bytes: buffered, since: now };
      } else {
        waiting.bytes = buffered;
        if (now - waiting.since >= retransmitBaseMs(peer.rtt, this.timing.transportRetryIntervalMs)) {
          this.detachDirectPath(dst, "buffer-timeout");
          return null;
        }
      }
      pending.lastBlockedBy = "direct-buffer";
      return 0;
    }
    peer.directBufferWait = void 0;
    let sent = 0;
    for (const frame of frames) {
      try {
        this.assertTransportAllowed();
        channel2.send(JSON.stringify(frame));
      } catch (err) {
        this.log.debug(`device-link direct send failed dst=${shortDeviceRef(dst)} seq=${pending.seq} frames=${sent}`, err);
        break;
      }
      sent += 1;
    }
    if (sent === 0) {
      this.detachDirectPath(dst, "send-failed");
      return null;
    }
    if (pending.envelope.id) this.pending.get(pending.envelope.id)?.noteFirstWrite?.();
    this.noteReliableWrite(peer, pending, sent, "direct");
    if (sent < frames.length) {
      this.detachDirectPath(dst, "send-failed");
      return 0;
    }
    return sent;
  }
  /**
   * 撤下直连并切回 relay。经直连写出、仍未确认的消息恢复为未发送，按 relay 的
   * 恢复预算重发(先发一批探测，收到 ACK 再继续)。只作用于这一台设备：不重连
   * relay、不重建链路、不影响其它设备的链路与在途请求。
   */
  detachDirectPath(deviceId, reason) {
    if (reason === "link-closed" || reason === "peer-offline" || reason === "stopped") {
      this.directNegotiator?.forget(deviceId);
    }
    const channel2 = this.directPaths.get(deviceId);
    if (!channel2) return;
    if (reason === "ack-timeout" || reason === "buffer-timeout" || reason === "send-failed") {
      this.stallDiagnostics.record("path", { dst: diagnosticRef(deviceId), reason, transport: this.transportDiagnostic(deviceId) });
    }
    this.directPaths.delete(deviceId);
    const grace = this.sameAccountDirectGrace.get(deviceId);
    const signalingLost = !!grace && (this.status !== "online" || grace.peerOffline);
    this.clearSameAccountDirectGrace(deviceId);
    this.closeDirectChannel(deviceId, channel2, reason);
    const peer = this.peerTransport.get(deviceId);
    let resent = 0;
    if (peer) {
      peer.directBufferWait = void 0;
      peer.lastInboundPath = "relay";
      for (const pending of peer.pending.values()) {
        if (pending.path !== "direct") continue;
        pending.path = void 0;
        pending.sent = false;
        resetReliableSendRound(pending);
        resent += 1;
      }
      if (resent > 0) {
        peer.recoveryNeedsAck = true;
        peer.recoveryFramesSent = 0;
      }
    }
    const message = `device-link direct path closed dst=${shortDeviceRef(deviceId)} reason=${reason} resendViaRelay=${resent}`;
    if (reason === "ack-timeout" || reason === "buffer-timeout" || reason === "send-failed") this.log.warn(message);
    else this.log.info(message);
    this.emitPeerPathChanged({ deviceId, path: "relay", reason, ...resent > 0 ? { resent } : {} });
    if (signalingLost) {
      this.invokeScheduler.cancel(deviceId, new DeviceLinkError("NOT_CONNECTED", "direct path lost during signaling outage"));
      if (peer) this.markPeerLinkDown(peer);
      this.notifyPeerRouteOffline(deviceId, this.getPeerLinkGeneration(deviceId));
    }
    if (resent === 0) return;
    void Promise.resolve().then(() => {
      this.retryPending(deviceId, { ignoreInterval: false, onlyUnsent: true });
      const current = this.peerTransport.get(deviceId);
      if (current?.reliable && this.isPeerSendReady(current) && current.pending.size > 0) {
        this.ensureRetryTimer(deviceId);
      }
    });
  }
  closeDirectChannel(deviceId, channel2, reason) {
    try {
      channel2.close(reason);
    } catch (err) {
      this.log.debug(`device-link direct path close failed dst=${shortDeviceRef(deviceId)}`, err);
    }
  }
  emitPeerPathChanged(change) {
    for (const cb of this.peerPathHandlers) {
      try {
        cb(change);
      } catch (err) {
        this.log.error("device-link peer path handler failed", err);
      }
    }
  }
  /**
   * 直连入站：只接受同账号对端发给本机的可靠数据面帧与累计 ACK。来源取自通道
   * 绑定的设备，不信任帧内 src；跨账号范围、link 控制帧与非可靠帧一律丢弃(它们
   * 只走 relay)。不刷新 relay 心跳：直连有流量不能掩盖 relay 已经失联。
   */
  handleDirectFrame(deviceId, text2) {
    if (this.opts.transportAllowed?.() === false) return;
    if (this.stopped) return;
    if (this.sameAccountDirectGrace.has(deviceId) && !this.hasSameAccountDirectGrace(deviceId)) return;
    const self = this.selfDeviceId;
    const sharePeer = parseProviderSharePeer(deviceId);
    const localAddress = sharePeer && this.hasProviderShareDirectLease(deviceId) ? this.providerShareLocalAddresses.get(deviceId) : void 0;
    if (isScopedPeer(deviceId) && !localAddress) return;
    let parsed;
    try {
      if (byteLength(text2) > MAX_FRAME_BYTES) throw new Error("direct frame too large");
      parsed = JSON.parse(text2);
    } catch {
      this.log.warn(`dropping invalid direct frame from ${shortDeviceRef(deviceId)}`);
      return;
    }
    if (!isRecord2(parsed) || parsed.v !== PROTOCOL_VERSION || typeof parsed.kind !== "string" || !isReliableKind(parsed.kind) || parsed.sharedTask !== void 0 || parsed.providerShare !== void 0 || !self || parsed.dst !== (localAddress ?? self) || parsed.id !== void 0 && typeof parsed.id !== "string") {
      this.log.warn(`dropping disallowed direct frame from ${shortDeviceRef(deviceId)}`);
      return;
    }
    const env = {
      v: PROTOCOL_VERSION,
      kind: parsed.kind,
      ...typeof parsed.id === "string" ? { id: parsed.id } : {},
      src: deviceId,
      dst: localAddress ?? self,
      payload: parsed.payload
    };
    if (!isValidInboundEnvelope(env)) {
      this.log.warn(`dropping invalid direct frame kind=${env.kind} from ${shortDeviceRef(deviceId)}`);
      return;
    }
    const ack = parseTransportAck(env);
    if (ack) {
      this.handleTransportAck(deviceId, ack.streamId, ack.ackSeq, void 0, ack.streamPrefix, ack.delayed);
      return;
    }
    if (sharePeer && !(sharePeer.role === "guest" ? env.kind === "invoke" : env.kind === "invoke-result" || env.kind === "push")) return;
    if (!parseTransportPayload(env.payload)) {
      this.log.warn(`dropping non-reliable direct frame kind=${env.kind} from ${shortDeviceRef(deviceId)}`);
      return;
    }
    const transport = this.ingestTransportEnvelope(env, "direct");
    if (transport.handled) {
      void transport.result?.catch((err) => {
        this.log.error("device-link reliable frame failed", err);
      });
    }
  }
  canWriteReliableBytes(bytes) {
    const buffered = this.ws?.bufferedAmount ?? 0;
    const pressured = buffered > SOCKET_DATA_LOW_WATER_BYTES && (this.localSendPressure || buffered + bytes > SOCKET_DATA_HIGH_WATER_BYTES);
    if (pressured !== this.localSendPressure) {
      this.localSendPressure = pressured;
      if (!pressured) this.localSendBudget.reset();
      for (const [id2, state] of this.peerTransport) {
        if (!state.retryTimer) continue;
        clearInterval(state.retryTimer);
        state.retryTimer = null;
        this.ensureRetryTimer(id2);
      }
    }
    return buffered + bytes <= SOCKET_DATA_HIGH_WATER_BYTES || buffered <= SOCKET_DATA_LOW_WATER_BYTES && buffered + bytes <= MAX_TRANSPORT_WEBSOCKET_BUFFERED_BYTES - SOCKET_CONTROL_RESERVE_BYTES;
  }
  isOutsideReceiveWindow(peer, seq) {
    return seq - this.getTransportBaseSeq(peer) >= MAX_TRANSPORT_REASSEMBLIES;
  }
  getReadyReliablePeers(target) {
    return [...this.peerTransport.entries()].filter(([id2, peer]) => peer.reliable && this.isPeerSendReady(peer) && (id2 === target || peer.pending.size > 0)).map(([id2]) => id2);
  }
  relayBurstBudgetForSend() {
    return this.opts.reliablePeerTransport?.() === true ? null : this.relayBurstBudget;
  }
  getRelayBurstPeers(target) {
    const peers = this.getReadyReliablePeers(target).filter((id2) => id2 === target || !this.directChannelForSend(id2, this.peerTransport.get(id2)));
    if (!peers.includes(target)) peers.push(target);
    const challenge = this.opts.frameAuth?.()?.peerChallenge;
    for (const [dst, queue] of this.relayChallenges) {
      if (queue.frames.size > 0 && challenge?.state(dst) === "ready" && !peers.includes(dst)) peers.push(dst);
    }
    return peers;
  }
  maxRelayBurstHeadFrames() {
    let largest = 1;
    for (const [dst, peer] of this.peerTransport) {
      if (!peer.reliable || !this.isPeerSendReady(peer) || this.directChannelForSend(dst, peer)) continue;
      const head = peer.pending.values().next().value;
      for (const pending of peer.pending.values()) {
        const frames = this.estimateReliableFrameCount(pending);
        if (pending.sent) {
          if (pending.lastBlockedBy === "relay-burst") largest = Math.max(largest, frames);
          continue;
        }
        if (!this.isOutsideReceiveWindow(peer, pending.seq) && (pending === head || !this.shouldHoldRecoverySend(peer, frames))) {
          largest = Math.max(largest, frames);
        }
        break;
      }
    }
    return largest;
  }
  accelerateRelayBurstDrain(dst, peer) {
    if (peer.retryTimer && peer.retryIntervalMs !== void 0 && peer.retryIntervalMs <= RELAY_BURST_INTERVAL_MS) return;
    if (peer.retryTimer) clearInterval(peer.retryTimer);
    peer.retryTimer = null;
    this.ensureRetryTimer(dst);
  }
  measureReliableFrames(frames) {
    return frames.reduce((sum, frame) => sum + byteLength(JSON.stringify(encodeScopedEnvelope(frame, ALL_SCOPES))), 0);
  }
  /**
   * baseSeq 永远不大于当前 seq，因此按 baseSeq=seq 编码就是该 pending
   * 可能占用的最大 wrapper 大小。这样 ACK 推进基线后动态重编码也不会突破
   * 已批准的 pendingBytes 上限。
   */
  measureReservedReliableBytes(env, streamId, seq, deadlineMs) {
    return this.measureReliableFrames(encodeReliableFrames(env, streamId, seq, seq, deadlineMs));
  }
  measurePendingReservation(env, streamId, seq) {
    const hasReadDeadline = env.kind === "invoke" && typeof env.id === "string" && this.pending.get(env.id)?.readDeadlineAfterWriteMs !== void 0;
    const originalBytes = this.measureReservedReliableBytes(
      env,
      streamId,
      seq,
      hasReadDeadline ? MAX_TRANSPORT_READ_DEADLINE_MS : void 0
    );
    if (env.kind !== "invoke" || !env.id || !env.dst) return originalBytes;
    const skipBytes = this.measureReservedReliableBytes({
      v: PROTOCOL_VERSION,
      kind: "invoke",
      id: env.id,
      dst: env.dst,
      payload: makeTransportSkipPayload()
    }, streamId, seq);
    return Math.max(originalBytes, skipBytes);
  }
  rejectedSignatureLogAt = 0;
  rejectedSignatureCount = 0;
  /** 签名不对的帧可能成批出现(时钟不准、证书未同步),日志按分钟汇总。 */
  noteRejectedSignature(src, kind) {
    this.rejectedSignatureCount++;
    const now = Date.now();
    if (now - this.rejectedSignatureLogAt < 6e4) return;
    this.log.warn(
      `dropping device-link frame without a valid device signature src=${shortDeviceRef(src)} kind=${kind} count=${this.rejectedSignatureCount}`
    );
    this.rejectedSignatureLogAt = now;
    this.rejectedSignatureCount = 0;
  }
  /**
   * 这条 link-open 写在对端重拨换掉的连接上，可能随它丢了；Device Link 只重放可靠帧，没人会再发它（2026-12-01 Nara：
   * iPhone 挂起恢复后的 link-open 写在电脑已丢弃的连接上，电脑丢弃全部可靠帧直到 30 秒 SYNC_TIMEOUT）。调用方仍在等时
   * 以原 id 重发一次：已取消（closeLink 不论 link-close 是否发出都先移除 pending）、已回绝、已应答、按任一时钟已过期或
   * 已重发过的都不发；首次写出时间不变，不延长预算。
   */
  resendLostLinkOpen(id2, dst) {
    const pending = this.pending.get(id2);
    const lost = pending?.lostLinkOpen;
    if (!pending || !lost || lost.resent || pending.dst !== dst || !pending.hasWritten() || pending.expireIfOverdue()) return;
    lost.resent = true;
    this.log.info(`device-link re-sending link-open lost with a replaced connection dst=${shortDeviceRef(dst)} request=${id2.slice(0, 8)}`);
    try {
      this.sendRoutedEnvelope(lost.envelope, pending.linkGeneration);
    } catch {
    }
  }
  recoverRelayLinkOpen(dst, auth) {
    const challenge = auth.peerChallenge;
    if (!challenge || challenge.state(dst) === "ready") return;
    for (const [id2, pending] of this.pending) {
      const retry = pending.relayLinkRetry;
      if (!retry || pending.dst !== dst || !pending.hasWritten() || pending.expireIfOverdue()) continue;
      if (retry.session !== challenge.session) {
        this.pending.delete(id2);
        this.settleOutboundRouteAttemptsForId(dst, id2);
        pending.reject(new DeviceLinkError("NOT_CONNECTED", "relay signing identity changed"));
        continue;
      }
      try {
        this.sendRoutedEnvelope(retry.envelope, pending.linkGeneration);
      } catch {
      }
    }
  }
  ensureRelayChallenge(dst, auth) {
    const session = auth.peerChallenge.session;
    let queue = this.relayChallenges.get(dst);
    if (queue && queue.session !== session) {
      this.clearRelayChallenge(dst, new DeviceLinkError("NOT_CONNECTED", "relay signing identity changed"));
      queue = void 0;
    }
    if (queue) return queue;
    if (this.relayChallenges.size >= 32) throw new DeviceLinkError("BACKPRESSURE", "relay authentication queue is full");
    queue = {
      session,
      id: createRequestId(),
      startedAt: Date.now(),
      startedMonotonicAt: this.monotonicNow(),
      lastProbeAt: -Infinity,
      timer: null,
      frames: /* @__PURE__ */ new Map()
    };
    this.relayChallenges.set(dst, queue);
    const retry = () => {
      queue.timer = null;
      if (this.relayChallenges.get(dst) !== queue) return;
      const current = this.opts.frameAuth?.();
      if (current?.peerChallenge?.session !== session) {
        this.clearRelayChallenge(dst, new DeviceLinkError("NOT_CONNECTED", "relay signing identity changed"));
        return;
      }
      if (Date.now() - queue.startedAt >= this.timing.requestTimeoutMs || this.monotonicNow() - queue.startedMonotonicAt >= this.timing.requestTimeoutMs) {
        this.clearRelayChallenge(dst, new DeviceLinkError("BACKPRESSURE", "relay authentication timed out before socket write"));
        return;
      }
      try {
        if (current.peerChallenge?.state(dst) === "ready") this.flushRelayChallenge(dst, current);
        else this.probeRelayChallenge(dst, queue);
      } catch {
      }
      if (this.relayChallenges.get(dst) !== queue) return;
      const delay = current.peerChallenge?.state(dst) === "ready" ? Math.min(RELAY_BURST_INTERVAL_MS, this.timing.transportRetryIntervalMs) : Math.min(1e3, Math.max(100, this.timing.transportRetryIntervalMs));
      queue.timer = setTimeout(retry, delay);
    };
    queue.timer = setTimeout(retry, Math.min(1e3, Math.max(100, this.timing.transportRetryIntervalMs)));
    return queue;
  }
  probeRelayChallenge(dst, queue) {
    if (this.monotonicNow() - queue.lastProbeAt < 100) return;
    queue.lastProbeAt = this.monotonicNow();
    this.sendEnvelope({
      v: PROTOCOL_VERSION,
      kind: "push",
      id: queue.id,
      dst,
      payload: { channel: RELAY_AUTH_CHANNEL, payload: { type: "request" } }
    });
  }
  clearRelayChallenge(dst, error) {
    const queue = this.relayChallenges.get(dst);
    if (!queue) return;
    this.relayChallenges.delete(dst);
    if (queue.timer) clearTimeout(queue.timer);
    for (const { env, bytes, pending } of queue.frames.values()) {
      this.relayChallengeBytes -= bytes;
      this.relayChallengeFrames--;
      if (error && pending && env.id && this.pending.get(env.id) === pending) {
        this.pending.delete(env.id);
        this.settleOutboundRouteAttemptsForId(dst, env.id);
        this.dropReliablePendingForRequest(dst, env.id);
        pending.reject(error);
      }
    }
    return queue;
  }
  cancelRelayQueuedControl(dst) {
    const queue = this.relayChallenges.get(dst);
    if (!queue) return;
    for (const [key3, { env, bytes, pending }] of queue.frames) {
      if (isUnlinkedLegacyEnvelope(env)) continue;
      queue.frames.delete(key3);
      this.relayChallengeBytes -= bytes;
      this.relayChallengeFrames--;
      if (env.id) this.settleOutboundRouteAttemptsForId(dst, env.id);
      if (pending && env.id && this.pending.get(env.id) === pending) {
        this.pending.delete(env.id);
        pending.reject(new DeviceLinkError("LINK_NOT_OPEN", "control link closed before socket write"));
      }
    }
  }
  flushRelayChallenge(dst, auth) {
    const queue = this.relayChallenges.get(dst);
    if (!queue) return;
    if (queue.session !== auth.peerChallenge?.session) {
      this.clearRelayChallenge(dst, new DeviceLinkError("NOT_CONNECTED", "relay signing identity changed"));
      return;
    }
    const remove = (key3, bytes) => {
      if (!queue.frames.delete(key3)) return;
      this.relayChallengeBytes -= bytes;
      this.relayChallengeFrames--;
    };
    for (const [key3, { env, bytes, pending }] of queue.frames) {
      if (this.relayChallenges.get(dst) !== queue) return;
      if (this.opts.frameAuth?.()?.peerChallenge?.session !== queue.session) {
        this.clearRelayChallenge(dst, new DeviceLinkError("NOT_CONNECTED", "relay signing identity changed"));
        return;
      }
      if (pending && (this.pending.get(env.id) !== pending || pending.expireIfOverdue?.())) {
        remove(key3, bytes);
        continue;
      }
      try {
        if (this.sendEnvelope(env)) {
          remove(key3, bytes);
          pending?.noteFirstWrite?.();
        }
      } catch (error) {
        if (error instanceof DeviceLinkError && error.code === "BACKPRESSURE") continue;
        remove(key3, bytes);
        if (pending && this.pending.get(env.id) === pending) {
          this.pending.delete(env.id);
          this.settleOutboundRouteAttemptsForId(dst, env.id);
          this.dropReliablePendingForRequest(dst, env.id);
          pending.reject(error instanceof DeviceLinkError ? error : new DeviceLinkError("NOT_CONNECTED", "socket write failed"));
        }
      }
    }
    if (queue.frames.size === 0) this.clearRelayChallenge(dst);
    this.retryPending(dst, { ignoreInterval: false, onlyUnsent: true });
  }
  assertTransportAllowed() {
    if (this.opts.transportAllowed?.() === false) {
      throw new DeviceLinkError("CHANNEL_NOT_ALLOWED", "Transport disabled by current host policy");
    }
  }
  sendEnvelope(env, allowAuthenticationQueue = true) {
    this.assertTransportAllowed();
    const ws = this.ws;
    if (!ws) throw new DeviceLinkError("NOT_CONNECTED", "no active connection");
    let wire = encodeScopedEnvelope(env, this.scopeSupport());
    if (wire.dst && ROUTED_KINDS.has(wire.kind)) {
      const frameAuth = this.opts.frameAuth?.();
      if (frameAuth?.peerChallenge && !relayAuthHandshake(wire) && frameAuth.peerChallenge.state(wire.dst) !== "ready") {
        const bytes = byteLength(JSON.stringify(wire));
        if (bytes > MAX_FRAME_BYTES) throw new DeviceLinkError("PAYLOAD_TOO_LARGE", "frame exceeds relay authentication budget");
        const queue = this.ensureRelayChallenge(wire.dst, frameAuth);
        if (!allowAuthenticationQueue) {
          this.probeRelayChallenge(wire.dst, queue);
          return false;
        }
        const key3 = `${wire.kind}:${wire.id ?? ""}`;
        if (!queue.frames.has(key3)) {
          if (this.relayChallengeFrames >= 256 || this.relayChallengeBytes + bytes > 2 * MAX_FRAME_BYTES) {
            throw new DeviceLinkError("BACKPRESSURE", "relay authentication queue is full");
          }
          queue.frames.set(key3, { env, bytes, pending: env.id ? this.pending.get(env.id) : void 0 });
          this.relayChallengeFrames++;
          this.relayChallengeBytes += bytes;
        }
        this.probeRelayChallenge(wire.dst, queue);
        return false;
      }
      const auth = frameAuth?.sign(wire);
      if (auth !== void 0) wire = { ...wire, auth };
    }
    const text2 = JSON.stringify(wire);
    const frameBytes = byteLength(text2);
    if (frameBytes > MAX_FRAME_BYTES) {
      throw new DeviceLinkError("PAYLOAD_TOO_LARGE", `frame exceeds ${MAX_FRAME_BYTES} bytes`);
    }
    this.assertWebSocketCapacity(frameBytes);
    this.assertTransportAllowed();
    const data = isBusinessTraffic(env) && !parseTransportAck(env) && !relayAuthHandshake(env);
    const burstBudget = data ? this.relayBurstBudgetForSend() : null;
    const legacyData = allowAuthenticationQueue && data;
    const peerId = env.dst ?? "";
    if (legacyData && burstBudget && !burstBudget.take(peerId, 1, this.getRelayBurstPeers(peerId), this.monotonicNow())) {
      throw new DeviceLinkError("BACKPRESSURE", "relay frame burst budget is full");
    }
    try {
      ws.send(text2);
    } catch (error) {
      if (legacyData) burstBudget?.refund(peerId, 1);
      throw error;
    }
    if (data) burstBudget?.noteWrite(peerId, this.monotonicNow());
    return true;
  }
  sendRoutedEnvelope(env, linkGeneration, requirePhysicalWrite = false) {
    if (!env.dst) {
      this.sendEnvelope(env);
      return env.id;
    }
    const routed = env.id ? env : { ...env, id: createRequestId() };
    const generation = linkGeneration ?? this.getPeerLinkGeneration(env.dst);
    this.rememberOutboundRouteGeneration(routed.id, env.dst, generation);
    try {
      const written = this.sendEnvelope(routed, !requirePhysicalWrite);
      if (written) this.pending.get(routed.id)?.noteFirstWrite?.();
      else if (requirePhysicalWrite) throw new DeviceLinkError("BACKPRESSURE", "awaiting relay authentication");
    } catch (err) {
      this.rollbackOutboundRouteGeneration(routed.id, env.dst, generation);
      throw err;
    }
    return routed.id;
  }
  sendBestEffortRoutedEnvelope(env, linkGeneration) {
    const routedId = this.sendRoutedEnvelope(env, linkGeneration);
    if (env.dst && routedId) this.settleOutboundRouteAttemptsForId(env.dst, routedId);
  }
  rememberOutboundRouteGeneration(id2, deviceId, linkGeneration) {
    let peerAttempts = this.outboundRouteGenerationByPeer.get(deviceId);
    const generationRuns = peerAttempts?.get(id2);
    if (!generationRuns) {
      const totalIds = Array.from(this.outboundRouteGenerationByPeer.values()).reduce(
        (sum, attempts) => sum + attempts.size,
        0
      );
      if ((peerAttempts?.size ?? 0) >= MAX_OUTBOUND_ROUTE_IDS_PER_PEER || totalIds >= MAX_OUTBOUND_ROUTE_IDS_TOTAL) {
        throw new DeviceLinkError(
          "BACKPRESSURE",
          `route attempt history is full for peer ${shortDeviceRef(deviceId)}`
        );
      }
      if (!peerAttempts) {
        peerAttempts = /* @__PURE__ */ new Map();
        this.outboundRouteGenerationByPeer.set(deviceId, peerAttempts);
      }
      peerAttempts.set(id2, [{ linkGeneration, count: 1 }]);
      return;
    }
    const latest = generationRuns.at(-1);
    if (latest?.linkGeneration === linkGeneration) {
      latest.count += 1;
      return;
    }
    if (generationRuns.length >= MAX_OUTBOUND_ROUTE_GENERATION_RUNS_PER_ID) {
      throw new DeviceLinkError(
        "BACKPRESSURE",
        `route generation history is full for peer ${shortDeviceRef(deviceId)}`
      );
    }
    generationRuns.push({ linkGeneration, count: 1 });
  }
  consumeOutboundRouteGeneration(id2, deviceId) {
    const ledgers = [
      this.settledOutboundRouteGenerationByPeer,
      this.outboundRouteGenerationByPeer
    ];
    let resolvedDeviceId = deviceId;
    let owningLedger;
    let peerAttempts;
    for (const ledger of ledgers) {
      if (resolvedDeviceId) {
        const candidate = ledger.get(resolvedDeviceId);
        if (candidate?.has(id2)) {
          owningLedger = ledger;
          peerAttempts = candidate;
          break;
        }
        continue;
      }
      for (const [candidateDeviceId, candidateAttempts] of ledger) {
        if (!candidateAttempts.has(id2)) continue;
        resolvedDeviceId = candidateDeviceId;
        owningLedger = ledger;
        peerAttempts = candidateAttempts;
        break;
      }
      if (peerAttempts) break;
    }
    const generationRuns = peerAttempts?.get(id2);
    const first = generationRuns?.[0];
    if (!owningLedger || !peerAttempts || !generationRuns || !first || !resolvedDeviceId) return void 0;
    const linkGeneration = first.linkGeneration;
    first.count -= 1;
    if (first.count === 0) generationRuns.shift();
    if (generationRuns.length === 0) peerAttempts.delete(id2);
    if (peerAttempts.size === 0) owningLedger.delete(resolvedDeviceId);
    return linkGeneration;
  }
  discardOutboundRouteAttemptsBeforeGeneration(deviceId, minimumGeneration) {
    for (const ledger of [
      this.outboundRouteGenerationByPeer,
      this.settledOutboundRouteGenerationByPeer
    ]) {
      const peerAttempts = ledger.get(deviceId);
      if (!peerAttempts) continue;
      for (const [id2, generationRuns] of peerAttempts) {
        const retained = generationRuns.filter(
          (run) => run.linkGeneration >= minimumGeneration
        );
        if (retained.length === 0) {
          peerAttempts.delete(id2);
        } else if (retained.length !== generationRuns.length) {
          peerAttempts.set(id2, retained);
        }
      }
      if (peerAttempts.size === 0) ledger.delete(deviceId);
    }
  }
  discardOutboundRouteAttemptsForId(deviceId, id2) {
    for (const ledger of [
      this.outboundRouteGenerationByPeer,
      this.settledOutboundRouteGenerationByPeer
    ]) {
      const peerAttempts = ledger.get(deviceId);
      if (!peerAttempts) continue;
      peerAttempts.delete(id2);
      if (peerAttempts.size === 0) ledger.delete(deviceId);
    }
  }
  settleOutboundRouteAttemptsForId(deviceId, id2) {
    const activePeerAttempts = this.outboundRouteGenerationByPeer.get(deviceId);
    const activeRuns = activePeerAttempts?.get(id2);
    if (!activePeerAttempts || !activeRuns) return;
    activePeerAttempts.delete(id2);
    if (activePeerAttempts.size === 0) this.outboundRouteGenerationByPeer.delete(deviceId);
    let settledPeerAttempts = this.settledOutboundRouteGenerationByPeer.get(deviceId);
    if (!settledPeerAttempts) {
      settledPeerAttempts = /* @__PURE__ */ new Map();
      this.settledOutboundRouteGenerationByPeer.set(deviceId, settledPeerAttempts);
    }
    const settledRuns = settledPeerAttempts.get(id2) ?? [];
    for (const run of activeRuns) {
      const latest = settledRuns.at(-1);
      if (latest?.linkGeneration === run.linkGeneration) {
        latest.count += run.count;
      } else {
        settledRuns.push({ ...run });
      }
    }
    while (settledRuns.length > MAX_OUTBOUND_ROUTE_GENERATION_RUNS_PER_ID) {
      settledRuns.shift();
    }
    settledPeerAttempts.delete(id2);
    settledPeerAttempts.set(id2, settledRuns);
    this.trimSettledOutboundRouteHistory();
  }
  trimSettledOutboundRouteHistory() {
    for (const [deviceId, peerAttempts] of this.settledOutboundRouteGenerationByPeer) {
      while (peerAttempts.size > MAX_SETTLED_OUTBOUND_ROUTE_IDS_PER_PEER) {
        const oldestId = peerAttempts.keys().next().value;
        if (!oldestId) break;
        peerAttempts.delete(oldestId);
      }
      if (peerAttempts.size === 0) this.settledOutboundRouteGenerationByPeer.delete(deviceId);
    }
    let totalIds = Array.from(this.settledOutboundRouteGenerationByPeer.values()).reduce(
      (sum, attempts) => sum + attempts.size,
      0
    );
    if (totalIds <= MAX_SETTLED_OUTBOUND_ROUTE_IDS_TOTAL) return;
    for (const [deviceId, peerAttempts] of this.settledOutboundRouteGenerationByPeer) {
      while (peerAttempts.size > 0 && totalIds > MAX_SETTLED_OUTBOUND_ROUTE_IDS_TOTAL) {
        const oldestId = peerAttempts.keys().next().value;
        if (!oldestId) break;
        peerAttempts.delete(oldestId);
        totalIds -= 1;
      }
      if (peerAttempts.size === 0) this.settledOutboundRouteGenerationByPeer.delete(deviceId);
      if (totalIds <= MAX_SETTLED_OUTBOUND_ROUTE_IDS_TOTAL) break;
    }
  }
  rollbackOutboundRouteGeneration(id2, deviceId, linkGeneration) {
    const peerAttempts = this.outboundRouteGenerationByPeer.get(deviceId);
    const generationRuns = peerAttempts?.get(id2);
    const latest = generationRuns?.at(-1);
    if (!peerAttempts || !generationRuns || latest?.linkGeneration !== linkGeneration) return;
    latest.count -= 1;
    if (latest.count === 0) generationRuns.pop();
    if (generationRuns.length === 0) peerAttempts.delete(id2);
    if (peerAttempts.size === 0) this.outboundRouteGenerationByPeer.delete(deviceId);
  }
  assertWebSocketCapacity(additionalBytes) {
    const ws = this.ws;
    if (!ws) throw new DeviceLinkError("NOT_CONNECTED", "no active connection");
    if (typeof ws.bufferedAmount === "number" && ws.bufferedAmount + additionalBytes > MAX_TRANSPORT_WEBSOCKET_BUFFERED_BYTES) {
      throw new DeviceLinkError("BACKPRESSURE", "websocket send buffer is full");
    }
  }
  isPeerSendReady(peer) {
    return peer.sendPhase === "ready";
  }
  isPeerLinkReady(peer) {
    return this.isPeerSendReady(peer) && peer.receiveReady;
  }
  markPeerLinkDown(peer) {
    for (const [id2, state] of this.peerTransport) if (state === peer) {
      this.clearSameAccountDirectGrace(id2);
      this.detachDirectPath(id2, "link-closed");
      this.clearProviderShareDirectLease(id2);
      this.providerShareLocalAddresses.delete(id2);
      break;
    }
    peer.duplicateOpenRepair = null;
    peer.acceptedInboundLinkOpen = null;
    peer.confirmedGapRepair = null;
    if (peer.pendingLinkConfirmation?.timer) {
      clearTimeout(peer.pendingLinkConfirmation.timer);
    }
    if (peer.outboundLinkConfirmationAck?.timer) {
      clearTimeout(peer.outboundLinkConfirmationAck.timer);
    }
    peer.sendPhase = "down";
    peer.receiveReady = false;
    peer.pendingLinkConfirmation = null;
    peer.outboundLinkConfirmationAck = null;
    peer.directBufferWait = void 0;
    peer.lastInboundPath = "relay";
  }
  getPeerTransport(dst) {
    let peer = this.peerTransport.get(dst);
    if (!peer) {
      peer = {
        streamId: createRequestId(),
        remoteStreamId: null,
        remoteBaseSeq: 1,
        nextSeq: 1,
        reliable: false,
        sendPhase: "down",
        receiveReady: false,
        pendingLinkConfirmation: null,
        outboundLinkConfirmationAck: null,
        explicitlyClosed: false,
        linkAcceptedInbound: false,
        outboundExplicitlyClosed: false,
        supportsTransportTimeoutClose: false,
        unlinkedLegacyResponseIds: /* @__PURE__ */ new Set(),
        pending: /* @__PURE__ */ new Map(),
        pendingBytes: 0,
        retryTimer: null,
        receive: /* @__PURE__ */ new Map(),
        highestAckSeq: 0,
        lastReplayEpoch: this.connEpoch,
        lastReplayRemoteStreamId: null,
        duplicateOpenRepair: null,
        acceptedInboundLinkOpen: null,
        confirmedGapRepair: null,
        lastDuplicateOpenRepairSeq: 0,
        lastDuplicateOpenRepairAt: Number.NEGATIVE_INFINITY,
        recoveryNeedsAck: false,
        recoveryFramesSent: 0,
        rtt: { srttMs: null, rttVarMs: 0 },
        recoveryTrace: null,
        pushAdmissionDropCount: 0,
        pushAdmissionDropLogAt: 0,
        linkGeneration: 0,
        lastInboundPath: "relay",
        lastBusinessSentAt: null,
        lastBusinessReceivedAt: null,
        lastFrameReceivedAt: Number.NEGATIVE_INFINITY
      };
      this.peerTransport.set(dst, peer);
    }
    return peer;
  }
  rememberUnlinkedLegacyResponse(peer, requestId) {
    peer.unlinkedLegacyResponseIds.delete(requestId);
    peer.unlinkedLegacyResponseIds.add(requestId);
    while (peer.unlinkedLegacyResponseIds.size > MAX_UNLINKED_LEGACY_RESPONSE_IDS) {
      const oldest = peer.unlinkedLegacyResponseIds.values().next().value;
      if (!oldest) break;
      peer.unlinkedLegacyResponseIds.delete(oldest);
    }
  }
  getReceiveStream(peer, streamId, baseSeq = 1) {
    let stream = peer.receive.get(streamId);
    if (!stream) {
      if (peer.receive.size >= MAX_TRANSPORT_REASSEMBLIES) {
        const oldest = peer.receive.keys().next().value;
        if (oldest) peer.receive.delete(oldest);
      }
      stream = {
        lastDeliveredSeq: Math.max(0, baseSeq - 1),
        requestedBaseSeq: baseSeq,
        deliveringSeq: null,
        assemblies: /* @__PURE__ */ new Map(),
        ready: /* @__PURE__ */ new Map(),
        bufferedBytes: 0,
        drain: null,
        drainRequested: false
      };
      peer.receive.set(streamId, stream);
    } else {
      this.advanceReceiveStreamBase(stream, baseSeq);
    }
    return stream;
  }
  advanceReceiveStreamBase(stream, baseSeq) {
    stream.requestedBaseSeq = Math.max(stream.requestedBaseSeq, baseSeq);
    this.applyReceiveStreamBase(stream);
  }
  applyReceiveStreamBase(stream) {
    const baseSeq = stream.requestedBaseSeq;
    const target = Math.max(0, baseSeq - 1);
    if (target <= stream.lastDeliveredSeq) return;
    if (stream.deliveringSeq !== null && stream.deliveringSeq < baseSeq) return;
    for (const [seq, assembly] of stream.assemblies) {
      if (seq >= baseSeq) continue;
      stream.assemblies.delete(seq);
      stream.bufferedBytes -= assembly.bytes;
    }
    for (const [seq, ready] of stream.ready) {
      if (seq >= baseSeq) continue;
      stream.ready.delete(seq);
      stream.bufferedBytes -= byteLength(ready.json);
    }
    stream.lastDeliveredSeq = target;
  }
  resumeReceiveStreams(src, peer) {
    for (const [streamId, stream] of peer.receive) {
      this.applyReceiveStreamBase(stream);
      if (!stream.ready.has(stream.lastDeliveredSeq + 1)) continue;
      void this.drainTransportStream(src, streamId, stream).catch((err) => {
        this.log.error("device-link reliable stream resume failed", err);
      });
    }
  }
  setPeerCapabilities(dst, capabilities, remoteStreamId, remoteBaseSeq, source = "inbound-open") {
    const peer = this.getPeerTransport(dst);
    this.clearSameAccountDirectGrace(dst);
    if (source === "outbound-accept") peer.supportsGithubRead = capabilities?.includes(DEVICE_LINK_CAPABILITY_GITHUB_READ_V1) === true;
    if (this.directNegotiator && this.opts.directRuntimeEnabled?.() !== false && capabilities?.includes(DIRECT_LINK_CAPABILITY) && (!isScopedPeer(dst) || isProviderSharePeer(dst) && capabilities.includes(PROVIDER_SHARE_DIRECT_CAPABILITY))) {
      this.directPeerSupport.add(dst);
    } else {
      this.directPeerSupport.delete(dst);
      this.directNegotiator?.forget(dst);
      if (isProviderSharePeer(dst)) this.clearProviderShareDirectLease(dst);
      this.detachDirectPath(dst, "not-eligible");
    }
    const reliable = Array.isArray(capabilities) && capabilities.includes(DEVICE_LINK_CAPABILITY_RELIABLE_TRANSPORT);
    if (source === "inbound-open") {
      peer.supportsTransportTimeoutClose = Array.isArray(capabilities) && capabilities.includes(DEVICE_LINK_CAPABILITY_TRANSPORT_TIMEOUT_CLOSE);
    }
    const nextRemoteStreamId = reliable && typeof remoteStreamId === "string" && remoteStreamId ? remoteStreamId : null;
    peer.acceptsAckV2 = reliable && !isScopedPeer(dst) && capabilities.includes(DEVICE_LINK_CAPABILITY_TRANSPORT_ACK_V2);
    peer.acceptsReadDeadline = reliable && !isScopedPeer(dst) && capabilities.includes(DEVICE_LINK_CAPABILITY_READ_DEADLINE_V1);
    if (source === "inbound-open") {
      this.setPeerPushDeflate(dst, peer, !isScopedPeer(dst) && reliable ? acceptedPushDeflateDictionaries(capabilities) : []);
    } else if (peer.remoteStreamId !== nextRemoteStreamId) {
      this.setPeerPushDeflate(dst, peer, []);
    }
    const nextRemoteBaseSeq = reliable && Number.isSafeInteger(remoteBaseSeq) && remoteBaseSeq > 0 ? remoteBaseSeq : 1;
    if (peer.remoteStreamId !== nextRemoteStreamId) {
      this.directNegotiator?.forget(dst);
      this.detachDirectPath(dst, "link-closed");
      peer.receive.clear();
      peer.duplicateOpenRepair = null;
      peer.confirmedGapRepair = null;
    }
    if (peer.reliable && !reliable) {
      this.abandonReliablePending(dst, "peer no longer supports reliable transport");
    }
    if (!reliable) {
      this.markPeerLinkDown(peer);
    } else {
      peer.receiveReady = false;
    }
    peer.reliable = reliable;
    peer.explicitlyClosed = false;
    peer.remoteStreamId = nextRemoteStreamId;
    peer.remoteBaseSeq = nextRemoteBaseSeq;
    if (nextRemoteStreamId) {
      this.getReceiveStream(peer, nextRemoteStreamId, nextRemoteBaseSeq);
    }
  }
  addLocalCapabilities(dst, payload) {
    if (!isRecord2(payload)) return payload;
    if (!("controllerName" in payload) && !("protocolVersion" in payload)) return payload;
    return {
      ...payload,
      capabilities: this.mergeCapabilities(payload.capabilities, [
        ...this.opts.transportCapabilities?.() ?? [],
        DEVICE_LINK_CAPABILITY_RELIABLE_LINK_CONFIRM,
        DEVICE_LINK_CAPABILITY_RELIABLE_TRANSPORT,
        DEVICE_LINK_CAPABILITY_TRANSPORT_TIMEOUT_CLOSE,
        ...this.directNegotiator && this.opts.directRuntimeEnabled?.() !== false && (!isScopedPeer(dst) || isProviderSharePeer(dst)) ? [DIRECT_LINK_CAPABILITY] : [],
        ...this.directNegotiator && this.opts.directRuntimeEnabled?.() !== false && isProviderSharePeer(dst) ? [PROVIDER_SHARE_DIRECT_CAPABILITY] : [],
        // 推送必须按序同步交给业务,所以只看同步解码器;跨账号 peer 不用这套编码。
        ...this.opts.transferCodec?.inflateRawBase64 && !isScopedPeer(dst) && !this.pushDeflateRejectedPeers.has(dst) ? pushDeflateCapabilities() : [],
        ...!isScopedPeer(dst) ? this.transportEncodingCapabilities() : []
      ]),
      transportStreamId: typeof payload.transportStreamId === "string" ? payload.transportStreamId : this.getPeerTransport(dst).streamId,
      transportBaseSeq: this.getTransportBaseSeq(this.getPeerTransport(dst))
    };
  }
  getTransportBaseSeq(peer) {
    return peer.pending.keys().next().value ?? peer.nextSeq;
  }
  mergeCapabilities(current, additions) {
    const result = Array.isArray(current) ? current.filter((value) => typeof value === "string") : [];
    for (const addition of additions) {
      if (!result.includes(addition)) result.push(addition);
    }
    return result;
  }
  /** 紧凑 ACK 只带链路确认 id 的前缀；全长 id 照旧精确比对。 */
  static sameLinkRequest(expected, received, prefix) {
    return received !== void 0 && (received === expected || prefix === true && received.length >= 8 && expected.startsWith(received));
  }
  /** 本端作为数据发送端能解析的可靠层 ACK 编码（紧凑 / 延后 ACK），同账号握手两个方向都声明。 */
  transportEncodingCapabilities() {
    return [DEVICE_LINK_CAPABILITY_TRANSPORT_ACK_V2, DEVICE_LINK_CAPABILITY_READ_DEADLINE_V1];
  }
  /** 窗口到点时确认该 stream 当时已交付的最新 seq；期间发出的任何覆盖它的 ACK 会取消本次。 */
  scheduleDelayedAck(src, streamId, stream) {
    if (stream.delayedAckTimer) return;
    const timer = setTimeout(() => {
      this.delayedAckTimers.delete(timer);
      if (stream.delayedAckTimer !== timer) return;
      stream.delayedAckTimer = null;
      if (this.stopped || !this.isReceiveStreamActive(src, streamId, stream)) return;
      this.sendTransportAck(src, streamId, stream.lastDeliveredSeq, void 0, true);
    }, TRANSPORT_DELAYED_ACK_MS);
    stream.delayedAckTimer = timer;
    this.delayedAckTimers.set(timer, stream);
  }
  sendTransportAck(dst, streamId, ackSeq, linkRequestId, fromDelayTimer = false) {
    if (this.opts.transportAllowed?.() === false) return false;
    const peer = this.peerTransport.get(dst);
    const direct = !linkRequestId && peer?.lastInboundPath === "direct" ? this.usableDirectPath(dst) : void 0;
    const pendingConfirmation = peer?.outboundLinkConfirmationAck;
    const effectiveLinkRequestId = linkRequestId ?? (!direct && pendingConfirmation?.streamId === streamId ? pendingConfirmation.requestId : void 0);
    const settleDelayed = () => {
      const stream = peer?.receive.get(streamId);
      if (!stream || ackSeq < stream.lastDeliveredSeq) return;
      if (stream.delayedAckTimer) {
        clearTimeout(stream.delayedAckTimer);
        this.delayedAckTimers.delete(stream.delayedAckTimer);
        stream.delayedAckTimer = null;
      }
      stream.unackedMessages = 0;
      stream.unackedBytes = 0;
      stream.unackedNonPush = false;
    };
    const coversDelayed = !!peer?.receive.get(streamId)?.delayedAckTimer || fromDelayTimer;
    const ack = makeTransportAck(
      dst,
      streamId,
      ackSeq,
      effectiveLinkRequestId,
      !linkRequestId && peer?.acceptsAckV2 === true,
      coversDelayed
    );
    if (direct) {
      try {
        direct.send(JSON.stringify(ack));
        this.logRecoveryStage(dst, "ack-sent", ` receiveStream=${streamId.slice(0, 8)} ack=${ackSeq}`, false);
        settleDelayed();
        return true;
      } catch (err) {
        this.log.debug(`reliable transport direct ACK send failed dst=${shortDeviceRef(dst)}`, err);
        this.detachDirectPath(dst, "send-failed");
      }
    }
    try {
      this.sendBestEffortRoutedEnvelope(ack);
      this.logRecoveryStage(dst, "ack-sent", ` receiveStream=${streamId.slice(0, 8)} ack=${ackSeq}`, false);
      settleDelayed();
      return true;
    } catch (err) {
      this.log.debug(
        `reliable transport ACK send failed dst=${shortDeviceRef(dst)} stream=${streamId.slice(0, 8)} ack=${ackSeq} conn=${this.connEpoch}`,
        err
      );
      return false;
    }
  }
  sendReliableLinkConfirmation(dst, requestId, peer) {
    if (!peer.receiveReady || !peer.remoteStreamId) return;
    this.getReceiveStream(peer, peer.remoteStreamId, peer.remoteBaseSeq);
    if (peer.outboundLinkConfirmationAck?.timer) {
      clearTimeout(peer.outboundLinkConfirmationAck.timer);
    }
    peer.outboundLinkConfirmationAck = {
      requestId,
      streamId: peer.remoteStreamId,
      attempts: 0,
      timer: null
    };
    this.retryReliableLinkConfirmation(dst, peer);
  }
  retryReliableLinkConfirmation(dst, peer) {
    const confirmation = peer.outboundLinkConfirmationAck;
    if (!confirmation || this.stopped || this.status !== "online" || !peer.receiveReady || peer.remoteStreamId !== confirmation.streamId) {
      return;
    }
    const stream = this.getReceiveStream(peer, confirmation.streamId, peer.remoteBaseSeq);
    confirmation.attempts += 1;
    this.sendTransportAck(
      dst,
      confirmation.streamId,
      stream.lastDeliveredSeq,
      confirmation.requestId
    );
    if (confirmation.attempts >= normalizeTransportRetryAttempts(this.timing.transportMaxRetryAttempts)) {
      confirmation.timer = null;
      return;
    }
    confirmation.timer = setTimeout(() => {
      confirmation.timer = null;
      if (peer.outboundLinkConfirmationAck !== confirmation) return;
      this.retryReliableLinkConfirmation(dst, peer);
    }, normalizeTransportRetryInterval(this.timing.transportRetryIntervalMs));
  }
  handleTransportAck(src, streamId, ackSeq, linkRequestId, streamPrefix, delayed) {
    const peer = this.peerTransport.get(src);
    if (!peer || !peer.reliable) return;
    if (streamPrefix && !peer.acceptsAckV2) return;
    if (peer.streamId !== streamId && !(streamPrefix && peer.streamId.startsWith(streamId))) return;
    const confirmation = peer.pendingLinkConfirmation;
    if (peer.sendPhase === "awaiting-confirm" && confirmation && _DeviceLinkClient.sameLinkRequest(confirmation.requestId, linkRequestId, streamPrefix) && ackSeq >= confirmation.minimumAckSeq && ackSeq <= peer.nextSeq - 1) {
      this.log.info(
        `device-link recovery dst=${shortDeviceRef(src)} trigger=link-confirm-ack stream=${peer.streamId.slice(0, 8)} request=${confirmation.requestId.slice(0, 8)} ack=${ackSeq} conn=${this.connEpoch}`
      );
      this.logRecoveryStage(src, "link-confirm-received", ` ack=${ackSeq}`);
      this.discardOutboundRouteAttemptsBeforeGeneration(src, peer.linkGeneration);
      this.discardOutboundRouteAttemptsForId(src, confirmation.requestId);
      this.commitReliableSendResume(src, peer, confirmation.resume);
    }
    if (!this.isPeerSendReady(peer)) return;
    this.repairConfirmedReceiveGap(src, peer, ackSeq, linkRequestId, streamPrefix);
    if (ackSeq > peer.nextSeq - 1 || ackSeq <= peer.highestAckSeq) return;
    peer.highestAckSeq = ackSeq;
    this.logRecoveryStage(src, "ack-received", ` ack=${ackSeq}`, false);
    let rttSample = null;
    const acknowledgedAt = this.monotonicNow();
    let deliveryStartedAt = acknowledgedAt;
    let deliveryBytes = 0;
    let deliverySampleValid = true;
    for (const [seq, pending] of peer.pending) {
      if (seq > ackSeq) break;
      if (pending.envelope.id) {
        this.discardOutboundRouteAttemptsForId(src, pending.envelope.id);
      }
      if (!delayed && pending.firstSentAt !== void 0 && pending.bytes <= RELIABLE_RETRY_BYTES_PER_INTERVAL) {
        rttSample = this.monotonicNow() - pending.firstSentAt;
      }
      if (pending.firstSentAt !== void 0 && pending.attempts === 1) {
        deliveryStartedAt = Math.min(deliveryStartedAt, pending.firstSentAt);
        deliveryBytes += pending.bytes;
      } else {
        deliverySampleValid = false;
      }
      if (pending.bytes >= 256 * 1024 || acknowledgedAt - pending.enqueuedAt >= 1e3) {
        this.stallDiagnostics.record("send", {
          outcome: "acked",
          request: diagnosticRef(pending.envelope.id),
          dst: diagnosticRef(src),
          channel: pending.diagChannel,
          seq,
          bytes: pending.bytes,
          path: pending.path ?? "unsent",
          attempts: pending.attempts,
          queueToAckMs: Math.round(acknowledgedAt - pending.enqueuedAt),
          currentAttemptToAckMs: pending.firstSentAt === void 0 ? null : Math.round(acknowledgedAt - pending.firstSentAt)
        });
      }
      peer.pending.delete(seq);
      peer.pendingBytes -= pending.bytes;
    }
    if (deliverySampleValid && !delayed) {
      updateDeliveryEstimate(peer.rtt, deliveryBytes, acknowledgedAt - deliveryStartedAt);
    }
    if (rttSample !== null) updateRetransmitEstimate(peer.rtt, rttSample);
    if (peer.recoveryNeedsAck) {
      peer.confirmedGapRepair = null;
      peer.recoveryNeedsAck = false;
      peer.recoveryFramesSent = 0;
      this.logRecoveryStage(src, "recovery-probe-acked", ` ack=${ackSeq}`);
      this.retryPending(src, { ignoreInterval: false });
    } else {
      const repair = peer.confirmedGapRepair;
      if (repair && ackSeq >= repair.awaitingSeq) {
        this.sendConfirmedGapHead(src, peer, repair.throughSeq);
      }
      this.retryPending(src, { ignoreInterval: false, onlyUnsent: true });
    }
    if (peer.recoveryTrace?.replayThroughSeq !== null && peer.recoveryTrace?.replayThroughSeq !== void 0 && ackSeq >= peer.recoveryTrace.replayThroughSeq) {
      this.logRecoveryStage(src, "replay-backlog-acked", ` ack=${ackSeq}`);
    }
    if (peer.pending.size === 0 && peer.retryTimer) {
      clearInterval(peer.retryTimer);
      peer.retryTimer = null;
    }
    this.emitPeerSendProgress(src);
  }
  /** A controller can reconnect without changing its reliable stream or our
   * relay epoch. Its current accept confirmation can still report a missing
   * head. Repair one head at a time, advancing only after its cumulative ACK,
   * bounded to the captured backlog and one extra copy per sequence. Normal
   * ACKs and legacy peers cannot start this path. Slow heads may get a copy. */
  repairConfirmedReceiveGap(dst, peer, ackSeq, linkRequestId, prefix) {
    const repair = peer.duplicateOpenRepair;
    if (!repair || !_DeviceLinkClient.sameLinkRequest(repair.requestId, linkRequestId, prefix)) return;
    peer.duplicateOpenRepair = null;
    if (peer.confirmedGapRepair) return;
    const head = peer.pending.values().next().value;
    const now = this.monotonicNow();
    if (!head?.sent || head.seq !== repair.headSeq || ackSeq !== head.seq - 1 || ackSeq < peer.highestAckSeq || now - peer.lastDuplicateOpenRepairAt < normalizeTransportRetryInterval(this.timing.transportRetryIntervalMs)) return;
    this.sendConfirmedGapHead(dst, peer, repair.throughSeq);
  }
  sendConfirmedGapHead(dst, peer, throughSeq) {
    peer.confirmedGapRepair = null;
    const head = peer.pending.values().next().value;
    const frameCount = head ? this.estimateReliableFrameCount(head) : 0;
    if (!head?.sent || head.seq > throughSeq || peer.lastDuplicateOpenRepairSeq >= head.seq || head.attempts >= this.timing.transportMaxRetryAttempts || frameCount > this.recoveryPassBudget() || this.shouldHoldRecoverySend(peer, frameCount)) return;
    try {
      const frames = this.sendReliableFrames(peer, head);
      if (frames === 0) return;
      peer.lastDuplicateOpenRepairSeq = head.seq;
      peer.lastDuplicateOpenRepairAt = this.monotonicNow();
      if (head.seq < throughSeq) peer.confirmedGapRepair = { awaitingSeq: head.seq, throughSeq };
      this.noteRecoveryFrames(peer, frames);
      this.log.debug(`device-link confirmed gap repair dst=${shortDeviceRef(dst)} seq=${head.seq} frames=${frames}`);
    } catch (err) {
      this.log.debug(`device-link confirmed gap repair deferred dst=${shortDeviceRef(dst)}`, err);
    }
  }
  /**
   * 单调时钟。pending 帧的滞留时长（TTL）必须用不受墙钟校正影响的时源计量：
   * Date.now() 在系统时间被向前校正超过 TRANSPORT_PENDING_PUSH_MAX_AGE_MS 时，
   * 会把刚入队的 push 误判为过期。测试通过 stub 本方法模拟老化。
   */
  monotonicNow() {
    return performance.now();
  }
  beginRecoveryTrace(dst, requestId) {
    this.getPeerTransport(dst).recoveryTrace = {
      startedAt: this.monotonicNow(),
      connectionEpoch: this.connEpoch,
      requestId,
      stages: /* @__PURE__ */ new Set(),
      ackProgressLogs: 0,
      replayThroughSeq: null
    };
  }
  /** Stage names and details are local transport metadata, never business payloads. */
  logRecoveryStage(dst, stage, detail = "", once = true) {
    const peer = this.peerTransport.get(dst);
    const trace = peer?.recoveryTrace;
    if (!peer || !trace) return;
    const elapsedMs = Math.max(0, this.monotonicNow() - trace.startedAt);
    if (trace.connectionEpoch !== this.connEpoch || elapsedMs > RECOVERY_TRACE_WINDOW_MS) {
      peer.recoveryTrace = null;
      return;
    }
    if (once) {
      if (trace.stages.has(stage)) return;
      trace.stages.add(stage);
    } else {
      if (trace.ackProgressLogs >= 8) return;
      trace.ackProgressLogs++;
    }
    this.log.debug(
      `device-link recovery-stage dst=${shortDeviceRef(dst)} stage=${stage} elapsedMs=${elapsedMs.toFixed(1)} request=${trace.requestId.slice(0, 8)} conn=${this.connEpoch} link=${peer.linkGeneration} pending=${peer.pending.size}/${peer.pendingBytes}${detail}`
    );
  }
  /**
   * 可丢弃帧判据（重连重放与 invoke-result 腾位两条路径共用的不变量;
   * push latest-wins 腾位用更窄的白名单判据,见
   * dropOldestDiscardableForPushAdmission）：
   * best-effort push，以及 timeout / relay-error 后被 dropReliablePendingForRequest
   * 换成 transport-skip 占位 payload 的帧——其外层 kind 仍是原 invoke /
   * invoke-result，但已无任何业务副作用。两者都可以通过推进 baseSeq 让接收端
   * 整体跳过；live invoke / invoke-result 永不可丢弃，是丢弃前缀的边界。
   */
  isDiscardablePending(pending) {
    return pending.envelope.kind === "push" || isTransportSkipPayload(pending.envelope.payload);
  }
  /**
   * 丢弃 pending 队头连续的可丢弃前缀。只能从队头连续删除：队头出队后
   * baseSeq（最小 pending seq）随之前移，后续帧携带的 baseSeq 会让接收端整体
   * 跳过这些 seq；若删除中段条目则会留下 seq 空洞，接收端累计 ACK 永久停住。
   *
   * expiredOnly=true 只删过期 push（skip 占位没有任何交付价值，始终可删），
   * 用于普通入队压力下的兜底清扫；expiredOnly=false 丢弃整个可丢弃前缀
   * （fresh push 一并放弃），用于重连重放前与 invoke-result 腾位——保证剩余
   * 队头就是最早的 live 帧，invoke-result 不会排在任何可丢弃帧之后。
   *
   * 不变量的作用域（刻意从窄）：「result 成为最早可交付的 live seq」只在两个
   * 清扫时点成立——重连重放写入 socket 之前、新帧入队之前。已写进 WebSocket
   * FIFO 的帧无法撤回，本方法不承诺全时态抢占；队头是 live 帧时前缀为空，
   * 维持原 BACKPRESSURE 语义。这也是单 FIFO 的固有极限：live 帧之后的 push
   * 不可跨越（会留 seq 空洞），例如 [push, live-invoke, push…] 只能丢掉第一段，
   * result 仍排在 live-invoke 之后——「push 无损」与「result 抢占」在单流上
   * 不可兼得（需独立优先 stream 才能同时满足）。
   *
   * 终止性与计数：每轮迭代要么删除当前队头、要么 break（队头 live / 未过期），
   * 至多 pending.size 轮；removePendingEntry 同步扣减 pendingBytes 并在队空时
   * 回收 retryTimer，不产生计数漂移。只触碰参数 peer（按 dst 隔离）的缓冲。
   *
   * 数据完整性：被丢弃的 push 不是静默丢数据——push 是尽力而为的状态镜像，
   * 控制端在重连/回前台时会整体 resync + 重新订阅（mobile 侧 reconnect
   * reseed），最新状态由下一次全量拉取补偿。传输层没有 push 的离线持久队列
   * （invoke-result 的 outbox 在 host 层且与 push 无关），驱逐回填既无宿主也无
   * 必要，故不做。
   */
  dropDiscardablePendingPrefix(dst, peer, expiredOnly, reason) {
    const now = this.monotonicNow();
    let dropped = 0;
    for (const [seq, pending] of peer.pending) {
      if (!this.isDiscardablePending(pending)) break;
      if (expiredOnly && pending.envelope.kind === "push" && now - pending.enqueuedAt < TRANSPORT_PENDING_PUSH_MAX_AGE_MS) break;
      this.removePendingEntry(peer, seq, pending);
      dropped += 1;
    }
    if (dropped > 0) {
      this.log.warn(
        `dropped ${dropped} discardable pending frame(s) (best-effort push / transport-skip) for peer ${shortDeviceRef(dst)} ${reason}`
      );
    }
    return dropped;
  }
  removePendingEntry(peer, seq, pending) {
    if (pending.envelope.dst && pending.envelope.id) {
      this.settleOutboundRouteAttemptsForId(pending.envelope.dst, pending.envelope.id);
    }
    peer.pending.delete(seq);
    peer.pendingBytes -= pending.bytes;
    if (peer.pending.size === 0 && peer.retryTimer) {
      clearInterval(peer.retryTimer);
      peer.retryTimer = null;
    }
    if (pending.envelope.dst) this.emitPeerSendProgress(pending.envelope.dst);
  }
  /**
   * push 入队的拥塞腾位（latest-wins）：只从队头连续移除最旧的可驱逐帧，直到
   * 放得下新帧或队头变成不可驱逐帧。与 dropDiscardablePendingPrefix 的区别是「按需
   * 腾位」而非「整段前缀丢弃」：对端只是暂时未 ACK 时，队列里较新的镜像历史保留
   * 下来，恢复后仍能交付；被驱逐的最旧镜像由控制端 resync 补偿，不是静默丢数据。
   *
   * 可驱逐判据比 isDiscardablePending 更窄（白名单，fail-closed）：只有
   * COALESCIBLE_PUSH_CHANNELS 里的镜像 push 与 transport-skip 占位可被驱逐。
   * 白名单外的 push（不可合并事件流如 local-db:messages:created、确认卡、
   * 以 BACKPRESSURE 为流控信号的 contacts-sync 分片）被静默驱逐时 link 并未
   * 断开、reconnect reseed 不会跑，等价于 UI 永久漏事件或传输永久拼不出——
   * 它们与 live invoke/invoke-result 一样是腾位边界。队头不可驱逐时无位可让
   * （跨过会制造 seq 空洞），调用方按容量复检结果维持原 BACKPRESSURE 语义。
   * 只删队头 → baseSeq 单调前移，接收端按新基线整体跳过被驱逐 seq，无空洞、
   * 不挂累计 ACK。
   *
   * 生产反例（2026-08-07，P0 度量实锤）：对端停 ACK 时新鲜 push 之间互相背压，
   * 每条新 push 都抛 BACKPRESSURE，一小时 5168 次（maker:event），镜像零交付。
   * 告警按 peer 聚合（PUSH_ADMISSION_DROP_LOG_INTERVAL_MS 窗口）：洪峰期驱逐
   * 逐条 warn 会把 5168 次背压风暴换成 5168 行日志风暴（review P2）。
   */
  dropOldestDiscardableForPushAdmission(dst, peer, reservedBytes) {
    let dropped = 0;
    while (peer.pending.size >= MAX_TRANSPORT_PENDING_MESSAGES || peer.pendingBytes + reservedBytes > MAX_TRANSPORT_PENDING_BYTES) {
      const head = peer.pending.entries().next();
      if (head.done) break;
      const [seq, pending] = head.value;
      if (!isTransportSkipPayload(pending.envelope.payload) && !isCoalesciblePushEnvelope(pending.envelope)) break;
      this.removePendingEntry(peer, seq, pending);
      dropped += 1;
    }
    if (dropped > 0) {
      peer.pushAdmissionDropCount += dropped;
      const now = this.monotonicNow();
      if (peer.pushAdmissionDropLogAt === 0 || now - peer.pushAdmissionDropLogAt >= PUSH_ADMISSION_DROP_LOG_INTERVAL_MS) {
        this.log.warn(
          `dropped ${peer.pushAdmissionDropCount} oldest discardable pending frame(s) for peer ${shortDeviceRef(dst)} latest-wins push admission (aggregated since last report)`
        );
        peer.pushAdmissionDropCount = 0;
        peer.pushAdmissionDropLogAt = now;
      }
    }
    return dropped;
  }
  ensureRetryTimer(dst) {
    const peer = this.getPeerTransport(dst);
    if (peer.retryTimer) return;
    const fasterForRestart = this.congestionCloseStreak === 0 && this.isRelaySendPaced();
    const burstDrain = [...peer.pending.values()].some((p) => !p.sent && p.lastBlockedBy === "relay-burst");
    peer.retryIntervalMs = burstDrain ? Math.min(RELAY_BURST_INTERVAL_MS, this.timing.transportRetryIntervalMs) : this.isRelaySendPaced() || this.localSendPressure ? Math.min(250, this.timing.transportRetryIntervalMs) : this.timing.transportRetryIntervalMs;
    peer.retryTimer = setInterval(
      () => {
        this.retryPending(dst, { ignoreInterval: false });
        const burstDrainPending = burstDrain && [...peer.pending.values()].some((p) => !p.sent && (p.lastBlockedBy === "relay-burst" || p.lastBlockedBy === "pass-budget"));
        if ((fasterForRestart && !this.isRelaySendPaced() || burstDrain && !burstDrainPending) && peer.retryTimer) {
          clearInterval(peer.retryTimer);
          peer.retryTimer = null;
          this.ensureRetryTimer(dst);
        }
      },
      peer.retryIntervalMs
    );
  }
  /**
   * 一趟重发。
   *
   * @param opts.ignoreInterval 忽略 transportRetryIntervalMs 的最小间隔,本趟立刻发。
   * 单趟额度一律走 remainingRecoveryBudget,不再接受无限额度。
   */
  retryPending(dst, opts) {
    const peer = this.peerTransport.get(dst);
    if (!peer || !peer.reliable || !this.isPeerSendReady(peer) || this.stopped || this.status !== "online" && !this.hasOfflineDirectPath(dst)) return;
    this.retireExpiredInvokeResults(dst, peer);
    if (peer.pending.size === 0) return;
    const now = Date.now();
    const budget = this.recoveryPassBudget();
    let framesSpent = 0;
    const head = peer.pending.values().next().value;
    for (const pending of peer.pending.values()) {
      if (pending.envelope.kind === "invoke" && pending.envelope.id && this.pending.get(pending.envelope.id)?.expireIfOverdue()) continue;
      if (opts.onlyUnsent && pending.sent) continue;
      if (!opts.ignoreInterval && head && pending !== head && (head.bytes > RELIABLE_RETRY_BYTES_PER_INTERVAL || pending.path === "relay" && head.path === "relay" && pending.envelope.kind === "push") && pending.attempts >= Math.min(2, this.timing.transportMaxRetryAttempts)) continue;
      const sizeIntervals = Math.min(
        RELIABLE_RETRY_MAX_SIZE_INTERVALS,
        Math.ceil(pending.bytes / RELIABLE_RETRY_BYTES_PER_INTERVAL)
      );
      const retryDelayMs = pending.path === "direct" ? retransmitBaseMs(peer.rtt, this.timing.transportRetryIntervalMs) : reliableRetryDelayMs(
        peer.rtt,
        this.timing.transportRetryIntervalMs,
        sizeIntervals,
        pending.attempts,
        pending.bytes
      );
      if (pending.sent && !opts.ignoreInterval && now - pending.lastSentAt < retryDelayMs) {
        continue;
      }
      if (pending.path === "direct" && pending.sent && !opts.ignoreInterval) {
        this.detachDirectPath(dst, "ack-timeout");
        return;
      }
      if (pending.attempts >= this.timing.transportMaxRetryAttempts) {
        this.handleReliableRetryExhausted(dst, pending.seq);
        return;
      }
      const admittingNew = !pending.sent;
      if (admittingNew && pending !== head && this.shouldHoldRecoverySend(peer, this.estimateReliableFrameCount(pending))) {
        pending.lastBlockedBy = "recovery-ack";
        break;
      }
      if (framesSpent > 0 && framesSpent + this.estimateReliableFrameCount(pending) > budget) {
        pending.lastBlockedBy = "pass-budget";
        break;
      }
      let sentFrames = 0;
      try {
        const previousAttempts = pending.attempts;
        const sinceSendMs = now - pending.lastSentAt;
        sentFrames = this.sendReliableFrames(peer, pending);
        if (sentFrames > 0 && pending === head && previousAttempts > 0 && pending.bytes > RELIABLE_RETRY_BYTES_PER_INTERVAL) {
          this.log.debug(`reliable head retry dst=${shortDeviceRef(dst)} seq=${pending.seq} request=${pending.envelope.id?.slice(0, 8) ?? "none"} bytes=${pending.bytes} attempts=${previousAttempts} sinceSendMs=${sinceSendMs} frames=${sentFrames} pending=${peer.pending.size} ack=${peer.highestAckSeq}`);
        }
      } catch (err) {
        this.log.debug(`reliable transport retry failed for ${shortDeviceRef(dst)}`, err);
        break;
      }
      if (sentFrames === 0) break;
      framesSpent += sentFrames;
      if (admittingNew || peer.recoveryNeedsAck && opts.ignoreInterval) {
        this.noteRecoveryFrames(peer, sentFrames);
      }
      if (framesSpent >= budget) break;
    }
  }
  /**
   * 预估一条 pending 消息会写出多少帧(流控用,不要求精确)。`pending.bytes` 是入队时
   * 量好的保留字节数,按分片上限向上取整即可;真实帧数由 sendReliableFrames 返回。
   */
  estimateReliableFrameCount(pending) {
    return Math.max(1, Math.ceil(pending.bytes / MAX_TRANSPORT_CHUNK_BYTES));
  }
  recoveryPassBudget() {
    return normalizeRetryPassBudget(this.timing.transportRetryPassBudget);
  }
  remainingRecoveryBudget(peer) {
    const budget = this.recoveryPassBudget();
    if (!peer.recoveryNeedsAck) return budget;
    return Math.max(0, budget - peer.recoveryFramesSent);
  }
  hasOutstandingRecoveryProbe(peer) {
    for (const pending of peer.pending.values()) {
      if (pending.sent) return true;
    }
    return false;
  }
  shouldHoldRecoverySend(peer, additionalFrames = 1) {
    if (!peer.recoveryNeedsAck) return false;
    if (!this.hasOutstandingRecoveryProbe(peer)) return false;
    const remaining = this.remainingRecoveryBudget(peer);
    if (remaining <= 0) return true;
    return additionalFrames > remaining;
  }
  noteRecoveryFrames(peer, frames) {
    if (!peer.recoveryNeedsAck || frames <= 0) return;
    peer.recoveryFramesSent += frames;
  }
  planReliableSendResume(peer) {
    const wasReady = this.isPeerSendReady(peer);
    const streamChanged = peer.lastReplayRemoteStreamId !== peer.remoteStreamId;
    const duplicateOpen = wasReady && !streamChanged && peer.lastReplayEpoch === this.connEpoch;
    const hadPriorResume = peer.lastReplayRemoteStreamId !== null;
    const resumedLink = !wasReady || streamChanged;
    return {
      duplicateOpen,
      resumedLink,
      enterRecovery: resumedLink && (hadPriorResume || peer.pending.size > 0 || peer.recoveryNeedsAck)
    };
  }
  commitReliableReceiveReady(dst, peer) {
    peer.receiveReady = true;
    this.logRecoveryStage(dst, "receive-ready", ` baseSeq=${peer.remoteBaseSeq}`);
    this.staleLinkNotifiedAt.delete(dst);
    this.resumeReceiveStreams(dst, peer);
  }
  beginReliableLinkConfirmation(dst, peer, requestId, resume) {
    const previousConfirmation = peer.pendingLinkConfirmation;
    if (resume.duplicateOpen && this.isPeerSendReady(peer)) {
      const head = peer.pending.values().next().value;
      let throughSeq = 0;
      for (const pending of peer.pending.values()) {
        if (!pending.sent) break;
        throughSeq = pending.seq;
      }
      peer.duplicateOpenRepair = head?.sent ? { requestId, headSeq: head.seq, throughSeq } : null;
      this.settleOutboundRouteAttemptsForId(dst, requestId);
      if (peer.pending.size > 0) this.ensureRetryTimer(dst);
      this.logRecoverySend(dst, peer, "link-replay", true);
      return;
    }
    if (previousConfirmation?.timer) {
      clearTimeout(previousConfirmation.timer);
    }
    const previousSendPhase = previousConfirmation?.previousSendPhase ?? (peer.sendPhase === "ready" ? "ready" : "down");
    peer.sendPhase = "awaiting-confirm";
    const confirmation = {
      requestId,
      minimumAckSeq: this.getTransportBaseSeq(peer) - 1,
      resume,
      previousSendPhase,
      timer: null
    };
    peer.pendingLinkConfirmation = confirmation;
    if (peer.retryTimer) {
      clearInterval(peer.retryTimer);
      peer.retryTimer = null;
    }
    this.log.info(
      `device-link recovery dst=${shortDeviceRef(dst)} trigger=await-link-confirm pending=${peer.pending.size}/${peer.pendingBytes} stream=${peer.streamId.slice(0, 8)} request=${requestId.slice(0, 8)} conn=${this.connEpoch}`
    );
    const attempts = normalizeTransportRetryAttempts(this.timing.transportMaxRetryAttempts);
    const confirmationTimeoutMs = Math.max(
      this.timing.handshakeTimeoutMs * 2,
      retransmitBaseMs(peer.rtt, normalizeTransportRetryInterval(this.timing.transportRetryIntervalMs)) * attempts
    );
    const onConfirmationTimeout = () => {
      confirmation.timer = null;
      if (peer.pendingLinkConfirmation !== confirmation || peer.sendPhase !== "awaiting-confirm" || this.stopped || this.status !== "online") {
        return;
      }
      if (this.opts.reliablePeerTransport?.() === true && this.peerStillDelivering(dst, peer, confirmation.minimumAckSeq)) {
        confirmation.timer = setTimeout(onConfirmationTimeout, confirmationTimeoutMs);
        return;
      }
      this.log.warn(
        `device-link link confirmation timeout for ${shortDeviceRef(dst)} request=${requestId.slice(0, 8)}; resetting peer link`
      );
      this.handleReliableRetryExhausted(dst, confirmation.minimumAckSeq);
    };
    confirmation.timer = setTimeout(onConfirmationTimeout, confirmationTimeoutMs);
  }
  /**
   * 只提交 local → remote 发送方向。新版入站 accept 必须先经过带 request id
   * 的 ACK 确认；旧端与本机处理到的出站 accept 直接调用本方法。
   */
  commitReliableSendResume(dst, peer, resume) {
    if (peer.pendingLinkConfirmation?.timer) {
      clearTimeout(peer.pendingLinkConfirmation.timer);
    }
    peer.sendPhase = "ready";
    peer.pendingLinkConfirmation = null;
    this.emitPeerSendProgress(dst);
    void Promise.resolve().then(() => this.directNegotiator?.ready(dst));
    this.logRecoveryStage(dst, "send-ready");
    this.cancelTimeoutCloseNotify(dst);
    if (resume.duplicateOpen) {
      if (peer.pending.size > 0) this.ensureRetryTimer(dst);
      this.logRecoverySend(dst, peer, "link-replay", true);
      return;
    }
    peer.lastReplayEpoch = this.connEpoch;
    peer.lastReplayRemoteStreamId = peer.remoteStreamId;
    peer.confirmedGapRepair = null;
    if (resume.enterRecovery) {
      peer.recoveryNeedsAck = true;
      peer.recoveryFramesSent = 0;
    }
    this.replayPending(dst, resume.resumedLink);
  }
  logRecoverySend(dst, peer, trigger, duplicateOpen) {
    this.log.info(
      `device-link recovery dst=${shortDeviceRef(dst)} trigger=${trigger} pending=${peer.pending.size}/${peer.pendingBytes} recoveryFrames=${peer.recoveryFramesSent}/${this.recoveryPassBudget()} needsAck=${peer.recoveryNeedsAck} duplicateOpen=${duplicateOpen} stream=${peer.streamId.slice(0, 8)} conn=${this.connEpoch}`
    );
  }
  replayPending(dst, resumedLink = false) {
    const peer = this.peerTransport.get(dst);
    if (!peer || !peer.reliable || !this.isPeerSendReady(peer) || peer.pending.size === 0) return;
    this.retireExpiredInvokeResults(dst, peer, false);
    this.dropDiscardablePendingPrefix(dst, peer, false, "before link re-establishment replay");
    if (peer.pending.size === 0) return;
    if (resumedLink || peer.lastReplayEpoch !== this.connEpoch) {
      peer.lastReplayEpoch = this.connEpoch;
      for (const pending of peer.pending.values()) resetReliableSendRound(pending);
    }
    if (peer.recoveryTrace) peer.recoveryTrace.replayThroughSeq = peer.nextSeq - 1;
    this.retryPending(dst, { ignoreInterval: true });
    this.logRecoveryStage(dst, "first-replay-pass", ` frames=${peer.recoveryFramesSent}`);
    this.ensureRetryTimer(dst);
    this.logRecoverySend(dst, peer, "link-replay", false);
  }
  /**
   * 可靠重试耗尽的**止损分级**:
   *
   * - 入站接受的 link(本机是被控端,同一条 relay 连接服务多个控制端):只重置
   *   该 peer 的 link,不炸整条 relay 连接。v0.1.26 线上:一台休眠 iPhone 的 ACK
   *   耗尽单日把整条 relay 连接强拆 38 次,其它 peer(另一台手机 / 飞书 hook)全部
   *   陪葬,重连风暴又放大成订阅风暴。重置语义:
   *   - 收发方向复位 + 停重试计时器;**不清 pending**——live invoke-result 等
   *     下次 link-accept 后按原 seq 重放(陈旧 push 前缀由重放前清扫丢弃),
   *     不丢在途回包,也不碰 dispatch 层的去重缓存与订阅状态;
   *   - best-effort 发 link-close(transport-timeout):存活但卡流的对端在
   *     接收端按**瞬时重置**处理(不置 explicitlyClosed、不拒在途请求,见
   *     dispatchEnvelope 的 link-close 分支),并由 app 层立即重建:mobile
   *     触发 rehydrate,desktop 控制端重新 openLink;真休眠的对端收不到
   *     该帧,唤醒后自会 rehydrate → link-open。
   * - 出站发起的 link(本机是控制端):默认维持原语义——整连接重连兼作恢复
   *   探测；Mobile 的 isolate-peer 与 Desktop 的 isolate-outbound 策略只复位
   *   该 peer 并通知 host 独立 openLink，不发新 wire 值。Desktop 双向 peer
   *   上的旧入站控制端仍需兼容重连，不能仅凭本机能重开出站方向丢掉其恢复入口。
   */
  handleReliableRetryExhausted(dst, seq) {
    if (this.stopped || this.status !== "online") return;
    const peer = this.peerTransport.get(dst);
    const reliableUnderlay = this.opts.reliablePeerTransport?.() === true;
    if (!peer) {
      if ((!this.opts.peerFailurePolicy || this.opts.peerFailurePolicy === "legacy") && !reliableUnderlay) {
        this.forceReconnectForReliableTimeout(dst, seq);
      }
      return;
    }
    if (reliableUnderlay && this.peerStillDelivering(dst, peer, seq)) return;
    const isolatePeer = this.opts.peerFailurePolicy === "isolate-peer" || this.opts.peerFailurePolicy === "isolate-outbound" && !peer.linkAcceptedInbound;
    if ((!peer.linkAcceptedInbound || !peer.supportsTransportTimeoutClose) && !isolatePeer && !reliableUnderlay) {
      this.forceReconnectForReliableTimeout(dst, seq);
      return;
    }
    if (this.isRelayWideReliableStall(dst, peer)) {
      this.log.warn(
        `reliable transport ACK timeout on multiple silent peers; relay connection looks stalled, forcing reconnect ${this.describeReliableTimeout(dst, seq, peer)} peerSilenceMs=${Math.round(this.monotonicNow() - this.lastPeerInboundAt)}`
      );
      this.dropRelayConnection("reliable transport stalled on all peers");
      return;
    }
    this.log.warn(
      `reliable transport ACK timeout; resetting peer link (relay connection kept alive) ${this.describeReliableTimeout(dst, seq, peer)}`
    );
    this.markPeerLinkDown(peer);
    this.retryReadRequestsAfterPeerReset(dst, seq);
    if (peer.retryTimer) {
      clearInterval(peer.retryTimer);
      peer.retryTimer = null;
    }
    if (peer.linkAcceptedInbound && peer.supportsTransportTimeoutClose) {
      this.notifyTransportTimeoutClose(dst, 1);
    }
    this.notifyPeerTransportReset(dst, seq, peer.linkGeneration);
  }
  /**
   * transport-timeout 重置通知的投递与有界重试。
   *
   * relay 保持在线意味着没有 presence/重连事件可依赖——若本地发送因 WebSocket
   * 背压/异常失败就放弃,存活但卡流的对端永远收不到重建信号,保留的 pending
   * 会无限停滞。故失败时按 transportRetryIntervalMs 退避重发,上限
   * transportMaxRetryAttempts 次;重试回调中任一成立即停:对端已重开
   * (发送方向确认 ready,由确认 ACK 取消)、relay 已断开(断线重连路径接管
   * 恢复,presence 闪断会触发对端 rehydrate)、client 已 stop。耗尽后放弃本地
   * 重试:对端若存活,其后续请求超时/自身重试耗尽会走它自己的恢复路径;若
   * 休眠,唤醒重连即重开。两条兜底都不拆共享 relay 连接、不丢保留的 pending。
   */
  notifyTransportTimeoutClose(dst, attempt) {
    try {
      this.sendBestEffortRoutedEnvelope({
        v: PROTOCOL_VERSION,
        kind: "link-close",
        dst,
        payload: { reason: "transport-timeout" }
      });
      this.cancelTimeoutCloseNotify(dst);
    } catch (err) {
      this.log.debug(
        `transport-timeout link-close notification failed for ${shortDeviceRef(dst)} (attempt ${attempt})`,
        err
      );
      if (attempt >= this.timing.transportMaxRetryAttempts) {
        this.cancelTimeoutCloseNotify(dst);
        return;
      }
      this.scheduleTimeoutCloseNotifyRetry(dst, attempt + 1);
    }
  }
  scheduleTimeoutCloseNotifyRetry(dst, attempt) {
    this.cancelTimeoutCloseNotify(dst);
    const timer = setTimeout(() => {
      this.timeoutCloseNotifyTimers.delete(dst);
      if (this.stopped || this.status !== "online") return;
      const peer = this.peerTransport.get(dst);
      if (!peer || this.isPeerSendReady(peer) || peer.explicitlyClosed || !peer.linkAcceptedInbound || !peer.supportsTransportTimeoutClose) {
        return;
      }
      this.notifyTransportTimeoutClose(dst, attempt);
    }, this.timing.transportRetryIntervalMs);
    this.timeoutCloseNotifyTimers.set(dst, timer);
  }
  cancelTimeoutCloseNotify(dst) {
    const timer = this.timeoutCloseNotifyTimers.get(dst);
    if (timer) {
      clearTimeout(timer);
      this.timeoutCloseNotifyTimers.delete(dst);
    }
  }
  cancelPendingLinkConfirmation(dst, peer, restorePreviousSendPhase) {
    const confirmation = peer.pendingLinkConfirmation;
    if (!confirmation) return;
    if (confirmation.timer) clearTimeout(confirmation.timer);
    peer.pendingLinkConfirmation = null;
    if (restorePreviousSendPhase && peer.sendPhase === "awaiting-confirm") {
      peer.sendPhase = confirmation.previousSendPhase;
      if (peer.sendPhase === "ready" && peer.pending.size > 0) {
        this.ensureRetryTimer(dst);
      }
    }
  }
  /**
   * 下层逐对端可靠时，确认没回来最常见的原因是它排在对端自己正在发来的大数据后面:同一条加密流先进先出，
   * 慢线路上 1 MiB 结果要几十秒(2026-11-13 基线：每秒 64 KB 的线路上 30 秒确认超时触发整节点重连，
   * 3 分钟内没有恢复，见 docs/benchmarks/agent-net-session-2026-11-13)。这条消息首发之后对端一直有帧送到、
   * 最近一次还在活动窗口内，就继续等，不复位也不重发；对端安静下来或超过耐心上限(例如它丢了这条消息)，
   * 再交给对端级复位。
   */
  peerStillDelivering(dst, peer, seq) {
    const head = peer.pending.get(seq) ?? peer.pending.values().next().value;
    const firstSentAt = head?.firstSentAt;
    if (firstSentAt === void 0) return false;
    const now = this.monotonicNow();
    if (peer.lastFrameReceivedAt <= firstSentAt || now - peer.lastFrameReceivedAt > RELIABLE_UNDERLAY_ALIVE_WINDOW_MS) return false;
    if (now - firstSentAt > RELIABLE_UNDERLAY_ACK_PATIENCE_MS) return false;
    if (peer.ackPatienceLoggedSeq !== seq) {
      peer.ackPatienceLoggedSeq = seq;
      this.log.info(
        `reliable transport ACK delayed behind peer traffic; keeping link ${this.describeReliableTimeout(dst, seq, peer)} receivedAgoMs=${Math.round(now - peer.lastFrameReceivedAt)}`
      );
    }
    return true;
  }
  forceReconnectForReliableTimeout(dst, seq) {
    if (this.stopped || this.status !== "online") return;
    const peer = this.peerTransport.get(dst);
    this.log.warn(
      `reliable transport ACK timeout; forcing reconnect ${this.describeReliableTimeout(dst, seq, peer)}`
    );
    this.dropRelayConnection("reliable transport retry exhausted");
  }
  dropRelayConnection(reason) {
    const ws = this.ws;
    this.ws = null;
    this.connEpoch++;
    closeOrTerminate(ws);
    this.handleDisconnect(1006, reason);
  }
  /**
   * 单个 peer 停止 ACK 是该 peer 的故障(手机退后台休眠最常见),默认只复位该 peer。
   * 但 relay 连接也可能进入「上行仍通、转发方向卡死」的半僵状态:pong 照常到达,
   * heartbeat 判活,所有对端的帧与 ACK 却都到不了(2026-10-05 线上:桌面端对 5 个
   * 对端在同一毫秒 ACK 超时,约 80s 后才自行恢复,期间手机持续显示「电脑端未响应」)。
   * 此时逐个复位 peer 无济于事,故障在连接层,恢复动作也应在连接层。
   *
   * 重建连接会打断**每一个**已就绪 peer,所以必须每一个都拿得出卡死证据,判定刻意从严:
   * - 自本 peer 队头首发以来,没有收到**任何**对端转发来的帧(含 ACK);
   * - 其余每个已就绪 peer 都有队头,且同样首发后无任何对端入站、已经历过多轮重发;
   * - 这样的其余 peer 至少一个(单 peer 时无从区分对端休眠与连接卡死)。
   * 任一已就绪 peer 缺少证据(空闲无待确认帧,或正在正常 ACK)时,仍只复位本 peer:
   * 两台手机同时休眠时,空闲但健康的第三个 peer 不会被连带断链。入站方向仍活动的
   * 旧版(非可靠传输)控制端无从取证,同样按缺少证据处理。
   */
  isRelayWideReliableStall(dst, peer) {
    const silentSince = (head) => head?.sent === true && head.path !== "direct" && head.firstSentAt !== void 0 && this.lastPeerInboundAt <= head.firstSentAt;
    const ownHead = peer.pending.values().next().value;
    if (!silentSince(ownHead)) return false;
    const minAttempts = Math.min(3, this.timing.transportMaxRetryAttempts);
    let stalledOthers = 0;
    for (const [otherId, other] of this.peerTransport) {
      if (otherId === dst) continue;
      if (!other.reliable) {
        if (other.linkAcceptedInbound) return false;
        continue;
      }
      if (!this.isPeerSendReady(other)) continue;
      const head = other.pending.values().next().value;
      if (!silentSince(head) || head.attempts < minAttempts) return false;
      stalledOthers += 1;
    }
    return stalledOthers > 0;
  }
  transportDiagnostic(dst) {
    const peer = this.peerTransport.get(dst);
    const now = this.monotonicNow();
    const others = [...this.peerTransport].filter(([id2, p]) => id2 !== dst && p.pendingBytes > 0).map(([id2, p]) => ({
      peer: diagnosticRef(id2),
      pending: p.pending.size,
      bytes: p.pendingBytes,
      relayBytes: [...p.pending.values()].reduce((sum, frame) => sum + (frame.path === "direct" ? 0 : frame.bytes), 0)
    })).sort((a, b) => b.relayBytes - a.relayBytes || b.bytes - a.bytes);
    return {
      stream: diagnosticRef(peer?.streamId),
      relay: this.status,
      relayRttMs: this.getRelayRttMs(),
      socketBytes: this.ws?.bufferedAmount ?? 0,
      directBytes: this.directPaths.get(dst)?.bufferedAmount ?? null,
      sendPhase: peer?.sendPhase ?? "absent",
      ack: peer?.highestAckSeq ?? null,
      next: peer?.nextSeq ?? null,
      pending: peer?.pending.size ?? 0,
      bytes: peer?.pendingBytes ?? 0,
      head: [...peer?.pending.values() ?? []].slice(0, 3).map((p) => ({
        seq: p.seq,
        request: diagnosticRef(p.envelope.id),
        channel: p.diagChannel ?? "unknown",
        bytes: p.bytes,
        path: p.path ?? "unsent",
        sent: p.sent,
        ageMs: Math.round(Math.max(0, now - p.enqueuedAt)),
        attempts: p.attempts,
        gate: p.lastBlockedBy ?? "none"
      })),
      receive: [...peer?.receive.entries() ?? []].slice(0, 2).map(([stream, r]) => ({
        stream: diagnosticRef(stream),
        delivered: r.lastDeliveredSeq,
        delivering: r.deliveringSeq,
        firstReady: r.ready.size ? Math.min(...r.ready.keys()) : null,
        firstAssembly: r.assemblies.size ? Math.min(...r.assemblies.keys()) : null,
        ready: r.ready.size,
        assembling: r.assemblies.size,
        bytes: r.bufferedBytes
      })),
      otherPeers: others.slice(0, 3),
      omittedPeers: Math.max(0, others.length - 3)
    };
  }
  /**
   * Final timeout evidence only: no payload or full device identifiers. This
   * separates "ACK never advanced" from an ACK send exception and records the
   * exact peer/link phase without adding a warning on every 2s retry tick.
   */
  describeReliableTimeout(dst, seq, peer) {
    this.stallDiagnostics.record("ack", { dst: diagnosticRef(dst), seq, transport: this.transportDiagnostic(dst) });
    if (!peer) {
      return `dst=${shortDeviceRef(dst)} seq=${seq} peer=missing conn=${this.connEpoch}`;
    }
    const pending = peer.pending.get(seq) ?? peer.pending.values().next().value;
    const ageMs = pending ? Math.max(0, Math.round(this.monotonicNow() - pending.enqueuedAt)) : -1;
    const rawChannel = pending?.envelope.payload?.channel;
    const channel2 = typeof rawChannel === "string" && (PUSH_FORWARD_ALLOWLIST.has(rawChannel) || REMOTE_INVOKE_ALLOWLIST.has(rawChannel)) ? rawChannel : "unknown";
    return `dst=${shortDeviceRef(dst)} seq=${seq} kind=${pending?.envelope.kind ?? "missing"} channel=${channel2} request=${pending?.envelope.id?.slice(0, 8) ?? "none"} attempts=${pending?.attempts ?? -1} sent=${pending?.sent ?? false} ageMs=${ageMs} pending=${peer.pending.size}/${peer.pendingBytes} ack=${peer.highestAckSeq} next=${peer.nextSeq} send=${peer.sendPhase} receive=${peer.receiveReady} stream=${peer.streamId.slice(0, 8)} remoteStream=${peer.remoteStreamId?.slice(0, 8) ?? "none"} recovery=${peer.recoveryNeedsAck}/${peer.recoveryFramesSent} conn=${this.connEpoch}`;
  }
  abandonReliablePending(dst, message) {
    this.invokeScheduler.cancel(dst, new DeviceLinkError("NOT_CONNECTED", message));
    const peer = this.peerTransport.get(dst);
    if (peer) {
      if (peer.retryTimer) {
        clearInterval(peer.retryTimer);
        peer.retryTimer = null;
      }
      for (const pending of peer.pending.values()) {
        if (pending.envelope.id) {
          this.settleOutboundRouteAttemptsForId(dst, pending.envelope.id);
        }
      }
      peer.pending.clear();
      peer.pendingBytes = 0;
    }
    const err = new DeviceLinkError("NOT_CONNECTED", message);
    for (const [id2, pending] of this.pending) {
      if (pending.reliableDst !== dst) continue;
      this.pending.delete(id2);
      pending.reject(err);
    }
  }
  rejectPendingLinkOpen(dst, code, message) {
    for (const [id2, pending] of this.pending) {
      if (pending.expectKind !== "link-accept" || pending.dst !== dst) continue;
      this.pending.delete(id2);
      this.settleOutboundRouteAttemptsForId(dst, id2);
      pending.reject(new DeviceLinkError(code, message));
    }
  }
  clearPeerTransport() {
    this.remoteControlDisabled.clear();
    for (const id2 of this.sameAccountDirectGrace.keys()) this.clearSameAccountDirectGrace(id2);
    this.directNegotiator?.clear();
    this.directPeerSupport.clear();
    for (const id2 of this.providerShareDirectLeases.keys()) this.clearProviderShareDirectLease(id2);
    this.providerShareLocalAddresses.clear();
    this.opts.directRuntime?.suspend?.();
    for (const peer of this.peerTransport.values()) {
      if (peer.retryTimer) clearInterval(peer.retryTimer);
      if (peer.pendingLinkConfirmation?.timer) clearTimeout(peer.pendingLinkConfirmation.timer);
      if (peer.outboundLinkConfirmationAck?.timer) {
        clearTimeout(peer.outboundLinkConfirmationAck.timer);
      }
    }
    this.peerTransport.clear();
    this.peerOfflineNotifiedGeneration.clear();
    this.outboundRouteGenerationByPeer.clear();
    this.settledOutboundRouteGenerationByPeer.clear();
    this.providerShareSignalRouteIds.clear();
    for (const timer of this.timeoutCloseNotifyTimers.values()) clearTimeout(timer);
    this.timeoutCloseNotifyTimers.clear();
  }
  rememberInboundLinkOffer(src, offer) {
    this.pendingInboundLinkOffers.delete(src);
    this.pendingInboundLinkOffers.set(src, offer);
    while (this.pendingInboundLinkOffers.size > MAX_PENDING_INBOUND_LINK_OFFERS) {
      const oldest = this.pendingInboundLinkOffers.keys().next().value;
      if (!oldest) break;
      this.pendingInboundLinkOffers.delete(oldest);
    }
  }
  markRegistrationRemoved() {
    this.stopConnection();
    this.setConnectionIssue({ kind: "device-removed", closeCode: 4410, at: Date.now() });
  }
  setConnectionIssue(issue) {
    const prev = this.connectionIssue;
    if (prev === issue) return;
    if (prev && issue && prev.kind === issue.kind) {
      this.connectionIssue = issue;
      return;
    }
    this.connectionIssue = issue;
    for (const cb of this.issueHandlers) {
      try {
        cb(issue);
      } catch (err) {
        this.log.error("connection issue handler threw", err);
      }
    }
  }
  setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    this.relayHeartbeat?.stop();
    this.relayHeartbeat = s === "online" ? new RelayHeartbeatMeasurements(this.stallDiagnostics) : null;
    for (const cb of this.statusHandlers) {
      try {
        cb(s);
      } catch (err) {
        this.log.error("status handler threw", err);
      }
    }
  }
  /**
   * 普通网络切换不应打扰用户；连续多次「连上就掉」才暴露 unstable。
   * 主动 stop 不经过这里，具体的鉴权/顶号/版本问题会在调用方随后覆盖本分类。
   */
  trackShortLivedConnection(onlineForMs, code, reason) {
    if (this.stopped || onlineForMs === null) return;
    if (onlineForMs >= this.timing.reconnectStableResetMs) {
      this.shortLivedStreak = 0;
      return;
    }
    this.shortLivedStreak++;
    if (this.shortLivedStreak < SHORT_LIVED_STREAK_LIMIT) return;
    this.log.warn(
      `device-link keeps dropping after handshake (${this.shortLivedStreak} in a row, lastOnlineForMs=${onlineForMs}, code=${code ?? "n/a"})`
    );
    this.setConnectionIssue({
      kind: "unstable",
      closeCode: code,
      detail: `${this.shortLivedStreak} short-lived connections; last ${onlineForMs}ms${reason ? ` (${reason})` : ""}`,
      at: Date.now()
    });
  }
  armReconnectStableReset() {
    if (this.reconnectStableTimer) clearTimeout(this.reconnectStableTimer);
    this.reconnectStableTimer = setTimeout(() => {
      this.reconnectStableTimer = null;
      if (this.stopped || this.status !== "online") return;
      this.reconnectAttempt = 0;
      this.shortLivedStreak = 0;
      if (this.connectionIssue?.kind === "unstable") this.setConnectionIssue(null);
    }, this.timing.reconnectStableResetMs);
  }
  armCongestionStableReset(delayMs = normalizeCongestionStableResetMs(this.timing.congestionStableResetMs)) {
    if (this.congestionStableTimer) clearTimeout(this.congestionStableTimer);
    if (this.congestionCloseStreak <= 0) {
      this.congestionStableTimer = null;
      return;
    }
    this.congestionStableTimer = setTimeout(() => {
      this.congestionStableTimer = null;
      if (this.stopped || this.status !== "online") return;
      const lastBlockedAt = this.congestionSendBudget.lastBlockedAt;
      const quietRemainingMs = lastBlockedAt === null ? 0 : normalizeCongestionStableResetMs(this.timing.congestionStableResetMs) - (this.monotonicNow() - lastBlockedAt);
      const relayPending = [...this.peerTransport.values()].some((peer) => this.isPeerSendReady(peer) && [...peer.pending.values()].some((pending) => pending.path !== "direct"));
      if (relayPending || (this.ws?.bufferedAmount ?? 0) > SOCKET_DATA_LOW_WATER_BYTES) {
        this.armCongestionStableReset();
        return;
      }
      if (quietRemainingMs > 0) {
        this.armCongestionStableReset(quietRemainingMs);
        return;
      }
      this.congestionCloseStreak = 0;
      this.congestionSendBudget.reset();
    }, delayMs);
  }
  isRelaySendPaced() {
    return this.congestionCloseStreak > 0 || typeof this.relayRestartRecovery === "number" && this.monotonicNow() < this.relayRestartRecovery;
  }
};
function closeReasonToString(reason) {
  if (!reason) return "";
  if (typeof reason === "string") return reason;
  const text2 = String(reason);
  return text2 === "[object Object]" ? "" : text2;
}
var DEVICE_LINK_ENVELOPE_KINDS = /* @__PURE__ */ new Set([
  "hello",
  "hello-ack",
  "presence-set",
  "presence-changed",
  "ping",
  "pong",
  "notify",
  "link-open",
  "link-accept",
  "link-close",
  "invoke",
  "invoke-result",
  "push",
  "relay-error"
]);
function isKnownInboundEnvelope(value) {
  if (!isRecord2(value) || value.v !== PROTOCOL_VERSION || typeof value.kind !== "string") {
    return false;
  }
  return DEVICE_LINK_ENVELOPE_KINDS.has(value.kind);
}
function isValidInboundEnvelope(value) {
  const payload = value.payload;
  if (isReliableKind(value.kind)) {
    const parsed = parseTransportPayload(payload);
    if (parsed !== null) {
      if (value.kind !== "invoke") return true;
      if (typeof value.src !== "string" || value.src.length === 0 || typeof value.id !== "string" || value.id.length === 0) return false;
      if (parsed.meta.segment) return true;
      try {
        const inner = decodeTransportJson(parsed.data);
        return isTransportSkipPayload(inner) || isRecord2(inner) && typeof inner.channel === "string" && Array.isArray(inner.args);
      } catch {
        return false;
      }
    }
  }
  switch (value.kind) {
    case "ping":
    case "pong":
      return payload === void 0 || payload === null;
    case "hello-ack":
      return isRecord2(payload) && typeof payload.serverProtocolVersion === "number" && Number.isFinite(payload.serverProtocolVersion) && typeof payload.deviceId === "string" && payload.deviceId.length > 0 && typeof payload.userId === "string" && payload.userId.length > 0;
    case "presence-changed":
      return isRecord2(payload) && typeof payload.deviceId === "string" && payload.deviceId.length > 0 && typeof payload.online === "boolean";
    case "relay-error":
      return isRecord2(payload) && typeof payload.code === "string" && typeof payload.message === "string";
    case "invoke":
      return typeof value.src === "string" && value.src.length > 0 && typeof value.id === "string" && value.id.length > 0 && isRecord2(payload) && typeof payload.channel === "string" && Array.isArray(payload.args);
    case "invoke-result":
      if (!isRecord2(payload) || typeof payload.ok !== "boolean") return false;
      if (payload.ok) return true;
      return isRecord2(payload.error) && typeof payload.error.code === "string" && typeof payload.error.message === "string";
    case "push":
      return isRecord2(payload) && typeof payload.channel === "string" && Object.prototype.hasOwnProperty.call(payload, "payload");
    case "link-open":
      return isRecord2(payload) && typeof payload.controllerName === "string" && typeof payload.protocolVersion === "number" && Number.isFinite(payload.protocolVersion) && typeof payload.appVersion === "string";
    case "link-accept":
      return isRecord2(payload) && typeof payload.appVersion === "string" && typeof payload.allowlistHash === "string";
    case "link-close":
      return isRecord2(payload) && typeof payload.reason === "string";
    case "presence-set":
      return isRecord2(payload) && (payload.remoteControlEnabled === void 0 || typeof payload.remoteControlEnabled === "boolean") && (payload.remoteDesktopEnabled === void 0 || typeof payload.remoteDesktopEnabled === "boolean") && (payload.busy === void 0 || typeof payload.busy === "boolean");
    case "notify":
      return isRecord2(payload) && typeof payload.category === "string" && typeof payload.title === "string" && typeof payload.deepLink === "string" && typeof payload.collapseId === "string";
    case "hello":
      return isRecord2(payload);
    default:
      return false;
  }
}
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function resetReliableSendRound(pending) {
  pending.attempts = 0;
  pending.lastSentAt = 0;
  pending.firstSentAt = void 0;
}
function isReliableKind(kind) {
  return kind === "invoke" || kind === "invoke-result" || kind === "push";
}
function isBusinessTraffic(env) {
  if (!isReliableKind(env.kind)) return false;
  return !(env.kind === "push" && env.payload?.channel === DIRECT_LINK_SIGNAL);
}
var SHARE_LIGHTWEIGHT_INVOKE_CHANNELS = /* @__PURE__ */ new Set([
  "maker:provider:list",
  "maker:get-capabilities",
  "maker:list-available-agents",
  "maker:agent:status",
  "maker:list-plugin-engines",
  "maker:refresh-plugin-engines",
  "provider-share:insights:v1",
  "provider-share:agent-net-link:v1"
]);
var SHARE_LIGHTWEIGHT_PUSH_CHANNELS = /* @__PURE__ */ new Set([
  "maker:provider:changed"
]);
var UNLINKED_LEGACY_INVOKE_CHANNELS = /* @__PURE__ */ new Set([
  "device-link:subscribe",
  "device-link:unsubscribe",
  "device-link:voice:dictionary:get",
  "maker:provider:list",
  "maker:get-capabilities",
  "maker:get-new-maker-defaults",
  "maker:list-active",
  "maker:list-available-agents",
  "maker:list-agent-commands",
  "maker:list-agent-skills",
  "local-db:sessions:list",
  "local-db:sessions:get",
  "local-db:history:messages",
  "local-db:messages:list",
  "local-db:messages:view",
  "local-db:messages:work-details",
  "local-db:messages:view-intent",
  "local-db:messages:around",
  "local-db:messages:around-client-id",
  "local-db:messages:estimatedSessionValue",
  "local-db:recent-workdirs:list",
  "local-db:sessions:interrupted-pending",
  "maker:git-safety:get"
]);
var UNLINKED_LEGACY_PUSH_CHANNELS = /* @__PURE__ */ new Set([
  // Same-account request only; the receiver grants exclusively through its local dialog.
  "device-link:remote-control-consent",
  // Same-account encrypted sync does not require an open remote-control link.
  // The Desktop plugin-sync receiver still checks owner, revocation and capability.
  PLUGIN_SYNC_CHANNEL,
  "device-link:voice:dictionary:snapshot",
  // SSH access state for the owner's other desktops (sshAccess.ts): the target tells a peer that its revision or that
  // peer's authorization changed. The receiver acts only for same-account desktops; enrolment still goes through the
  // allowlisted invoke and its admission checks.
  SSH_ACCESS_ANNOUNCE_CHANNEL
]);
function isUnlinkedLegacyEnvelope(env) {
  const payload = env.payload;
  if (typeof payload?.channel !== "string") return false;
  if (env.kind === "invoke") return UNLINKED_LEGACY_INVOKE_CHANNELS.has(payload.channel);
  if (env.kind === "push") return UNLINKED_LEGACY_PUSH_CHANNELS.has(payload.channel);
  return false;
}
function isLegacyBusinessFrame(kind) {
  return kind === "invoke" || kind === "push" || kind === "link-open" || kind === "link-close";
}
function isPromiseLike(value) {
  return typeof value === "object" && value !== null && "then" in value && typeof value.then === "function";
}
function closeOrTerminate(ws) {
  if (!ws) return;
  try {
    if (ws.terminate) ws.terminate();
    else ws.close();
  } catch {
  }
}
function withTimeout(p, ms, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// ../cindy-source/packages/device-link/src/attachmentOssRef.ts
var ATTACH_OSS_SCHEME = "cindy-oss-attach";
var LEGACY_ATTACH_OSS_SCHEME = "xdt-oss-attach";
var ATTACH_OSS_PREFIX = `${ATTACH_OSS_SCHEME}://m/`;
var LEGACY_ATTACH_OSS_PREFIX = `${LEGACY_ATTACH_OSS_SCHEME}://m/`;

// ../cindy-source/packages/device-link/src/peerAttachment.ts
var OSS_ATTACHMENT_MAX_BYTES = 2 * 1024 ** 3;

// ../cindy-source/packages/device-link/src/fileAccess.ts
var FILE_INLINE_MAX_BYTES = 64 * 1024;

// ../cindy-source/packages/device-link/src/remoteDisabledCooldown.ts
var REMOTE_DISABLED_COOLDOWN_BASE_MS = 5 * 6e4;
var REMOTE_DISABLED_COOLDOWN_MAX_MS = 30 * 6e4;

// ../cindy-source/packages/device-link/src/providerShareCatalog.ts
var EMAIL_LIKE = /[^\s@＠<>()[\]{},;:"'`·]+[@＠][^\s@＠<>()[\]{},;:"'`·]+/g;
var EDGE_SEPARATORS = /^[\s·•|:：\-–—/]+|[\s·•|:：\-–—/]+$/g;
var GENERATED_ACCOUNT_NAME = /^(?:OpenAI|Anthropic|Claude|xAI|Grok|Cindy AI)\s*·/;
var COPY_SUFFIX = /\s\((?:[2-9]|[1-9]\d+)\)$/;
var EMPTY_BRACKETS = /\(\s*\)|\[\s*\]|（\s*）|<\s*>/g;
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function removeIdentity(label, identity) {
  const value = identity.trim();
  const local = value.includes("@") ? value.slice(0, value.indexOf("@")) : "";
  let out = label.replace(new RegExp(escapeRegExp(value), "gi"), " ");
  if (local.length >= 3) out = out.replace(new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(local)}(?![A-Za-z0-9])`, "gi"), "$1 ");
  return out;
}
function scrubProviderShareLabel(label, identities = [], fallback = "Provider") {
  const suffix = COPY_SUFFIX.exec(label)?.[0] ?? "";
  let out = label.slice(0, label.length - suffix.length);
  let accountBound = false;
  for (const identity of identities) {
    if (typeof identity !== "string" || !identity.trim()) continue;
    accountBound = true;
    out = removeIdentity(out, identity);
  }
  out = out.replace(EMAIL_LIKE, " ").replace(EMPTY_BRACKETS, " ").replace(/\s*[·•|]\s*(?=[·•|])/g, "").replace(EDGE_SEPARATORS, "");
  if (accountBound || GENERATED_ACCOUNT_NAME.test(out)) out = out.replace(/\s*·[\s\S]*$/, "");
  out = out.replace(EDGE_SEPARATORS, "").replace(/\s{2,}/g, " ").trim();
  return out ? `${out}${suffix}` : fallback;
}

// ../cindy-source/packages/device-link/src/providerShareApi.ts
var PROVIDER_SHARE_AUTHORITY_GRACE_MS = 12e4;
function listing(value, parse) {
  const result = list(value.shares).map(parse);
  if (value.unavailableShareIds !== void 0) Object.defineProperty(result, "unavailableShareIds", {
    value: list(value.unavailableShareIds).map(providerShareIdentifier),
    enumerable: false
  });
  if (value.authorityIncomplete === true) Object.defineProperty(result, "authorityIncomplete", { value: true, enumerable: false });
  if (value.retainedShareIds !== void 0) Object.defineProperty(result, "retainedShareIds", {
    value: list(value.retainedShareIds).map(providerShareIdentifier),
    enumerable: false
  });
  const budget = (value2) => {
    if (typeof value2 !== "number" || !Number.isFinite(value2) || value2 < 0 || value2 > PROVIDER_SHARE_AUTHORITY_GRACE_MS) throw new Error("Invalid provider share budget");
    return value2;
  };
  if (value.shareBudgets !== void 0) Object.defineProperty(result, "shareBudgets", {
    value: list(value.shareBudgets).map((raw) => {
      const item = row(raw);
      return { shareId: providerShareIdentifier(item.shareId), remainingMs: budget(item.remainingMs) };
    }),
    enumerable: false
  });
  if (value.retryAfterMs !== void 0) Object.defineProperty(result, "retryAfterMs", {
    value: budget(value.retryAfterMs),
    enumerable: false
  });
  if (typeof value.authorityCurrent === "function") Object.defineProperty(result, "authorityCurrent", {
    value: value.authorityCurrent,
    enumerable: false
  });
  if (typeof value.authoritySource === "function") Object.defineProperty(result, "authoritySource", {
    value: value.authoritySource,
    enumerable: false
  });
  if (typeof value.authorityConfirmed === "function") Object.defineProperty(result, "authorityConfirmed", {
    value: value.authorityConfirmed,
    enumerable: false
  });
  return result;
}
var ProviderShareScopeChangedError = class extends Error {
  constructor() {
    super("Provider share account or region changed");
    this.name = "ProviderShareScopeChangedError";
  }
};
var INVITATION = /^[A-Za-z0-9_-]{43}$/;
var PAIRING_CODE = /^[0-9]{4}$/;
function row(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid provider share response");
  return value;
}
function list(value, max = 1e4) {
  if (!Array.isArray(value) || value.length > max) throw new Error("Invalid provider share list");
  return value;
}
function text(value, max = 256) {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error("Invalid provider share text");
  }
  return value;
}
function timestamp(value) {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) throw new Error("Invalid provider share time");
  return value;
}
function avatar(value) {
  if (value === null || value === void 0 || value === "") return null;
  if (typeof value !== "string" || value.length > 2048) throw new Error("Invalid provider share avatar");
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
function region(value) {
  if (value === "cn" || value === "global") return value;
  throw new Error("Invalid provider share region");
}
function person(value) {
  const item = row(value);
  return { displayName: text(item.displayName, 128), avatarUrl: avatar(item.avatarUrl), region: region(item.region) };
}
function oneOf2(value, options) {
  if (typeof value === "string" && options.includes(value)) return value;
  throw new Error("Invalid provider share status");
}
function pairing(value) {
  if (typeof value !== "string" || !PAIRING_CODE.test(value)) throw new Error("Invalid provider share pairing code");
  return value;
}
function bool(value) {
  if (typeof value !== "boolean") throw new Error("Invalid provider share flag");
  return value;
}
function isProviderShareInvitation(value) {
  return typeof value === "string" && INVITATION.test(value);
}
function linkId(value) {
  if (value === void 0) return {};
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) {
    throw new Error("Invalid provider share link id");
  }
  return { linkId: value };
}
function parseOwned(value) {
  const item = row(value);
  return {
    shareId: providerShareIdentifier(item.shareId),
    providerId: text(item.providerId, 256),
    providerLabel: scrubProviderShareLabel(text(item.providerLabel, 256)),
    hostDeviceId: sharedTaskDeviceId(item.hostDeviceId),
    createdAt: timestamp(item.createdAt),
    members: list(item.members).map((raw) => {
      const member = row(raw);
      return {
        ...person(member),
        memberId: providerShareIdentifier(member.memberId),
        status: oneOf2(member.status, ["active", "paused"]),
        joinedAt: timestamp(member.joinedAt)
      };
    }),
    requests: list(item.requests).map((raw) => {
      const request = row(raw);
      return {
        ...person(request),
        requestId: providerShareIdentifier(request.requestId),
        ...linkId(request.linkId),
        pairingCode: pairing(request.pairingCode),
        createdAt: timestamp(request.createdAt),
        expiresAt: timestamp(request.expiresAt)
      };
    })
  };
}
function parseRequestState(value) {
  const item = row(value);
  return {
    requestId: providerShareIdentifier(item.requestId),
    status: oneOf2(item.status, ["pending", "approved", "rejected", "withdrawn", "expired"]),
    pairingCode: pairing(item.pairingCode),
    expiresAt: timestamp(item.expiresAt),
    ...item.shareId !== void 0 && item.shareId !== null ? { shareId: providerShareIdentifier(item.shareId) } : {},
    ...item.memberId !== void 0 && item.memberId !== null ? { memberId: providerShareIdentifier(item.memberId) } : {}
  };
}
function parsePreview(value) {
  const item = row(value);
  return {
    shareId: providerShareIdentifier(item.shareId),
    providerId: text(item.providerId, 256),
    providerLabel: scrubProviderShareLabel(text(item.providerLabel, 256)),
    deviceName: text(item.deviceName, 256),
    owner: person(item.owner),
    state: oneOf2(item.state, ["unused", "used", "expired"]),
    expiresAt: timestamp(item.expiresAt)
  };
}
function parseReceived(value) {
  const item = row(value);
  return {
    shareId: providerShareIdentifier(item.shareId),
    memberId: providerShareIdentifier(item.memberId),
    providerId: text(item.providerId, 256),
    providerLabel: scrubProviderShareLabel(text(item.providerLabel, 256)),
    hostDeviceId: sharedTaskDeviceId(item.hostDeviceId),
    deviceName: text(item.deviceName, 256),
    owner: person(item.owner),
    status: oneOf2(item.status, ["active", "paused"]),
    hostOnline: bool(item.hostOnline) || item.standbyOnline === true,
    ...typeof item.standbyOnline === "boolean" ? { hostDeviceOnline: bool(item.hostOnline), standbyOnline: item.standbyOnline } : {},
    hostCapable: bool(item.hostCapable) || item.standbyOnline === true
  };
}
function createProviderShareApi(options) {
  async function request(path, method = "GET", body) {
    const scope = options.captureScope();
    if (!scope.isCurrent()) throw new ProviderShareScopeChangedError();
    const value = await options.request(`/api/device-link/provider-shares${path}`, {
      method,
      ...body === void 0 ? {} : { body },
      isCurrent: () => scope.isCurrent()
    });
    if (!scope.isCurrent()) throw new ProviderShareScopeChangedError();
    return row(value);
  }
  const segment = (value) => `/${encodeURIComponent(providerShareIdentifier(value))}`;
  return {
    async listOwned() {
      const value = await request("");
      return listing(value, parseOwned);
    },
    async createLink(input) {
      const value = await request("/links", "POST", {
        providerId: text(input.providerId, 256),
        providerLabel: text(input.providerLabel, 256),
        deviceName: text(input.deviceName, 256),
        identityCard: text(input.identityCard, 8192)
      });
      if (!isProviderShareInvitation(value.invitation)) throw new Error("Invalid provider share invitation");
      return { shareId: providerShareIdentifier(value.shareId), invitation: value.invitation, expiresAt: timestamp(value.expiresAt), ...linkId(value.linkId) };
    },
    async approve(requestId) {
      const value = await request(`/requests${segment(requestId)}/approve`, "POST", {});
      return { shareId: providerShareIdentifier(value.shareId), memberId: providerShareIdentifier(value.memberId) };
    },
    async reject(requestId) {
      await request(`/requests${segment(requestId)}/reject`, "POST", {});
    },
    async setMember(memberId, action) {
      const value = await request(`/members${segment(memberId)}/${action}`, "POST", {});
      return { memberId: providerShareIdentifier(value.memberId), status: oneOf2(value.status, ["active", "paused", "removed"]) };
    },
    async preview(invitation) {
      if (!isProviderShareInvitation(invitation)) throw new Error("Invalid provider share invitation");
      return parsePreview(await request("/preview", "POST", { invitation }));
    },
    async sendRequest(invitation, identityCard) {
      if (!isProviderShareInvitation(invitation)) throw new Error("Invalid provider share invitation");
      const value = await request("/requests", "POST", { invitation, identityCard: text(identityCard, 8192) });
      return parseRequestState(value);
    },
    async getRequest(requestId) {
      return parseRequestState(await request(`/requests${segment(requestId)}`));
    },
    async withdraw(requestId) {
      await request(`/requests${segment(requestId)}/withdraw`, "POST", {});
    },
    async listReceived() {
      const value = await request("/received");
      return listing(value, parseReceived);
    },
    async leave(memberId) {
      await request(`/received${segment(memberId)}/leave`, "POST", {});
    }
  };
}

// ../cindy-source/packages/device-link/src/providerShareInvitation.ts
var PROVIDER_SHARE_LINK_TTL_MS = 5 * 6e4;

// ../cindy-source/packages/device-link/src/relayAccountDirectory.ts
var RELAY_ACCOUNT_JOIN_TTL_MS = 10 * 60 * 1e3;
var RELAY_ACCOUNT_INVITE_WAIT_MS = 45 * 1e3;
var RELAY_ACCOUNT_ACK_WAIT_MS = 12 * 1e3;

// ../cindy-source/packages/device-link/src/pluginPages.ts
var PLUGIN_PAGE_MAX_BUNDLE_BYTES = 64 * 1024 * 1024;
var PLUGIN_PAGE_MAX_MESSAGE_BYTES = 48 * 1024;

// ../cindy-source/packages/device-link/src/pluginOauth.ts
var PLUGIN_OAUTH_TTL_MS = 5 * 6e4;
export {
  DeviceLinkClient,
  PROTOCOL_VERSION,
  PROVIDER_SHARE_RELAY_CAPABILITY,
  REMOTE_AGENT_CHANNEL,
  createProviderShareApi,
  parseRemoteAgentCaps,
  parseRemoteAgentPollResult,
  parseRemoteAgentStreamItem,
  providerShareHostPeer
};
