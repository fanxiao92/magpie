// Generated from makecindy/cindy @ 225e182294b253b109e331b2edfeac017840b7b2. Apache-2.0. See third-party/CINDY-NOTICE.md.

// packages/device-link-protocol/src/sharedTask.ts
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
  const row = value;
  if (row.role === "host" && row.memberId === void 0) return { role: "host" };
  if (row.role === "guest") return { role: "guest", memberId: sharedTaskIdentifier(row.memberId) };
  throw new Error("Invalid sharedTask endpoint");
}
function parseSharedTaskScope(value, withSource = false) {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const row = value;
    const scope = { sharedTaskId: sharedTaskIdentifier(row.sharedTaskId), target: endpoint(row.target) };
    if (withSource) {
      scope.source = endpoint(row.source);
      if (scope.source.role === scope.target.role) return null;
    }
    return scope;
  } catch {
    return null;
  }
}

// packages/device-link-protocol/src/providerShare.ts
var PROVIDER_SHARE_RELAY_CAPABILITY = "provider-share-v1";
function providerShareIdentifier(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)) throw new Error("Invalid providerShare identifier");
  return value;
}
function endpoint2(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid providerShare endpoint");
  const row = value;
  if (row.role === "host" && row.memberId === void 0) return { role: "host" };
  if (row.role === "guest") return { role: "guest", memberId: providerShareIdentifier(row.memberId) };
  throw new Error("Invalid providerShare endpoint");
}
function parseProviderShareScope(value, withSource = false) {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const row = value;
    const scope = { shareId: providerShareIdentifier(row.shareId), target: endpoint2(row.target) };
    if (withSource) {
      scope.source = endpoint2(row.source);
      if (scope.source.role === scope.target.role) return null;
    }
    return scope;
  } catch {
    return null;
  }
}

// packages/device-link-protocol/src/protocol.ts
var PROTOCOL_VERSION = 1;
var DEVICE_SHARE_RELAY_CAPABILITY = "device-share-v1";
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
var CONTROL_KINDS = /* @__PURE__ */ new Set(["link-open", "invoke"]);
var SERVER_CAPABILITY_NOTIFY = "notify";

// packages/device-link/src/namedSharePeer.ts
function namedSharePeer(TAG) {
  function key2(peer) {
    return JSON.stringify([TAG, peer.shareId, peer.role, peer.role === "guest" ? peer.memberId : null, peer.deviceId]).padEnd(129, "~");
  }
  function host(shareId, deviceId) {
    return key2({ shareId: providerShareIdentifier(shareId), role: "host", deviceId: sharedTaskDeviceId(deviceId) });
  }
  function guest(shareId, memberId, deviceId) {
    return key2({ shareId: providerShareIdentifier(shareId), role: "guest", memberId: providerShareIdentifier(memberId), deviceId: sharedTaskDeviceId(deviceId) });
  }
  function parse(value) {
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
      return key2(peer) === value ? peer : null;
    } catch {
      return null;
    }
  }
  function isPeer(value) {
    return parse(value) !== null;
  }
  return { host, guest, parse, isPeer };
}

// packages/device-link/src/deviceSharePeer.ts
var {
  host: deviceShareHostPeer,
  guest: deviceShareGuestPeer,
  parse: parseDeviceSharePeer,
  isPeer: isDeviceSharePeer
} = namedSharePeer("device-share");

// packages/device-link/src/providerSharePeer.ts
var {
  host: providerShareHostPeer,
  guest: providerShareGuestPeer,
  parse: parseProviderSharePeer,
  isPeer: isProviderSharePeer
} = namedSharePeer("provider-share");

// packages/device-link/src/sharedTaskPeer.ts
function key(peer) {
  return JSON.stringify([peer.sharedTaskId, peer.role, peer.role === "guest" ? peer.memberId : null, peer.deviceId]).padEnd(129, "~");
}
function sharedTaskHostPeer(sharedTaskId, deviceId) {
  return key({ sharedTaskId: sharedTaskIdentifier(sharedTaskId), role: "host", deviceId: sharedTaskDeviceId(deviceId) });
}
function sharedTaskGuestPeer(sharedTaskId, memberId, deviceId) {
  return key({ sharedTaskId: sharedTaskIdentifier(sharedTaskId), role: "guest", memberId: sharedTaskIdentifier(memberId), deviceId: sharedTaskDeviceId(deviceId) });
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
    return key(peer) === value ? peer : null;
  } catch {
    return null;
  }
}
function isSharedTaskPeer(value) {
  return parseSharedTaskPeer(value) !== null;
}

// packages/device-link/src/protocol.ts
function isScopedPeer(value) {
  return isSharedTaskPeer(value) || isProviderSharePeer(value) || isDeviceSharePeer(value);
}
var DeviceLinkError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "DeviceLinkError";
  }
  inFlight;
  expiredBeforeDelivery;
  awaitingPeerAckMs;
  sharedFailure;
};
var DeviceLinkUnsentInvokeError = class extends DeviceLinkError {
  constructor() {
    super("BACKPRESSURE", "unsent invoke yielded to an available route");
    this.inFlight = false;
  }
};

// packages/device-link/src/sessionDeletion.ts
var SESSION_DELETE_STATUS_CHANNEL = "local-db:sessions:delete-status:v1";

// packages/device-link/src/attachmentOssRef.ts
var ATTACH_OSS_SCHEME = "cindy-oss-attach";
var LEGACY_ATTACH_OSS_SCHEME = "xdt-oss-attach";
var ATTACH_OSS_PREFIX = `${ATTACH_OSS_SCHEME}://m/`;
var LEGACY_ATTACH_OSS_PREFIX = `${LEGACY_ATTACH_OSS_SCHEME}://m/`;

// packages/device-link/src/peerAttachment.ts
var OSS_ATTACHMENT_MAX_BYTES = 2 * 1024 ** 3;

// packages/device-link/src/composerDraft.ts
var COMPOSER_DRAFT_GET_CHANNEL = "maker:composer-draft:get";
var COMPOSER_DRAFT_LIST_CHANNEL = "maker:composer-draft:list";
var COMPOSER_DRAFT_MUTATE_CHANNEL = "maker:composer-draft:mutate";
var COMPOSER_DRAFT_CHANGED_CHANNEL = "maker:composer-draft:changed";
var COMPOSER_DRAFT_MAX_TEXT_BYTES = 512 * 1024;
var COMPOSER_DRAFT_MAX_ANNOTATION_BYTES = 512 * 1024;
var COMPOSER_DRAFT_MAX_BROWSER_COMMENTS_BYTES = 512 * 1024;
var COMPOSER_DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1e3;
var COMPOSER_DRAFT_ATTACHMENT_PREUPLOAD_MAX_BYTES = 20 * 1024 * 1024;
var COMPOSER_DRAFT_MUTATE_TIMEOUT_MS = 3e4;
var COMPOSER_DRAFT_UNSUPPORTED_PEER_TTL_MS = 15 * 6e4;

// packages/device-link/src/filePeerRuntime.ts
var RPC_BODY_MAX_BYTES = 1024 * 1024;

// packages/device-link/src/filePeer.ts
var FILE_PEER_CHANNEL = "device-link:file-peer";
var FILE_PEER_START_BYTES = 128 * 1024;
var FILE_PEER_RANGE_BYTES = 1024 * 1024;
var FILE_PEER_CHUNK_BYTES = 16 * 1024;
var FILE_PEER_MAX_BYTES = 2 * 1024 * 1024 * 1024;
var FILE_PEER_IDLE_MS = 5 * 6e4;
var FILE_PEER_WRITE_BATCH_BYTES = 256 * 1024;
function isMediaPlaybackRead(payload) {
  if (payload.channel !== "device-link:media:fetch" || !Array.isArray(payload.args)) return false;
  const request = payload.args[0];
  return request?.prepareOnly === true && request.metadataOnly === true && request.playbackRange != null && !request.thumbnail && request.fileExport === void 0;
}
function isFilePeerStreamRead(payload) {
  const request = Array.isArray(payload.args) ? payload.args[0] : void 0;
  return isMediaPlaybackRead(payload) || payload.channel === FILE_PEER_CHANNEL && request?.action === "stream-read";
}
function isFilePeerStreamTransfer(payload) {
  const request = Array.isArray(payload.args) ? payload.args[0] : void 0;
  return isMediaPlaybackRead(payload) || payload.channel === FILE_PEER_CHANNEL && (request?.action === "stream-read" || request?.action === "stream-rpc");
}
var FILE_PEER_STREAM_RPC_MAX_TIMEOUT_MS = 60 * 6e4;
var STREAM_RPC_MAX_PAYLOAD = 4 * 1024 * 1024;
var STREAM_RPC_MAX_BODY_BASE64 = Math.ceil(RPC_BODY_MAX_BYTES / 3) * 4;

// packages/device-link/src/machineStatus.ts
var MACHINE_STATUS_CHANNEL = "maker:machine:status";

// packages/device-link/src/agentNetSwitch.ts
var AGENT_NET_SWITCH_CHANNEL = "device-link:agent-net-switch:v1";
var AGENT_NET_SWITCH_TIMEOUT_MS = 15e3;

// packages/device-link/src/sshAccess.ts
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
      },
      {
        input: { version: 1, enabled: true, blocked: null, authorized: true, revision: 11, endpoint: ENDPOINT, transports: ["quic", "tunnel", "tunnel"] },
        expected: { version: 1, enabled: true, blocked: null, authorized: true, revision: 11, endpoint: ENDPOINT, transports: ["tunnel"] }
      },
      {
        input: { version: 1, enabled: true, blocked: null, authorized: true, revision: 12, endpoint: ENDPOINT, transports: "tunnel" },
        expected: { version: 1, enabled: true, blocked: null, authorized: true, revision: 12, endpoint: ENDPOINT }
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

// packages/device-link/src/sshTunnel.ts
var SSH_TUNNEL_CHANNEL = "device-link:ssh-tunnel:v1";
var SSH_TUNNEL_MAX_CHUNK_BYTES = 32 * 1024;
var SSH_TUNNEL_READ_WAIT_MS = 1e4;
var MAX_CHUNK_CHARS = Math.ceil(SSH_TUNNEL_MAX_CHUNK_BYTES / 3) * 4;
var record = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : null;
function requestAction(channel2, args) {
  if (channel2 !== SSH_TUNNEL_CHANNEL) return void 0;
  return record(args?.[0])?.action;
}
function isSshTunnelReadInvoke(channel2, args) {
  return requestAction(channel2, args) === "read";
}
function isSshTunnelUnscheduledInvoke(channel2, args) {
  const action = requestAction(channel2, args);
  return action === "read" || action === "close";
}
function sshTunnelInvokeHoldMs(channel2, args) {
  return isSshTunnelReadInvoke(channel2, args) ? SSH_TUNNEL_READ_WAIT_MS : 0;
}
var ID = "tunnel_0123456789abcdef";
var FULL_CHUNK = "A".repeat(MAX_CHUNK_CHARS - 4) + "AAA=";
var SSH_TUNNEL_EXAMPLES = {
  request: {
    valid: [
      { input: { action: "open", tunnelId: ID }, expected: { action: "open", tunnelId: ID } },
      { input: { action: "open", tunnelId: ID, future: 1 }, expected: { action: "open", tunnelId: ID } },
      { input: { action: "write", tunnelId: ID, seq: 0, data: "U1NILTIuMC0=" }, expected: { action: "write", tunnelId: ID, seq: 0, data: "U1NILTIuMC0=" } },
      { input: { action: "write", tunnelId: ID, seq: 7, data: "AA==" }, expected: { action: "write", tunnelId: ID, seq: 7, data: "AA==" } },
      { input: { action: "read", tunnelId: ID, offset: 0 }, expected: { action: "read", tunnelId: ID, offset: 0 } },
      { input: { action: "read", tunnelId: ID, offset: 65536 }, expected: { action: "read", tunnelId: ID, offset: 65536 } },
      { input: { action: "close", tunnelId: ID }, expected: { action: "close", tunnelId: ID } }
    ],
    invalid: [
      null,
      [],
      { action: "open" },
      { action: "open", tunnelId: "short" },
      { action: "open", tunnelId: `${ID}/../x` },
      { action: "connect", tunnelId: ID, host: "10.0.0.5", port: 22 },
      { action: "write", tunnelId: ID, seq: 0, data: "" },
      { action: "write", tunnelId: ID, seq: -1, data: "AA==" },
      { action: "write", tunnelId: ID, seq: 1.5, data: "AA==" },
      { action: "write", tunnelId: ID, seq: 0, data: "AA=" },
      { action: "write", tunnelId: ID, seq: 0, data: "A\nA=" },
      { action: "write", tunnelId: ID, seq: 0, data: `${FULL_CHUNK}AAAA` },
      { action: "write", tunnelId: ID, seq: 0 },
      { action: "read", tunnelId: ID },
      { action: "read", tunnelId: ID, offset: "0" }
    ]
  },
  readReply: {
    valid: [
      { offset: 0, input: { offset: 0, data: "", eof: false }, expected: { offset: 0, data: "", eof: false } },
      { offset: 9, input: { offset: 9, data: FULL_CHUNK, eof: true, extra: 1 }, expected: { offset: 9, data: FULL_CHUNK, eof: true } }
    ],
    invalid: [
      { offset: 0, input: null },
      { offset: 0, input: { offset: 4, data: "", eof: false } },
      { offset: 0, input: { offset: 0, data: "", eof: "no" } },
      { offset: 0, input: { offset: 0, data: `${FULL_CHUNK}AAAA`, eof: false } }
    ]
  }
};

// packages/device-link/src/webTunnel.ts
var WEB_TUNNEL_CHANNEL = "device-link:web-tunnel:v1";
var WEB_TUNNEL_MAX_CHUNK_BYTES = 32 * 1024;
var WEB_TUNNEL_READ_WAIT_MS = 1e4;
var WEB_TUNNEL_IDLE_MS = 30 * 6e4;
var record2 = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : null;
function requestAction2(channel2, args) {
  return channel2 === WEB_TUNNEL_CHANNEL ? record2(args?.[0])?.action : void 0;
}
function isWebTunnelReadInvoke(channel2, args) {
  return requestAction2(channel2, args) === "read";
}
function isWebTunnelTeardownInvoke(channel2, args) {
  const action = requestAction2(channel2, args);
  return action === "close" || action === "release";
}
function webTunnelInvokeHoldMs(channel2, args) {
  return isWebTunnelReadInvoke(channel2, args) ? WEB_TUNNEL_READ_WAIT_MS : 0;
}

// packages/device-link/src/pluginPreview.ts
var PLUGIN_PREVIEW_OPEN_CHANNEL = "ghosts:remote-preview-open";

// packages/device-link/src/peerAppUpdate.ts
var PEER_APP_UPDATE_CHANNEL = "device-link:peer-app-update:v1";
var PEER_APP_UPDATE_TIMEOUT_MS = 2e4;

// packages/device-link/src/deviceRemoteSettings.ts
var DEVICE_REMOTE_SETTINGS_CHANNEL = "device-link:remote-settings:v1";
var DEVICE_REMOTE_SETTINGS_TIMEOUT_MS = 3e4;

// packages/device-link/src/wol.ts
var WOL_WAKE_CHANNEL = "device-link:wol:wake:v1";
var WOL_WAKE_TIMEOUT_MS = 15e3;
var WOL_PEER_VERDICT_TTL_MS = 15 * 6e4;

// packages/device-link/src/voiceCall.ts
var DL_VOICE_CALL_CHANNEL = "device-link:voice:call";
var DL_VOICE_CALL_EVENT_CHANNEL = "device-link:voice:call:event";

// packages/device-link/src/remoteTerminal.ts
var DL_REMOTE_TERMINAL_CHANNEL = "device-link:remote-terminal:v1";
var DL_REMOTE_TERMINAL_EVENT_CHANNEL = "device-link:remote-terminal:event";
var REMOTE_TERMINAL_MAX_INPUT_BYTES = 16 * 1024;
var REMOTE_TERMINAL_MAX_PUSH_BYTES = 8 * 1024;
var REMOTE_TERMINAL_PENDING_MAX_BYTES = 32 * 1024;
var REMOTE_TERMINAL_RING_MAX_BYTES = 128 * 1024;
var REMOTE_TERMINAL_IDLE_TIMEOUT_MS = 10 * 6e4;

// packages/device-link/src/providerGroup.ts
var PROVIDER_GROUP_REMOTE_CHANNEL = "provider-group:remote";
var PROVIDER_GROUP_CHANGED_CHANNEL = "provider-group:changed";

// packages/device-link/src/remoteAgent.ts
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
function isRemoteAgentUploadChunk(payload) {
  const request = Array.isArray(payload.args) ? payload.args[0] : void 0;
  return payload.channel === REMOTE_AGENT_CHANNEL && request?.op === "upload";
}
var REMOTE_AGENT_READ_WAIT_MS = 1e4;
var REMOTE_NATIVE_DECISION_MAX_STATE_BYTES = 768 * 1024;
var REMOTE_AGENT_MAX_PUSH_CHARS = 3 * 1024 * 1024;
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

// packages/device-link/src/orcaRemoteWorker.ts
var ORCA_REMOTE_WORKER_CAPS_CHANNEL = "maker:orca:remote-worker:caps";
var ORCA_REMOTE_WORKER_MODELS_CHANNEL = "maker:orca:remote-worker:models";
var ORCA_REMOTE_WORKER_OPEN_CHANNEL = "maker:orca:remote-worker:open";
var ORCA_REMOTE_WORKER_WORKTREE_CHANNEL = "maker:orca:remote-worker:worktree:v1";
var ORCA_REMOTE_WORKER_ARCHIVE_CHANNEL = "maker:orca:remote-worker:archive";
var ORCA_REMOTE_WORKER_RELEASE_CHANNEL = "maker:orca:remote-worker:release";
var ORCA_REMOTE_WORKER_BRIDGE_CHANNEL = "maker:orca:remote-worker:bridge";
var ORCA_EXECUTION_DEVICES_CHANNEL = "maker:orca:execution-devices";
var ORCA_REMOTE_WORKER_OPEN_TIMEOUT_MS = 6e4;
function isOrcaRemoteWorkerWorktreeStatus(raw) {
  return isRecord(raw) && raw.action === "status";
}
function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// packages/device-link/src/taskMigration.ts
var TASK_MIGRATION_CHANNEL = "maker:task-copy";
var TASK_MIGRATION_ESTIMATE_TIMEOUT_MS = 3 * 6e4;
var TASK_MIGRATION_RECEIVE_TIMEOUT_MS = 30 * 6e4;

// packages/device-link/src/setupSnapshot.ts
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

// packages/device-link/src/setupTransfer.ts
var SETUP_TRANSFER_CHANNEL = "maker:setup-transfer";
var SETUP_TRANSFER_SKILL_CHUNK_BYTES = 700 * 1024;
var SETUP_TRANSFER_SKILL_MAX_BYTES = 10 * 1024 * 1024;
var SETUP_TRANSFER_TIMEOUT_MS = 5 * 6e4;
var SETUP_TRANSFER_CONFIRM_MS = 2 * 6e4;
var MAX_SKILL_CHUNK_BASE64_LEN = Math.ceil(SETUP_TRANSFER_SKILL_CHUNK_BYTES / 3) * 4;

// packages/device-link/src/companionCloud.ts
var COMPANION_CLOUD_CAPS_CHANNEL = "maker:companion-cloud:caps";
var COMPANION_CLOUD_LEGACY_SKILL_MAX_BODY_BYTES = 64 * 1024;
var COMPANION_LIVE_CHANNEL = "maker:companion-live:read";
var COMPANION_CLOUD_TARGETS_CHANNEL = "maker:companion-cloud:targets";
var COMPANION_CLOUD_HAND_OVER_CHANNEL = "maker:companion-cloud:hand-over";
var COMPANION_CLOUD_HAND_OVER_TIMEOUT_MS = 7 * 6e4;
var COMPANION_CLOUD_FLUSH_CHANNEL = "maker:companion-cloud:flush";

// packages/device-link/src/remoteResources.ts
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

// packages/device-link/src/topics.ts
var FILE_BROWSER_EVENT_CHANNEL = "maker:file-browser:event";
var RECENT_WORKDIRS_CHANGED_CHANNEL = "local-db:recent-workdirs:changed";
var PR_STATUS_CHANGED_CHANNEL = "git-context:pr-status-changed";
var PR_REFS_CHANGED_CHANNEL = "git-context:pr-refs-changed";
var TASK_ACTIVITY_SNAPSHOT = "agent-island:task-activity";
var SESSION_ACTIVITY_CHANNEL = "local-db:sessions:activity";
var SESSION_SYNC_CHANNEL = "maker:session-sync";
var MAKER_EVENT_BATCH_CHANNEL = "maker:event:batch";
var PLUGIN_ENGINES_CHANGED_CHANNEL = "maker:plugin-engines:changed";
var CONTROLLED_PLUGIN_ENGINES_CHANGED_CHANNEL = "maker:controlled-plugin-engines:changed";

// packages/device-link/src/remoteDesktopIce.ts
var REMOTE_DESKTOP_ICE_CONFIG_TIMEOUT_MS = 8e3;
var REMOTE_DESKTOP_OFFER_BUDGET = {
  captureReadyMs: 1e4,
  platformStatusMs: 8e3,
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
  autoDirectConnectMs: 6e3,
  legacyGatherMs: 5e3,
  stableMs: 3e4,
  retryMs: [1e3, 3e3, 8e3]
};

// packages/device-link/src/aiVirtualDisplay.ts
var AI_VIRTUAL_DISPLAY_CHANNEL = "device-link:ai-virtual-display:v1";
var AI_VIRTUAL_DISPLAY_TIMEOUT_MS = 15e3;

// packages/device-link/src/remotePluginCall.ts
var REMOTE_PLUGIN_CATALOG_CHANNEL = "device-link:remote-plugin:catalog:v1";
var REMOTE_PLUGIN_RECEIPT_CHANNEL = "device-link:remote-plugin:receipt:v1";
var REMOTE_PLUGIN_CALL_INVOKE_CHANNEL = "maker:remote-plugin:v1";

// packages/device-link/src/allowlist.ts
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
var CREATE_SESSION_AND_ENQUEUE_CHANNEL = "maker:session:create-and-enqueue";
var CORE_INVOKE_CHANNELS = [
  "maker:create-session",
  CREATE_SESSION_AND_ENQUEUE_CHANNEL,
  "maker:close-session",
  "maker:abort-session",
  "maker:send",
  "maker:mcp-apps:v1",
  "maker:answer-plugin-call:v1",
  DL_SESSION_HANDOFF_CHANNEL,
  "maker:steer",
  "maker:session:prewarm",
  "maker:list-active",
  "maker:any-session-in-turn",
  "maker:session-in-turn",
  "maker:review:start",
  DL_SESSION_REFERENCE_CAPABILITY_CHANNEL,
  "maker:input:get-projection",
  "maker:input:enqueue",
  "maker:input:compact",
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
  "maker:input:update-content",
  "maker:input:move",
  "maker:input:set-expanded",
  "maker:input:set-interaction-lock",
  "maker:input:set-edit-lock",
  "maker:input:set-hold",
  "maker:input:clear-session",
  "maker:persist-turn-error-deferred",
  "maker:resolve-interaction",
  "maker:get-pending-interactions",
  "maker:set-model",
  "maker:switch-session-agent",
  "maker:get-session-agent-switch-intent",
  "maker:set-effort",
  "maker:set-permission-mode",
  "maker:set-fast-mode",
  "maker:set-thinking-enabled",
  "maker:set-plan-mode",
  "maker:set-context-window-budget",
  "maker:get-context-window-bounds",
  "maker:model-context-limit:get",
  "maker:set-extra-dirs",
  "maker:set-writable-dirs",
  "maker:get-session-tree",
  "maker:navigate-session-tree",
  "maker:set-session-model-pref",
  "model-groups:get",
  "model-groups:resolve",
  "model-groups:commit",
  "model-groups:bind-session",
  "model-groups:unbind-session",
  "model-groups:get-session-binding",
  "model-groups:switch-offer",
  "model-groups:route-note",
  "maker:get-capabilities",
  "maker:list-available-agents",
  "maker:list-plugin-engines",
  "maker:refresh-plugin-engines",
  "maker:get-plugin-engine-usage",
  "maker:get-new-maker-defaults",
  COMPOSER_DRAFT_GET_CHANNEL,
  COMPOSER_DRAFT_LIST_CHANNEL,
  COMPOSER_DRAFT_MUTATE_CHANNEL,
  "maker:model-favorites:get",
  "maker:model-favorites:apply",
  "maker:worker-roles:get",
  "maker:worker-roles:apply",
  "maker:worker-permission-preference",
  "maker:apply-new-maker-draft-pref",
  "maker:apply-new-maker-worktree-pref",
  "maker:get-new-maker-worktree-branch-pref",
  "maker:apply-new-maker-worktree-branch-pref",
  "sidebar-settings:get-project-order",
  "sidebar-settings:apply-project-order",
  "sidebar-settings:get-project-aliases",
  "sidebar-settings:set-project-info",
  "sidebar-settings:list-project-imports",
  "sidebar-settings:cancel-project-import",
  "sidebar-settings:dismiss-project-import",
  "sidebar-settings:get-project-icon-image",
  "sidebar-settings:get-project-auto-icon",
  "maker:provider:list",
  "maker:provider:models-auto-refresh",
  "maker:provider-share:received-catalogs",
  "maker:model-catalog:read",
  "maker:git-safety:get",
  "git-context:get-for-session",
  "git-context:pr-refs:list",
  "git-context:pr-refs:list-all",
  "git-context:pr-refs:manage",
  "git-context:pr-status",
  "git-context:mr-status",
  "git-context:github-read",
  ...REMOTE_RESOURCE_CHANNELS,
  "maker:settings:navigate",
  "local-db:sessions:list",
  "local-db:task-tags:execute",
  "local-db:sessions:get",
  SESSION_DELETE_STATUS_CHANNEL,
  "local-db:sessions:get-many",
  "local-db:conversations:search",
  DL_HISTORY_MESSAGES_CHANNEL,
  DL_HISTORY_QUERY_CHANNEL,
  "local-db:messages:list",
  "local-db:messages:view",
  "local-db:messages:work-details",
  "local-db:messages:view-intent",
  "local-db:messages:around",
  "local-db:messages:around-client-id",
  "local-db:messages:nav-index",
  "local-db:messages:estimatedSessionValue",
  "local-db:recent-workdirs:list",
  "local-db:project-aliases:list",
  "local-db:recent-workdirs:remove",
  "local-db:sessions:patch-meta",
  "local-db:sessions:project-archive",
  "local-db:sessions:discard-unused",
  "local-db:sessions:interrupted-pending",
  "local-db:sessions:ack-interrupted",
  "local-db:messages:dismiss-error",
  "maker:message:delete",
  DL_SUBSCRIBE_CHANNEL,
  DL_UNSUBSCRIBE_CHANNEL,
  DL_MEDIA_FETCH_CHANNEL,
  FILE_PEER_CHANNEL,
  TASK_MIGRATION_CHANNEL,
  SETUP_SNAPSHOT_CHANNEL,
  SETUP_TRANSFER_CHANNEL,
  AGENT_NET_SWITCH_CHANNEL,
  SSH_ACCESS_CHANNEL,
  SSH_TUNNEL_CHANNEL,
  WEB_TUNNEL_CHANNEL,
  PEER_APP_UPDATE_CHANNEL,
  DEVICE_REMOTE_SETTINGS_CHANNEL,
  WOL_WAKE_CHANNEL,
  REMOTE_AGENT_CHANNEL,
  PROVIDER_GROUP_REMOTE_CHANNEL,
  DL_VOICE_TRANSCRIBE_CHANNEL,
  DL_VOICE_CREDENTIAL_SYNC_CHANNEL,
  DL_VOICE_DICTIONARY_LEARNING_CHANNEL,
  DL_VOICE_DICTIONARY_GET_CHANNEL,
  DL_VOICE_DICTIONARY_MUTATE_CHANNEL,
  DL_VOICE_CALL_CHANNEL,
  DL_REMOTE_TERMINAL_CHANNEL
];
var EXTENDED_INVOKE_CHANNELS = [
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
  "maker:schedule:script-capability-status",
  "maker:schedule:webhook-status",
  "maker:schedule:webhook-receiver",
  "maker:schedule:webhook-account",
  "maker:schedule:webhook-release",
  "maker:schedule:webhook-restore",
  "notification:clear-session-attention",
  "notification:mark-session-unread",
  TASK_ACTIVITY_SNAPSHOT,
  "agent-island:completion-action",
  "maker:project-automation:reconcile",
  "maker:project-automation:pending-imports",
  "maker:project-automation:list-consents",
  "maker:project-automation:revoke-consent",
  "maker:project-automation:upsert-schedule",
  "maker:project-automation:remove-schedule",
  "maker:worker:create",
  "maker:worker:project-context",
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
  ORCA_REMOTE_WORKER_CAPS_CHANNEL,
  ORCA_REMOTE_WORKER_BRIDGE_CHANNEL,
  ORCA_REMOTE_WORKER_MODELS_CHANNEL,
  ORCA_REMOTE_WORKER_WORKTREE_CHANNEL,
  ORCA_REMOTE_WORKER_OPEN_CHANNEL,
  ORCA_REMOTE_WORKER_ARCHIVE_CHANNEL,
  ORCA_REMOTE_WORKER_RELEASE_CHANNEL,
  ORCA_EXECUTION_DEVICES_CHANNEL,
  REMOTE_PLUGIN_CALL_INVOKE_CHANNEL,
  MACHINE_STATUS_CHANNEL,
  COMPANION_CLOUD_CAPS_CHANNEL,
  COMPANION_LIVE_CHANNEL,
  COMPANION_CLOUD_TARGETS_CHANNEL,
  COMPANION_CLOUD_HAND_OVER_CHANNEL,
  COMPANION_CLOUD_FLUSH_CHANNEL,
  "maker:rewind:preview",
  "maker:rewind:commit",
  "maker:turn-change-set:apply",
  "maker:fork",
  "maker:side-chat:v1",
  "maker:side-chat:list:v1",
  "maker:fork-strip-encrypted",
  "maker:generate-title",
  "maker:regenerate-title",
  "maker:predict-prompt",
  "maker:get-context-usage",
  "maker:get-workflow-progress",
  "maker:background-task:output-tail",
  "maker:session-background-tasks:list",
  "maker:session-background-activity",
  "maker:agent-task:stop",
  "maker:session-background-tasks:stop",
  "local-db:subagent-runs:list",
  "local-db:subagent-runs:detail",
  "local-db:subagent-runs:transcript",
  "maker:pi-subagent:control",
  "maker:goal:set",
  "maker:goal:clear",
  "maker:goal:get-status",
  "maker:goal:pause",
  "maker:goal:resume",
  "maker:goal:update",
  "maker:agent:status",
  "maker:agent:binary-version",
  "maker:auth:get-state",
  "maker:usage:today",
  "maker:usage:account",
  "maker:usage:codex-rate-limits",
  "maker:subscription-accounts",
  "maker:subscription-pool:quota",
  "maker:usage:codex-rate-limit-reset",
  "maker:usage:codex-reset-auto-use",
  DL_USAGE_WIDGET_SNAPSHOT_CHANNEL,
  "maker:usage:claude-subscription",
  "maker:usage:xai-subscription",
  "maker:usage:zhipu-coding-plan",
  "maker:usage:kimi-coding",
  "maker:usage:opencode-go",
  "maker:claude-session-route:get",
  "maker:usage:model-pricing",
  "maker:usage:device-rows",
  "maker:api-key:present",
  "local-db:bots:list",
  "local-db:bots:get",
  "local-db:bots:dm-thread:list",
  "local-db:bots:dm-thread:ensure",
  "local-db:bots:autonomy:glance",
  "maker:bot-delegations:list",
  "maker:bot-delegation:cancel",
  "maker:bot-direct-message-thread:get",
  "maker:memory:get",
  "maker:memory:get-settings",
  "maker:list-desktop-commands",
  "maker:list-agent-commands",
  "maker:list-agent-skills",
  "maker:list-customizations",
  "maker:scan-at-resources",
  "ghosts:composer-list",
  "maker:plugins:list",
  "maker:plugins:get-state",
  "fs:resolve-path",
  "fs:resolve-path-batch",
  "fs:list-dir",
  "fs:stat-path",
  "fs:mkdir-p",
  "file-browser:remote-op",
  "git-review:remote-op",
  "text-file:read-preview",
  "learn:start",
  "learn:list-runs",
  "learn:get-proposal-diff",
  "learn:apply",
  "learn:discard",
  "learn:cancel",
  "desktop-cmd:run",
  "worktree:detect-cwd",
  "worktree:list-branches",
  "worktree:list-sparse-profiles",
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
  DL_TELEGRAM_STATUS_CHANNEL,
  DL_TELEGRAM_SET_ONLINE_CHANNEL
];
var REMOTE_INVOKE_ALLOWLIST = /* @__PURE__ */ new Set([
  "maker:shared-task",
  "device-link:plugin-oauth:v3",
  "device-link:remote-desktop:v1",
  AI_VIRTUAL_DISPLAY_CHANNEL,
  ...CORE_INVOKE_CHANNELS,
  ...EXTENDED_INVOKE_CHANNELS
]);
var PUSH_FORWARD_ALLOWLIST = /* @__PURE__ */ new Set([
  "maker:bot-delegation:changed",
  "maker:bot-autonomy:changed",
  "maker:bot-direct-message:changed",
  "maker:event",
  "maker:history-view-changed",
  "maker:history-work-patch",
  "maker:agents:changed",
  "maker:model-catalog:changed",
  PROVIDER_GROUP_CHANGED_CHANNEL,
  PLUGIN_ENGINES_CHANGED_CHANNEL,
  CONTROLLED_PLUGIN_ENGINES_CHANGED_CHANNEL,
  REMOTE_RESOURCE_CHANGED_CHANNEL,
  "maker:status-changed",
  "maker:input:projection",
  "maker:interaction-request",
  "maker:interaction-dismissed",
  "maker:auto-permission:fallback",
  "maker:session-credential-switch-applied",
  "maker:session-credential-switch-failed",
  "maker:provider:changed",
  "maker:schedule:event",
  "maker:project-automation:event",
  "maker:orca:worker-changed",
  "maker:goal:status-changed",
  "maker:turn-change-set:updated",
  "usage:message-turn-cost",
  "usage:message-model-mismatch",
  "usage:session-spend-changed",
  "usage:session-tokens-changed",
  "usage:claude-subscription-changed",
  "subscription-accounts:changed",
  "usage:codex-account-changed",
  "usage:codex-provider-account-changed",
  "usage:subscription-provider-account-changed",
  "usage:claude-account-changed",
  "usage:xai-subscription-changed",
  "usage:xai-rate-limit-changed",
  "usage:xai-provider-rate-limit-changed",
  "maker:claude-session-route-changed",
  "local-db:sessions:created",
  "local-db:task-tags:changed",
  "local-db:sessions:patched",
  TASK_ACTIVITY_SNAPSHOT,
  SESSION_ACTIVITY_CHANNEL,
  SESSION_SYNC_CHANNEL,
  "local-db:messages:created",
  "local-db:messages:deleted",
  "local-db:subagent-runs:changed",
  "local-db:session:error-persisted",
  "sidebar-settings:project-order-changed",
  "sidebar-settings:project-imports-changed",
  "local-db:project-aliases:changed",
  RECENT_WORKDIRS_CHANGED_CHANNEL,
  PR_STATUS_CHANGED_CHANNEL,
  PR_REFS_CHANGED_CHANNEL,
  PLUGIN_PREVIEW_OPEN_CHANNEL,
  "maker:new-maker-draft:changed",
  COMPOSER_DRAFT_CHANGED_CHANNEL,
  "maker:model-favorites:changed",
  "maker:new-maker-worktree-branch:changed",
  "maker:session-model-pref:changed",
  "learn:event"
]);
var INVOKE_TIMEOUT_OVERRIDES_MS = {
  "maker:review:start": 9e4,
  "maker:turn-change-set:apply": 9e4,
  [FILE_PEER_CHANNEL]: 3e4,
  [COMPOSER_DRAFT_MUTATE_CHANNEL]: COMPOSER_DRAFT_MUTATE_TIMEOUT_MS,
  "device-link:remote-desktop:v1": REMOTE_DESKTOP_INVOKE_MS,
  [AI_VIRTUAL_DISPLAY_CHANNEL]: AI_VIRTUAL_DISPLAY_TIMEOUT_MS,
  "desktop-cmd:run": 4e4,
  "worktree:create": 3e5,
  "worktree:restore-for-session": 3e5,
  "maker:create-session": 12e4,
  [CREATE_SESSION_AND_ENQUEUE_CHANNEL]: 12e4,
  "maker:session:enable-orca": 12e4,
  "maker:worker:create": 12e4,
  "worktree:sync-branch": 9e4,
  "worktree:discard-precreated": 6e4,
  "worktree:cancel-precreated": 6e4,
  "maker:compact-session": 11 * 6e4,
  "maker:predict-prompt": 45e3,
  "maker:answer-plugin-call:v1": 5 * 6e4 + 3e4,
  "maker:worker:dispatch-ui-assignment": 65e3,
  [DL_SESSION_HANDOFF_CHANNEL]: 65e3,
  [ORCA_REMOTE_WORKER_WORKTREE_CHANNEL]: 18e4,
  [ORCA_REMOTE_WORKER_OPEN_CHANNEL]: ORCA_REMOTE_WORKER_OPEN_TIMEOUT_MS,
  [COMPANION_CLOUD_HAND_OVER_CHANNEL]: COMPANION_CLOUD_HAND_OVER_TIMEOUT_MS,
  [COMPANION_CLOUD_FLUSH_CHANNEL]: COMPANION_CLOUD_HAND_OVER_TIMEOUT_MS,
  [SETUP_SNAPSHOT_CHANNEL]: SETUP_SNAPSHOT_TIMEOUT_MS,
  [SETUP_TRANSFER_CHANNEL]: SETUP_TRANSFER_TIMEOUT_MS,
  [AGENT_NET_SWITCH_CHANNEL]: AGENT_NET_SWITCH_TIMEOUT_MS,
  [PEER_APP_UPDATE_CHANNEL]: PEER_APP_UPDATE_TIMEOUT_MS,
  [DEVICE_REMOTE_SETTINGS_CHANNEL]: DEVICE_REMOTE_SETTINGS_TIMEOUT_MS,
  [WOL_WAKE_CHANNEL]: WOL_WAKE_TIMEOUT_MS,
  "local-db:sessions:list": 12e3,
  "local-db:sessions:get": 12e3,
  [SESSION_DELETE_STATUS_CHANNEL]: 12e3,
  "local-db:sessions:get-many": 12e3
};

// packages/device-link/src/desktopFiles.ts
var DESKTOP_FILE_CHUNK = 48 * 1024;
var DESKTOP_FILE_STREAM_CHUNK = 192 * 1024;
var DESKTOP_FILE_LIMIT = 1024 * 1024 * 1024;
var DESKTOP_FILE_PAGE_CHARS = 48 * 1024;

// packages/device-link/src/remoteClipboard.ts
var CLIPBOARD_CHUNK_CHARS = 64 * 1024;
var CLIPBOARD_MAX_CHARS = 32 * 1024 * 1024;

// packages/device-link/src/remoteDesktop.ts
var REMOTE_DESKTOP_CHANNEL = "device-link:remote-desktop:v1";
var DESKTOP_EXTENDED_KEY_CODES = [
  "CapsLock",
  "ShiftRight",
  "ControlRight",
  "AltRight",
  "MetaRight"
];
var DESKTOP_KEY_CODES = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((key2) => `Key${key2}`),
  ..."0123456789".split("").map((key2) => `Digit${key2}`),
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
  "Slash",
  ...DESKTOP_EXTENDED_KEY_CODES
];
var codes = new Set(DESKTOP_KEY_CODES);

// packages/device-link/src/providerShareCatalog.ts
var PROVIDER_SHARE_GROUP_STATUS_REQUEST = "includeSharedGroupStatus";

// packages/device-link/src/invokePolicy.ts
var BACKGROUND_INVOKE_CHANNELS = /* @__PURE__ */ new Set([
  "maker:provider:list",
  "maker:provider:models-auto-refresh",
  "maker:get-capabilities",
  "maker:list-plugin-engines",
  "maker:model-catalog:read",
  "model-groups:get",
  "model-groups:get-session-binding",
  "model-groups:switch-offer",
  "maker:refresh-plugin-engines",
  "maker:get-plugin-engine-usage",
  "maker:list-available-agents",
  "maker:agent:status",
  "maker:model-context-limit:get",
  "git-context:pr-refs:list",
  "git-context:pr-refs:list-all",
  "git-context:pr-status",
  "git-context:mr-status",
  "maker:remote-resources:manifest",
  "maker:remote-resources:list",
  "maker:schedule:list",
  "maker:schedule:list-sidebar-index-runs",
  "maker:usage:device-rows",
  "maker:usage:zhipu-coding-plan",
  "provider-share:insights:v1",
  "provider-share:agent-net-link:v1",
  "maker:session-background-activity",
  "maker:session-background-tasks:list",
  "maker:predict-prompt",
  "sidebar-settings:get-project-order",
  "sidebar-settings:get-project-auto-icon",
  "sidebar-settings:get-project-icon-image",
  "maker:session:prewarm",
  "ghosts:composer-list",
  SSH_ACCESS_CHANNEL
]);
function isViewPackageBlockRequest(channel2, args) {
  const operation = args?.[1];
  return channel2 === "maker:mcp-apps:v1" && !!operation && typeof operation === "object" && "op" in operation && operation.op === "package-read";
}
function isSubscriptionAccountsRead(args) {
  if (!args || args.length !== 1) return false;
  const request = args[0];
  if (!request || typeof request !== "object" || Array.isArray(request)) return false;
  return request.action === "read";
}
function isBackgroundInvoke(channel2, args) {
  if (BACKGROUND_INVOKE_CHANNELS.has(channel2) || isViewPackageBlockRequest(channel2, args)) return true;
  if (channel2 === "maker:subscription-accounts") return isSubscriptionAccountsRead(args);
  if (channel2 === REMOTE_DESKTOP_CHANNEL) {
    const request2 = args?.[0];
    if (!request2 || typeof request2 !== "object" || Array.isArray(request2)) return false;
    const op = request2.op;
    return op === "screens" || op === "sessions";
  }
  if (channel2 === WOL_WAKE_CHANNEL) {
    const request2 = args?.[0];
    if (!request2 || typeof request2 !== "object" || Array.isArray(request2)) return false;
    const op = request2.op;
    return op === "profile" || op === "probe";
  }
  if (channel2 !== PROVIDER_GROUP_REMOTE_CHANNEL) return false;
  const request = args?.[0];
  if (!request || typeof request !== "object" || Array.isArray(request)) return false;
  const row = request;
  return row.action === "view" && row.display !== void 0 || row.action === "manage-share" && row.command?.action === "quota-account";
}
var INTERACTIVE_INVOKE_CHANNELS = /* @__PURE__ */ new Set([
  "device-link:subscribe",
  "device-link:unsubscribe",
  "maker:create-session",
  CREATE_SESSION_AND_ENQUEUE_CHANNEL,
  "maker:send",
  "maker:abort-session",
  "maker:input:enqueue",
  "maker:input:steer",
  "maker:input:stop",
  "maker:input:resume",
  "maker:input:retry-last-error",
  "maker:input:remove",
  "maker:resolve-interaction",
  "maker:agent-task:stop",
  "local-db:sessions:patch-meta",
  "maker:schedule:mark-run-read"
]);
function isInteractiveInvoke(channel2, args) {
  if (INTERACTIVE_INVOKE_CHANNELS.has(channel2)) return true;
  if (channel2 === DL_VOICE_CALL_CHANNEL) {
    const request2 = args?.[0];
    if (!request2 || typeof request2 !== "object" || Array.isArray(request2)) return false;
    const op2 = request2.op;
    return op2 === "start" || op2 === "play-opening-greeting" || op2 === "audio" || op2 === "finish-utterance" || op2 === "set-muted" || op2 === "interrupt" || op2 === "set-question" || op2 === "ping" || op2 === "end";
  }
  if (channel2 === DL_REMOTE_TERMINAL_CHANNEL) {
    const request2 = args?.[0];
    if (!request2 || typeof request2 !== "object" || Array.isArray(request2)) return false;
    const op2 = request2.op;
    return op2 === "open" || op2 === "write" || op2 === "resize" || op2 === "read" || op2 === "ping" || op2 === "restart" || op2 === "close";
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
function isRemoteAgentBulkInvoke(channel2, args) {
  if (channel2 !== REMOTE_AGENT_CHANNEL) return false;
  const request = args?.[0];
  if (!request || typeof request !== "object" || Array.isArray(request)) return false;
  const { op } = request;
  if (op === "upload") return true;
  return op === "reply" && !isInteractiveInvoke(channel2, args);
}
function isLatestHistoryRead(payload) {
  return payload.channel === "local-db:messages:view" && payload.args?.[1]?.before == null;
}
function resolveInvokePriority(channel2, backgroundHint, args) {
  if (isInteractiveInvoke(channel2, args)) return "interactive";
  return backgroundHint ?? isBackgroundInvoke(channel2, args) ? "background" : "foreground";
}
function isRemoteTextRelease(channel2, request) {
  return channel2 === REMOTE_AGENT_CHANNEL && !!request && typeof request === "object" && !Array.isArray(request) && "op" in request && request.op === "text" && "action" in request && request.action === "release";
}
function bypassInvokeScheduling(payload) {
  if (payload.channel === "device-link:subscribe" || payload.channel === "device-link:unsubscribe") return true;
  if (isSshTunnelUnscheduledInvoke(payload.channel, payload.args)) return true;
  if (isWebTunnelReadInvoke(payload.channel, payload.args) || isWebTunnelTeardownInvoke(payload.channel, payload.args)) return true;
  const request = payload.args?.[0];
  if (isRemoteTextRelease(payload.channel, request)) return true;
  if (payload.channel === DL_VOICE_CALL_CHANNEL && !!request && typeof request === "object" && "op" in request && (request.op === "ping" || request.op === "interrupt" || request.op === "end")) {
    return true;
  }
  if (payload.channel === DL_REMOTE_TERMINAL_CHANNEL && !!request && typeof request === "object" && "op" in request && (request.op === "ping" || request.op === "close")) {
    return true;
  }
  return payload.channel === "device-link:remote-desktop:v1" && !!request && typeof request === "object" && "op" in request && request.op === "heartbeat";
}
var DEVICE_SHARE_EXECUTE_TIMEOUT_MS = 16 * 6e4;
var PROJECT_CLONE_INVOKE_TIMEOUT_MS = 61 * 6e4;
var PEER_RESET_RETRYABLE_READ_CHANNELS = /* @__PURE__ */ new Set([
  REMOTE_RESOURCE_MANIFEST_CHANNEL,
  REMOTE_RESOURCE_LIST_CHANNEL,
  "local-db:project-aliases:list",
  "local-db:sessions:interrupted-pending",
  "sidebar-settings:get-project-aliases",
  "sidebar-settings:get-project-order",
  "sidebar-settings:get-project-icon-image",
  "sidebar-settings:list-project-imports",
  "maker:get-capabilities",
  "maker:list-available-agents",
  "maker:any-session-in-turn",
  "maker:session-in-turn",
  "maker:session-background-activity",
  "maker:session-background-tasks:list",
  "maker:background-task:output-tail",
  "maker:get-workflow-progress",
  "maker:schedule:list",
  "maker:schedule:get",
  "maker:schedule:list-runs",
  "maker:schedule:list-sidebar-index-runs",
  "maker:schedule:list-cost-summaries",
  "maker:schedule:get-runtime-state",
  "maker:schedule:get-inflight-count",
  "maker:schedule:get-unread-count",
  "maker:schedule:list-templates",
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
  "local-db:messages:nav-index",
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
  if (channel2 === DL_HISTORY_QUERY_CHANNEL) return true;
  if (channel2 === "maker:provider:list" || channel2 === "maker:list-plugin-engines") return !args?.length;
  return channel2 === ORCA_REMOTE_WORKER_WORKTREE_CHANNEL && isOrcaRemoteWorkerWorktreeStatus(args?.[0]) || isPeerResetRetryableReadChannel(channel2) || isRemoteAgentReadInvoke(channel2, args) || isSshTunnelReadInvoke(channel2, args) || isWebTunnelReadInvoke(channel2, args);
}
function invokeIntendedHoldMs(channel2, args) {
  return remoteAgentInvokeHoldMs(channel2, args) || sshTunnelInvokeHoldMs(channel2, args) || webTunnelInvokeHoldMs(channel2, args);
}
function isPeerResetRetryableReadChannel(channel2) {
  return PEER_RESET_RETRYABLE_READ_CHANNELS.has(channel2);
}
var COMPLETED_INVOKE_RETRYABLE_READ_CHANNELS = /* @__PURE__ */ new Set([
  "local-db:sessions:list",
  "local-db:sessions:get",
  "local-db:sessions:get-many",
  "local-db:sessions:interrupted-pending",
  "maker:list-active"
]);
function isCompletedInvokeRetryableReadChannel(channel2) {
  return channel2 !== void 0 && COMPLETED_INVOKE_RETRYABLE_READ_CHANNELS.has(channel2);
}
var COALESCIBLE_LISTING_CHANNELS = /* @__PURE__ */ new Set([
  "local-db:sessions:list",
  "maker:get-capabilities",
  "maker:provider:list",
  "maker:git-safety:get",
  "maker:schedule:list-sidebar-index-runs",
  "ghosts:composer-list",
  "maker:model-catalog:read",
  "maker:list-agent-commands",
  "maker:list-agent-skills",
  "maker:list-available-agents",
  "maker:list-plugin-engines",
  "maker:remote-resources:manifest"
]);
var CONTROLLER_COALESCIBLE_LISTING_CHANNELS = /* @__PURE__ */ new Set([
  "local-db:sessions:list",
  "maker:get-capabilities",
  "maker:provider:list",
  "maker:schedule:list-sidebar-index-runs",
  "ghosts:composer-list",
  "maker:model-catalog:read",
  "maker:list-agent-commands",
  "maker:list-agent-skills",
  "maker:list-available-agents",
  "maker:list-plugin-engines",
  "maker:subscription-accounts",
  COMPOSER_DRAFT_GET_CHANNEL,
  "maker:get-pending-interactions",
  "maker:remote-resources:manifest",
  REMOTE_RESOURCE_LIST_CHANNEL
]);
var MAX_LISTING_KEY_CHARS = 4 * 1024;
var SESSION_LIST_DEFAULT_LIMIT = 20;
var SESSION_LIST_MAX_LIMIT = 1e3;
var MAX_COMPOSER_KNOWN_ICONS = 512;
function isPlainRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function isLiveProviderShareProbe(option) {
  return isPlainRecord(option) && (option.liveShareCatalog === true || option[PROVIDER_SHARE_GROUP_STATUS_REQUEST] === true);
}
function serializeListingKey(channel2, value, fresh = false) {
  let serialized;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return null;
  }
  const key2 = `${channel2}\0${serialized}`;
  return key2.length <= MAX_LISTING_KEY_CHARS ? { key: key2, fresh } : null;
}
function normalizeRemoteListingArgsKey(channel2, args, options) {
  const allowed = options?.allowedChannels ?? COALESCIBLE_LISTING_CHANNELS;
  if (!channel2 || !allowed.has(channel2)) return null;
  const rawArgs = args ?? [];
  if (channel2 === "maker:provider:list") {
    if (isLiveProviderShareProbe(rawArgs[0])) return null;
    return serializeListingKey(channel2, rawArgs);
  }
  if (channel2 === "maker:subscription-accounts") {
    if (rawArgs.length !== 1 || !isPlainRecord(rawArgs[0]) || rawArgs[0].action !== "read") return null;
    const entries = [];
    for (const key3 of Object.keys(rawArgs[0]).sort()) {
      const value = rawArgs[0][key3];
      if (value === void 0) continue;
      entries.push([key3, value]);
    }
    return serializeListingKey(channel2, [Object.fromEntries(entries)]);
  }
  if (channel2 === COMPOSER_DRAFT_GET_CHANNEL || channel2 === "maker:get-pending-interactions") {
    if (rawArgs.length !== 1 || typeof rawArgs[0] !== "string" || rawArgs[0].length === 0) return null;
    return serializeListingKey(channel2, [rawArgs[0]]);
  }
  if (channel2 === "maker:model-catalog:read") {
    if (rawArgs.length !== 1 || !isPlainRecord(rawArgs[0])) return null;
    const request = rawArgs[0];
    if (request.op === "locations") {
      if (Object.keys(request).some((key3) => key3 !== "op" && request[key3] !== void 0)) return null;
      return serializeListingKey(channel2, [{ op: "locations" }]);
    }
    if (request.op !== "read" || typeof request.agentDeviceId !== "string" || typeof request.channel !== "string" || !Array.isArray(request.args)) {
      return null;
    }
    if (request.channel === "maker:provider:list" && isLiveProviderShareProbe(request.args[0])) {
      return null;
    }
    const entries = [];
    for (const key3 of Object.keys(request).sort()) {
      const value = request[key3];
      if (value === void 0) continue;
      entries.push([key3, value]);
    }
    return serializeListingKey(channel2, [Object.fromEntries(entries)]);
  }
  if (channel2 === "maker:list-agent-commands") {
    if (rawArgs.length < 1 || rawArgs.length > 2 || typeof rawArgs[0] !== "string") return null;
    const rawOptions2 = rawArgs[1];
    if (rawOptions2 !== void 0 && !isPlainRecord(rawOptions2)) return null;
    const fresh2 = rawOptions2?.forceReload === true;
    const entries = [];
    if (rawOptions2) {
      for (const key3 of Object.keys(rawOptions2).sort()) {
        const value = rawOptions2[key3];
        if (value === void 0) continue;
        if (key3 === "forceReload" && typeof value === "boolean") continue;
        if (key3 === "paletteRefreshId" && typeof value === "string") continue;
        entries.push([key3, value]);
      }
    }
    return serializeListingKey(
      channel2,
      entries.length > 0 ? [rawArgs[0], Object.fromEntries(entries)] : [rawArgs[0]],
      fresh2
    );
  }
  if (channel2 === "maker:list-agent-skills") {
    if (rawArgs.length < 1 || rawArgs.length > 2 || typeof rawArgs[0] !== "string") return null;
    const rawOptions2 = rawArgs[1];
    if (rawOptions2 !== void 0 && !isPlainRecord(rawOptions2)) return null;
    const fresh2 = rawOptions2?.forceReload === true;
    const entries = [];
    if (rawOptions2) {
      for (const key3 of Object.keys(rawOptions2).sort()) {
        const value = rawOptions2[key3];
        if (value === void 0) continue;
        if (key3 === "forceReload" && typeof value === "boolean") continue;
        if (key3 === "paletteRefreshId" && typeof value === "string") continue;
        entries.push([key3, value]);
      }
    }
    return serializeListingKey(
      channel2,
      entries.length > 0 ? [rawArgs[0], Object.fromEntries(entries)] : [rawArgs[0]],
      fresh2
    );
  }
  if (channel2 === "ghosts:composer-list") {
    if (rawArgs.length > 2) return null;
    const rawWorkingDir = rawArgs[0];
    if (rawWorkingDir !== void 0 && typeof rawWorkingDir !== "string") return null;
    const rawOptions2 = rawArgs[1];
    const workingDir = rawWorkingDir ?? null;
    if (rawOptions2 === void 0) {
      return serializeListingKey(channel2, [workingDir]);
    }
    if (!isPlainRecord(rawOptions2) || rawOptions2.iconRefs !== 1) return null;
    if (rawOptions2.omitIcons !== void 0 && typeof rawOptions2.omitIcons !== "boolean") return null;
    if (rawOptions2.knownIcons !== void 0) {
      if (!Array.isArray(rawOptions2.knownIcons) || rawOptions2.knownIcons.length > MAX_COMPOSER_KNOWN_ICONS || !rawOptions2.knownIcons.every((item) => typeof item === "string")) {
        return null;
      }
    }
    const entries = [];
    for (const key3 of Object.keys(rawOptions2).sort()) {
      const value = rawOptions2[key3];
      if (value === void 0) continue;
      if (key3 === "omitIcons" && value === false) continue;
      if (key3 === "knownIcons") {
        const sorted = [...new Set(value)].sort();
        if (sorted.length > 0) entries.push([key3, sorted]);
        continue;
      }
      entries.push([key3, value]);
    }
    return serializeListingKey(channel2, [workingDir, Object.fromEntries(entries)]);
  }
  if (channel2 === "maker:schedule:list-sidebar-index-runs") {
    if (rawArgs.length === 0) {
      return { key: `${channel2}\0[]`, fresh: false };
    }
    const rawOptions2 = rawArgs[0];
    const plainOptions2 = rawOptions2 === void 0 || rawOptions2 === null ? void 0 : isPlainRecord(rawOptions2) ? rawOptions2 : null;
    if (rawArgs.length === 1 && plainOptions2 !== null) {
      const entries = [];
      if (plainOptions2) {
        for (const key3 of Object.keys(plainOptions2).sort()) {
          const value = plainOptions2[key3];
          if (value === void 0) continue;
          if (key3 === "compact" && value === false) continue;
          entries.push([key3, value]);
        }
      }
      return serializeListingKey(channel2, entries.length > 0 ? [Object.fromEntries(entries)] : []);
    }
  }
  if (channel2 !== "local-db:sessions:list") {
    return serializeListingKey(channel2, rawArgs);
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
    for (const key3 of Object.keys(plainOptions).sort()) {
      const value = plainOptions[key3];
      if (value === void 0) continue;
      if (key3 === "fresh" && typeof value === "boolean") continue;
      if (key3 === "includePinned" && typeof value === "boolean") continue;
      if (!options?.preserveWireEncodingFlags && key3 === "tagCatalog" && value === 1) continue;
      extraEntries.push([key3, value]);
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
  const key2 = `${channel2}\0${serialized}`;
  return key2.length <= MAX_LISTING_KEY_CHARS ? { key: key2, fresh } : null;
}

// packages/device-link/src/stallDiagnostics.ts
var PROVIDER_SHARE_INSIGHTS_DIAGNOSTIC_CHANNEL = "provider-share:insights:v1";
function diagnosticChannel(channel2) {
  return channel2 === PROVIDER_SHARE_INSIGHTS_DIAGNOSTIC_CHANNEL || REMOTE_INVOKE_ALLOWLIST.has(channel2) ? channel2 : "unknown";
}
function shortDeviceRef(id) {
  if (!id) return "unknown";
  const split = id.lastIndexOf("-");
  if (split > 0 && split <= 48) {
    const tail = id.slice(split + 1);
    if (/^[a-f\d]{16,}$/i.test(tail)) return id.slice(0, split + 1) + tail.slice(0, 8);
  }
  return id.slice(0, 8);
}
function diagnosticRef(id) {
  id = id && (parseSharedTaskPeer(id)?.deviceId ?? parseProviderSharePeer(id)?.deviceId ?? id);
  return id && /^[a-z\d-]{8,128}$/i.test(id) ? shortDeviceRef(id) : "unknown";
}
function diagnosticRequestRef(id) {
  return id && /^s[a-z0-9]{8,10}-[a-z0-9]{1,8}$/.test(id) ? id.slice(-8) : diagnosticRef(id);
}
function isInteractionDiagnosticChannel(channel2) {
  return channel2 === "local-db:messages:view" || channel2 === "local-db:messages:nav-index" || channel2 === "maker:close-session";
}
var MAX_INTERACTION_GROUPS = 8;
var StallDiagnostics = class {
  constructor(emit) {
    this.emit = emit;
  }
  interactions = /* @__PURE__ */ new Map();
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
  countInteraction(destination, path, channel2, outcome, admissionMs, requestMs) {
    if (!isInteractionDiagnosticChannel(channel2)) return;
    let dst = diagnosticRef(destination);
    if (this.interactions.size >= MAX_INTERACTION_GROUPS && !this.interactions.has(`${dst}:${path}`)) dst = "other";
    const key2 = `${dst}:${path}`;
    let group = this.interactions.get(key2);
    if (!group) {
      group = { dst, path, channels: /* @__PURE__ */ new Map() };
      this.interactions.set(key2, group);
    }
    const counts = group.channels.get(channel2) ?? {
      completed: 0,
      failed: 0,
      timeout: 0,
      slowCompleted: 0,
      maxAdmissionMs: 0,
      maxRequestMs: 0
    };
    counts[outcome]++;
    if (outcome === "completed" && admissionMs + requestMs >= 1e3) counts.slowCompleted++;
    counts.maxAdmissionMs = Math.max(counts.maxAdmissionMs, admissionMs);
    counts.maxRequestMs = Math.max(counts.maxRequestMs, requestMs);
    group.channels.set(channel2, counts);
    this.armFlush();
  }
  countRelayTraffic(channel2, event, count = 1) {
    let counts = this.relayTraffic.get(channel2);
    if (!counts) {
      counts = { firstFrames: 0, replayFrames: 0, beforeWriteTimeouts: 0 };
      this.relayTraffic.set(channel2, counts);
    }
    counts[event] += count;
    this.armFlush();
  }
  record(stage, fields, details) {
    try {
      this.armFlush();
      const key2 = (stage === "execution" || stage === "request") && typeof fields.channel === "string" && isInteractionDiagnosticChannel(fields.channel) ? `${stage}:${fields.channel}:${fields.outcome}` : stage === "admission" ? `${stage}:${fields.reason}` : ["request", "execution", "send", "heartbeat"].includes(stage) ? `${stage}:${fields.outcome}` : stage;
      const count = this.samples.get(key2) ?? 0;
      this.samples.set(key2, count + 1);
      if (count >= 4) {
        this.omitted.set(key2, (this.omitted.get(key2) ?? 0) + 1);
        return;
      }
      const event = ++this.sequence;
      const entries = Object.entries(details ? { ...fields, ...details() } : fields).flatMap(([key3, value]) => JSON.stringify(value ?? null).length > 1200 && value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value).map(([child, v]) => [`${key3}.${child}`, v]) : [[key3, value]]);
      let data = {};
      const pieces = [];
      const write = () => {
        pieces.push(data);
        data = {};
      };
      for (const [key3, value] of entries) {
        if (Object.keys(data).length && JSON.stringify({ ...data, [key3]: value }).length > 1600) write();
        data[key3] = value;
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
    const interactions = [...this.interactions.values()];
    this.interactions.clear();
    for (const { dst, path, channels } of interactions) {
      try {
        this.emit(`device-link diagnostic ${JSON.stringify({
          stage: "interaction-summary",
          instance: this.instance,
          dst,
          path,
          channels: Object.fromEntries(channels)
        })}`);
      } catch {
      }
    }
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

// packages/device-link/src/invokeScheduler.ts
var MAX_ACTIVE = 12;
var MAX_BACKGROUND_ACTIVE = 4;
var MAX_BACKGROUND_PER_CHANNEL = 2;
var BACKGROUND_SLOW_AGE_MS = 1e3;
var BACKGROUND_FAST_EXTRA_ACTIVE = 2;
var FOREGROUND_SLOW_BG_EXTRA_ACTIVE = 1;
var SUSPEND_WAKE_DRIFT_MS = 15e3;
var MAX_BACKGROUND_BULK_ACTIVE = Math.max(1, MAX_BACKGROUND_ACTIVE - 2);
var TASK_READ_RESERVE = 2;
var MAX_FILE_ACTIVE = MAX_ACTIVE - MAX_BACKGROUND_ACTIVE - TASK_READ_RESERVE;
var INTERACTIVE_EXTRA_ACTIVE = 2;
var DETAIL_RESERVE_DELAY_MS = 250;
var MAX_QUEUED = 128;
var MAX_BACKGROUND_QUEUED = 96;
var MAX_BACKGROUND_BULK_QUEUED = 64;
function capacityKey(peerId) {
  return parseSharedTaskPeer(peerId)?.deviceId ?? parseProviderSharePeer(peerId)?.deviceId ?? peerId;
}
var InvokeScheduler = class {
  constructor(isPressured = () => false, observe, now = () => performance.now()) {
    this.isPressured = isPressured;
    this.observe = observe;
    this.now = now;
  }
  peers = /* @__PURE__ */ new Map();
  snapshot(peerId) {
    const peer = this.peers.get(capacityKey(peerId));
    const now = this.now();
    const summarize = (jobs) => {
      const groups = /* @__PURE__ */ new Map();
      for (const job of jobs) {
        const channel2 = diagnosticChannel(job.diagnostic?.channel ?? "unknown");
        const key2 = `${channel2}:${job.priority}:${job.diagnostic?.source ?? "client"}`;
        const age = Math.round(Math.max(0, now - (job.startedAt ?? job.queuedAt)));
        const group = groups.get(key2) ?? { channel: channel2, priority: job.priority, count: 0, oldestMs: -1, request: "unknown", source: job.diagnostic?.source ?? "client" };
        group.count++;
        if (age > group.oldestMs) {
          group.oldestMs = age;
          group.request = diagnosticRef(job.diagnostic?.request);
        }
        groups.set(key2, group);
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
    const snapshot = () => ({
      ...this.snapshot(peer),
      channel: diagnosticChannel(diagnostic?.channel ?? "unknown"),
      request: diagnosticRef(diagnostic?.request),
      source: diagnostic?.source ?? "client",
      waitMs
    });
    try {
      if (typeof this.observe === "function") this.observe(peer, reason, snapshot());
      else this.observe.report(peer, reason, snapshot);
    } catch {
    }
  }
  run(peerId, priority, waitMs, run, diagnostic, cancelWhileQueued, latestTask) {
    if (cancelWhileQueued?.aborted) return Promise.reject(cancelWhileQueued.reason);
    const resolved = typeof priority === "boolean" ? priority ? "background" : "foreground" : priority;
    const background = resolved === "background";
    const backgroundBulk = background && diagnostic?.remoteAgentBulk === true;
    const file = resolved === "foreground" && (diagnostic?.channel === "file-browser:remote-op" || diagnostic?.channel === FILE_PEER_CHANNEL || diagnostic?.playbackRead === true || diagnostic?.remoteAgentBulk === true);
    const foregroundView = resolved === "foreground" && (diagnostic?.source === "mobile" || diagnostic?.source === "renderer");
    const sessionList = background && diagnostic?.channel === "local-db:sessions:list";
    const deviceId = capacityKey(peerId);
    let peer = this.peers.get(deviceId);
    if (!peer) {
      peer = { active: 0, background: 0, backgroundBulk: 0, files: 0, jobs: [], running: /* @__PURE__ */ new Set() };
      this.peers.set(deviceId, peer);
    }
    const state = peer;
    const queueLimit = backgroundBulk ? MAX_BACKGROUND_BULK_QUEUED : background && !sessionList || file ? MAX_BACKGROUND_QUEUED : MAX_QUEUED;
    const capacity = this.admissionCapacity(state, this.now());
    if (state.jobs.length >= queueLimit && !(resolved === "interactive" && state.active < capacity.interactive)) {
      this.report(peerId, "full", diagnostic);
      return Promise.reject(
        new DeviceLinkError(
          "BACKPRESSURE",
          "local remote invoke queue is full"
        )
      );
    }
    return new Promise((resolve, reject) => {
      const queuedWallAt = Date.now();
      const queuedMonoAt = this.now();
      const budget = () => typeof waitMs === "number" ? waitMs : waitMs();
      const elapsedSinceQueue = () => {
        const mono = Math.max(0, this.now() - queuedMonoAt);
        const wall = Math.max(0, Date.now() - queuedWallAt);
        if (wall - mono >= SUSPEND_WAKE_DRIFT_MS) return mono;
        return Math.max(mono, wall);
      };
      const remaining = () => budget() - elapsedSinceQueue();
      let armedWallAt = queuedWallAt;
      let armedMonoAt = queuedMonoAt;
      let armedDelayMs = Math.max(0, budget());
      const crossedSystemSuspend = (includeWall) => {
        const monoElapsed = Math.max(0, this.now() - armedMonoAt);
        const wallElapsed = includeWall ? Math.max(0, Date.now() - armedWallAt) : 0;
        return Math.max(monoElapsed, wallElapsed) - armedDelayMs >= SUSPEND_WAKE_DRIFT_MS;
      };
      const job = {
        file,
        backgroundBulk,
        sessionList,
        channel: diagnostic?.channel,
        latestPage: foregroundView && diagnostic?.latestHistory === true,
        latestTask: foregroundView && diagnostic?.latestHistory ? latestTask : void 0,
        taskDetails: foregroundView && diagnostic?.channel === "local-db:sessions:get",
        peerId,
        priority: resolved,
        diagnostic,
        queuedAt: queuedMonoAt,
        cancel: (error) => {
          cleanup();
          reject(new DeviceLinkError(error.code, error.message));
        },
        start: () => {
          cleanup();
          const suspended = crossedSystemSuspend(false);
          if (suspended || remaining() <= 0) {
            if (!suspended) {
              this.report(peerId, "expired", diagnostic, Math.round(this.now() - job.queuedAt));
            }
            reject(
              new DeviceLinkError(
                "BACKPRESSURE",
                suspended ? "remote invoke expired across system suspend" : "remote invoke expired before dispatch"
              )
            );
            return;
          }
          state.active++;
          job.startedAt = this.now();
          state.running.add(job);
          if (background) state.background++;
          if (backgroundBulk) state.backgroundBulk++;
          if (file) state.files++;
          const waitObserved = job.startedAt - job.queuedAt;
          const wallDelta = Math.max(0, Date.now() - queuedWallAt);
          if (waitObserved >= 1e3 && wallDelta - waitObserved < SUSPEND_WAKE_DRIFT_MS) {
            this.report(peerId, "slow", diagnostic, Math.round(waitObserved));
          }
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
            if (backgroundBulk) state.backgroundBulk--;
            if (file) state.files--;
            this.drain(deviceId, state);
          });
        }
      };
      const expire = () => {
        const suspended = crossedSystemSuspend(true);
        if (!suspended && typeof waitMs !== "number") {
          const left = remaining();
          if (left > 0) {
            armedWallAt = Date.now();
            armedMonoAt = this.now();
            armedDelayMs = Math.ceil(left);
            timer = setTimeout(expire, armedDelayMs);
            return;
          }
        }
        const index = state.jobs.indexOf(job);
        if (index < 0) return;
        if (!suspended) {
          this.report(peerId, "expired", diagnostic, Math.round(this.now() - job.queuedAt));
        }
        state.jobs.splice(index, 1);
        job.cancel(
          new DeviceLinkError(
            "BACKPRESSURE",
            suspended ? "remote invoke expired across system suspend" : "remote invoke expired before dispatch"
          )
        );
        this.drain(deviceId, state);
      };
      let timer = setTimeout(expire, armedDelayMs);
      let detailTimer;
      const cleanup = () => {
        clearTimeout(timer);
        clearTimeout(detailTimer);
        cancelWhileQueued?.removeEventListener("abort", abort);
      };
      const abort = () => {
        const index = state.jobs.indexOf(job);
        if (index < 0) return;
        state.jobs.splice(index, 1);
        cleanup();
        reject(cancelWhileQueued?.reason);
        this.drain(deviceId, state);
      };
      state.jobs.push(job);
      cancelWhileQueued?.addEventListener("abort", abort, { once: true });
      if (cancelWhileQueued?.aborted) abort();
      else this.drain(deviceId, state);
      if (job.taskDetails && state.jobs.includes(job) && remaining() > DETAIL_RESERVE_DELAY_MS) {
        detailTimer = setTimeout(() => {
          job.detailWaitElapsed = true;
          this.drain(deviceId, state);
        }, DETAIL_RESERVE_DELAY_MS);
      }
    });
  }
  hasForegroundBacklog(peerId) {
    const state = this.peers.get(capacityKey(peerId));
    return !!state && (state.jobs.some((job) => job.priority !== "background") || [...state.running].some((job) => job.priority === "interactive"));
  }
  hasQueued(peerId) {
    const state = this.peers.get(capacityKey(peerId));
    return !!state && state.jobs.some((job) => job.peerId === peerId);
  }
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
  clearSlowBgTimer(state) {
    if (state.slowBgTimer !== void 0) {
      clearTimeout(state.slowBgTimer);
      state.slowBgTimer = void 0;
    }
  }
  hasSlowBackground(state, now) {
    return [...state.running].some(
      (job) => job.priority === "background" && now - (job.startedAt ?? job.queuedAt) >= BACKGROUND_SLOW_AGE_MS
    );
  }
  admissionCapacity(state, now) {
    const slowBackgroundExtra = this.hasSlowBackground(state, now) ? FOREGROUND_SLOW_BG_EXTRA_ACTIVE : 0;
    return {
      foreground: MAX_ACTIVE,
      slowBackgroundForeground: MAX_ACTIVE + slowBackgroundExtra,
      latestOrTaskDetail: MAX_ACTIVE + INTERACTIVE_EXTRA_ACTIVE - 1 + slowBackgroundExtra,
      interactive: MAX_ACTIVE + INTERACTIVE_EXTRA_ACTIVE + slowBackgroundExtra,
      slowBackgroundExtra
    };
  }
  scheduleSlowBgWake(deviceId, state, now) {
    this.clearSlowBgTimer(state);
    if (state.background >= MAX_BACKGROUND_ACTIVE + BACKGROUND_FAST_EXTRA_ACTIVE) return;
    if (state.active >= MAX_ACTIVE + INTERACTIVE_EXTRA_ACTIVE + FOREGROUND_SLOW_BG_EXTRA_ACTIVE) return;
    const hasWaitingCandidate = state.jobs.some(
      (job) => job.priority === "foreground" && !job.file && state.active >= MAX_ACTIVE || job.priority === "interactive" && state.active >= MAX_ACTIVE + INTERACTIVE_EXTRA_ACTIVE || job.priority === "background" && !!job.channel && !this.isPressured(job.peerId)
    );
    if (!hasWaitingCandidate) return;
    let earliestRemaining = Number.POSITIVE_INFINITY;
    for (const job of state.running) {
      if (job.priority !== "background") continue;
      const age = now - (job.startedAt ?? job.queuedAt);
      if (age >= BACKGROUND_SLOW_AGE_MS) return;
      earliestRemaining = Math.min(earliestRemaining, BACKGROUND_SLOW_AGE_MS - age);
    }
    if (!Number.isFinite(earliestRemaining) || earliestRemaining <= 0) return;
    state.slowBgTimer = setTimeout(() => {
      state.slowBgTimer = void 0;
      if (this.peers.get(deviceId) === state) this.drain(deviceId, state);
    }, Math.ceil(earliestRemaining));
    state.slowBgTimer.unref?.();
  }
  drain(deviceId, state) {
    while (state.jobs.length) {
      const now = this.now();
      const capacity = this.admissionCapacity(state, now);
      let index = -1;
      if (state.active < capacity.interactive) {
        index = state.jobs.findIndex((job) => job.priority === "interactive");
      }
      if (index < 0 && state.active < capacity.latestOrTaskDetail) {
        const running = [...state.running];
        const pages = running.filter((job) => job.latestPage);
        if (!pages.length) index = state.jobs.findIndex((job) => job.latestPage);
        else if (pages.length === 1 && pages[0].latestTask && state.active <= MAX_ACTIVE + capacity.slowBackgroundExtra) {
          const current = pages[0];
          index = state.jobs.findIndex((job) => job.latestPage && !!job.latestTask && (job.peerId !== current.peerId || job.latestTask !== current.latestTask));
        }
        if (index < 0 && !running.some((job) => job.taskDetails)) {
          index = state.jobs.findIndex((job) => job.detailWaitElapsed);
        }
      }
      if (index < 0 && state.active < capacity.foreground) {
        index = state.jobs.findIndex((job) => job.priority === "foreground" && (!job.file || state.files < MAX_FILE_ACTIVE));
        if (index >= 0) {
          const details = !state.detailPromoted && !state.jobs[index].taskDetails ? state.jobs.findIndex((job) => job.taskDetails) : -1;
          state.detailPromoted = details >= 0 && ![...state.running].some((job) => job.taskDetails);
          if (state.detailPromoted) index = details;
        }
        if (index < 0) {
          const runningBgChannels = /* @__PURE__ */ new Map();
          const slowBgChannels = /* @__PURE__ */ new Set();
          for (const runningJob of state.running) {
            if (runningJob.priority !== "background" || !runningJob.channel) continue;
            runningBgChannels.set(runningJob.channel, (runningBgChannels.get(runningJob.channel) ?? 0) + 1);
            if (now - (runningJob.startedAt ?? runningJob.queuedAt) >= BACKGROUND_SLOW_AGE_MS) {
              slowBgChannels.add(runningJob.channel);
            }
          }
          const canRunBackground = (job) => job.priority === "background" && (!job.backgroundBulk || state.backgroundBulk < MAX_BACKGROUND_BULK_ACTIVE) && state.background < (this.isPressured(job.peerId) ? 1 : MAX_BACKGROUND_ACTIVE);
          index = state.jobs.findIndex((job) => !job.backgroundBulk && canRunBackground(job));
          if (index < 0) index = state.jobs.findIndex(canRunBackground);
          if (index >= 0) {
            if (this.isPressured(state.jobs[index].peerId)) {
              const sessionIndex = !state.sessionListPromoted && !state.jobs[index].sessionList ? state.jobs.findIndex((job) => job.sessionList) : -1;
              state.sessionListPromoted = sessionIndex >= 0 && ![...state.running].some((job) => job.sessionList);
              if (state.sessionListPromoted) index = sessionIndex;
            } else {
              state.sessionListPromoted = false;
              const pickedChannel = state.jobs[index].channel;
              if (pickedChannel && (runningBgChannels.get(pickedChannel) ?? 0) >= MAX_BACKGROUND_PER_CHANNEL) {
                const fairIndex = state.jobs.findIndex(
                  (job) => canRunBackground(job) && (!job.channel || (runningBgChannels.get(job.channel) ?? 0) < MAX_BACKGROUND_PER_CHANNEL)
                );
                if (fairIndex >= 0) index = fairIndex;
              }
            }
          } else {
            index = state.background === MAX_BACKGROUND_ACTIVE && ![...state.running].some((job) => job.sessionList) ? state.jobs.findIndex((job) => job.sessionList && !this.isPressured(job.peerId)) : -1;
            if (index < 0 && state.background < MAX_BACKGROUND_ACTIVE + BACKGROUND_FAST_EXTRA_ACTIVE && state.active < MAX_ACTIVE - TASK_READ_RESERVE && slowBgChannels.size > 0) {
              index = state.jobs.findIndex(
                (job) => job.priority === "background" && (!job.backgroundBulk || state.backgroundBulk < MAX_BACKGROUND_BULK_ACTIVE) && !!job.channel && !this.isPressured(job.peerId) && !slowBgChannels.has(job.channel) && (runningBgChannels.get(job.channel) ?? 0) < MAX_BACKGROUND_PER_CHANNEL
              );
            }
          }
        }
      } else if (index < 0 && state.active < capacity.slowBackgroundForeground && state.background > 0) {
        const hasSlowBg = this.hasSlowBackground(state, now);
        if (hasSlowBg) {
          const hasRunningLatestPage = [...state.running].some((job) => job.latestPage);
          if (!hasRunningLatestPage) {
            index = state.jobs.findIndex(
              (job) => job.priority === "foreground" && !job.file && !job.latestPage && !job.taskDetails
            );
          }
        }
      }
      if (index < 0) break;
      state.jobs.splice(index, 1)[0].start();
    }
    if (!state.active && !state.jobs.length) {
      this.clearSlowBgTimer(state);
      this.peers.delete(deviceId);
    } else {
      this.scheduleSlowBgWake(deviceId, state, this.now());
    }
  }
};

// packages/device-link/src/metadataContinuity.ts
var PROVIDER_METADATA_TRUST_MS = 30 * 6e4;
var CATALOG_SOURCE_PUSH_CHANNELS = /* @__PURE__ */ new Set([
  "maker:provider:changed",
  "maker:agents:changed",
  "maker:model-catalog:changed",
  PROVIDER_GROUP_CHANGED_CHANNEL
]);
var SNAPSHOT_CHARACTER_BUDGET = 8 * 1024 * 1024;

// packages/device-link/src/listingReadCoalescer.ts
var MAX_FLIGHT_SLOTS = 256;
var MAX_QUEUED_WAITERS = 128;
var SUBSCRIPTION_ACCOUNTS_CHANNEL = "maker:subscription-accounts";
var SUBSCRIPTION_ACCOUNTS_CHANGED_CHANNEL = "subscription-accounts:changed";
var PENDING_INTERACTIONS_CHANNEL = "maker:get-pending-interactions";
var INTERACTION_INVALIDATION_PUSH_CHANNELS = /* @__PURE__ */ new Set([
  "maker:interaction-request",
  "maker:interaction-dismissed"
]);
var INTERACTION_INVALIDATION_INVOKE_CHANNELS = /* @__PURE__ */ new Set([
  "maker:resolve-interaction",
  "maker:send",
  "maker:abort-session",
  "maker:input:enqueue",
  "maker:input:steer",
  "maker:input:stop"
]);
var CATALOG_INVALIDATION_PUSH_CHANNELS = /* @__PURE__ */ new Set([
  ...CATALOG_SOURCE_PUSH_CHANNELS,
  PLUGIN_ENGINES_CHANGED_CHANNEL,
  CONTROLLED_PLUGIN_ENGINES_CHANGED_CHANNEL,
  SUBSCRIPTION_ACCOUNTS_CHANGED_CHANNEL
]);
var CATALOG_LISTING_CHANNELS = /* @__PURE__ */ new Set([
  "maker:provider:list",
  "maker:get-capabilities",
  "maker:model-catalog:read",
  "maker:list-available-agents",
  "maker:list-plugin-engines",
  "maker:list-agent-commands",
  "maker:list-agent-skills",
  SUBSCRIPTION_ACCOUNTS_CHANNEL
]);
var DRAFT_LISTING_CHANNELS = /* @__PURE__ */ new Set([
  COMPOSER_DRAFT_GET_CHANNEL
]);
var INTERACTION_LISTING_CHANNELS = /* @__PURE__ */ new Set([
  PENDING_INTERACTIONS_CHANNEL
]);
var RESOURCE_LISTING_CHANNELS = /* @__PURE__ */ new Set([
  "ghosts:composer-list",
  "maker:remote-resources:manifest",
  REMOTE_RESOURCE_LIST_CHANNEL,
  "maker:list-agent-commands",
  "maker:list-agent-skills"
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
function cloneFlightFailureForWaiter(error, waiterTimeoutMs) {
  if (error instanceof DeviceLinkUnsentInvokeError) {
    return new DeviceLinkUnsentInvokeError();
  }
  if (error instanceof DeviceLinkError) {
    return Object.assign(new DeviceLinkError(error.code, error.message), {
      ...error.inFlight !== void 0 ? { inFlight: error.inFlight } : {},
      ...error.awaitingPeerAckMs !== void 0 && error.awaitingPeerAckMs >= waiterTimeoutMs ? { awaitingPeerAckMs: error.awaitingPeerAckMs, sharedFailure: error.sharedFailure ?? error } : {}
    });
  }
  return error;
}
function mergeFreshRead(flight, incoming) {
  flight.requireFresh = true;
  const payload = flight.basePayload;
  if (payload.channel !== "maker:list-agent-skills" && payload.channel !== "maker:list-agent-commands") return;
  const options = payload.args[1];
  const next = incoming.args[1];
  if (!options?.paletteRefreshId || options.paletteRefreshId === next?.paletteRefreshId) return;
  const merged = { ...options };
  delete merged.paletteRefreshId;
  flight.basePayload = { ...payload, args: [payload.args[0], merged] };
}
function ensureFreshListingPayload(payload, requireFresh) {
  if (!requireFresh) return payload;
  if (payload.channel === "local-db:sessions:list") {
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
  if (payload.channel === "maker:list-agent-skills" || payload.channel === "maker:list-agent-commands") {
    const rawArgs = payload.args ? [...payload.args] : [];
    if (rawArgs.length < 1) return payload;
    const opts = rawArgs[1];
    if (opts && typeof opts === "object" && !Array.isArray(opts)) {
      if (opts.forceReload === true) return payload;
      rawArgs[1] = { ...opts, forceReload: true };
    } else if (opts === void 0 || opts === null) {
      rawArgs[1] = { forceReload: true };
    } else {
      return payload;
    }
    return { ...payload, args: rawArgs };
  }
  return payload;
}
var RemoteListingReadCoalescer = class {
  constructor(now = () => globalThis.performance?.now?.() ?? Date.now()) {
    this.now = now;
  }
  slots = /* @__PURE__ */ new Map();
  peerCatalogEpochs = /* @__PURE__ */ new Map();
  peerResourceEpochs = /* @__PURE__ */ new Map();
  peerDraftEpochs = /* @__PURE__ */ new Map();
  peerInteractionEpochs = /* @__PURE__ */ new Map();
  run(scopeKey, dst, payload, priority, effectiveTimeoutMs, options, scheduleAndExecute, runWire) {
    if (options?.noResultCache || options?.onRequestWritten || priority === "interactive" || isScopedPeer(dst)) return null;
    const normalized = normalizeRemoteListingArgsKey(payload.channel, payload.args, {
      allowedChannels: CONTROLLER_COALESCIBLE_LISTING_CHANNELS
    });
    if (!normalized) return null;
    const rerouteMode = typeof options?.canRerouteBeforeWrite === "function" ? "reroute" : "direct";
    const catalogEpoch = CATALOG_LISTING_CHANNELS.has(payload.channel) ? this.peerCatalogEpochs.get(dst) ?? 0 : 0;
    const resourceEpoch = RESOURCE_LISTING_CHANNELS.has(payload.channel) ? this.peerResourceEpochs.get(dst) ?? 0 : 0;
    const draftEpoch = DRAFT_LISTING_CHANNELS.has(payload.channel) ? this.peerDraftEpochs.get(dst) ?? 0 : 0;
    const interactionEpoch = INTERACTION_LISTING_CHANNELS.has(payload.channel) ? this.peerInteractionEpochs.get(dst) ?? 0 : 0;
    const epochKey = draftEpoch ? `d:${draftEpoch}` : interactionEpoch ? `i:${interactionEpoch}` : resourceEpoch ? `${catalogEpoch}:${resourceEpoch}` : `${catalogEpoch}`;
    const baseKey = `${scopeKey}\0${dst}\0${rerouteMode}\0${epochKey}\0${normalized.key}`;
    const fgKey = `${baseKey}\0foreground`;
    const bgKey = `${baseKey}\0background`;
    const bgDispatchedSlot = priority !== "background" && !normalized.fresh ? (() => {
      const candidate = this.slots.get(bgKey);
      return candidate && !candidate.active.settled && candidate.active.dispatched && !candidate.followUp ? candidate : void 0;
    })() : void 0;
    const existingSlot = priority === "background" ? this.slots.get(fgKey) ?? this.slots.get(bgKey) : this.slots.get(fgKey) ?? bgDispatchedSlot;
    if (existingSlot && !existingSlot.active.settled) {
      if (!existingSlot.active.dispatched) {
        if (existingSlot.active.waiters.length >= MAX_QUEUED_WAITERS) return null;
        if (normalized.fresh) mergeFreshRead(existingSlot.active, payload);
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
        mergeFreshRead(existingSlot.followUp, payload);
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
  onInvokeSettled(dst, channel2, args) {
    if (channel2 === REMOTE_RESOURCE_INVOKE_CHANNEL) {
      this.bumpPeerEpoch(dst, this.peerResourceEpochs, RESOURCE_LISTING_CHANNELS);
    }
    if (channel2 === COMPOSER_DRAFT_MUTATE_CHANNEL) {
      this.bumpPeerEpoch(dst, this.peerDraftEpochs, DRAFT_LISTING_CHANNELS);
    }
    if (INTERACTION_INVALIDATION_INVOKE_CHANNELS.has(channel2)) {
      this.bumpPeerEpoch(dst, this.peerInteractionEpochs, INTERACTION_LISTING_CHANNELS);
    }
    if (channel2 === SUBSCRIPTION_ACCOUNTS_CHANNEL && !isSubscriptionAccountsRead(args)) {
      this.bumpPeerEpoch(dst, this.peerCatalogEpochs, CATALOG_LISTING_CHANNELS);
    }
  }
  onSourcePush(dst, pushChannel) {
    if (CATALOG_INVALIDATION_PUSH_CHANNELS.has(pushChannel)) {
      this.bumpPeerEpoch(dst, this.peerCatalogEpochs, CATALOG_LISTING_CHANNELS);
    }
    if (pushChannel === REMOTE_RESOURCE_CHANGED_CHANNEL) {
      this.bumpPeerEpoch(dst, this.peerResourceEpochs, RESOURCE_LISTING_CHANNELS);
    }
    if (pushChannel === COMPOSER_DRAFT_CHANGED_CHANNEL) {
      this.bumpPeerEpoch(dst, this.peerDraftEpochs, DRAFT_LISTING_CHANNELS);
    }
    if (INTERACTION_INVALIDATION_PUSH_CHANNELS.has(pushChannel)) {
      this.bumpPeerEpoch(dst, this.peerInteractionEpochs, INTERACTION_LISTING_CHANNELS);
    }
  }
  bumpPeerEpoch(dst, epochs, channels) {
    let hasActiveSlot = false;
    for (const slot of this.slots.values()) {
      if (slot.dst === dst && channels.has(slot.active.basePayload.channel)) {
        hasActiveSlot = true;
        break;
      }
    }
    if (!hasActiveSlot) return;
    const nextEpoch = (epochs.get(dst) ?? 0) + 1;
    epochs.delete(dst);
    epochs.set(dst, nextEpoch);
    if (epochs.size > MAX_FLIGHT_SLOTS) {
      const oldest = epochs.keys().next().value;
      if (oldest !== void 0) epochs.delete(oldest);
    }
  }
  cancelPeer(dst, error) {
    let hasRemainingCatalogSlot = false;
    let hasRemainingResourceSlot = false;
    let hasRemainingDraftSlot = false;
    let hasRemainingInteractionSlot = false;
    for (const [key2, slot] of this.slots) {
      if (slot.dst !== dst) continue;
      if (slot.followUp) {
        this.rejectFlightWaiters(slot.followUp, error);
        slot.followUp = null;
      }
      if (!slot.active.dispatched) {
        this.rejectFlightWaiters(slot.active, error);
        this.slots.delete(key2);
      } else {
        const channel2 = slot.active.basePayload.channel;
        if (CATALOG_LISTING_CHANNELS.has(channel2)) hasRemainingCatalogSlot = true;
        if (RESOURCE_LISTING_CHANNELS.has(channel2)) hasRemainingResourceSlot = true;
        if (DRAFT_LISTING_CHANNELS.has(channel2)) hasRemainingDraftSlot = true;
        if (INTERACTION_LISTING_CHANNELS.has(channel2)) hasRemainingInteractionSlot = true;
      }
    }
    if (!hasRemainingCatalogSlot) this.peerCatalogEpochs.delete(dst);
    if (!hasRemainingResourceSlot) this.peerResourceEpochs.delete(dst);
    if (!hasRemainingDraftSlot) this.peerDraftEpochs.delete(dst);
    if (!hasRemainingInteractionSlot) this.peerInteractionEpochs.delete(dst);
  }
  clear(error) {
    for (const [, slot] of this.slots) {
      this.rejectFlightWaiters(slot.active, error);
      if (slot.followUp) this.rejectFlightWaiters(slot.followUp, error);
    }
    this.slots.clear();
    this.peerCatalogEpochs.clear();
    this.peerResourceEpochs.clear();
    this.peerDraftEpochs.clear();
    this.peerInteractionEpochs.clear();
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
    live.forEach((waiter, idx) => {
      const budget = admissionBudgets[idx];
      waiter.admissionDeadlineAt = now + budget;
      if (budget < slotBudgetMs) {
        this.armWaiterTimer(slot, flight, waiter, budget, waiter.everDispatched);
      }
    });
    void flight.scheduleAndExecute(flight.priority, () => flight.admissionDeadlineAt - now, async () => {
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
        payload: ensureFreshListingPayload(flight.basePayload, flight.requireFresh),
        timeoutMs: initialWireTimeoutMs,
        canRerouteBeforeWrite: reroute,
        recheckBeforeRetry: (options) => {
          const surviving = this.recheckWaitersForRetry(flight, options?.preSendOnly !== true);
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
            waiter.reject(cloneFlightFailureForWaiter(error, waiter.timeoutMs));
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
    this.prunePeerEpoch(slot.dst, finished.basePayload.channel, this.peerCatalogEpochs, CATALOG_LISTING_CHANNELS);
    this.prunePeerEpoch(slot.dst, finished.basePayload.channel, this.peerResourceEpochs, RESOURCE_LISTING_CHANNELS);
  }
  prunePeerEpoch(dst, finishedChannel, epochs, channels) {
    if (!channels.has(finishedChannel) || !epochs.has(dst)) return;
    for (const other of this.slots.values()) {
      if (other.dst === dst && channels.has(other.active.basePayload.channel)) return;
    }
    epochs.delete(dst);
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
        admissionDeadlineAt: enqueuedAt + admissionBudgetMs(timeoutMs),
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
      } else if (flight.waiters.length > 1) {
        flight.admissionDeadlineAt = Math.max(flight.admissionDeadlineAt, waiter.admissionDeadlineAt);
        for (const w of flight.waiters) {
          if (w.settled || w.timer) continue;
          if (w.admissionDeadlineAt < flight.admissionDeadlineAt) {
            this.armWaiterTimer(slot, flight, w, w.admissionDeadlineAt - enqueuedAt, w.everDispatched);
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
      if (budgetMs <= 0 || dispatchNow >= waiter.admissionDeadlineAt) {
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
  recheckWaitersForRetry(flight, checkBeforeDispatch) {
    const active = [];
    for (const waiter of flight.waiters) {
      if (waiter.settled) continue;
      try {
        waiter.preSend?.();
        if (checkBeforeDispatch) waiter.beforeDispatch?.();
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

// packages/device-link/src/sessionMessageReuse.ts
var MESSAGE_BODY_FORMAT = "message-bodies-v1";
var MAX_BODIES = 256;
var MAX_BYTES = 8 * 1024 * 1024;
var MAX_LIST_MESSAGE_CHARS = 2e5;
var messageRecord = (value) => !!value && typeof value === "object" && !Array.isArray(value);
var EMPTY_PLAIN_TEXT_USER_ARRAY_KEYS = /* @__PURE__ */ new Set([
  "images",
  "files",
  "slashCommandRanges",
  "pastedTextRanges",
  "sessionReferences",
  "agentReferences"
]);
function isPlainTextUserContentRecord(content) {
  if (typeof content.text !== "string" || content.text.length > MAX_LIST_MESSAGE_CHARS) {
    return false;
  }
  return Object.entries(content).every(([key2, value]) => {
    if (key2 === "text") return true;
    if (EMPTY_PLAIN_TEXT_USER_ARRAY_KEYS.has(key2))
      return Array.isArray(value) && value.length === 0;
    if (key2 === "quotesEncoded") return value === false;
    return false;
  });
}
function isReusableMessage(row) {
  return messageRecord(row) && typeof row.id === "string" && row.id.length > 0 && (row.role === "assistant" || row.role === "user") && (typeof row.content === "string" ? row.content.length <= MAX_LIST_MESSAGE_CHARS : messageRecord(row.content) && isPlainTextUserContentRecord(row.content));
}
function mapMessageBodies(value, map) {
  if (Array.isArray(value))
    return value.map((row) => messageRecord(row) ? map(row) : row);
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
  fence() {
    this.generation++;
  }
  remember(peer, session, row) {
    if (!isReusableMessage(row) || typeof row.remoteBodyVersion !== "string" || !/^[a-f0-9]{64}$/.test(row.remoteBodyVersion))
      return;
    const key2 = JSON.stringify([peer, session, row.id]);
    const previous = this.bodies.get(key2);
    if (previous) this.bytes -= previous.body.contentJson.length * 2;
    this.bodies.delete(key2);
    const contentJson = JSON.stringify(row.content);
    this.bodies.set(key2, {
      peer,
      session,
      body: { id: row.id, version: row.remoteBodyVersion, contentJson }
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
      for (const [key2, entry] of this.bodies) {
        if (entry.peer !== peer || entry.session !== payload.sessionId)
          continue;
        this.bytes -= entry.body.contentJson.length * 2;
        this.bodies.delete(key2);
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
        known: [...snapshot.values()].map(({ id, version }) => [id, version])
      }
    };
    return {
      payload: { ...payload, args },
      decode: (value) => {
        const packed = messageRecord(value) && value.format === MESSAGE_BODY_FORMAT;
        const decoded = mapMessageBodies(
          packed ? value.value : value,
          (row) => {
            let restored = row;
            if (packed && !Object.prototype.hasOwnProperty.call(row, "content")) {
              const body = snapshot.get(String(row.id));
              if (!body || row.remoteBodyVersion !== body.version)
                throw new Error("Missing remote message body");
              restored = { ...row, content: JSON.parse(body.contentJson) };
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

// packages/device-link/src/historyViewDelta.ts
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
  fence() {
    this.generation++;
  }
  receive(peer, channel2, payload) {
    if (!messageRecord(payload) || typeof payload.sessionId !== "string") return;
    const patch = messageRecord(payload.patch) ? payload.patch : null;
    if (channel2 !== "local-db:messages:deleted" && channel2 !== "local-db:session:error-persisted" && !(channel2 === "local-db:sessions:patched" && patch && ("clearedAt" in patch || patch.status === "deleted" || patch.status === "archived"))) return;
    for (const [key2, entry] of this.entries) {
      if (entry.peer === peer && entry.session === payload.sessionId) this.delete(key2);
    }
  }
  delete(key2) {
    const entry = this.entries.get(key2);
    if (!entry) return;
    this.chars -= entry.chars;
    this.entries.delete(key2);
  }
  store(key2, entry) {
    this.delete(key2);
    if (entry.chars > MAX_PAGE_CHARS) return;
    this.entries.set(key2, entry);
    this.chars += entry.chars;
    while (this.entries.size > MAX_ENTRIES || this.chars > MAX_CHARS) {
      this.delete(this.entries.keys().next().value);
    }
  }
  prepare(peer, payload, full = false) {
    const session = payload.args?.[0];
    const options = payload.args?.[1];
    if (payload.channel !== CHANNEL || typeof session !== "string" || options != null && !messageRecord(options) || options?.before != null) {
      return { payload, decode: (value) => value };
    }
    const { messageBodies: _bodies, historyDelta: _delta, ...rest } = options ?? {};
    const key2 = JSON.stringify([peer, session, rest.lazyDetails === true]);
    const snapshot = full ? void 0 : this.entries.get(key2);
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
          const from = item.from, count = item.count;
          if (!Number.isSafeInteger(from) || !Number.isSafeInteger(count) || from < 0 || count < 1 || from + count > snapshot.items.length) throw new HistoryViewDeltaMiss("missing base item");
          for (const stored of snapshot.items.slice(from, from + count)) {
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
            this.delete(key2);
            return restored;
          }
          this.store(key2, { peer, session, token: delta.token, suffixed: !!suffix, items: stored, chars });
        }
        return restored;
      }
    };
  }
};

// packages/device-link/src/transport.ts
var DEVICE_LINK_CAPABILITY_GITHUB_READ_V1 = "github-read-v1";
var TRANSPORT_DELAYED_ACK_BYTES = 32 * 1024;
var MAX_TRANSPORT_CHUNK_BYTES = 128 * 1024;
var MAX_TRANSPORT_MESSAGE_BYTES = 4 * 1024 * 1024;
var MAX_TRANSPORT_REASSEMBLY_BYTES = 16 * 1024 * 1024;
var MAX_TRANSPORT_PENDING_BYTES = 16 * 1024 * 1024;
var MAX_TRANSPORT_WEBSOCKET_BUFFERED_BYTES = 8 * 1024 * 1024;
var TRANSPORT_RETRY_INTERVAL_MS = 2e3;
var TRANSPORT_MAX_RETRY_ATTEMPTS = 5;
var TRANSPORT_RETRY_PASS_BUDGET = 8;
var TRANSPORT_PENDING_PUSH_MAX_AGE_MS = 5 * 6e4;
function byteLength(text) {
  const buf = globalThis.Buffer;
  if (buf && typeof buf.byteLength === "function") {
    return buf.byteLength(text, "utf8");
  }
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code <= 127) {
      bytes += 1;
    } else if (code <= 2047) {
      bytes += 2;
    } else if (code >= 55296 && code <= 56319 && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 56320 && next <= 57343) {
        index += 1;
        bytes += 4;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

// packages/device-link/src/invokeDelta.ts
var INVOKE_DELTA_CHANNELS = /* @__PURE__ */ new Set([
  "local-db:sessions:list",
  "maker:remote-resources:list",
  "maker:schedule:list",
  "maker:schedule:list-sidebar-index-runs",
  "ghosts:composer-list"
]);
function isInvokeDeltaChannel(channel2) {
  return typeof channel2 === "string" && INVOKE_DELTA_CHANNELS.has(channel2);
}
var MAX_DELTA_RATIO = 0.5;
var MAX_DEPTH = 2;
var isPlainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
function samePlainKeys(a, b) {
  const left = Object.keys(a);
  const right = Object.keys(b);
  return left.length === right.length && left.every((key2, index) => key2 === right[index]);
}
function diff(base, next, depth) {
  if (depth < MAX_DEPTH && Array.isArray(base) && Array.isArray(next)) {
    const byText = /* @__PURE__ */ new Map();
    base.forEach((element, index) => {
      const text = JSON.stringify(element);
      if (!byText.has(text)) byText.set(text, index);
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
    for (const key2 of Object.keys(next)) {
      const child = diff(base[key2], next[key2], depth + 1);
      if (child) {
        o[key2] = child;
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
    for (const key2 of Object.keys(patch.o)) {
      if (!Object.prototype.hasOwnProperty.call(base, key2)) throw new Error("invalid object delta key");
    }
    const result = {};
    for (const key2 of Object.keys(base)) {
      const child = Object.prototype.hasOwnProperty.call(patch.o, key2) ? patch.o[key2] : void 0;
      result[key2] = apply(base[key2], child, depth + 1, budget);
    }
    return result;
  }
  throw new Error("invalid delta patch");
}
var SAMPLE_POINTS = 8192;
function sampleInvokeResultText(text) {
  const step = Math.max(1, Math.floor(text.length / SAMPLE_POINTS));
  let hash = (2166136261 ^ text.length) >>> 0;
  for (let index = 0; index < text.length; index += step) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return Math.imul(hash ^ text.charCodeAt(text.length - 1), 16777619) >>> 0;
}
function applyInvokeResultPatchValue(baseText, patch, maxChars) {
  const value = apply(JSON.parse(baseText), patch, 0, { left: maxChars });
  const text = JSON.stringify(value);
  if (typeof text !== "string" || text.length > maxChars) throw new Error("delta result too large");
  return { value, text };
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
var MAX_BASE_ENTRIES = 64;
var MAX_BASE_ENTRIES_PER_PEER = 10;
var MAX_BASE_CHARS = 8 * 1024 * 1024;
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
  remember(src, requestKey, tag, text, matchedClientTag) {
    const key2 = `${src}\0${requestKey}`;
    const existing = this.entries.get(key2);
    if (existing) {
      this.chars -= slotCharCount(existing);
      this.entries.delete(key2);
    }
    if (text.length > MAX_BASE_CHARS_PER_PEER) return;
    const latest = { tag, text };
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
    this.entries.set(key2, slot);
    this.chars += slotCharCount(slot);
    const prefix = `${src}\0`;
    this.reclaim([...this.entries.keys()].filter((entry) => entry.startsWith(prefix)), MAX_BASE_ENTRIES_PER_PEER, MAX_BASE_CHARS_PER_PEER);
    this.reclaim([...this.entries.keys()], MAX_BASE_ENTRIES, MAX_BASE_CHARS);
  }
  reclaim(oldestFirst, maxEntries, maxChars) {
    const excessEntries = Math.max(0, oldestFirst.length - maxEntries);
    for (const key2 of oldestFirst.slice(0, excessEntries)) this.delete(key2);
    const kept = oldestFirst.slice(excessEntries);
    let chars = kept.reduce((sum, key2) => sum + slotCharCount(this.entries.get(key2)), 0);
    for (const snapshot of ["previous", "confirmed"]) {
      for (const key2 of kept) {
        if (chars <= maxChars) return;
        chars -= this.dropSnapshot(key2, snapshot);
      }
    }
    for (const key2 of kept.slice(0, -1)) {
      if (chars <= maxChars) return;
      chars -= slotCharCount(this.entries.get(key2));
      this.delete(key2);
    }
  }
  dropSnapshot(key2, snapshot) {
    const slot = this.entries.get(key2);
    const before = slotCharCount(slot);
    delete slot[snapshot];
    const freed = before - slotCharCount(slot);
    this.chars -= freed;
    return freed;
  }
  delete(key2) {
    const entry = this.entries.get(key2);
    if (!entry) return;
    this.chars -= slotCharCount(entry);
    this.entries.delete(key2);
  }
  forgetPeer(src) {
    const prefix = `${src}\0`;
    for (const key2 of [...this.entries.keys()]) if (key2.startsWith(prefix)) this.delete(key2);
  }
  clear() {
    this.entries.clear();
    this.chars = 0;
  }
};

// packages/device-link/src/invokeTransfer.ts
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
var MAX_CACHE_ENTRIES = 128;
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
    let list = this.peers.get(dst);
    if (!list) {
      list = [];
      this.peers.set(dst, list);
      if (this.peers.size > MAX_RETIRED_PEERS) {
        this.peers.delete(this.peers.keys().next().value);
      }
    } else {
      this.peers.delete(dst);
      this.peers.set(dst, list);
    }
    const existing = list.indexOf(requestId);
    if (existing >= 0) list.splice(existing, 1);
    list.push(requestId);
    while (list.length > MAX_RETIRED_REQUEST_IDS) list.shift();
  }
  peek(dst) {
    const list = this.peers.get(dst);
    return list && list.length > 0 ? [...list] : void 0;
  }
  acknowledge(dst, ids) {
    const list = this.peers.get(dst);
    if (!list || ids.length === 0) return;
    const acked = new Set(ids);
    const remaining = list.filter((id) => !acked.has(id));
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
  let text;
  try {
    text = JSON.stringify(payload.result);
  } catch {
    return payload;
  }
  if (text === void 0 || text.length > INVOKE_TRANSFER_MAX_CHARS) return payload;
  const taggable = text.length >= INVOKE_TRANSFER_MIN_CHARS;
  const bytes = options.gzip === 1 ? byteLength(text) : 0;
  const compressible = options.gzip === 1 && bytes >= INVOKE_TRANSFER_MIN_GZIP_BYTES;
  if (!taggable && !compressible) return payload;
  const tag = taggable ? codec.contentTag?.(text) : void 0;
  const requestKey = options.requestKey;
  const delta = deltaContext && requestKey && tag !== void 0 ? { ...deltaContext, requestKey } : void 0;
  if (tag !== void 0 && options.ifNoneMatch === tag) {
    delta?.bases.remember(delta.src, delta.requestKey, tag, text, tag);
    return { ok: true, result: null, transfer: { tag, notModified: true } };
  }
  if (delta && tag !== void 0) {
    const base = options.ifNoneMatch ? delta.bases.get(delta.src, delta.requestKey, options.ifNoneMatch) : void 0;
    delta.bases.remember(delta.src, delta.requestKey, tag, text, base ? options.ifNoneMatch : void 0);
    const patch = base?.tag === options.ifNoneMatch && base ? computeInvokeResultPatch(base.text, text, INVOKE_TRANSFER_MAX_CHARS) : null;
    if (patch) {
      return { ok: true, result: null, transfer: { tag, delta: encodeDelta(options, base.tag, text, patch, codec) } };
    }
  }
  const gzipBase64 = compressible ? gzipWhenSmaller(text, bytes, INVOKE_TRANSFER_GZIP_WRAPPER_BYTES, codec) : void 0;
  if (gzipBase64 !== void 0) {
    return { ok: true, result: null, transfer: { ...tag ? { tag } : {}, gzipBase64 } };
  }
  return tag ? { ...payload, transfer: { tag } } : payload;
}
function gzipWhenSmaller(text, bytes, wrapperBytes, codec) {
  if (bytes < INVOKE_TRANSFER_MIN_GZIP_BYTES || !codec.gzipBase64) return void 0;
  const gzipBase64 = codec.gzipBase64(text);
  return gzipBase64.length + wrapperBytes < bytes * 0.9 ? gzipBase64 : void 0;
}
function encodeDelta(options, base, text, patch, codec) {
  const check = { base, length: text.length, sample: sampleInvokeResultText(text) };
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
    const key2 = `${src}\0${requestId}`;
    this.options.delete(key2);
    this.options.set(key2, transfer);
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
var CachedResultPool = class {
  entries = /* @__PURE__ */ new Map();
  chars = 0;
  get(key2) {
    return this.entries.get(key2);
  }
  forget(key2) {
    const entry = this.entries.get(key2);
    if (!entry) return;
    this.chars -= entry.text.length;
    this.entries.delete(key2);
  }
  remember(key2, entry) {
    this.forget(key2);
    if (entry.text.length > MAX_CACHE_CHARS) return;
    this.entries.set(key2, entry);
    this.chars += entry.text.length;
    while (this.entries.size > MAX_CACHE_ENTRIES || this.chars > MAX_CACHE_CHARS) {
      this.forget(this.entries.keys().next().value);
    }
  }
  clear() {
    this.entries.clear();
    this.chars = 0;
  }
};
var InvokeResultCache = class {
  constructor(codec) {
    this.codec = codec;
  }
  deltaListings = new CachedResultPool();
  otherResults = new CachedResultPool();
  epoch = 0;
  prepare(dst, payload, noResultCache = false) {
    const key2 = noResultCache ? null : cacheKey(dst, payload);
    const isDeltaListing = isInvokeDeltaChannel(payload.channel);
    const slot = key2 ? { pool: isDeltaListing ? this.deltaListings : this.otherResults, key: key2 } : null;
    const epoch = this.epoch;
    const cached = slot?.pool.get(slot.key);
    const transfer = {};
    if (this.codec?.gunzipBase64) transfer.gzip = 1;
    if (cached && (cached.unverified ?? 0) < MAX_UNVERIFIED_DELTAS) transfer.ifNoneMatch = cached.tag;
    if (slot && transfer.gzip && isDeltaListing) transfer.delta = 1;
    const prepared = transfer.gzip || transfer.ifNoneMatch || transfer.delta ? { ...payload, transfer } : payload;
    const state = { deltaFailed: false };
    return {
      payload: prepared,
      decode: (result, observe) => this.decode(slot, epoch, cached, result, observe, state),
      retryWithoutBase: () => state.deltaFailed
    };
  }
  clear() {
    this.deltaListings.clear();
    this.otherResults.clear();
    this.epoch += 1;
  }
  fence() {
    this.epoch += 1;
  }
  decode(slot, epoch, cached, result, observe, state) {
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
    const parsed = (text2) => {
      const inflatedAt = decodeClock();
      let value;
      try {
        value = JSON.parse(text2);
      } catch (err) {
        return failed(err);
      }
      try {
        observe?.({ inflateMs: inflatedAt - startedAt, parseMs: decodeClock() - inflatedAt });
      } catch {
      }
      return this.finishDecode(slot, epoch, transfer, text2, value);
    };
    if (transfer.notModified) {
      if (!cached || cached.tag !== transfer.tag) return failed(new Error("unexpected notModified"));
      return this.finishDecodeParsed(parsed(cached.text), slot, cached.unverified);
    }
    if (transfer.delta) {
      return this.decodeDelta(slot, cached, transfer, (text2, value, inflatedAt) => {
        try {
          observe?.({ inflateMs: inflatedAt - startedAt, parseMs: decodeClock() - inflatedAt });
        } catch {
        }
        const unverified = this.codec?.contentTag ? 0 : (cached?.unverified ?? 0) + 1;
        return this.finishDecode(slot, epoch, transfer, text2, value, unverified);
      }, state);
    }
    if (typeof transfer.gzipBase64 === "string") {
      if (this.codec?.gunzipBase64Async) {
        return this.codec.gunzipBase64Async(transfer.gzipBase64, INVOKE_TRANSFER_MAX_CHARS).then(parsed, failed);
      }
      if (!this.codec?.gunzipBase64) return failed(new Error("unexpected gzip result"));
      let text2;
      try {
        text2 = this.codec.gunzipBase64(transfer.gzipBase64, INVOKE_TRANSFER_MAX_CHARS);
      } catch (err) {
        return failed(err);
      }
      return parsed(text2);
    }
    let text;
    try {
      text = JSON.stringify(result.result);
    } catch (err) {
      return failed(err);
    }
    return this.finishDecode(slot, epoch, transfer, text, result.result, this.codec?.contentTag ? 0 : 1);
  }
  finishDecodeParsed(result, slot, unverified) {
    if (result.ok && slot && unverified) {
      const entry = slot.pool.get(slot.key);
      if (entry) entry.unverified = unverified;
    }
    return result;
  }
  decodeDelta(slot, cached, transfer, finish, state) {
    const delta = transfer.delta;
    const failed = (err) => {
      if (slot && slot.pool.get(slot.key) === cached) slot.pool.forget(slot.key);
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
        const { text, value } = applyInvokeResultPatchValue(cached.text, patch, INVOKE_TRANSFER_MAX_CHARS);
        if (text.length !== delta.length) throw new Error("delta length mismatch");
        if (sampleInvokeResultText(text) !== delta.sample) throw new Error("delta sample mismatch");
        if (this.codec?.contentTag && this.codec.contentTag(text) !== transfer.tag) throw new Error("delta tag mismatch");
        return finish(text, value, inflatedAt);
      } catch (err) {
        return failed(err);
      }
    };
    if (typeof delta.gzipBase64 === "string") {
      const parsePatch = (text2) => {
        const inflatedAt = decodeClock();
        try {
          return rebuild(JSON.parse(text2), inflatedAt);
        } catch (err) {
          return failed(err);
        }
      };
      if (this.codec?.gunzipBase64Async) {
        return this.codec.gunzipBase64Async(delta.gzipBase64, INVOKE_TRANSFER_MAX_CHARS).then(parsePatch, failed);
      }
      if (!this.codec?.gunzipBase64) return failed(new Error("unexpected gzip delta"));
      let text;
      try {
        text = this.codec.gunzipBase64(delta.gzipBase64, INVOKE_TRANSFER_MAX_CHARS);
      } catch (err) {
        return failed(err);
      }
      return parsePatch(text);
    }
    return rebuild(delta.patch);
  }
  finishDecode(slot, epoch, transfer, text, value, unverified = 0) {
    if (slot && epoch === this.epoch) {
      if (typeof transfer.tag === "string" && transfer.tag.length <= MAX_TAG_CHARS) {
        slot.pool.remember(slot.key, { tag: transfer.tag, text, ...unverified ? { unverified } : {} });
      } else {
        slot.pool.forget(slot.key);
      }
    }
    return { ok: true, result: value };
  }
};
function ghostComposerTransferKey(args) {
  const options = args?.[1];
  if (options && typeof options === "object" && !Array.isArray(options) && options.iconRefs === 1) {
    return options.omitIcons === true ? "ghosts:composer-list\0iconRefs:omit" : "ghosts:composer-list\0iconRefs";
  }
  return "ghosts:composer-list\0legacy";
}
function invokeRequestKey(payload) {
  if (payload.channel === "ghosts:composer-list") {
    return ghostComposerTransferKey(payload.args);
  }
  if (payload.channel === "local-db:sessions:list" || payload.channel === "maker:schedule:list-sidebar-index-runs") {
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
  const key2 = `${payload.channel}\0${args}`;
  return key2.length <= MAX_CACHE_KEY_CHARS ? key2 : null;
}
function cacheKey(dst, payload) {
  const request = invokeRequestKey(payload);
  const key2 = request ? `${dst}\0${request}` : null;
  return key2 && key2.length <= MAX_CACHE_KEY_CHARS ? key2 : null;
}

// packages/device-link/src/pushTransferDictionary.ts
var FRAGMENTS = [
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
  '{"sessionId":"","patch":{"title":"","status":"archived"}}',
  '{"sessionId":"","activity":{"status":"idle","isRunning":false,"updatedAt":,"unread":false,"title":"","lastMessagePreview":""}}',
  '{"sessionId":"","status":"idle"}',
  '{"sessionId":"","status":"running"}',
  '{"sessionId":""}',
  '{"type":"done","data":{"type":"result","subtype":"success","is_error":false,"duration_ms":,"num_turns":,"result":"","stop_reason":"end_turn","total_cost_usd":,"usage":{"input_tokens":,"output_tokens":,"cache_read_input_tokens":,"cache_creation_input_tokens":},"modelUsage":{},"requestUsage":{},"usageSegments":[],"usageSegmentsComplete":true},"source":"claude-code"}',
  '{"type":"status","data":{"status":"Done","tokenUsage":,"contextTokens":,"contextWindow":,"outputTokens":,"durationMs":,"tokenSpeed":,"generationReliable":false,"generationActive":false,"requestUsage":{"epoch":,"models":[{"model":"claude-","inputTokens":,"outputTokens":,"cacheReadTokens":,"cacheCreateTokens":}]},"isRunning":false},"source":"claude-code"}',
  '{"type":"usage","data":{"inputTokens":,"outputTokens":,"cacheReadTokens":,"cacheCreationTokens":,"contextTokens":,"contextWindow":}}',
  '{"sessionId":"","message":{"id":"","rowid":,"clientId":"","sessionId":"","role":"tool_result","content":"","toolUseId":"toolu_","agentMeta":{"uuid":"","sdkSessionId":"","model":"claude-","requestId":"req_"},"agentKind":"cc","createdAt":"2026-"}}',
  '"role":"user"',
  '"role":"thinking"',
  '"role":"tool_use","content":{"toolName":"","input":{}}',
  '"role":"assistant"',
  '{"type":"tool_result_full","data":{"toolUseId":"toolu_","fullText":""}}',
  '{"type":"tool_result","data":{"summary":"","toolUseIds":["toolu_"]}}',
  '{"type":"tool_result","data":{"toolUseId":"toolu_","content":"","isError":false},"source":"claude-code"}',
  '"toolName":"TodoWrite","input":{"todos":[{"content":"","status":"pending","activeForm":""}]}',
  '"toolName":"Write","input":{"file_path":"","content":""}',
  '"toolName":"Edit","input":{"file_path":"","old_string":"","new_string":"","replace_all":false}',
  '"toolName":"Grep","input":{"pattern":"","path":"","output_mode":"content","-n":true}',
  '"toolName":"Read","input":{"file_path":""}',
  '{"type":"tool_use","data":{"toolUseId":"toolu_","toolName":"Bash","input":{"command":"","description":""}},"source":"claude-code"}',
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

// packages/device-link/src/pushTransfer.ts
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
function dictionaryById(id) {
  return PUSH_TRANSFER_DICTIONARIES.find((entry) => entry.id === id)?.dictionary;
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
  let text;
  try {
    text = JSON.stringify(push.payload);
  } catch {
    return push;
  }
  if (text === void 0 || text.length > PUSH_TRANSFER_MAX_BYTES) return push;
  const bytes = byteLength(text);
  if (bytes < PUSH_TRANSFER_MIN_BYTES || bytes > PUSH_TRANSFER_MAX_BYTES) return push;
  const deflateBase64 = codec.deflateRawBase64(text, dictionary);
  const wrapper = ENCODED_WRAPPER_BYTES + (dict !== 1 ? ENCODED_DICT_FIELD_BYTES : 0);
  if (deflateBase64.length + wrapper >= byteLength(JSON.stringify(text)) * 0.9) return push;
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

// packages/device-link/src/sessionListTransport.ts
var channel = "local-db:sessions:list";
var format = "session-tag-catalog-v1";
var record3 = (value) => !!value && typeof value === "object" && !Array.isArray(value);
function requestSessionTagCatalog(payload) {
  if (payload.channel !== channel) return payload;
  const args = [...payload.args ?? []];
  if (args[2] != null && !record3(args[2])) return payload;
  args[2] = {
    ...args[2],
    tagCatalog: 1
  };
  return { ...payload, args };
}
function decodeSessionTagCatalog(name, value) {
  if (name !== channel || Array.isArray(value)) return value;
  if (!record3(value) || value.format === void 0) return value;
  if (!record3(value) || value.format !== format || !Array.isArray(value.sessions) || !Array.isArray(value.tags))
    throw new Error("Invalid session tag catalog");
  const tags = value.tags;
  return value.sessions.map((row) => {
    if (!record3(row)) throw new Error("Invalid session row");
    if (!Object.prototype.hasOwnProperty.call(row, "tagIds")) return row;
    if (!Array.isArray(row.tagIds) || Object.prototype.hasOwnProperty.call(row, "tags"))
      throw new Error("Invalid session tag references");
    const resolved = row.tagIds.map((id) => {
      if (!Number.isInteger(id) || id < 0 || id >= tags.length || !record3(tags[id]))
        throw new Error("Invalid session tag reference");
      return tags[id];
    });
    const { tagIds: _ids, ...rest } = row;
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
  if (!record3(value)) return value;
  let next = value;
  const write = (key2, field) => {
    if (next === value) next = { ...value };
    next[key2] = field;
  };
  for (const key2 of ["fastMode", "fast"]) {
    const tier = `${key2}Tier`;
    if (decode ? value[key2] === true && value[tier] === "ultrafast" : value[key2] === "ultrafast") {
      write(key2, decode ? "ultrafast" : true);
      if (decode) delete next[tier];
      else write(tier, "ultrafast");
    }
  }
  for (const key2 of ["fastModeByModel", "fastByModel"]) {
    const values = value[key2];
    if (!record3(values)) continue;
    const tierKey = `${key2}Tiers`;
    const tiers = record3(value[tierKey]) ? value[tierKey] : {};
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
      write(key2, mapped);
      if (Object.keys(mappedTiers).length) write(tierKey, mappedTiers);
      else delete next[tierKey];
    }
  }
  const memory = value.providerModelMemory;
  if (record3(memory)) {
    const slots = Object.fromEntries(Object.entries(memory).map(([key2, slot]) => [key2, mapModelSpeed(slot, decode, depth + 1)]));
    if (Object.keys(slots).some((key2) => slots[key2] !== memory[key2])) {
      write("providerModelMemory", slots);
    }
  }
  for (const key2 of speedContainers) {
    if (!Object.prototype.hasOwnProperty.call(value, key2)) continue;
    const child = mapModelSpeed(value[key2], decode, depth + 1);
    if (child !== value[key2]) write(key2, child);
  }
  return next;
}

// packages/device-link/src/directCapacity.ts
var DIRECT_LINK_IDLE_MS = 5 * 6e4;

// packages/device-link/src/directNegotiation.ts
var DIRECT_LINK_MAX_SDP = 128 * 1024;

// packages/device-link/src/pluginSyncProtocol.ts
var PLUGIN_SYNC_CHANNEL = "device-link:plugin-sync:v1";
var PLUGIN_SYNC_MAX_BYTES = 64 * 1024;

// packages/device-link/src/transportBacklog.ts
var BACKLOG_WARN_BYTES = 4 * 1024 * 1024;

// packages/device-link/src/selfHostedRelayAuth.ts
var RELAY_FRAME_MAX_SKEW_MS = 10 * 60 * 1e3;
var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
var ALPHABET_CODES = Uint8Array.from(ALPHABET, (ch) => ch.charCodeAt(0));
var ALPHABET_INDEX = new Int16Array(128).fill(-1);
for (let i = 0; i < ALPHABET.length; i++) ALPHABET_INDEX[ALPHABET.charCodeAt(i)] = i;
var SHARED_TEXT_ENCODER = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
var BASE64_CHUNK_BYTES = 12288;
function encodeBase64Url(bytes) {
  const len = bytes.length;
  if (len === 0) return "";
  const parts = [];
  const codes2 = [];
  for (let start = 0; start < len; start += BASE64_CHUNK_BYTES) {
    const end = Math.min(len, start + BASE64_CHUNK_BYTES);
    codes2.length = 0;
    for (let i = start; i < end; i += 3) {
      const a = bytes[i];
      const hasB = i + 1 < end;
      const hasC = i + 2 < end;
      const b = hasB ? bytes[i + 1] : 0;
      const c = hasC ? bytes[i + 2] : 0;
      codes2.push(
        ALPHABET_CODES[a >> 2],
        ALPHABET_CODES[(a & 3) << 4 | b >> 4]
      );
      if (hasB) codes2.push(ALPHABET_CODES[(b & 15) << 2 | c >> 6]);
      if (hasC) codes2.push(ALPHABET_CODES[c & 63]);
    }
    parts.push(String.fromCharCode(...codes2));
  }
  return parts.length === 1 ? parts[0] : parts.join("");
}
function decodeBase64Url(value) {
  if (value.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor(value.length * 3 / 4));
  let bits = 0;
  let acc = 0;
  let index = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    const digit = code < 128 ? ALPHABET_INDEX[code] : -1;
    if (digit < 0) return null;
    acc = acc << 6 | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[index++] = acc >> bits & 255;
    }
  }
  if ((acc & (1 << bits) - 1) !== 0) return null;
  return out;
}
function utf8Bytes(text) {
  if (SHARED_TEXT_ENCODER) return SHARED_TEXT_ENCODER.encode(text);
  const out = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 55296 && code <= 56319 && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 56320 && next <= 57343) {
        code = 65536 + (code - 55296 << 10) + (next - 56320);
        i++;
      }
    }
    if (code >= 55296 && code <= 57343) code = 65533;
    if (code < 128) out.push(code);
    else if (code < 2048) out.push(192 | code >> 6, 128 | code & 63);
    else if (code < 65536) out.push(224 | code >> 12, 128 | code >> 6 & 63, 128 | code & 63);
    else out.push(240 | code >> 18, 128 | code >> 12 & 63, 128 | code >> 6 & 63, 128 | code & 63);
  }
  return Uint8Array.from(out);
}

// packages/device-link/src/directPath.ts
var DIRECT_PATH_HIGH_WATER_BYTES = 1024 * 1024;
var PROVIDER_SHARE_DIRECT_LEASE_MS = 30 * 6e4;
var DIRECT_PATH_SIGNALING_GRACE_MS = 30 * 6e4;

// packages/device-link/src/client.ts
var PROVIDER_SHARE_SIGNAL_ROUTE_TTL_MS = 2 * 6e4;
var SLOW_PONG_STABLE_MS = 10 * 6e4;
var SERVER_RETRY_MAX_WAIT_MS = 10 * 6e4;
var SOCKET_DATA_HIGH_WATER_BYTES = 512 * 1024;
var SOCKET_DATA_LOW_WATER_BYTES = 128 * 1024;
var SOCKET_CONTROL_RESERVE_BYTES = 64 * 1024;
var SOCKET_SEND_CREDIT_BYTES = 64 * 1024;
var RELIABLE_ACK_BATCH_BYTES = 256 * 1024;
var RELIABLE_RETRY_BYTES_PER_INTERVAL = 16 * 1024;
var MAX_LEGACY_INBOUND_BYTES = 16 * 1024 * 1024;
var LINK_OPEN_LOST = "LINK_OPEN_LOST";
var PEER_UNREACHABLE = "PEER_UNREACHABLE";
var PEER_NOT_REACHED_MESSAGE = "peer is listed online but could not be reached yet";
var PEER_NOT_REACHED_UNSENT_MESSAGE = `${PEER_NOT_REACHED_MESSAGE} (request not sent)`;
var PEER_OFFLINE_UNCONFIRMED_MESSAGE = "peer went offline before confirming the request";
var DEFAULT_TIMING = {
  reconnectBaseMs: 1e3,
  reconnectMaxMs: 3e4,
  reconnectStableResetMs: 1e4,
  pingIntervalMs: 2e4,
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
function computeDuplicateIdentityCooldownMs(input) {
  const streak = Number.isFinite(input.streak) ? Math.max(0, Math.floor(input.streak)) : 0;
  if (streak === 0) return 0;
  return Math.min(input.baseMs * 2 ** (streak - 1), input.maxMs);
}
var UNLINKED_LEGACY_PUSH_CHANNELS = /* @__PURE__ */ new Set([
  "device-link:remote-control-consent",
  PLUGIN_SYNC_CHANNEL,
  REMOTE_PLUGIN_CATALOG_CHANNEL,
  REMOTE_PLUGIN_RECEIPT_CHANNEL,
  "device-link:voice:dictionary:snapshot",
  SSH_ACCESS_ANNOUNCE_CHANNEL
]);
function isUnlinkedPushChannel(channel2) {
  return UNLINKED_LEGACY_PUSH_CHANNELS.has(channel2);
}

// packages/device-link/src/remoteDesktopViewerSession.ts
var PRIVACY_START_UNSUPPORTED = Symbol.for(
  "cindy.remoteDesktop.privacyStartUnsupported"
);

// packages/device-link/src/remoteDesktopVideoRoute.ts
var PASSING_OFFER_REFUSALS = /* @__PURE__ */ new Set([
  "DESKTOP_VIDEO_BUSY",
  "DESKTOP_VIDEO_STOPPED",
  "DESKTOP_VIDEO_UNAVAILABLE"
]);
var DIAGNOSTIC_OFFER_CODES = /* @__PURE__ */ new Set([
  ...PASSING_OFFER_REFUSALS,
  "DESKTOP_VIDEO_TIMEOUT",
  "DESKTOP_CAPTURE_PENDING",
  "DESKTOP_AUDIO_UNAVAILABLE",
  "DESKTOP_SCREEN_PERMISSION_REQUIRED",
  "DESKTOP_LOCK_SCREEN_SERVICE_REQUIRED",
  "DESKTOP_DISPLAY_MISSING",
  "DESKTOP_LEASE_EXPIRED",
  "DESKTOP_DISABLED",
  "DESKTOP_STOPPED",
  "DESKTOP_BUSY",
  "DESKTOP_UNAVAILABLE",
  "INVOKE_TIMEOUT",
  "NOT_CONNECTED",
  "DEVICE_OFFLINE"
]);

// packages/device-link/src/fileTransferPolicy.ts
var FILE_PEER_STREAM_READS_RELAY = 2;
var FILE_PEER_STREAM_READS_MAX = 6;
var FILE_PEER_MIN_BYTES_PER_SECOND = 32 * 1024;
var NARROW_LINE_BLOCK_BYTES = 64 * 1024;
var STREAM_MIN_WINDOW_BYTES = FILE_PEER_STREAM_READS_RELAY * FILE_PEER_WRITE_BATCH_BYTES;
var STREAM_MAX_WINDOW_BYTES = FILE_PEER_STREAM_READS_MAX * FILE_PEER_WRITE_BATCH_BYTES;

// packages/device-link/src/fileAccess.ts
var FILE_INLINE_MAX_BYTES = 64 * 1024;

// packages/device-link/src/remoteDisabledCooldown.ts
var REMOTE_DISABLED_COOLDOWN_BASE_MS = 5 * 6e4;
var REMOTE_DISABLED_COOLDOWN_MAX_MS = 30 * 6e4;
var PEER_UNREACHABLE_BACKOFF_MAX_MS = 5 * 6e4;

// packages/device-link/src/providerShareInvitation.ts
var PROVIDER_SHARE_LINK_TTL_MS = 24 * 60 * 6e4;

// packages/device-link/src/relayAccountDirectory.ts
var RELAY_ACCOUNT_JOIN_TTL_MS = 10 * 60 * 1e3;
var RELAY_ACCOUNT_INVITE_WAIT_MS = 45 * 1e3;
var RELAY_ACCOUNT_ACK_WAIT_MS = 12 * 1e3;

// packages/device-link/src/pluginPages.ts
var PLUGIN_PAGE_MAX_BUNDLE_BYTES = 64 * 1024 * 1024;
var PLUGIN_PAGE_MAX_MESSAGE_BYTES = 48 * 1024;

// packages/device-link/src/pluginOauth.ts
var PLUGIN_OAUTH_TTL_MS = 5 * 6e4;

// packages/device-link/src/viewPackageCache.ts
var maxCacheBytes = 32 * 1024 * 1024;

// packages/agent-net/src/session/binarySegments.ts
var BINARY_MIN_CHARS = 16 * 1024;
var MAX_BINARY_SEGMENTS = 4096;
var MARK = "\0b";
var SEGMENT = MARK + "#";
var ESCAPED = MARK + "=";
var ALPHABET2 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var INDEX = new Int16Array(128).fill(-1);
for (let index = 0; index < ALPHABET2.length; index++) INDEX[ALPHABET2.charCodeAt(index)] = index;
function isStrictBase64Chars(text) {
  const padding = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0;
  const end = text.length - padding;
  for (let index = 0; index < end; index++) {
    const code = text.charCodeAt(index);
    if (code >= 128 || INDEX[code] < 0) return false;
  }
  return true;
}
function base64Codec(platform) {
  const { Buffer: NodeBuffer, atob: atobFn, btoa: btoaFn } = platform;
  const canonicalBase64Bytes2 = (text) => {
    if (text.length % 4 !== 0) return null;
    if (NodeBuffer && text.length >= BINARY_MIN_CHARS && text.length <= 512 * 1024) {
      const bytes = NodeBuffer.from(text, "base64");
      if (bytes.toString("base64") !== text) return null;
      return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    if (!isStrictBase64Chars(text)) return null;
    const padding = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0;
    if (padding) {
      const last = INDEX[text.charCodeAt(text.length - padding - 1)];
      if ((last & (padding === 2 ? 15 : 3)) !== 0) return null;
    }
    if (NodeBuffer) {
      const bytes = NodeBuffer.from(text, "base64");
      return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    const length = text.length / 4 * 3 - padding, out = new Uint8Array(length);
    if (atobFn) {
      const binary = atobFn(text);
      for (let index = 0; index < length; index++) out[index] = binary.charCodeAt(index);
      return out;
    }
    for (let at = 0, offset = 0; at < text.length; at += 4) {
      const value = INDEX[text.charCodeAt(at)] << 18 | INDEX[text.charCodeAt(at + 1)] << 12 | (INDEX[text.charCodeAt(at + 2)] & 63) << 6 | INDEX[text.charCodeAt(at + 3)] & 63;
      out[offset++] = value >> 16;
      if (offset < length) out[offset++] = value >> 8 & 255;
      if (offset < length) out[offset++] = value & 255;
    }
    return out;
  };
  const base64Of2 = (bytes) => {
    if (NodeBuffer) return NodeBuffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
    if (btoaFn) {
      const parts2 = [];
      for (let at = 0; at < bytes.length; at += 8192) parts2.push(String.fromCharCode.apply(null, bytes.subarray(at, at + 8192)));
      return btoaFn(parts2.join(""));
    }
    const parts = [], codes2 = [];
    for (let at = 0; at < bytes.length; at += 3) {
      const a = bytes[at], b = bytes[at + 1], c = bytes[at + 2];
      codes2.push(
        ALPHABET2.charCodeAt(a >> 2),
        ALPHABET2.charCodeAt((a & 3) << 4 | (b ?? 0) >> 4),
        b === void 0 ? 61 : ALPHABET2.charCodeAt((b & 15) << 2 | (c ?? 0) >> 6),
        c === void 0 ? 61 : ALPHABET2.charCodeAt(c & 63)
      );
      if (codes2.length >= 8192) {
        parts.push(String.fromCharCode(...codes2));
        codes2.length = 0;
      }
    }
    if (codes2.length) parts.push(String.fromCharCode(...codes2));
    return parts.join("");
  };
  return { canonicalBase64Bytes: canonicalBase64Bytes2, base64Of: base64Of2 };
}
var { canonicalBase64Bytes, base64Of } = base64Codec(globalThis);
function hasBase64Run(text) {
  for (let index = 0, run = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code < 128 && INDEX[code] >= 0) {
      if (++run >= BINARY_MIN_CHARS) return true;
    } else run = 0;
  }
  return false;
}
function extractSegments(message, json) {
  if (json.length < BINARY_MIN_CHARS || !hasBase64Run(json)) return { json, segments: [] };
  const segments = [];
  const out = JSON.stringify(message, (_key, value) => {
    if (typeof value !== "string") return value;
    if (value.length >= BINARY_MIN_CHARS && segments.length < MAX_BINARY_SEGMENTS) {
      const bytes = canonicalBase64Bytes(value);
      if (bytes) {
        segments.push(bytes);
        return SEGMENT + (segments.length - 1);
      }
    }
    return value.startsWith(MARK) ? ESCAPED + value : value;
  });
  return segments.length ? { json: out, segments } : { json, segments: [] };
}
function restoreSegments(json, segments) {
  return JSON.parse(json, (_key, value) => {
    if (typeof value !== "string" || !value.startsWith(MARK)) return value;
    if (value.startsWith(ESCAPED)) return value.slice(ESCAPED.length);
    const index = value.startsWith(SEGMENT) ? Number(value.slice(SEGMENT.length)) : NaN;
    if (!Number.isInteger(index) || index < 0 || index >= segments.length || String(index) !== value.slice(SEGMENT.length)) {
      throw new Error("AGENT_NET_SESSION_FRAME_INVALID");
    }
    return base64Of(segments[index]);
  });
}

// packages/agent-net/src/session/lanes.ts
var SESSION_LANES = ["control", "normal", "background"];
var MAX_SESSION_MESSAGE_BYTES = 16 * 1024 * 1024;
var BULK_REQUEST_BYTES = 256 * 1024;
var MAX_SESSION_HELD_BYTES = 64 * 1024 * 1024;
var BODY_STREAM_BYTES = 64 * 1024;
var INLINE_RESULT_PREFIX_BYTES = 4 + 64;
var MAX_ABANDONABLE_BODIES = 256;
var MAX_OPEN_BODIES = 1024;
var MAX_ABANDONED_KEYS = 1024;
var LANE_INDEX = { control: 0, normal: 1, background: 2 };
var encoder = new TextEncoder();
var decoder = new TextDecoder();
function isCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function isFrame(value, lane) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { m, c, p, r, b, o, z, i, x, y } = value;
  if (x !== void 0) return c === "control" && lane === "control" && m === void 0 && z === void 0 && isCount(x) && x > 0;
  return (c === "control" || c === "request" || c === "result" || c === "push") && (p === void 0 || Array.isArray(p) && p.length === SESSION_LANES.length && p.every(isCount)) && (r === void 0 || isCount(r)) && (b === void 0 || isCount(b)) && (o === void 0 || o === 1 && c === "request" && lane === "background") && (z === void 0 || m === void 0 && Array.isArray(z) && z.length === 2 && z.every(isCount) && z[1] <= MAX_SESSION_MESSAGE_BYTES) && (i === void 0 || z !== void 0 && c === "result" && typeof i === "string" && i.length <= 256) && (y === void 0 || z !== void 0 && Array.isArray(y) && y.length >= 2 && y.length <= MAX_BINARY_SEGMENTS + 1 && y.every(isCount) && y.reduce((total, part) => total + part, 0) === z[1]);
}
var SessionLanes = class {
  constructor(options) {
    this.options = options;
  }
  sentPushes = [0, 0, 0];
  sentNormalRequests = 0;
  deliveredPushes = [0, 0, 0];
  deliveredNormalRequests = 0;
  sentMovedRequests = 0;
  deliveredMovedRequests = 0;
  inbound = SESSION_LANES.map(() => ({ chunks: [], length: 0, queue: [], busy: false }));
  heldBytes = 0;
  closed = false;
  nextBodyKey = 1 + Math.floor(Math.random() * 1073741823);
  outgoingBodies = /* @__PURE__ */ new Map();
  inboundBodies = /* @__PURE__ */ new Map();
  abandonedKeys = /* @__PURE__ */ new Set();
  send(lane, kind, message, options = {}) {
    if (this.closed) throw new Error("AGENT_NET_SESSION_CLOSED");
    const frame = { m: message, c: kind };
    if (kind === "result" || options.afterEarlier) frame.p = [...this.sentPushes];
    if (kind === "request" && lane === "control" || options.afterEarlier) frame.r = this.sentNormalRequests;
    const ordered = kind === "request" && lane !== "background" && !options.unordered || options.afterEarlier;
    if (ordered && this.sentMovedRequests > 0) frame.b = this.sentMovedRequests;
    const json = JSON.stringify(message);
    const jsonBytes = json === void 0 ? 0 : byteLength(json);
    const encodeStamps = () => json === void 0 ? JSON.stringify(frame) : JSON.stringify({ ...frame, m: void 0 });
    let stampsJson = encodeStamps();
    let bodyBytes = json === void 0 ? byteLength(stampsJson) : 5 + jsonBytes + byteLength(stampsJson);
    let moved = false;
    if (kind === "request" && lane !== "background" && bodyBytes > BULK_REQUEST_BYTES) {
      lane = "background";
      moved = true;
      frame.r = this.sentNormalRequests;
      delete frame.b;
      if (!options.unordered) frame.o = 1;
      stampsJson = encodeStamps();
      bodyBytes = json === void 0 ? byteLength(stampsJson) : 5 + jsonBytes + byteLength(stampsJson);
    }
    const index = LANE_INDEX[lane];
    if (bodyBytes > MAX_SESSION_MESSAGE_BYTES) throw new Error("PAYLOAD_TOO_LARGE");
    if (bodyBytes >= BODY_STREAM_BYTES && json !== void 0 && this.options.openBody) {
      const key2 = this.nextBodyKey;
      const writer = this.options.openBody(lane, key2);
      if (writer) {
        this.nextBodyKey = this.nextBodyKey >= 2147483647 ? 1 : this.nextBodyKey + 1;
        const { json: text, segments } = extractSegments(message, json);
        const content = encoder.encode(text);
        const total = segments.reduce((sum, segment) => sum + segment.length, content.length);
        const { m: _message, ...stamps } = frame;
        const stub = {
          ...stamps,
          z: [key2, total],
          ...kind === "result" && options.id ? { i: options.id } : {},
          ...segments.length ? { y: [content.length, ...segments.map((segment) => segment.length)] } : {}
        };
        this.writeFrame(lane, encoder.encode(JSON.stringify(stub)));
        writer.write(content);
        for (const segment of segments) writer.write(segment);
        writer.finish();
        if (kind === "result" && options.id) {
          if (this.outgoingBodies.size >= MAX_ABANDONABLE_BODIES) this.outgoingBodies.delete(this.outgoingBodies.keys().next().value);
          this.outgoingBodies.set(options.id, { writer, key: key2 });
        }
        this.counted(kind, lane, index, moved, options);
        return lane;
      }
    }
    this.writeInlineFrame(lane, json, stampsJson, jsonBytes, bodyBytes);
    this.counted(kind, lane, index, moved, options);
    return lane;
  }
  writeInlineFrame(lane, json, stampsJson, jsonBytes, bodyBytes) {
    const bytes = new Uint8Array(4 + bodyBytes);
    new DataView(bytes.buffer).setUint32(0, bodyBytes, false);
    if (typeof encoder.encodeInto === "function") {
      if (json === void 0) {
        encoder.encodeInto(stampsJson, bytes.subarray(4));
      } else {
        bytes[4] = 123;
        bytes[5] = 34;
        bytes[6] = 109;
        bytes[7] = 34;
        bytes[8] = 58;
        encoder.encodeInto(json, bytes.subarray(9, 9 + jsonBytes));
        bytes[9 + jsonBytes] = 44;
        encoder.encodeInto(stampsJson.slice(1), bytes.subarray(10 + jsonBytes));
      }
    } else {
      const encoded = encoder.encode(json === void 0 ? stampsJson : `{"m":${json},${stampsJson.slice(1)}`);
      bytes.set(encoded, 4);
    }
    this.options.write(lane, bytes);
  }
  writeFrame(lane, body) {
    const bytes = new Uint8Array(4 + body.length);
    new DataView(bytes.buffer).setUint32(0, body.length, false);
    bytes.set(body, 4);
    this.options.write(lane, bytes);
  }
  counted(kind, lane, index, moved, options) {
    if (kind === "push") this.sentPushes[index]++;
    if (kind === "request" && lane === "normal") this.sentNormalRequests++;
    if (moved && !options.unordered) this.sentMovedRequests++;
  }
  abandonResult(id) {
    const body = this.outgoingBodies.get(id);
    if (!body) return false;
    this.outgoingBodies.delete(id);
    body.writer.abandon();
    if (!this.closed) this.writeFrame("control", encoder.encode(JSON.stringify({ c: "control", x: body.key })));
    return true;
  }
  receiveBody(key2, bytes) {
    if (this.closed || this.abandonedKeys.has(key2)) return;
    let body = this.inboundBodies.get(key2);
    if (!body) {
      if (bytes === null) return;
      if (this.inboundBodies.size >= MAX_OPEN_BODIES) {
        this.fail(new Error("AGENT_NET_SESSION_BACKLOG"));
        return;
      }
      body = { chunks: [], length: 0, ended: false };
      this.inboundBodies.set(key2, body);
    }
    if (bytes === null) {
      body.ended = true;
      this.pump();
      return;
    }
    if (body.ended) {
      this.fail(new Error("AGENT_NET_SESSION_FRAME_INVALID"));
      return;
    }
    if (!bytes.length) return;
    const retained = bytes.buffer.byteLength > bytes.byteLength * 2 ? bytes.slice() : bytes;
    body.chunks.push(retained);
    body.length += retained.length;
    this.heldBytes += retained.length;
    if (body.length > (body.total ?? MAX_SESSION_MESSAGE_BYTES)) {
      this.fail(new Error("AGENT_NET_SESSION_FRAME_TOO_LARGE"));
      return;
    }
    if (this.heldBytes > MAX_SESSION_HELD_BYTES) {
      this.fail(new Error("AGENT_NET_SESSION_BACKLOG"));
      return;
    }
    if (body.id !== void 0) this.options.onProgress?.(body.id, body.length, body.total);
    if (body.length === body.total) this.pump();
  }
  receive(lane, bytes) {
    if (this.closed) return;
    const state = this.inbound[LANE_INDEX[lane]];
    if (bytes.length) {
      state.chunks.push(bytes);
      state.length += bytes.length;
    }
    while (state.length >= 4) {
      const head = peek(state, 4);
      const length = new DataView(head.buffer, head.byteOffset, 4).getUint32(0, false);
      if (length > MAX_SESSION_MESSAGE_BYTES) {
        this.fail(new Error("AGENT_NET_SESSION_FRAME_TOO_LARGE"));
        return;
      }
      if (state.length < 4 + length) {
        if (this.options.onInlineResult && state.length >= INLINE_RESULT_PREFIX_BYTES && state.length - bytes.length < INLINE_RESULT_PREFIX_BYTES) {
          const prefix = decoder.decode(peek(state, INLINE_RESULT_PREFIX_BYTES).subarray(4));
          const id = /^\{"m":\{"t":"result","id":"([^"\\]+)",/.exec(prefix)?.[1];
          state.inlineResultId = id;
        }
        if (state.inlineResultId && bytes.length) this.options.onInlineResult?.(state.inlineResultId, false);
        break;
      }
      state.inlineResultId = void 0;
      const body = take(state, 4 + length).subarray(4);
      let frame;
      try {
        frame = JSON.parse(decoder.decode(body));
      } catch {
        this.fail(new Error("AGENT_NET_SESSION_FRAME_INVALID"));
        return;
      }
      if (!isFrame(frame, lane)) {
        this.fail(new Error("AGENT_NET_SESSION_FRAME_INVALID"));
        return;
      }
      if (frame.x !== void 0) {
        this.bodyAbandoned(frame.x);
        continue;
      }
      if (frame.z && !this.expectBody(frame)) return;
      if (frame.c === "result" && !frame.z) {
        const message = frame.m;
        if (message?.t === "result" && typeof message.id === "string") this.options.onInlineResult?.(message.id, true);
      }
      state.queue.push({ frame, bytes: length });
      this.heldBytes += length;
    }
    if (this.heldBytes + state.length > MAX_SESSION_HELD_BYTES) {
      this.fail(new Error("AGENT_NET_SESSION_BACKLOG"));
      return;
    }
    const chunkCount = state.chunks.length;
    if (chunkCount > 0) {
      const head = state.chunks[0];
      if (head.buffer.byteLength > head.byteLength * 2) state.chunks[0] = head.slice();
      if (chunkCount > 1) {
        const tail = state.chunks[chunkCount - 1];
        if (tail.buffer.byteLength > tail.byteLength * 2) state.chunks[chunkCount - 1] = tail.slice();
      }
    }
    this.pump();
  }
  close() {
    this.closed = true;
    for (const state of this.inbound) {
      state.queue.length = 0;
      state.chunks = [];
      state.length = 0;
    }
    this.inboundBodies.clear();
    this.outgoingBodies.clear();
    this.abandonedKeys.clear();
    this.heldBytes = 0;
  }
  bodyAbandoned(key2) {
    if (this.abandonedKeys.size >= MAX_ABANDONED_KEYS) this.abandonedKeys.delete(this.abandonedKeys.values().next().value);
    this.abandonedKeys.add(key2);
    const body = this.inboundBodies.get(key2);
    if (!body) return;
    this.heldBytes -= body.length;
    body.chunks = [];
    body.length = 0;
    body.ended = true;
  }
  expectBody(frame) {
    const [key2, total] = frame.z;
    let body = this.inboundBodies.get(key2);
    if (!body) {
      if (this.inboundBodies.size >= MAX_OPEN_BODIES) {
        this.fail(new Error("AGENT_NET_SESSION_BACKLOG"));
        return false;
      }
      body = { chunks: [], length: 0, ended: false };
      this.inboundBodies.set(key2, body);
    }
    if (body.total !== void 0 || body.length > total) {
      this.fail(new Error("AGENT_NET_SESSION_FRAME_INVALID"));
      return false;
    }
    body.total = total;
    if (this.abandonedKeys.has(key2)) {
      body.ended = true;
      return true;
    }
    body.id = frame.i;
    if (body.id !== void 0 && body.length > 0) this.options.onProgress?.(body.id, body.length, total);
    return true;
  }
  ready(lane, frame) {
    if (frame.z) {
      const body = this.inboundBodies.get(frame.z[0]);
      if (!body || !body.ended && body.length < frame.z[1]) return false;
    }
    if (frame.p && frame.p.some((count, index) => this.deliveredPushes[index] < count)) return false;
    if (frame.r !== void 0 && this.deliveredNormalRequests < frame.r) return false;
    if (frame.b !== void 0 && this.deliveredMovedRequests < frame.b) return false;
    return true;
  }
  pumping = false;
  pumpAgain = false;
  pump() {
    if (this.pumping) {
      this.pumpAgain = true;
      return;
    }
    this.pumping = true;
    try {
      do {
        this.pumpAgain = false;
        for (let lane = 0; lane < this.inbound.length && !this.closed; lane++) {
          const state = this.inbound[lane];
          while (!state.busy && !this.closed) {
            let pick = -1;
            for (let index = 0; index < state.queue.length; index++) {
              const entry = state.queue[index];
              if (index > 0 && entry.frame.c !== "result") break;
              if (this.ready(lane, entry.frame)) {
                pick = index;
                break;
              }
              if (entry.frame.c !== "result" || !entry.frame.z) break;
            }
            if (pick < 0) break;
            const head = pick === 0 ? state.queue.shift() : state.queue.splice(pick, 1)[0];
            this.heldBytes -= head.bytes;
            let message = head.frame.m;
            if (head.frame.z) {
              const [key2, total] = head.frame.z;
              const body = this.inboundBodies.get(key2);
              this.inboundBodies.delete(key2);
              this.heldBytes -= body.length;
              if (body.length < total) {
                this.delivered(lane, head.frame);
                this.pumpAgain = true;
                continue;
              }
              try {
                const bytes = join(body.chunks, body.length), y = head.frame.y;
                if (!y) message = JSON.parse(decoder.decode(bytes));
                else {
                  const segments = [];
                  for (let index = 1, offset = y[0]; index < y.length; offset += y[index], index++) segments.push(bytes.subarray(offset, offset + y[index]));
                  message = restoreSegments(decoder.decode(bytes.subarray(0, y[0])), segments);
                }
              } catch {
                this.fail(new Error("AGENT_NET_SESSION_FRAME_INVALID"));
                return;
              }
            }
            state.busy = true;
            let result = void 0;
            try {
              result = this.options.deliver(message, SESSION_LANES[lane]);
            } catch {
              result = void 0;
            }
            if (result && typeof result.then === "function") {
              const settle = () => {
                this.delivered(lane, head.frame);
                this.pump();
              };
              result.then(settle, settle);
            } else {
              this.delivered(lane, head.frame);
              this.pumpAgain = true;
            }
          }
        }
      } while (this.pumpAgain && !this.closed);
    } finally {
      this.pumping = false;
    }
  }
  delivered(lane, frame) {
    this.inbound[lane].busy = false;
    if (frame.c === "push") this.deliveredPushes[lane]++;
    if (frame.c === "request" && lane === LANE_INDEX.normal) this.deliveredNormalRequests++;
    if (frame.c === "request" && frame.o === 1) this.deliveredMovedRequests++;
  }
  fail(error) {
    if (this.closed) return;
    this.close();
    this.options.onError(error);
  }
};
function join(chunks, length) {
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
function peek(state, count) {
  const first = state.chunks[0];
  if (first.length >= count) return first.subarray(0, count);
  const out = new Uint8Array(count);
  let filled = 0;
  for (const chunk of state.chunks) {
    const part = chunk.subarray(0, count - filled);
    out.set(part, filled);
    filled += part.length;
    if (filled === count) break;
  }
  return out;
}
function take(state, count) {
  state.length -= count;
  const first = state.chunks[0];
  if (first.length >= count) {
    if (first.length === count) state.chunks.shift();
    else state.chunks[0] = first.subarray(count);
    return first.subarray(0, count);
  }
  const out = new Uint8Array(count);
  let filled = 0, used = 0;
  while (filled < count) {
    const chunk = state.chunks[used];
    const part = chunk.subarray(0, count - filled);
    out.set(part, filled);
    filled += part.length;
    if (part.length === chunk.length) used++;
    else state.chunks[used] = chunk.subarray(part.length);
  }
  state.chunks.splice(0, used);
  return out;
}

// packages/agent-net/src/session/peer.ts
var SENDS = {
  call: /* @__PURE__ */ new Set(["open", "invoke", "cancel", "close"]),
  serve: /* @__PURE__ */ new Set(["accept", "reject", "result", "push", "close"])
};
var RECEIVES = { call: SENDS.serve, serve: SENDS.call };
var RESULT_STALL_MS = 15e3;
var EXPIRED_BEFORE_DELIVERY = "request expired before delivery";
var MAX_CANCELLED_REQUESTS = 1024;
var MAX_RESULT_CLOCK_ANCHOR_RTT_MS = 2e3;
var nextId = 0;
var newId = () => `s${Date.now().toString(36)}-${(++nextId).toString(36)}`;
var newSessionRequestId = newId;
var SessionPeer = class {
  constructor(options) {
    this.options = options;
    this.canStartRequest = options.canStartRequest;
    const openBody = options.bodies ? options.wire.openBody?.bind(options.wire) : void 0;
    this.lanes = new SessionLanes({
      write: (lane, bytes) => options.wire.write(lane, bytes),
      deliver: (message, lane) => this.deliver(message, lane),
      onError: (error) => this.dispose(error.message),
      ...openBody ? { openBody } : {},
      onProgress: (id, received, total) => this.progress(id, received >= total),
      onInlineResult: (id, complete) => {
        this.resultStarted(id);
        this.reportResultProgress(id, complete);
      }
    });
    options.wire.onData((lane, bytes) => {
      this.receivedAt = performance.now();
      this.lanes.receive(lane, bytes);
    });
    options.wire.onBody?.((key2, bytes) => {
      this.receivedAt = performance.now();
      this.lanes.receiveBody(key2, bytes);
    });
    options.wire.onDrain?.(() => options.onDrain?.());
  }
  lanes;
  pending = /* @__PURE__ */ new Map();
  opening = /* @__PURE__ */ new Map();
  inboundLane = /* @__PURE__ */ new Map();
  broken = null;
  cancelled = /* @__PURE__ */ new Set();
  receivedAt = 0;
  cancelledInFlight = /* @__PURE__ */ new Set();
  lagFloor = null;
  peerClockLowerBound;
  canStartRequest;
  get bufferedAmount() {
    return this.options.wire.bufferedAmount;
  }
  get closedReason() {
    return this.broken;
  }
  open(payload, timeoutMs, onSettled) {
    const fail = (error) => {
      onSettled?.({ error });
      return Promise.reject(error);
    };
    if (this.broken) return fail(new SessionError(this.broken, "session closed"));
    if (!this.maySend("open")) return fail(forbidden("open"));
    const id = newId();
    return new Promise((resolve, reject) => {
      const accepted = (opened) => {
        onSettled?.({ opened });
        resolve(opened);
      };
      const refused = (error) => {
        onSettled?.({ error });
        reject(error);
      };
      const sentAt = performance.now();
      const timer = setTimeout(() => {
        this.opening.delete(id);
        refused(new SessionError("LINK_TIMEOUT", "no answer to session open"));
      }, timeoutMs);
      this.opening.set(id, { resolve: accepted, reject: refused, timer, sentAt });
      try {
        this.send("control", "control", { t: "open", id, payload });
      } catch (error) {
        if (!this.opening.delete(id)) return;
        clearTimeout(timer);
        refused(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }
  accept(id, payload) {
    this.send("control", "control", { t: "accept", id, payload, at: performance.now() });
  }
  reject(id, code, message) {
    this.send("control", "control", { t: "reject", id, code, message });
  }
  close(reason) {
    if (!this.broken) this.send("control", "control", { t: "close", reason }, { afterEarlier: true });
  }
  presence(payload) {
    if (!this.broken) this.send("control", "control", { t: "presence", payload });
  }
  request(channel2, args, options = {}) {
    const settled = (result) => {
      options.onSettled?.(result);
      return Promise.resolve(result);
    };
    if (this.broken) return settled(failure(this.broken, "session closed"));
    if (!this.maySend("invoke")) return settled(failure("FORBIDDEN", forbidden("invoke").message));
    const id = options.id ?? newId();
    if (this.pending.has(id)) return settled(failure("NOT_SENT", "request id already in flight on this session"));
    const lane = options.lane ?? this.options.laneFor(channel2, options.background);
    return new Promise((done) => {
      const now = performance.now();
      const resolve = (result) => {
        options.onSettled?.(result);
        done(result);
      };
      const entry = {
        resolve,
        timer: null,
        written: false,
        sentAt: now,
        onResultStarted: options.onResultStarted,
        onResultProgress: options.onResultProgress
      };
      const timeoutMs = options.timeoutMs;
      if (timeoutMs !== void 0) {
        entry.timer = setTimeout(() => this.expire(id, entry, `no result within ${timeoutMs}ms`), timeoutMs);
      }
      this.pending.set(id, entry);
      try {
        const deadline = timeoutMs !== void 0 && this.peerClockLowerBound !== void 0 ? now + timeoutMs + this.peerClockLowerBound : void 0;
        this.send(
          lane,
          "request",
          {
            t: "invoke",
            id,
            channel: channel2,
            args,
            ...options.extra ? { x: options.extra } : {},
            at: Math.round(now),
            ...timeoutMs !== void 0 ? { ms: timeoutMs } : {},
            ...deadline !== void 0 ? { deadline } : {}
          },
          { unordered: options.unordered }
        );
        entry.written = true;
      } catch (error) {
        this.settle(id, failure(error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? "PAYLOAD_TOO_LARGE" : "NOT_SENT", String(error)));
      }
    });
  }
  respond(id, result) {
    if (this.cancelledInFlight.delete(id)) {
      this.inboundLane.delete(id);
      this.options.onResultDropped?.(id);
      return;
    }
    const lane = this.inboundLane.get(id) ?? "normal";
    this.send(lane, "result", { t: "result", id, result, at: performance.now() }, { id });
    this.inboundLane.delete(id);
  }
  cancelRequest(id) {
    const entry = this.pending.get(id);
    if (entry) this.expire(id, entry, "request was cancelled");
  }
  expire(id, entry, message) {
    if (this.pending.get(id) !== entry) return;
    this.pending.delete(id);
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.written && !this.broken) {
      try {
        this.send("control", "control", { t: "cancel", id });
      } catch {
      }
    }
    entry.resolve(failure("INVOKE_TIMEOUT", message));
  }
  resultStarted(id, entry = this.pending.get(id)) {
    if (!entry?.onResultStarted) return;
    const notify = entry.onResultStarted;
    entry.onResultStarted = void 0;
    queueMicrotask(() => {
      if (this.pending.get(id) === entry) notify();
    });
  }
  reportResultProgress(id, complete, entry = this.pending.get(id)) {
    if (!entry?.onResultProgress) return;
    const now = performance.now();
    if (!complete && entry.progressNotifiedAt !== void 0 && now - entry.progressNotifiedAt < 500) return;
    entry.progressNotifiedAt = now;
    const notify = entry.onResultProgress;
    if (complete) entry.onResultProgress = void 0;
    queueMicrotask(() => {
      if (this.pending.get(id) === entry) notify(complete);
    });
  }
  progress(id, complete) {
    const entry = this.pending.get(id);
    if (!entry) return;
    const first = entry.progressAt === void 0;
    entry.progressAt = performance.now();
    entry.complete ||= complete;
    this.reportResultProgress(id, complete, entry);
    if (!first) return;
    this.resultStarted(id, entry);
    if (!entry.timer) return;
    clearTimeout(entry.timer);
    const check = () => {
      const idle = performance.now() - (entry.complete ? Math.max(entry.progressAt, this.receivedAt) : entry.progressAt);
      if (idle >= RESULT_STALL_MS) this.expire(id, entry, `result stalled for ${RESULT_STALL_MS}ms`);
      else entry.timer = setTimeout(check, RESULT_STALL_MS - idle);
    };
    entry.timer = setTimeout(check, RESULT_STALL_MS);
  }
  push(channel2, payload) {
    this.send("normal", "push", { t: "push", channel: channel2, payload });
  }
  dispose(code) {
    if (this.broken) return;
    this.broken = code;
    this.lanes.close();
    const writtenCode = code === "SESSION_REPLACED" ? "SESSION_REPLACED" : "DEVICE_OFFLINE";
    for (const [id, entry] of this.pending) {
      if (entry.timer) clearTimeout(entry.timer);
      this.pending.delete(id);
      entry.resolve(failure(entry.written ? writtenCode : "NOT_SENT", `session ${code}`));
    }
    for (const [id, open] of this.opening) {
      clearTimeout(open.timer);
      this.opening.delete(id);
      open.reject(new SessionError(writtenCode, `session ${code}`));
    }
    this.inboundLane.clear();
    this.cancelledInFlight.clear();
    this.options.onBroken?.(code);
  }
  send(lane, kind, message, options) {
    if (this.broken) throw new SessionError(this.broken, "session closed");
    if (!this.maySend(message.t)) throw forbidden(message.t);
    return this.lanes.send(lane, kind, message, options);
  }
  maySend(type) {
    const role = this.options.role ?? "both";
    return role === "both" || SENDS[role].has(type);
  }
  observePeerClock(source, peerAt, recvMono, sentMono) {
    if (typeof peerAt !== "number" || !Number.isFinite(peerAt)) return;
    const sampleLower = peerAt - recvMono;
    const sampleUpper = sentMono !== void 0 ? peerAt - sentMono : void 0;
    const tightSample = sentMono !== void 0 && recvMono - sentMono <= MAX_RESULT_CLOCK_ANCHOR_RTT_MS;
    if (this.peerClockLowerBound !== void 0 && sampleUpper !== void 0 && this.peerClockLowerBound > sampleUpper) {
      this.peerClockLowerBound = sampleLower;
      return;
    }
    if (this.peerClockLowerBound === void 0) {
      if (source === "accept" || tightSample) this.peerClockLowerBound = sampleLower;
      return;
    }
    if (sampleLower > this.peerClockLowerBound) {
      this.peerClockLowerBound = sampleLower;
    }
  }
  isExpired(message) {
    if (typeof message.deadline === "number" && Number.isFinite(message.deadline)) {
      return performance.now() >= message.deadline;
    }
    const arrivedLag = lag(message);
    if (arrivedLag === null) return false;
    this.lagFloor = this.lagFloor === null ? arrivedLag : Math.min(this.lagFloor, arrivedLag);
    return typeof message.ms === "number" && arrivedLag - this.lagFloor >= message.ms;
  }
  settle(id, result) {
    const entry = this.pending.get(id);
    if (!entry) return;
    this.pending.delete(id);
    if (entry.timer) clearTimeout(entry.timer);
    entry.resolve(result);
  }
  deliver(message, arrivedOn) {
    const role = this.options.role ?? "both";
    if (role !== "both" && !RECEIVES[role].has(message?.t)) return;
    switch (message?.t) {
      case "invoke": {
        if (typeof message.id !== "string" || typeof message.channel !== "string" || !Array.isArray(message.args)) return;
        if (this.cancelled.delete(message.id)) return;
        if (this.isExpired(message)) {
          if (this.maySend("result") && !this.broken) {
            try {
              this.send(arrivedOn, "result", {
                t: "result",
                id: message.id,
                result: failure("INVOKE_TIMEOUT", EXPIRED_BEFORE_DELIVERY),
                at: performance.now()
              });
            } catch {
            }
          }
          return;
        }
        const onRequest = this.options.onRequest;
        if (!onRequest) return;
        this.inboundLane.set(message.id, arrivedOn);
        const extra = message.x && typeof message.x === "object" && !Array.isArray(message.x) ? message.x : void 0;
        try {
          const pending = onRequest({ id: message.id, channel: message.channel, args: message.args, lane: arrivedOn, ...extra ? { extra } : {} });
          if (pending && typeof pending.then === "function") {
            return Promise.resolve(pending).catch((error) => {
              this.inboundLane.delete(message.id);
              this.cancelledInFlight.delete(message.id);
              throw error;
            });
          }
          return pending;
        } catch (error) {
          this.inboundLane.delete(message.id);
          this.cancelledInFlight.delete(message.id);
          throw error;
        }
      }
      case "result": {
        const entry = this.pending.get(message.id);
        this.observePeerClock("result", message.at, performance.now(), entry?.sentAt);
        this.settle(message.id, message.result);
        return;
      }
      case "push":
        return this.options.onPush?.(message.channel, message.payload);
      case "open":
        return this.options.onOpen?.(message.id, message.payload);
      case "accept":
      case "reject": {
        const open = this.opening.get(message.id);
        if (!open) return;
        this.opening.delete(message.id);
        clearTimeout(open.timer);
        if (message.t === "accept") {
          this.observePeerClock("accept", message.at, performance.now(), open.sentAt);
          open.resolve(message.payload);
        } else open.reject(new SessionError(message.code, message.message));
        return;
      }
      case "cancel": {
        if (typeof message.id !== "string") return;
        if (this.lanes.abandonResult(message.id)) return;
        if (this.inboundLane.has(message.id)) {
          if (this.options.bodies) {
            if (this.cancelledInFlight.size >= MAX_CANCELLED_REQUESTS) this.cancelledInFlight.delete(this.cancelledInFlight.values().next().value);
            this.cancelledInFlight.add(message.id);
          }
          return;
        }
        if (this.cancelled.size >= MAX_CANCELLED_REQUESTS) this.cancelled.delete(this.cancelled.values().next().value);
        this.cancelled.add(message.id);
        return;
      }
      case "close":
        return this.options.onClose?.(message.reason);
      case "presence":
        return this.options.onPresence?.(message.payload);
    }
  }
};
function lag(message) {
  return typeof message.at === "number" && Number.isFinite(message.at) ? performance.now() - message.at : null;
}
var SessionError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
};
var failure = (code, message) => ({ ok: false, error: { code, message } });
var forbidden = (type) => new SessionError("FORBIDDEN", `this side of a one-way session does not send ${type}`);

// packages/agent-net/src/session/returnTraffic.ts
var WINDOW_MS = 3e4;
var TOP_CHANNELS = 8;
var MAX_ROUTES = 4;
var MAX_REVERSIBLE_REPLIES = 4096;
var DIRECT_PUSH_CHANNELS = /* @__PURE__ */ new Set([DL_VOICE_CALL_EVENT_CHANNEL, FILE_BROWSER_EVENT_CHANNEL, MAKER_EVENT_BATCH_CHANNEL]);
function returnTrafficKind(payload) {
  if (!payload.ok) return "failed";
  if (payload.transfer?.notModified) return "notModified";
  return payload.transfer?.delta ? "delta" : "full";
}
function channelLabel(channel2) {
  if (!channel2) return "unknown";
  return PUSH_FORWARD_ALLOWLIST.has(channel2) || DIRECT_PUSH_CHANNELS.has(channel2) ? channel2 : diagnosticChannel(channel2);
}
function add(into, from) {
  for (const key2 of Object.keys(from)) into[key2] = (into[key2] ?? 0) + (from[key2] ?? 0);
}
var ReturnTrafficSummary = class {
  constructor(emit) {
    this.emit = emit;
  }
  routes = /* @__PURE__ */ new Map();
  replies = /* @__PURE__ */ new Map();
  droppedBeforeRecord;
  timer;
  startedAt = 0;
  record(sample) {
    const route = this.route(diagnosticRef(sample.dst), sample.path ?? "unknown");
    route.maxWaitingBytes = Math.max(route.maxWaitingBytes, sample.waitingBytes);
    route.maxBufferedBytes = Math.max(route.maxBufferedBytes, sample.bufferedBytes);
    const channel2 = channelLabel(sample.channel);
    let counts = route.channels.get(channel2);
    if (!counts) route.channels.set(channel2, counts = { approxBytes: 0 });
    counts.approxBytes += sample.approxBytes;
    counts[sample.kind] = (counts[sample.kind] ?? 0) + 1;
    if (sample.sizeTruncated) counts.undersized = (counts.undersized ?? 0) + 1;
    if (sample.requestId !== void 0) {
      const key2 = `${sample.dst}\0${sample.requestId}`;
      this.remember(key2, counts, sample);
      if (this.droppedBeforeRecord === key2) this.unsent(sample.dst, sample.requestId);
      this.droppedBeforeRecord = void 0;
    }
    if (this.timer) return;
    this.startedAt = performance.now();
    this.timer = setTimeout(() => this.flush(), WINDOW_MS);
    this.timer.unref?.();
  }
  unsent(dst, requestId) {
    try {
      const key2 = `${dst}\0${requestId}`;
      const undo = this.replies.get(key2);
      this.droppedBeforeRecord = undo ? void 0 : key2;
      undo?.();
      this.replies.delete(key2);
    } catch {
    }
  }
  flush() {
    clearTimeout(this.timer);
    this.timer = void 0;
    const elapsedMs = Math.round(performance.now() - this.startedAt);
    const routes = [...this.routes.values()];
    this.routes.clear();
    this.replies.clear();
    this.droppedBeforeRecord = void 0;
    for (const { dst, path, maxWaitingBytes, maxBufferedBytes, channels } of routes) {
      const ranked = [...channels].sort((a, b) => b[1].approxBytes - a[1].approxBytes);
      const total = { approxBytes: 0 };
      for (const [, counts] of ranked) add(total, counts);
      const rest = ranked.slice(TOP_CHANNELS);
      const omitted = { approxBytes: 0 };
      for (const [, counts] of rest) add(omitted, counts);
      try {
        this.emit(`agent-net return traffic ${JSON.stringify({
          dst,
          path,
          elapsedMs,
          maxWaitingBytes,
          maxBufferedBytes,
          total,
          channels: Object.fromEntries(ranked.slice(0, TOP_CHANNELS)),
          ...rest.length ? { omitted: { channels: rest.length, ...omitted } } : {}
        })}`);
      } catch {
      }
    }
  }
  remember(key2, counts, { kind, approxBytes, sizeTruncated }) {
    if (this.replies.size >= MAX_REVERSIBLE_REPLIES) this.replies.delete(this.replies.keys().next().value);
    this.replies.set(key2, () => {
      counts.approxBytes -= approxBytes;
      counts[kind] -= 1;
      if (sizeTruncated) counts.undersized -= 1;
      counts.unsent = (counts.unsent ?? 0) + 1;
    });
  }
  route(ref, path) {
    const known = this.routes.get(`${ref}:${path}`);
    if (known) return known;
    const dst = this.routes.size < MAX_ROUTES ? ref : "other";
    const key2 = `${dst}:${path}`;
    let route = this.routes.get(key2);
    if (!route) this.routes.set(key2, route = { dst, path, maxWaitingBytes: 0, maxBufferedBytes: 0, channels: /* @__PURE__ */ new Map() });
    return route;
  }
};

// packages/agent-net/src/session/peerLinks.ts
var SESSION_INVOKE_REPLAY = Symbol("session invoke replay");
var PEER_LINK_CONNECTION_METHODS = [
  "connectNow",
  "restartConnection",
  "restartConnections",
  "suspendConnectionsForSystemSleep",
  "endSystemSleepHold",
  "connectAllNow",
  "notifyNetworkChanged",
  "waitUntilOnline",
  "getStatus",
  "hasOnlineConnection",
  "onStatusChange",
  "getConnectionEpoch",
  "getConnectionIssue",
  "onConnectionIssue",
  "onPresenceChanged",
  "sendPresence",
  "hasServerCapability",
  "getSelfDeviceId",
  "sendNotify",
  "onSeparateCrossAccountStatus",
  "onSeparateCrossAccountIssue"
];
var PEER_LINK_DEVICE_LINK_TRANSPORT_METHODS = [
  "attachDirectPath",
  "getPeerPath",
  "hasOfflineDirectPath",
  "peekOfflineDirectPath",
  "onPeerPathChanged",
  "getRelayRttMs",
  "onReliableFrameBeforeLink",
  "onPeerTransportReset",
  "onTransportAttestationRejected",
  "confirmRelayForPeerTimeout",
  "retireInboundPendingFrames",
  "scrubUnauthorizedPending"
];

// packages/agent-net/src/session/sessionLinks.ts
function agentNetSessionLane(channel2, background) {
  const priority = resolveInvokePriority(channel2, background);
  return priority === "interactive" ? "control" : priority === "background" ? "background" : "normal";
}
var REMOTE_DESKTOP_CONTROL_OPS = /* @__PURE__ */ new Set([
  "capabilities",
  "screens",
  "permissions",
  "start",
  "offer",
  "ice",
  "heartbeat",
  "input",
  "stop"
]);
function agentNetRequestLane(channel2, args) {
  const op = args?.[0]?.op;
  return channel2 === REMOTE_DESKTOP_CHANNEL && typeof op === "string" && REMOTE_DESKTOP_CONTROL_OPS.has(op) || resolveInvokePriority(channel2, void 0, args) === "interactive" ? "control" : void 0;
}
var QUEUE_DEPTH_UNIT_BYTES = 32 * 1024;
var SEND_BACKLOG_LIMIT_BYTES = 32 * 1024 * 1024;
var MAX_MESSAGE_BYTES = 15 * 1024 * 1024;
var DEFAULT_REQUEST_TIMEOUT_MS = 3e4;
var SESSION_GRACE_MIN_MS = 250;
var SESSION_GRACE_MAX_MS = 1500;
var RELAY_SESSION_GRACE_MAX_MS = 4e3;
var MAX_TRACKED_REQUESTS = 4096;
var MAX_TRACKED_OFFERS = 16;
var SESSION_REPLACE_GRACE_MS = 5e3;
var READ_REPLACE_WAIT_MS = 5e3;
var SLOW_REQUEST_LOG_MS = 1e3;
var CONTROL_OPEN_STALL_MS = 4e3;
var READ_STALL_WINDOW_MS = 4e3;
var SINGLE_FILE_STALL_MS = 8e3;
var WATCHED_READ_CHANNELS = /* @__PURE__ */ new Set([
  "local-db:sessions:list",
  "local-db:sessions:get",
  "local-db:messages:view",
  "maker:model-catalog:read",
  "maker:remote-resources:list",
  "maker:session-background-activity",
  "git-context:pr-status",
  "git-context:mr-status"
]);
var DIRECT_NULL_RTT_STALL_MS = 3e3;
var DIRECT_STALL_REPORT_COOLDOWN_MS = 5e3;
var SUSPEND_WAKE_ELAPSED_FLOOR_MS = 6e4;
var SESSION_UNLINKED_PUSH_CHANNELS = /* @__PURE__ */ new Set(["device-link:voice:dictionary:sync-state"]);
function isSessionUnlinkedPushChannel(channel2) {
  return isUnlinkedPushChannel(channel2) || SESSION_UNLINKED_PUSH_CHANNELS.has(channel2);
}
var CONNECT_WAIT_MS = 8e3;
var ATTESTED_SESSION_WAIT_MS = 3e3;
var transportFailure = {
  NOT_SENT: "LINK_NOT_OPEN",
  INVOKE_TIMEOUT: "INVOKE_TIMEOUT",
  LINK_TIMEOUT: "INVOKE_TIMEOUT",
  DEVICE_OFFLINE: "DEVICE_OFFLINE",
  SESSION_REPLACED: "DEVICE_OFFLINE",
  PAYLOAD_TOO_LARGE: "PAYLOAD_TOO_LARGE",
  UNAUTHORIZED: "ACCESS_REVOKED"
};
function expiredBeforeDelivery(outcome) {
  return !outcome.ok && outcome.error.code === "INVOKE_TIMEOUT" && outcome.error.message === EXPIRED_BEFORE_DELIVERY;
}
function linkNotOpenError(message, inFlight = false) {
  const error = new DeviceLinkError("LINK_NOT_OPEN", message);
  error.inFlight = inFlight;
  return error;
}
function toDeviceLinkError(code, message) {
  return new DeviceLinkError(transportFailure[code] ?? code, message);
}
function isRecord2(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function mergeCapabilities(current, additions) {
  const result = Array.isArray(current) ? current.filter((value) => typeof value === "string") : [];
  for (const addition of additions) if (!result.includes(addition)) result.push(addition);
  return result;
}
var roughBudget = () => ({ nodes: 2e4 });
function roughBytes(value, budget = roughBudget()) {
  if (typeof value === "string") return value.length + 2;
  if (value === null || typeof value !== "object") return 8;
  if (--budget.nodes < 0) return 0;
  let total = 2;
  if (Array.isArray(value)) {
    for (const item of value) total += roughBytes(item, budget) + 1;
    return total;
  }
  for (const key2 in value) total += key2.length + 3 + roughBytes(value[key2], budget);
  return total;
}
var AgentNetSessionLinks = class {
  constructor(options) {
    this.options = options;
    this.stallDiagnostics = new StallDiagnostics((message) => options.log.info(message));
    this.returnTraffic = options.onReturnTraffic && new ReturnTrafficSummary((line) => options.onReturnTraffic?.(line));
    this.scheduler = new InvokeScheduler(
      (peer) => (this.live(peer)?.bufferedAmount ?? 0) > SEND_BACKLOG_LIMIT_BYTES / 4,
      (dst, reason, snapshot) => {
        const peer = this.peers.get(dst);
        if (peer) this.maybeWatchDirectNullRtt(dst, peer);
        this.stallDiagnostics.record("admission", {
          dst: diagnosticRef(dst),
          reason,
          ...snapshot,
          transport: {
            session: this.sessionStreamId(dst),
            path: this.options.path?.(dst) ?? null,
            rttMs: this.options.rttMs?.(dst) ?? null,
            bufferedBytes: this.live(dst)?.bufferedAmount ?? 0
          }
        });
      }
    );
    this.invokeResultCache = new InvokeResultCache(options.transferCodec);
  }
  peers = /* @__PURE__ */ new Map();
  frameHandlers = /* @__PURE__ */ new Set();
  routeHandlers = /* @__PURE__ */ new Set();
  acceptedHandlers = /* @__PURE__ */ new Set();
  releasedHandlers = /* @__PURE__ */ new Set();
  progressHandlers = /* @__PURE__ */ new Set();
  remoteControlDisabled = /* @__PURE__ */ new Set();
  pushDeflateRejected = /* @__PURE__ */ new Set();
  stallDiagnostics;
  returnTraffic;
  scheduler;
  listingReadCoalescer = new RemoteListingReadCoalescer(() => performance.now());
  retiredReadInvokes = new RetiredInvokeTracker();
  invokeResultCache;
  inboundTransfer = new InboundInvokeTransferOptions();
  deltaBases = new InvokeDeltaBases();
  messageReuse = new SessionMessageReuse();
  historyViewDelta = new HistoryViewDeltaCache();
  sessionWaits = /* @__PURE__ */ new Map();
  sessionCapablePeers = /* @__PURE__ */ new Set();
  reopenWaiters = /* @__PURE__ */ new Map();
  streamIds = /* @__PURE__ */ new WeakMap();
  streamCounter = 0;
  diagnosticCounter = 0;
  stopped = false;
  available(deviceId) {
    return !this.stopped && !!this.live(deviceId);
  }
  peerRttMs(deviceId) {
    return this.options.rttMs?.(deviceId) ?? null;
  }
  sessionStreamId(deviceId) {
    const session = this.stopped ? null : this.live(deviceId);
    return session && this.streamIdFor(session);
  }
  ownsOutbound(deviceId) {
    return this.peers.get(deviceId)?.outbound !== void 0 && this.peers.get(deviceId).outbound !== "idle";
  }
  ownsInbound(deviceId) {
    const peer = this.peers.get(deviceId);
    return !!peer && (peer.inbound || peer.offers.size > 0);
  }
  getInboundSessionToken(deviceId) {
    const peer = this.peers.get(deviceId);
    return peer?.inbound ? peer.inboundSessionToken : void 0;
  }
  hasInboundReplaceGrace(deviceId) {
    return this.peers.get(deviceId)?.pendingReplaceOffline?.hadInbound === true;
  }
  ownsLinkOpen(deviceId, requestId) {
    return this.peers.get(deviceId)?.offers.has(requestId) === true;
  }
  ownsRequest(deviceId, requestId) {
    return this.peers.get(deviceId)?.requests.has(requestId) === true;
  }
  knows(deviceId) {
    return this.ownsOutbound(deviceId) || this.ownsInbound(deviceId) || this.peers.get(deviceId)?.outboundLost === true;
  }
  involves(deviceId) {
    return this.knows(deviceId) || this.options.agentNetPeer?.(deviceId) != null;
  }
  knowsOutbound(deviceId) {
    const peer = this.peers.get(deviceId);
    return this.ownsOutbound(deviceId) || peer?.outboundLost === true || peer?.outboundClosed === true;
  }
  ownsGeneration(deviceId) {
    return this.ownsOutbound(deviceId) || this.ownsInbound(deviceId) || this.peers.get(deviceId)?.linkOnSession === true;
  }
  noteDeviceLinkLink(deviceId, direction) {
    const peer = this.peers.get(deviceId);
    if (!peer) return;
    this.clearReplaceGrace(peer);
    peer.linkOnSession = false;
    if (direction === "inbound") peer.inboundSessionToken = void 0;
    if (direction === "outbound") {
      peer.pendingSubscriptions.clear();
      peer.outboundLost = false;
      peer.outboundClosed = false;
      this.notifyReopen(deviceId);
    }
  }
  sessionPendingMs(deviceId) {
    if (this.stopped || this.available(deviceId)) return 0;
    const connectedAt = this.options.connectedAt?.(deviceId);
    if (connectedAt == null) return 0;
    const relayed = this.options.path?.(deviceId) === "relay";
    const rtt = this.options.rttMs?.(deviceId);
    const grace = relayed ? RELAY_SESSION_GRACE_MAX_MS : rtt == null ? SESSION_GRACE_MAX_MS : Math.min(SESSION_GRACE_MAX_MS, SESSION_GRACE_MIN_MS + 4 * rtt);
    return Math.max(0, grace - (performance.now() - connectedAt));
  }
  sessionWait(deviceId) {
    if (this.stopped || this.available(deviceId)) return null;
    if (isScopedPeer(deviceId)) return this.options.agentNetPeer?.(deviceId) ? this.prepareSession(deviceId) : null;
    const pendingMs = this.sessionPendingMs(deviceId);
    if (pendingMs > 0) return this.routeWait(deviceId, pendingMs).promise;
    if (this.options.connectedAt?.(deviceId) != null) return null;
    return this.options.agentNetPeer?.(deviceId) === "online" && this.options.connect ? this.connectFirst(deviceId) : null;
  }
  async openAttested(dst, payload, timeoutMs, primary, options) {
    options?.preSend?.();
    if (this.stopped) return primary();
    if (isScopedPeer(dst)) {
      const waitMs2 = this.options.path?.(dst) === "relay" ? RELAY_SESSION_GRACE_MAX_MS : ATTESTED_SESSION_WAIT_MS;
      const deadline2 = performance.now() + waitMs2;
      while (!this.stopped && !this.available(dst) && performance.now() < deadline2) {
        if (this.options.agentNetPeer?.(dst) !== "online") break;
        if (this.options.connectedAt?.(dst) != null && this.sessionPendingMs(dst) === 0) break;
        const remaining = deadline2 - performance.now();
        if (remaining <= 0) break;
        if (this.options.connect && this.options.connectedAt?.(dst) == null) {
          await this.prepareSession(dst, Math.min(CONNECT_WAIT_MS, remaining), remaining);
          options?.preSend?.();
          if (this.available(dst) || this.stopped) break;
          if (this.options.connectedAt?.(dst) != null && this.sessionPendingMs(dst) === 0) break;
          const afterConnect = deadline2 - performance.now();
          if (afterConnect > 0) {
            await this.awaitSession(dst, Math.min(150, afterConnect));
            options?.preSend?.();
          }
        } else {
          await this.awaitSession(dst, Math.min(100, remaining));
          options?.preSend?.();
        }
      }
      options?.preSend?.();
      if (!this.available(dst)) return primary();
      this.options.log.debug(`agent-net session took the attested re-open peer=${shortDeviceRef(dst)}`);
      return this.openLink(dst, payload, timeoutMs, options);
    }
    const waitMs = this.options.path?.(dst) === "relay" ? RELAY_SESSION_GRACE_MAX_MS : ATTESTED_SESSION_WAIT_MS;
    const deadline = performance.now() + waitMs;
    let connectTriggered = false;
    while (!this.stopped && !this.available(dst) && performance.now() < deadline) {
      if (this.options.connectedAt?.(dst) != null && this.sessionPendingMs(dst) === 0) break;
      if (!connectTriggered && this.options.connect && this.options.connectedAt?.(dst) == null) {
        connectTriggered = true;
        try {
          void this.options.connect(dst).catch(() => false);
        } catch {
        }
      }
      await this.awaitSession(dst, Math.min(100, deadline - performance.now()));
      options?.preSend?.();
    }
    options?.preSend?.();
    if (!this.available(dst)) return primary();
    this.options.log.debug(`agent-net session took the attested re-open peer=${shortDeviceRef(dst)}`);
    return this.openLink(dst, payload, timeoutMs, options);
  }
  connectFirst(deviceId) {
    const initialGraceMs = this.sessionCapablePeers.has(deviceId) || this.options.path?.(deviceId) !== "direct" ? RELAY_SESSION_GRACE_MAX_MS : SESSION_GRACE_MAX_MS;
    const deadline = performance.now() + initialGraceMs;
    const current = this.routeWait(deviceId, initialGraceMs);
    if (current.kind === "dial") return current.promise;
    current.kind = "dial";
    void this.options.connect(deviceId).then((connected) => {
      if (!this.sessionWaits.get(deviceId)?.has(current)) return;
      if (!connected || this.available(deviceId)) {
        current.release();
        return;
      }
      if (this.options.connectedAt?.(deviceId) == null) return;
      const pending = Math.min(this.sessionPendingMs(deviceId), Math.max(0, deadline - performance.now()));
      if (pending > 0) current.until(pending);
      else current.release();
    }, current.release);
    return current.promise;
  }
  async prepareSession(deviceId, connectWaitMs = CONNECT_WAIT_MS, totalBudgetMs) {
    if (this.stopped || this.available(deviceId) || !this.options.connect) return;
    const deadline = totalBudgetMs === void 0 ? void 0 : performance.now() + Math.max(0, totalBudgetMs);
    const dialBudget = deadline === void 0 ? connectWaitMs : Math.min(connectWaitMs, Math.max(0, deadline - performance.now()));
    if (dialBudget <= 0) return;
    let connected = false;
    let timer;
    try {
      connected = await Promise.race([
        this.options.connect(deviceId),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(false), Math.max(0, dialBudget));
          timer.unref?.();
        })
      ]);
    } catch {
      return;
    } finally {
      clearTimeout(timer);
    }
    if (!connected || this.stopped || this.available(deviceId)) return;
    const pending = this.sessionPendingMs(deviceId);
    const wait = deadline === void 0 ? pending : Math.min(pending, Math.max(0, deadline - performance.now()));
    if (wait > 0) await this.awaitSession(deviceId, wait);
  }
  awaitSession(deviceId, timeoutMs) {
    return this.createSessionWait(deviceId, timeoutMs, "budget").promise;
  }
  routeWait(deviceId, timeoutMs) {
    const waits = this.sessionWaits.get(deviceId);
    if (waits) {
      for (const wait of waits) if (wait.kind !== "budget") return wait;
    }
    return this.createSessionWait(deviceId, timeoutMs, "route");
  }
  createSessionWait(deviceId, timeoutMs, kind) {
    const waits = this.sessionWaits.get(deviceId) ?? /* @__PURE__ */ new Set();
    let resolve;
    let timer;
    const promise = new Promise((done) => {
      resolve = done;
    });
    const wait = {
      promise,
      kind,
      release: () => {
        if (!waits.delete(wait)) return;
        clearTimeout(timer);
        if (!waits.size) this.sessionWaits.delete(deviceId);
        resolve();
      },
      until: (ms) => {
        clearTimeout(timer);
        timer = setTimeout(wait.release, Math.ceil(Math.max(0, ms)));
      }
    };
    wait.until(timeoutMs);
    waits.add(wait);
    this.sessionWaits.set(deviceId, waits);
    return wait;
  }
  handlers(deviceId) {
    this.sessionCapablePeers.add(deviceId);
    this.options.log.info(`agent-net session ready peer=${shortDeviceRef(deviceId)}`);
    const waiting = this.sessionWaits.get(deviceId);
    if (waiting) for (const wait of waiting) queueMicrotask(wait.release);
    const lost = this.peers.get(deviceId);
    if (lost?.outboundLost && lost.outbound === "idle" && this.options.reopenLink) {
      queueMicrotask(() => {
        const peer = this.peers.get(deviceId);
        if (this.stopped || !peer?.outboundLost || peer.outbound !== "idle" || !this.live(deviceId)) return;
        try {
          this.options.reopenLink?.(deviceId);
        } catch (error) {
          this.options.log.error("session link reopen threw", error);
        }
      });
    }
    queueMicrotask(() => {
      if (!this.stopped && this.live(deviceId)) this.emitPeerSendProgress(deviceId);
    });
    return {
      onOpen: (id, payload) => this.receiveOpen(deviceId, id, payload),
      onRequest: (request) => this.receiveRequest(deviceId, request),
      onPush: (channel2, payload) => this.receivePush(deviceId, channel2, payload),
      onClose: (reason) => this.receiveClose(deviceId, reason),
      onDrain: () => this.emitPeerSendProgress(deviceId),
      onResultDropped: (id) => this.returnTraffic?.unsent(deviceId, id),
      onBroken: (code) => this.broken(deviceId, code)
    };
  }
  async openLink(dst, payload, timeoutMs, options) {
    options?.preSend?.();
    if (this.remoteControlDisabled.has(dst)) throw new DeviceLinkError("REMOTE_DISABLED", "remote control is disabled by the target");
    this.requireSession(dst);
    const peer = this.peer(dst);
    const offer = this.withLocalCapabilities(dst, payload);
    const key2 = JSON.stringify(offer);
    const timeout = timeoutMs ?? this.requestTimeout();
    const deadline = performance.now() + timeout;
    for (; ; ) {
      options?.preSend?.();
      options?.beforeDispatch?.();
      const remaining = Math.round(deadline - performance.now());
      if (remaining <= 0) throw new DeviceLinkError("INVOKE_TIMEOUT", "no answer to session open");
      const session = this.requireSession(dst);
      const current = peer.opening;
      if (peer.outbound === "opening" && current?.session === session && current.offer === key2) {
        let timer;
        try {
          const accepted = await Promise.race([
            current.result,
            new Promise((_resolve, reject) => {
              timer = setTimeout(() => reject(new DeviceLinkError("INVOKE_TIMEOUT", "no answer to session open")), remaining);
              timer.unref?.();
            })
          ]);
          options?.preSend?.();
          return accepted;
        } catch (error) {
          if (error instanceof DeviceLinkError && error.code === "INVOKE_TIMEOUT" && peer.opening !== current && performance.now() < deadline && this.live(dst) === session) {
            continue;
          }
          throw error;
        } finally {
          clearTimeout(timer);
        }
      }
      options?.preSend?.();
      peer.refuseOpen?.(new DeviceLinkError("LINK_NOT_OPEN", "control handshake superseded"));
      const result = this.openOnSession(dst, peer, session, offer, remaining);
      void result.catch(() => void 0);
      peer.opening = { session, offer: key2, timeout: remaining, result };
      try {
        return await result;
      } finally {
        if (peer.opening?.result === result) delete peer.opening;
      }
    }
  }
  async openOnSession(dst, peer, session, offer, timeout) {
    peer.outboundClosed = false;
    peer.outbound = "opening";
    const openStartedAt = performance.now();
    let refuse = () => void 0;
    const refused = new Promise((_resolve, reject) => {
      refuse = reject;
    });
    peer.refuseOpen = refuse;
    const receivedAt = peer.receivedAt;
    const initialPath = this.options.path?.(dst);
    let check;
    try {
      if (timeout > CONTROL_OPEN_STALL_MS && initialPath === "relay" && this.options.onRelayStall && !isScopedPeer(dst)) {
        check = setTimeout(() => {
          const elapsed = performance.now() - openStartedAt;
          if (this.stopped || peer.outbound !== "opening" || peer.refuseOpen !== refuse || this.live(dst) !== session || peer.receivedAt !== receivedAt || this.options.path?.(dst) !== initialPath || elapsed >= Math.min(timeout, 2 * CONTROL_OPEN_STALL_MS)) return;
          this.options.log.info(`agent-net session control handshake stalled peer=${shortDeviceRef(dst)} path=relay elapsed=${Math.round(elapsed)}ms`);
          this.options.onRelayStall?.(dst);
        }, CONTROL_OPEN_STALL_MS);
        check.unref?.();
      }
      const accepted = await Promise.race([session.open(offer, timeout), refused]);
      if (this.live(dst) !== session || peer.outbound !== "opening" || peer.refuseOpen !== refuse) {
        throw new DeviceLinkError("LINK_NOT_OPEN", "session closed while opening the control link");
      }
      const accept = isRecord2(accepted) ? accepted : {};
      peer.outbound = "open";
      peer.outboundLost = false;
      peer.generation += 1;
      peer.linkOnSession = true;
      this.clearReplaceGrace(peer);
      peer.githubRead = Array.isArray(accept.capabilities) && accept.capabilities.includes(DEVICE_LINK_CAPABILITY_GITHUB_READ_V1);
      const resume = accepted;
      const epoch = resume?.agentNetInvokeEpoch;
      peer.hostInvokeEpoch = resume?.agentNetResumeOnly === true && typeof epoch === "string" && epoch.length <= 128 ? epoch : null;
      this.options.log.info(`agent-net session control link open peer=${shortDeviceRef(dst)} generation=${peer.generation} path=${initialPath ?? "unknown"} elapsed=${Math.round(performance.now() - openStartedAt)}ms`);
      this.notifyReopen(dst);
      peer.receivedAt = performance.now();
      const streamId = this.streamIdFor(session);
      for (const cb of this.acceptedHandlers) {
        try {
          cb(dst, streamId);
        } catch (error) {
          this.options.log.error("peer stream accepted handler threw", error);
        }
      }
      return accept;
    } catch (error) {
      if (peer.refuseOpen === refuse && peer.outbound === "opening") peer.outbound = "idle";
      const failure2 = error instanceof DeviceLinkError ? error : error instanceof SessionError ? toDeviceLinkError(error.code, error.message) : null;
      this.options.log.debug(`agent-net session link open failed dst=${shortDeviceRef(dst)} code=${failure2?.code ?? "UNKNOWN"} elapsed=${Math.round(performance.now() - openStartedAt)}ms`);
      throw failure2 ?? error;
    } finally {
      clearTimeout(check);
      if (peer.refuseOpen === refuse) peer.refuseOpen = null;
    }
  }
  closeLink(dst, reason, direction = "outbound") {
    const peer = this.peers.get(dst);
    if (!peer) return;
    this.dischargeReplaceGrace(peer, direction);
    if (direction === "inbound") {
      peer.inbound = false;
      peer.offers.clear();
      peer.requests.clear();
      if (reason !== "transport-timeout") this.releaseInboundPeer(dst);
    } else {
      peer.outbound = "idle";
      peer.outboundLost = false;
      peer.outboundClosed = true;
      peer.pendingSubscriptions.clear();
      this.clearAllReadWatches(peer);
      const closeError = new DeviceLinkError("LINK_NOT_OPEN", `control link closed locally (${reason})`);
      this.listingReadCoalescer.cancelPeer(dst, closeError);
      this.retiredReadInvokes.clear(dst);
      this.scheduler.cancel(dst, closeError);
      this.notifyReopen(dst);
      if (reason === "user" && peer.inbound && !isScopedPeer(dst)) return;
    }
    try {
      this.live(dst)?.close(reason);
    } catch (error) {
      this.options.log.debug("agent-net session link-close notification failed", error);
    }
  }
  async invoke(dst, payload, timeoutMs, options) {
    if (this.remoteControlDisabled.has(dst)) throw new DeviceLinkError("REMOTE_DISABLED", "remote control is disabled by the target");
    if (!this.live(dst)) throw linkNotOpenError("no Agent-Net session with the target");
    const queuedAt = performance.now();
    const priority = resolveInvokePriority(payload.channel, options?.background, payload.args);
    const effectiveTimeoutMs = timeoutMs ?? this.requestTimeout();
    const slotBudgetMs = Math.min(effectiveTimeoutMs, 3e4);
    const executeWire = async (wirePayload, wireTimeoutMs, checkBeforeSend, checkBeforeRetry, checkBeforeResend, setUnderlyingControls) => {
      if (this.remoteControlDisabled.has(dst)) throw new DeviceLinkError("REMOTE_DISABLED", "remote control is disabled by the target");
      checkBeforeSend();
      const peer = this.peer(dst);
      if (wirePayload.channel === "git-context:github-read" && !peer.githubRead) {
        return { ok: false, error: { code: "IPC_ERROR", message: "GITHUB_READ_UNSUPPORTED: update the target computer to use GitHub queries" } };
      }
      const effectiveSlotBudgetMs = Math.min(wireTimeoutMs ?? this.requestTimeout(), 3e4);
      const sentAt = performance.now();
      let admissionMs = Math.max(0, Math.round(sentAt - queuedAt));
      let requestWritten = false;
      const noteRequestWritten = () => {
        if (requestWritten) return;
        requestWritten = true;
        try {
          options?.onRequestWritten?.();
        } catch (error) {
          this.options.log.debug("agent-net session onRequestWritten callback failed", error);
        }
      };
      const scoped = isScopedPeer(dst);
      const attempt = async (fullHistory, timeout) => {
        const reuse = this.messageReuse.prepare(dst, wirePayload);
        const delta = scoped ? null : this.historyViewDelta.prepare(dst, reuse.payload, fullHistory);
        const tagged = requestSessionTagCatalog(delta?.payload ?? reuse.payload);
        const fileBlock = isFilePeerStreamRead(tagged) || isFilePeerStreamTransfer(tagged) && tagged.args?.[0]?.body !== void 0;
        const transfer = scoped || fileBlock ? null : this.invokeResultCache.prepare(dst, tagged, options?.noResultCache);
        const retired = scoped || fileBlock ? void 0 : this.retiredReadInvokes.peek(dst);
        let outboundPayload = transfer?.payload ?? tagged;
        if (retired && retired.length > 0) {
          outboundPayload = {
            ...outboundPayload,
            transfer: { ...outboundPayload.transfer, retired }
          };
        }
        const playbackDemand = !scoped && options?.diagnosticSource === "mobile" && isMediaPlaybackRead(tagged) && (options.background === false || options.background === void 0 && options.playbackDemand?.());
        const backgroundLane = fileBlock && !playbackDemand || isRemoteAgentUploadChunk(tagged);
        if (options?.requireConnected && this.live(dst)?.canStartRequest?.() === false) {
          const error = new DeviceLinkError("NOT_CONNECTED", "session relay disconnected before dispatch");
          error.inFlight = false;
          throw error;
        }
        const raw = await this.request(
          dst,
          outboundPayload,
          timeout,
          checkBeforeResend,
          priority === "background" || backgroundLane,
          retired && retired.length > 0 ? () => this.retiredReadInvokes.acknowledge(dst, retired) : void 0,
          setUnderlyingControls,
          noteRequestWritten,
          isMediaPlaybackRead(tagged) ? !!playbackDemand : options?.background !== true,
          admissionMs,
          options?.singleHistoryRead,
          options?.onResultProgress
        );
        admissionMs = 0;
        const result = transfer ? await transfer.decode(raw) : raw;
        if (transfer?.retryWithoutBase()) return { result, retry: "remaining-budget" };
        if (!result.ok) return { result };
        const restored = reuse.decode(decodeModelSpeedPayload(wirePayload.channel, decodeSessionTagCatalog(wirePayload.channel, result.result)));
        try {
          return { result: { ...result, result: delta ? delta.decode(restored) : restored } };
        } catch (error) {
          if (!isHistoryViewDeltaMiss(error)) throw error;
          this.options.log.debug(`agent-net session history delta miss dst=${dst.slice(0, 8)}: ${error.message}`);
          return { retry: "full-timeout", error };
        }
      };
      let outcome = await attempt(options?.singleHistoryRead === true, wireTimeoutMs);
      if (outcome.retry && !options?.singleHistoryRead) {
        const remainingMs = effectiveSlotBudgetMs - Math.round(performance.now() - sentAt);
        if (outcome.retry === "full-timeout" || remainingMs >= 100) {
          checkBeforeRetry();
          outcome = await attempt(outcome.retry === "full-timeout", outcome.retry === "full-timeout" ? wireTimeoutMs : remainingMs);
        }
      }
      if (!("result" in outcome)) throw outcome.error;
      return outcome.result;
    };
    const logAdmissionError = (error) => {
      if (error instanceof DeviceLinkError && error.code === "BACKPRESSURE" && !error.inFlight) {
        this.options.log.debug(`agent-net session invoke admission failed dst=${shortDeviceRef(dst)} channel=${diagnosticChannel(payload.channel)} priority=${priority} elapsedMs=${Math.round(performance.now() - queuedAt)} reason=${error.message}`);
      }
      throw error;
    };
    const diagnosticRequest = this.nextDiagnosticRequestId();
    if (!bypassInvokeScheduling(payload)) {
      const scopeKey = this.sessionStreamId(dst) ?? "session";
      const coalesced = this.listingReadCoalescer.run(
        scopeKey,
        dst,
        payload,
        priority,
        effectiveTimeoutMs,
        options,
        (flightPriority, flightSlotBudgetMs, exec) => this.scheduler.run(
          dst,
          flightPriority,
          flightSlotBudgetMs,
          exec,
          { channel: payload.channel, request: diagnosticRequest, source: options?.diagnosticSource ?? "client" }
        ),
        (ctx) => executeWire(
          ctx.payload,
          ctx.timeoutMs,
          () => {
          },
          ctx.recheckBeforeRetry,
          () => ctx.recheckBeforeRetry({ preSendOnly: true }),
          ctx.setUnderlyingControls
        )
      );
      if (coalesced) {
        return coalesced.catch(logAdmissionError).finally(() => this.listingReadCoalescer.onInvokeSettled(dst, payload.channel, payload.args));
      }
    }
    const directGuards = () => {
      options?.preSend?.();
      options?.beforeDispatch?.();
    };
    const send = () => executeWire(payload, timeoutMs, directGuards, directGuards, () => options?.preSend?.());
    return (bypassInvokeScheduling(payload) ? send() : this.scheduler.run(
      dst,
      priority,
      slotBudgetMs,
      send,
      {
        channel: payload.channel,
        latestHistory: isLatestHistoryRead(payload),
        playbackRead: isMediaPlaybackRead(payload),
        remoteAgentBulk: isRemoteAgentBulkInvoke(payload.channel, payload.args),
        request: diagnosticRequest,
        source: options?.diagnosticSource ?? "client"
      },
      options?.cancelWhileQueued,
      typeof payload.args?.[0] === "string" ? payload.args[0] : void 0
    )).catch(logAdmissionError).finally(() => this.listingReadCoalescer.onInvokeSettled(dst, payload.channel, payload.args));
  }
  isLinkReady(dst) {
    return this.peers.get(dst)?.outbound === "open" && !!this.live(dst);
  }
  needsLinkRecovery(dst) {
    const peer = this.peers.get(dst);
    return !!peer && peer.outboundLost && peer.outbound !== "open";
  }
  hasPendingRequestsTo(dst) {
    return (this.peers.get(dst)?.pendingInvokes ?? 0) > 0;
  }
  isOutboundExplicitlyClosed(dst) {
    return this.peers.get(dst)?.outboundClosed === true;
  }
  getPeerLinkGeneration(dst) {
    return this.peers.get(dst)?.generation ?? 0;
  }
  getReliableSendQueueDepth(dst) {
    return Math.ceil((this.live(dst)?.bufferedAmount ?? 0) / QUEUE_DEPTH_UNIT_BYTES);
  }
  hasReliableSendProgress(_dst) {
    return false;
  }
  canSendPush(dst) {
    return !!this.live(dst);
  }
  sendLinkAccept(dst, requestId, payload) {
    const session = this.requireSession(dst);
    const peer = this.peer(dst);
    const offer = peer.offers.get(requestId) ?? null;
    peer.offers.delete(requestId);
    const epoch = this.options.invokeEpoch?.(dst) ?? null;
    session.accept(requestId, epoch && offer?.resumeOnly ? { ...payload, agentNetInvokeEpoch: epoch, agentNetResumeOnly: true } : payload);
    peer.generation += 1;
    peer.linkOnSession = true;
    peer.inbound = true;
    peer.inboundSessionToken = Symbol();
    this.clearReplaceGrace(peer);
    const accepted = offer && !isScopedPeer(dst) && !this.pushDeflateRejected.has(dst) ? acceptedPushDeflateDictionaries(offer.capabilities) : [];
    peer.pushDictionary = accepted.length > 0 ? Math.max(...accepted) : void 0;
    peer.sentAt = performance.now();
    return false;
  }
  sendInvokeResult(dst, requestId, payload, sendGuard) {
    if (sendGuard && !sendGuard.isAuthorized()) {
      if (!sendGuard.revokedPayload) return;
      payload = sendGuard.revokedPayload;
    }
    const session = this.requireSession(dst);
    const transfer = this.options.transferCodec ? this.inboundTransfer.get(dst, requestId) : void 0;
    if (transfer) payload = encodeInvokeResultTransfer(transfer, payload, this.options.transferCodec, { src: dst, bases: this.deltaBases });
    const budget = roughBudget();
    const approxBytes = roughBytes(payload, budget);
    if (approxBytes > MAX_MESSAGE_BYTES) throw new DeviceLinkError("PAYLOAD_TOO_LARGE", "invoke result too large for an Agent-Net session message");
    const peer = this.peers.get(dst), channel2 = peer?.requests.get(requestId);
    const waitingBytes = this.admitReturn(session, dst, channel2);
    session.respond(requestId, { ok: true, result: payload });
    this.countReturn(dst, () => ({
      channel: channel2,
      kind: returnTrafficKind(payload),
      approxBytes,
      sizeTruncated: budget.nodes < 0,
      waitingBytes,
      bufferedBytes: session.bufferedAmount,
      requestId
    }));
    peer?.requests.delete(requestId);
    if (peer) peer.sentAt = performance.now();
  }
  sendPush(dst, channel2, payload, ownerStamp, sendGuard) {
    if (channel2 === DL_REMOTE_TERMINAL_EVENT_CHANNEL) return;
    if (sendGuard && !sendGuard.isAuthorized()) return;
    const session = this.live(dst);
    if (!session) return;
    let push = { channel: channel2, payload: encodeModelSpeedPayload(channel2, payload), ...ownerStamp ? { ownerStamp } : {} };
    const peer = this.peers.get(dst);
    const codec = this.options.transferCodec;
    if (codec?.deflateRawBase64 && peer?.pushDictionary !== void 0) push = encodePushTransfer(push, codec, peer.pushDictionary);
    const budget = roughBudget();
    const approxBytes = roughBytes(push, budget);
    if (approxBytes > MAX_MESSAGE_BYTES) throw new DeviceLinkError("PAYLOAD_TOO_LARGE", "push too large for an Agent-Net session message");
    const waitingBytes = this.admitReturn(session, dst, channel2);
    session.push(channel2, push);
    this.countReturn(dst, () => ({
      channel: channel2,
      kind: "push",
      approxBytes,
      sizeTruncated: budget.nodes < 0,
      waitingBytes,
      bufferedBytes: session.bufferedAmount
    }));
    if (peer) peer.sentAt = performance.now();
  }
  admitReturn(session, dst, channel2) {
    const waitingBytes = session.bufferedAmount;
    if (waitingBytes > SEND_BACKLOG_LIMIT_BYTES) {
      this.countReturn(dst, () => ({ channel: channel2, kind: "refused", approxBytes: 0, sizeTruncated: false, waitingBytes, bufferedBytes: waitingBytes }));
      throw new DeviceLinkError("BACKPRESSURE", "Agent-Net session send backlog is full");
    }
    return waitingBytes;
  }
  countReturn(dst, sample) {
    if (!this.returnTraffic || this.stopped) return;
    try {
      this.returnTraffic.record({ ...sample(), dst, path: this.options.path?.(dst) });
    } catch {
    }
  }
  onFrame(cb) {
    this.frameHandlers.add(cb);
    return () => this.frameHandlers.delete(cb);
  }
  onPeerRouteStateChanged(cb) {
    this.routeHandlers.add(cb);
    return () => this.routeHandlers.delete(cb);
  }
  onPeerStreamAccepted(cb) {
    this.acceptedHandlers.add(cb);
    return () => this.acceptedHandlers.delete(cb);
  }
  onInboundPeerReleased(cb) {
    this.releasedHandlers.add(cb);
    return () => this.releasedHandlers.delete(cb);
  }
  onPeerSendProgress(cb) {
    this.progressHandlers.add(cb);
    return () => this.progressHandlers.delete(cb);
  }
  emitPeerSendProgress(deviceId) {
    for (const cb of this.progressHandlers) {
      try {
        cb(deviceId);
      } catch (error) {
        this.options.log.error("peer send progress handler threw", error);
      }
    }
  }
  notePresence(snapshot) {
    if (snapshot.online !== true) return;
    if (snapshot.remoteControlEnabled === false) this.noteRemoteControlDisabled(snapshot.deviceId);
    else this.remoteControlDisabled.delete(snapshot.deviceId);
  }
  noteRemoteControlDisabled(deviceId) {
    this.remoteControlDisabled.add(deviceId);
    this.peers.get(deviceId)?.pendingSubscriptions.clear();
  }
  noteRemoteControlEnabled(deviceId) {
    this.remoteControlDisabled.delete(deviceId);
  }
  getPeerLinkSnapshots() {
    const now = performance.now();
    const ago = (at) => at === null ? null : Math.max(0, Math.round(now - at));
    const out = [];
    for (const [deviceId, peer] of this.peers) {
      if (peer.outbound === "idle" && !peer.inbound) continue;
      const path = this.options.path?.(deviceId);
      out.push({
        deviceId,
        path: path === "direct" ? "direct" : "relay",
        rttMs: this.options.rttMs?.(deviceId) ?? null,
        open: this.isLinkReady(deviceId) || peer.inbound,
        sentAgoMs: ago(peer.sentAt),
        receivedAgoMs: ago(peer.receivedAt)
      });
    }
    return out;
  }
  start() {
    this.stopped = false;
  }
  stop(options) {
    this.stopped = true;
    this.stallDiagnostics.flush();
    this.returnTraffic?.flush();
    for (const waits of this.sessionWaits.values()) for (const wait of waits) wait.release();
    const stoppedError = new DeviceLinkError("NOT_CONNECTED", "Agent-Net sessions stopped");
    this.listingReadCoalescer.clear(stoppedError);
    this.retiredReadInvokes.clear();
    this.scheduler.clear(stoppedError);
    if (options?.retainResultCache) {
      this.invokeResultCache.fence();
      this.messageReuse.fence();
      this.historyViewDelta.fence();
    } else {
      this.invokeResultCache.clear();
      this.messageReuse.clear();
      this.historyViewDelta.clear();
    }
    this.inboundTransfer.clear();
    this.deltaBases.clear();
    for (const peer of this.peers.values()) {
      this.clearReplaceGrace(peer);
      this.clearAllReadWatches(peer);
      this.clearDirectStallWatch(peer);
    }
    this.peers.clear();
    this.sessionCapablePeers.clear();
    for (const dst of [...this.reopenWaiters.keys()]) this.notifyReopen(dst);
  }
  receiveOpen(src, id, payload) {
    const peer = this.peer(src);
    const capabilities = isRecord2(payload) && Array.isArray(payload.capabilities) ? payload.capabilities.filter((value) => typeof value === "string") : [];
    peer.offers.set(id, { capabilities, resumeOnly: isRecord2(payload) && payload.agentNetResumeOnly === true });
    if (peer.offers.size > MAX_TRACKED_OFFERS) peer.offers.delete(peer.offers.keys().next().value);
    peer.receivedAt = performance.now();
    return this.emit({ v: PROTOCOL_VERSION, kind: "link-open", id, src, dst: this.options.selfDeviceId() ?? void 0, payload });
  }
  receiveRequest(src, request) {
    if (request.channel === DL_REMOTE_TERMINAL_CHANNEL) {
      const session = this.live(src);
      try {
        session?.respond(request.id, {
          ok: true,
          result: {
            ok: false,
            error: {
              code: "CHANNEL_NOT_ALLOWED",
              message: "remote terminal requires Device Link transport"
            }
          }
        });
      } catch {
      }
      return;
    }
    const peer = this.peer(src);
    peer.requests.set(request.id, request.channel);
    if (peer.requests.size > MAX_TRACKED_REQUESTS) peer.requests.delete(peer.requests.keys().next().value);
    peer.receivedAt = performance.now();
    const { agentNetResumeOnly: resumeOnly, ...extra } = request.extra ?? {};
    const payload = { ...extra, channel: request.channel, args: request.args };
    if (resumeOnly === true) payload[SESSION_INVOKE_REPLAY] = true;
    if (!isScopedPeer(src)) this.inboundTransfer.record(src, request.id, payload);
    return this.emit({ v: PROTOCOL_VERSION, kind: "invoke", id: request.id, src, dst: this.options.selfDeviceId() ?? void 0, payload });
  }
  receivePush(src, channel2, raw) {
    if (channel2 === DL_REMOTE_TERMINAL_EVENT_CHANNEL) return;
    let push = isRecord2(raw) && typeof raw.channel === "string" ? raw : { channel: channel2, payload: raw };
    if (push.channel !== channel2) return;
    const owner = this.peers.get(src)?.outbound;
    if (owner !== "open" && owner !== "opening" && !isSessionUnlinkedPushChannel(push.channel)) {
      this.options.log.debug(`agent-net session dropped a push without a control link src=${shortDeviceRef(src)}`);
      return;
    }
    if (isEncodedPushPayload(push)) {
      const decoded2 = decodePushTransfer(push, this.options.transferCodec);
      if (!decoded2.ok) {
        this.pushDeflateRejected.add(src);
        this.options.log.warn(`agent-net session undecodable push src=${src.slice(0, 8)} reason=${decoded2.reason}; push-deflate disabled for this peer`);
        return;
      }
      push = decoded2.push;
    }
    const decoded = decodeModelSpeedPayload(push.channel, push.payload);
    if (decoded !== push.payload) push = { ...push, payload: decoded };
    this.messageReuse.receive(src, push.channel, decoded);
    this.historyViewDelta.receive(src, push.channel, decoded);
    this.listingReadCoalescer.onSourcePush(src, push.channel);
    const peer = this.peers.get(src);
    if (peer) {
      peer.receivedAt = performance.now();
      this.rearmDirectStallWatch(src, peer);
    }
    return this.emit({ v: PROTOCOL_VERSION, kind: "push", src, dst: this.options.selfDeviceId() ?? void 0, payload: push });
  }
  receiveClose(src, reason) {
    const peer = this.peers.get(src);
    if (peer) {
      this.clearReplaceGrace(peer);
      this.clearAllReadWatches(peer);
      this.clearDirectStallWatch(peer);
      peer.offers.clear();
      if (reason !== "transport-timeout") {
        peer.refuseOpen?.(reason === "revoked" ? new DeviceLinkError("ACCESS_REVOKED", "access revoked by target device") : new DeviceLinkError("LINK_NOT_OPEN", "control link closed by peer"));
        peer.refuseOpen = null;
        peer.outbound = "idle";
        peer.outboundLost = false;
        peer.pendingSubscriptions.clear();
        peer.inbound = false;
        peer.requests.clear();
        this.notifyReopen(src);
      } else if (peer.outbound === "open") {
        peer.outbound = "idle";
        peer.outboundLost = true;
      }
    }
    return this.emit({ v: PROTOCOL_VERSION, kind: "link-close", src, dst: this.options.selfDeviceId() ?? void 0, payload: { reason } });
  }
  broken(src, code) {
    try {
      this.options.onSessionClosed?.(src);
    } catch (error) {
      this.options.log.error("session closed handler threw", error);
    }
    const peer = this.peers.get(src);
    if (!peer) return;
    const pendingOffline = peer.pendingReplaceOffline;
    this.clearReplaceGrace(peer);
    this.clearAllReadWatches(peer);
    this.clearDirectStallWatch(peer);
    const hadCurrentLink = peer.outbound !== "idle" || peer.inbound;
    const hadOutbound = peer.outbound !== "idle" || !!pendingOffline?.hadOutbound;
    const hadInbound = peer.inbound || !!pendingOffline?.hadInbound;
    const hadLink = hadOutbound || hadInbound;
    const effectiveGeneration = hadCurrentLink ? peer.generation : pendingOffline?.generation ?? peer.generation;
    const effectiveEpoch = hadCurrentLink ? this.options.connectionEpoch(src) : pendingOffline?.connectionEpoch ?? this.options.connectionEpoch(src);
    this.options.log.info(`agent-net session closed peer=${shortDeviceRef(src)} code=${code} hadLink=${hadLink}`);
    if (peer.outbound !== "idle") peer.outboundLost = !peer.outboundClosed;
    peer.outbound = "idle";
    peer.inbound = false;
    peer.offers.clear();
    peer.requests.clear();
    if (isScopedPeer(src) && peer.outboundLost && peer.pendingInvokes > 0 && this.options.reopenLink && !this.stopped) {
      queueMicrotask(() => {
        if (this.stopped || !this.peers.get(src)?.outboundLost || this.peers.get(src)?.outbound !== "idle") return;
        try {
          this.options.reopenLink?.(src);
        } catch (error) {
          this.options.log.error("session link reopen threw", error);
        }
      });
    }
    const emitOffline = (generation, connectionEpoch) => {
      const offlineError = new DeviceLinkError("DEVICE_OFFLINE", `Agent-Net session ${code}`);
      this.listingReadCoalescer.cancelPeer(src, offlineError);
      this.scheduler.cancel(src, offlineError);
      if (!hadLink || this.stopped) return;
      const change = { deviceId: src, state: "offline", connectionEpoch, linkGeneration: generation };
      for (const cb of this.routeHandlers) {
        try {
          cb(change);
        } catch (error) {
          this.options.log.error("peer route state handler threw", error);
        }
      }
    };
    if (code === "SESSION_REPLACED" && !this.stopped) {
      if (hadLink) {
        const startedAt = pendingOffline?.startedAt ?? performance.now();
        const remainingGraceMs = Math.max(1, Math.round(SESSION_REPLACE_GRACE_MS - (performance.now() - startedAt)));
        const timer = setTimeout(() => {
          const current = peer.pendingReplaceOffline;
          if (!current || current.timer !== timer) return;
          peer.pendingReplaceOffline = null;
          if (this.stopped || this.peers.get(src) !== peer) return;
          emitOffline(current.generation, current.connectionEpoch);
        }, remainingGraceMs);
        timer.unref?.();
        peer.pendingReplaceOffline = {
          timer,
          generation: effectiveGeneration,
          connectionEpoch: effectiveEpoch,
          startedAt,
          hadOutbound,
          hadInbound
        };
      }
      return;
    }
    emitOffline(effectiveGeneration, effectiveEpoch);
  }
  async request(dst, payload, timeoutMs, checkBeforeResend, background, onDispatched, setUnderlyingControls, onWritten, foregroundRead = false, admissionMs = 0, singleHistoryRead = false, onResultProgress) {
    let session = this.live(dst);
    if (!session) throw linkNotOpenError("no Agent-Net session with the target");
    const peer = this.peer(dst);
    const { channel: channel2, args, ...extra } = payload;
    const subscriptionChange = channel2 === DL_SUBSCRIBE_CHANNEL || channel2 === DL_UNSUBSCRIBE_CHANNEL;
    const subscription = subscriptionChange && isRecord2(args?.[0]) ? args[0] : void 0;
    const topics = subscription?.topics;
    const unlinkedSessions = !isScopedPeer(dst) && Array.isArray(topics) && topics.length === 1 && topics[0] === "sessions";
    const effectiveTimeoutMs = timeoutMs ?? this.requestTimeout();
    const deadline = performance.now() + effectiveTimeoutMs;
    const hostEpoch = peer.hostInvokeEpoch;
    const voiceOp = channel2 === DL_VOICE_CALL_CHANNEL ? args?.[0]?.op : void 0;
    const isEphemeralVoiceFrame = voiceOp === "audio" || voiceOp === "ping";
    const idempotentRead = isPeerResetRetryableInvoke(channel2, args);
    const continuable = hostEpoch !== null && !idempotentRead && !subscriptionChange && !isFilePeerStreamTransfer({ channel: channel2, args }) && !isEphemeralVoiceFrame;
    const originalId = newSessionRequestId();
    let id = originalId;
    const changedTopics = Array.isArray(topics) ? topics.filter((topic) => typeof topic === "string") : [];
    const resyncTopics = peer.outbound === "open" && changedTopics.length ? changedTopics : void 0;
    const originalSession = session;
    const originalGeneration = peer.generation;
    let requestArgs = args ?? [];
    const lane = agentNetRequestLane(channel2, args);
    peer.pendingInvokes += 1;
    peer.sentAt = performance.now();
    const startedAt = peer.sentAt;
    let sentPath = this.options.path?.(dst);
    this.maybeWatchDirectNullRtt(dst, peer, DIRECT_NULL_RTT_STALL_MS, sentPath);
    let attempts = 0;
    let everSent = false;
    let cancelledByCaller = false;
    let outcome = { ok: false, error: { code: "NOT_SENT", message: "not sent" } };
    try {
      for (const topic of changedTopics) peer.pendingSubscriptions.set(topic, originalId);
      for (let attempt = 0; ; attempt++) {
        attempts = attempt + 1;
        const generation = peer.generation;
        const activeSession = session;
        const resumeOnlyReplay = attempt > 0 && continuable;
        if (attempt === 0) onDispatched?.();
        else {
          checkBeforeResend();
          sentPath = this.options.path?.(dst);
          if (resyncTopics) {
            if (this.stopped || this.peers.get(dst) !== peer || this.live(dst) !== activeSession || activeSession === originalSession || peer.outbound !== "open" || generation <= originalGeneration || this.remoteControlDisabled.has(dst) || performance.now() >= deadline) break;
            const current = resyncTopics.filter((topic) => peer.pendingSubscriptions.get(topic) === originalId);
            if (!current.length) break;
            requestArgs = [{ ...subscription, topics: current }, ...requestArgs.slice(1)];
          }
        }
        if (peer.outboundClosed && !unlinkedSessions) throw linkNotOpenError("control link closed locally", everSent);
        const fileRead = isFilePeerStreamRead(payload);
        const fileWatch = fileRead ? this.watchFileRead(dst, peer, activeSession, foregroundRead) : void 0;
        const finishRead = fileRead ? fileWatch?.finish : this.watchRead(dst, peer, activeSession, channel2);
        try {
          const pending = activeSession.request(channel2, requestArgs, {
            id,
            timeoutMs: Math.max(1, Math.round(deadline - performance.now())),
            background,
            unordered: idempotentRead,
            ...!fileWatch && finishRead ? { onResultStarted: finishRead } : {},
            ...fileWatch ? { onResultProgress: fileWatch.progress } : onResultProgress ? { onResultProgress } : {},
            ...lane ? { lane } : {},
            ...resumeOnlyReplay ? { extra: { ...extra, agentNetResumeOnly: true } } : Object.keys(extra).length ? { extra } : {}
          });
          setUnderlyingControls?.({
            cancel: () => {
              cancelledByCaller = true;
              activeSession.cancelRequest(id);
            },
            isInFlight: () => true,
            sharesProgressTimeout: true
          });
          try {
            outcome = await pending;
          } catch (error) {
            onWritten?.();
            throw error;
          }
        } finally {
          finishRead?.();
        }
        if (outcome.ok || outcome.error.code !== "NOT_SENT") {
          everSent = true;
          onWritten?.();
        }
        if (resumeOnlyReplay && outcome.ok) {
          const result = outcome.result;
          if (result?.ok === false && result.error?.code === "INVOKE_TIMEOUT") {
            outcome = { ok: false, error: { code: "INVOKE_TIMEOUT", message: result.error.message } };
          }
        }
        if (outcome.ok || cancelledByCaller || singleHistoryRead) break;
        if (expiredBeforeDelivery(outcome) && attempt === 0 && !isScopedPeer(dst) && isPeerResetRetryableReadChannel(channel2) && !this.stopped && !peer.outboundClosed && this.live(dst) === activeSession && peer.generation === generation && performance.now() - startedAt < effectiveTimeoutMs / 2) {
          this.options.log.debug(`agent-net session read expired before delivery, retrying dst=${shortDeviceRef(dst)} channel=${diagnosticChannel(channel2)}`);
          id = newSessionRequestId();
          continue;
        }
        const lost = outcome.error.code === "DEVICE_OFFLINE" || outcome.error.code === "SESSION_REPLACED";
        if (lost && continuable) {
          const next = await this.awaitReopened(dst, generation, deadline);
          if (!next || cancelledByCaller) break;
          if (peer.hostInvokeEpoch !== hostEpoch) {
            this.options.log.info(`agent-net session request not sent again: the peer no longer remembers it peer=${shortDeviceRef(dst)}`);
            break;
          }
          session = next;
          this.options.log.info(`agent-net session re-opened for a pending request peer=${shortDeviceRef(dst)}`);
          continue;
        }
        if (outcome.error.code === "SESSION_REPLACED" && attempt === 0 && (idempotentRead || resyncTopics?.length)) {
          if (!isScopedPeer(dst) && isPeerResetRetryableReadChannel(channel2)) {
            this.retiredReadInvokes.note(dst, id);
          }
          const replacementDeadline = Math.min(deadline, performance.now() + READ_REPLACE_WAIT_MS);
          let next = null;
          if (resyncTopics || peer.outboundLost && this.options.reopenLink) {
            next = await this.awaitReopened(dst, generation, replacementDeadline);
          } else {
            const currentLive = this.live(dst);
            if (currentLive && currentLive !== activeSession) {
              next = currentLive;
            } else {
              const remaining = replacementDeadline - performance.now();
              if (remaining > 0) await this.awaitSession(dst, remaining);
              const candidate = this.live(dst);
              if (candidate && candidate !== activeSession && !this.stopped && !peer.outboundClosed) next = candidate;
            }
          }
          if (!next || cancelledByCaller || this.stopped || peer.outboundClosed || performance.now() >= deadline) break;
          id = newSessionRequestId();
          session = next;
          this.options.log.debug(`agent-net session replaced during an idempotent request peer=${shortDeviceRef(dst)} channel=${diagnosticChannel(channel2)}`);
          continue;
        }
        break;
      }
    } finally {
      for (const topic of changedTopics) {
        if (peer.pendingSubscriptions.get(topic) === originalId) peer.pendingSubscriptions.delete(topic);
      }
      peer.pendingInvokes = Math.max(0, peer.pendingInvokes - 1);
      if (!outcome.ok && peer.pendingInvokes <= 0 && (this.live(dst)?.bufferedAmount ?? 0) <= 0) {
        this.clearDirectStallWatch(peer);
      }
      this.logRequest(
        dst,
        channel2,
        args,
        lane,
        startedAt,
        outcome,
        attempts,
        id,
        session,
        sentPath,
        cancelledByCaller || this.stopped,
        effectiveTimeoutMs,
        admissionMs
      );
    }
    if (!outcome.ok) {
      const code = outcome.error.code;
      const lost = code === "DEVICE_OFFLINE" || code === "SESSION_REPLACED";
      if (code !== "NOT_SENT" && (code === "INVOKE_TIMEOUT" || lost) && !isScopedPeer(dst) && isPeerResetRetryableReadChannel(channel2)) {
        this.retiredReadInvokes.note(dst, id);
      }
      const error = lost && idempotentRead ? new DeviceLinkError("PEER_RESET", `Agent-Net session lost: ${outcome.error.message}`) : lost && isSharedTaskPeer(dst) ? new DeviceLinkError("NOT_CONNECTED", PEER_OFFLINE_UNCONFIRMED_MESSAGE) : toDeviceLinkError(code, outcome.error.message);
      error.inFlight = everSent || code !== "NOT_SENT";
      if (expiredBeforeDelivery(outcome)) error.expiredBeforeDelivery = true;
      throw error;
    }
    peer.receivedAt = performance.now();
    this.rearmDirectStallWatch(dst, peer);
    return outcome.result;
  }
  logRequest(dst, channel2, args, lane, startedAt, outcome, attempts, requestId, session, sentPath, cancelled, timeoutMs, admissionMs) {
    const elapsedMs = Math.max(0, Math.round(performance.now() - startedAt));
    const request = diagnosticRequestRef(requestId);
    const description = `channel=${diagnosticChannel(channel2)} dst=${shortDeviceRef(dst)} lane=${lane ?? "auto"} attempts=${attempts} request=${request} path=${sentPath ?? "unknown"} admissionMs=${admissionMs}`;
    const record4 = (result) => {
      if (!isInteractionDiagnosticChannel(channel2) || cancelled) return;
      this.stallDiagnostics.countInteraction(dst, sentPath ?? "unknown", channel2, result, admissionMs, elapsedMs);
      if (result !== "timeout" && admissionMs + elapsedMs < SLOW_REQUEST_LOG_MS) return;
      this.stallDiagnostics.record("request", {
        request,
        dst: diagnosticRef(dst),
        channel: channel2,
        outcome: result,
        admissionMs,
        elapsedMs,
        attempts,
        path: sentPath ?? "unknown",
        lane: lane ?? "auto"
      });
    };
    if (!outcome.ok) {
      const code = outcome.error.code;
      if (code === "INVOKE_TIMEOUT") {
        if (cancelled) {
          this.options.log.debug(`agent-net session request cancelled ${description} elapsed=${elapsedMs}ms`);
          return;
        }
        if (elapsedMs >= Math.max(SUSPEND_WAKE_ELAPSED_FLOOR_MS, timeoutMs * 2)) {
          this.options.log.debug(`agent-net session request expired across suspend ${description} elapsed=${elapsedMs}ms`);
          if (this.live(dst) === session) this.options.onSuspendWakeDetected?.();
          return;
        }
        if (expiredBeforeDelivery(outcome)) {
          this.options.log.debug(`agent-net session request expired before delivery ${description} elapsed=${elapsedMs}ms`);
          return;
        }
        record4("timeout");
        this.options.log.warn(`agent-net session request timeout ${description} elapsed=${elapsedMs}ms`);
        if (!sentPath || this.live(dst) !== session || this.options.path?.(dst) !== sentPath) return;
        if (sentPath === "relay") this.options.onRelayStall?.(dst);
        else this.reportDirectStall(dst);
        return;
      }
      record4("failed");
      if (code !== "NOT_SENT" || elapsedMs >= SLOW_REQUEST_LOG_MS) {
        this.options.log.debug(`agent-net session request failed ${description} code=${code} elapsed=${elapsedMs}ms`);
      }
      return;
    }
    record4(isRecord2(outcome.result) && outcome.result.ok === false ? "failed" : "completed");
    if (elapsedMs >= SLOW_REQUEST_LOG_MS + invokeIntendedHoldMs(channel2, args)) {
      this.options.log.debug(`agent-net session request slow ${description} elapsed=${elapsedMs}ms`);
    }
  }
  awaitReopened(dst, generation, deadline) {
    return new Promise((resolve) => {
      const waiters = this.reopenWaiters.get(dst) ?? /* @__PURE__ */ new Set();
      this.reopenWaiters.set(dst, waiters);
      let timer = null;
      const finish = (value) => {
        waiters.delete(check);
        if (waiters.size === 0 && this.reopenWaiters.get(dst) === waiters) this.reopenWaiters.delete(dst);
        if (timer) clearTimeout(timer);
        resolve(value);
      };
      const check = () => {
        const peer = this.peers.get(dst), live = this.live(dst);
        if (this.stopped || !peer || peer.outboundClosed) {
          finish(null);
          return;
        }
        if (peer.outbound === "open" && peer.generation > generation && live) {
          finish(live);
          return;
        }
        if (peer.outbound === "idle" && !peer.outboundLost) finish(null);
      };
      waiters.add(check);
      const remaining = deadline - performance.now();
      if (remaining <= 0) {
        finish(null);
        return;
      }
      timer = setTimeout(() => finish(null), remaining);
      check();
    });
  }
  notifyReopen(dst) {
    for (const check of [...this.reopenWaiters.get(dst) ?? []]) check();
  }
  emit(env) {
    let chain = null;
    for (const cb of this.frameHandlers) {
      const run = () => {
        try {
          const result = cb(env);
          if (result && typeof result.then === "function") {
            return Promise.resolve(result).then(() => void 0, (error) => {
              this.options.log.error("frame handler threw", error);
            });
          }
        } catch (error) {
          this.options.log.error("frame handler threw", error);
        }
      };
      if (chain) chain = chain.then(run);
      else {
        const value = run();
        if (value) chain = value;
      }
    }
    return chain ?? void 0;
  }
  withLocalCapabilities(dst, payload) {
    if (!isRecord2(payload) || !("controllerName" in payload) && !("protocolVersion" in payload)) return payload;
    const deflate = this.options.transferCodec?.inflateRawBase64 && !isScopedPeer(dst) && !this.pushDeflateRejected.has(dst) ? pushDeflateCapabilities() : [];
    return { ...payload, agentNetResumeOnly: true, capabilities: mergeCapabilities(payload.capabilities, deflate) };
  }
  releaseInboundPeer(dst) {
    this.deltaBases.forgetPeer(dst);
    for (const cb of this.releasedHandlers) {
      try {
        cb(dst);
      } catch (error) {
        this.options.log.error("inbound peer release handler threw", error);
      }
    }
  }
  requireSession(dst) {
    const session = this.stopped ? null : this.live(dst);
    if (!session) throw new DeviceLinkError("LINK_NOT_OPEN", "no Agent-Net session with the target");
    return session;
  }
  streamIdFor(session) {
    let id = this.streamIds.get(session);
    if (!id) {
      id = `agent-net-session-${++this.streamCounter}`;
      this.streamIds.set(session, id);
    }
    return id;
  }
  nextDiagnosticRequestId() {
    const uuid = globalThis.crypto?.randomUUID?.();
    return uuid ?? `r${(++this.diagnosticCounter).toString(36).padStart(7, "0")}`;
  }
  live(deviceId) {
    const session = this.options.session(deviceId);
    return session && session.closedReason === null ? session : null;
  }
  requestTimeout() {
    return this.options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  }
  clearReplaceGrace(peer) {
    if (peer.pendingReplaceOffline) {
      clearTimeout(peer.pendingReplaceOffline.timer);
      peer.pendingReplaceOffline = null;
    }
  }
  dischargeReplaceGrace(peer, direction) {
    const pending = peer.pendingReplaceOffline;
    if (!pending) return;
    if (direction === "outbound") pending.hadOutbound = false;
    else pending.hadInbound = false;
    if (!pending.hadOutbound && !pending.hadInbound) {
      clearTimeout(pending.timer);
      peer.pendingReplaceOffline = null;
    }
  }
  clearAllReadWatches(peer) {
    this.clearReadWatch(peer);
    clearTimeout(peer.fileWatch?.timer);
    delete peer.fileWatch;
  }
  watchFileRead(dst, peer, session, foreground) {
    if (this.stopped || !this.options.onDirectStall || isScopedPeer(dst) || this.options.path?.(dst) !== "direct") return;
    if (peer.fileWatch?.session !== session) {
      clearTimeout(peer.fileWatch?.timer);
      peer.fileWatch = { session, pending: 0, foreground: 0, progressAt: performance.now() };
    }
    const watch = peer.fileWatch;
    const arm = () => {
      if (watch.reported || watch.timer || !watch.pending || watch.pending === 1 && !watch.foreground) return;
      const windowMs = watch.pending > 1 ? READ_STALL_WINDOW_MS : SINGLE_FILE_STALL_MS;
      const started = performance.now();
      const delay = Math.max(1, Math.ceil(windowMs - (started - watch.progressAt)));
      watch.timer = setTimeout(() => {
        watch.timer = void 0;
        if (this.stopped || peer.fileWatch !== watch || this.live(dst) !== session || !watch.pending) return;
        if (this.options.path?.(dst) !== "direct") {
          delete peer.fileWatch;
          return;
        }
        const now = performance.now();
        if (now - started >= delay + windowMs) watch.progressAt = now;
        const idleMs = now - watch.progressAt;
        if (idleMs < windowMs) return arm();
        watch.reported = true;
        this.options.log.info(`agent-net file reads stalled peer=${shortDeviceRef(dst)} pending=${watch.pending} idleMs=${Math.round(idleMs)}`);
        this.reportDirectStall(dst, peer);
      }, delay);
      watch.timer.unref?.();
    };
    watch.pending++;
    if (foreground) watch.foreground++;
    if (watch.pending === 2) {
      clearTimeout(watch.timer);
      watch.timer = void 0;
      watch.progressAt = performance.now();
    }
    arm();
    let finished = false;
    const finish = () => {
      if (finished || peer.fileWatch !== watch) return;
      finished = true;
      clearTimeout(watch.timer);
      watch.timer = void 0;
      if (foreground) watch.foreground--;
      watch.reported = false;
      watch.progressAt = performance.now();
      if (--watch.pending === 0) delete peer.fileWatch;
      else arm();
    };
    return { finish, progress: (complete) => {
      if (finished || peer.fileWatch !== watch) return;
      if (complete) return finish();
      watch.reported = false;
      watch.progressAt = performance.now();
      arm();
    } };
  }
  clearReadWatch(peer) {
    clearTimeout(peer.readWatch?.timer);
    delete peer.readWatch;
  }
  watchRead(dst, peer, session, channel2) {
    if (!WATCHED_READ_CHANNELS.has(channel2) || isScopedPeer(dst) || this.stopped || !this.options.path || !this.options.onDirectStall && !this.options.onRelayStall) return;
    if (peer.readWatch?.session !== session) {
      this.clearReadWatch(peer);
      peer.readWatch = { session, pending: /* @__PURE__ */ new Map() };
    }
    const watch = peer.readWatch;
    const pending = watch.pending;
    const requests = pending.get(channel2) ?? /* @__PURE__ */ new Set();
    const request = { startedAt: performance.now() };
    requests.add(request);
    pending.set(channel2, requests);
    const arm = (reports = 0, delayMs = READ_STALL_WINDOW_MS) => {
      if (peer.readWatch !== watch || pending.size < 2 || watch.timer) return;
      const path = this.options.path?.(dst);
      const armedAt = performance.now();
      watch.timer = setTimeout(() => {
        watch.timer = void 0;
        if (this.stopped || peer.readWatch !== watch || this.live(dst) !== session || pending.size < 2) return;
        const now = performance.now();
        if (!path || this.options.path?.(dst) !== path || now - armedAt >= READ_STALL_WINDOW_MS * 2) {
          arm();
          return;
        }
        const oldest = Array.from(pending.values(), (reads) => reads.values().next().value.startedAt).sort((a, b) => a - b);
        const overlapMs = now - oldest[1];
        if (overlapMs < READ_STALL_WINDOW_MS) {
          arm(0, Math.ceil(READ_STALL_WINDOW_MS - overlapMs));
          return;
        }
        if (reports < (path === "direct" ? 1 : 2)) {
          const channels = oldest.filter((start) => now - start >= READ_STALL_WINDOW_MS).length;
          this.options.log.info(`agent-net session reads stalled peer=${shortDeviceRef(dst)} path=${path} channels=${channels} oldestMs=${Math.round(now - oldest[0])} overlapMs=${Math.round(overlapMs)}`);
          if (path === "direct") this.reportDirectStall(dst, peer);
          else this.options.onRelayStall?.(dst);
          reports++;
        }
        arm(this.options.path?.(dst) === path ? reports : 0);
      }, delayMs);
      watch.timer.unref?.();
    };
    arm();
    return () => {
      if (peer.readWatch !== watch || !requests.delete(request)) return;
      if (!requests.size) pending.delete(channel2);
      if (pending.size >= 2) return;
      clearTimeout(watch.timer);
      watch.timer = void 0;
      if (!pending.size) this.clearReadWatch(peer);
    };
  }
  clearDirectStallWatch(peer) {
    if (peer.directStallWatch) {
      clearTimeout(peer.directStallWatch.timer);
      peer.directStallWatch = null;
    }
  }
  reportDirectStall(dst, peer = this.peers.get(dst)) {
    if (this.stopped || !this.options.onDirectStall) return;
    const now = performance.now();
    if (peer && now - peer.lastDirectStallReportedAt < DIRECT_STALL_REPORT_COOLDOWN_MS) return;
    if (peer) peer.lastDirectStallReportedAt = now;
    this.options.onDirectStall(dst);
  }
  rearmDirectStallWatch(dst, peer) {
    this.clearDirectStallWatch(peer);
    if (peer.pendingInvokes > 0 || (this.live(dst)?.bufferedAmount ?? 0) > 0) {
      this.maybeWatchDirectNullRtt(dst, peer);
    }
  }
  maybeWatchDirectNullRtt(dst, peer, delayMs = DIRECT_NULL_RTT_STALL_MS, path = this.options.path?.(dst)) {
    if (this.stopped || !this.options.onDirectStall) return;
    if (path !== "direct" || this.options.rttMs?.(dst) !== null) {
      this.clearDirectStallWatch(peer);
      return;
    }
    const session = this.live(dst);
    if (!session || peer.directStallWatch?.session === session) return;
    this.clearDirectStallWatch(peer);
    const armedAt = performance.now();
    const timer = setTimeout(() => {
      if (peer.directStallWatch?.timer !== timer) return;
      peer.directStallWatch = null;
      if (this.stopped || this.peers.get(dst) !== peer || this.live(dst) !== session) return;
      if (this.options.path?.(dst) !== "direct" || this.options.rttMs?.(dst) !== null) return;
      if (peer.pendingInvokes <= 0 && (this.live(dst)?.bufferedAmount ?? 0) <= 0) return;
      if (peer.receivedAt !== null && peer.receivedAt >= armedAt) {
        const remaining = DIRECT_NULL_RTT_STALL_MS - (performance.now() - peer.receivedAt);
        if (remaining > 0) {
          this.maybeWatchDirectNullRtt(dst, peer, remaining);
          return;
        }
      }
      this.options.log.info(`agent-net direct path stalled without rtt peer=${shortDeviceRef(dst)} pending=${peer.pendingInvokes} bufferedBytes=${this.live(dst)?.bufferedAmount ?? 0}`);
      this.reportDirectStall(dst, peer);
    }, Math.max(1, Math.round(delayMs)));
    timer.unref?.();
    peer.directStallWatch = { timer, session };
  }
  peer(deviceId) {
    let peer = this.peers.get(deviceId);
    if (!peer) {
      peer = {
        generation: 0,
        outbound: "idle",
        outboundLost: false,
        outboundClosed: false,
        inbound: false,
        offers: /* @__PURE__ */ new Map(),
        pushDictionary: void 0,
        githubRead: false,
        pendingInvokes: 0,
        requests: /* @__PURE__ */ new Map(),
        pendingSubscriptions: /* @__PURE__ */ new Map(),
        sentAt: null,
        receivedAt: null,
        linkOnSession: false,
        refuseOpen: null,
        hostInvokeEpoch: null,
        pendingReplaceOffline: null,
        directStallWatch: null,
        lastDirectStallReportedAt: Number.NEGATIVE_INFINITY
      };
      this.peers.set(deviceId, peer);
    }
    return peer;
  }
};

// packages/agent-net/src/session/focusedHistoryRead.ts
var SESSION_REPLACEMENT_GRACE_MS = 1500;
var retryable = /* @__PURE__ */ new Set(["LINK_NOT_OPEN", "NOT_CONNECTED", "DEVICE_OFFLINE", "BACKPRESSURE", "INVOKE_TIMEOUT", "PEER_RESET"]);
function readWithSessionRecovery({
  dst,
  payload,
  options,
  timeoutMs = 3e4,
  links,
  original,
  current,
  ackStalled,
  originalLink,
  connectionEpoch,
  checkAfterMs,
  silent,
  claim,
  releaseUnsent,
  free,
  sessionFirst
}) {
  const initial = links.sessionStreamId(dst);
  const start = performance.now();
  const deadline = start + timeoutMs;
  return new Promise((resolve, reject) => {
    let done = false;
    let reported = false;
    let written = false;
    let writtenAt = start;
    let writtenEpoch;
    let replacedAt;
    let attempted = false;
    let pending;
    let retryQueued = false;
    let yieldedEpoch;
    let originalFailure;
    let timer;
    let expiry;
    let off;
    const stopWatching = () => {
      clearTimeout(timer);
      off?.();
      off = void 0;
    };
    const finish = (result, error) => {
      if (done) return;
      done = true;
      stopWatching();
      clearTimeout(expiry);
      options?.cancelWhileQueued?.removeEventListener("abort", cancel);
      if (pending && !pending.admitted) {
        releaseUnsent();
        pending.controller.abort();
      }
      if (result) resolve(result);
      else reject(error);
    };
    const cancel = () => finish(void 0, options?.cancelWhileQueued?.reason);
    const valid = () => !done && !options?.cancelWhileQueued?.aborted && current() && performance.now() < deadline;
    const report = () => {
      if (reported || done) return;
      reported = true;
      options?.onRequestWritten?.();
    };
    const available = () => {
      const stream = links.sessionStreamId(dst);
      return stream && silent.get(dst) !== stream && originalLink() && valid() ? stream : null;
    };
    const expire = () => {
      if (pending?.admitted && links.sessionStreamId(dst) === pending.stream) silent.set(dst, pending.stream);
      finish(originalFailure?.result, originalFailure?.error ?? new DeviceLinkError("INVOKE_TIMEOUT", "history read expired"));
    };
    const schedule = (delay) => {
      clearTimeout(timer);
      timer = delay < deadline - performance.now() ? setTimeout(check, Math.ceil(delay)) : void 0;
    };
    const trySession = () => {
      if (done || attempted) return;
      const stream = available();
      if (!stream) return;
      const changed = written && stream !== initial;
      const reconnected = changed && connectionEpoch() !== writtenEpoch;
      if (!retryQueued && !reconnected && !ackStalled(written && !initial)) {
        if (!changed || !initial) return;
        replacedAt ??= performance.now();
        const delay = Math.max(SESSION_REPLACEMENT_GRACE_MS, checkAfterMs()) - (performance.now() - replacedAt);
        if (delay > 0) {
          schedule(delay);
          return;
        }
      }
      const remaining = Math.ceil(deadline - performance.now());
      if (remaining <= 0) {
        expire();
        return;
      }
      if (!claim()) {
        stopWatching();
        return;
      }
      const epoch = connectionEpoch();
      const job = { stream, controller: new AbortController(), admitted: false };
      pending = job;
      attempted = true;
      clearTimeout(timer);
      expiry ??= setTimeout(expire, remaining);
      const guard = () => {
        if (!valid() || pending !== job || !originalLink() || epoch !== connectionEpoch() || links.sessionStreamId(dst) !== stream) {
          throw new DeviceLinkError("LINK_NOT_OPEN", "history recovery superseded");
        }
      };
      const fail = (error) => {
        if (done || pending !== job) return;
        pending = void 0;
        const unsent = !job.admitted && error instanceof DeviceLinkError && !error.inFlight;
        if (unsent) releaseUnsent();
        if (error instanceof DeviceLinkError && (error.code === "ACCESS_REVOKED" || error.code === "REMOTE_DISABLED")) {
          finish(void 0, error);
          return;
        }
        if (unsent && retryable.has(error.code) && !originalFailure && valid() && originalLink() && epoch === connectionEpoch() && links.sessionStreamId(dst) !== stream) {
          attempted = false;
          retryQueued = true;
          trySession();
          return;
        }
        stopWatching();
        if (error instanceof DeviceLinkError && error.code === "INVOKE_TIMEOUT" && links.sessionStreamId(dst) === stream) {
          silent.set(dst, stream);
        }
        if (originalFailure) finish(originalFailure.result, originalFailure.error);
      };
      const admitted = () => {
        job.admitted = true;
        stopWatching();
      };
      void links.invoke(dst, payload, remaining, {
        ...options,
        singleHistoryRead: true,
        noResultCache: true,
        cancelWhileQueued: job.controller.signal,
        onRequestWritten: () => {
          admitted();
          report();
        },
        preSend: () => {
          options?.preSend?.();
          guard();
        },
        beforeDispatch: () => {
          options?.beforeDispatch?.();
          guard();
          admitted();
        }
      }).then((result) => {
        if (done || pending !== job) return;
        admitted();
        if (!valid() || epoch !== connectionEpoch() || links.sessionStreamId(dst) !== stream) {
          fail(new DeviceLinkError("LINK_NOT_OPEN", "history response superseded"));
        } else if (result.ok || !written && !retryable.has(result.error.code) || result.error.code === "ACCESS_REVOKED" || result.error.code === "REMOTE_DISABLED") {
          finish(result);
        } else fail(result.error);
      }, fail);
    };
    const check = () => {
      timer = void 0;
      if (done || attempted || !available()) return;
      const delay = checkAfterMs() - (performance.now() - writtenAt);
      if (delay <= 0) trySession();
      else schedule(delay);
    };
    const onProgress = () => {
      if (pending && !pending.admitted && links.sessionStreamId(dst) !== pending.stream) {
        pending.controller.abort(new DeviceLinkError("LINK_NOT_OPEN", "queued history session replaced"));
        return;
      }
      trySession();
      if (!attempted && !timer) check();
    };
    if (options?.cancelWhileQueued?.aborted) {
      cancel();
      return;
    }
    options?.cancelWhileQueued?.addEventListener("abort", cancel, { once: true });
    off = links.onPeerSendProgress?.((peer) => {
      if (peer === dst) onProgress();
    });
    if (initial) check();
    void original({
      ...options,
      canRerouteBeforeWrite: () => {
        if (written || attempted || !free() || !available()) return false;
        yieldedEpoch = connectionEpoch();
        stopWatching();
        return true;
      },
      preSend: () => {
        options?.preSend?.();
        if (done) throw new DeviceLinkError("LINK_NOT_OPEN", "history read already completed");
      },
      onRequestWritten: () => {
        if (written) return;
        written = true;
        writtenEpoch = connectionEpoch();
        writtenAt = performance.now();
        report();
        if (!initial) onProgress();
      }
    }).then((result) => {
      if (!result.ok && pending && retryable.has(result.error.code)) originalFailure = { result };
      else finish(result);
    }, (error) => {
      if (done) return;
      if (error instanceof DeviceLinkUnsentInvokeError && !written && !attempted) {
        const remaining = Math.ceil(deadline - performance.now());
        if (yieldedEpoch !== connectionEpoch()) {
          finish(void 0, new DeviceLinkError("PEER_RESET", "history connection changed"));
        } else if (remaining <= 0 || !valid() || !originalLink()) {
          finish(void 0, error);
        } else {
          const stream = available();
          finish(stream && free() ? sessionFirst(stream, remaining) : original({ ...options, canRerouteBeforeWrite: void 0 }, remaining));
        }
        return;
      }
      originalFailure = { error };
      if (!pending || !(error instanceof DeviceLinkError) || !retryable.has(error.code)) finish(void 0, error);
    });
  });
}
function readWithLinkRecovery({
  dst,
  payload,
  options,
  timeoutMs = 3e4,
  links,
  original,
  current,
  checkAfterMs,
  silent,
  claim,
  stream,
  target,
  recover,
  releaseUnsent
}) {
  const start = performance.now();
  const deadline = start + timeoutMs;
  const generation = target.getPeerLinkGeneration(dst);
  const carrier = () => target.connectionFor?.(dst) ?? target;
  const connection = carrier();
  const epoch = connection.getConnectionEpoch?.();
  const sameConnection = () => carrier() === connection && connection.getConnectionEpoch?.() === epoch;
  const ready = () => !links.ownsOutbound(dst) && target.isLinkReady(dst) && !target.needsLinkRecovery(dst);
  return new Promise((resolve, reject) => {
    let done = false, reported = false;
    let linkState = "waiting";
    let progress = 0;
    let lastResultAt = start;
    let failedAt = 0;
    let sessionFailure;
    let timer;
    let offProgress;
    let offRoute;
    let offSession;
    const stopWatching = () => {
      clearTimeout(timer);
      offProgress?.();
      offRoute?.();
      offSession?.();
      offProgress = offRoute = offSession = void 0;
    };
    const finish = (result, error) => {
      if (done) return;
      done = true;
      stopWatching();
      if (linkState === "queued") releaseUnsent();
      clearTimeout(expiry);
      options?.cancelWhileQueued?.removeEventListener("abort", cancel);
      if (result) resolve(result);
      else reject(error);
    };
    const cancel = () => finish(void 0, options?.cancelWhileQueued?.reason);
    const expiry = setTimeout(() => {
      if (!sessionFailure && links.sessionStreamId(dst) === stream) silent.set(dst, stream);
      finish(sessionFailure?.result, sessionFailure?.error ?? new DeviceLinkError("INVOKE_TIMEOUT", "history read expired"));
    }, timeoutMs);
    const live = () => !done && !options?.cancelWhileQueued?.aborted && current() && sameConnection();
    const valid = () => live() && links.sessionStreamId(dst) === stream;
    const superseded = () => new DeviceLinkError("LINK_NOT_OPEN", "history recovery superseded");
    const check = () => {
      if (!live() || performance.now() >= deadline) throw superseded();
    };
    const report = () => {
      if (reported || done) return;
      reported = true;
      options?.onRequestWritten?.();
    };
    const guarded = (guard) => ({
      ...options,
      singleHistoryRead: true,
      noResultCache: true,
      onRequestWritten: report,
      preSend: () => guard(options?.preSend),
      beforeDispatch: () => guard(options?.beforeDispatch)
    });
    const tryLink = () => {
      if (done) return;
      if (!sameConnection()) {
        finish(void 0, new DeviceLinkError("PEER_RESET", "history connection changed"));
        return;
      }
      if (!live()) {
        finish(void 0, superseded());
        return;
      }
      if (linkState !== "waiting" && linkState !== "offline") return;
      const active = links.sessionStreamId(dst);
      const now = performance.now();
      let delay = 0;
      if (sessionFailure) {
        const noBackup = linkState === "offline" || links.knowsOutbound?.(dst);
        const waitForRoute = noBackup ? !active : active && active !== stream && !ready();
        if (waitForRoute) delay = SESSION_REPLACEMENT_GRACE_MS - (now - failedAt);
        if ((noBackup || waitForRoute) && delay <= 0) {
          finish(sessionFailure.result, sessionFailure.error);
          return;
        }
      } else if (active === stream) {
        delay = checkAfterMs() - (now - lastResultAt);
      }
      if (delay > 0) {
        if (!timer && delay < deadline - performance.now()) {
          timer = setTimeout(() => {
            timer = void 0;
            tryLink();
          }, Math.ceil(delay));
        }
        return;
      }
      const remaining = Math.ceil(deadline - performance.now());
      if (remaining <= 0 || !ready()) return;
      clearTimeout(timer);
      timer = void 0;
      if (!claim()) {
        linkState = "failed";
        if (sessionFailure) finish(sessionFailure.result, sessionFailure.error);
        return;
      }
      linkState = "queued";
      const linkGeneration = target.getPeerLinkGeneration(dst);
      const admission = progress;
      const stable = () => target.getPeerLinkGeneration(dst) === linkGeneration && ready();
      const fail = (error, result) => {
        if (done) return;
        const code = result && !result.ok ? result.error.code : error instanceof DeviceLinkError ? error.code : void 0;
        if (linkState === "queued" && error instanceof DeviceLinkError && !error.inFlight) {
          releaseUnsent();
          if (sessionFailure && error.code === "DEVICE_OFFLINE" && !links.sessionStreamId(dst)) {
            linkState = "offline";
            tryLink();
            return;
          }
          if (retryable.has(error.code) && live() && !stable()) {
            linkState = "waiting";
            if (sessionFailure && !ready() || admission !== progress && ready()) tryLink();
            return;
          }
        }
        linkState = "failed";
        if (code === "ACCESS_REVOKED" || code === "REMOTE_DISABLED" || !live()) finish(result, error);
        else if (sessionFailure) finish(sessionFailure.result, sessionFailure.error);
      };
      const linkOptions = guarded((before) => {
        before?.();
        check();
        if (!stable()) throw superseded();
      });
      void original({ ...linkOptions, onRequestWritten: () => {
        linkState = "written";
        report();
      } }, remaining).then((result) => {
        if (done) return;
        linkState = "written";
        if (!result.ok) fail(result.error, result);
        else if (!live()) finish(void 0, superseded());
        else finish(result);
      }, fail);
    };
    const failed = (error, result) => {
      if (done) return;
      const code = result && !result.ok ? result.error.code : error instanceof DeviceLinkError ? error.code : void 0;
      if (code === "INVOKE_TIMEOUT" && links.sessionStreamId(dst) === stream) silent.set(dst, stream);
      if (!code || !retryable.has(code) || !live() || linkState === "failed" || performance.now() >= deadline) {
        finish(result, error);
        return;
      }
      sessionFailure = { error, result };
      failedAt = performance.now();
      clearTimeout(timer);
      timer = void 0;
      tryLink();
    };
    if (options?.cancelWhileQueued?.aborted) {
      cancel();
      return;
    }
    options?.cancelWhileQueued?.addEventListener("abort", cancel, { once: true });
    const onProgress = (peer) => {
      if (peer !== dst) return;
      progress++;
      tryLink();
    };
    offProgress = target.onPeerSendProgress?.(onProgress);
    offRoute = target.onPeerRouteStateChanged?.((change) => onProgress(change.deviceId));
    offSession = links.onPeerSendProgress?.((peer) => {
      if (sessionFailure) onProgress(peer);
    });
    const sessionGuard = (before) => {
      try {
        before?.();
        check();
      } catch (error) {
        finish(void 0, error);
        throw error;
      }
      if (links.sessionStreamId(dst) !== stream || generation !== target.getPeerLinkGeneration(dst)) {
        const error = superseded();
        if (linkState !== "queued" && linkState !== "written") finish(void 0, error);
        throw error;
      }
    };
    void links.invoke(dst, payload, timeoutMs, {
      ...guarded(sessionGuard),
      onResultProgress: () => {
        lastResultAt = performance.now();
      }
    }).then((result) => {
      if (!result.ok) failed(result.error, result);
      else if (!valid()) failed(superseded());
      else finish(result);
    }, failed);
    tryLink();
    if (recover && !done && target.needsLinkRecovery(dst)) {
      void recover(dst, check).then(tryLink, (error) => {
        if (error instanceof DeviceLinkError && (error.code === "ACCESS_REVOKED" || error.code === "REMOTE_DISABLED")) {
          finish(void 0, error);
        }
      });
    }
  });
}

// packages/agent-net/src/session/sessionRouting.ts
function delegate(connection, names) {
  const methods = {};
  for (const name of names)
    methods[name] = (...args) => connection[name].apply(connection, args);
  return methods;
}
var OWNED_BY_CONNECTION = [...PEER_LINK_CONNECTION_METHODS, ...PEER_LINK_DEVICE_LINK_TRANSPORT_METHODS];
var MOBILE_OPEN_ACCEPT_MIN_MS = 250;
var MOBILE_OPEN_ACCEPT_MAX_MS = 500;
var VIEW_PACKAGE_LOCAL_ONLY = "MCP_APP_PACKAGE_ASSETS_LOCAL_ONLY";
function sessionInvokePayload(payload) {
  const operation = payload.args?.[1];
  if (payload.channel !== "maker:mcp-apps:v1" || !operation || typeof operation !== "object" || !("op" in operation)) return payload;
  if (operation.op === "package-read" || operation.op === "package-ready") return null;
  if ((operation.op === "open" || operation.op === "open-session") && "viewPackage" in operation && operation.viewPackage === 1) {
    const { viewPackage: _capability, ...request } = operation;
    return { ...payload, args: [payload.args[0], request, ...payload.args.slice(2)] };
  }
  return payload;
}
function deviceLinkIdle(target, dst) {
  return !target.isLinkReady(dst) && !target.needsLinkRecovery(dst) && target.getReliableSendQueueDepth(dst) === 0;
}
function outboundOnSession(target, links, dst) {
  return links.ownsOutbound(dst) || links.available(dst) && deviceLinkIdle(target, dst);
}
function isDeviceLinkDrainedForHandoff(target, dst) {
  if (target.hasPendingRequestsTo(dst)) return false;
  if (target.getReliableSendQueueDepth(dst) === 0) return true;
  return !isScopedPeer(dst) && target.needsLinkRecovery(dst) && !target.isLinkReady(dst) && !target.isOutboundExplicitlyClosed(dst) && target.hasOnlyUnwrittenInvokeSkips(dst);
}
function routeSessionPeers(target, links, log, routeOptions) {
  target.onPresenceChanged((snapshot) => links.notePresence(snapshot));
  const outboundBySession = (dst) => routeOptions?.isHandoffBlocked?.(dst) ? links.ownsOutbound(dst) : outboundOnSession(target, links, dst);
  const routed = (dst, choose) => {
    if (links.ownsOutbound(dst) || links.available(dst) || !deviceLinkIdle(target, dst)) return choose(outboundBySession(dst));
    const wait = links.sessionWait(dst);
    if (!wait) return choose(outboundBySession(dst));
    const startedAt = performance.now();
    return wait.then(() => {
      const useSession = outboundBySession(dst);
      log?.debug(`agent-net session route waited peer=${dst.slice(0, 24)} ms=${Math.round(performance.now() - startedAt)} session=${useSession}`);
      return choose(useSession);
    });
  };
  const both = (first, second) => {
    const off = [first(), second()];
    return () => {
      for (const unsubscribe of off) unsubscribe();
    };
  };
  const desktopLeases = /* @__PURE__ */ new Map();
  const targetOutboundPeers = /* @__PURE__ */ new Map();
  const targetCloseDecisions = /* @__PURE__ */ new WeakMap();
  const targetReturnStalled = /* @__PURE__ */ new Map();
  const silentHistoryStreams = /* @__PURE__ */ new Map();
  const pruneStalledPeers = () => {
    for (const [peer, stream] of silentHistoryStreams) {
      if (links.sessionStreamId(peer) !== stream) silentHistoryStreams.delete(peer);
    }
    for (const [peer, entry] of targetReturnStalled) {
      if (links.sessionStreamId(peer) !== entry.session || target.getPeerLinkGeneration(peer) !== entry.generation) {
        targetReturnStalled.delete(peer);
      }
    }
  };
  const catalogHandoff = (dst) => !isScopedPeer(dst) && target.needsLinkRecovery(dst) && !target.isLinkReady(dst) && routeOptions?.canRecoverPendingOpen?.(dst) !== false ? target.prepareCatalogHandoff?.(dst) : void 0;
  const canHandoffOpenLink = (dst) => !routeOptions?.isHandoffBlocked?.(dst) && (isDeviceLinkDrainedForHandoff(target, dst) || !!catalogHandoff(dst));
  const needsLegacyHandoff = (dst) => {
    if (!routeOptions?.legacyForHandoff || isScopedPeer(dst) || targetOutboundPeers.get(dst)?.pending || !links.available(dst)) return false;
    const legacy = routeOptions.legacyForHandoff();
    return !!legacy && target.connectionFor(dst) === legacy && legacy.isLinkReady(dst) && legacy.hasActiveOutboundLink(dst) && !legacy.isOutboundExplicitlyClosed(dst) && routeOptions.canRecoverPendingOpen?.(dst) !== false && canHandoffOpenLink(dst);
  };
  const canCancelInvokeBeforeWrite = (dst) => !outboundBySession(dst) && target.isLinkReady(dst) && !target.needsLinkRecovery(dst) && !needsLegacyHandoff(dst);
  const pendingRetire = /* @__PURE__ */ new Set();
  const tryRetireSupersededTarget = (dst) => {
    if (!pendingRetire.has(dst)) return;
    if (!links.ownsOutbound(dst) || !isScopedPeer(dst) || !target.isLinkReady(dst) && !target.needsLinkRecovery(dst)) {
      pendingRetire.delete(dst);
      return;
    }
    if (!canHandoffOpenLink(dst)) return;
    pendingRetire.delete(dst);
    target.closeLink?.(dst, "transport-timeout");
  };
  target.onPeerSendProgress?.((peer) => tryRetireSupersededTarget(peer));
  const invokeThroughSession = async (dst, payload, timeoutMs, options) => {
    const request = sessionInvokePayload(payload);
    return request ? links.invoke(dst, request, timeoutMs, options) : { ok: false, error: { code: "IPC_ERROR", message: VIEW_PACKAGE_LOCAL_ONLY } };
  };
  const focusedHistoryAllowed = (dst, id) => !isScopedPeer(dst) && routeOptions?.isFocusedHistory?.(dst, id) === true && routeOptions.canRecoverPendingOpen?.(dst) === true && !routeOptions.isHandoffBlocked?.(dst) && !target.isOutboundExplicitlyClosed(dst) && !links.isOutboundExplicitlyClosed(dst);
  const supplemented = /* @__PURE__ */ new WeakSet();
  const sessionReads = /* @__PURE__ */ new WeakSet();
  const ackWindow = (dst) => Math.max(1e3, 4 * (links.peerRttMs?.(dst) ?? target.getRelayRttMs?.() ?? 0));
  const historyAckStalled = (dst, checkSingleWrite = false) => target.getReliableSendQueueDepth(dst) >= (checkSingleWrite ? 1 : 2) && target.hasPendingRequestsTo(dst) && (target.getReliableAckWaitMs?.(dst) ?? 0) >= ackWindow(dst);
  const canReadFocusedHistory = (dst, id) => {
    const stream = links.sessionStreamId(dst);
    const focus = routeOptions?.historyFocusToken?.();
    return !!stream && !(focus && (supplemented.has(focus) || sessionReads.has(focus))) && silentHistoryStreams.get(dst) !== stream && focusedHistoryAllowed(dst, id) && (target.needsLinkRecovery(dst) || !target.isLinkReady(dst) || historyAckStalled(dst));
  };
  const invoke = async (dst, payload, timeoutMs, options) => {
    if (options?.cancelBeforeWrite) {
      options.cancelBeforeWrite.throwIfAborted();
      const ready = () => canCancelInvokeBeforeWrite(dst);
      const routeError = (message) => new DeviceLinkError(
        "LINK_NOT_OPEN",
        outboundBySession(dst) && sessionInvokePayload(payload) === null ? VIEW_PACKAGE_LOCAL_ONLY : message
      );
      if (!ready()) throw routeError("guarded retry requires a ready Device Link route");
      const generation = target.getPeerLinkGeneration(dst);
      return target.invoke(dst, payload, timeoutMs, {
        ...options,
        canRerouteBeforeWrite: void 0,
        beforeDispatch: () => {
          options.beforeDispatch?.();
          if (!ready() || target.getPeerLinkGeneration(dst) !== generation) {
            throw routeError("guarded retry route changed before admission");
          }
        }
      });
    }
    if (payload.channel === DL_REMOTE_TERMINAL_CHANNEL) {
      const allowClosedTargetTransport = links.ownsOutbound(dst) && links.isLinkReady(dst);
      return target.invoke(
        dst,
        payload,
        timeoutMs,
        allowClosedTargetTransport ? { ...options, allowClosedTargetTransport: true } : options
      );
    }
    return routed(dst, async (useSession) => {
      const desktop = !isScopedPeer(dst) && payload.channel === REMOTE_DESKTOP_CHANNEL ? payload.args?.[0] : void 0;
      const lease = desktop?.lease;
      const bound = desktop && typeof lease === "string" ? desktopLeases.get(dst) : void 0;
      const pinned = !!bound && bound.lease === lease;
      const session = links.sessionStreamId(dst);
      if (pinned && session !== bound.session) throw new DeviceLinkError("LINK_NOT_OPEN", "desktop lease session closed");
      const remoteAgentOp = payload.channel === REMOTE_AGENT_CHANNEL ? payload.args?.[0]?.op : void 0;
      const read = isCompletedInvokeRetryableReadChannel(payload.channel) || remoteAgentOp === "poll" || remoteAgentOp === "caps";
      if (!pinned && (useSession || session && read && target.needsLinkRecovery(dst))) {
        return invokeThroughSession(dst, payload, timeoutMs, options);
      }
      const bootstrap = desktop?.op === "capabilities" || desktop?.op === "screens" || desktop?.op === "start" || desktop?.op === "permissions" && desktop.action === "check" || desktop?.op === "credential" && (desktop.kind === "open" || desktop.kind === "exchange" || desktop.kind === "prepare" || desktop.kind === "status");
      const eligible = read || bootstrap || payload.channel === REMOTE_RESOURCE_MANIFEST_CHANNEL || payload.channel === REMOTE_RESOURCE_LIST_CHANNEL || payload.channel === REMOTE_RESOURCE_GET_CHANNEL;
      pruneStalledPeers();
      const invokeOnTarget = async (callOptions, budgetMs = timeoutMs) => {
        const targetWasReady = target.isLinkReady(dst);
        const targetGeneration = targetWasReady && session ? target.getPeerLinkGeneration(dst) : 0;
        const invokeStartedAt = performance.now();
        try {
          const result = await target.invoke(dst, payload, budgetMs, callOptions);
          const activeStalled = targetReturnStalled.get(dst);
          if (activeStalled && invokeStartedAt >= activeStalled.since) {
            targetReturnStalled.delete(dst);
          }
          return result;
        } catch (error) {
          if (error instanceof DeviceLinkError && error.code === "INVOKE_TIMEOUT" && targetWasReady && session && links.sessionStreamId(dst) === session && target.getPeerLinkGeneration(dst) === targetGeneration) {
            const existing = targetReturnStalled.get(dst);
            if (!existing || existing.generation !== targetGeneration || existing.session !== session) {
              targetReturnStalled.set(dst, { generation: targetGeneration, session, since: performance.now() });
            }
          }
          throw error;
        } finally {
          tryRetireSupersededTarget(dst);
        }
      };
      const historyId = routeOptions?.isFocusedHistory && !options?.cancelWait && isLatestHistoryRead(payload) && !options?.background && !options?.preSendAsync && !isScopedPeer(dst) && typeof payload.args?.[0] === "string" ? payload.args[0] : void 0;
      const focus = historyId && routeOptions?.historyFocusToken?.();
      const focusedHistory = () => !!historyId && focus === routeOptions?.historyFocusToken?.() && focusedHistoryAllowed(dst, historyId);
      const free = () => !focus || !supplemented.has(focus) && !sessionReads.has(focus);
      if (focusedHistory() && free()) {
        const claim = () => {
          if (!focus) return true;
          if (supplemented.has(focus)) return false;
          supplemented.add(focus);
          return true;
        };
        const params = {
          dst,
          payload,
          options,
          timeoutMs,
          links,
          original: invokeOnTarget,
          silent: silentHistoryStreams,
          checkAfterMs: () => ackWindow(dst),
          claim,
          current: focusedHistory,
          releaseUnsent: () => {
            if (focus) supplemented.delete(focus);
          }
        };
        const sessionFirst = async (stream, budgetMs) => {
          if (focus) sessionReads.add(focus);
          try {
            return await readWithLinkRecovery({
              ...params,
              stream,
              target,
              timeoutMs: budgetMs,
              recover: routeOptions?.recoverHistoryLink
            });
          } finally {
            if (focus) sessionReads.delete(focus);
          }
        };
        const recovering = target.needsLinkRecovery(dst) || !target.isLinkReady(dst);
        if (session && silentHistoryStreams.get(dst) !== session && (recovering || targetReturnStalled.has(dst) || historyAckStalled(dst))) {
          return sessionFirst(session, timeoutMs);
        }
        if (target.isLinkReady(dst)) {
          const originalGeneration = target.getPeerLinkGeneration(dst);
          return readWithSessionRecovery({
            ...params,
            free,
            sessionFirst,
            originalLink: () => target.getPeerLinkGeneration(dst) === originalGeneration,
            connectionEpoch: () => target.getConnectionEpoch?.(),
            ackStalled: (single) => historyAckStalled(dst, single)
          });
        }
      }
      if (!session || !pinned && (!eligible || !target.isLinkReady(dst))) return invokeOnTarget(options);
      const control = useSession ? links : target;
      const generation = control.getPeerLinkGeneration(dst);
      const current = () => links.sessionStreamId(dst) === session && !control.isOutboundExplicitlyClosed(dst) && control.getPeerLinkGeneration(dst) === generation;
      const deadline = timeoutMs === void 0 ? Infinity : performance.now() + timeoutMs;
      const guarded = { ...options, beforeDispatch: () => {
        options?.beforeDispatch?.();
        if (!current()) throw new DeviceLinkError("LINK_NOT_OPEN", "route changed before session dispatch");
        if (performance.now() >= deadline) throw new DeviceLinkError("BACKPRESSURE", "invoke expired before session dispatch");
      } };
      const invokeOnSession = async (budgetMs) => {
        const result = await invokeThroughSession(dst, payload, budgetMs, guarded);
        if (desktop?.op === "start" && result.ok) {
          const granted = result.result?.lease;
          if (typeof granted === "string" && granted) desktopLeases.set(dst, { session, lease: granted });
        }
        return result;
      };
      if (pinned) {
        const result = await invokeThroughSession(dst, payload, timeoutMs, guarded);
        if (desktop?.op === "stop" && result.ok && desktopLeases.get(dst) === bound) desktopLeases.delete(dst);
        return result;
      }
      const stalled = targetReturnStalled.get(dst);
      if (read && stalled && stalled.generation === generation && stalled.session === session) {
        log?.debug(`agent-net routing read past stalled return path to session peer=${dst.slice(0, 8)} channel=${payload.channel}`);
        return invokeOnSession(timeoutMs);
      }
      try {
        return await invokeOnTarget({ ...options, canRerouteBeforeWrite: current });
      } catch (error) {
        if (error instanceof DeviceLinkUnsentInvokeError && current() && performance.now() < deadline) {
          log?.debug(`agent-net routing unsent invoke to session peer=${dst.slice(0, 8)} channel=${payload.channel}`);
          const remaining = timeoutMs === void 0 ? void 0 : Math.ceil(deadline - performance.now());
          return invokeOnSession(remaining);
        }
        throw error;
      }
    });
  };
  const perPeer = {
    openLink: async (dst, payload, timeoutMs, options) => {
      options?.preSend?.();
      if (!links.ownsOutbound(dst) && !links.available(dst) && target.getReliableSendQueueDepth(dst) === 0 && (deviceLinkIdle(target, dst) || canHandoffOpenLink(dst))) {
        const wait = links.sessionWait(dst);
        if (wait) {
          const startedAt = performance.now();
          await wait;
          log?.debug(`agent-net session route waited peer=${dst.slice(0, 24)} ms=${Math.round(performance.now() - startedAt)} session=${outboundBySession(dst)}`);
        }
      }
      options?.preSend?.();
      options?.beforeDispatch?.();
      const useSession = outboundBySession(dst);
      pruneStalledPeers();
      if (useSession || links.involves(dst)) log?.debug(`agent-net session route openLink peer=${dst.slice(0, 24)} session=${useSession} owned=${links.ownsOutbound(dst)} available=${links.available(dst)} deviceLinkReady=${target.isLinkReady(dst)} deviceLinkRecovery=${target.needsLinkRecovery(dst)} deviceLinkQueue=${target.getReliableSendQueueDepth(dst)}`);
      const handoff = !useSession && links.available(dst) && (target.needsLinkRecovery(dst) || target.isLinkReady(dst)) && canHandoffOpenLink(dst);
      const openOnSession = async (switching, remainingMs) => {
        if (switching) log?.debug(`agent-net control recovery switching to session peer=${dst.slice(0, 8)}`);
        targetReturnStalled.delete(dst);
        const moveReads = switching ? catalogHandoff(dst) : void 0;
        const accepted = await links.openLink(dst, payload, remainingMs, options);
        if (links.ownsOutbound(dst)) targetOutboundPeers.delete(dst);
        if (switching && links.ownsOutbound(dst)) {
          if (isScopedPeer(dst) && (target.isLinkReady(dst) || target.needsLinkRecovery(dst))) {
            pendingRetire.add(dst);
            tryRetireSupersededTarget(dst);
          }
          if (moveReads && links.isLinkReady(dst)) {
            const stream = links.sessionStreamId(dst);
            const generation = links.getPeerLinkGeneration(dst);
            moveReads((request, budget, check) => links.invoke(dst, request, budget, {
              background: true,
              preSend: () => {
                if (!links.isLinkReady(dst) || links.sessionStreamId(dst) !== stream || links.getPeerLinkGeneration(dst) !== generation || routeOptions?.isHandoffBlocked?.(dst) || routeOptions?.canRecoverPendingOpen?.(dst) === false) {
                  throw new DeviceLinkError("LINK_NOT_OPEN", "session changed before catalog handoff");
                }
                check();
              }
            }));
          }
          routeOptions?.onSessionHandoff?.(dst);
        }
        return accepted;
      };
      if (useSession || handoff) return openOnSession(handoff, timeoutMs);
      const outbound = targetOutboundPeers.get(dst) ?? { pending: 0, accepted: false };
      targetOutboundPeers.set(dst, outbound);
      outbound.pending++;
      try {
        links.noteDeviceLinkLink(dst, "outbound");
        const watch = !isScopedPeer(dst) && target.needsLinkRecovery(dst) && !target.isLinkReady(dst) && target.connectionFor(dst) === target && !options?.preSendAsync;
        const accepted = await target.openLink(dst, payload, timeoutMs, watch ? {
          ...options,
          watchRecovery: (resume) => {
            const deadline = performance.now() + (timeoutMs ?? Infinity);
            let timer;
            let waited = false;
            const check = (peer) => {
              if (peer !== dst || timer !== void 0 || targetOutboundPeers.get(dst) !== outbound || !links.available(dst) || links.ownsOutbound(dst) || target.connectionFor(dst) !== target || target.isLinkReady(dst) || target.isOutboundExplicitlyClosed(dst) || !canHandoffOpenLink(dst) || routeOptions?.canRecoverPendingOpen?.(dst) === false) return;
              if (!waited && routeOptions?.canRecoverPendingOpen) {
                const rtt = links.peerRttMs?.(dst) ?? 0;
                const grace = Math.min(
                  Math.max(MOBILE_OPEN_ACCEPT_MIN_MS, 4 * rtt),
                  MOBILE_OPEN_ACCEPT_MAX_MS,
                  Math.floor((deadline - performance.now()) / 4)
                );
                if (grace > 0) {
                  waited = true;
                  timer = setTimeout(() => {
                    timer = void 0;
                    check(dst);
                  }, grace);
                  return;
                }
              }
              resume((remainingMs) => openOnSession(true, remainingMs));
            };
            const off = both(() => links.onPeerSendProgress(check), () => target.onPeerSendProgress(check));
            const offForeground = routeOptions?.onForeground?.(() => check(dst));
            return () => {
              clearTimeout(timer);
              off();
              offForeground?.();
            };
          }
        } : options);
        outbound.accepted = target.isLinkReady(dst) || target.needsLinkRecovery(dst);
        return accepted;
      } finally {
        outbound.pending--;
        if (!outbound.pending && !outbound.accepted && targetOutboundPeers.get(dst) === outbound) {
          targetOutboundPeers.delete(dst);
        }
      }
    },
    closeLink: (dst, reason, direction = "outbound", requestId) => {
      if (direction !== "inbound") {
        targetOutboundPeers.delete(dst);
        targetReturnStalled.delete(dst);
        silentHistoryStreams.delete(dst);
        pendingRetire.delete(dst);
      }
      const session = direction === "inbound" ? links.ownsInbound(dst) : links.ownsOutbound(dst) || links.needsLinkRecovery(dst);
      if (session) {
        links.closeLink(dst, reason, direction);
        if (direction !== "inbound" && (target.isLinkReady(dst) || target.needsLinkRecovery(dst))) {
          target.closeLink(dst, reason, direction, requestId);
        } else if (direction === "inbound" && reason !== "transport-timeout") {
          target.retireInboundPendingFrames?.(dst);
        }
      } else target.closeLink(dst, reason, direction, requestId);
    },
    invoke,
    canCancelInvokeBeforeWrite,
    isLinkReady: (dst) => links.ownsOutbound(dst) ? links.isLinkReady(dst) : target.isLinkReady(dst),
    hasActiveOutboundLink: (dst) => links.ownsOutbound(dst) || links.needsLinkRecovery(dst) || links.hasPendingRequestsTo(dst) || (target.hasActiveOutboundLink?.(dst) ?? false),
    needsLinkRecovery: (dst) => links.knowsOutbound(dst) ? links.needsLinkRecovery(dst) : target.needsLinkRecovery(dst) || needsLegacyHandoff(dst),
    hasPendingRequestsTo: (dst) => links.hasPendingRequestsTo(dst) || target.hasPendingRequestsTo(dst),
    isOutboundExplicitlyClosed: (dst) => links.knowsOutbound(dst) ? links.isOutboundExplicitlyClosed(dst) : target.isOutboundExplicitlyClosed(dst),
    getPeerLinkGeneration: (dst) => links.ownsGeneration(dst) ? links.getPeerLinkGeneration(dst) : target.getPeerLinkGeneration(dst),
    getInboundSessionToken: (dst) => links.getInboundSessionToken(dst) ?? target.getInboundSessionToken?.(dst),
    hasDetachedInboundSession: (dst, token) => !links.ownsInbound(dst) && target.hasDetachedInboundSession(dst, token),
    hasBackgroundTransferPressure: (dst) => links.ownsInbound(dst) || (target.hasBackgroundTransferPressure?.(dst) ?? true),
    hasPendingInvokeResult: (dst, id) => !links.ownsInbound(dst) && (target.hasPendingInvokeResult?.(dst, id) ?? false),
    hasPeerViewPackageSupport: (dst) => !links.ownsOutbound(dst) && target.hasPeerViewPackageSupport(dst),
    getReliableSendQueueDepth: (dst) => links.ownsInbound(dst) ? links.getReliableSendQueueDepth(dst) : target.getReliableSendQueueDepth(dst),
    hasReliableSendProgress: (dst) => links.ownsInbound(dst) ? links.hasReliableSendProgress(dst) : target.hasReliableSendProgress?.(dst) ?? true,
    canSendPush: (dst, hasStagedPush) => links.ownsInbound(dst) ? links.canSendPush(dst) : links.hasInboundReplaceGrace(dst) ? false : target.canSendPush(dst, hasStagedPush),
    sendLinkAccept: (dst, requestId, payload) => {
      if (links.ownsLinkOpen(dst, requestId)) {
        const capabilities = payload.capabilities?.filter((capability) => capability !== "view-package-v1");
        const accepted2 = links.sendLinkAccept(dst, requestId, capabilities ? { ...payload, capabilities } : payload);
        if (!targetOutboundPeers.has(dst)) target.retireSupersededInboundPeer?.(dst);
        return accepted2;
      }
      const accepted = target.sendLinkAccept(dst, requestId, payload);
      links.noteDeviceLinkLink(dst, "inbound");
      return accepted;
    },
    sendInvokeResult: (dst, requestId, payload, sendGuard, allowClosedLegacyResponse) => {
      if (links.ownsRequest(dst, requestId)) return links.sendInvokeResult(dst, requestId, payload, sendGuard);
      const allowClosed = allowClosedLegacyResponse === true || links.ownsInbound(dst);
      return allowClosed ? target.sendInvokeResult(dst, requestId, payload, sendGuard, true) : target.sendInvokeResult(dst, requestId, payload, sendGuard);
    },
    sendPush: (dst, channel2, payload, ownerStamp, sendGuard, allowClosedLegacyResponse) => {
      if (channel2 !== DL_REMOTE_TERMINAL_EVENT_CHANNEL && (links.ownsInbound(dst) || isSessionUnlinkedPushChannel(channel2) && links.available(dst))) {
        return links.sendPush(dst, channel2, payload, ownerStamp, sendGuard);
      }
      const allowClosed = allowClosedLegacyResponse === true || channel2 === DL_REMOTE_TERMINAL_EVENT_CHANNEL && links.ownsInbound(dst);
      return allowClosed ? target.sendPush(dst, channel2, payload, ownerStamp, sendGuard, true) : target.sendPush(dst, channel2, payload, ownerStamp, sendGuard);
    }
  };
  const targetIsSuperseded = (dst) => links.ownsOutbound(dst) || links.ownsInbound(dst) && !targetOutboundPeers.has(dst);
  const hasAcceptedTargetOutbound = (dst) => targetOutboundPeers.get(dst)?.accepted === true;
  const shouldSuppressTargetLinkClose = (env) => {
    if (env.kind !== "link-close" || !env.src) return false;
    const previous = targetCloseDecisions.get(env);
    if (previous !== void 0) return previous;
    const reason = env.payload?.reason;
    const suppress = isScopedPeer(env.src) && links.ownsInbound(env.src) || reason === "transport-timeout" && targetIsSuperseded(env.src) || reason === "user" && links.ownsInbound(env.src) && targetIsSuperseded(env.src);
    targetCloseDecisions.set(env, suppress);
    return suppress;
  };
  const merged = {
    onFrame: (cb) => both(
      () => target.onFrame((env) => {
        const suppress = shouldSuppressTargetLinkClose(env);
        if (env.kind === "link-close" && env.src && env.payload?.reason !== "transport-timeout") {
          targetOutboundPeers.delete(env.src);
        }
        if (suppress) return;
        return cb(env);
      }),
      () => links.onFrame((env) => {
        if (env.kind !== "invoke" || !env.payload) return cb(env);
        const request = sessionInvokePayload(env.payload);
        return cb(request && request !== env.payload ? { ...env, payload: request } : env);
      })
    ),
    onPeerRouteStateChanged: (cb) => both(
      () => target.onPeerRouteStateChanged((change) => {
        if (targetIsSuperseded(change.deviceId)) return;
        cb(change);
      }),
      () => links.onPeerRouteStateChanged((change) => {
        if (change.state === "offline" && !links.ownsOutbound(change.deviceId) && hasAcceptedTargetOutbound(change.deviceId)) return;
        cb(change);
      })
    ),
    onPeerStreamAccepted: (cb) => both(() => target.onPeerStreamAccepted(cb), () => links.onPeerStreamAccepted(cb)),
    onInboundPeerReleased: (cb) => both(() => target.onInboundPeerReleased(cb), () => links.onInboundPeerReleased(cb)),
    onPeerSendProgress: (cb) => both(() => target.onPeerSendProgress?.(cb) ?? (() => {
    }), () => links.onPeerSendProgress(cb)),
    noteRemoteControlDisabled: (deviceId) => {
      targetOutboundPeers.delete(deviceId);
      targetReturnStalled.delete(deviceId);
      silentHistoryStreams.delete(deviceId);
      links.noteRemoteControlDisabled(deviceId);
      target.noteRemoteControlDisabled(deviceId);
    },
    noteRemoteControlEnabled: (deviceId) => {
      links.noteRemoteControlEnabled(deviceId);
      target.noteRemoteControlEnabled(deviceId);
    },
    getPeerLinkSnapshots: () => {
      const sessions = links.getPeerLinkSnapshots();
      const seen = new Set(sessions.map((snapshot) => snapshot.deviceId));
      return [...sessions, ...target.getPeerLinkSnapshots().filter((snapshot) => !seen.has(snapshot.deviceId))];
    },
    start: () => {
      links.start();
      return target.start();
    },
    stop: (options) => {
      desktopLeases.clear();
      targetOutboundPeers.clear();
      targetReturnStalled.clear();
      silentHistoryStreams.clear();
      links.stop(options);
      return target.stop(options);
    }
  };
  const peerLinkCounters = (dst) => {
    const connection = target.connectionFor(dst);
    return {
      connection,
      connectionEpoch: connection.getConnectionEpoch(),
      deviceLinkGeneration: connection.getPeerLinkGeneration(dst),
      sessionGeneration: links.getPeerLinkGeneration(dst)
    };
  };
  const own = (connection) => connection === target ? router : connection;
  const router = {
    ...delegate(target, OWNED_BY_CONNECTION),
    hasOfflineDirectPath: (dst) => target.connectionFor(dst).hasOfflineDirectPath(dst),
    onPeerPathChanged: (cb) => target.onPeerPathChanged((change) => {
      cb(targetIsSuperseded(change.deviceId) ? { ...change, superseded: true } : change);
    }),
    onPeerTransportReset: (cb) => target.onPeerTransportReset((change) => {
      if (targetIsSuperseded(change.deviceId)) return;
      cb(change);
    }),
    ...perPeer,
    ...merged,
    canReadFocusedHistory,
    connectionFor: (dst) => {
      const connection = target.connectionFor(dst);
      if (connection === target) return router;
      if (!links.knows(dst) && !links.ownsGeneration(dst)) return connection;
      return isScopedPeer(dst) ? scopedView(connection) : router;
    },
    crossAccountConnection: () => own(target.crossAccountConnection()),
    getPeerLinkCounters: peerLinkCounters
  };
  const views = /* @__PURE__ */ new WeakMap();
  const scopedView = (connection) => {
    let view = views.get(connection);
    if (!view) {
      view = {
        ...delegate(connection, OWNED_BY_CONNECTION),
        onPeerPathChanged: (cb) => connection.onPeerPathChanged((change) => {
          cb(targetIsSuperseded(change.deviceId) ? { ...change, superseded: true } : change);
        }),
        onPeerTransportReset: (cb) => connection.onPeerTransportReset((change) => {
          if (targetIsSuperseded(change.deviceId)) return;
          cb(change);
        }),
        onFrame: (cb) => connection.onFrame((env) => {
          if (shouldSuppressTargetLinkClose(env)) return;
          return cb(env);
        }),
        onPeerRouteStateChanged: (cb) => connection.onPeerRouteStateChanged((change) => {
          if (targetIsSuperseded(change.deviceId)) return;
          cb(change);
        }),
        onPeerStreamAccepted: (cb) => connection.onPeerStreamAccepted(cb),
        onInboundPeerReleased: (cb) => connection.onInboundPeerReleased(cb),
        onPeerSendProgress: (cb) => connection.onPeerSendProgress?.(cb) ?? (() => {
        }),
        noteRemoteControlDisabled: (deviceId) => connection.noteRemoteControlDisabled(deviceId),
        noteRemoteControlEnabled: (deviceId) => connection.noteRemoteControlEnabled(deviceId),
        getPeerLinkSnapshots: () => connection.getPeerLinkSnapshots(),
        start: () => connection.start(),
        stop: (options) => connection.stop(options),
        ...perPeer,
        connectionFor: (dst) => connection.connectionFor(dst),
        crossAccountConnection: () => connection.crossAccountConnection(),
        getPeerLinkCounters: peerLinkCounters
      };
      views.set(connection, view);
    }
    return view;
  };
  return router;
}

// packages/agent-net-protocol/src/sharingOrigins.ts
function stripTrailingSlashes(value) {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end--;
  return value.slice(0, end);
}
function agentNetSharingSubject(accountId, accountRegion, networkRegion) {
  return accountRegion === networkRegion ? accountId : "x:" + accountRegion + ":" + accountId;
}

// packages/agent-net-protocol/src/mediaRoute.ts
var MEDIA_PLAINTEXT_CHUNK_BYTES = 1024 * 1024;
var MEDIA_ENCRYPTED_HEADER_BYTES = 221;
var MEDIA_TRANSFER_DIRECT = "direct-v1";
var MEDIA_TRANSFER_HEADER = "x-agent-net-media-transfer";
function directMediaRequestValid(value) {
  if (!value || typeof value !== "object") return false;
  const request = value;
  if (!["GET", "PUT", "POST"].includes(request.method) || typeof request.url !== "string" || request.url.length > 4096 || !Number.isSafeInteger(request.expiresAt) || !request.headers || typeof request.headers !== "object" || Array.isArray(request.headers)) return false;
  const headers = Object.entries(request.headers);
  if (headers.length > 16 || !headers.every(([name, header]) => /^[A-Za-z0-9-]{1,64}$/.test(name) && typeof header === "string" && header.length <= 1024 && !/[\r\n]/.test(header) && !["authorization", "cookie", "host"].includes(name.toLowerCase()))) return false;
  try {
    const url = new URL(request.url);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}
var DIRECT_ACCELERATE_PREFERENCE_TTL_MS = 30 * 6e4;
var DIRECT_READ_HEDGE_DELAY_MS = 1500;
var DIRECT_UPLOAD_DEFAULT_TIMEOUT_MS = 6e5;
var DIRECT_UPLOAD_FALLBACK_TIMEOUT_MS = 6e4;
var DIRECT_UPLOAD_PRIMARY_CUTOFF_MIN_MS = 6e3;
var DIRECT_UPLOAD_PRIMARY_CUTOFF_MAX_MS = 3e4;
var DIRECT_UPLOAD_SLOW_FLOOR_BYTES_PER_SEC = 128 * 1024;
var DIRECT_UPLOAD_SLOW_SAMPLE_MIN_MS = 2500;
var DIRECT_UPLOAD_PROBE_THRESHOLD_BYTES = 2 * MEDIA_PLAINTEXT_CHUNK_BYTES;
var DIRECT_UPLOAD_PROBE_CHUNK_BYTES = MEDIA_ENCRYPTED_HEADER_BYTES + MEDIA_PLAINTEXT_CHUNK_BYTES + 16;
function isAllowedDirectProtocol(url, allowHttp) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || allowHttp && parsed.protocol === "http:";
  } catch {
    return false;
  }
}
function parseDirectMediaGrant(value, allowHttp) {
  const envelope = value && typeof value === "object" ? value : null;
  if (!envelope || !directMediaRequestValid(envelope.request)) throw new Error("INVALID_DIRECT_MEDIA_REQUEST");
  if (!isAllowedDirectProtocol(envelope.request.url, allowHttp)) throw new Error("INSECURE_DIRECT_MEDIA_REQUEST");
  const request = envelope.request;
  const candidate = envelope.accelerate;
  if (directMediaRequestValid(candidate) && isAllowedDirectProtocol(candidate.url, allowHttp) && candidate.method === request.method && candidate.url !== request.url) {
    return {
      request,
      accelerate: candidate,
      ...envelope.preferAccelerate === true ? { preferAccelerate: true } : {}
    };
  }
  return { request };
}
function directUploadPrimaryCutoffMs(bytes) {
  const scaled = Math.ceil(Math.max(1, bytes) / DIRECT_UPLOAD_SLOW_FLOOR_BYTES_PER_SEC) * 1e3;
  return Math.min(DIRECT_UPLOAD_PRIMARY_CUTOFF_MAX_MS, Math.max(DIRECT_UPLOAD_PRIMARY_CUTOFF_MIN_MS, scaled));
}
function isSlowDirectUpload(bytes, elapsedMs) {
  if (elapsedMs < DIRECT_UPLOAD_SLOW_SAMPLE_MIN_MS) return false;
  return bytes * 1e3 / elapsedMs < DIRECT_UPLOAD_SLOW_FLOOR_BYTES_PER_SEC;
}
var DirectMediaRouteState = class {
  constructor(now = Date.now) {
    this.now = now;
  }
  accelerateUntil = 0;
  suppressAccelerateUntil = 0;
  primaryCalibrated = false;
  resetGeneration = 0;
  get generation() {
    return this.resetGeneration;
  }
  prefersAccelerate(serverHint = false) {
    const current = this.now();
    if (current < this.suppressAccelerateUntil) return false;
    if (current < this.accelerateUntil) return true;
    return serverHint === true;
  }
  shouldProbeFirstChunk(serverHint = false) {
    return !this.primaryCalibrated && !this.prefersAccelerate(serverHint);
  }
  preferAccelerate() {
    this.accelerateUntil = this.now() + DIRECT_ACCELERATE_PREFERENCE_TTL_MS;
    this.suppressAccelerateUntil = 0;
    this.primaryCalibrated = false;
  }
  noteAccelerateHealthy() {
    const current = this.now();
    if (current < this.accelerateUntil) {
      this.accelerateUntil = current + DIRECT_ACCELERATE_PREFERENCE_TTL_MS;
    }
    this.suppressAccelerateUntil = 0;
  }
  notePrimaryHealthy() {
    this.primaryCalibrated = true;
    this.accelerateUntil = 0;
  }
  notePrimarySlow() {
    if (this.now() < this.suppressAccelerateUntil) {
      this.primaryCalibrated = true;
      return;
    }
    this.preferAccelerate();
  }
  notePrimaryUploadOutcome(bytes, elapsedMs, hasAccelerate) {
    if (hasAccelerate && isSlowDirectUpload(bytes, elapsedMs)) {
      this.notePrimarySlow();
      return;
    }
    this.notePrimaryHealthy();
  }
  clearAccelerate() {
    this.accelerateUntil = 0;
    this.suppressAccelerateUntil = this.now() + DIRECT_ACCELERATE_PREFERENCE_TTL_MS;
  }
  reset() {
    this.accelerateUntil = 0;
    this.suppressAccelerateUntil = 0;
    this.primaryCalibrated = false;
    this.resetGeneration += 1;
  }
};

// packages/agent-net-protocol/src/clockOffset.ts
var AGENT_NET_CLOCK_OFFSET_ENABLE_MS = 3e4;
var AGENT_NET_CLOCK_OFFSET_CLEAR_MS = 15e3;
var MAX_CLOCK_OFFSET_ENTRIES = 64;
function normalizeAgentNetClockOffsetKey(base) {
  const trimmed = stripTrailingSlashes(base.trim());
  try {
    const url = new URL(trimmed);
    const pathname = stripTrailingSlashes(url.pathname);
    return pathname && pathname !== "/" ? url.origin + pathname : url.origin;
  } catch {
    return trimmed;
  }
}
function extractDateHeader(headers) {
  if (!headers) return null;
  if (typeof headers.get === "function") {
    const value = headers.get("date");
    return typeof value === "string" && value.trim() ? value : null;
  }
  const record4 = headers;
  const raw = record4.date ?? record4.Date;
  if (typeof raw === "string" && raw.trim()) return raw;
  if (Array.isArray(raw) && typeof raw[0] === "string" && raw[0].trim()) return raw[0];
  return null;
}
var AgentNetClockOffsetStore = class {
  constructor(now = () => Date.now()) {
    this.now = now;
  }
  offsets = /* @__PURE__ */ new Map();
  size() {
    return this.offsets.size;
  }
  offsetMs(base) {
    const key2 = normalizeAgentNetClockOffsetKey(base);
    const existing = this.offsets.get(key2);
    if (existing === void 0) return 0;
    this.offsets.delete(key2);
    this.offsets.set(key2, existing);
    return existing;
  }
  proofNow(base, now = this.now()) {
    return now + this.offsetMs(base);
  }
  hasDiverged(base, signedOffsetMs) {
    return Math.abs(this.offsetMs(base) - signedOffsetMs) > AGENT_NET_CLOCK_OFFSET_CLEAR_MS;
  }
  seed(base, offsetMs) {
    if (!Number.isFinite(offsetMs)) return;
    const key2 = normalizeAgentNetClockOffsetKey(base);
    const normalized = Math.trunc(offsetMs);
    if (normalized === 0) {
      this.offsets.delete(key2);
      return;
    }
    this.write(key2, normalized);
  }
  syncFromDateHeader(base, rawDate, signedOffsetMs, now = this.now()) {
    const current = this.offsetMs(base);
    const baseline = signedOffsetMs ?? current;
    if (!rawDate) return Math.abs(current - baseline) > AGENT_NET_CLOCK_OFFSET_CLEAR_MS;
    const serverMs = Date.parse(rawDate);
    if (!Number.isFinite(serverMs) || serverMs <= 0) {
      return Math.abs(current - baseline) > AGENT_NET_CLOCK_OFFSET_CLEAR_MS;
    }
    const delta = Math.trunc(serverMs - now);
    const absDelta = Math.abs(delta);
    let nextOffset;
    if (absDelta > AGENT_NET_CLOCK_OFFSET_ENABLE_MS) {
      nextOffset = delta;
    } else if (absDelta <= AGENT_NET_CLOCK_OFFSET_CLEAR_MS) {
      nextOffset = 0;
    } else {
      nextOffset = Math.abs(delta - current) > AGENT_NET_CLOCK_OFFSET_CLEAR_MS ? 0 : current;
    }
    const key2 = normalizeAgentNetClockOffsetKey(base);
    if (nextOffset === 0) {
      this.offsets.delete(key2);
    } else {
      this.write(key2, nextOffset);
    }
    return Math.abs(nextOffset - baseline) > AGENT_NET_CLOCK_OFFSET_CLEAR_MS;
  }
  clear() {
    this.offsets.clear();
  }
  write(key2, offsetMs) {
    if (this.offsets.has(key2)) {
      this.offsets.delete(key2);
    } else if (this.offsets.size >= MAX_CLOCK_OFFSET_ENTRIES) {
      const oldest = this.offsets.keys().next().value;
      if (oldest !== void 0) this.offsets.delete(oldest);
    }
    this.offsets.set(key2, offsetMs);
  }
};
var sharedAgentNetClockOffsets = new AgentNetClockOffsetStore();

// packages/agent-net-protocol/src/index.ts
var API = "/api/agent-net";
var MAX_FRAME_BYTES2 = 64 * 1024;
var MAX_CONTROL_BYTES = 1024 * 1024;
var MAX_MEDIA_OBJECT_BYTES = 2 * 1024 * 1024 * 1024 + MAX_FRAME_BYTES2;
var MAX_MEDIA_BINARY_CHUNK_BYTES = 8 * 1024 * 1024;
var MEDIA_NETWORK_QUOTA_BYTES = 8 * 1024 * 1024 * 1024;
var CERT_LIFETIME_MS = 14 * 24 * 60 * 60 * 1e3;
var PRIVATE_MEMBERSHIP_EXPIRES_AT = Number.MAX_SAFE_INTEGER;
var MAX_GRANT_LIFETIME_MS = 30 * 60 * 1e3;
var ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,127}$/;
var KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;
var INSTANCE_HEADER = "x-agent-net-instance";
var RECONNECT_NOTICE = "reconnect";
function delegationPrincipalMatches(a, b) {
  return a.id === b.id && a.kind === b.kind && a.networkId === b.networkId && a.resourceId === b.resourceId && a.hostDeviceId === b.hostDeviceId && a.guestDeviceId === b.guestDeviceId && a.guestSigningKey === b.guestSigningKey && a.guestTransportKey === b.guestTransportKey && a.issuerCertificate.signingKey === b.issuerCertificate.signingKey && a.issuerCertificate.transportKey === b.issuerCertificate.transportKey && a.scope?.memberId === b.scope?.memberId && a.scope?.guestSubject === b.scope?.guestSubject && a.scope?.memberVersion === b.scope?.memberVersion;
}
function delegationEndpointCertificate(d, deviceId, now = Date.now()) {
  if (deviceId === d.hostDeviceId) return d.issuerCertificate;
  return d.executors?.find((e) => e.certificate.deviceId === deviceId && e.expiresAt > now)?.certificate;
}
function delegationVisibleTo(d, identity, own) {
  if (own) return delegationPrincipalMatches(d, own) && d.guestDeviceId === identity.deviceId && d.guestSigningKey === identity.signingKey && d.guestTransportKey === identity.transportKey;
  const endpoint3 = delegationEndpointCertificate(d, identity.deviceId);
  return endpoint3?.signingKey === identity.signingKey && endpoint3.transportKey === identity.transportKey;
}
function delegationRequestPolicyValid(value, host, now = Date.now()) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value;
  const id = (v) => typeof v === "string" && ID_PATTERN.test(v);
  const key2 = (v) => typeof v === "string" && KEY_PATTERN.test(v) && /[AEIMQUYcgkosw048]$/.test(v);
  return Object.keys(r).length === 11 && id(r.id) && (r.kind === "shared-task" || r.kind === "provider-share" || r.kind === "device-share") && r.hostDeviceId === host.deviceId && r.networkId === host.networkId && id(r.resourceId) && id(r.guestDeviceId) && key2(r.guestSigningKey) && key2(r.guestTransportKey) && delegationScopeValid(r.scope) && Number.isSafeInteger(r.requestedAt) && r.requestedAt >= 0 && r.requestedAt <= now + 3e4 && Number.isSafeInteger(r.expiresAt) && r.expiresAt > now && r.expiresAt > r.requestedAt && r.expiresAt - r.requestedAt <= MAX_GRANT_LIFETIME_MS;
}
function delegationScopeValid(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const s = value;
  return Object.keys(s).length === 3 && typeof s.memberId === "string" && ID_PATTERN.test(s.memberId) && typeof s.guestSubject === "string" && ID_PATTERN.test(s.guestSubject) && Number.isSafeInteger(s.memberVersion) && s.memberVersion >= 1;
}
var STUN_HOST_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
function isAgentNetStunHost(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 253) return false;
  const labels = value.split(".");
  if (!labels.every((label) => STUN_HOST_LABEL.test(label))) return false;
  if (!labels.every((label) => /^\d+$/.test(label))) return true;
  return labels.length === 4 && labels.every((label) => Number(label) <= 255 && (label === "0" || !label.startsWith("0")));
}
function agentNetStunServer(apiBase, info) {
  if (!info || typeof info !== "object") return null;
  const { udpPort, stunHost } = info;
  if (typeof udpPort !== "number" || !Number.isInteger(udpPort) || udpPort < 1 || udpPort > 65535) return null;
  if (isAgentNetStunHost(stunHost)) return stunHost + ":" + udpPort;
  try {
    return new URL(apiBase).hostname + ":" + udpPort;
  } catch {
    return null;
  }
}
function certificatePayload(c) {
  return JSON.stringify([
    "cindy-agent-net/certificate/2",
    c.v,
    c.networkId,
    c.subject,
    c.deviceId,
    c.signingKey,
    c.transportKey,
    c.role,
    c.issuedAt,
    c.expiresAt,
    c.serial
  ]);
}
function certificatePolicyValid(value, now = Date.now()) {
  if (!value || typeof value !== "object") return false;
  const c = value;
  const id = (v) => typeof v === "string" && ID_PATTERN.test(v);
  const key2 = (v) => typeof v === "string" && KEY_PATTERN.test(v) && /[AEIMQUYcgkosw048]$/.test(v);
  const time = (v) => Number.isSafeInteger(v) && Number(v) >= 0;
  return Object.keys(c).length === 11 && c.v === 2 && id(c.networkId) && id(c.subject) && id(c.deviceId) && id(c.serial) && key2(c.signingKey) && key2(c.transportKey) && ["owner", "member"].includes(c.role) && time(c.issuedAt) && time(c.expiresAt) && c.issuedAt <= now + 3e4 && c.expiresAt > now && c.expiresAt > c.issuedAt && (c.networkId.startsWith("private:") || c.expiresAt - c.issuedAt <= CERT_LIFETIME_MS) && typeof c.signature === "string";
}
function delegationPayload(d) {
  return JSON.stringify([
    "cindy-agent-net/delegation/2",
    d.v,
    d.id,
    d.kind,
    d.networkId,
    d.hostDeviceId,
    d.resourceId,
    d.guestDeviceId,
    d.guestSigningKey,
    d.guestTransportKey,
    d.issuedAt,
    d.expiresAt,
    d.issuerCertificate,
    ...d.scope === void 0 ? [] : [[d.scope.memberId, d.scope.guestSubject, d.scope.memberVersion]],
    ...d.executors === void 0 ? [] : [d.executors.map((e) => [e.generation, e.certificate, e.expiresAt])]
  ]);
}
function sharingIdentityPayload(networkId, rootPublicKey, deviceId, signingKey) {
  return JSON.stringify(["cindy-agent-net/sharing-identity/2", networkId, rootPublicKey, deviceId, signingKey]);
}
var SHARING_ACCOUNT_SCHEME = "AgentNetAccount";
var PROVIDER_SHARE_MEMBERSHIPS_FEATURE = "provider-share-memberships-v1";
var MAX_PROVIDER_SHARE_MEMBERSHIPS = 512;
function sharingAccountPayload(deviceId, signingKey) {
  return JSON.stringify(["cindy-agent-net/sharing-account/1", deviceId, signingKey]);
}
function providerShareMembershipsValid(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const memberships = value.memberships;
  const valid = (item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const m = item;
    return typeof m.shareId === "string" && ID_PATTERN.test(m.shareId) && typeof m.networkId === "string" && ID_PATTERN.test(m.networkId) && typeof m.rootPublicKey === "string" && KEY_PATTERN.test(m.rootPublicKey) && /[AEIMQUYcgkosw048]$/.test(m.rootPublicKey);
  };
  return Array.isArray(memberships) && memberships.length <= MAX_PROVIDER_SHARE_MEMBERSHIPS && memberships.every(valid) && new Set(memberships.map((m) => m.shareId)).size === memberships.length;
}
function guestRequestPath(path, networkId, delegationId) {
  return JSON.stringify(["cindy-agent-net/guest-request/2", path, networkId, delegationId]);
}
function delegationPolicyValid(value, now = Date.now()) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const d = value;
  const id = (v) => typeof v === "string" && ID_PATTERN.test(v);
  const key2 = (v) => typeof v === "string" && KEY_PATTERN.test(v) && /[AEIMQUYcgkosw048]$/.test(v);
  return d.v === 2 && id(d.id) && (d.kind === "provider-share" || d.kind === "shared-task" || d.kind === "device-share" && !!d.scope) && id(d.resourceId) && id(d.guestDeviceId) && key2(d.guestSigningKey) && key2(d.guestTransportKey) && (d.scope === void 0 || delegationScopeValid(d.scope)) && (d.executors === void 0 || d.kind === "provider-share" && !!d.scope && Array.isArray(d.executors) && d.executors.length <= 32 && new Set(d.executors.map((e) => e?.certificate?.deviceId)).size === d.executors.length && d.executors.every((e) => e && id(e.generation) && certificatePolicyValid(e.certificate, d.issuedAt) && e.certificate.networkId === d.networkId && e.certificate.subject === d.issuerCertificate?.subject && e.certificate.deviceId !== d.hostDeviceId && Number.isSafeInteger(e.expiresAt) && e.expiresAt > d.issuedAt && e.expiresAt <= d.expiresAt && e.expiresAt <= e.certificate.expiresAt)) && Number.isSafeInteger(d.issuedAt) && d.issuedAt >= 0 && Number.isSafeInteger(d.expiresAt) && d.issuedAt <= now + 3e4 && d.expiresAt > now && d.expiresAt > d.issuedAt && d.expiresAt - d.issuedAt <= MAX_GRANT_LIFETIME_MS && certificatePolicyValid(d.issuerCertificate, now) && d.issuerCertificate.networkId === d.networkId && d.issuerCertificate.deviceId === d.hostDeviceId && typeof d.signature === "string";
}
function requestPayload(method, path, bodyHash, p) {
  return JSON.stringify(["cindy-agent-net/request/2", method.toUpperCase(), path, bodyHash, p.at, p.nonce]);
}
function encodeDatagrams(deviceId, datagrams) {
  if (!ID_PATTERN.test(deviceId)) throw new Error("INVALID_DATAGRAM_FRAME");
  const id = Uint8Array.from(deviceId, (character) => character.charCodeAt(0));
  if (!ID_PATTERN.test(deviceId) || id.length > 255 || datagrams.length === 0) throw new Error("INVALID_DATAGRAM_FRAME");
  let size = 2 + id.length;
  for (const packet of datagrams) {
    if (packet.length === 0 || packet.length > 65507) throw new Error("INVALID_DATAGRAM_FRAME");
    size += 2 + packet.length;
  }
  if (size > MAX_FRAME_BYTES2) throw new Error("INVALID_DATAGRAM_FRAME");
  const frame = new Uint8Array(size);
  frame[0] = 1;
  frame[1] = id.length;
  frame.set(id, 2);
  let at = 2 + id.length;
  for (const packet of datagrams) {
    frame[at++] = packet.length >>> 8;
    frame[at++] = packet.length & 255;
    frame.set(packet, at);
    at += packet.length;
  }
  return frame;
}
function decodeDatagrams(frame) {
  if (frame.length < 5 || frame.length > MAX_FRAME_BYTES2 || frame[0] !== 1 || frame[1] === 0) return null;
  let at = 2 + frame[1];
  if (at >= frame.length) return null;
  const encodedId = frame.subarray(2, at);
  if (encodedId.some((byte) => byte > 127)) return null;
  const deviceId = String.fromCharCode(...encodedId);
  if (!ID_PATTERN.test(deviceId)) return null;
  const datagrams = [];
  while (at < frame.length) {
    if (at + 2 > frame.length) return null;
    const length = frame[at] * 256 + frame[at + 1];
    at += 2;
    if (length === 0 || length > 65507 || at + length > frame.length) return null;
    datagrams.push(frame.subarray(at, at + length));
    at += length;
  }
  return datagrams.length ? { deviceId, datagrams } : null;
}

// packages/agent-net/src/portableBytes.ts
function fromBase64Url(text) {
  const result = decodeBase64Url(text);
  if (result === null) throw new Error("INVALID_BASE64URL");
  return result;
}
var toBase64Url = encodeBase64Url;
var cachedEncoderCtor;
var cachedEncoder = null;
var cachedDecoderCtor;
var cachedDecoder = null;
var utf8 = (text) => {
  const Ctor = globalThis.TextEncoder;
  if (typeof Ctor === "function") {
    if (Ctor !== cachedEncoderCtor) {
      cachedEncoderCtor = Ctor;
      cachedEncoder = new Ctor();
    }
    return cachedEncoder.encode(text);
  }
  return utf8Bytes(text);
};
function decodeUtf8(bytes) {
  const Ctor = globalThis.TextDecoder;
  if (typeof Ctor === "function") {
    if (Ctor !== cachedDecoderCtor) {
      cachedDecoderCtor = Ctor;
      cachedDecoder = new Ctor("utf-8", { fatal: true });
    }
    return cachedDecoder.decode(bytes);
  }
  const chunks = [], units = [];
  const continuation = (offset) => {
    const value = bytes[offset];
    if (value === void 0 || (value & 192) !== 128) throw new Error("INVALID_UTF8");
    return value & 63;
  };
  for (let at = 0; at < bytes.length; ) {
    const first = bytes[at++];
    let code;
    if (first < 128) code = first;
    else if (first >= 194 && first <= 223) {
      code = (first & 31) << 6 | continuation(at++);
    } else if (first >= 224 && first <= 239) {
      const second = continuation(at++), third = continuation(at++);
      code = (first & 15) << 12 | second << 6 | third;
      if (code < 2048 || code >= 55296 && code <= 57343) throw new Error("INVALID_UTF8");
    } else if (first >= 240 && first <= 244) {
      code = (first & 7) << 18 | continuation(at++) << 12 | continuation(at++) << 6 | continuation(at++);
      if (code < 65536 || code > 1114111) throw new Error("INVALID_UTF8");
    } else throw new Error("INVALID_UTF8");
    if (code <= 65535) units.push(code);
    else {
      code -= 65536;
      units.push(55296 | code >>> 10, 56320 | code & 1023);
    }
    if (units.length >= 4096) {
      chunks.push(String.fromCharCode(...units));
      units.length = 0;
    }
  }
  if (units.length) chunks.push(String.fromCharCode(...units));
  return chunks.join("");
}
var keyHex = (text) => Array.from(fromBase64Url(text), (byte) => byte.toString(16).padStart(2, "0")).join("");
function concatBytes(parts) {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

// packages/agent-net/src/sharingClient.ts
var AgentNetSharingError = class extends Error {
  constructor(status, code, retryAt) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryAt = retryAt;
  }
};
async function readBoundedSharingText(response, kind, afterChunk = () => {
}) {
  const length = response.headers.get("content-length");
  if (length && /^\d+$/.test(length) && Number(length) > MAX_CONTROL_BYTES) throw new Error("SHARING_RESPONSE_TOO_LARGE");
  const readFailed = (cause) => {
    if (kind === "directory" && response.status === 200) throw new Error("INVALID_SHARING_RESPONSE", { cause });
    throw cause;
  };
  let text;
  if (response.body?.getReader) {
    const reader = response.body.getReader(), parts = [];
    let size = 0;
    try {
      for (; ; ) {
        const next = await reader.read().catch(readFailed);
        afterChunk();
        if (next.done) break;
        size += next.value.length;
        if (size > MAX_CONTROL_BYTES) {
          await reader.cancel();
          throw new Error("SHARING_RESPONSE_TOO_LARGE");
        }
        parts.push(next.value);
      }
      text = decodeUtf8(concatBytes(parts));
    } finally {
      reader.releaseLock();
    }
  } else text = await response.text().catch(readFailed);
  if (utf8(text).length > MAX_CONTROL_BYTES) throw new Error("SHARING_RESPONSE_TOO_LARGE");
  return text;
}
function withResponseContext(error, response) {
  if (!(error instanceof Error) || response.ok) return error;
  const responseRetryAt = response.status >= 500 ? sharingRetryDeadline(response.headers) : void 0;
  return Object.assign(error, { responseStatus: response.status, ...responseRetryAt !== void 0 ? { responseRetryAt } : {} });
}
async function readSharingJson(response, kind, afterChunk) {
  let text;
  try {
    text = await readBoundedSharingText(response, kind, afterChunk);
  } catch (error) {
    if (kind === "directory" && (response.status === 401 || response.status === 403)) return void 0;
    throw withResponseContext(error, response);
  }
  try {
    return JSON.parse(text);
  } catch {
    if (response.ok || kind === "request" && response.status !== 429) throw withResponseContext(new Error("INVALID_SHARING_RESPONSE"), response);
    return void 0;
  }
}
function sharingCardLifetimeMs(card) {
  const parts = card.split(".");
  if (parts.length !== 3) return;
  let claims;
  try {
    claims = JSON.parse(decodeUtf8(fromBase64Url(parts[1])));
  } catch {
    return;
  }
  const { iat, exp } = claims ?? {};
  if (typeof iat !== "number" || typeof exp !== "number" || !Number.isFinite(iat) || !Number.isFinite(exp) || exp <= iat || exp - iat > 300) return;
  return (exp - iat) * 1e3;
}
function sharingRetryDeadline(headers) {
  const value = headers.get("retry-after")?.trim();
  if (!value) return;
  const now = Date.now();
  const serverTime = Date.parse(headers.get("date") ?? "");
  const delay = /^\d+$/.test(value) ? Number(value) * 1e3 : Date.parse(value) - (Number.isFinite(serverTime) ? serverTime : now);
  if (Number.isFinite(delay) && delay >= 0) return now + delay;
}
var AgentNetSharingClient = class {
  constructor(options) {
    this.options = options;
    const url = new URL(options.base);
    if (url.username || url.password || url.search || url.hash || url.protocol !== "https:" && !(url.protocol === "http:" && (options.ownerPinnedHttp || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) throw new Error("SECURE_AGENT_NET_URL_REQUIRED");
    this.base = stripTrailingSlashes(options.base);
    this.clockOffsets = options.clockOffsets ?? sharedAgentNetClockOffsets;
  }
  base;
  clockOffsets;
  closed = false;
  cached = null;
  cardRequest = null;
  requests = /* @__PURE__ */ new Set();
  receipts = /* @__PURE__ */ new Set();
  current(check) {
    if (this.closed || check?.() === false) throw new Error("AGENT_NET_OWNER_CHANGED");
    this.options.assertCurrent();
  }
  card() {
    this.current();
    if (this.cached && this.cached.expiresAt - Date.now() > 3e4) return Promise.resolve(this.cached.card);
    if (this.cardRequest) return this.cardRequest;
    const { networkId, rootPublicKey, signer } = this.options;
    const bytes = this.options.hash(utf8(sharingIdentityPayload(networkId, rootPublicKey, signer.identity.deviceId, signer.identity.signingKey)));
    const nonce = Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
    const requestedAt = Date.now();
    this.cardRequest = this.options.getIdentityCard(nonce).then((value) => {
      this.current();
      const lifetime = typeof value.card === "string" && value.card.length <= 8192 ? sharingCardLifetimeMs(value.card) : void 0;
      if (lifetime === void 0) throw new Error("INVALID_AGENT_NET_IDENTITY_CARD");
      this.cached = { card: value.card, expiresAt: requestedAt + lifetime };
      return value.card;
    }).finally(() => {
      this.cardRequest = null;
    });
    return this.cardRequest;
  }
  async request(resource, options) {
    return this.requestWithClockRetry(resource, options, false);
  }
  async requestWithClockRetry(resource, options, retriedClockSkew, deadlineAt) {
    this.current(options.isCurrent);
    const resourcePath = /^\/api\/device-link\/(shared-tasks|provider-shares|device-shares)(\/|$)/.test(resource) ? resource.replace("/api/device-link/", "/api/agent-net/sharing/") : /^\/api\/agent-net\/sharing\/transport(?:\/status)?$/.test(resource) ? resource : "";
    const path = this.options.privateSharing ? resourcePath.replace("/api/agent-net/sharing/", "/api/agent-net/private-sharing/") : resourcePath;
    if (!path || path.includes("?") || path.includes("#") || new URL(this.base + path).pathname !== path || !["GET", "POST"].includes(options.method)) throw new Error("INVALID_AGENT_NET_SHARING_RESOURCE");
    const body = options.body === void 0 ? "" : JSON.stringify(options.body);
    if (utf8(body).length > 16384) throw new Error("SHARING_REQUEST_TOO_LARGE");
    const card = this.options.privateSharing ? void 0 : await this.card();
    this.current(options.isCurrent);
    const { signer } = this.options;
    const entropy = await signer.random();
    this.current(options.isCurrent);
    const signedOffset = this.clockOffsets.offsetMs(this.base);
    const proof = { at: Date.now() + signedOffset, nonce: entropy.slice(0, 24) };
    if (!/^[A-Za-z0-9_-]{24}$/.test(proof.nonce)) throw new Error("INVALID_NATIVE_RANDOM");
    const signature2 = await signer.sign(requestPayload(options.method, this.options.privateSharing ? JSON.stringify(["private-sharing/1", this.options.networkId, this.options.rootPublicKey, path]) : path, toBase64Url(this.options.hash(utf8(body))), proof));
    this.current(options.isCurrent);
    const authorization2 = (this.options.privateSharing ? "AgentNetPrivate " : "AgentNetIdentity ") + toBase64Url(utf8(JSON.stringify({
      networkId: this.options.networkId,
      ...this.options.privateSharing ? {} : { deviceId: signer.identity.deviceId, card },
      signingKey: signer.identity.signingKey,
      proof: { ...proof, signature: signature2 }
    })));
    const member = await this.options.memberAuthorization?.(options.method, path, body);
    this.current(options.isCurrent);
    let applicant;
    if (options.applicant) {
      const signer2 = options.applicant;
      if (signer2.identity.deviceId !== (this.options.privateSharing ? "guest:" + this.options.signer.identity.signingKey : this.options.signer.identity.deviceId)) throw new Error("APPLICANT_DEVICE_MISMATCH");
      const entropy2 = await signer2.random();
      this.current(options.isCurrent);
      const proof2 = { at: Date.now() + signedOffset, nonce: entropy2.slice(0, 24) };
      if (!/^[A-Za-z0-9_-]{24}$/.test(proof2.nonce)) throw new Error("INVALID_NATIVE_RANDOM");
      const signature3 = await signer2.sign(requestPayload(options.method, path, toBase64Url(this.options.hash(utf8(body))), proof2));
      this.current(options.isCurrent);
      applicant = toBase64Url(utf8(JSON.stringify({ ...proof2, signature: signature3 })));
    }
    const activeDeadline = deadlineAt ?? performance.now() + 15e3;
    const remainingMs = activeDeadline - performance.now();
    const controller = new AbortController();
    const timer = remainingMs > 0 ? setTimeout(() => controller.abort(), remainingMs) : null;
    if (remainingMs <= 0) controller.abort();
    const abort = () => controller.abort();
    if (options.signal?.aborted) controller.abort();
    else options.signal?.addEventListener("abort", abort, { once: true });
    this.requests.add(controller);
    if (options.observeResponse) this.receipts.add(controller);
    let shouldRetryClockSkew = false;
    try {
      const response = await (this.options.fetch ?? fetch)(this.base + path, {
        method: options.method,
        headers: {
          authorization: authorization2,
          ...member ? { "x-agent-net-authorization": member } : {},
          ...applicant ? { "x-agent-net-applicant": applicant } : {},
          ...body ? { "content-type": "application/json" } : {}
        },
        ...body ? { body } : {},
        redirect: "error",
        signal: controller.signal
      });
      if (!options.observeResponse) this.current(options.isCurrent);
      const clockAdjusted = response.redirected ? this.clockOffsets.hasDiverged(this.base, signedOffset) : this.clockOffsets.syncFromDateHeader(this.base, extractDateHeader(response.headers), signedOffset);
      const providerList = options.method === "GET" && (resource === "/api/device-link/provider-shares" || resource === "/api/device-link/provider-shares/received");
      const value = await readSharingJson(response, providerList ? "directory" : "request", () => {
        if (!options.observeResponse) this.current(options.isCurrent);
      });
      if (!response.ok) {
        this.current(options.isCurrent);
        const code = value?.error?.code;
        const errorCode = typeof code === "string" && /^[A-Z0-9_]{1,80}$/.test(code) ? code : "AGENT_NET_SHARING_FAILED";
        const retryableAuthCode = response.status === 401 && (errorCode === "ACCOUNT_AUTH_INVALID" || errorCode === "PRIVATE_IDENTITY_INVALID" || errorCode === "PROOF_INVALID") || response.status === 403 && Boolean(options.applicant) && (errorCode === "PERMISSION_DENIED" || errorCode === "FORBIDDEN");
        if (!retriedClockSkew && clockAdjusted && activeDeadline - performance.now() > 0 && retryableAuthCode) {
          shouldRetryClockSkew = true;
        } else {
          if (response.status === 401) this.cached = null;
          throw withResponseContext(new AgentNetSharingError(
            response.status,
            errorCode,
            response.status === 429 ? sharingRetryDeadline(response.headers) : void 0
          ), response);
        }
      } else {
        options.observeResponse?.(value);
        this.current(options.isCurrent);
        return value;
      }
    } finally {
      if (timer) clearTimeout(timer);
      controller.abort();
      options.signal?.removeEventListener("abort", abort);
      this.requests.delete(controller);
      this.receipts.delete(controller);
    }
    if (shouldRetryClockSkew) {
      this.current(options.isCurrent);
      return this.requestWithClockRetry(resource, options, true, activeDeadline);
    }
    throw new AgentNetSharingError(401, "AGENT_NET_SHARING_FAILED");
  }
  close() {
    this.closed = true;
    this.cached = null;
    for (const request of this.requests) if (!this.receipts.has(request)) request.abort();
  }
};

// packages/agent-net/src/sharingMemberships.ts
var PROVIDER_SHARE_MEMBERSHIPS_PATH = "/api/agent-net/sharing/provider-shares/memberships";
var PROVIDER_SHARE_MEMBERSHIPS_SUPPORTED_RECHECK_MS = 6 * 60 * 6e4;
var PROVIDER_SHARE_MEMBERSHIPS_UNSUPPORTED_RECHECK_MS = 30 * 6e4;
function secureBase(server) {
  const url = new URL(server);
  if (url.username || url.password || url.search || url.hash || url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) throw new Error("SECURE_AGENT_NET_URL_REQUIRED");
  return stripTrailingSlashes(server);
}
function abortable(work, signal) {
  if (!signal) return work;
  if (signal.aborted) return Promise.reject(new Error("AGENT_NET_SHARING_ABORTED"));
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error("AGENT_NET_SHARING_ABORTED"));
    signal.addEventListener("abort", abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
function createProviderShareMembershipReader(options) {
  const fetcher = options.fetch ?? fetch;
  const clockOffsets = options.clockOffsets ?? sharedAgentNetClockOffsets;
  const support = /* @__PURE__ */ new Map();
  let cached = null;
  let cardRequest = null;
  const card = () => {
    if (cached && cached.expiresAt - Date.now() > 3e4) return Promise.resolve(cached.card);
    if (cardRequest) return cardRequest;
    const { deviceId, signingKey } = options.signer.identity;
    const nonce = Array.from(options.hash(utf8(sharingAccountPayload(deviceId, signingKey))), (n) => n.toString(16).padStart(2, "0")).join("");
    const requestedAt = Date.now();
    cardRequest = options.getIdentityCard(nonce).then((value) => {
      options.assertCurrent();
      const lifetime = typeof value?.card === "string" && value.card.length <= 8192 ? sharingCardLifetimeMs(value.card) : void 0;
      if (lifetime === void 0) throw new Error("INVALID_AGENT_NET_IDENTITY_CARD");
      cached = { card: value.card, expiresAt: requestedAt + lifetime };
      return value.card;
    }).finally(() => {
      cardRequest = null;
    });
    return cardRequest;
  };
  const remember = (base, supported) => support.set(base, {
    supported,
    until: Date.now() + (supported ? PROVIDER_SHARE_MEMBERSHIPS_SUPPORTED_RECHECK_MS : PROVIDER_SHARE_MEMBERSHIPS_UNSUPPORTED_RECHECK_MS)
  });
  async function supports(base, signal) {
    const known = support.get(base);
    if (known && known.until > Date.now()) return known.supported;
    const response = await fetcher(base + "/api/agent-net/info", { method: "GET", redirect: "error", signal });
    options.assertCurrent();
    if (!response.redirected) clockOffsets.syncFromDateHeader(base, extractDateHeader(response.headers));
    const info = await readSharingJson(response, "directory");
    options.assertCurrent();
    if (!response.ok) throw new AgentNetSharingError(
      response.status,
      "AGENT_NET_INFO_UNAVAILABLE",
      response.status === 429 ? sharingRetryDeadline(response.headers) : void 0
    );
    const features = info?.features;
    const supported = Array.isArray(features) && features.includes(PROVIDER_SHARE_MEMBERSHIPS_FEATURE);
    remember(base, supported);
    return supported;
  }
  return {
    async read(server, signal) {
      options.assertCurrent();
      const base = secureBase(server);
      if (!await supports(base, signal)) return null;
      const identityCard = await abortable(card(), signal);
      options.assertCurrent();
      const { signer } = options;
      for (let attempt = 0; attempt < 2; attempt++) {
        const entropy = await signer.random();
        options.assertCurrent();
        const signedOffset = clockOffsets.offsetMs(base);
        const proof = { at: Date.now() + signedOffset, nonce: entropy.slice(0, 24) };
        if (!/^[A-Za-z0-9_-]{24}$/.test(proof.nonce)) throw new Error("INVALID_NATIVE_RANDOM");
        const signature2 = await signer.sign(requestPayload("GET", PROVIDER_SHARE_MEMBERSHIPS_PATH, toBase64Url(options.hash(utf8(""))), proof));
        options.assertCurrent();
        const authorization2 = SHARING_ACCOUNT_SCHEME + " " + toBase64Url(utf8(JSON.stringify({
          deviceId: signer.identity.deviceId,
          signingKey: signer.identity.signingKey,
          card: identityCard,
          proof: { ...proof, signature: signature2 }
        })));
        const response = await fetcher(base + PROVIDER_SHARE_MEMBERSHIPS_PATH, { method: "GET", headers: { authorization: authorization2 }, redirect: "error", signal });
        options.assertCurrent();
        const clockAdjusted = response.redirected ? clockOffsets.hasDiverged(base, signedOffset) : clockOffsets.syncFromDateHeader(base, extractDateHeader(response.headers), signedOffset);
        const value = await readSharingJson(response, "directory");
        options.assertCurrent();
        if (!response.ok) {
          const code = value?.error?.code;
          const errorCode = typeof code === "string" && /^[A-Z0-9_]{1,80}$/.test(code) ? code : "AGENT_NET_SHARING_FAILED";
          if (attempt === 0 && response.status === 401 && errorCode === "ACCOUNT_AUTH_INVALID" && clockAdjusted) continue;
          if (response.status === 401) cached = null;
          if (response.status === 404) remember(base, false);
          throw new AgentNetSharingError(
            response.status,
            errorCode,
            response.status === 429 ? sharingRetryDeadline(response.headers) : void 0
          );
        }
        if (!providerShareMembershipsValid(value)) throw new Error("INVALID_PROVIDER_SHARE_MEMBERSHIPS");
        return value.memberships;
      }
      throw new AgentNetSharingError(401, "AGENT_NET_SHARING_FAILED");
    }
  };
}

// packages/agent-net/src/sharingTransport.ts
function isAgentNetGuestAuthRejection(error) {
  const code = typeof error?.code === "string" ? error.code : error instanceof Error ? error.message : "";
  return /^AGENT_NET_(?:UPGRADE_(?:401|403)|CLOSED_(?:4401|4403|4410))$/.test(code) || code === "GRANT_INVALID";
}
function isAgentNetDelegationExpired(error) {
  const code = typeof error?.code === "string" ? error.code : error instanceof Error ? error.message : "";
  return code === "AGENT_NET_DELEGATION_EXPIRED" || code === "AGENT_NET_CLOSED_4408";
}
var AgentNetSharingTransport = class {
  constructor(options) {
    this.options = options;
    if (options.client.options.networkId !== options.scope.networkId || options.client.options.rootPublicKey !== options.scope.rootPublicKey)
      throw new Error("AGENT_NET_SHARING_SCOPE_MISMATCH");
  }
  closed = false;
  pending = null;
  cached = null;
  rateLimit = null;
  controller = null;
  current() {
    if (this.closed) throw new Error("AGENT_NET_SHARING_CLOSED");
    this.options.assertCurrent();
  }
  inspect(value) {
    this.current();
    const r = value;
    const { scope, applicant } = this.options;
    if (!r || typeof r.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(r.id) || !["pending", "ready"].includes(r.status) || r.rootPublicKey !== scope.rootPublicKey || r.networkId !== scope.networkId || !this.options.verifyCertificate(scope.rootPublicKey, r.certificate) || r.certificate.networkId !== scope.networkId || r.certificate.deviceId !== scope.hostDeviceId)
      throw new Error("UNTRUSTED_AGENT_NET_SHARING_TRANSPORT");
    if (r.status === "pending") {
      if (r.delegation !== void 0) throw new Error("UNTRUSTED_AGENT_NET_SHARING_TRANSPORT");
      return { id: r.id };
    }
    const d = r.delegation;
    if (!this.options.verifyDelegation(scope.rootPublicKey, d) || d.id !== r.id || d.kind !== scope.kind || d.networkId !== scope.networkId || d.resourceId !== scope.resourceId || d.hostDeviceId !== scope.hostDeviceId || d.issuerCertificate.signature !== r.certificate.signature || d.guestDeviceId !== applicant.identity.deviceId || d.guestSigningKey !== applicant.identity.signingKey || d.guestTransportKey !== applicant.identity.transportKey || d.scope?.memberId !== scope.memberId || d.scope.guestSubject !== scope.guestSubject) throw new Error("UNTRUSTED_AGENT_NET_SHARING_TRANSPORT");
    return d.expiresAt - Date.now() > 6e4 ? { id: r.id, delegation: d } : { id: r.id };
  }
  acquire() {
    this.current();
    if (this.cached && this.cached.expiresAt - Date.now() > 6e4) return Promise.resolve(this.cached);
    if (this.pending) return this.pending;
    const rateLimit = this.rateLimit;
    if (rateLimit && Date.now() < rateLimit.wallUntil && performance.now() < rateLimit.monotonicUntil) {
      return Promise.reject(rateLimit.error);
    }
    this.rateLimit = null;
    const controller = new AbortController();
    this.controller = controller;
    const timer = setTimeout(() => controller.abort(), 15e3);
    this.pending = this.acquireNow(controller.signal).then((d) => {
      this.current();
      this.cached = d;
      return d;
    }).catch((error) => {
      if (error instanceof AgentNetSharingError && error.status === 429 && error.retryAt !== void 0 && Number.isFinite(error.retryAt) && !controller.signal.aborted) {
        const now = Date.now();
        const waitMs = Math.min(error.retryAt - now, SERVER_RETRY_MAX_WAIT_MS);
        if (waitMs > 0) {
          this.rateLimit = { error, wallUntil: now + waitMs, monotonicUntil: performance.now() + waitMs };
        }
      }
      throw error;
    }).finally(() => {
      clearTimeout(timer);
      this.pending = null;
      if (this.controller === controller) this.controller = null;
    });
    return this.pending;
  }
  async acquireNow(signal) {
    const { client, applicant, scope } = this.options;
    const request = (path, body) => client.request(path, {
      method: "POST",
      body,
      applicant,
      signal,
      isCurrent: () => {
        this.current();
        return true;
      }
    });
    let response = this.inspect(await request("/api/agent-net/sharing/transport", {
      kind: scope.kind,
      resourceId: scope.resourceId,
      memberId: scope.memberId,
      signingKey: applicant.identity.signingKey,
      transportKey: applicant.identity.transportKey
    }));
    const id = response.id;
    for (const delay of [250, 500, 1e3, 2e3, 4e3]) {
      if (response.delegation) return response.delegation;
      await this.wait(delay, signal);
      this.current();
      response = this.inspect(await request("/api/agent-net/sharing/transport/status", {
        id,
        signingKey: applicant.identity.signingKey,
        transportKey: applicant.identity.transportKey
      }));
      if (response.id !== id) throw new Error("AGENT_NET_SHARING_REQUEST_CHANGED");
    }
    if (response.delegation) return response.delegation;
    throw new Error("AGENT_NET_SHARING_HOST_UNAVAILABLE");
  }
  wait(ms, signal) {
    return new Promise((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer);
        reject(new Error("AGENT_NET_SHARING_ABORTED"));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", abort);
        resolve();
      }, ms);
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    });
  }
  invalidate(grant) {
    const current = this.cached;
    if (!current) return false;
    if (grant) {
      if (current.id !== grant.id) return false;
      if (grant.signature !== void 0 && current.signature !== grant.signature) return false;
      if (grant.expiresAt !== void 0 && current.expiresAt !== grant.expiresAt) return false;
    }
    this.cached = null;
    return true;
  }
  close() {
    this.closed = true;
    this.cached = null;
    this.rateLimit = null;
    this.controller?.abort();
  }
};

// packages/agent-net/src/socketEvents.ts
var SocketEvents = class {
  listeners = /* @__PURE__ */ new Map();
  on(event, listener) {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, set = /* @__PURE__ */ new Set());
    set.add(listener);
    return this;
  }
  once(event, listener) {
    const wrapped = (...args) => {
      this.off(event, wrapped);
      listener(...args);
    };
    return this.on(event, wrapped);
  }
  off(event, listener) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }
  removeListener(event, listener) {
    return this.off(event, listener);
  }
  removeAllListeners(event) {
    if (event === void 0) this.listeners.clear();
    else this.listeners.delete(event);
    return this;
  }
  emit(event, ...args) {
    const set = this.listeners.get(event);
    for (const listener of [...set ?? []]) listener(...args);
    return !!set?.size;
  }
};

// packages/agent-net/src/scopedRoutes.ts
function delegatedPeerKey(d, remote, deviceId) {
  try {
    if (d.kind === "device-share") {
      if (!d.scope || d.executors !== void 0 || remote === "host" && deviceId !== d.hostDeviceId) return null;
      return remote === "host" ? deviceShareHostPeer(d.resourceId, deviceId) : deviceShareGuestPeer(d.resourceId, d.scope.memberId, d.guestDeviceId);
    }
    if (remote === "host") return d.kind === "shared-task" ? sharedTaskHostPeer(d.resourceId, deviceId) : providerShareHostPeer(d.resourceId, deviceId);
    if (!d.scope) return null;
    return d.kind === "shared-task" ? sharedTaskGuestPeer(d.resourceId, d.scope.memberId, d.guestDeviceId) : providerShareGuestPeer(d.resourceId, d.scope.memberId, d.guestDeviceId);
  } catch {
    return null;
  }
}
function delegatedPeerTarget(d, peer, localRole) {
  if (d.kind === "device-share" && d.executors !== void 0) return null;
  const p = d.kind === "device-share" ? parseDeviceSharePeer(peer) : d.kind === "shared-task" ? parseSharedTaskPeer(peer) : parseProviderSharePeer(peer);
  const resourceId = p && ("sharedTaskId" in p ? p.sharedTaskId : p.shareId);
  if (!p || !d.scope || resourceId !== d.resourceId || p.role === localRole) return null;
  if (localRole === "guest") {
    const endpoint3 = delegationEndpointCertificate(d, p.deviceId);
    return endpoint3 ? { relayId: p.deviceId, transportKey: endpoint3.transportKey, delegation: d } : null;
  }
  return p.role === "guest" && p.memberId === d.scope.memberId && p.deviceId === d.guestDeviceId ? { relayId: "guest:" + d.id, transportKey: d.guestTransportKey, delegation: d } : null;
}
var guestKinds = /* @__PURE__ */ new Set(["link-open", "link-close", "invoke", "push"]);
var hostKinds = /* @__PURE__ */ new Set(["link-accept", "link-close", "invoke-result", "push"]);
function guestAck(value) {
  const frame = value;
  if (!frame || typeof frame !== "object" || Array.isArray(frame) || "__cindyDeviceLinkTransport" in frame || frame.channel !== "__cindy/device-link/transport-ack") return false;
  const ack = frame.payload;
  return !!ack && typeof ack === "object" && !Array.isArray(ack) && typeof ack.streamId === "string" && Number.isSafeInteger(ack.ackSeq) && Number(ack.ackSeq) >= 0 && (ack.linkRequestId === void 0 || typeof ack.linkRequestId === "string" && ack.linkRequestId.length >= 1 && ack.linkRequestId.length <= 256);
}
function delegatedScope(delegation, frame) {
  const { sharedTask, providerShare, deviceShare } = frame;
  if ([sharedTask, providerShare, deviceShare].filter((s) => s !== void 0).length !== 1) return null;
  if (delegation.kind === "shared-task") {
    const scope2 = parseSharedTaskScope(sharedTask);
    return scope2?.sharedTaskId === delegation.resourceId ? scope2 : null;
  }
  if (delegation.kind === "device-share" && delegation.executors !== void 0) return null;
  const scope = parseProviderShareScope(delegation.kind === "provider-share" ? providerShare : deviceShare);
  return scope?.shareId === delegation.resourceId ? scope : null;
}
function scopedFrame(delegation, frame, sender, endpoint3 = delegation.hostDeviceId) {
  const member = delegation.scope;
  const device = delegation.kind === "device-share";
  if (!member || !delegationEndpointCertificate(delegation, endpoint3) || !(sender === "guest" ? guestKinds : hostKinds).has(frame.kind)) return null;
  const scope = delegatedScope(delegation, frame);
  if (!scope) return null;
  const toGuest = sender === "host";
  if (scope.target.role !== (toGuest ? "guest" : "host") || scope.target.role === "guest" && scope.target.memberId !== member.memberId || frame.dst !== (toGuest ? delegation.guestDeviceId : endpoint3) || (device || sender === "guest") && frame.kind === "push" && !guestAck(frame.payload)) return null;
  const guest = { role: "guest", memberId: member.memberId }, host = { role: "host" };
  const roles = { source: toGuest ? host : guest, target: toGuest ? guest : host };
  return {
    ...frame,
    src: toGuest ? endpoint3 : delegation.guestDeviceId,
    ...delegation.kind === "shared-task" ? { sharedTask: { sharedTaskId: delegation.resourceId, ...roles } } : { [device ? "deviceShare" : "providerShare"]: { shareId: delegation.resourceId, ...roles } }
  };
}
function frameMatchesDelegation(delegation, frame) {
  const scope = delegatedScope(delegation, frame);
  return !!delegation.scope && !!scope && scope.target.role === "guest" && scope.target.memberId === delegation.scope.memberId && frame.dst === delegation.guestDeviceId;
}

// packages/agent-net/src/types.ts
var MAX_CHANNEL_PENDING_BYTES = 8 * 1024 * 1024;
var AGENT_NET_SESSION_V1 = "agent-net-session-v1";
var SESSION_LANE_KINDS = { control: 48, normal: 49, background: 50 };
var SESSION_LANE_PRIORITY = { control: "interactive", normal: "normal", background: "background" };
var MAX_EARLY_SESSION_BYTES = 16 * 1024 * 1024;
var AGENT_NET_SESSION_V2 = "agent-net-session-v2";
var SESSION_BODY_KIND = 51;
var EARLY_BODY_EVENT_BYTES = 64;
var DRAIN_LOW_WATER_BYTES = 128 * 1024;
var DEFAULT_DIAL_TIMEOUT_MS = 3e3;
var MAX_DIAL_TIMEOUT_MS = 3e4;
function dialTimeoutMs(requested) {
  return typeof requested === "number" && Number.isFinite(requested) && requested > 0 ? Math.min(MAX_DIAL_TIMEOUT_MS, Math.max(100, Math.round(requested))) : DEFAULT_DIAL_TIMEOUT_MS;
}
function isPrivateCandidateAddress(address) {
  if (address.includes(":")) return /^(::1?$|fe[89ab][0-9a-f]:|fc|fd)/i.test(address);
  const [a, b] = address.split(".").map(Number);
  return a === 10 || a === 127 || a === 172 && b >= 16 && b < 32 || a === 192 && b === 168 || a === 100 && b >= 64 && b < 128 || a === 169 && b === 254;
}
var EXPLICIT_VPN_ADDRESS = /^(100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|fd7a:115c:a1e0:)/i;
var EXPLICIT_VPN_INTERFACE = /^(tailscale|wg|wireguard|zerotier|zt|wt\d+|vpn)/i;
var GENERIC_TUNNEL_INTERFACE = /^(utun|tun|tap)/i;
var VIRTUAL_BRIDGE_INTERFACE = /^(docker|br-|br\d|veth|vboxnet|vmnet|virbr|bridge|vEthernet)/i;
function isVpnInterfaceName(interfaceName) {
  return EXPLICIT_VPN_INTERFACE.test(interfaceName) || GENERIC_TUNNEL_INTERFACE.test(interfaceName);
}
function isVirtualBridgeInterfaceName(interfaceName) {
  return VIRTUAL_BRIDGE_INTERFACE.test(interfaceName);
}
function isVpnCandidate(address, interfaceName = "") {
  return EXPLICIT_VPN_ADDRESS.test(address) || isVpnInterfaceName(interfaceName);
}
function candidatePriorityRank(address, interfaceName = "") {
  if (EXPLICIT_VPN_ADDRESS.test(address) || EXPLICIT_VPN_INTERFACE.test(interfaceName)) return -2;
  if (GENERIC_TUNNEL_INTERFACE.test(interfaceName)) return -1;
  const priv = isPrivateCandidateAddress(address);
  const v6 = address.includes(":");
  if (priv && isVirtualBridgeInterfaceName(interfaceName)) return 4;
  if (!priv && !v6) return 0;
  if (!priv && v6) return 1;
  if (priv && !v6) return 2;
  return 3;
}
function shortPeerLogRef(deviceId) {
  const split = deviceId.lastIndexOf("-");
  if (split > 0 && split <= 48) {
    const tail = deviceId.slice(split + 1);
    if (/^[a-f\d]{16,}$/i.test(tail)) return deviceId.slice(0, split + 1) + tail.slice(0, 8);
  }
  return deviceId.slice(0, 8);
}
function classifyNatMapping(observations, localPort, localPortV6) {
  if (!observations.length) return { natMapping: "unknown", portPreserving: null };
  const v4 = observations.filter((entry) => !entry.address.includes(":"));
  const target = v4.length > 0 ? v4 : observations;
  const expectedLocalPort = v4.length > 0 ? localPort : localPortV6 ?? localPort;
  const ips = new Set(target.map((entry) => entry.address));
  const ports = new Set(target.map((entry) => entry.port));
  const portPreserving = typeof expectedLocalPort === "number" && expectedLocalPort > 0 ? target.every((entry) => entry.port === expectedLocalPort) : null;
  if (target.length === 1) return { natMapping: "single-server", portPreserving };
  if (ips.size > 1) return { natMapping: "multi-egress", portPreserving };
  if (ports.size > 1) return { natMapping: "symmetric", portPreserving: false };
  return { natMapping: "cone", portPreserving };
}
function formatTransportDiagnosticsLog(diagnostics) {
  return `agent-net nat=${diagnostics.natMapping} portPreserving=${diagnostics.portPreserving === null ? "unknown" : String(diagnostics.portPreserving)} stun=${diagnostics.stunResponses} portMap=${diagnostics.portMapped ?? "none"} candidates=public:${diagnostics.publicCandidates},local:${diagnostics.localCandidates}`;
}
function formatPeerRouteEventLog(peer, event) {
  const action = event.kind === "auto-switch" ? `auto-switch to=${event.to}` : `return-to-relay attempt=${event.attempt} offRelayMs=${Math.round(event.offRelayMs)}`;
  const parts = [`agent-net peer ${shortPeerLogRef(peer)} ${action}`];
  if (event.directRttMs !== null && Number.isFinite(event.directRttMs)) {
    parts.push(`directRtt=${Math.round(event.directRttMs)}ms`);
  }
  if (event.relayRttMs !== null && Number.isFinite(event.relayRttMs)) {
    parts.push(`relayRtt=${Math.round(event.relayRttMs)}ms`);
  }
  return parts.join(" ");
}
function formatPeerRelayDiagnosticsLog(info) {
  const parts = [
    `agent-net peer ${shortPeerLogRef(info.peer)} staying on relay`,
    `(reason=${info.reason}`
  ];
  if (typeof info.directRttMs === "number" && Number.isFinite(info.directRttMs)) {
    parts.push(`directRtt=${Math.round(info.directRttMs)}ms`);
  }
  if (typeof info.relayRttMs === "number" && Number.isFinite(info.relayRttMs)) {
    parts.push(`relayRtt=${Math.round(info.relayRttMs)}ms`);
  }
  parts.push(`peerCandidates=public:${info.peerPublicCandidates},local:${info.peerLocalCandidates}`);
  parts.push(`localCandidates=public:${info.localPublicCandidates},local:${info.localLocalCandidates})`);
  return parts.join(" ");
}
var ChannelEvents = class {
  dataHandler = null;
  closeHandler = null;
  early = [];
  closedEarly = false;
  closed = false;
  onData(handler) {
    this.dataHandler = handler;
    for (const [bytes, streamId] of this.early.splice(0)) handler(bytes, streamId);
  }
  onClose(handler) {
    this.closeHandler = handler;
    if (this.closedEarly) handler();
  }
  data(bytes, streamId) {
    if (this.dataHandler) this.dataHandler(bytes, streamId);
    else this.early.push([bytes, streamId]);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.closeHandler) this.closeHandler();
    else this.closedEarly = true;
  }
};

// packages/agent-net/src/relayDialBudget.ts
var TIMEOUT_LADDER_MS = [3e3, 6e3, 1e4];
var HIGH_RTT_MS = 500;
var SLOW_RELAY_CONNECT_MS = 1e3;
var HANDSHAKE_ROUND_TRIPS = 4;
var RELAY_CONNECT_ROUND_TRIPS = 3;
var RECOVERY_WINDOW_MS = 3e4;
var MAX_UNMEASURED_TIMEOUT_MS = 2e4;
var LONGEST_LADDER_TIMEOUT_MS = TIMEOUT_LADDER_MS[TIMEOUT_LADDER_MS.length - 1];
function relayDialBudget(evidence) {
  let basis = "default";
  let rttMs = null;
  const consider = (candidate, source) => {
    if (candidate === null || !Number.isFinite(candidate) || candidate < 0 || rttMs !== null && candidate <= rttMs) return;
    rttMs = Math.round(candidate);
    basis = source;
  };
  consider(evidence.relayRttMs, "relay-rtt");
  consider(evidence.peerRttMs, "peer-rtt");
  const measured = rttMs !== null;
  if (evidence.relayProbeAgeMs !== null && evidence.relayProbeAgeMs >= HIGH_RTT_MS) consider(evidence.relayProbeAgeMs, "unanswered-probe");
  if (!measured && evidence.relayConnectMs !== null && evidence.relayConnectMs >= SLOW_RELAY_CONNECT_MS) {
    consider(Math.max(HIGH_RTT_MS, evidence.relayConnectMs / RELAY_CONNECT_ROUND_TRIPS), "relay-connect");
  }
  const slow = rttMs !== null && rttMs >= HIGH_RTT_MS;
  const tier = Math.min(TIMEOUT_LADDER_MS.length - 1, evidence.step + (slow ? 1 : 0));
  const ladderMs = TIMEOUT_LADDER_MS[tier];
  return {
    timeoutMs: slow ? roundTripBudgetMs(rttMs, ladderMs, measuredBasis(basis) ? MAX_DIAL_TIMEOUT_MS : MAX_UNMEASURED_TIMEOUT_MS) : ladderMs,
    basis: slow ? basis : "default",
    rttMs
  };
}
function measuredBasis(basis) {
  return basis === "relay-rtt" || basis === "peer-rtt";
}
function roundTripBudgetMs(rttMs, minimumMs, maximumMs) {
  return Math.min(maximumMs, Math.max(minimumMs, Math.round(rttMs * HANDSHAKE_ROUND_TRIPS)));
}
function peerRecoveryWindowMs(dialTimeoutMs2) {
  return dialTimeoutMs2 > LONGEST_LADDER_TIMEOUT_MS ? RECOVERY_WINDOW_MS + 2 * dialTimeoutMs2 : RECOVERY_WINDOW_MS;
}

// packages/agent-net/src/portableSocket.ts
var REDIAL_TAKEOVER_MS = 1e4;
var REDIAL_FIRST_MS = 1e3;
var REDIAL_MAX_MS = 3e4;
var RELAY_STABLE_MS = 1e4;
var RELAY_SWITCH_SPACING_MS = 1e3;
var RELAY_SWITCH_RETRY_MS = 1e3;
var RELAY_SWITCH_GRACE_MS = 1e3;
var MAX_WRITTEN_REQUESTS = 1e4;
var RESTART_JITTER_MS = 250;
var LATE_DIAL_MS = 1e3;
var EARLY_DATAGRAMS = 32;
var EXECUTOR_TRANSIT_MS = 1500;
var REMEMBERED_CANDIDATE_DIAL_MS = 350;
var INITIAL_ONLINE_DIAL_RETRY_FAILURES = 2;
var SLOW_DIAL_MS = 5e3;
var SESSION_PRESENCE_FEATURE = "presence-v1";
var PRESENCE_DECLARATION_WAIT_MS = 1500;
var NOTIFY_QUEUE_LIMIT = 32;
function peerRuleOf(rule) {
  const ids = (list) => new Set(list.filter((id) => typeof id === "string"));
  return { allowed: Array.isArray(rule.allowed) ? ids(rule.allowed) : null, refused: Array.isArray(rule.refused) ? ids(rule.refused) : /* @__PURE__ */ new Set() };
}
function dialFailureReason(error) {
  const code = error?.code;
  if (typeof code === "string" && /^[A-Z][A-Z0-9_]{2,80}$/.test(code)) return code;
  const message = error instanceof Error ? error.message : "";
  if (/^[A-Z][A-Z0-9_]{2,80}$/.test(message)) return message;
  if (message === "handshake timed out") return "HANDSHAKE_TIMEOUT";
  if (message === "connection closed") return "CONNECTION_CLOSED";
  return "DIAL_FAILED";
}
function unrefTimer(timer) {
  if (typeof timer !== "number") timer.unref?.();
}
var Frames = class {
  chunks = [];
  bytes = 0;
  expected = null;
  push(input, consume) {
    this.chunks.push(input.slice());
    this.bytes += input.length;
    for (; ; ) {
      if (this.expected === null) {
        if (this.bytes < 4) return;
        const header = this.take(4);
        this.expected = new DataView(header.buffer, header.byteOffset, 4).getUint32(0, false);
        if (this.expected < 1 || this.expected > MAX_FRAME_BYTES) throw new Error("INVALID_FRAME_LENGTH");
      }
      if (this.bytes < this.expected) return;
      const value = JSON.parse(decodeUtf8(this.take(this.expected)));
      this.expected = null;
      if (!value || typeof value !== "object" || value.v !== PROTOCOL_VERSION || typeof value.kind !== "string") throw new Error("INVALID_FRAME");
      consume(value);
    }
  }
  take(size) {
    this.bytes -= size;
    const first = this.chunks[0];
    if (first.length >= size) {
      if (first.length === size) this.chunks.shift();
      else this.chunks[0] = first.subarray(size);
      return first.subarray(0, size);
    }
    const merged = concatBytes(this.chunks);
    this.chunks = merged.length === size ? [] : [merged.subarray(size)];
    return merged.subarray(0, size);
  }
};
function isWsWireGuardAuthorized(guard) {
  if (guard.isAuthorized && !guard.isAuthorized()) return false;
  if (guard.epochs) {
    for (const check of guard.epochs) {
      if (Atomics.load(new Int32Array(check.buffer), 0) !== check.expected) return false;
    }
  }
  return true;
}
function createChannelSendGuard(guard, replacement) {
  const epochViews = guard.epochs?.map((check) => ({ view: new Int32Array(check.buffer), expected: check.expected }));
  const syncCheck = guard.isAuthorized;
  return {
    isAuthorized() {
      if (syncCheck && !syncCheck()) return false;
      if (epochViews) {
        for (const check of epochViews) {
          if (Atomics.load(check.view, 0) !== check.expected) return false;
        }
      }
      return true;
    },
    replacement,
    wireGuard: guard
  };
}
var AgentNetSocket = class extends SocketEvents {
  constructor(options) {
    super();
    this.options = options;
  }
  transport;
  uplink = null;
  receiveDatagram = null;
  early = [];
  roster = /* @__PURE__ */ new Map();
  peerRule = { allowed: null, refused: /* @__PURE__ */ new Set() };
  delegations = /* @__PURE__ */ new Map();
  ownDelegation = null;
  knownV2 = /* @__PURE__ */ new Set();
  peers = /* @__PURE__ */ new Map();
  drainingChannels = /* @__PURE__ */ new Map();
  openTimer;
  dialing = /* @__PURE__ */ new Map();
  redials = /* @__PURE__ */ new Map();
  redialSteps = /* @__PURE__ */ new Map();
  pendingRedialAttempts = /* @__PURE__ */ new Map();
  pendingRecoveryPeers = /* @__PURE__ */ new Set();
  initialDialFailures = /* @__PURE__ */ new Map();
  pendingInitialRetryPeers = /* @__PURE__ */ new Set();
  announcedPresence = /* @__PURE__ */ new Map();
  dialFailures = /* @__PURE__ */ new Map();
  longDials = /* @__PURE__ */ new Map();
  slowDials = /* @__PURE__ */ new Set();
  lastRelayConnectMs = null;
  pending = /* @__PURE__ */ new Map();
  pendingBytes = 0;
  writtenRequests = /* @__PURE__ */ new Set();
  sentRequests = /* @__PURE__ */ new Map();
  controllerRedial;
  lastControllerProbe = -Infinity;
  openCheck;
  lastLinkOpens = /* @__PURE__ */ new Map();
  connections = 0;
  closed = false;
  recoveryCheck;
  hadConnectedPeer = false;
  ready = false;
  arriving = true;
  localHello = null;
  reconnect = null;
  generation = 0;
  retryMs = 500;
  relayConnectAttempts = 0;
  duplicateIdentityCooldown = false;
  replacementStreak = 0;
  replacedReconnectUntil = 0;
  rosterValidUntil = 0;
  lan = null;
  lanCandidates = /* @__PURE__ */ new Map();
  rememberedCandidates = /* @__PURE__ */ new Set();
  peerPathPreferences = /* @__PURE__ */ new Map();
  openingRelay = null;
  connectingRelay = null;
  uplinkOptions = {
    instance: toBase64Url(Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256)))
  };
  switching = null;
  switchTimer;
  retiredUplinks = /* @__PURE__ */ new Map();
  directoryRevision = 0;
  executorExpiry;
  directoryRefresh;
  refreshingDirectory = false;
  notificationAbort = new AbortController();
  notifying = false;
  notifyQueue = [];
  static async openWithBindings(options) {
    const socket = new this(options);
    socket.rosterValidUntil = options.directoryExpiresAt ?? 0;
    if (options.peerRule) socket.peerRule = peerRuleOf(options.peerRule);
    if (options.initialPeerPathPreferences) {
      for (const [id, pref] of Object.entries(options.initialPeerPathPreferences)) {
        if (pref === "direct" || pref === "relay") socket.peerPathPreferences.set(id, pref);
      }
    }
    socket.updateDirectory((options.cachedDirectory ?? []).map((view) => ({ ...view, online: false })), false);
    for (const [id, address] of options.initialCandidates ?? []) {
      if (socket.authorized(id)) {
        socket.lanCandidates.set(id, address);
        socket.rememberedCandidates.add(id);
      }
    }
    let relayError;
    let relayDone = null;
    if (!options.deferRelay || socket.roster.size === 0) {
      try {
        await socket.connectRelay();
      } catch (error) {
        if (socket.closed || socket.roster.size === 0) {
          socket.close();
          throw error;
        }
        socket.scheduleReconnect();
      }
    } else {
      let finishOpeningRelay;
      socket.openingRelay = new Promise((resolve) => {
        finishOpeningRelay = resolve;
      });
      relayDone = socket.connectRelay().then(() => {
        socket.openingRelay = null;
        finishOpeningRelay();
      }, (error) => {
        relayError = error;
        socket.openingRelay = null;
        finishOpeningRelay();
        if (socket.ready && !socket.closed) {
          for (const [id, view] of socket.roster) {
            if (id !== socket.deviceId && !socket.peers.has(id) && !socket.dialing.has(id) && !socket.lanCandidates.has(id) && !(view.online && socket.memberAccepted(id))) {
              socket.presence(id, false);
            }
          }
        }
        if (!socket.closed && socket.roster.size > 0) socket.scheduleReconnect();
      });
    }
    try {
      socket.transport = await options.bindings.createTransport({
        relay: {
          deviceId: options.client.identity.deviceId,
          isAvailable: (id) => socket.uplink !== null && socket.listedOnline(id),
          uplink: {
            kind: "agent-net",
            send: (id, data) => {
              if (socket.canSendDatagram(id)) socket.uplink?.send(id, data);
            },
            onDatagram: (receive) => {
              socket.receiveDatagram = receive;
            },
            close: () => void 0
          },
          udpCredentials: () => socket.uplink?.udp ?? null,
          guest: options.client.delegation?.kind === "provider-share" ? { hostDeviceId: options.client.delegation.hostDeviceId, canSend: (id) => socket.canSendDatagram(id) } : void 0
        },
        admit: (key2) => socket.deviceForKey(key2) !== void 0,
        admissionVersion: () => socket.directoryRevision,
        relayIdOf: (key2) => socket.deviceForKey(key2),
        admittedPeers: () => socket.peerIds().filter((id) => socket.authorized(id)).map((id) => ({ id: socket.transportKeyHex(id), relayId: id })),
        onLocalPortChanged: (port, reason) => {
          const currentDial = socket.transport?.dial;
          if (currentDial?.udp) currentDial.udp = { ...currentDial.udp, port };
          socket.lan?.updatePort?.(port);
          options.onUdpRebound?.(reason);
        },
        onFatal: () => socket.close(1006),
        onIncoming: (channel2) => socket.adopt(channel2, false)
      });
      if (socket.closed) {
        await socket.transport.close();
        await relayDone;
        throw relayError ?? new Error("AGENT_NET_SOCKET_CLOSED");
      }
      socket.uplink?.onDatagram((id, data) => socket.receive(id, data));
      const early = socket.early ?? [];
      socket.early = null;
      for (const { id, data } of early) socket.receiveDatagram?.(id, data);
      const dial = socket.transport.dial;
      if (options.bindings.createDiscovery && options.lanDiscovery !== false && dial.udp && !options.client.delegation) {
        socket.lan = options.bindings.createDiscovery({
          networkId: options.client.certificate.networkId,
          port: dial.udp.port,
          peers: () => socket.discoveryPeers(),
          certificateFor: (id) => socket.authorized(id) ? socket.roster.get(id)?.certificate : void 0,
          onCandidate(id, address) {
            if (!socket.authorized(id)) return;
            socket.rememberedCandidates.delete(id);
            socket.lanCandidates.set(id, address);
            options.onDirectAddress?.(id, address);
            if (socket.ready && !socket.peers.has(id)) void socket.dial(id).catch(() => void 0);
          }
        });
        socket.lan.start();
      }
      if (relayDone) {
        for (const id of socket.lanCandidates.keys()) {
          if (!socket.peers.has(id)) void socket.dial(id).catch(() => {
            if (!socket.openingRelay && !socket.peers.has(id) && !socket.roster.get(id)?.online) socket.presence(id, false);
          });
        }
      }
      socket.directoryRefresh = setInterval(() => {
        void socket.refreshDirectory().catch(() => void 0);
      }, 6 * 60 * 6e4);
      unrefTimer(socket.directoryRefresh);
      socket.openTimer = setTimeout(() => {
        if (!socket.closed) socket.emit("open");
      }, 0);
      return socket;
    } catch (error) {
      socket.close();
      throw error;
    }
  }
  get bufferedAmount() {
    let bytes = this.pendingBytes;
    for (const peer of this.peers.values()) bytes += peer.channel.bufferedAmount ?? 0;
    return bytes;
  }
  onDrain(listener) {
    this.on("drain", listener);
  }
  drainArmed = false;
  sessionConfig = null;
  sessions = /* @__PURE__ */ new Map();
  sessionKeys = /* @__PURE__ */ new Map();
  useSessions(config) {
    this.sessionConfig = config;
    for (const [deviceId, peer] of this.peers) this.attachSession(deviceId, peer);
  }
  session(key2) {
    return this.sessions.get(key2)?.session ?? null;
  }
  sessionDevice(key2) {
    return this.sessions.get(key2)?.deviceId ?? null;
  }
  onSession(listener) {
    this.on("session", listener);
  }
  async connectSession(key2) {
    if (this.closed || !this.sessionConfig) return false;
    if (!this.options.client.delegation && this.roster.has(key2) && this.sessionScope(key2) && !this.peers.has(key2) && !this.dialing.has(key2) && !this.lanCandidates.has(key2)) {
      if (!this.uplink && this.reconnect) this.reconnectRelayNow(false);
      const pendingRelay = this.openingRelay ?? this.connectingRelay;
      if (pendingRelay && (!this.uplink || this.roster.get(key2).online !== true)) {
        await pendingRelay;
        if (this.closed || !this.sessionConfig) return false;
      }
    }
    const deviceId = this.sessions.get(key2)?.deviceId ?? (this.options.client.delegation ? this.scopedPeerTarget(key2)?.relayId : this.roster.has(key2) && this.sessionScope(key2) && (this.peers.has(key2) || this.dialing.has(key2) || this.lanCandidates.has(key2) || this.roster.get(key2).online === true) ? key2 : void 0);
    if (!deviceId) return false;
    if (!this.peers.has(deviceId)) {
      try {
        await this.dial(deviceId);
      } catch {
        return this.peers.has(deviceId);
      }
    }
    return this.peers.has(deviceId);
  }
  sessionScope(deviceId) {
    if (this.options.client.delegation) {
      const own = this.ownDelegation;
      const key2 = own?.scope && delegationEndpointCertificate(own, deviceId) ? delegatedPeerKey(own, "host", deviceId) : null;
      return key2 ? { key: key2, role: "call" } : null;
    }
    const delegation = this.delegations.get(deviceId);
    if (delegation) {
      const key2 = delegatedPeerKey(delegation, "guest", delegation.guestDeviceId);
      return key2 ? { key: key2, role: "serve" } : null;
    }
    if (deviceId.startsWith("guest:") || this.sessionConfig?.delegatedOnly) return null;
    return { key: deviceId, role: "both" };
  }
  attachSession(deviceId, peer) {
    const scope = this.sessionConfig ? this.sessionScope(deviceId) : null;
    if (!scope) return;
    peer.channel.declareSessions?.([...scope.role === "both" ? [SESSION_PRESENCE_FEATURE] : [], ...peer.channel.sessionBodies ? [AGENT_NET_SESSION_V2] : []]);
    peer.channel.onSessionCapable?.(() => {
      const config = this.sessionConfig, wire = peer.channel.sessionWire?.();
      if (!config || !wire || this.closed || this.peers.get(deviceId) !== peer || this.sessions.has(scope.key) || this.sessionScope(deviceId)?.key !== scope.key) return;
      const handlers = config.handlers(scope.key);
      let session;
      const current = () => this.authorized(deviceId) && this.peers.get(deviceId) === peer && this.sessionScope(deviceId)?.key === scope.key;
      const guard = (handler) => handler && ((...args) => {
        if (!current()) {
          session.dispose("UNAUTHORIZED");
          return;
        }
        return handler(...args);
      });
      const unauthorized = () => {
        queueMicrotask(() => session.dispose("UNAUTHORIZED"));
        return new Error("UNAUTHORIZED");
      };
      const checked = {
        write: (lane, bytes) => {
          if (!current()) throw unauthorized();
          wire.write(lane, bytes);
        },
        get bufferedAmount() {
          return wire.bufferedAmount;
        },
        onData: (handler) => wire.onData((lane, bytes) => {
          if (bytes.length) this.notePeerReceived(peer);
          handler(lane, bytes);
        }),
        ...wire.openBody ? {
          openBody: (lane, key2) => {
            if (!current()) throw unauthorized();
            const body = wire.openBody(lane, key2);
            return body && {
              write: (bytes) => {
                if (!current()) throw unauthorized();
                body.write(bytes);
              },
              finish: () => body.finish(),
              abandon: () => body.abandon()
            };
          }
        } : {},
        ...wire.onBody ? { onBody: (handler) => wire.onBody((key2, bytes) => {
          if (bytes?.length) this.notePeerReceived(peer);
          handler(key2, bytes);
        }) } : {},
        ...wire.onDrain ? { onDrain: (handler) => wire.onDrain(handler) } : {}
      };
      const bodies = !!wire.openBody && peer.channel.sessionBodies === true && peer.channel.sessionFeatures?.().includes(AGENT_NET_SESSION_V2) === true;
      session = new SessionPeer({
        wire: checked,
        role: scope.role,
        laneFor: config.laneFor,
        bodies,
        canStartRequest: () => !!this.uplink || scope.role !== "both" || !this.options.shouldProbeControllerOpen || peer.channel.path?.() !== "relay" || peer.channel.usesSharedRelay?.() !== true || this.transport?.relayRoute?.()?.via === "udp",
        onOpen: guard(handlers.onOpen),
        onClose: guard(handlers.onClose),
        onRequest: guard(handlers.onRequest),
        onPush: guard(handlers.onPush),
        onDrain: guard(handlers.onDrain),
        onResultDropped: handlers.onResultDropped,
        onPresence: scope.role === "both" ? guard((payload) => this.peerPresence(peer, payload)) : guard(handlers.onPresence),
        onBroken: (code) => {
          if (this.sessions.get(scope.key)?.session === session) this.sessions.delete(scope.key);
          if (this.sessionKeys.get(deviceId) === scope.key) this.sessionKeys.delete(deviceId);
          handlers.onBroken?.(code);
          if (code === "UNAUTHORIZED" || code.startsWith("AGENT_NET_SESSION_")) peer.channel.close();
        }
      });
      this.sessions.set(scope.key, { peer, session, deviceId });
      this.sessionKeys.set(deviceId, scope.key);
      this.emit("session", scope.key, session, deviceId);
      if (scope.role === "both" && peer.presenceWait) {
        clearTimeout(peer.presenceWait);
        peer.presenceWait = void 0;
        this.sendPresence(peer);
      }
    });
  }
  get deviceId() {
    return this.options.client.identity.deviceId;
  }
  async refreshDirectory() {
    const client = this.options.client, revision = this.directoryRevision, generation = this.generation;
    if (this.closed || !this.uplink || this.refreshingDirectory || !client.directorySnapshot && !client.directory) return;
    if (client.delegation && client.delegation.expiresAt <= Date.now()) {
      this.close(1006);
      return;
    }
    this.refreshingDirectory = true;
    try {
      const snapshot = client.directorySnapshot ? await client.directorySnapshot() : { devices: await client.directory() };
      this.options.assertCurrent?.();
      if (!this.closed && this.uplink && this.options.client === client && this.generation === generation && this.directoryRevision === revision) {
        this.updateDirectory(snapshot.devices, true, snapshot.delegations);
      }
    } finally {
      this.refreshingDirectory = false;
    }
  }
  async replaceClient(next) {
    const previous = this.options.client;
    if (this.closed || next.base !== previous.base || next.rootPublicKey !== previous.rootPublicKey || next.certificate.networkId !== previous.certificate.networkId || next.certificate.subject !== previous.certificate.subject || next.identity.deviceId !== previous.identity.deviceId || next.identity.signingKey !== previous.identity.signingKey || next.identity.transportKey !== previous.identity.transportKey) throw new Error("AGENT_NET_IDENTITY_CHANGED");
    this.options.client = next;
    this.closeRetiredUplinks();
    const old = this.uplink;
    this.uplink = null;
    this.lastRelayConnectMs = null;
    this.clearRecoveryCheck();
    old?.close();
    if (this.ready) this.acknowledgeHello(false);
    if (this.reconnect) {
      clearTimeout(this.reconnect);
      this.reconnect = null;
    }
    try {
      await this.connectRelay();
    } catch (error) {
      if (!this.closed) this.scheduleReconnect();
      throw error;
    }
    if (this.closed || this.options.client !== next) throw new Error("AGENT_NET_SOCKET_CLOSED");
  }
  supports(deviceId) {
    return this.authorized(deviceId) && (this.peers.has(deviceId) || this.roster.get(deviceId)?.online === true);
  }
  canConnectSession(deviceId) {
    return this.supports(deviceId) || this.authorized(deviceId) && (this.dialing.has(deviceId) || this.lanCandidates.has(deviceId) || (this.openingRelay !== null || this.connectingRelay !== null) && this.roster.has(deviceId));
  }
  knowsPeer(deviceId) {
    return this.knownV2.has(deviceId);
  }
  knownPeers() {
    return [...this.knownV2];
  }
  certificateFor(deviceId) {
    return this.roster.get(deviceId)?.certificate;
  }
  scopedPeerTarget(peer) {
    if (this.options.client.delegation) {
      const own = this.ownDelegation, target = own && delegatedPeerTarget(own, peer, "guest");
      return target && this.authorized(target.relayId) ? target : null;
    }
    for (const [id, delegation] of this.delegations) {
      const target = delegatedPeerTarget(delegation, peer, "host");
      if (target && this.authorized(id)) return target;
    }
    return null;
  }
  setControllerRedialHandler(prepare) {
    this.controllerRedial = prepare;
  }
  pathTo(deviceId) {
    return this.peers.get(this.sessionDevice(deviceId) ?? deviceId)?.channel.path?.() ?? null;
  }
  isDialing(deviceId) {
    return this.dialing.has(deviceId) && this.authorized(deviceId);
  }
  peerSnapshot(deviceId, mode) {
    const resolvedId = this.sessionDevice(deviceId) ?? deviceId;
    const channel2 = this.peers.get(resolvedId)?.channel, path = channel2?.path?.();
    if (!channel2 || !path) return null;
    const metrics = channel2.pathMetrics?.(mode);
    const rtt = channel2.stats?.()?.srttUs;
    const rttMs = metrics?.webrtcRttMs !== void 0 ? metrics.webrtcRttMs : typeof rtt === "number" && rtt > 0 ? rtt / 1e3 : null;
    const usesSharedRelay = channel2.usesSharedRelay?.() ?? path === "relay";
    return {
      path,
      rttMs,
      usesSharedRelay,
      ...metrics ? {
        directRttMs: metrics.directRttMs,
        relayRttMs: metrics.relayRttMs,
        pathPreference: this.peerPathPreferences.get(resolvedId) ?? metrics.preference,
        peerRelayVia: metrics.peerRelayVia ?? null,
        ...metrics.directTransport ? { directTransport: metrics.directTransport } : {}
      } : {}
    };
  }
  setPeerPathPreference(deviceId, preference) {
    const retryWebRtc = preference === "direct" && this.peerPathPreferences.get(deviceId) !== "direct";
    if (preference === "auto") this.peerPathPreferences.delete(deviceId);
    else this.peerPathPreferences.set(deviceId, preference);
    this.peers.get(deviceId)?.channel.setPathPreference?.(preference, retryWebRtc);
  }
  relayDialBudget(deviceId) {
    return relayDialBudget({
      step: this.redialSteps.get(deviceId) ?? 0,
      relayRttMs: this.transport?.relayUdpRttMs?.() ?? this.transport?.relayRoute?.()?.rttMs ?? this.uplink?.relayRttMs ?? null,
      peerRttMs: this.fastestRelayedPeerRttMs(),
      relayProbeAgeMs: this.uplink?.relayProbeAgeMs?.() ?? null,
      relayConnectMs: this.lastRelayConnectMs
    });
  }
  fastestRelayedPeerRttMs() {
    let fastest = null;
    for (const { channel: channel2 } of this.peers.values()) {
      if (channel2.path?.() !== "relay") continue;
      const srttUs = channel2.stats?.()?.srttUs;
      const rttMs = channel2.pathMetrics?.("passive")?.relayRttMs ?? (typeof srttUs === "number" && srttUs > 0 ? srttUs / 1e3 : null);
      if (rttMs !== null && (fastest === null || rttMs < fastest)) fastest = rttMs;
    }
    return fastest;
  }
  listedOnline(deviceId) {
    return this.roster.get(deviceId)?.online === true && this.authorized(deviceId);
  }
  offlineConfirmed(deviceId) {
    if (this.options.client.delegation?.kind === "provider-share" || this.delegations.has(deviceId) || deviceId.startsWith("guest:")) return true;
    return !this.authorized(deviceId) || this.uplink !== null && this.roster.get(deviceId)?.online !== true;
  }
  unavailableCode(deviceId) {
    return this.offlineConfirmed(deviceId) ? "DEVICE_OFFLINE" : PEER_UNREACHABLE;
  }
  isRetryingPeer(deviceId) {
    return !this.peers.has(deviceId) && (this.dialFailures.has(deviceId) || this.slowDials.has(deviceId)) && !this.offlineConfirmed(deviceId);
  }
  reportDial(deviceId, report) {
    if (report.outcome === "connected") this.dialFailures.delete(deviceId);
    else this.dialFailures.set(deviceId, (this.dialFailures.get(deviceId) ?? 0) + 1);
    this.options.onPeerDial?.(deviceId, {
      ...report,
      attempt: report.outcome === "connected" ? null : this.dialFailures.get(deviceId),
      listedOnline: this.roster.get(deviceId)?.online === true,
      relayConnected: this.uplink !== null
    });
  }
  onlyUnsentLinkOpens() {
    let queued = 0;
    for (const items of this.pending.values()) {
      for (const { frame, resend } of items) {
        if (resend || frame.kind !== "link-open" || !frame.id || !this.sentRequests.has(frame.id)) return false;
        queued += 1;
      }
    }
    return this.sentRequests.size === queued;
  }
  probeTimedOutDial(deviceId, uplink, startedAt) {
    const generation = this.generation;
    const current = () => !this.closed && this.generation === generation && this.uplink === uplink && this.peers.size === 0 && this.listedOnline(deviceId) && this.roster.get(deviceId)?.remoteControlEnabled !== false && this.options.shouldProbeControllerOpen?.(deviceId) === true && this.transport?.relayRoute?.()?.via !== "udp";
    if (!current() || performance.now() - this.lastControllerProbe < 3e4) {
      uplink.probeRelay?.();
      return;
    }
    uplink.probeRelay?.({
      allowRecovery: () => current() && !this.sessionKeys.size && !this.drainingChannels.size && this.onlyUnsentLinkOpens(),
      onResult: (result) => {
        if (result === "started") this.lastControllerProbe = performance.now();
        this.options.onControllerProbe?.(result, Math.round(performance.now() - startedAt));
      }
    });
  }
  async dial(deviceId) {
    if (this.closed || this.peers.has(deviceId)) return;
    const existing = this.dialing.get(deviceId);
    if (existing) return existing;
    const key2 = this.transportKey(deviceId);
    if (!key2 || !this.authorized(deviceId)) {
      if (this.pending.has(deviceId)) this.failPending(deviceId);
      throw new Error("UNAUTHORIZED_PEER");
    }
    const lan = this.lanCandidates.get(deviceId);
    const remembered = lan !== void 0 && this.rememberedCandidates.has(deviceId);
    const startedAt = performance.now();
    const budget = this.relayDialBudget(deviceId);
    const relayTimeout = budget.timeoutMs === DEFAULT_DIAL_TIMEOUT_MS ? {} : { timeoutMs: budget.timeoutMs };
    let route = lan ? "lan" : "relay";
    let lanTried = lan !== void 0;
    let lanTimeoutMs = remembered ? REMEMBERED_CANDIDATE_DIAL_MS : DEFAULT_DIAL_TIMEOUT_MS;
    const entry = { id: keyHex(key2), dial: {
      relayId: deviceId,
      ...lan ? { udp: lan, preferUdp: true, ...remembered ? { timeoutMs: REMEMBERED_CANDIDATE_DIAL_MS } : {} } : relayTimeout
    } };
    const report = (outcome, error) => this.reportDial(deviceId, {
      outcome,
      route,
      lanTried,
      elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
      timeoutMs: route === "relay" ? budget.timeoutMs : lanTimeoutMs,
      timeoutBasis: route === "relay" ? budget.basis : "default",
      rttMs: budget.rttMs,
      reason: outcome === "connected" ? null : dialFailureReason(error)
    });
    const connect = async (attempt = entry, candidate = lan, retry = true) => {
      try {
        return await this.transport.connect(attempt);
      } catch (error) {
        const latest = this.lanCandidates.get(deviceId);
        if (latest && (latest.address !== candidate?.address || latest.port !== candidate?.port)) {
          if (retry && !this.peers.has(deviceId) && this.authorized(deviceId) && this.transportKeyHex(deviceId) === entry.id) {
            route = "lan";
            lanTried = true;
            lanTimeoutMs = DEFAULT_DIAL_TIMEOUT_MS;
            return connect({ id: entry.id, dial: { relayId: deviceId, udp: latest, preferUdp: true } }, latest, false);
          }
        } else if (candidate) {
          this.lanCandidates.delete(deviceId);
          this.rememberedCandidates.delete(deviceId);
        }
        if (candidate && !this.uplink && this.openingRelay) await this.openingRelay;
        if (!candidate || !this.uplink || this.peers.has(deviceId) || !this.authorized(deviceId) || this.transportKeyHex(deviceId) !== entry.id) throw error;
        route = "relay";
        return this.transport.connect({ id: entry.id, dial: { relayId: deviceId, ...relayTimeout } });
      }
    };
    const uplink = this.uplink;
    const dialing = (budget.timeoutMs > LONGEST_LADDER_TIMEOUT_MS ? this.abandonable(deviceId, connect()) : connect()).then(
      (channel2) => {
        this.adopt(channel2, true);
        report("connected");
      },
      (error) => {
        if (!this.closed && uplink === this.uplink && this.roster.get(deviceId)?.online && !this.peers.has(deviceId)) {
          if (this.transport?.relayRoute?.()?.via === "udp") this.transport.relayStalled?.(deviceId);
          else if (uplink && route === "relay" && !lanTried && dialFailureReason(error) === "NATIVE_CONNECT_TIMEOUT") {
            this.probeTimedOutDial(deviceId, uplink, startedAt);
          } else uplink?.probeRelay?.();
        }
        throw error;
      }
    ).catch((error) => {
      if (!this.closed && this.peers.has(deviceId)) report("superseded", error);
      else if (!this.closed) {
        const listedOnline = this.listedOnline(deviceId);
        const initialFailures = this.initialDialFailures.get(deviceId);
        let retryInitialOnlineDial = false;
        if (initialFailures !== void 0 && !listedOnline) {
          this.initialDialFailures.delete(deviceId);
          this.pendingInitialRetryPeers.delete(deviceId);
          if (this.announcedPresence.get(deviceId) !== false) this.presence(deviceId, false);
        } else if (initialFailures !== void 0 && initialFailures < INITIAL_ONLINE_DIAL_RETRY_FAILURES) {
          const nextFailures = initialFailures + 1;
          this.initialDialFailures.set(deviceId, nextFailures);
          if (nextFailures < INITIAL_ONLINE_DIAL_RETRY_FAILURES) {
            retryInitialOnlineDial = true;
            this.scheduleRedial(deviceId);
          } else {
            this.pendingInitialRetryPeers.delete(deviceId);
            if (this.announcedPresence.get(deviceId) === true) this.presence(deviceId, false);
          }
        }
        report("failed", error);
        if (this.pending.has(deviceId)) {
          if (this.pendingRecoveryPeers.has(deviceId)) this.onPendingDialFailure(deviceId);
          else if (retryInitialOnlineDial) {
            this.pendingInitialRetryPeers.add(deviceId);
            this.scheduleRedial(deviceId);
          } else this.failPending(deviceId);
        }
      }
      throw error;
    });
    this.dialing.set(deviceId, dialing);
    const slow = setTimeout(() => {
      if (this.closed || this.peers.has(deviceId)) return;
      this.slowDials.add(deviceId);
      this.options.onPeerDialSlow?.(deviceId);
    }, SLOW_DIAL_MS);
    unrefTimer(slow);
    try {
      await dialing;
    } finally {
      clearTimeout(slow);
      this.slowDials.delete(deviceId);
      if (this.dialing.get(deviceId) === dialing) this.dialing.delete(deviceId);
    }
  }
  abandonable(deviceId, connecting) {
    return new Promise((resolve, reject) => {
      const abandon = () => {
        this.longDials.delete(deviceId);
        this.redialSteps.delete(deviceId);
        reject(new Error("RELAY_REPLACED"));
        void connecting.then((channel2) => channel2.close(), () => void 0);
      };
      this.longDials.set(deviceId, abandon);
      const settle = () => {
        if (this.longDials.get(deviceId) === abandon) this.longDials.delete(deviceId);
      };
      connecting.then((channel2) => {
        settle();
        resolve(channel2);
      }, (error) => {
        settle();
        reject(error);
      });
    });
  }
  abandonLongDials() {
    for (const abandon of [...this.longDials.values()]) abandon();
  }
  failPending(deviceId, code = this.unavailableCode(deviceId)) {
    this.pendingRedialAttempts.delete(deviceId);
    this.pendingRecoveryPeers.delete(deviceId);
    this.pendingInitialRetryPeers.delete(deviceId);
    const queue = this.pending.get(deviceId);
    if (!queue) return;
    this.pending.delete(deviceId);
    const neverWritten = this.neverWrittenFrames(queue);
    for (const item of queue) {
      this.pendingBytes -= item.bytes;
      if (!item.resend) this.reject(item.frame, code, neverWritten);
    }
  }
  onPendingDialFailure(deviceId) {
    if (this.closed || this.peers.has(deviceId)) return;
    if (!this.roster.get(deviceId)?.online || !this.authorized(deviceId)) {
      this.failPending(deviceId);
      return;
    }
    const attempts = (this.pendingRedialAttempts.get(deviceId) ?? 0) + 1;
    if (attempts < 3) {
      this.pendingRedialAttempts.set(deviceId, attempts);
      this.scheduleRedial(deviceId);
      return;
    }
    this.failPending(deviceId);
    this.scheduleRedial(deviceId);
  }
  scheduleRedial(deviceId) {
    if (this.closed || this.redials.has(deviceId) || this.isSelfPeer(deviceId)) return;
    if (!this.roster.get(deviceId)?.online || !this.authorized(deviceId)) return;
    const step = this.redialSteps.get(deviceId) ?? 0;
    this.redialSteps.set(deviceId, step + 1);
    const first = this.deviceId < deviceId ? REDIAL_FIRST_MS : LATE_DIAL_MS;
    const delay = Math.min(REDIAL_MAX_MS, first * 2 ** step) * (0.8 + Math.random() * 0.4);
    const timer = setTimeout(() => {
      this.redials.delete(deviceId);
      if (this.closed || this.peers.has(deviceId)) return;
      if (!this.roster.get(deviceId)?.online || !this.authorized(deviceId)) {
        this.failPending(deviceId);
        return;
      }
      void this.dial(deviceId).catch(() => {
        if (!this.redials.has(deviceId)) this.scheduleRedial(deviceId);
      });
    }, delay);
    timer.unref?.();
    this.redials.set(deviceId, timer);
  }
  isSelfPeer(deviceId) {
    if (deviceId !== this.deviceId) return false;
    const grant = this.ownDelegation;
    if (!this.options.client.delegation || !grant?.scope || !this.delegationValid(grant)) return true;
    const endpoint3 = delegationEndpointCertificate(grant, deviceId);
    const identity = this.options.client.identity;
    return !endpoint3 || endpoint3.signingKey === identity.signingKey || endpoint3.transportKey === identity.transportKey;
  }
  discoveryPeers() {
    const peers = /* @__PURE__ */ new Map();
    for (const [id, view] of this.roster) {
      if (!this.authorized(id)) continue;
      peers.set(id, this.peers.get(id)?.channel.path?.() === "direct" ? "direct" : view.online ? "online" : "offline");
    }
    return peers;
  }
  canSendDatagram(deviceId) {
    if (!this.authorized(deviceId)) return false;
    const grant = this.ownDelegation;
    if (!grant || deviceId === grant.hostDeviceId) return true;
    const now = Math.max(Date.now(), this.options.client.proofNow?.() ?? 0);
    return !!delegationEndpointCertificate(grant, deviceId, now + EXECUTOR_TRANSIT_MS);
  }
  scheduleExecutorExpiry() {
    clearTimeout(this.executorExpiry);
    const now = Date.now();
    let next = Infinity;
    for (const executor of this.ownDelegation?.executors ?? []) {
      if (executor.expiresAt > now) next = Math.min(next, executor.expiresAt);
    }
    if (!Number.isFinite(next)) return;
    this.executorExpiry = setTimeout(() => {
      if (this.closed) return;
      this.directoryRevision++;
      this.transport?.admissionChanged?.();
      this.dropUnauthorizedPeers();
      this.scheduleExecutorExpiry();
    }, next - now);
    unrefTimer(this.executorExpiry);
  }
  authorized(deviceId) {
    const delegate2 = this.delegations.get(deviceId);
    if (delegate2) return !this.closed && Date.now() < this.rosterValidUntil && delegationVisibleTo(delegate2, this.options.client.identity) && this.delegationValid(delegate2);
    const own = this.ownDelegation, endpoint3 = own && delegationEndpointCertificate(own, deviceId);
    if (this.options.client.delegation && (!own?.scope || !endpoint3 || !this.delegationValid(own))) return false;
    const view = this.roster.get(deviceId), c = view?.certificate;
    return !this.closed && Date.now() < this.rosterValidUntil && !!c && !this.isSelfPeer(deviceId) && this.memberAccepted(deviceId) && this.verifiedWindow(
      c,
      () => this.options.bindings.verifyCertificate(this.options.client.rootPublicKey, c),
      () => ({ notBefore: c.issuedAt - 3e4, expiresAt: c.expiresAt })
    ) && (!endpoint3 || endpoint3.signingKey === c.signingKey && endpoint3.transportKey === c.transportKey) && c.networkId === this.options.client.certificate.networkId && c.subject === this.options.client.certificate.subject;
  }
  verified = /* @__PURE__ */ new WeakMap();
  verifiedWindow(value, check, window) {
    const cached = this.verified.get(value), now = Date.now();
    if (cached !== void 0 && now >= cached.notBefore && now < cached.expiresAt) return true;
    if (!check()) {
      this.verified.delete(value);
      return false;
    }
    this.verified.set(value, window());
    return true;
  }
  delegationValid(d) {
    return this.verifiedWindow(
      d,
      () => !!this.options.bindings.verifyDelegation?.(this.options.client.rootPublicKey, d),
      () => ({
        notBefore: Math.max(d.issuedAt, d.issuerCertificate.issuedAt) - 3e4,
        expiresAt: Math.min(d.expiresAt, d.issuerCertificate.expiresAt)
      })
    );
  }
  keyIndex = null;
  keys() {
    const cached = this.keyIndex;
    if (cached && cached.roster === this.roster && cached.delegations === this.delegations.size) return cached;
    const byKey = /* @__PURE__ */ new Map(), byId = /* @__PURE__ */ new Map();
    for (const id of this.peerIds()) {
      const key2 = this.transportKey(id);
      if (!key2) continue;
      const hex2 = keyHex(key2);
      byId.set(id, hex2);
      const ids = byKey.get(hex2);
      if (ids) ids.push(id);
      else byKey.set(hex2, [id]);
    }
    return this.keyIndex = { roster: this.roster, delegations: this.delegations.size, byKey, byId };
  }
  deviceForKey(hex2) {
    for (const id of this.keys().byKey.get(hex2) ?? []) if (this.authorized(id)) return id;
    return void 0;
  }
  transportKeyHex(id) {
    return this.keys().byId.get(id);
  }
  peerIds() {
    return [...this.roster.keys(), ...this.delegations.keys()];
  }
  transportKey(id) {
    return this.delegations.get(id)?.guestTransportKey ?? this.roster.get(id)?.certificate.transportKey;
  }
  updateDirectory(directory, live = true, grants) {
    this.directoryRevision++;
    if (live) this.rosterValidUntil = Date.now() + CERT_LIFETIME_MS;
    const next = /* @__PURE__ */ new Map();
    for (const view of directory) {
      if (!view || typeof view !== "object") continue;
      const c = view.certificate;
      if (!this.options.bindings.verifyCertificate(this.options.client.rootPublicKey, c, c?.issuedAt) || c.networkId !== this.options.client.certificate.networkId || c.subject !== this.options.client.certificate.subject) continue;
      next.set(c.deviceId, view);
      this.knownV2.add(c.deviceId);
    }
    const holders = /* @__PURE__ */ new Map(), ownKey = this.options.client.identity.transportKey;
    for (const view of next.values()) {
      const held = holders.get(view.certificate.transportKey);
      if (!held || this.supersedes(view.certificate, held.certificate)) holders.set(view.certificate.transportKey, view);
    }
    for (const [id, view] of [...next]) {
      const c = view.certificate;
      if (holders.get(c.transportKey) !== view || c.transportKey === ownKey && id !== this.deviceId) next.delete(id);
    }
    if (live && this.ready && this.options.shouldProbeControllerOpen) for (const [id, peer] of this.peers) {
      if (this.roster.get(id)?.online && next.get(id)?.online === false && peer.channel.path?.() === "relay" && (peer.lastControllerDataAt !== void 0 || this.options.shouldProbeControllerOpen(id))) peer.relayOffline = true;
    }
    this.roster = next;
    this.keyIndex = null;
    if (grants) {
      this.delegations.clear();
      if (this.options.client.delegation) this.ownDelegation = grants.find((d) => d.scope && delegationVisibleTo(d, this.options.client.identity, this.options.client.delegation) && this.delegationValid(d)) ?? null;
      if (this.options.scoped && !this.options.client.delegation) for (const d of grants) {
        if (d.scope && d.networkId === this.options.client.certificate.networkId && delegationVisibleTo(d, this.options.client.identity) && this.delegationValid(d)) this.delegations.set("guest:" + d.id, d);
      }
      const keys = /* @__PURE__ */ new Map();
      for (const id of this.peerIds()) {
        const k = this.transportKey(id);
        keys.set(k, [...keys.get(k) ?? [], id]);
      }
      for (const ids of keys.values()) if (ids.length > 1) for (const id of ids) this.delegations.delete(id);
      this.keyIndex = null;
      this.scheduleExecutorExpiry();
      this.options.onDelegations?.(this.options.client.delegation ? this.ownDelegation ? [this.ownDelegation] : [] : [...this.delegations.values()]);
    }
    for (const [id, peer] of this.peers) if (peer.info && next.has(id)) {
      const view = next.get(id);
      const nextApp = view.app ?? peer.info.app;
      const nextSelfName = view.selfName ?? peer.info.selfName;
      if (peer.info.app === nextApp && peer.info.deviceName === view.name && peer.info.selfName === nextSelfName) continue;
      peer.info = { ...peer.info, app: nextApp, deviceName: view.name, selfName: nextSelfName };
      if (this.ready) this.deliver({ v: PROTOCOL_VERSION, kind: "presence-changed", payload: peer.info });
    }
    this.transport?.admissionChanged?.();
    this.dropUnauthorizedPeers();
    for (const id of [...this.pending.keys()]) {
      if (!this.peers.has(id) && !this.dialing.has(id) && !this.lanCandidates.has(id) && !this.roster.get(id)?.online) {
        this.failPending(id);
      }
    }
    for (const id of [...this.dialFailures.keys()]) if (!this.listedOnline(id)) this.dialFailures.delete(id);
    for (const id of [...this.initialDialFailures.keys()]) {
      if (!this.dialing.has(id) && (!this.roster.get(id)?.online || !this.authorized(id))) {
        this.initialDialFailures.delete(id);
        this.pendingInitialRetryPeers.delete(id);
      }
    }
    if (live) this.options.onDirectory?.([...next.values()]);
    this.dialRoster();
    this.syncRecoveryCheck();
  }
  supersedes(a, b) {
    if (a.deviceId === this.deviceId || b.deviceId === this.deviceId) return a.deviceId === this.deviceId;
    return a.issuedAt !== b.issuedAt ? a.issuedAt > b.issuedAt : a.deviceId > b.deviceId;
  }
  dropUnauthorizedPeers() {
    for (const id of this.lanCandidates.keys()) if (!this.authorized(id)) {
      this.lanCandidates.delete(id);
      this.rememberedCandidates.delete(id);
    }
    for (const [id, peer] of this.peers) if (!this.authorized(id) || keyHex(this.transportKey(id)) !== peer.key) {
      this.peers.delete(id);
      peer.channel.close({ drain: false });
      this.presence(id, false);
    }
    for (const [id, queue] of [...this.pending]) if (!this.authorized(id)) {
      this.pending.delete(id);
      this.pendingRedialAttempts.delete(id);
      this.pendingRecoveryPeers.delete(id);
      this.pendingInitialRetryPeers.delete(id);
      const neverWritten = this.neverWrittenFrames(queue);
      for (const item of queue) {
        this.pendingBytes -= item.bytes;
        this.reject(item.frame, "DEVICE_OFFLINE", neverWritten);
      }
    }
    for (const id of [...this.initialDialFailures.keys()]) if (!this.authorized(id)) {
      this.initialDialFailures.delete(id);
      this.pendingInitialRetryPeers.delete(id);
    }
    this.lan?.syncPeers?.();
  }
  dialRoster() {
    if (!this.ready) return;
    for (const [id, view] of this.roster) if (!this.peers.has(id)) {
      if (!this.openingRelay && !this.dialing.has(id) && !this.lanCandidates.has(id) && !(view.online && this.memberAccepted(id))) {
        this.presence(id, false);
      }
      this.dialOnline(id, view);
    }
    this.arrived();
  }
  dialOnline(id, view) {
    if (!view.online || this.isSelfPeer(id) || !this.memberAccepted(id)) return;
    if (!this.peers.has(id) && !this.initialDialFailures.has(id)) {
      this.initialDialFailures.set(id, 0);
    }
    if (this.deviceId < id || this.arriving) void this.dial(id).catch(() => {
      this.scheduleRedial(id);
    });
    else this.scheduleRedial(id);
  }
  arrived() {
    if (this.uplink) this.arriving = false;
  }
  receive(id, data) {
    if (this.receiveDatagram) this.receiveDatagram(id, data);
    else if (this.early && this.early.length < EARLY_DATAGRAMS) this.early.push({ id, data });
  }
  memberAccepted(deviceId) {
    return !this.peerRule.refused.has(deviceId) && (this.peerRule.allowed === null || this.peerRule.allowed.has(deviceId));
  }
  hasRecoverableOnlinePeer() {
    for (const [id, view] of this.roster) {
      if (view.online && !this.isSelfPeer(id) && this.authorized(id)) return true;
    }
    return false;
  }
  clearRecoveryCheck() {
    if (!this.recoveryCheck) return;
    clearTimeout(this.recoveryCheck);
    this.recoveryCheck = void 0;
  }
  syncRecoveryCheck() {
    if (this.closed || !this.ready || !this.uplink || !this.hadConnectedPeer || this.peers.size > 0 || !this.hasRecoverableOnlinePeer()) {
      this.clearRecoveryCheck();
      return;
    }
    if (this.recoveryCheck) return;
    let waitedMs = 0;
    const arm = (delayMs) => {
      this.recoveryCheck = setTimeout(() => {
        this.recoveryCheck = void 0;
        if (this.closed || !this.ready || !this.uplink || !this.hadConnectedPeer || this.peers.size > 0 || !this.hasRecoverableOnlinePeer()) return;
        waitedMs += delayMs;
        const remainingMs = this.peerRecoveryWindowMs() - waitedMs;
        if (remainingMs > 0) arm(remainingMs);
        else this.close(1006);
      }, delayMs);
      unrefTimer(this.recoveryCheck);
    };
    arm(REDIAL_MAX_MS);
  }
  peerRecoveryWindowMs() {
    let longestDialMs = 0;
    for (const id of this.roster.keys()) {
      if (!this.isSelfPeer(id) && this.listedOnline(id)) longestDialMs = Math.max(longestDialMs, this.relayDialBudget(id).timeoutMs);
    }
    return peerRecoveryWindowMs(longestDialMs);
  }
  recoverPeerPaths() {
    if (!this.ready || !this.uplink || this.closed) return;
    for (const [id, timer] of this.redials) {
      if (this.peers.has(id) || this.dialing.has(id) || !this.roster.get(id)?.online || !this.authorized(id)) continue;
      clearTimeout(timer);
      this.redials.delete(id);
      this.redialSteps.delete(id);
      void this.dial(id).catch(() => this.scheduleRedial(id));
    }
    this.syncRecoveryCheck();
  }
  networkChanged(options) {
    if (this.closed) return;
    this.lan?.networkChanged?.();
    this.options.client.resetMediaRoutes?.();
    this.transport?.networkChanged?.(options);
    if (!this.uplink) this.reconnectRelayNow(false);
    else {
      this.uplink.probeRelay?.();
      this.recoverPeerPaths();
      void this.refreshDirectory().catch(() => void 0);
    }
  }
  refreshLocalCandidates() {
    if (!this.closed) this.transport?.refreshLocalCandidates?.();
  }
  setStunServers(servers) {
    if (this.closed) return;
    this.transport?.setStunServers?.(servers);
  }
  relayStalled(deviceId) {
    if (this.closed) return;
    let peerId;
    if (deviceId) {
      const resolvedId = this.sessionDevice(deviceId) ?? deviceId;
      const peer = this.peers.get(resolvedId);
      if (peer?.channel.usesSharedRelay?.() === false) return;
      peerId = resolvedId;
    }
    this.transport?.relayStalled?.(peerId);
    if (this.transport?.relayRoute?.()?.via !== "udp") this.uplink?.probeRelay?.();
  }
  directStalled(deviceId) {
    if (this.closed || !deviceId) return;
    const resolvedId = this.sessionDevice(deviceId) ?? deviceId;
    this.peers.get(resolvedId)?.channel.directStalled?.();
  }
  replaceRelayConnection(options) {
    if (this.closed) return;
    this.lan?.networkChanged?.();
    this.retryMs = 500;
    this.options.client.resetMediaRoutes?.();
    this.transport?.networkChanged?.(options);
    const old = this.uplink;
    if (old) {
      this.uplink = null;
      this.lastRelayConnectMs = null;
      this.clearRecoveryCheck();
      old.close();
      if (this.ready) this.acknowledgeHello(false);
    }
    this.reconnectRelayNow(!!old);
  }
  resetSessionsAfterSuspend(options) {
    if (this.closed) return;
    for (const [id, peer] of [...this.peers]) {
      const key2 = this.sessionKeys.get(id);
      const attached = key2 === void 0 ? void 0 : this.sessions.get(key2);
      if (attached?.peer === peer) attached.session.dispose("DEVICE_OFFLINE");
      this.peers.delete(id);
      this.redialSteps.delete(id);
      this.options.onPathChanged?.(id, null);
      peer.channel.close({ drain: false });
    }
    this.replaceRelayConnection(options ?? { resetWebRtcBackoff: false });
    this.dialRoster();
  }
  resendWhenRelayBack = false;
  reconnectRelayNow(force) {
    this.resendWhenRelayBack = true;
    if (Date.now() < this.replacedReconnectUntil) return;
    if (!force && !this.reconnect) return;
    if (this.reconnect) {
      clearTimeout(this.reconnect);
      this.reconnect = null;
    }
    const attempt = this.connectRelay(), generation = this.generation;
    void attempt.catch(() => {
      if (generation === this.generation && !this.uplink) this.scheduleReconnect();
    });
  }
  restartRelay() {
    if (this.closed) return;
    const old = this.uplink;
    if (old) {
      this.uplink = null;
      this.lastRelayConnectMs = null;
      this.clearRecoveryCheck();
      old.close();
      if (this.ready) this.acknowledgeHello(false);
    }
    if (this.reconnect) {
      clearTimeout(this.reconnect);
      this.reconnect = null;
    }
    this.generation++;
    this.resendWhenRelayBack = true;
    this.scheduleReconnect();
  }
  relayRoute() {
    return this.closed ? null : this.transport?.relayRoute?.() ?? null;
  }
  relayConnected() {
    return !this.closed && this.uplink !== null;
  }
  setDuplicateIdentityCooldown(active) {
    this.duplicateIdentityCooldown = active;
    if (!active) {
      this.replacementStreak = 0;
      this.replacedReconnectUntil = 0;
    }
  }
  whenInitialRelaySettled() {
    return this.openingRelay ?? Promise.resolve();
  }
  restrictPeers(rule) {
    const next = peerRuleOf(rule);
    const same = (a, b) => a === b || !!a && !!b && a.size === b.size && [...a].every((id) => b.has(id));
    if (same(next.allowed, this.peerRule.allowed) && same(next.refused, this.peerRule.refused)) return;
    this.peerRule = next;
    this.directoryRevision++;
    this.transport?.admissionChanged?.();
    this.dropUnauthorizedPeers();
    this.dialRoster();
    this.syncRecoveryCheck();
  }
  sanitizeRelayError(error) {
    const code = error?.code;
    if (typeof code === "string" && /^[A-Z0-9_]{1,80}$/.test(code)) return code;
    const message = error instanceof Error ? error.message : "";
    if (/^[A-Z][A-Z0-9_]{2,80}$/.test(message)) return message;
    return "RELAY_CONNECT_FAILED";
  }
  connectUplink(client, options) {
    return client.connect(options);
  }
  observeShutdown(_transport, _dials) {
  }
  async connectRelay() {
    if (this.closed) return;
    const generation = ++this.generation;
    const attempt = ++this.relayConnectAttempts;
    let finishConnecting;
    const pending = new Promise((resolve) => {
      finishConnecting = resolve;
    });
    this.connectingRelay = pending;
    const connectStartedAt = performance.now();
    let uplink;
    try {
      const delegation = this.options.client.delegation;
      if (delegation && delegation.expiresAt <= Date.now()) {
        this.close(1006);
        throw new Error("AGENT_NET_DELEGATION_EXPIRED");
      }
      try {
        uplink = await this.connectUplink(this.options.client, this.uplinkOptions);
      } catch (error) {
        if (this.closed || generation !== this.generation) return;
        const message = error instanceof Error ? error.message : "";
        const guestClosed = delegation ? /^AGENT_NET_CLOSED_(4401|4403|4408|4410)$/.exec(message) : null;
        if (/^AGENT_NET_UPGRADE_(401|403)$/.test(message) || guestClosed) {
          this.options.onRelayConnectFailed?.(message, attempt, 0);
          if (delegation) {
            const closedGrant = { id: delegation.id, expiresAt: delegation.expiresAt };
            const closeCode = guestClosed ? Number(guestClosed[1]) : message.endsWith("403") ? 4403 : 4401;
            this.options.onRelayClosed?.(closeCode, void 0, message, closedGrant);
            this.close(closeCode === 4410 ? 4410 : 1006);
            throw error;
          }
          if (this.options.verifyUpgradeRefusal) {
            const refusal = this.confirmRevocation();
            this.closeWithCode(refusal.then((code) => {
              if (code === "DEVICE_REVOKED") return this.identityRefusalCode("AGENT_NET_CLOSED_4410");
              return code === null ? 1006 : this.identityRefusalCode(message);
            }));
            const confirmedCode = await refusal;
            if (confirmedCode === "DEVICE_REVOKED") throw Object.assign(new Error("DEVICE_REVOKED"), { code: "DEVICE_REVOKED" });
            if (confirmedCode !== null) throw Object.assign(new Error(confirmedCode), { code: confirmedCode });
            throw new Error("AGENT_NET_UPGRADE_UNCONFIRMED", { cause: error });
          }
          this.closeOnIdentityRefusal(message);
        } else {
          const restarting = message === "AGENT_NET_CLOSED_1012";
          const nextRetryMs = this.roster.size > 0 || restarting && this.transport ? this.reconnectDelay(restarting) : 0;
          if (restarting && nextRetryMs) this.scheduleReconnect(nextRetryMs);
          this.options.onRelayConnectFailed?.(this.sanitizeRelayError(error), attempt, nextRetryMs);
        }
        throw error;
      }
      if (this.closed || generation !== this.generation) {
        uplink.close();
        return;
      }
      this.openingRelay = null;
      this.useUplink(uplink, delegation, connectStartedAt, attempt);
    } finally {
      if (this.connectingRelay === pending) this.connectingRelay = null;
      finishConnecting();
    }
  }
  useUplink(uplink, delegation, startedAt, reconnectAttempt) {
    this.uplink = uplink;
    if (delegation) uplink.setDatagramGuard?.((id) => this.uplink === uplink && this.canSendDatagram(id));
    this.clearRecoveryCheck();
    this.lastRelayConnectMs = Math.max(0, Math.round(performance.now() - startedAt));
    if (reconnectAttempt !== null) {
      this.abandonLongDials();
      this.initialDialFailures.clear();
      this.pendingInitialRetryPeers.clear();
    }
    this.relayConnectAttempts = 0;
    this.replacedReconnectUntil = 0;
    const connectedAt = Date.now();
    if (reconnectAttempt !== null) this.options.onRelayConnected?.(reconnectAttempt);
    if (this.resendWhenRelayBack) {
      this.resendWhenRelayBack = false;
      this.transport?.networkChanged?.({ resetWebRtcBackoff: false });
    }
    this.updateDirectory(uplink.devices, true, uplink.delegations ?? []);
    this.options.onDelegationRequests?.(uplink.delegationRequests ?? []);
    this.recoverPeerPaths();
    uplink.onDatagram((id, data) => {
      if (this.uplink === uplink || this.retiredUplinks.has(uplink)) this.receive(id, data);
    });
    uplink.on("directory", () => {
      if (this.closed || this.uplink !== uplink) return;
      this.updateDirectory(uplink.devices, true, uplink.delegations ?? []);
      this.options.onDelegationRequests?.(uplink.delegationRequests ?? []);
    });
    uplink.on("reconnect", () => this.switchUplinkAfter(uplink, connectedAt + RELAY_SWITCH_SPACING_MS - Date.now()));
    uplink.once("close", (code, serverReason, localReason) => {
      const refused = [4410, 4401, 4403].includes(code) || !!delegation && code === 4408;
      if (this.closed || this.uplink !== uplink && !(refused && this.retiredUplinks.has(uplink))) return;
      if (this.uplink === uplink) {
        this.uplink = null;
        this.lastRelayConnectMs = null;
        this.clearRecoveryCheck();
        if (Date.now() - connectedAt >= RELAY_STABLE_MS) this.retryMs = 500;
      }
      const closedGrant = delegation ? { id: delegation.id, expiresAt: delegation.expiresAt } : void 0;
      this.options.onRelayClosed?.(code, serverReason, localReason, closedGrant);
      if (delegation && (code === 4401 || code === 4403 || code === 4408)) {
        this.close(1006);
        return;
      }
      if ([4410, 4401, 4403].includes(code)) {
        this.closeOnIdentityRefusal("AGENT_NET_CLOSED_" + code);
        return;
      }
      const switching = this.switching?.from === uplink ? this.switching : null;
      if (switching) this.connectingRelay = switching.settled;
      if (code === 4409 && !switching) {
        this.options.onRelayReplaced?.();
        if (this.duplicateIdentityCooldown) {
          if (Date.now() - connectedAt >= 5 * 6e4) this.replacementStreak = 0;
          const floor = computeDuplicateIdentityCooldownMs({ streak: ++this.replacementStreak, baseMs: 5e3, maxMs: 6e4 });
          this.replacedReconnectUntil = Date.now() + Math.round(floor * (0.7 + Math.random() * 0.3));
        }
      }
      if (code === 1006 && !localReason) this.resendWhenRelayBack = true;
      if (this.ready) this.acknowledgeHello(false);
      if (!switching) this.scheduleReconnect(this.reconnectDelay(code === 1012));
    });
    if (this.localHello && !this.options.client.delegation) uplink.presence(this.localHello.remoteControlEnabled, this.localHello.capabilities ?? [], this.localHello);
    if (this.ready) this.acknowledgeHello(false);
    if (uplink.reconnectRequested) this.switchUplinkAfter(uplink, RELAY_SWITCH_SPACING_MS);
  }
  switchUplinkAfter(current, delayMs) {
    if (this.closed || this.uplink !== current || this.switching?.from === current) return;
    clearTimeout(this.switchTimer);
    this.switchTimer = setTimeout(() => {
      void this.switchUplink(current);
    }, Math.max(0, delayMs));
    unrefTimer(this.switchTimer);
  }
  async switchUplink(current) {
    if (this.closed || this.uplink !== current || this.switching?.from === current) return;
    const generation = ++this.generation, { delegation } = this.options.client, startedAt = performance.now();
    let settle;
    const switching = { from: current, settled: new Promise((resolve) => {
      settle = resolve;
    }) };
    this.switching = switching;
    try {
      let next = null;
      try {
        next = await this.connectUplink(this.options.client, this.uplinkOptions);
      } catch {
        next = null;
      }
      if (this.switching === switching) this.switching = null;
      if (this.closed || generation !== this.generation) {
        next?.close();
        return;
      }
      const uninterrupted = this.uplink === current;
      if (next) {
        if (uninterrupted) this.retireUplink(current);
        this.useUplink(next, delegation, startedAt, uninterrupted ? null : ++this.relayConnectAttempts);
      } else if (uninterrupted) this.switchUplinkAfter(current, RELAY_SWITCH_RETRY_MS);
      else this.scheduleReconnect(this.reconnectDelay(true));
    } finally {
      if (this.connectingRelay === switching.settled) this.connectingRelay = null;
      settle();
    }
  }
  retireUplink(uplink) {
    const timer = setTimeout(() => {
      this.retiredUplinks.delete(uplink);
      uplink.close();
    }, RELAY_SWITCH_GRACE_MS);
    unrefTimer(timer);
    this.retiredUplinks.set(uplink, timer);
  }
  closeRetiredUplinks() {
    const retired = [...this.retiredUplinks];
    this.retiredUplinks.clear();
    for (const [uplink, timer] of retired) {
      clearTimeout(timer);
      uplink.close();
    }
  }
  lastAckCapabilitiesKey = null;
  acknowledgeHello(force = true) {
    const capabilities = [
      ...this.uplink?.notifications && this.options.bindings.notify ? [SERVER_CAPABILITY_NOTIFY] : [],
      ...this.options.scoped || this.options.client.delegation?.scope ? [SHARED_TASK_RELAY_CAPABILITY, PROVIDER_SHARE_RELAY_CAPABILITY, DEVICE_SHARE_RELAY_CAPABILITY] : []
    ];
    const key2 = capabilities.join(",");
    if (!force && this.lastAckCapabilitiesKey === key2) return;
    this.lastAckCapabilitiesKey = key2;
    this.deliver({ v: PROTOCOL_VERSION, kind: "hello-ack", payload: {
      serverProtocolVersion: PROTOCOL_VERSION,
      deviceId: this.deviceId,
      userId: this.options.userId,
      capabilities
    } });
  }
  reconnectDelay(restarting = false) {
    const jitter = restarting ? Math.floor(Math.random() * (RESTART_JITTER_MS + 1)) : 0;
    return Math.max(this.retryMs - jitter, this.replacedReconnectUntil - Date.now());
  }
  scheduleReconnect(delay = this.reconnectDelay()) {
    if (this.closed || this.reconnect || this.uplink) return;
    this.reconnect = setTimeout(() => {
      this.reconnect = null;
      if (this.uplink) return;
      void this.connectRelay().catch(() => this.scheduleReconnect());
    }, delay);
    unrefTimer(this.reconnect);
    this.retryMs = Math.min(15e3, this.retryMs * 2);
  }
  send(text, handoffOnClose = false) {
    this.sendFrame(text, void 0, handoffOnClose);
  }
  sendGuarded(text, wireGuard) {
    this.sendFrame(text, wireGuard);
  }
  scrubUnauthorizedPending() {
    if (this.closed) return;
    for (const [id, queue] of [...this.pending]) {
      for (let i = 0; i < queue.length; ) {
        const item = queue[i];
        if (item.wireGuard && !isWsWireGuardAuthorized(item.wireGuard)) {
          this.pendingBytes -= item.bytes;
          if (item.wireGuard.replacement !== null) {
            try {
              const replacement = JSON.parse(item.wireGuard.replacement);
              const nextBytes = utf8(item.wireGuard.replacement).length;
              queue[i] = { frame: replacement, bytes: nextBytes, ...item.resend ? { resend: true } : {}, handoffOnClose: true };
              this.pendingBytes += nextBytes;
              i += 1;
              continue;
            } catch {
            }
          }
          queue.splice(i, 1);
          continue;
        }
        i += 1;
      }
      if (queue.length === 0) this.pending.delete(id);
    }
    for (const peer of this.peers.values()) peer.channel.scrubPendingGuarded?.();
    for (const [channel2, timer] of this.drainingChannels) {
      channel2.scrubPendingGuarded?.();
      if ((channel2.bufferedAmount ?? 0) === 0) {
        clearTimeout(timer);
        this.drainingChannels.delete(channel2);
      }
    }
  }
  sendFrame(text, wireGuard, handoffOnClose = false) {
    if (this.closed) throw new Error("AGENT_NET_SOCKET_CLOSED");
    if (wireGuard && !isWsWireGuardAuthorized(wireGuard)) {
      if (wireGuard.replacement === null) return;
      text = wireGuard.replacement;
      wireGuard = void 0;
      handoffOnClose = true;
    }
    if (byteLength(text) > MAX_FRAME_BYTES) throw new Error("PAYLOAD_TOO_LARGE");
    const frame = JSON.parse(text);
    if (frame.v !== PROTOCOL_VERSION) throw new Error("VERSION_MISMATCH");
    if (!this.ready) {
      if (frame.kind !== "hello") return;
      this.localHello = frame.payload;
      this.ready = true;
      if (!this.options.client.delegation) this.uplink?.presence(this.localHello.remoteControlEnabled, this.localHello.capabilities ?? [], this.localHello);
      this.acknowledgeHello();
      for (const [id, view] of this.roster) if (!this.isSelfPeer(id)) {
        if (!this.openingRelay && !this.peers.has(id) && !this.dialing.has(id) && !this.lanCandidates.has(id) && !(view.online && this.memberAccepted(id))) {
          this.presence(id, false);
        }
        this.dialOnline(id, view);
      }
      this.arrived();
      for (const peer of this.peers.values()) {
        if (peer.info) this.deliver({ v: PROTOCOL_VERSION, kind: "presence-changed", payload: peer.info });
        this.sendPresence(peer);
      }
      for (const id of this.lanCandidates.keys()) if (!this.peers.has(id)) {
        void this.dial(id).catch(() => {
          if (!this.openingRelay && !this.peers.has(id) && !this.roster.get(id)?.online) this.presence(id, false);
        });
      }
      this.syncRecoveryCheck();
      return;
    }
    if (frame.kind === "ping") {
      this.deliver({ v: PROTOCOL_VERSION, kind: "pong" });
      return;
    }
    if (frame.kind === "presence-set") {
      this.localHello = { ...this.localHello, ...frame.payload };
      if (!this.options.client.delegation) this.uplink?.presence(this.localHello.remoteControlEnabled, this.localHello.capabilities ?? [], this.localHello);
      for (const peer of this.peers.values()) this.sendPresence(peer);
      return;
    }
    if (frame.kind === "notify") {
      if (this.notifyQueue.length >= NOTIFY_QUEUE_LIMIT) {
        this.reject(frame, "BACKPRESSURE");
        return;
      }
      this.notifyQueue.push(frame);
      if (!this.notifying) void this.drainNotifications();
      return;
    }
    if (!ROUTED_KINDS.has(frame.kind)) return;
    this.route(frame, wireGuard, handoffOnClose);
  }
  async drainNotifications() {
    this.notifying = true;
    try {
      while (!this.closed && this.notifyQueue.length > 0) await this.notify(this.notifyQueue.shift());
    } finally {
      this.notifying = false;
    }
  }
  async notify(frame) {
    if (!this.uplink?.notifications || !this.options.bindings.notify) return;
    try {
      const payload = frame.payload;
      if (!payload || !["session-done", "session-error", "session-needs-reply"].includes(payload.category) || typeof payload.title !== "string" || typeof payload.deepLink !== "string" || payload.deepLink.length > 512 || typeof payload.collapseId !== "string") throw new Error("INVALID_NOTIFICATION");
      const recipients = [...this.roster.values()].filter((v) => v.notificationKey && this.authorized(v.certificate.deviceId) && (!payload.targetDeviceId || v.certificate.deviceId === payload.targetDeviceId));
      let failed = false;
      for (const recipient of recipients.slice(0, 256)) {
        this.options.assertCurrent?.();
        if (this.closed || this.notificationAbort.signal.aborted) return;
        try {
          await this.options.bindings.notify(recipient, payload, this.notificationAbort.signal, this.options.client);
        } catch {
          failed = true;
        }
      }
      if (failed && !this.closed) this.reject(frame, "NOTIFICATION_DELIVERY_FAILED");
    } catch {
      if (!this.closed) this.reject(frame, "NOTIFICATION_DELIVERY_FAILED");
    }
  }
  route(frame, wireGuard, handoffOnClose = false) {
    if (wireGuard && !isWsWireGuardAuthorized(wireGuard)) {
      if (wireGuard.replacement === null) return;
      frame = JSON.parse(wireGuard.replacement);
      wireGuard = void 0;
      handoffOnClose = true;
    }
    const unscoped = !this.options.client.delegation && frame.sharedTask === void 0 && frame.providerShare === void 0 && frame.deviceShare === void 0;
    let id = frame.dst;
    const own = this.ownDelegation;
    if (this.options.client.delegation) {
      const projected = own && scopedFrame(own, frame, "guest", frame.dst);
      if (!projected) {
        this.reject(frame, "FORBIDDEN");
        return;
      }
      frame = projected;
      id = projected.dst;
    } else if (frame.sharedTask !== void 0 || frame.providerShare !== void 0 || frame.deviceShare !== void 0) {
      const match = [...this.delegations].find(([, d]) => this.authorized("guest:" + d.id) && frameMatchesDelegation(d, frame));
      const projected = match && scopedFrame(match[1], frame, "host", this.deviceId);
      if (!match || !projected) {
        this.reject(frame, "FORBIDDEN");
        return;
      }
      id = match[0];
      frame = projected;
    }
    if (!id || !this.authorized(id)) {
      this.reject(frame, "DEVICE_OFFLINE");
      return;
    }
    const resend = frame.kind === "link-open" && !!frame.id && this.sentRequests.has(frame.id);
    if (frame.id && ["invoke", "link-open"].includes(frame.kind)) {
      const now = performance.now();
      for (const [request, item] of this.sentRequests) {
        if (now - item.at <= 15 * 6e4) break;
        this.sentRequests.delete(request);
      }
      for (const [peer2, last] of this.lastLinkOpens) if (!this.sentRequests.has(last.id)) this.lastLinkOpens.delete(peer2);
      if (!resend) {
        const existed = this.sentRequests.delete(frame.id);
        if (!existed && this.sentRequests.size >= 1e4) {
          this.reject(frame, "BACKPRESSURE");
          return;
        }
        this.sentRequests.set(frame.id, {
          peer: id,
          at: now,
          ...frame.dst !== void 0 ? { dst: frame.dst } : {},
          ...frame.sharedTask !== void 0 ? { sharedTask: frame.sharedTask } : {},
          ...frame.providerShare !== void 0 ? { providerShare: frame.providerShare } : {},
          ...frame.deviceShare !== void 0 ? { deviceShare: frame.deviceShare } : {}
        });
      }
      if (frame.kind === "link-open" && unscoped && this.lastLinkOpens.get(id)?.id !== frame.id) this.lastLinkOpens.set(id, { id: frame.id });
    }
    const peer = this.peers.get(id);
    if (peer) {
      this.write(peer, frame, resend, wireGuard, handoffOnClose);
      return;
    }
    const bytes = byteLength(JSON.stringify(frame));
    const queue = this.pending.get(id) ?? [];
    if (queue.length >= 64 || this.bufferedAmount + bytes > MAX_CHANNEL_PENDING_BYTES) {
      if (!resend) this.reject(frame, "BACKPRESSURE");
      return;
    }
    queue.push({ frame, bytes, resend, ...wireGuard ? { wireGuard } : {}, ...handoffOnClose ? { handoffOnClose: true } : {} });
    this.pending.set(id, queue);
    this.pendingBytes += bytes;
    if (this.dialing.has(id) || (this.pendingRecoveryPeers.has(id) || this.pendingInitialRetryPeers.has(id)) && this.redials.has(id)) return;
    void this.dial(id).catch(() => void 0);
  }
  reject(frame, code, neverWritten = this.neverWrittenFrames([{ frame }])) {
    if (frame.id && ["invoke", "link-open"].includes(frame.kind)) this.sentRequests.delete(frame.id);
    this.deliver({
      v: PROTOCOL_VERSION,
      kind: "relay-error",
      ...frame.id ? { id: frame.id } : {},
      ...frame.sharedTask ? { sharedTask: frame.sharedTask } : {},
      ...frame.providerShare ? { providerShare: frame.providerShare } : {},
      ...frame.deviceShare ? { deviceShare: frame.deviceShare } : {},
      payload: {
        code,
        message: code,
        ...frame.dst ? { dst: frame.dst } : {},
        ...neverWritten ? { neverWritten } : {}
      }
    });
  }
  tracksWrites() {
    return this.options.client.delegation?.kind === "shared-task";
  }
  noteWritten(id) {
    if (this.tracksWrites() && this.writtenRequests.size < MAX_WRITTEN_REQUESTS) this.writtenRequests.add(id);
  }
  neverWrittenFrames(queue) {
    if (!this.tracksWrites()) return void 0;
    const frames = {};
    if (this.writtenRequests.size >= MAX_WRITTEN_REQUESTS) return frames;
    for (const { frame } of queue) {
      if (frame.kind === "invoke" && frame.id && !this.writtenRequests.has(frame.id)) frames[frame.id] = (frames[frame.id] ?? 0) + 1;
    }
    return frames;
  }
  trackDrainingChannel(channel2) {
    if (this.closed || (channel2.bufferedAmount ?? 0) === 0 || this.drainingChannels.has(channel2)) return;
    const dropDraining = setTimeout(() => {
      this.drainingChannels.delete(channel2);
    }, 2500);
    this.drainingChannels.set(channel2, dropDraining);
    unrefTimer(dropDraining);
  }
  adopt(channel2, outbound) {
    const deviceId = this.deviceForKey(channel2.remoteId);
    if (this.closed || !deviceId) {
      channel2.close();
      return;
    }
    const previous = this.peers.get(deviceId);
    const preferredOutbound = this.deviceId < deviceId;
    const now = performance.now();
    const takeover = previous && !outbound && now - previous.since >= REDIAL_TAKEOVER_MS;
    const crossed = previous && previous.outbound !== outbound && outbound !== preferredOutbound && !takeover;
    const incoming = previous && !outbound && !this.options.client.delegation && !this.delegations.has(deviceId) && previous.channel.path?.() === "relay" && previous.info?.remoteControlEnabled !== false && this.roster.get(deviceId)?.remoteControlEnabled !== false && !!this.options.shouldProbeControllerOpen;
    const confirmed = previous?.lastControllerDataAt !== void 0;
    const established = incoming && !crossed && (confirmed || now - previous.since >= 2 * REDIAL_FIRST_MS);
    const trackRedial = incoming && (confirmed || this.options.shouldProbeControllerOpen?.(deviceId));
    const repeated = previous?.declinedRedialAt !== void 0 && now - previous.declinedRedialAt >= 2 * REDIAL_FIRST_MS;
    const redial = trackRedial && (previous.relayOffline || repeated || crossed && this.controllerQuiet(previous, now));
    const recover = established || redial ? this.controllerRedial?.(deviceId) : void 0;
    const crossedRetry = crossed && !outbound && !recover && this.canReplaceSilentRelay(previous, channel2, now);
    const peerRedialed = takeover || !!recover || crossedRetry;
    const retired = crossed && !peerRedialed;
    const peer = { deviceId, key: channel2.remoteId, channel: channel2, outbound, since: now, connection: ++this.connections };
    let closed = false;
    channel2.onStreamReset?.((surviving) => {
      if (this.closed) return;
      const recovered = [];
      for (const item of surviving) {
        if (item.bytes.length <= 4) continue;
        try {
          const raw = decodeUtf8(item.bytes.subarray(4));
          const frame = JSON.parse(raw);
          recovered.push({
            frame,
            bytes: item.bytes.length - 4,
            ...item.resend ? { resend: true } : {},
            ...item.guard?.wireGuard ? { wireGuard: item.guard.wireGuard } : {},
            ...item.handoffOnClose ? { handoffOnClose: true } : {}
          });
        } catch {
        }
      }
      if (this.peers.get(deviceId) === peer) {
        this.peers.delete(deviceId);
        this.lan?.syncPeers?.();
        this.syncRecoveryCheck();
        this.initialDialFailures.set(deviceId, INITIAL_ONLINE_DIAL_RETRY_FAILURES);
        this.pendingInitialRetryPeers.delete(deviceId);
        this.presence(deviceId, false);
        this.options.onPathChanged?.(deviceId, null);
        if (performance.now() - peer.since >= REDIAL_MAX_MS) this.redialSteps.delete(deviceId);
        this.pendingRedialAttempts.delete(deviceId);
        if (recovered.length > 0) {
          if (this.authorized(deviceId)) {
            const existing = this.pending.get(deviceId) ?? [];
            let added = 0;
            for (const entry of recovered) added += entry.bytes;
            this.pending.set(deviceId, [...recovered, ...existing]);
            this.pendingBytes += added;
            this.pendingRecoveryPeers.add(deviceId);
          } else {
            for (const entry of recovered) {
              if (!entry.resend) this.reject(entry.frame, this.unavailableCode(deviceId));
            }
          }
        }
        if (this.pending.has(deviceId)) {
          if (this.dialing.has(deviceId)) {
            void this.dialing.get(deviceId).catch(() => {
              if (!this.closed && !this.peers.has(deviceId) && !this.pending.has(deviceId) && !this.redials.has(deviceId)) {
                this.pendingRecoveryPeers.delete(deviceId);
                this.scheduleRedial(deviceId);
              }
            });
            return;
          }
          void this.dial(deviceId).catch(() => {
            if (!this.closed && !this.peers.has(deviceId) && !this.pending.has(deviceId)) {
              this.pendingRecoveryPeers.delete(deviceId);
              if (!this.redials.has(deviceId)) this.scheduleRedial(deviceId);
            }
          });
        } else {
          this.pendingRecoveryPeers.delete(deviceId);
          this.scheduleRedial(deviceId);
        }
      } else {
        const live = this.peers.get(deviceId);
        if (live) {
          for (const entry of recovered) {
            this.write(live, entry.frame, entry.resend, entry.wireGuard, entry.handoffOnClose);
          }
        } else if (recovered.length > 0) {
          if (this.authorized(deviceId) && (this.roster.get(deviceId)?.online || this.dialing.has(deviceId))) {
            const existing = this.pending.get(deviceId) ?? [];
            let added = 0;
            for (const entry of recovered) added += entry.bytes;
            this.pending.set(deviceId, [...recovered, ...existing]);
            this.pendingBytes += added;
            this.pendingRecoveryPeers.add(deviceId);
            if (!this.dialing.has(deviceId)) {
              void this.dial(deviceId).catch(() => {
                if (!this.pending.has(deviceId)) {
                  this.pendingRecoveryPeers.delete(deviceId);
                  if (!this.redials.has(deviceId)) this.scheduleRedial(deviceId);
                }
              });
            }
          } else {
            for (const entry of recovered) {
              if (!entry.resend) this.reject(entry.frame, this.unavailableCode(deviceId));
            }
          }
        }
      }
    });
    channel2.onClose(() => {
      closed = true;
      this.clearOpenCheck(peer);
      this.trackDrainingChannel(channel2);
      const key2 = this.sessionKeys.get(deviceId), attached = key2 === void 0 ? void 0 : this.sessions.get(key2);
      const replaced = this.peers.get(deviceId) !== void 0 && this.peers.get(deviceId) !== peer;
      if (attached?.peer === peer) attached.session.dispose(replaced ? "SESSION_REPLACED" : "DEVICE_OFFLINE");
      if (this.peers.get(deviceId) !== peer) return;
      this.peers.delete(deviceId);
      this.lan?.syncPeers?.();
      this.initialDialFailures.set(deviceId, INITIAL_ONLINE_DIAL_RETRY_FAILURES);
      this.pendingInitialRetryPeers.delete(deviceId);
      this.presence(deviceId, false);
      this.options.onPathChanged?.(deviceId, null);
      if (performance.now() - peer.since >= REDIAL_MAX_MS) this.redialSteps.delete(deviceId);
      this.scheduleRedial(deviceId);
      this.syncRecoveryCheck();
    });
    if (!retired && !closed) {
      this.peers.set(deviceId, peer);
      this.hadConnectedPeer = true;
      this.clearRecoveryCheck();
      if (previous) {
        previous.channel.close();
        this.trackDrainingChannel(previous.channel);
      }
      const savedPreference = this.peerPathPreferences.get(deviceId);
      if (savedPreference) channel2.setPathPreference?.(savedPreference);
      channel2.onAdopted?.();
    }
    const framesByStream = /* @__PURE__ */ new Map();
    channel2.onData((bytes, streamId = 0) => {
      const current = this.peers.get(deviceId);
      if (!current || !this.authorized(deviceId) || current !== peer && this.deviceForKey(peer.key) !== deviceId) {
        channel2.close();
        return;
      }
      if (bytes.length) this.notePeerReceived(peer);
      let frames = framesByStream.get(streamId);
      if (!frames) {
        if (framesByStream.size >= 16) {
          const oldest = framesByStream.keys().next().value;
          if (oldest !== void 0) framesByStream.delete(oldest);
        }
        frames = new Frames();
        framesByStream.set(streamId, frames);
      }
      try {
        frames.push(bytes, (frame) => {
          if (this.peers.get(deviceId) !== peer && frame.kind === "presence-changed") return;
          this.fromPeer(peer, frame);
        });
      } catch {
        channel2.close();
      }
    });
    if (closed) {
      if (outbound && !this.peers.has(deviceId)) throw new Error("CONNECTION_CLOSED");
      return;
    }
    if (retired) {
      if (!outbound && (trackRedial || this.servingController(previous))) previous.declinedRedialAt ??= now;
      channel2.close();
      return;
    }
    channel2.onDrain?.(() => {
      if (this.peers.get(deviceId) !== peer || !this.drainArmed || this.bufferedAmount > DRAIN_LOW_WATER_BYTES) return;
      this.drainArmed = false;
      this.emit("drain");
    });
    this.pendingRedialAttempts.delete(deviceId);
    this.pendingRecoveryPeers.delete(deviceId);
    this.initialDialFailures.delete(deviceId);
    this.pendingInitialRetryPeers.delete(deviceId);
    this.dialFailures.delete(deviceId);
    this.attachSession(deviceId, peer);
    if (recover) queueMicrotask(() => {
      if (!this.closed && this.peers.get(deviceId) === peer && this.authorized(deviceId) && this.roster.get(deviceId)?.remoteControlEnabled !== false && peer.info?.remoteControlEnabled !== false && (established || confirmed || this.options.shouldProbeControllerOpen?.(deviceId))) recover();
    });
    this.sendPresence(peer);
    for (const item of this.pending.get(deviceId) ?? []) {
      this.pendingBytes -= item.bytes;
      this.write(peer, item.frame, item.resend, item.wireGuard, item.handoffOnClose);
    }
    this.pending.delete(deviceId);
    if (previous && !outbound && (peerRedialed || !previous.outbound || previous.info)) {
      this.reportLostLinkOpen(deviceId, (connection) => connection === previous.connection);
    } else if (!previous) {
      this.reportLostLinkOpen(deviceId, (connection) => connection !== peer.connection);
    }
    const direct = channel2.directAddress?.();
    if (direct) this.options.onDirectAddress?.(deviceId, direct);
    this.options.onPathChanged?.(deviceId, channel2.path?.() ?? null);
    this.lan?.syncPeers?.();
    channel2.onPathChange?.((path) => {
      if (this.peers.get(deviceId) !== peer) return;
      this.lan?.syncPeers?.();
      const updated = channel2.directAddress?.();
      if (updated) this.options.onDirectAddress?.(deviceId, updated);
      this.options.onPathChanged?.(deviceId, path);
    });
  }
  presenceRoute(peer) {
    if (peer.presenceFrames || !this.sessionConfig || !peer.channel.declareSessions || this.sessionScope(peer.deviceId)?.role !== "both") return "frame";
    const key2 = this.sessionKeys.get(peer.deviceId), attached = key2 === void 0 ? void 0 : this.sessions.get(key2);
    if (attached?.peer === peer) return peer.channel.sessionFeatures?.().includes(SESSION_PRESENCE_FEATURE) ? "session" : "frame";
    return "wait";
  }
  sendPresence(peer) {
    const route = this.presenceRoute(peer);
    if (route === "wait") {
      if (peer.presenceWait) return;
      peer.presenceWait = setTimeout(() => {
        peer.presenceWait = void 0;
        if (this.closed || this.peers.get(peer.deviceId) !== peer) return;
        if (this.presenceRoute(peer) === "wait") peer.presenceFrames = true;
        this.sendPresence(peer);
      }, PRESENCE_DECLARATION_WAIT_MS);
      unrefTimer(peer.presenceWait);
      return;
    }
    if (route === "session") {
      try {
        this.sessions.get(this.sessionKeys.get(peer.deviceId)).session.presence(this.info());
      } catch {
      }
      return;
    }
    this.write(peer, { v: PROTOCOL_VERSION, kind: "presence-changed", payload: this.info() });
  }
  peerPresence(peer, value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const reported = value, view = this.roster.get(peer.deviceId);
    peer.info = {
      ...reported,
      deviceName: view?.name ?? reported.deviceName,
      selfName: reported.selfName ?? reported.deviceName,
      deviceId: peer.deviceId,
      online: true,
      lastSeenAt: Date.now()
    };
    this.deliver({ v: PROTOCOL_VERSION, kind: "presence-changed", payload: peer.info });
  }
  write(peer, frame, resend = false, wireGuard, handoffOnClose = false) {
    if (wireGuard && !isWsWireGuardAuthorized(wireGuard)) {
      if (wireGuard.replacement === null) return;
      try {
        frame = JSON.parse(wireGuard.replacement);
      } catch {
        return;
      }
      wireGuard = void 0;
      handoffOnClose = true;
    }
    const d = this.options.client.delegation ? this.ownDelegation : this.delegations.get(peer.deviceId);
    if (this.options.client.delegation && !d) return;
    const encodeFramed = (candidate) => {
      if (d) {
        const projected = scopedFrame(d, candidate, this.options.client.delegation ? "guest" : "host", this.options.client.delegation ? peer.deviceId : this.deviceId);
        if (!projected) return null;
        candidate = projected;
      }
      const encoded = utf8(JSON.stringify(candidate));
      if (encoded.length > MAX_FRAME_BYTES) return null;
      const len = new Uint8Array(4);
      new DataView(len.buffer).setUint32(0, encoded.length, false);
      return concatBytes([len, encoded]);
    };
    if (d) {
      const projected = scopedFrame(d, frame, this.options.client.delegation ? "guest" : "host", this.options.client.delegation ? peer.deviceId : this.deviceId);
      if (!projected) return;
      frame = projected;
    }
    const body = utf8(JSON.stringify(frame));
    if (body.length > MAX_FRAME_BYTES) {
      this.reject(frame, "PAYLOAD_TOO_LARGE");
      return;
    }
    if (this.bufferedAmount + body.length + 4 > MAX_CHANNEL_PENDING_BYTES) {
      if (resend) return;
      if (frame.id) this.sentRequests.delete(frame.id);
      this.reject(frame, "BACKPRESSURE");
      return;
    }
    const prefix = new Uint8Array(4);
    new DataView(prefix.buffer).setUint32(0, body.length, false);
    let channelGuard;
    if (wireGuard) {
      let replacementBytes = null;
      if (wireGuard.replacement !== null) {
        try {
          replacementBytes = encodeFramed(JSON.parse(wireGuard.replacement));
        } catch {
          replacementBytes = null;
        }
      }
      channelGuard = createChannelSendGuard(wireGuard, replacementBytes);
    }
    if (frame.kind === "invoke" && frame.id) this.noteWritten(frame.id);
    try {
      if (channelGuard || resend || handoffOnClose) peer.channel.send(concatBytes([prefix, body]), channelGuard, resend, handoffOnClose);
      else peer.channel.send(concatBytes([prefix, body]));
      if (frame.kind === "link-open") this.noteLinkOpenWrite(frame, peer);
      if (this.bufferedAmount > DRAIN_LOW_WATER_BYTES) this.drainArmed = true;
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("BACKPRESSURE")) throw error;
      if (resend) return;
      if (frame.id) this.sentRequests.delete(frame.id);
      this.reject(frame, "BACKPRESSURE");
    }
  }
  reportLostLinkOpen(deviceId, lost) {
    const last = this.lastLinkOpens.get(deviceId);
    if (!last || last.via === void 0 || !lost(last.via) || !this.sentRequests.has(last.id)) return;
    this.lastLinkOpens.delete(deviceId);
    this.deliver({
      v: PROTOCOL_VERSION,
      kind: "relay-error",
      id: last.id,
      payload: { code: LINK_OPEN_LOST, message: "link-open written to a replaced connection", dst: deviceId }
    });
  }
  servingController(peer) {
    return this.localHello?.remoteControlEnabled === true && peer.info?.remoteControlEnabled === false;
  }
  canReplaceSilentRelay(peer, channel2, now) {
    const id = peer.deviceId;
    if (peer.declinedRedialAt === void 0 || this.options.client.delegation || this.delegations.has(id) || peer.channel.path?.() !== "relay" || channel2.path?.() !== "relay" || !this.authorized(id) || peer.channel.usesSharedRelay?.() === false || channel2.usesSharedRelay?.() === false) return false;
    const last = this.lastLinkOpens.get(id);
    const waiting = last?.via === peer.connection && this.sentRequests.get(last.id)?.peer === id;
    const opening = (waiting || peer.openAnsweredElsewhere) && peer.lastControllerDataAt === void 0 && this.options.shouldProbeControllerOpen?.(id) && peer.info?.remoteControlEnabled !== false && this.roster.get(id)?.remoteControlEnabled !== false;
    if (!opening && !this.servingController(peer)) return false;
    const rtt = this.peerSnapshot(id, "passive")?.rttMs;
    const quietMs = rtt != null && rtt > 0 ? Math.max(REDIAL_FIRST_MS, 4 * rtt) : 2 * REDIAL_FIRST_MS;
    return now - peer.declinedRedialAt >= quietMs;
  }
  controllerQuiet(peer, now) {
    if (peer.lastControllerDataAt === void 0) return false;
    const rtt = this.peerSnapshot(peer.deviceId, "passive")?.rttMs;
    return rtt != null && rtt > 0 && now - peer.lastControllerDataAt >= Math.max(REDIAL_FIRST_MS, 4 * rtt);
  }
  notePeerReceived(peer) {
    if (peer.lastControllerDataAt !== void 0) peer.lastControllerDataAt = performance.now();
    if (peer.openAnsweredElsewhere) peer.openAnsweredElsewhere = false;
    if (peer.relayOffline) peer.relayOffline = false;
    if (peer.declinedRedialAt !== void 0) peer.declinedRedialAt = void 0;
    if (!peer.controllerWait) return;
    peer.controllerWait = void 0;
    this.clearOpenCheck(peer);
  }
  clearOpenCheck(peer) {
    if (!this.openCheck || peer && this.openCheck.peer !== peer) return;
    clearTimeout(this.openCheck.timer);
    this.openCheck = void 0;
  }
  noteLinkOpenWrite(frame, peer) {
    const id = peer.deviceId, last = this.lastLinkOpens.get(id);
    if (!last || last.id !== frame.id || last.via === peer.connection) return;
    last.via = peer.connection;
    peer.openAnsweredElsewhere = false;
    if (!this.options.shouldProbeControllerOpen || !this.uplink || peer.channel.path?.() !== "relay" || peer.channel.usesSharedRelay?.() === false) return;
    peer.controllerWait = { start: performance.now(), generation: this.generation };
    this.checkControllerOpen(id);
  }
  checkControllerOpen(id) {
    const peer = this.peers.get(id), last = this.lastLinkOpens.get(id), uplink = this.uplink;
    const wait = peer?.controllerWait;
    if (!peer || !last || !uplink || !wait || wait.generation !== this.generation || last.via !== peer.connection || !this.options.shouldProbeControllerOpen?.(id) || performance.now() - this.lastControllerProbe < 3e4) return;
    const { start } = wait;
    this.clearOpenCheck();
    const rtt = () => Math.max(this.peerSnapshot(id, "passive")?.rttMs ?? 0, uplink.relayRttMs ?? 0);
    const current = () => peer.controllerWait === wait && !this.closed && this.uplink === uplink && this.peers.get(id) === peer && this.lastLinkOpens.get(id) === last && this.sentRequests.has(last.id) && this.authorized(id) && peer.channel.path?.() === "relay" && peer.channel.usesSharedRelay?.() !== false && this.options.shouldProbeControllerOpen?.(id) === true && performance.now() - start < 15e3;
    const check = () => {
      if (this.openCheck?.peer !== peer) return;
      this.clearOpenCheck();
      if (!current() || performance.now() - this.lastControllerProbe < 3e4) return;
      const remaining = Math.max(4e3, 4 * rtt()) - (performance.now() - start);
      if (remaining > 0) {
        arm(remaining);
        return;
      }
      if (this.transport?.relayRoute?.()?.via === "udp") return;
      uplink.probeRelay?.({
        rttMs: rtt(),
        allowRecovery: () => current() && performance.now() - start >= 4 * rtt() && this.peers.size === 1 && this.sentRequests.size === 1 && !this.pending.size && !this.dialing.size && !this.bufferedAmount && !this.sessionKeys.has(id) && this.transport?.relayRoute?.()?.via !== "udp",
        onResult: (result) => {
          if (result === "started") this.lastControllerProbe = performance.now();
          this.options.onControllerProbe?.(result, Math.round(performance.now() - start));
        }
      });
    };
    const arm = (ms) => {
      if (ms + performance.now() - start >= 15e3) return;
      const timer = setTimeout(check, Math.ceil(ms));
      this.openCheck = { peer, timer };
      unrefTimer(timer);
    };
    arm(Math.max(0, Math.max(4e3, 4 * rtt()) - (performance.now() - start)));
  }
  info() {
    return {
      ...this.localHello,
      deviceId: this.deviceId,
      deviceName: this.localHello?.deviceName ?? "",
      platform: this.localHello?.platform ?? "",
      appVersion: this.localHello?.appVersion ?? "",
      online: true,
      remoteControlEnabled: this.localHello?.remoteControlEnabled ?? false,
      busy: this.localHello?.busy ?? false,
      lastSeenAt: Date.now()
    };
  }
  presence(deviceId, online) {
    if (this.options.client.delegation || this.delegations.has(deviceId) || deviceId.startsWith("guest:")) return;
    if (deviceId === this.deviceId) return;
    const view = this.roster.get(deviceId);
    this.deliver({ v: PROTOCOL_VERSION, kind: "presence-changed", payload: {
      deviceId,
      deviceName: view?.name ?? "",
      selfName: view?.selfName,
      online,
      remoteControlEnabled: online && (view?.remoteControlEnabled ?? false),
      ...online && typeof view?.remoteDesktopEnabled === "boolean" ? { remoteDesktopEnabled: view.remoteDesktopEnabled } : {},
      platform: view?.platform ?? "",
      app: view?.app,
      appVersion: view?.appVersion ?? "",
      busy: online && !!view?.busy,
      lastSeenAt: view?.lastSeenAt ?? Date.now()
    } });
  }
  fromPeer(peer, frame) {
    const d = this.options.client.delegation ? this.ownDelegation : this.delegations.get(peer.deviceId);
    if (this.options.client.delegation && !d) return;
    if (d && frame.kind === "presence-changed") return;
    if (frame.kind === "presence-changed") {
      const reported = frame.payload, view = this.roster.get(peer.deviceId);
      peer.info = {
        ...reported,
        app: reported.app ?? view?.app ?? peer.info?.app,
        deviceName: view?.name ?? reported.deviceName,
        selfName: reported.selfName ?? reported.deviceName,
        deviceId: peer.deviceId,
        online: true,
        lastSeenAt: Date.now()
      };
      this.deliver({ ...frame, payload: peer.info });
      return;
    }
    if (frame.kind === "relay-error") {
      const request = frame.id ? this.sentRequests.get(frame.id) : void 0;
      if (!frame.id || !request || request.peer !== peer.deviceId) return;
      this.sentRequests.delete(frame.id);
      this.deliver({
        ...frame,
        sharedTask: request.sharedTask,
        providerShare: request.providerShare,
        deviceShare: request.deviceShare,
        src: peer.deviceId,
        payload: { ...frame.payload, dst: request.dst }
      });
      return;
    }
    if (d) {
      const projected = scopedFrame(d, frame, this.options.client.delegation ? "host" : "guest", this.options.client.delegation ? peer.deviceId : this.deviceId);
      if (!projected) return;
      if (frame.id && ["invoke-result", "link-accept"].includes(frame.kind)) this.sentRequests.delete(frame.id);
      this.deliver(projected);
      return;
    }
    if (frame.sharedTask !== void 0 || frame.providerShare !== void 0 || frame.deviceShare !== void 0) return;
    if (!ROUTED_KINDS.has(frame.kind) || frame.dst !== this.deviceId) return;
    if (CONTROL_KINDS.has(frame.kind) && !this.localHello?.remoteControlEnabled) {
      this.route({ v: PROTOCOL_VERSION, kind: "relay-error", id: frame.id, dst: peer.deviceId, payload: {
        code: "REMOTE_DISABLED",
        message: "REMOTE_DISABLED",
        dst: this.deviceId
      } });
      return;
    }
    if (this.options.shouldProbeControllerOpen && frame.kind === "link-accept" && frame.id && this.sentRequests.get(frame.id)?.peer === peer.deviceId) {
      const last = this.lastLinkOpens.get(peer.deviceId);
      const current = this.peers.get(peer.deviceId);
      if (last?.id === frame.id && current && last.via === current.connection) {
        if (current === peer) peer.lastControllerDataAt = performance.now();
        else current.openAnsweredElsewhere = true;
      }
    }
    if (frame.id && ["invoke-result", "link-accept"].includes(frame.kind)) this.sentRequests.delete(frame.id);
    this.deliver({ ...frame, src: peer.deviceId });
  }
  deliver(frame) {
    if (this.closed || !this.ready) return;
    if (frame.kind === "presence-changed") {
      const { deviceId, online } = frame.payload;
      this.announcedPresence.set(deviceId, online);
    }
    this.emit("message", { toString: () => JSON.stringify(frame) });
  }
  closeOnIdentityRefusal(reason) {
    this.close(this.identityRefusalCode(reason));
  }
  identityRefusalCode(reason) {
    const handled = this.options.onIdentityRefused?.(reason) === true;
    return reason === "AGENT_NET_CLOSED_4410" && !handled ? 4410 : 1006;
  }
  async confirmRevocation() {
    try {
      await this.options.client.directory?.(AbortSignal.timeout(3e3));
    } catch (error) {
      const code = error?.code;
      if (code === "DEVICE_REVOKED" || code === "PROOF_INVALID" || code === "CERTIFICATE_INVALID" || code === "DEVICE_UNKNOWN") {
        return code;
      }
      return null;
    }
    return null;
  }
  close(code = 1e3) {
    this.closeWithCode(code);
  }
  closeWithCode(code) {
    if (this.closed) return;
    this.closed = true;
    this.generation++;
    this.clearRecoveryCheck();
    clearTimeout(this.openTimer);
    clearTimeout(this.executorExpiry);
    for (const timer of this.drainingChannels.values()) clearTimeout(timer);
    this.notificationAbort.abort();
    this.notifyQueue = [];
    for (const timer of this.redials.values()) clearTimeout(timer);
    this.redials.clear();
    this.clearOpenCheck();
    this.lan?.close();
    this.lan = null;
    this.lanCandidates.clear();
    this.rememberedCandidates.clear();
    this.openingRelay = null;
    this.connectingRelay = null;
    if (this.directoryRefresh) clearInterval(this.directoryRefresh);
    this.directoryRefresh = void 0;
    if (this.reconnect) clearTimeout(this.reconnect);
    this.reconnect = null;
    this.relayConnectAttempts = 0;
    this.lastRelayConnectMs = null;
    this.uplink?.close();
    this.uplink = null;
    clearTimeout(this.switchTimer);
    this.closeRetiredUplinks();
    for (const peer of this.peers.values()) {
      if (peer.presenceWait) clearTimeout(peer.presenceWait);
      peer.channel.close();
    }
    this.peers.clear();
    this.drainingChannels.clear();
    this.pending.clear();
    this.pendingRedialAttempts.clear();
    this.pendingRecoveryPeers.clear();
    this.initialDialFailures.clear();
    this.pendingInitialRetryPeers.clear();
    this.pendingBytes = 0;
    this.sentRequests.clear();
    this.writtenRequests.clear();
    const transportClosed = this.transport?.close() ?? Promise.resolve();
    this.observeShutdown(transportClosed, this.dialing.values());
    void Promise.all([transportClosed.catch(() => void 0), code]).then(([, status]) => this.emit("close", status, ""));
  }
  terminate() {
    this.close(1006);
  }
};

// packages/agent-net/src/pathRouter.ts
var STANDBY_INITIAL_MEASURE_MS = 2e3;
var PATH_RTT_STALE_MS = 12e4;
var AUTO_RELAY_MIN_DELTA_MS = 25;
var AUTO_RELAY_MAX_DELTA_MS = 50;
var AUTO_RELAY_RATIO_MARGIN = 0.25;
var AUTO_DIRECT_RECOVER_DELTA_MS = 15;
var AUTO_SWITCH_COOLDOWN_MS = 3e4;
var AUTO_SWITCH_COOLDOWN_BACKOFF_MS = [3e4, 6e4, 12e4, 3e5];
var AUTO_SWITCH_STREAK_RESET_MS = 6e5;
var PEER_AUTO_RELAY_REEVALUATE_COOLDOWN_MS = 3e4;
var PEER_AUTO_RELAY_STALE_MS = 12e4;
var AUTO_EMERGENCY_RATIO = 2;
var AUTO_EMERGENCY_DELTA_MS = 100;
var AUTO_RELAY_RATIO = 1 + AUTO_RELAY_RATIO_MARGIN;
var PROBES_PER_ROUND = 4;
var REPROBE_BACKOFF_MULTIPLIERS = [1, 2, 4, 6];
var FALLBACK_REPROBE_MS = 1e3;
var FALLBACK_STREAK_RESET_MS = 6e4;
var AUTO_BUSY_BYTES_PER_SEC = 64 * 1024;
var AUTO_BUSY_WINDOW_MS = 5e3;
var ACTIVE_RTT_WINDOW_MS = 3e4;
var STANDBY_RTT_WINDOW_MS = 6e4;
var AUTO_CONFIRM_MS = 5e3;
var RETURN_TO_RELAY_WAITS_MS = [3e4, 6e4, 12e4, 3e5, 6e5];
var RETURN_TO_RELAY_RESET_MS = 12e4;
var RELAY_LEG_STABLE_MS = 3e4;
var DIRECT_STALL_RELAY_HOLD_BACKOFF_MS = [3e4, 6e4, 12e4, 3e5];
var DIRECT_STALL_STREAK_RESET_MS = 3e5;
var RTT_SAMPLE_MIN_GAP_MS = 1e3;
function autoRelaySwitchMarginMs(relayRttMs) {
  return Math.min(
    AUTO_RELAY_MAX_DELTA_MS,
    Math.max(AUTO_RELAY_MIN_DELTA_MS, relayRttMs * AUTO_RELAY_RATIO_MARGIN)
  );
}
function decideAutoPreferRelay(input) {
  const { currentPreferRelay, directRttMs, relayRttMs, msSinceLastSwitch } = input;
  const cooldownMs = input.cooldownMs ?? AUTO_SWITCH_COOLDOWN_MS;
  if (directRttMs === null || relayRttMs === null) return currentPreferRelay;
  if (!currentPreferRelay) {
    const severe2 = directRttMs >= relayRttMs * AUTO_EMERGENCY_RATIO && directRttMs - relayRttMs >= AUTO_EMERGENCY_DELTA_MS;
    if (!severe2 && msSinceLastSwitch < cooldownMs) return false;
    return directRttMs - relayRttMs >= autoRelaySwitchMarginMs(relayRttMs);
  }
  const severe = relayRttMs >= directRttMs * AUTO_EMERGENCY_RATIO && relayRttMs - directRttMs >= AUTO_EMERGENCY_DELTA_MS;
  if (!severe && msSinceLastSwitch < cooldownMs) return true;
  return !(directRttMs <= relayRttMs + AUTO_DIRECT_RECOVER_DELTA_MS);
}
function isPathPreference(value) {
  return value === "auto" || value === "direct" || value === "relay";
}
function parseIPv4(value) {
  const parts = value.trim().split(".");
  if (parts.length !== 4) return null;
  let result = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    result = result << 8n | BigInt(octet);
  }
  return result;
}
function parseIPv6(value) {
  let text = value.trim().toLowerCase();
  if (!text.includes(":")) return null;
  const zone = text.indexOf("%");
  if (zone >= 0) text = text.slice(0, zone);
  if (text.includes(".")) {
    const lastColon = text.lastIndexOf(":");
    if (lastColon < 0) return null;
    const ipv4 = parseIPv4(text.slice(lastColon + 1));
    if (ipv4 === null) return null;
    text = `${text.slice(0, lastColon + 1)}${(ipv4 >> 16n & 0xffffn).toString(16)}:${(ipv4 & 0xffffn).toString(16)}`;
  }
  let groups;
  const double = text.indexOf("::");
  if (double >= 0) {
    if (text.indexOf("::", double + 2) >= 0) return null;
    const head = text.slice(0, double);
    const tail = text.slice(double + 2);
    const headParts = head ? head.split(":") : [];
    const tailParts = tail ? tail.split(":") : [];
    const missing = 8 - headParts.length - tailParts.length;
    if (missing < 0) return null;
    groups = [...headParts, ...Array.from({ length: missing }, () => "0"), ...tailParts];
  } else {
    groups = text.split(":");
  }
  if (groups.length !== 8) return null;
  let result = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    result = result << 16n | BigInt(parseInt(group, 16));
  }
  return result;
}
function parsePrefix(value) {
  const trimmed = value.trim().replace(/^\//, "");
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  return Number(trimmed);
}
function ipv4Mask(prefix) {
  if (!Number.isInteger(prefix) || prefix < 1 || prefix > 32) return null;
  return 0xffffffffn << BigInt(32 - prefix) & 0xffffffffn;
}
function ipv6Mask(prefix) {
  if (!Number.isInteger(prefix) || prefix < 1 || prefix > 128) return null;
  return (1n << 128n) - 1n ^ (1n << BigInt(128 - prefix)) - 1n;
}
function parseSubnetMask(raw, v6) {
  const trimmed = raw.trim();
  if (/^\/?\d{1,3}$/.test(trimmed)) {
    const prefix = Number(trimmed.replace("/", ""));
    return v6 ? ipv6Mask(prefix) : ipv4Mask(prefix);
  }
  const mask = v6 ? parseIPv6(trimmed) : parseIPv4(trimmed);
  return mask === null || mask === 0n ? null : mask;
}
function parseLocalSubnet(item) {
  if (!item || typeof item !== "object" || typeof item.address !== "string" || typeof item.netmask !== "string") return null;
  const interfaceName = typeof item.interfaceName === "string" ? item.interfaceName : "";
  if (interfaceName && isVirtualBridgeInterfaceName(interfaceName)) return null;
  const v6 = item.address.includes(":");
  const address = v6 ? parseIPv6(item.address) : parseIPv4(item.address);
  if (address === null) return null;
  const mask = parseSubnetMask(item.netmask, v6);
  if (mask === null) return null;
  return { address, mask, v6 };
}
function parseRoute(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const slash = trimmed.lastIndexOf("/");
  const addressText = slash >= 0 ? trimmed.slice(0, slash) : trimmed;
  const v6 = addressText.includes(":");
  const address = v6 ? parseIPv6(addressText) : parseIPv4(addressText);
  if (address === null) return null;
  const prefix = slash >= 0 ? parsePrefix(trimmed.slice(slash + 1)) : v6 ? 128 : 32;
  if (prefix === null) return null;
  const mask = v6 ? ipv6Mask(prefix) : ipv4Mask(prefix);
  if (mask === null) return null;
  return { network: address & mask, mask, v6 };
}
function parseLocalNetwork(input) {
  if (!input) return null;
  const rawInterfaces = Array.isArray(input.interfaces) ? input.interfaces : [];
  const rawRoutes = Array.isArray(input.routes) ? input.routes : [];
  const checkRoute = typeof input.hasRoute === "function" ? input.hasRoute : void 0;
  const subnets = rawInterfaces.map(parseLocalSubnet).filter((item) => item !== null);
  const parsedRoutes = rawRoutes.map(parseRoute).filter((item) => item !== null);
  const providedNetworkInfo = rawRoutes.length > 0 || rawInterfaces.some((item) => typeof item === "object" && item !== null && item.netmask !== void 0);
  if (subnets.length === 0 && parsedRoutes.length === 0 && !checkRoute && !providedNetworkInfo) return null;
  return { subnets, routes: parsedRoutes, ...checkRoute ? { checkRoute } : {} };
}
function matchesSubnet(address, subnets) {
  const v6 = address.includes(":");
  const parsed = v6 ? parseIPv6(address) : parseIPv4(address);
  if (parsed === null) return false;
  return subnets.some((subnet) => subnet.v6 === v6 && (parsed & subnet.mask) === (subnet.address & subnet.mask));
}
var IPV4_HOST_MASK = 0xffffffffn;
var IPV6_HOST_MASK = (1n << 128n) - 1n;
var IPV4_CGNAT_NETWORK = 0x64400000n;
var IPV4_CGNAT_MASK = 0xffc00000n;
var IPV6_TAILSCALE_PREFIX = 0xfd7a115ca1e0n;
function isHostMask(mask, v6) {
  return mask === (v6 ? IPV6_HOST_MASK : IPV4_HOST_MASK);
}
function inExplicitVpnSpace(address, v6) {
  return v6 ? address >> 80n === IPV6_TAILSCALE_PREFIX : (address & IPV4_CGNAT_MASK) === IPV4_CGNAT_NETWORK;
}
function matchesVpnInterface(address, subnets) {
  if (!isVpnCandidate(address)) return false;
  const v6 = address.includes(":");
  const parsed = v6 ? parseIPv6(address) : parseIPv4(address);
  if (parsed === null) return false;
  return subnets.some(
    (subnet) => subnet.v6 === v6 && isHostMask(subnet.mask, v6) && inExplicitVpnSpace(subnet.address, v6) && inExplicitVpnSpace(parsed, v6)
  );
}
function hasReachableRoute(address, network) {
  if (matchesSubnet(address, network.subnets)) return true;
  if (matchesVpnInterface(address, network.subnets)) return true;
  if (network.routes.length > 0) {
    const v6 = address.includes(":");
    const parsed = v6 ? parseIPv6(address) : parseIPv4(address);
    if (parsed !== null && network.routes.some((route) => route.v6 === v6 && (parsed & route.mask) === route.network)) return true;
  }
  if (network.checkRoute) {
    try {
      if (network.checkRoute(address) === true) return true;
    } catch {
      return false;
    }
  }
  return false;
}
function prioritizeVpn(candidates, localNetwork) {
  const network = parseLocalNetwork(localNetwork);
  if (!network) return [...candidates].sort((a, b) => Number(isVpnCandidate(b.address)) - Number(isVpnCandidate(a.address)));
  const ranked = candidates.map((candidate, index) => {
    if (isVpnCandidate(candidate.address)) {
      return { candidate, index, tier: hasReachableRoute(candidate.address, network) ? 0 : 3 };
    }
    if (isPrivateCandidateAddress(candidate.address) && hasReachableRoute(candidate.address, network)) {
      return { candidate, index, tier: 1 };
    }
    return { candidate, index, tier: 2 };
  });
  ranked.sort((a, b) => a.tier - b.tier || a.index - b.index);
  return ranked.map((item) => item.candidate);
}
var sameAddress = (a, b) => a !== null && b !== null && a.address === b.address && a.port === b.port;
var candidateKey = (address) => `${address.address}#${address.port}`;
function sameCandidateOrder(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!sameAddress(a[i], b[i])) return false;
  }
  return true;
}
function pickNextCandidates(candidates, probed, limit, initial = []) {
  const targets = [...initial];
  const total = candidates.length;
  if (total === 0 || targets.length >= limit) return targets;
  const selected = new Set(targets.map(candidateKey));
  for (const key2 of selected) probed.add(key2);
  for (const candidate of candidates) {
    if (targets.length >= limit) break;
    const key2 = candidateKey(candidate);
    if (probed.has(key2) || selected.has(key2)) continue;
    selected.add(key2);
    probed.add(key2);
    targets.push(candidate);
  }
  if (targets.length < limit && candidates.some((candidate) => !selected.has(candidateKey(candidate)))) {
    probed.clear();
    for (const candidate of candidates) {
      if (targets.length >= limit) break;
      const key2 = candidateKey(candidate);
      if (selected.has(key2)) continue;
      selected.add(key2);
      probed.add(key2);
      targets.push(candidate);
    }
  }
  return targets;
}
function isPeerRelayVia(value) {
  return value === "udp" || value === "websocket" || value === "webrtc";
}
var PathRouter = class {
  constructor(port, reprobeMs, now = () => performance.now(), random = () => Math.random(), localNetwork) {
    this.port = port;
    this.reprobeMs = reprobeMs;
    this.now = now;
    this.random = random;
    this.localNetwork = localNetwork;
  }
  candidates = [];
  probedCandidates = /* @__PURE__ */ new Set();
  lastDirectAddress = null;
  lastObservedPath = null;
  measuredDirectRttMs = null;
  measuredDirectAt = 0;
  measuredRelayRttMs = null;
  measuredRelayAt = 0;
  localPreference = "auto";
  peerPreference = "auto";
  autoPreferRelay = false;
  peerAutoPreferRelay = false;
  peerAutoPreferRelayAt = Number.NEGATIVE_INFINITY;
  peerReevaluateRequestedAt = Number.NEGATIVE_INFINITY;
  lastPeerReevaluateMeasureAt = Number.NEGATIVE_INFINITY;
  pendingPeerReleaseSince = null;
  lastAutoSwitchAt = Number.NEGATIVE_INFINITY;
  autoSwitchStreak = 0;
  announcedRelayVia = null;
  peerRelayVia = null;
  reprobe = null;
  reprobeStep = 0;
  lastRelayDegradeProbeAt = Number.NEGATIVE_INFINITY;
  running = false;
  reprobing = false;
  fallbackReprobe = null;
  fallbackStreak = 0;
  directSince = Number.NEGATIVE_INFINITY;
  pathChangePending = false;
  standbyMeasure = null;
  initialStandbyTimer = null;
  probeRoundsAttempted = 0;
  directProbeAnswered = false;
  relayReprobeTicks = 0;
  lastReportedBlocker = null;
  samples = { direct: [], relay: [] };
  trafficMark = null;
  busy = false;
  autoDecided = false;
  pendingAutoFlip = null;
  offRelaySince = null;
  onRelaySince = null;
  returnAttempts = 0;
  relayLegChangedAt = Number.NEGATIVE_INFINITY;
  relayUdpStableSince = Number.NEGATIVE_INFINITY;
  lastRelayDegradeAt = Number.NEGATIVE_INFINITY;
  directStallUntil = Number.NEGATIVE_INFINITY;
  directStallStreak = 0;
  lastDirectStallAt = Number.NEGATIVE_INFINITY;
  resolveLocalNetwork(override) {
    if (override !== void 0) return override;
    const source = this.localNetwork;
    if (typeof source === "function") {
      try {
        return source();
      } catch {
        return void 0;
      }
    }
    return source;
  }
  start() {
    this.running = true;
    this.reprobeStep = 0;
    this.scheduleReprobe();
    const standbyMs = this.reprobeMs * 3;
    this.initialStandbyTimer = setTimeout(() => {
      this.initialStandbyTimer = null;
      this.measureStandbyPath();
    }, Math.min(STANDBY_INITIAL_MEASURE_MS, standbyMs));
    this.initialStandbyTimer.unref?.();
    this.standbyMeasure = setInterval(() => this.measureStandbyPath(), standbyMs);
    this.standbyMeasure.unref?.();
  }
  stop() {
    this.running = false;
    if (this.reprobe) clearTimeout(this.reprobe);
    this.reprobe = null;
    if (this.standbyMeasure) clearInterval(this.standbyMeasure);
    this.standbyMeasure = null;
    if (this.initialStandbyTimer) clearTimeout(this.initialStandbyTimer);
    this.initialStandbyTimer = null;
    this.cancelFallbackReprobe();
  }
  observePath(active = this.port.path()) {
    if (active === null || active === this.lastObservedPath) return false;
    const previous = this.lastObservedPath;
    this.lastObservedPath = active;
    this.pathChangePending = true;
    const now = this.now();
    if (active === "direct") {
      this.cancelFallbackReprobe();
      this.directSince = now;
      const addr = this.port.closed() ? null : this.port.directAddress();
      if (addr) this.lastDirectAddress = addr;
    } else if (previous === "direct") {
      this.scheduleFallbackReprobe(now);
    }
    return true;
  }
  scheduleFallbackReprobe(now) {
    if (!this.running || this.reprobing || this.port.closed() || this.effectivePreferRelay() || this.fallbackReprobe) return;
    if (now - this.directSince >= FALLBACK_STREAK_RESET_MS) this.fallbackStreak = 0;
    const delay = Math.min(this.reprobeMs, FALLBACK_REPROBE_MS * 2 ** Math.min(this.fallbackStreak, 16));
    this.fallbackStreak += 1;
    this.fallbackReprobe = setTimeout(() => {
      this.fallbackReprobe = null;
      if (!this.running || this.port.closed() || this.port.path() !== "relay" || this.effectivePreferRelay()) return;
      const targets = this.pickDirectTargets();
      if (targets.length === 0) return;
      const measureFirst = this.localPreference === "auto" && this.port.relayAddress() !== null;
      for (const target of targets) {
        if (measureFirst) this.port.measure(target);
        else this.port.probe(target);
      }
      this.scheduleReprobe();
    }, delay);
    this.fallbackReprobe.unref?.();
  }
  cancelFallbackReprobe() {
    if (this.fallbackReprobe) clearTimeout(this.fallbackReprobe);
    this.fallbackReprobe = null;
  }
  scheduleReprobe() {
    if (!this.running || this.port.closed()) return;
    if (this.reprobe) clearTimeout(this.reprobe);
    const multiplier = REPROBE_BACKOFF_MULTIPLIERS[Math.min(this.reprobeStep, REPROBE_BACKOFF_MULTIPLIERS.length - 1)];
    const baseDelay = this.reprobeMs * multiplier;
    const delay = this.reprobeStep > 0 ? Math.max(1, Math.round(baseDelay * (0.85 + this.random() * 0.3))) : baseDelay;
    this.reprobe = setTimeout(() => {
      this.reprobe = null;
      if (!this.running || this.port.closed()) return;
      this.reprobing = true;
      try {
        const now = this.now();
        if (now >= this.directStallUntil) this.clearDirectStallHold("switch");
        const probedOnDegrade = this.announceRelayVia();
        const autoSwitchedToDirect = this.localPreference === "auto" && this.evaluateAutoRoute(true) && !this.effectivePreferRelay();
        const current = this.port.path();
        this.observePath(current);
        if (current === "direct") {
          this.resetRelayDiagnostics();
          this.reprobeStep = 0;
        } else if (current === "relay" && !this.effectivePreferRelay() && !probedOnDegrade && !autoSwitchedToDirect && this.candidates.length > 0) {
          this.cancelFallbackReprobe();
          this.probeCandidates();
          this.reprobeStep = Math.min(this.reprobeStep + 1, REPROBE_BACKOFF_MULTIPLIERS.length - 1);
        }
        if (current === "relay") {
          this.port.onRelayReprobe?.();
          this.relayReprobeTicks += 1;
          this.maybeReportRelayBlocker();
        }
      } finally {
        this.reprobing = false;
      }
      this.keepOnPreferredRelay();
      this.scheduleReprobe();
    }, delay);
    this.reprobe.unref?.();
  }
  keepOnPreferredRelay() {
    const now = this.now();
    const current = this.port.path();
    if (!this.effectivePreferRelay() || current === null) {
      this.offRelaySince = null;
      this.onRelaySince = null;
      return;
    }
    if (current === "relay") {
      this.offRelaySince = null;
      this.onRelaySince ??= now;
      if (now - this.onRelaySince >= RETURN_TO_RELAY_RESET_MS) this.returnAttempts = 0;
      return;
    }
    this.onRelaySince = null;
    if (this.offRelaySince === null) {
      this.offRelaySince = now;
      return;
    }
    const wait = RETURN_TO_RELAY_WAITS_MS[Math.min(this.returnAttempts, RETURN_TO_RELAY_WAITS_MS.length - 1)];
    const offRelayMs = now - this.offRelaySince;
    if (offRelayMs < wait || now - this.relayLegChangedAt < RELAY_LEG_STABLE_MS) return;
    const relay = this.port.relayAddress();
    if (!relay) return;
    this.returnAttempts += 1;
    this.offRelaySince = now;
    const { directRttMs, relayRttMs } = this.pathMetrics("passive");
    this.port.onRouteEvent?.({ kind: "return-to-relay", attempt: this.returnAttempts, offRelayMs, directRttMs, relayRttMs });
    this.port.probe(relay);
  }
  onRelayDegradedToWebSocket() {
    if (this.port.closed()) return false;
    const now = this.now();
    const stableUdp = this.relayUdpStableSince === Number.NEGATIVE_INFINITY || now - this.relayUdpStableSince >= RELAY_LEG_STABLE_MS;
    const repeatDegrade = now - this.lastRelayDegradeAt < AUTO_SWITCH_STREAK_RESET_MS;
    const recentAutoSwitch = now - this.lastAutoSwitchAt < AUTO_SWITCH_COOLDOWN_MS;
    this.lastRelayDegradeAt = now;
    this.relayUdpStableSince = Number.NEGATIVE_INFINITY;
    this.reprobeStep = 0;
    if (stableUdp && !repeatDegrade && !recentAutoSwitch) {
      this.lastAutoSwitchAt = Number.NEGATIVE_INFINITY;
      this.autoSwitchStreak = 0;
    }
    if (this.running) this.scheduleReprobe();
    if (this.port.path() !== "relay") return false;
    if (now - this.lastRelayDegradeProbeAt < this.reprobeMs) return false;
    if (this.effectivePreferRelay()) {
      this.lastRelayDegradeProbeAt = now;
      this.measureStandbyPath();
      return true;
    }
    if (this.candidates.length === 0) return false;
    this.lastRelayDegradeProbeAt = now;
    this.probeCandidates();
    return true;
  }
  appendCandidates(candidates) {
    if (!candidates.length) return;
    this.candidates.push(...candidates);
  }
  setCandidates(candidates, localNetwork) {
    this.candidates = prioritizeVpn(candidates, this.resolveLocalNetwork(localNetwork));
    this.probedCandidates.clear();
    this.probeRoundsAttempted = 0;
    this.directProbeAnswered = false;
    if (candidates.length > 0 && this.lastReportedBlocker === "no-peer-candidates") {
      this.lastReportedBlocker = null;
    }
    this.reprobeStep = 0;
    if (this.running) this.scheduleReprobe();
    if (this.port.path() !== "direct" && this.lastDirectAddress && !this.candidates.some((c) => sameAddress(c, this.lastDirectAddress))) {
      this.lastDirectAddress = null;
    }
    if (this.effectivePreferRelay()) this.measureStandbyPath();
    else this.probeCandidates();
  }
  onPeerPreference(message) {
    const hasPref = isPathPreference(message.pathPreference);
    const hasAuto = typeof message.autoRelay === "boolean";
    const askReevaluate = message.reevaluateAuto === true;
    if (!hasPref && !hasAuto && !askReevaluate) return;
    const now = this.now();
    if (hasPref) {
      this.peerPreference = message.pathPreference;
      if (this.effectivePreferDirect()) this.clearDirectStallHold("none");
    }
    if (hasAuto) {
      this.peerAutoPreferRelay = message.autoRelay;
      this.peerAutoPreferRelayAt = this.peerAutoPreferRelay ? now : Number.NEGATIVE_INFINITY;
      this.pendingPeerReleaseSince = null;
    }
    if (hasPref || hasAuto) this.applyRoutePreference(true);
    if (askReevaluate && this.localPreference === "auto" && this.autoPreferRelay && now - this.lastPeerReevaluateMeasureAt >= this.reprobeMs) {
      this.lastPeerReevaluateMeasureAt = now;
      this.measureStandbyPath();
    }
  }
  onPeerRelayVia(message) {
    if (!isPeerRelayVia(message.relayVia)) return;
    const previous = this.peerRelayVia;
    this.peerRelayVia = message.relayVia;
    const now = this.now();
    if (previous !== message.relayVia) {
      this.relayLegChangedAt = now;
      if (message.relayVia === "udp") this.relayUdpStableSince = now;
    }
    if (previous === "udp" && message.relayVia === "websocket") this.onRelayDegradedToWebSocket();
  }
  announceRelayVia() {
    if (this.port.closed()) return false;
    const via = this.port.localRelayVia?.() ?? null;
    if (via === null || via === this.announcedRelayVia) return false;
    const previous = this.announcedRelayVia;
    this.announcedRelayVia = via;
    const now = this.now();
    this.relayLegChangedAt = now;
    if (via === "udp") this.relayUdpStableSince = now;
    this.port.writeControl(`${JSON.stringify({ relayVia: via })}
`);
    if (previous === "udp" && via === "websocket") return this.onRelayDegradedToWebSocket();
    return false;
  }
  announcePathPreference(reevaluateAuto = false) {
    if (this.port.closed()) return;
    const payload = reevaluateAuto ? { pathPreference: this.localPreference, autoRelay: this.autoPreferRelay, reevaluateAuto: true } : { pathPreference: this.localPreference, autoRelay: this.autoPreferRelay };
    this.port.writeControl(`${JSON.stringify(payload)}
`);
  }
  effectivePreferRelay() {
    if (this.localPreference !== "auto") return this.localPreference === "relay";
    if (this.peerPreference !== "auto") return this.peerPreference === "relay";
    return this.now() < this.directStallUntil || this.autoPreferRelay || this.peerAutoPreferRelay;
  }
  onDirectStalled() {
    if (this.port.closed() || this.port.path() !== "direct") return false;
    if (this.effectivePreferDirect()) return false;
    const relay = this.port.relayAddress();
    if (!relay) return false;
    const now = this.now();
    if (now - this.lastDirectStallAt >= DIRECT_STALL_STREAK_RESET_MS || now - this.directSince >= DIRECT_STALL_STREAK_RESET_MS) {
      this.directStallStreak = 0;
    }
    const holdMs = DIRECT_STALL_RELAY_HOLD_BACKOFF_MS[Math.min(this.directStallStreak, DIRECT_STALL_RELAY_HOLD_BACKOFF_MS.length - 1)];
    this.directStallStreak = Math.min(this.directStallStreak + 1, DIRECT_STALL_RELAY_HOLD_BACKOFF_MS.length - 1);
    this.lastDirectStallAt = now;
    this.directStallUntil = Math.max(this.directStallUntil, now + holdMs);
    this.cancelFallbackReprobe();
    this.reprobeStep = 0;
    if (this.running) this.scheduleReprobe();
    this.applyRoutePreference(false);
    this.port.probe(relay);
    return true;
  }
  clearDirectStallHold(apply2) {
    if (this.directStallUntil <= Number.NEGATIVE_INFINITY) return false;
    this.directStallUntil = Number.NEGATIVE_INFINITY;
    if (apply2 === "sync") this.applyRoutePreference(false);
    else if (apply2 === "switch") this.applyRoutePreference(true);
    return true;
  }
  effectivePreferDirect() {
    if (this.localPreference !== "auto") return this.localPreference === "direct";
    return this.peerPreference === "direct";
  }
  freshRtt(value, at, now) {
    return value !== null && now - at <= PATH_RTT_STALE_MS ? value : null;
  }
  observeTraffic(now) {
    const bytes = this.port.wireBytes?.() ?? null;
    if (bytes === null || !Number.isFinite(bytes)) {
      this.trafficMark = null;
      this.busy = false;
      return;
    }
    const mark = this.trafficMark;
    if (!mark || bytes < mark.bytes || now < mark.at) {
      this.trafficMark = { at: now, bytes };
      return;
    }
    const elapsed = now - mark.at;
    if (elapsed < AUTO_BUSY_WINDOW_MS) return;
    this.busy = (bytes - mark.bytes) * 1e3 / elapsed >= AUTO_BUSY_BYTES_PER_SEC;
    this.trafficMark = { at: now, bytes };
  }
  recordSample(path, rttMs, now, active, address) {
    const list = this.samples[path];
    const busy = active && this.busy;
    const last = list[list.length - 1];
    const sameTarget = last ? last.address === null ? address === null : sameAddress(last.address, address) : false;
    if (active && last?.active && sameTarget && now - last.at < RTT_SAMPLE_MIN_GAP_MS) {
      last.rttMs = Math.min(last.rttMs, rttMs);
      last.busy ||= busy;
    } else {
      list.push({ at: now, rttMs, active, busy, address });
    }
    while (list.length > 0 && now - list[0].at > STANDBY_RTT_WINDOW_MS) list.shift();
  }
  bestIdleRtt(path, now) {
    let best = null;
    for (const sample of this.samples[path]) {
      if (sample.busy || now - sample.at > (sample.active ? ACTIVE_RTT_WINDOW_MS : STANDBY_RTT_WINDOW_MS)) continue;
      if (path === "direct" && !sameAddress(sample.address, this.lastDirectAddress)) continue;
      if (best === null || sample.rttMs < best) best = sample.rttMs;
    }
    return best;
  }
  decisionRtts() {
    const metrics = this.pathMetrics();
    const now = this.now();
    const active = this.port.path();
    const pick = (path, shown) => this.bestIdleRtt(path, now) ?? (path === active && this.busy ? null : shown);
    const directRttMs = pick("direct", metrics.directRttMs);
    const relayRttMs = pick("relay", metrics.relayRttMs);
    if (!this.busy && metrics.directRttMs !== null && metrics.relayRttMs !== null) {
      const current = decideAutoPreferRelay({
        currentPreferRelay: this.autoPreferRelay,
        directRttMs: metrics.directRttMs,
        relayRttMs: metrics.relayRttMs,
        msSinceLastSwitch: Infinity
      });
      if (current === this.autoPreferRelay) return metrics;
    }
    return { directRttMs, relayRttMs };
  }
  pathMetrics(mode) {
    const now = this.now();
    const active = this.port.path();
    const activeRtt = this.port.activeRttMs();
    if (mode !== "passive") this.observePath(active);
    const pathChanged = mode !== "passive" && active !== null && this.pathChangePending;
    if (pathChanged) this.pathChangePending = false;
    const activeDirectAddress = mode !== "passive" && active === "direct" && !this.port.closed() ? this.port.directAddress() : null;
    if (mode !== "passive" && active !== null) {
      this.observeTraffic(now);
      if (activeRtt !== null) this.recordSample(active, activeRtt, now, true, activeDirectAddress);
    }
    if (active === "direct") {
      if (mode !== "passive") {
        const addr = activeDirectAddress;
        if (addr) this.lastDirectAddress = addr;
        if (activeRtt !== null) {
          this.measuredDirectRttMs = activeRtt;
          this.measuredDirectAt = now;
        }
      }
      const relayRttMs = this.freshRtt(this.measuredRelayRttMs, this.measuredRelayAt, now);
      if (pathChanged && relayRttMs === null) this.measureStandbyPath();
      return {
        directRttMs: activeRtt ?? this.freshRtt(this.measuredDirectRttMs, this.measuredDirectAt, now),
        relayRttMs,
        preference: this.localPreference,
        peerRelayVia: this.peerRelayVia
      };
    }
    if (active === "relay") {
      if (mode !== "passive" && activeRtt !== null) {
        this.measuredRelayRttMs = activeRtt;
        this.measuredRelayAt = now;
      }
      const directRttMs = this.freshRtt(this.measuredDirectRttMs, this.measuredDirectAt, now);
      if (pathChanged && this.effectivePreferRelay() && directRttMs === null) this.measureStandbyPath();
      return {
        directRttMs,
        relayRttMs: activeRtt ?? this.freshRtt(this.measuredRelayRttMs, this.measuredRelayAt, now),
        preference: this.localPreference,
        peerRelayVia: this.peerRelayVia
      };
    }
    return {
      directRttMs: this.freshRtt(this.measuredDirectRttMs, this.measuredDirectAt, now),
      relayRttMs: this.freshRtt(this.measuredRelayRttMs, this.measuredRelayAt, now),
      preference: this.localPreference,
      peerRelayVia: this.peerRelayVia
    };
  }
  setPathPreference(preference) {
    if (this.port.closed()) return;
    this.localPreference = preference;
    this.lastAutoSwitchAt = Number.NEGATIVE_INFINITY;
    this.autoSwitchStreak = 0;
    this.pendingAutoFlip = null;
    this.pendingPeerReleaseSince = null;
    this.returnAttempts = 0;
    this.offRelaySince = null;
    this.directStallStreak = 0;
    this.lastDirectStallAt = Number.NEGATIVE_INFINITY;
    this.lastRelayDegradeAt = Number.NEGATIVE_INFINITY;
    this.clearDirectStallHold("none");
    if (preference !== "auto") {
      this.autoPreferRelay = false;
    } else {
      this.evaluateAutoRoute(false, true);
    }
    this.announcePathPreference();
    this.applyRoutePreference(true);
  }
  rerankCandidates() {
    if (this.port.closed() || this.candidates.length === 0) return;
    const reranked = prioritizeVpn(this.candidates, this.resolveLocalNetwork());
    if (sameCandidateOrder(this.candidates, reranked)) return;
    this.candidates = reranked;
  }
  onLocalNetworkChanged() {
    if (this.port.closed()) return;
    this.lastAutoSwitchAt = Number.NEGATIVE_INFINITY;
    this.autoSwitchStreak = 0;
    this.measuredDirectRttMs = null;
    this.measuredDirectAt = 0;
    this.samples.direct = [];
    this.measuredRelayRttMs = null;
    this.measuredRelayAt = 0;
    this.samples.relay = [];
    this.trafficMark = null;
    this.busy = false;
    this.autoDecided = false;
    this.pendingAutoFlip = null;
    this.pendingPeerReleaseSince = null;
    this.returnAttempts = 0;
    this.offRelaySince = null;
    const keepDirectStallHold = this.port.path() === "direct" && this.now() < this.directStallUntil && this.effectivePreferRelay();
    if (!keepDirectStallHold) {
      this.directStallStreak = 0;
      this.lastDirectStallAt = Number.NEGATIVE_INFINITY;
      this.clearDirectStallHold("sync");
    }
    this.lastRelayDegradeAt = Number.NEGATIVE_INFINITY;
    this.candidates = prioritizeVpn(this.candidates, this.resolveLocalNetwork());
    this.probedCandidates.clear();
    this.resetRelayDiagnostics();
    this.reprobeStep = 0;
    this.cancelFallbackReprobe();
    this.fallbackStreak = 0;
    if (this.running) this.scheduleReprobe();
    if (keepDirectStallHold) {
      const relay = this.port.relayAddress();
      if (relay) this.port.probe(relay);
    } else if (this.port.path() === "relay") {
      if (this.effectivePreferRelay()) this.measureStandbyPath();
      else this.probeCandidates();
    }
  }
  onProbeRtt(address, relay, rttUs) {
    if (this.port.closed()) return;
    const now = this.now();
    const rttMs = Math.max(0.1, rttUs / 1e3);
    this.recordSample(relay ? "relay" : "direct", rttMs, now, false, relay ? null : address);
    if (relay) {
      this.measuredRelayRttMs = rttMs;
      this.measuredRelayAt = now;
    } else {
      this.directProbeAnswered = true;
      const direct = address;
      const existingFresh = this.freshRtt(this.measuredDirectRttMs, this.measuredDirectAt, now);
      const keepExisting = this.lastDirectAddress !== null && !sameAddress(this.lastDirectAddress, direct) && existingFresh !== null && now - this.measuredDirectAt < this.reprobeMs && existingFresh < rttMs;
      if (!keepExisting) {
        this.lastDirectAddress = direct;
        this.measuredDirectRttMs = rttMs;
        this.measuredDirectAt = now;
      }
    }
    const autoChanged = this.evaluateAutoRoute(true);
    if (!autoChanged && !relay && this.port.path() === "relay" && !this.effectivePreferRelay() && this.pendingAutoFlip?.preferRelay !== true) {
      this.port.probe(this.lastDirectAddress ?? address);
    }
  }
  evaluateAutoRoute(applyAndNotify, immediate = false) {
    if (this.localPreference !== "auto") return false;
    const { directRttMs, relayRttMs } = this.decisionRtts();
    const now = this.now();
    const cooldownMs = AUTO_SWITCH_COOLDOWN_BACKOFF_MS[Math.min(this.autoSwitchStreak, AUTO_SWITCH_COOLDOWN_BACKOFF_MS.length - 1)];
    const next = decideAutoPreferRelay({
      currentPreferRelay: this.autoPreferRelay,
      directRttMs,
      relayRttMs,
      msSinceLastSwitch: now - this.lastAutoSwitchAt,
      cooldownMs
    });
    if (next === this.autoPreferRelay) {
      this.pendingAutoFlip = null;
      if (directRttMs !== null && relayRttMs !== null) this.autoDecided = true;
      return this.maybeReevaluatePeerAutoRelay(applyAndNotify, now, directRttMs, relayRttMs);
    }
    this.pendingPeerReleaseSince = null;
    if (this.busy && this.autoDecided && !immediate) {
      this.pendingAutoFlip = null;
      return false;
    }
    if (this.autoDecided && !immediate) {
      const pending = this.pendingAutoFlip;
      if (pending?.preferRelay !== next) {
        this.pendingAutoFlip = { preferRelay: next, since: now };
        return false;
      }
      if (now - pending.since < AUTO_CONFIRM_MS) return false;
    }
    this.pendingAutoFlip = null;
    this.autoDecided = true;
    this.autoPreferRelay = next;
    if (now - this.lastAutoSwitchAt >= AUTO_SWITCH_STREAK_RESET_MS) this.autoSwitchStreak = 0;
    else this.autoSwitchStreak = Math.min(this.autoSwitchStreak + 1, AUTO_SWITCH_COOLDOWN_BACKOFF_MS.length - 1);
    this.lastAutoSwitchAt = now;
    this.port.onRouteEvent?.({ kind: "auto-switch", to: next ? "relay" : "direct", directRttMs, relayRttMs });
    if (applyAndNotify) {
      this.announcePathPreference();
      this.applyRoutePreference(true);
    }
    return true;
  }
  maybeReevaluatePeerAutoRelay(applyAndNotify, now, directRttMs, relayRttMs) {
    if (!applyAndNotify || this.autoPreferRelay || !this.peerAutoPreferRelay || this.peerPreference !== "auto" || this.busy || now < this.directStallUntil || directRttMs === null || relayRttMs === null) {
      this.pendingPeerReleaseSince = null;
      return false;
    }
    const directClearlyFaster = relayRttMs - directRttMs >= autoRelaySwitchMarginMs(directRttMs);
    if (!directClearlyFaster) {
      this.pendingPeerReleaseSince = null;
      return false;
    }
    if (now - this.peerReevaluateRequestedAt >= PEER_AUTO_RELAY_REEVALUATE_COOLDOWN_MS) {
      this.peerReevaluateRequestedAt = now;
      this.announcePathPreference(true);
    }
    if (now - this.peerAutoPreferRelayAt < PEER_AUTO_RELAY_STALE_MS) {
      this.pendingPeerReleaseSince = null;
      return false;
    }
    if (this.pendingPeerReleaseSince === null) {
      this.pendingPeerReleaseSince = now;
      return false;
    }
    if (now - this.pendingPeerReleaseSince < AUTO_CONFIRM_MS) return false;
    this.pendingPeerReleaseSince = null;
    this.peerAutoPreferRelay = false;
    this.peerAutoPreferRelayAt = Number.NEGATIVE_INFINITY;
    this.announcePathPreference(true);
    this.applyRoutePreference(true);
    return true;
  }
  pickDirectTargets() {
    const now = this.now();
    if (this.lastDirectAddress && this.freshRtt(this.measuredDirectRttMs, this.measuredDirectAt, now) === null) {
      this.lastDirectAddress = null;
    }
    const initial = this.lastDirectAddress ? [this.lastDirectAddress] : [];
    return pickNextCandidates(this.candidates, this.probedCandidates, PROBES_PER_ROUND, initial);
  }
  applyRoutePreference(triggerSwitch) {
    if (this.port.closed()) return;
    const preferRelay = this.effectivePreferRelay();
    this.port.setPreferRelay(preferRelay);
    if (!triggerSwitch) return;
    const current = this.port.path();
    if (preferRelay && current === "direct") {
      const relay = this.port.relayAddress();
      if (relay) this.port.probe(relay);
      this.reportRelayBlocker(this.relayPreferenceReason());
    } else if (preferRelay && current === "relay") {
      this.reportRelayBlocker(this.relayPreferenceReason());
    } else if (!preferRelay && current === "relay") {
      for (const target of this.pickDirectTargets()) this.port.probe(target);
    }
  }
  relayPreferenceReason() {
    if (this.localPreference === "relay" || this.localPreference === "auto" && this.peerPreference === "relay") {
      return "manual-prefer-relay";
    }
    return "auto-prefer-relay";
  }
  resetRelayDiagnostics() {
    this.probeRoundsAttempted = 0;
    this.directProbeAnswered = false;
    this.relayReprobeTicks = 0;
    this.lastReportedBlocker = null;
  }
  reportRelayBlocker(reason) {
    if (!this.port.onRelayDiagnostics || this.port.closed() || this.lastReportedBlocker === reason) return;
    this.lastReportedBlocker = reason;
    let peerPublicCandidates = 0;
    let peerLocalCandidates = 0;
    for (const candidate of this.candidates) {
      if (isPrivateCandidateAddress(candidate.address)) peerLocalCandidates += 1;
      else peerPublicCandidates += 1;
    }
    const { directRttMs, relayRttMs } = this.pathMetrics();
    this.port.onRelayDiagnostics({
      reason,
      peerPublicCandidates,
      peerLocalCandidates,
      directRttMs,
      relayRttMs
    });
  }
  maybeReportRelayBlocker() {
    if (!this.port.onRelayDiagnostics || this.port.closed() || this.port.path() !== "relay") return;
    if (this.effectivePreferRelay()) {
      this.reportRelayBlocker(this.relayPreferenceReason());
      return;
    }
    if (this.relayReprobeTicks < 2) return;
    if (this.candidates.length === 0) {
      this.reportRelayBlocker("no-peer-candidates");
    } else if (this.probeRoundsAttempted >= 2 && !this.directProbeAnswered) {
      this.reportRelayBlocker("probes-unanswered");
    }
  }
  measureStandbyPath() {
    if (this.port.closed()) return;
    const current = this.port.path();
    if (current === "direct") {
      const relay = this.port.relayAddress();
      if (relay) this.port.measure(relay);
    } else if (current === "relay" && this.effectivePreferRelay()) {
      for (const target of this.pickDirectTargets()) this.port.measure(target);
    }
  }
  probeCandidates() {
    if (this.port.closed()) return;
    const targets = pickNextCandidates(this.candidates, this.probedCandidates, PROBES_PER_ROUND);
    if (targets.length > 0) this.probeRoundsAttempted += 1;
    const measureFirst = this.localPreference === "auto" && this.port.path() === "relay" && this.port.relayAddress() !== null;
    for (const target of targets) {
      if (measureFirst) this.port.measure(target);
      else this.port.probe(target);
    }
  }
};

// packages/agent-net/src/candidates.ts
var BATCH_SIZE = 16;
var MAX_BATCHES = 8;
function normalizeCandidates(found, publicOnly) {
  const seen = /* @__PURE__ */ new Set();
  const rank = (item) => candidatePriorityRank(item.address, item.interfaceName);
  return found.filter((item) => item.address.length <= 128 && (!publicOnly || !isPrivateCandidateAddress(item.address))).sort((a, b) => rank(a) - rank(b)).filter(({ address, port }) => {
    const key2 = `${address}|${port}`;
    if (seen.has(key2)) return false;
    seen.add(key2);
    return true;
  }).slice(0, BATCH_SIZE * MAX_BATCHES).map(({ address, port }) => ({ address, port }));
}
var CandidateExchange = class {
  pending = [];
  remaining = 0;
  start(candidates) {
    const first = [];
    this.pending = [];
    const privateLimit = Math.max(2, candidates.length - BATCH_SIZE * (MAX_BATCHES - 1));
    let privateV6 = 0;
    for (const candidate of candidates) {
      const ula = candidate.address.includes(":") && isPrivateCandidateAddress(candidate.address);
      const inFirstRound = first.length < PROBES_PER_ROUND;
      if (inFirstRound || first.length < BATCH_SIZE && (!ula || privateV6 < privateLimit)) {
        first.push(candidate);
        if (ula) privateV6++;
      } else if (this.pending.length < BATCH_SIZE * (MAX_BATCHES - 1)) {
        this.pending.push(candidate);
      }
    }
    return first;
  }
  supplement(write) {
    if (this.pending.length) write(JSON.stringify({ additionalCandidates: this.pending.splice(0, BATCH_SIZE) }) + "\n");
  }
  read(message, allowed) {
    const append = !Array.isArray(message.candidates);
    const raw = append ? message.additionalCandidates : message.candidates;
    if (!Array.isArray(raw) || append && !this.remaining) return;
    this.remaining = append ? this.remaining - 1 : MAX_BATCHES - 1;
    const candidates = raw.slice(0, BATCH_SIZE).filter((item) => item && typeof item.address === "string" && item.address.length <= 128 && Number.isInteger(item.port) && item.port > 0 && item.port <= 65535).map(({ address, port }) => ({ address, port })).filter(allowed);
    return { append, candidates };
  }
};

// packages/agent-net-core/wasm/node.mts
import { EventEmitter } from "node:events";
import dgram from "node:dgram";
import { readFileSync } from "node:fs";
import { isIPv4 } from "node:net";
import { performance as performance2 } from "node:perf_hooks";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPublicKey,
  createSecretKey,
  diffieHellman,
  generateKeyPairSync,
  randomFillSync
} from "node:crypto";
var SPKI_PREFIX = Buffer.from("302a300506032b656e032100", "hex");
var PUBLIC_KEY_LEN = 32;
var IO_LEN = 65536;
var ADDR_LEN = 24;
var FINISHED_FLAG = 4294967296;
var STATE_EXISTS = 1;
var STATE_ESTABLISHED = 2;
var STATE_DEAD = 4;
var STATE_UNACKED = 8;
var STATE_PEER_CLOSED = 16;
var TIMER_GRANULARITY_US = process.platform === "win32" ? 16e3 : 1e3;
var INBOUND_CLOCK_US = 2e3;
function wakePlan(delayUs, granularityUs, fine, sinceInboundUs) {
  if (delayUs <= 0) return "now";
  if (delayUs >= granularityUs || !fine()) return Math.max(1, Math.floor((delayUs - granularityUs) / 1e3) + 1);
  return sinceInboundUs >= INBOUND_CLOCK_US ? "poll" : 1;
}
var CLOSE_DRAIN_MS = 250;
var isLinkAddress = (address) => "link" in address;
var PRIORITY_CODE = { interactive: 0, normal: 1, background: 2 };
var PRIORITY_LEVELS = 8;
var DEFAULT_MODULE_URL = new URL("../dist/core.wasm", import.meta.url);
var defaultModule = null;
function loadModule() {
  defaultModule ??= new WebAssembly.Module(readFileSync(process.env.AGENT_NET_WASM ?? DEFAULT_MODULE_URL));
  return defaultModule;
}
function generateIdentity() {
  return generateKeyPairSync("x25519").privateKey;
}
function publicKeyOf(identity) {
  const der = createPublicKey(identity).export({ format: "der", type: "spki" });
  return new Uint8Array(der.subarray(der.length - PUBLIC_KEY_LEN));
}
function publicKeyObject(raw) {
  return createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki" });
}
var scopeNames = [];
function scopeOf(name) {
  if (/^\d+$/.test(name)) return Number(name) >>> 0;
  let index = scopeNames.indexOf(name);
  if (index < 0) index = scopeNames.push(name) - 1;
  return 2147483648 + index >>> 0;
}
function scopeName(id) {
  return id >= 2147483648 ? scopeNames[id - 2147483648] ?? "" : String(id);
}
function parseIPv62(text, out) {
  let head = text;
  let tail = null;
  const last = text.slice(text.lastIndexOf(":") + 1);
  if (last.includes(".")) {
    tail = last.split(".").map(Number);
    head = `${text.slice(0, text.lastIndexOf(":") + 1)}0:0`;
  }
  const split = head.split("::");
  const left = split[0] ? split[0].split(":") : [];
  const right = split.length > 1 && split[1] ? split[1].split(":") : [];
  const groups = split.length > 1 ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right] : left;
  if (groups.length !== 8) throw new Error(`invalid IPv6 address: ${text}`);
  groups.forEach((group, index) => {
    const value = parseInt(group, 16);
    out[index * 2] = value >> 8;
    out[index * 2 + 1] = value & 255;
  });
  if (tail) out.set(tail, 12);
}
var LINK_FAMILY = 76;
function encodeAddress(view, peer, linkCost = 0) {
  view.fill(0);
  if (isLinkAddress(peer)) {
    view[0] = LINK_FAMILY;
    view[1] = linkCost;
    new DataView(view.buffer, view.byteOffset).setUint32(4, peer.link >>> 0, true);
    return;
  }
  const { address, port } = peer;
  view[2] = port & 255;
  view[3] = port >> 8;
  if (isIPv4(address)) {
    view[0] = 4;
    view.set(address.split(".").map(Number), 8);
    return;
  }
  const percent = address.indexOf("%");
  const scope = percent >= 0 ? scopeOf(address.slice(percent + 1)) : 0;
  view[0] = 6;
  new DataView(view.buffer, view.byteOffset).setUint32(4, scope, true);
  parseIPv62(percent >= 0 ? address.slice(0, percent) : address, view.subarray(8, 24));
}
function decodeAddress(view) {
  if (view[0] === LINK_FAMILY) return { link: new DataView(view.buffer, view.byteOffset).getUint32(4, true) };
  const port = view[2] | view[3] << 8;
  if (view[0] === 4) return { address: `${view[8]}.${view[9]}.${view[10]}.${view[11]}`, port };
  const groups = [];
  for (let i = 0; i < 8; i++) groups.push((view[8 + i * 2] << 8 | view[9 + i * 2]).toString(16));
  const scope = new DataView(view.buffer, view.byteOffset).getUint32(4, true);
  return { address: groups.join(":") + (scope ? `%${scopeName(scope)}` : ""), port };
}
var SendStream = class {
  constructor(connection, id) {
    this.connection = connection;
    this.id = id;
  }
  queue = [];
  queued = 0;
  finishing = false;
  finished = false;
  abandoned = false;
  partialRevokeHandler;
  pendingPartialRevoke = null;
  onPartialRevoke(handler) {
    this.partialRevokeHandler = handler;
  }
  /** @internal Invoked by Endpoint.service() outside `Endpoint.call()` to avoid WASM core reentrancy. */
  flushPartialRevoke() {
    const surviving = this.pendingPartialRevoke;
    if (!surviving) return;
    this.pendingPartialRevoke = null;
    this.partialRevokeHandler?.(surviving);
  }
  /** 还没交给核心的字节数。 */
  get pendingBytes() {
    return this.queued;
  }
  /**
   * 交给了核心、还在核心缓冲里的字节：没发出的加上发出了还没确认的。连接关了、核心不提供时为 0。和 {@link pendingBytes} 加起来是
   * 这条流排着的全部。
   */
  get coreBufferedBytes() {
    if (this.connection.closed) return 0;
    return this.connection.endpoint.call((core) => core.conn_stream_buffered ? Math.max(0, core.conn_stream_buffered(this.connection.id, this.id)) : 0);
  }
  /** 写入的数据和结束标记都已交给核心。 */
  get handedOver() {
    return this.queued === 0 && (!this.finishing || this.finished);
  }
  write(data, guard, resend, handoffOnClose) {
    if (this.finishing) throw new Error("stream finished");
    if (guard && !guard.isAuthorized()) {
      if (!guard.replacement || guard.replacement.length === 0) return;
      data = guard.replacement;
      guard = void 0;
      handoffOnClose = true;
    }
    if (data.length === 0) return;
    this.queue.push({
      bytes: data,
      offset: 0,
      ...guard ? { guard } : {},
      ...resend ? { resend: true } : {},
      ...handoffOnClose ? { handoffOnClose: true } : {}
    });
    this.queued += data.length;
    this.connection.endpoint.schedule();
  }
  /**
   * Drains complete sanitized replacement frames still incomplete in this stream's JS queue
   * (`offset < bytes.length`, whether 0 bytes or only a prefix was accepted by the core), plus
   * replacements for any queued guarded frames already revoked when the connection closes.
   */
  takeIncompleteReplacements() {
    if (this.queue.length === 0) return [];
    const handoff = [];
    for (const item of this.queue) {
      if (item.offset >= item.bytes.length) continue;
      if (item.handoffOnClose) {
        handoff.push({ bytes: item.bytes, ...item.resend ? { resend: true } : {}, handoffOnClose: true });
      } else if (item.guard && !item.guard.isAuthorized()) {
        const replacement = item.guard.replacement;
        if (replacement && replacement.length > 0) {
          handoff.push({ bytes: replacement, ...item.resend ? { resend: true } : {}, handoffOnClose: true });
        }
      }
    }
    this.queue.length = 0;
    this.queued = 0;
    return handoff;
  }
  /** 不再写了。之前写入的数据发完后，对端会收到 `end`。默认流不能结束。 */
  finish() {
    this.finishing = true;
    this.connection.endpoint.schedule();
  }
  /**
   * 放弃这条流：排在这里的和核心里还没发出的字节都不再发，流随即结束；已经发出、还没确认的照常送到（见核心的 `abandon_stream`）。
   * 对端看到的是一条提前结束的流，要自己看出内容不全。`finish` 之后也能放弃：结束标记还没发出时，核心里没发的字节照样丢掉。
   * 返回丢掉的字节数；核心没有这个能力（旧版）、已经放弃过、结束标记已经发出、流不在了或连接关了时返回 `null`，这时什么都没改。
   */
  abandon() {
    if (this.connection.closed || this.abandoned) return null;
    const dropped = this.connection.endpoint.call((core) => core.conn_abandon ? core.conn_abandon(this.connection.id, this.id) : -3);
    const local = this.queued;
    if (dropped === -3 || dropped < 0 && local === 0) return null;
    this.abandoned = true;
    this.queue.length = 0;
    this.queued = 0;
    this.finishing = true;
    this.finished = true;
    this.connection.sendStreams.delete(this.id);
    this.connection.endpoint.schedule();
    return Math.max(0, dropped) + local;
  }
  /** 这条流的进展；核心不提供（旧版）、连接关了时是 `null`；写完并全部被确认后是 `null`（流在核心里已经不在了）。 */
  progress() {
    if (this.connection.closed) return null;
    return this.connection.endpoint.call((core, io) => {
      if (!core.conn_stream_progress) return null;
      const count = core.conn_stream_progress(this.connection.id, this.connection.endpoint.now(), this.id);
      if (count < 3) return null;
      const view = io();
      const v = new Float64Array(view.buffer.slice(view.byteOffset, view.byteOffset + count * 8));
      return { ackedBytes: v[0], bufferedBytes: v[1], stalledUs: v[2] };
    });
  }
  /** 调到八档里的第 `level` 档（见 {@link PRIORITY_LEVELS}），下一个分片起生效。核心不支持或流不在了时返回 false。 */
  setLevel(level) {
    if (this.connection.closed || !Number.isInteger(level) || level < 0 || level >= PRIORITY_LEVELS) return false;
    return this.connection.endpoint.call((core) => core.conn_set_level ? core.conn_set_level(this.connection.id, this.id, level) === 1 : false);
  }
  /** @internal 尽量把排队的数据交给核心，返回是否交出了数据。 */
  drain(core, io, now) {
    let moved = false;
    while (this.queue.length > 0) {
      const head = this.queue[0];
      if (head.offset > 0 && head.guard && !head.guard.isAuthorized()) {
        const surviving = [];
        if (head.guard.replacement && head.guard.replacement.length > 0) {
          surviving.push({ bytes: head.guard.replacement, ...head.resend ? { resend: true } : {}, handoffOnClose: true });
        }
        for (let i = 1; i < this.queue.length; i++) {
          const item = this.queue[i];
          if (item.guard && !item.guard.isAuthorized()) {
            if (item.guard.replacement && item.guard.replacement.length > 0) {
              surviving.push({ bytes: item.guard.replacement, ...item.resend ? { resend: true } : {}, handoffOnClose: true });
            }
          } else {
            surviving.push({
              bytes: item.bytes,
              ...item.guard ? { guard: item.guard } : {},
              ...item.resend ? { resend: true } : {},
              ...item.handoffOnClose ? { handoffOnClose: true } : {}
            });
          }
        }
        this.abandoned = true;
        this.queue.length = 0;
        this.queued = 0;
        this.finishing = true;
        this.finished = true;
        this.connection.sendStreams.delete(this.id);
        core.conn_abandon?.(this.connection.id, this.id);
        this.pendingPartialRevoke = surviving;
        return false;
      }
      if (head.offset === 0 && head.guard && !head.guard.isAuthorized()) {
        this.queued -= head.bytes.length;
        if (head.guard.replacement && head.guard.replacement.length > 0) {
          head.bytes = head.guard.replacement;
          head.guard = void 0;
          head.handoffOnClose = true;
          this.queued += head.bytes.length;
        } else {
          this.queue.shift();
          continue;
        }
      }
      const remaining = head.bytes.length - head.offset;
      const chunk = head.bytes.subarray(head.offset, head.offset + Math.min(remaining, IO_LEN));
      io().set(chunk);
      const accepted = core.conn_send(this.connection.id, now, this.id, chunk.length);
      if (accepted <= 0) break;
      moved = true;
      this.queued -= accepted;
      head.offset += accepted;
      if (head.offset >= head.bytes.length) this.queue.shift();
      if (accepted < chunk.length) break;
    }
    if (this.queue.length === 0 && this.finishing && !this.finished) {
      this.finished = core.conn_finish(this.connection.id, this.id) === 1;
    }
    if (this.finished && this.queue.length === 0) this.connection.sendStreams.delete(this.id);
    return moved;
  }
};
var RecvStream = class extends EventEmitter {
  constructor(id) {
    super();
    this.id = id;
  }
};
var Connection = class extends EventEmitter {
  constructor(endpoint3, id, initiator, remotePublicKey) {
    super();
    this.endpoint = endpoint3;
    this.id = id;
    this.initiator = initiator;
    this.remotePublicKey = remotePublicKey;
  }
  established = false;
  closed = false;
  /** @internal */
  sendStreams = /* @__PURE__ */ new Map();
  /** @internal */
  recvStreams = /* @__PURE__ */ new Map();
  defaultStream = null;
  /** 核心认八档优先级（{@link PRIORITY_LEVELS}）、能放弃流、报进展：2026-11-22 以后的核心。 */
  get supportsLevels() {
    return this.endpoint.call((core) => typeof core.conn_open_stream_level === "function");
  }
  /**
   * 开一条发往对端的流。`priority` 是三档的名字，或八档里的第几档（只在 {@link supportsLevels} 时）。流数到了上限、
   * 档不合法或核心不认八档时抛错。
   */
  openStream(priority = "normal") {
    const id = this.endpoint.call((core) => {
      if (typeof priority === "string") return core.conn_open_stream(this.id, PRIORITY_CODE[priority]);
      if (!core.conn_open_stream_level || !Number.isInteger(priority) || priority < 0 || priority >= PRIORITY_LEVELS) return 0;
      return core.conn_open_stream_level(this.id, priority);
    }) >>> 0;
    if (id === 0) throw new Error("cannot open stream");
    const stream = new SendStream(this, id);
    this.sendStreams.set(id, stream);
    return stream;
  }
  /** 写入默认流。 */
  write(data) {
    if (!this.defaultStream) {
      this.defaultStream = new SendStream(this, 0);
      this.sendStreams.set(0, this.defaultStream);
    }
    this.defaultStream.write(data);
  }
  /** 这一端写入的数据和结束标记是否都已交给核心并被对端确认。 */
  get drained() {
    if (this.closed) return true;
    if ([...this.sendStreams.values()].some((stream) => !stream.handedOver)) return false;
    return (this.endpoint.call((core) => core.conn_state(this.id)) & STATE_UNACKED) === 0;
  }
  /** 立即关掉，不再收发。 */
  close() {
    this.endpoint.closeConnection(this, "local");
  }
  /** 等写入的数据都被对端确认再关，最多等 `timeoutMs`。 */
  async closeWhenDrained(timeoutMs = 2e3) {
    const deadline = performance2.now() + timeoutMs;
    while (!this.closed && !this.drained && performance2.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    this.close();
  }
  /** 对端握手时附带的数据，握手完成前没有。 */
  remotePayload() {
    return this.endpoint.call((core, io) => {
      const len = core.conn_remote_payload(this.id);
      return len < 0 ? null : io().slice(0, len);
    });
  }
  /** 数据现在发往的地址。 */
  peerAddress() {
    return this.endpoint.call((core, _io, addr) => core.conn_peer(this.id) === 1 ? decodeAddress(addr()) : null);
  }
  /**
   * 主动验证到 `address` 的路径（打洞时验证对端的候选地址，或者手动退回中继），通过了按代价决定换不换过去。
   * 地址要来自已认证的对端或这一端自己。开始了新一轮验证时返回 `true`。
   */
  probe(address) {
    const started = this.endpoint.call((core, _io, addr) => {
      this.endpoint.encode(addr(), address);
      return core.probe(this.id, this.endpoint.now());
    });
    this.endpoint.schedule();
    return started === 1;
  }
  /** 仅探测到 `address` 的可达性与往返时间（不切数据路径）；结果经 `probe-rtt` 事件通知。 */
  measure(address) {
    const started = this.endpoint.call((core, _io, addr) => {
      if (!core.measure_probe) return 0;
      this.endpoint.encode(addr(), address);
      return core.measure_probe(this.id, this.endpoint.now());
    });
    this.endpoint.schedule();
    return started === 1;
  }
  /** 动态切换这条连接是否优先走中继（不改变当前活动路径，需再 `probe` 目标路径以切换）。 */
  setPreferRelay(prefer) {
    this.endpoint.call((core) => {
      core.conn_set_prefer_relay?.(this.id, prefer ? 1 : 0);
    });
  }
  /** 发送方向的进展；核心不提供（旧版）或连接关了时是 `null`。 */
  sendProgress() {
    if (this.closed) return null;
    return this.endpoint.call((core, io) => {
      if (!core.conn_send_progress) return null;
      const count = core.conn_send_progress(this.id, this.endpoint.now());
      if (count !== PRIORITY_LEVELS + 1) return null;
      const view = io();
      const v = new Float64Array(view.buffer.slice(view.byteOffset, view.byteOffset + count * 8));
      return { queued: Array.from(v.subarray(0, PRIORITY_LEVELS)), stalledUs: v[PRIORITY_LEVELS] };
    });
  }
  stats() {
    return this.endpoint.call((core, io) => {
      const count = core.conn_stats(this.id);
      if (count < 0) return null;
      const view = io();
      const v = new Float64Array(view.buffer.slice(view.byteOffset, view.byteOffset + count * 8));
      return {
        srttUs: v[0],
        minRttUs: v[1],
        bandwidth: v[2],
        packetsSent: v[3],
        packetsReceived: v[4],
        wireBytesSent: v[5],
        wireBytesReceived: v[6],
        retransmittedSegments: v[7],
        handshakeRttUs: v[8],
        unauthenticatedPackets: v[9],
        replayedPackets: v[10],
        pathChallenges: v[11],
        migrations: v[12],
        pathProbes: v[13],
        fallbackProbes: v[14],
        alternatesKept: v[15],
        cookiesReceived: v[16],
        connectionIdRotations: v[17],
        connectionIdExhaustions: v[18],
        connectionIdsRetired: v[19],
        connectionIdPackets: v[20],
        connectionIdRetransmissions: v[21],
        acknowledgedBytes: v[22] ?? 0
      };
    });
  }
};
var Link = class {
  constructor(endpoint3, id, cost, sendDatagram) {
    this.endpoint = endpoint3;
    this.id = id;
    this.cost = cost;
    this.sendDatagram = sendDatagram;
  }
  closed = false;
  get address() {
    return { link: this.id };
  }
  /** 从这个通道收到了一个数据报。 */
  deliver(datagram) {
    if (!this.closed) this.endpoint.receiveLink(this, datagram);
  }
  /** @internal */
  send(datagram) {
    if (!this.closed) this.sendDatagram(datagram);
  }
  /** 不再用这个通道：之后发往它的包都丢掉，连接会自己退回别的路径或者判死。 */
  close() {
    this.closed = true;
  }
};
var Endpoint = class _Endpoint extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    this.publicKey = publicKeyOf(options.identity);
    const instance = new WebAssembly.Instance(options.module ?? loadModule(), { host: this.hostImports() });
    this.core = instance.exports;
    this.ioOffset = this.core.io_ptr();
    this.addrOffset = this.core.addr_ptr();
  }
  core;
  connections = /* @__PURE__ */ new Map();
  epoch = performance2.now();
  ephemerals = /* @__PURE__ */ new Map();
  keys = /* @__PURE__ */ new Map();
  links = /* @__PURE__ */ new Map();
  nextLink = 1;
  nextHandle = 1;
  socket = null;
  /** 交给套接字、还没回调的 UDP 发送数，见 {@link CLOSE_DRAIN_MS}。 */
  pendingSends = 0;
  drained = null;
  timer = null;
  immediate = null;
  /** 最近一次把收到的数据报交给核心的时刻（{@link now} 的微秒数），见 {@link INBOUND_CLOCK_US}。 */
  inboundAtUs = Number.NEGATIVE_INFINITY;
  busy = false;
  broken = null;
  panicMessage = "";
  sendErrors = 0;
  consecutiveSendErrors = 0;
  rebinding = null;
  ioOffset;
  addrOffset;
  publicKey;
  static async create(options) {
    const endpoint3 = new _Endpoint(options);
    endpoint3.start();
    if (options.udp !== false) {
      endpoint3.socket = await endpoint3.createBoundSocket(options.bind?.address ?? "0.0.0.0", options.bind?.port ?? 0);
    }
    return endpoint3;
  }
  /** 当前时间：从建这个端点起的微秒数，单调递增。 */
  now() {
    return Math.floor((performance2.now() - this.epoch) * 1e3);
  }
  /** 本地 UDP 地址。没开 UDP（`udp: false`）时抛错。 */
  address() {
    if (!this.socket) throw new Error("this endpoint has no UDP socket");
    const { address, port } = this.socket.address();
    return { address, port };
  }
  /** 开一条通道，见 {@link Link}。`cost` 越小越优先，UDP 地址是 0，经中继转发一般给 1。 */
  createLink(send, cost = 1) {
    if (!Number.isInteger(cost) || cost < 0 || cost > 255) throw new Error("link cost must be 0-255");
    const link = new Link(this, this.nextLink++, cost, send);
    this.links.set(link.id, link);
    return link;
  }
  /** 从本地 UDP 端口发一个不经核心的数据报，比如查公网地址的请求。没开 UDP 时什么也不做。 */
  sendUdp(to, datagram) {
    const socket = this.socket;
    if (!socket) return;
    const bytes = datagram.byteLength;
    this.pendingSends += 1;
    let settled = false;
    const done = (error) => {
      if (settled) return;
      settled = true;
      if (socket === this.socket && !this.broken) {
        if (error) {
          this.sendErrors += 1;
          this.consecutiveSendErrors += 1;
          this.options.onUdpSendError?.(error, {
            consecutiveErrors: this.consecutiveSendErrors,
            totalErrors: this.sendErrors
          });
        } else {
          this.consecutiveSendErrors = 0;
          if (this.options.udpTraffic) Atomics.add(this.options.udpTraffic, 0, BigInt(bytes));
        }
      }
      this.pendingSends -= 1;
      if (this.pendingSends === 0) this.drained?.();
    };
    try {
      socket.send(datagram, to.port, to.address, done);
    } catch (error) {
      done(error);
    }
  }
  /** 向 `peer` 发起加密连接。握手在后台进行，完成时连接发出 `established`。 */
  connect(remotePublicKey, peer, payload = new Uint8Array()) {
    const prologue = this.prologueBytes();
    const id = this.call((core, io, addr) => {
      const view = io();
      view.set(remotePublicKey.subarray(0, PUBLIC_KEY_LEN));
      view.set(prologue, PUBLIC_KEY_LEN);
      view.set(payload, PUBLIC_KEY_LEN + prologue.length);
      this.encode(addr(), peer);
      return core.connect(this.now(), prologue.length, payload.length);
    }) >>> 0;
    if (id === 0) throw new Error("handshake could not start (payload too large?)");
    const connection = new Connection(this, id, true, new Uint8Array(remotePublicKey));
    this.connections.set(id, connection);
    this.schedule();
    return connection;
  }
  /** 这一端换了网络（换了网卡或重新绑定了端口）：让每条连接马上发包，对端跟过来。 */
  localAddressChanged() {
    this.call((core) => core.local_address_change(this.now()));
    this.schedule();
  }
  /**
   * 换一个本地地址重新绑定底层 UDP 套接字：先绑好新套接字再切换并关闭旧套接字，清零错误计数，
   * 不中断已建立的连接与中转通道（复用同一 Rust 核心实例）。并发调用合并为同一次重绑。`notify` 见 {@link localAddressChanged}。
   */
  async rebind(bind = {}, notify = true) {
    if (this.broken) throw this.broken;
    if (this.options.udp === false) throw new Error("this endpoint has no UDP socket");
    if (this.rebinding) return this.rebinding;
    const run = (async () => {
      let fallbackAddress = this.options.bind?.address ?? "0.0.0.0";
      let currentPort = 0;
      if (this.socket) {
        try {
          const current = this.socket.address();
          if (!bind.address) fallbackAddress = current.address;
          currentPort = current.port;
        } catch {
        }
      }
      const targetAddress = bind.address ?? fallbackAddress;
      const targetPort = bind.port ?? 0;
      const old = this.socket;
      if (old && targetPort > 0 && currentPort === targetPort) {
        this.socket = null;
        await new Promise((resolve) => {
          try {
            old.close(() => resolve());
          } catch {
            resolve();
          }
        });
        if (this.broken) throw this.broken;
      }
      const next = await this.createBoundSocket(targetAddress, targetPort);
      if (this.broken) {
        try {
          next.close();
        } catch {
        }
        throw this.broken;
      }
      const previous = this.socket;
      this.socket = next;
      this.sendErrors = 0;
      this.consecutiveSendErrors = 0;
      if (previous && previous !== next) {
        try {
          previous.close();
        } catch {
        }
      }
      if (notify && !this.broken) this.localAddressChanged();
    })();
    this.rebinding = run;
    try {
      await run;
    } finally {
      if (this.rebinding === run) this.rebinding = null;
    }
  }
  stats() {
    return this.call((core, io) => {
      const count = core.stats();
      const view = io();
      const v = new Float64Array(view.buffer.slice(view.byteOffset, view.byteOffset + count * 8));
      return {
        datagramsReceived: v[0],
        bytesReceived: v[1],
        datagramsSent: v[2],
        bytesSent: v[3],
        unknownDestination: v[4],
        rejectedInitiations: v[5],
        badMac1: v[6],
        cookieReplies: v[7],
        throttledInitiations: v[8],
        sendErrors: this.sendErrors
      };
    });
  }
  /**
   * 关掉端点：各条连接发出关闭包，对端马上知道。返回的 Promise 在套接字真正关掉后完成：
   * 先等关闭包发出去（最多 {@link CLOSE_DRAIN_MS}），线程或进程要在这之后再结束。
   */
  close() {
    if (!this.socket && this.broken) return Promise.resolve();
    return this.stop(null);
  }
  // ---- 内部 ----
  prologueBytes() {
    const { prologue } = this.options;
    return typeof prologue === "string" ? Buffer.from(prologue) : prologue;
  }
  start() {
    const { maxPacketSize = 1400, recovery = "auto", bandwidthShare = "full", accept } = this.options;
    const sendPacketSize = Math.min(this.options.sendPacketSize ?? maxPacketSize, maxPacketSize);
    const recoveryCode = { auto: 0, lean: 1, fast: 2 }[recovery];
    const shareCode = { full: 0, fair: 1 }[bandwidthShare];
    this.call((core, io) => {
      io().set(this.publicKey);
      if (core.init(maxPacketSize, sendPacketSize, recoveryCode, shareCode) !== 0) throw new Error("invalid endpoint options");
      if (!accept) return;
      const prologue = this.prologueBytes();
      const payload = accept.payload ?? new Uint8Array();
      io().set(prologue);
      io().set(payload, prologue.length);
      core.listen(prologue.length, payload.length);
    });
  }
  createBoundSocket(address, port) {
    const socket = dgram.createSocket(address.includes(":") ? "udp6" : "udp4");
    socket.on("message", (message, remote) => this.onMessage(socket, message, remote));
    socket.on("error", () => void 0);
    return new Promise((resolve, reject) => {
      const onBindError = (error) => {
        try {
          socket.close();
        } catch {
        }
        reject(error);
      };
      socket.once("error", onBindError);
      socket.bind(port, address, () => {
        socket.off("error", onBindError);
        if (this.broken) {
          try {
            socket.close();
          } catch {
          }
          reject(this.broken);
          return;
        }
        resolve(socket);
      });
    });
  }
  onMessage(socket, message, remote) {
    if (socket !== this.socket || this.broken || message.length > IO_LEN) return;
    this.consecutiveSendErrors = 0;
    if (this.options.udpTraffic) Atomics.add(this.options.udpTraffic, 1, BigInt(message.byteLength));
    const from = { address: remote.address, port: remote.port };
    if (this.options.intercept?.(message, from)) return;
    this.input(message, from);
  }
  /** @internal 从通道收到的数据报。 */
  receiveLink(link, datagram) {
    if (this.broken || datagram.length > IO_LEN || this.links.get(link.id) !== link) return;
    this.input(datagram, link.address);
  }
  input(datagram, from) {
    this.options.tap?.("in", datagram, from);
    try {
      const now = this.now();
      this.inboundAtUs = now;
      this.call((core, io, addr) => {
        io().set(datagram);
        this.encode(addr(), from);
        core.datagram(now, datagram.length);
      });
    } catch (error) {
      this.fail(error);
      return;
    }
    this.schedule();
  }
  /** @internal 写一个地址给核心，通道带上它的代价。 */
  encode(view, address) {
    encodeAddress(view, address, isLinkAddress(address) ? this.links.get(address.link)?.cost ?? 1 : 0);
  }
  /** @internal 在这一轮事件循环末尾处理一次。 */
  schedule() {
    if (this.immediate || this.broken) return;
    this.immediate = setImmediate(() => {
      this.immediate = null;
      this.pump();
    });
  }
  pump() {
    if (this.broken) return;
    try {
      const now = this.now();
      this.call((core) => core.tick(now));
      for (; ; ) {
        const id = this.call((core) => core.accept()) >>> 0;
        if (id === 0) break;
        const key2 = this.call((core, io) => core.conn_remote_static(id) === PUBLIC_KEY_LEN ? io().slice(0, PUBLIC_KEY_LEN) : null);
        if (!key2) continue;
        const connection = new Connection(this, id, false, key2);
        this.connections.set(id, connection);
        this.emit("connection", connection);
      }
      for (const connection of [...this.connections.values()]) this.service(connection, now);
      this.flush(now);
      this.armTimer();
    } catch (error) {
      this.fail(error);
    }
  }
  service(connection, now) {
    for (let rounds = 0; !connection.closed; rounds++) {
      const state = this.call((core) => core.conn_state(connection.id));
      if ((state & STATE_EXISTS) === 0 || (state & STATE_DEAD) !== 0) {
        this.closeConnection(connection, (state & STATE_PEER_CLOSED) !== 0 ? "peer" : "dead");
        return;
      }
      if (!connection.established && (state & STATE_ESTABLISHED) !== 0) {
        connection.established = true;
        connection.emit("established");
        continue;
      }
      let progressed = false;
      for (; ; ) {
        const event = this.call((core) => core.conn_poll_event(connection.id));
        if (event < 0) break;
        progressed = true;
        if (event >= FINISHED_FLAG) {
          const id = event - FINISHED_FLAG;
          const stream = connection.recvStreams.get(id);
          connection.recvStreams.delete(id);
          stream?.emit("end");
        } else if (!connection.recvStreams.has(event)) {
          const stream = new RecvStream(event);
          connection.recvStreams.set(event, stream);
          connection.emit("stream", stream);
        }
      }
      if (this.core?.conn_poll_probe_rtt) {
        for (; ; ) {
          if (connection.closed) return;
          const sample = this.call((core, _io, addr) => {
            const rttUs = core.conn_poll_probe_rtt(connection.id);
            return rttUs >= 0 ? { address: decodeAddress(addr()), rttUs } : null;
          });
          if (!sample) break;
          progressed = true;
          connection.emit("probe-rtt", sample.address, sample.rttUs);
        }
      }
      for (const id of [0, ...connection.recvStreams.keys()]) {
        for (; ; ) {
          if (connection.closed) return;
          const data = this.call((core, io) => {
            const len = core.conn_recv(connection.id, now, id);
            return len > 0 ? io().slice(0, len) : null;
          });
          if (!data) break;
          progressed = true;
          if (id === 0) connection.emit("data", data);
          else connection.recvStreams.get(id)?.emit("data", data);
        }
      }
      let drained = false;
      for (const stream of [...connection.sendStreams.values()]) {
        if (connection.closed) return;
        if (this.call((core, io) => stream.drain(core, io, now))) drained = true;
        stream.flushPartialRevoke();
      }
      if (drained) {
        progressed = true;
        connection.emit("drain");
      }
      if (!progressed || rounds > 64) return;
    }
  }
  flush(now) {
    for (; ; ) {
      const packet = this.call((core, io, addr) => {
        const len = core.transmit(now);
        return len < 0 ? null : { data: io().slice(0, len), to: decodeAddress(addr()) };
      });
      if (!packet) return;
      this.options.tap?.("out", packet.data, packet.to);
      if (isLinkAddress(packet.to)) this.links.get(packet.to.link)?.send(packet.data);
      else this.sendUdp(packet.to, packet.data);
    }
  }
  /**
   * 短于计时器精度的等待由核心判断等不等得起，计时器准的系统（Linux、macOS，精度 1 毫秒）也一样。原来这些系统一律当作等不起：
   * 两毫秒没有包到达就一轮一轮看时间，按速率发包的整段传输都占满一个核（2026-11-22，Linux、Electron 42、20 Mbit 的 4G 线路：
   * 每 MiB 285–470 毫秒 CPU，Device Link 43–46）。按 1 毫秒的计时器醒来时，核心把这期间攒下的包补发（最多一毫秒的量）。
   */
  needsFineTimer() {
    return this.call((core) => core.fine_timer(TIMER_GRANULARITY_US)) === 1;
  }
  armTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const at = this.call((core) => core.next_wake());
    if (at < 0) return;
    const now = this.now();
    const plan = wakePlan(at - now, TIMER_GRANULARITY_US, () => this.needsFineTimer(), now - this.inboundAtUs);
    if (typeof plan === "number") this.timer = setTimeout(() => this.pump(), plan);
    else this.schedule();
  }
  /** @internal */
  closeConnection(connection, reason) {
    if (connection.closed) return;
    connection.closed = true;
    this.connections.delete(connection.id);
    if (!this.broken) {
      this.call((core) => core.close(connection.id));
      this.schedule();
    }
    connection.emit("close", reason);
  }
  /** @internal 调核心。核心出错（WebAssembly 陷阱）后实例的状态不可信，整个端点关掉。 */
  call(run) {
    if (this.broken) throw this.broken;
    if (this.busy) throw new Error("agent-net endpoint re-entered from a callback");
    this.busy = true;
    try {
      return run(this.core, this.io, this.addr);
    } catch (error) {
      if (error instanceof WebAssembly.RuntimeError) {
        const wrapped = new Error(`agent-net core trapped: ${this.panicMessage || error.message}`);
        this.busy = false;
        this.fail(wrapped);
        throw wrapped;
      }
      throw error;
    } finally {
      this.busy = false;
    }
  }
  io = () => new Uint8Array(this.core.memory.buffer, this.ioOffset, IO_LEN);
  addr = () => new Uint8Array(this.core.memory.buffer, this.addrOffset, ADDR_LEN);
  fail(error) {
    if (this.broken) return;
    const failure2 = error instanceof Error ? error : new Error(String(error));
    void this.stop(failure2);
    if (this.listenerCount("error") > 0) this.emit("error", failure2);
  }
  stop(failure2) {
    if (this.timer) clearTimeout(this.timer);
    if (this.immediate) clearImmediate(this.immediate);
    this.timer = null;
    this.immediate = null;
    for (const connection of [...this.connections.values()]) {
      if (failure2) this.broken ??= failure2;
      this.closeConnection(connection, "endpoint");
    }
    if (!this.broken) this.flush(this.now());
    if (this.immediate) clearImmediate(this.immediate);
    this.immediate = null;
    this.broken ??= failure2 ?? new Error("endpoint closed");
    const socket = this.socket;
    this.socket = null;
    for (const link of this.links.values()) link.close();
    this.links.clear();
    this.keys.clear();
    this.ephemerals.clear();
    if (!socket) return Promise.resolve();
    if (failure2 || this.pendingSends === 0) {
      socket.close();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.drained = null;
        socket.close();
        resolve();
      };
      const timer = setTimeout(finish, CLOSE_DRAIN_MS);
      this.drained = finish;
    });
  }
  hostImports() {
    const memory = () => new Uint8Array(this.core.memory.buffer);
    const bytes = (ptr, len) => new Uint8Array(this.core.memory.buffer, ptr, len);
    const nonceOf = (high, low) => {
      const nonce = Buffer.alloc(12);
      nonce.writeUInt32BE(high >>> 0, 4);
      nonce.writeUInt32BE(low >>> 0, 8);
      return nonce;
    };
    const handle = () => this.nextHandle++;
    const keyOf = (id) => {
      const key2 = this.keys.get(id);
      if (!key2) throw new Error(`unknown key ${id}`);
      return key2;
    };
    return {
      random: (ptr, len) => {
        randomFillSync(bytes(ptr, len));
      },
      panic: (ptr, len) => {
        this.panicMessage = Buffer.from(bytes(ptr, len)).toString("utf8");
      },
      ephemeral_new: (publicOut) => {
        const { privateKey, publicKey } = generateKeyPairSync("x25519");
        const der = publicKey.export({ format: "der", type: "spki" });
        memory().set(der.subarray(der.length - PUBLIC_KEY_LEN), publicOut);
        const id = handle();
        this.ephemerals.set(id, privateKey);
        return id;
      },
      ephemeral_drop: (id) => {
        this.ephemerals.delete(id);
      },
      dh_static: (peer, out) => this.x25519(this.options.identity, bytes(peer, PUBLIC_KEY_LEN), out),
      dh_ephemeral: (id, peer, out) => {
        const secret = this.ephemerals.get(id);
        return secret ? this.x25519(secret, bytes(peer, PUBLIC_KEY_LEN), out) : 0;
      },
      sha256: (ptr, len, out) => {
        memory().set(createHash("sha256").update(bytes(ptr, len)).digest(), out);
      },
      hmac_sha256: (key2, ptr, len, out) => {
        memory().set(createHmac("sha256", bytes(key2, 32)).update(bytes(ptr, len)).digest(), out);
      },
      key_new: (ptr) => {
        const id = handle();
        const raw = Buffer.from(bytes(ptr, 32));
        this.keys.set(id, createSecretKey(raw));
        raw.fill(0);
        return id;
      },
      key_drop: (id) => {
        this.keys.delete(id);
      },
      seal: (id, high, low, ad, adLen, buffer, len, tagOut) => {
        const cipher = createCipheriv("aes-256-gcm", keyOf(id), nonceOf(high, low), { authTagLength: 16 });
        cipher.setAAD(bytes(ad, adLen));
        const sealed = cipher.update(bytes(buffer, len));
        cipher.final();
        memory().set(sealed, buffer);
        memory().set(cipher.getAuthTag(), tagOut);
      },
      open: (id, high, low, ad, adLen, buffer, len, tag) => {
        const decipher = createDecipheriv("aes-256-gcm", keyOf(id), nonceOf(high, low), { authTagLength: 16 });
        decipher.setAAD(bytes(ad, adLen));
        decipher.setAuthTag(bytes(tag, 16));
        const opened = decipher.update(bytes(buffer, len));
        try {
          decipher.final();
        } catch {
          return 0;
        }
        memory().set(opened, buffer);
        return 1;
      },
      admit: (remote, payload, payloadLen, address) => {
        const admit = this.options.accept?.admit;
        if (!admit) return 0;
        try {
          const peer = {
            publicKey: bytes(remote, PUBLIC_KEY_LEN).slice(),
            payload: bytes(payload, payloadLen).slice(),
            from: decodeAddress(bytes(address, ADDR_LEN).slice())
          };
          return admit(peer) ? 1 : 0;
        } catch {
          return 0;
        }
      }
    };
  }
  x25519(privateKey, peer, out) {
    try {
      const shared = diffieHellman({ privateKey, publicKey: publicKeyObject(peer) });
      new Uint8Array(this.core.memory.buffer).set(shared, out);
      return 1;
    } catch {
      return 0;
    }
  }
};

// packages/agent-net/src/transport.ts
import { isIP } from "node:net";
import os2 from "node:os";

// packages/agent-net/src/stun.ts
import { lookup } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { get as httpsGet } from "node:https";
import { isIPv4 as isIPv42 } from "node:net";

// packages/agent-net/src/doh.ts
var MAX_DOH_BODY_BYTES = 16 * 1024;
function isIpv4Literal(address) {
  const parts = address.split(".");
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (part.length === 0 || part.length > 3) return false;
    if (part.length > 1 && part.charCodeAt(0) === 48) return false;
    let value = 0;
    for (let i = 0; i < part.length; i++) {
      const code = part.charCodeAt(i);
      if (code < 48 || code > 57) return false;
      value = value * 10 + (code - 48);
    }
    if (value > 255) return false;
  }
  return true;
}
function isFakeIp(address) {
  if (!isIpv4Literal(address)) return false;
  const first = address.indexOf(".");
  const second = address.indexOf(".", first + 1);
  if (Number(address.slice(0, first)) !== 198) return false;
  const octet = Number(address.slice(first + 1, second));
  return octet === 18 || octet === 19;
}
function splitHostPort(server) {
  if (server.startsWith("[")) {
    const close = server.indexOf("]:");
    if (close > 1) return [server.slice(1, close), Number(server.slice(close + 2))];
    return ["", Number.NaN];
  }
  const index = server.lastIndexOf(":");
  if (index <= 0) return ["", Number.NaN];
  return [server.slice(0, index), Number(server.slice(index + 1))];
}
function parseDohIpv4All(body) {
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [];
  }
  if (parsed.Status !== 0 || !Array.isArray(parsed.Answer)) return [];
  const addresses = [];
  for (const record4 of parsed.Answer) {
    if (!record4 || typeof record4 !== "object") continue;
    const { type, data } = record4;
    if (type === 1 && typeof data === "string" && isIpv4Literal(data) && !isFakeIp(data) && !addresses.includes(data)) {
      addresses.push(data);
    }
  }
  return addresses;
}
function selectRelayServerAddress(current, candidates, preferAlternate = false) {
  if (candidates.length === 0) return null;
  if (current === null || !candidates.includes(current)) return candidates[0] ?? null;
  if (!preferAlternate) return current;
  const ordered = [...new Set(candidates)].sort();
  const idx = ordered.indexOf(current);
  return ordered[(idx + 1) % ordered.length] ?? current;
}

// packages/agent-net/src/stun.ts
var BINDING_REQUEST = 1;
var BINDING_SUCCESS = 257;
var MAGIC_COOKIE = 554869826;
var MAPPED_ADDRESS = 1;
var XOR_MAPPED_ADDRESS = 32;
var DOH_TIMEOUT_MS = 2e3;
var MAX_DOH_BODY_BYTES2 = 16 * 1024;
var DOH_SERVERS = [
  { host: "223.5.5.5", servername: "dns.alidns.com", path: (name) => `/resolve?name=${encodeURIComponent(name)}&type=A` },
  { host: "1.1.1.1", servername: "cloudflare-dns.com", path: (name) => `/dns-query?name=${encodeURIComponent(name)}&type=A`, accept: "application/dns-json" }
];
var inFlightRealLookups = /* @__PURE__ */ new Map();
var inFlightRealAllLookups = /* @__PURE__ */ new Map();
function queryOneDohAll(server, host, timeoutMs) {
  let req = null;
  let timer = null;
  let settled = false;
  let finish;
  const done = (value) => {
    if (settled) return;
    settled = true;
    if (timer) clearTimeout(timer);
    timer = null;
    finish(value);
  };
  const promise = new Promise((resolve) => {
    finish = resolve;
    timer = setTimeout(() => {
      req?.destroy();
      done([]);
    }, timeoutMs);
    timer.unref();
    req = httpsGet({
      host: server.host,
      port: 443,
      servername: server.servername,
      path: server.path(host),
      headers: server.accept ? { accept: server.accept } : void 0,
      agent: false
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        done([]);
        return;
      }
      const chunks = [];
      let total = 0;
      res.on("data", (chunk) => {
        total += chunk.length;
        if (total > MAX_DOH_BODY_BYTES2) {
          res.destroy();
          done([]);
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => done(parseDohIpv4All(Buffer.concat(chunks).toString("utf8"))));
      res.on("error", () => done([]));
    });
    req.on("error", () => done([]));
  });
  return {
    promise,
    cancel: () => {
      req?.destroy();
      done([]);
    }
  };
}
function resolveAllViaDoh(host, timeoutMs = DOH_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const queries = DOH_SERVERS.map((server) => queryOneDohAll(server, host, timeoutMs));
    let remaining = queries.length;
    let settled = false;
    const settle = (value) => {
      if (settled) return;
      settled = true;
      for (const query of queries) query.cancel();
      resolve(value);
    };
    for (const query of queries) {
      void query.promise.then((addresses) => {
        if (addresses.length > 0) {
          settle(addresses);
          return;
        }
        remaining -= 1;
        if (remaining === 0) settle([]);
      });
    }
  });
}
function resolveViaDoh(host, timeoutMs = DOH_TIMEOUT_MS) {
  return resolveAllViaDoh(host, timeoutMs).then((addresses) => addresses[0] ?? null);
}
function resolveRealDeduplicated(host, resolveReal) {
  const existing = inFlightRealLookups.get(host);
  if (existing) return existing;
  const pending = resolveReal(host).catch(() => null).finally(() => {
    if (inFlightRealLookups.get(host) === pending) inFlightRealLookups.delete(host);
  });
  inFlightRealLookups.set(host, pending);
  return pending;
}
function resolveAllRealDeduplicated(host, resolveAllReal) {
  const existing = inFlightRealAllLookups.get(host);
  if (existing) return existing;
  const pending = resolveAllReal(host).then((list) => {
    const unique = [];
    for (const addr of list) {
      if (isIPv42(addr) && !isFakeIp(addr) && !unique.includes(addr)) unique.push(addr);
    }
    return unique;
  }).catch(() => []).finally(() => {
    if (inFlightRealAllLookups.get(host) === pending) inFlightRealAllLookups.delete(host);
  });
  inFlightRealAllLookups.set(host, pending);
  return pending;
}
async function resolveUdpHosts(host, deps = {}) {
  if (isIPv42(host)) return [host];
  const raw = deps.systemLookupAll ? await deps.systemLookupAll(host) : deps.systemLookup ? [await deps.systemLookup(host)] : (await lookup(host, { family: 4, all: true })).map((entry) => entry.address);
  const addresses = [];
  for (const addr of raw) {
    if (isIPv42(addr) && !addresses.includes(addr)) addresses.push(addr);
  }
  if (addresses.length === 0) throw new Error(`NO_UDP_HOST_ADDRESS: ${host}`);
  if (!addresses.every((addr) => isFakeIp(addr))) return addresses.filter((addr) => !isFakeIp(addr));
  if (deps.resolveAllReal) {
    const real2 = await resolveAllRealDeduplicated(host, deps.resolveAllReal);
    return real2.length > 0 ? real2 : addresses;
  }
  if (deps.resolveReal) {
    const real2 = await resolveRealDeduplicated(host, deps.resolveReal);
    return real2 && isIPv42(real2) && !isFakeIp(real2) ? [real2] : addresses;
  }
  const real = await resolveAllRealDeduplicated(host, resolveAllViaDoh);
  return real.length > 0 ? real : addresses;
}
async function resolveUdpHost(host, deps = {}) {
  if (isIPv42(host)) return host;
  const address = deps.systemLookup ? await deps.systemLookup(host) : (await lookup(host, { family: 4 })).address;
  if (!isFakeIp(address)) return address;
  const real = await resolveRealDeduplicated(host, deps.resolveReal ?? resolveViaDoh);
  return real && isIPv42(real) && !isFakeIp(real) ? real : address;
}
var StunClient = class {
  constructor(send, resolveHost = resolveUdpHost) {
    this.send = send;
    this.resolveHost = resolveHost;
  }
  pending = /* @__PURE__ */ new Map();
  closed = false;
  close() {
    this.closed = true;
    for (const item of this.pending.values()) {
      clearTimeout(item.timer);
      item.resolve(null);
    }
    this.pending.clear();
  }
  intercept = (datagram) => {
    const bytes = Buffer.from(datagram.buffer, datagram.byteOffset, datagram.byteLength);
    if (bytes.length < 20 || bytes.readUInt32BE(4) !== MAGIC_COOKIE) return false;
    const id = bytes.subarray(8, 20).toString("hex");
    const pending = this.pending.get(id);
    if (!pending) return false;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    pending.resolve(bytes.readUInt16BE(0) === BINDING_SUCCESS ? parseMapped(bytes) : null);
    return true;
  };
  async query(server, timeoutMs = 1500) {
    const [host, port] = splitHostPort(server);
    const address = await this.resolveHost(host);
    if (this.closed) return null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (this.closed) return null;
      const id = randomBytes(12);
      const request = Buffer.alloc(20);
      request.writeUInt16BE(BINDING_REQUEST, 0);
      request.writeUInt32BE(MAGIC_COOKIE, 4);
      id.copy(request, 8);
      const reply = new Promise((resolve) => {
        const timer = setTimeout(() => {
          this.pending.delete(id.toString("hex"));
          resolve(null);
        }, timeoutMs / 3);
        timer.unref();
        this.pending.set(id.toString("hex"), { resolve, timer });
      });
      try {
        this.send({ address, port }, request);
      } catch {
        const pending = this.pending.get(id.toString("hex"));
        if (pending) {
          clearTimeout(pending.timer);
          this.pending.delete(id.toString("hex"));
          pending.resolve(null);
        }
        return null;
      }
      const mapped = await reply;
      if (mapped) return mapped;
    }
    return null;
  }
};
function parseMapped(message) {
  let offset = 20;
  const end = Math.min(message.length, 20 + message.readUInt16BE(2));
  let plain = null;
  while (offset + 4 <= end) {
    const type = message.readUInt16BE(offset);
    const length = message.readUInt16BE(offset + 2);
    const value = message.subarray(offset + 4, offset + 4 + length);
    if ((type === XOR_MAPPED_ADDRESS || type === MAPPED_ADDRESS) && value.length >= 8 && value[1] === 1) {
      const xor = type === XOR_MAPPED_ADDRESS;
      const port = value.readUInt16BE(2) ^ (xor ? MAGIC_COOKIE >>> 16 : 0);
      const ip = value.readUInt32BE(4) ^ (xor ? MAGIC_COOKIE : 0);
      const address = { address: [ip >>> 24, ip >>> 16 & 255, ip >>> 8 & 255, ip & 255].join("."), port };
      if (xor) return address;
      plain = address;
    }
    offset += 4 + length + (4 - length % 4) % 4;
  }
  return plain;
}

// packages/agent-net/src/portMap.ts
import dgram2 from "node:dgram";
import http from "node:http";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { isIPv4 as isIPv43 } from "node:net";
import os from "node:os";
var NAT_PMP_PORT = 5351;
var NAT_PMP_VERSION = 0;
var NAT_PMP_OP_EXTERNAL_ADDR = 0;
var NAT_PMP_OP_MAP_UDP = 1;
var NAT_PMP_ATTEMPT_TIMEOUT_MS = 350;
var NAT_PMP_ATTEMPTS = 2;
var SSDP_MULTICAST = "239.255.255.250";
var SSDP_PORT = 1900;
var SSDP_TIMEOUT_MS = 800;
var UPNP_HTTP_TIMEOUT_MS = 1200;
var UPNP_MAX_BODY_BYTES = 64 * 1024;
var DEFAULT_LIFETIME_SEC = 3600;
var MIN_RENEW_MS = 500;
var MAX_RENEW_MS = 30 * 6e4;
var INITIAL_RETRY_MS = 15e3;
var MAX_RETRY_MS = 30 * 6e4;
function computePortMapRenewDelayMs(lifetimeSec) {
  const safeLifetimeSec = Number.isFinite(lifetimeSec) && lifetimeSec > 0 ? lifetimeSec : 1;
  return Math.min(MAX_RENEW_MS, Math.max(MIN_RENEW_MS, Math.floor(safeLifetimeSec * 500)));
}
function isPrivateIpv4(address) {
  if (!isIPv43(address)) return false;
  const [a, b] = address.split(".").map(Number);
  return a === 10 || a === 127 || a === 172 && b >= 16 && b < 32 || a === 192 && b === 168 || a === 100 && b >= 64 && b < 128 || a === 169 && b === 254;
}
function isLanGatewayIpv4(address) {
  if (!isIPv43(address)) return false;
  const [a, b] = address.split(".").map(Number);
  return a === 10 || a === 172 && b >= 16 && b < 32 || a === 192 && b === 168 || a === 100 && b >= 64 && b < 128;
}
function buildNatPmpExternalAddressRequest() {
  return Buffer.from([NAT_PMP_VERSION, NAT_PMP_OP_EXTERNAL_ADDR]);
}
function parseNatPmpExternalAddressResponse(packet) {
  if (packet.length < 12) return null;
  if (packet[0] !== NAT_PMP_VERSION || packet[1] !== (128 | NAT_PMP_OP_EXTERNAL_ADDR)) return null;
  if (packet.readUInt16BE(2) !== 0) return null;
  const ip = `${packet[8]}.${packet[9]}.${packet[10]}.${packet[11]}`;
  return isIPv43(ip) && !isPrivateIpv4(ip) && ip !== "0.0.0.0" ? ip : null;
}
function buildNatPmpMapRequest(internalPort, externalPort, lifetimeSec) {
  const buf = Buffer.alloc(12);
  buf[0] = NAT_PMP_VERSION;
  buf[1] = NAT_PMP_OP_MAP_UDP;
  buf.writeUInt16BE(0, 2);
  buf.writeUInt16BE(internalPort, 4);
  buf.writeUInt16BE(externalPort, 6);
  buf.writeUInt32BE(lifetimeSec, 8);
  return buf;
}
function parseNatPmpMapResponse(packet, expectedInternalPort) {
  if (packet.length < 16) return null;
  if (packet[0] !== NAT_PMP_VERSION || packet[1] !== (128 | NAT_PMP_OP_MAP_UDP)) return null;
  if (packet.readUInt16BE(2) !== 0) return null;
  const internalPort = packet.readUInt16BE(8);
  const externalPort = packet.readUInt16BE(10);
  const lifetimeSec = packet.readUInt32BE(12);
  if (internalPort !== expectedInternalPort || externalPort < 1 || externalPort > 65535) return null;
  return { externalPort, lifetimeSec };
}
async function natPmpExchange(gatewayIp, request) {
  return new Promise((resolve) => {
    const socket = dgram2.createSocket("udp4");
    let settled = false;
    let timer = null;
    let attempt = 0;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      timer = null;
      try {
        socket.close();
      } catch {
      }
      resolve(value);
    };
    socket.on("error", () => finish(null));
    socket.on("message", (msg, rinfo) => {
      if (rinfo.address !== gatewayIp || rinfo.port !== NAT_PMP_PORT) return;
      finish(Buffer.from(msg));
    });
    const sendAttempt = () => {
      if (settled) return;
      attempt += 1;
      try {
        socket.send(request, NAT_PMP_PORT, gatewayIp, (err) => {
          if (err) finish(null);
        });
      } catch {
        finish(null);
        return;
      }
      timer = setTimeout(() => {
        if (attempt < NAT_PMP_ATTEMPTS) sendAttempt();
        else finish(null);
      }, NAT_PMP_ATTEMPT_TIMEOUT_MS * attempt);
      timer.unref();
    };
    socket.bind(0, () => sendAttempt());
  });
}
async function defaultTryNatPmp(gatewayIp, internalPort, lifetimeSec) {
  if (!isLanGatewayIpv4(gatewayIp)) return null;
  const addrReply = await natPmpExchange(gatewayIp, buildNatPmpExternalAddressRequest());
  const externalIp = addrReply ? parseNatPmpExternalAddressResponse(addrReply) : null;
  if (!externalIp) return null;
  const mapReply = await natPmpExchange(gatewayIp, buildNatPmpMapRequest(internalPort, internalPort, lifetimeSec));
  const mapped = mapReply ? parseNatPmpMapResponse(mapReply, internalPort) : null;
  if (!mapped || mapped.lifetimeSec <= 0) return null;
  return { address: externalIp, port: mapped.externalPort, lifetimeSec: mapped.lifetimeSec, protocol: "nat-pmp" };
}
async function defaultReleaseNatPmp(gatewayIp, internalPort) {
  if (!isLanGatewayIpv4(gatewayIp)) return;
  await new Promise((resolve) => {
    const socket = dgram2.createSocket("udp4");
    const done = () => {
      try {
        socket.close();
      } catch {
      }
      resolve();
    };
    socket.on("error", done);
    socket.bind(0, () => {
      try {
        socket.send(buildNatPmpMapRequest(internalPort, 0, 0), NAT_PMP_PORT, gatewayIp, done);
      } catch {
        done();
      }
    });
  });
}
var UPNP_SERVICE_TYPES = [
  "urn:schemas-upnp-org:service:WANIPConnection:2",
  "urn:schemas-upnp-org:service:WANIPConnection:1",
  "urn:schemas-upnp-org:service:WANPPPConnection:1"
];
function parseSsdpLocation(response, expectedGatewayIp) {
  if (!isLanGatewayIpv4(expectedGatewayIp)) return null;
  const match = response.match(/^location\s*:\s*(\S+)/im);
  if (!match) return null;
  try {
    const parsed = new URL(match[1].trim());
    if (parsed.protocol !== "http:" || parsed.username || parsed.password || parsed.hostname !== expectedGatewayIp) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
function parseUpnpControlEndpoint(xml, locationUrl) {
  let base;
  try {
    base = new URL(locationUrl);
  } catch {
    return null;
  }
  if (base.protocol !== "http:" || base.username || base.password || !isLanGatewayIpv4(base.hostname)) return null;
  const serviceBlocks = xml.match(/<service\b[^>]*>[\s\S]*?<\/service>/gi) ?? [];
  for (const preferred of UPNP_SERVICE_TYPES) {
    for (const block of serviceBlocks) {
      const typeMatch = block.match(/<serviceType>([^<]+)<\/serviceType>/i);
      if (!typeMatch || typeMatch[1].trim() !== preferred) continue;
      const urlMatch = block.match(/<controlURL>([^<]+)<\/controlURL>/i);
      if (!urlMatch) continue;
      try {
        const resolved = new URL(urlMatch[1].trim(), base);
        if (resolved.protocol !== "http:" || resolved.username || resolved.password || resolved.host !== base.host) continue;
        return { controlUrl: resolved.toString(), serviceType: preferred };
      } catch {
        continue;
      }
    }
  }
  return null;
}
function parseUpnpExternalIp(xml) {
  const match = xml.match(/<NewExternalIPAddress>([^<]+)<\/NewExternalIPAddress>/i);
  const ip = match?.[1]?.trim() ?? "";
  return isIPv43(ip) && !isPrivateIpv4(ip) && ip !== "0.0.0.0" ? ip : null;
}
async function discoverUpnpLocation(gatewayIp) {
  if (!isLanGatewayIpv4(gatewayIp)) return null;
  return new Promise((resolve) => {
    const socket = dgram2.createSocket("udp4");
    let settled = false;
    let timer = null;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      timer = null;
      try {
        socket.close();
      } catch {
      }
      resolve(value);
    };
    socket.on("error", () => finish(null));
    socket.on("message", (msg, rinfo) => {
      if (rinfo.address !== gatewayIp) return;
      const location = parseSsdpLocation(msg.toString("utf8"), gatewayIp);
      if (location) finish(location);
    });
    socket.bind(0, () => {
      const probes = [
        "urn:schemas-upnp-org:device:InternetGatewayDevice:1",
        "urn:schemas-upnp-org:device:InternetGatewayDevice:2"
      ];
      for (const st of probes) {
        const payload = Buffer.from(
          `M-SEARCH * HTTP/1.1\r
HOST: ${SSDP_MULTICAST}:${SSDP_PORT}\r
MAN: "ssdp:discover"\r
MX: 1\r
ST: ${st}\r
\r
`,
          "utf8"
        );
        try {
          socket.send(payload, SSDP_PORT, SSDP_MULTICAST);
        } catch {
        }
        try {
          socket.send(payload, SSDP_PORT, gatewayIp);
        } catch {
        }
      }
      timer = setTimeout(() => finish(null), SSDP_TIMEOUT_MS);
      timer.unref();
    });
  });
}
function httpRequest(url, options) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      resolve(null);
      return;
    }
    if (parsed.protocol !== "http:" || parsed.username || parsed.password || !isLanGatewayIpv4(parsed.hostname) || parsed.hostname !== options.expectedHost) {
      resolve(null);
      return;
    }
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const req = http.request({
      hostname: parsed.hostname,
      port: parsed.port || 80,
      path: `${parsed.pathname}${parsed.search}`,
      method: options.method,
      headers: options.headers,
      agent: false
    }, (res) => {
      const chunks = [];
      let total = 0;
      res.on("data", (chunk) => {
        total += chunk.length;
        if (total > UPNP_MAX_BODY_BYTES) {
          res.destroy();
          finish(null);
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => finish({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", () => finish(null));
    });
    const timer = setTimeout(() => {
      req.destroy();
      finish(null);
    }, options.timeoutMs ?? UPNP_HTTP_TIMEOUT_MS);
    timer.unref();
    req.on("error", () => finish(null));
    if (options.body) req.write(options.body);
    req.end();
  });
}
function soapCall(controlUrl, serviceType, action, innerXml, expectedHost, timeoutMs = UPNP_HTTP_TIMEOUT_MS) {
  const body = `<?xml version="1.0"?>\r
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${serviceType}">${innerXml}</u:${action}></s:Body></s:Envelope>`;
  return httpRequest(controlUrl, {
    method: "POST",
    expectedHost,
    headers: {
      "Content-Type": 'text/xml; charset="utf-8"',
      "Content-Length": String(Buffer.byteLength(body)),
      SOAPACTION: `"${serviceType}#${action}"`
    },
    body,
    timeoutMs
  });
}
async function defaultTryUpnp(gateway, internalPort, lifetimeSec) {
  if (!isLanGatewayIpv4(gateway.gatewayIp) || !isLanGatewayIpv4(gateway.localIp)) return null;
  const location = await discoverUpnpLocation(gateway.gatewayIp);
  if (!location) return null;
  const desc = await httpRequest(location, { method: "GET", expectedHost: gateway.gatewayIp });
  if (!desc || desc.status !== 200) return null;
  const endpoint3 = parseUpnpControlEndpoint(desc.body, location);
  if (!endpoint3) return null;
  const extRes = await soapCall(endpoint3.controlUrl, endpoint3.serviceType, "GetExternalIPAddress", "", gateway.gatewayIp);
  const externalIp = extRes && extRes.status === 200 ? parseUpnpExternalIp(extRes.body) : null;
  if (!externalIp) return null;
  const addBody = `<NewRemoteHost></NewRemoteHost><NewExternalPort>${internalPort}</NewExternalPort><NewProtocol>UDP</NewProtocol><NewInternalPort>${internalPort}</NewInternalPort><NewInternalClient>${gateway.localIp}</NewInternalClient><NewEnabled>1</NewEnabled><NewPortMappingDescription>Cindy Agent-Net</NewPortMappingDescription><NewLeaseDuration>${lifetimeSec}</NewLeaseDuration>`;
  const addRes = await soapCall(endpoint3.controlUrl, endpoint3.serviceType, "AddPortMapping", addBody, gateway.gatewayIp);
  if (!addRes || addRes.status !== 200) return null;
  const result = { address: externalIp, port: internalPort, lifetimeSec, protocol: "upnp" };
  return {
    result,
    release: async () => {
      const delBody = `<NewRemoteHost></NewRemoteHost><NewExternalPort>${internalPort}</NewExternalPort><NewProtocol>UDP</NewProtocol>`;
      await soapCall(endpoint3.controlUrl, endpoint3.serviceType, "DeletePortMapping", delBody, gateway.gatewayIp, 500).catch(() => void 0);
    }
  };
}
function execText(file, args, timeoutMs = 1e3) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 }, (err, stdout) => {
      resolve(err ? null : String(stdout));
    });
  });
}
function localIpv4ForInterface(ifname) {
  const ifaces = os.networkInterfaces();
  if (ifname && ifaces[ifname]) {
    for (const entry of ifaces[ifname] ?? []) {
      if (entry.family === "IPv4" && !entry.internal && isLanGatewayIpv4(entry.address)) return entry.address;
    }
  }
  for (const entries of Object.values(ifaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal && isLanGatewayIpv4(entry.address)) return entry.address;
    }
  }
  return null;
}
function parseDarwinRouteOutput(output) {
  const gw = output.match(/^\s*gateway:\s*(\d+\.\d+\.\d+\.\d+)\s*$/m)?.[1];
  if (!gw || !isLanGatewayIpv4(gw)) return null;
  const iface = output.match(/^\s*interface:\s*(\S+)\s*$/m)?.[1];
  return { gatewayIp: gw, interfaceName: iface };
}
function parseLinuxProcRoute(content) {
  for (const line of content.split("\n").slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 3 || cols[1] !== "00000000") continue;
    const hex2 = cols[2];
    if (!/^[0-9a-fA-F]{8}$/.test(hex2)) continue;
    const num = parseInt(hex2, 16);
    const gw = `${num & 255}.${num >>> 8 & 255}.${num >>> 16 & 255}.${num >>> 24 & 255}`;
    if (isLanGatewayIpv4(gw)) return { gatewayIp: gw, interfaceName: cols[0] };
  }
  return null;
}
async function defaultDiscoverGateway() {
  if (process.platform === "darwin") {
    const out = await execText("/sbin/route", ["-n", "get", "default"]);
    const parsed = out ? parseDarwinRouteOutput(out) : null;
    if (!parsed) return null;
    const localIp = localIpv4ForInterface(parsed.interfaceName);
    return localIp ? { gatewayIp: parsed.gatewayIp, localIp } : null;
  }
  if (process.platform === "linux") {
    const content = await readFile("/proc/net/route", "utf8").catch(() => null);
    const parsed = content ? parseLinuxProcRoute(content) : null;
    if (!parsed) return null;
    const localIp = localIpv4ForInterface(parsed.interfaceName);
    return localIp ? { gatewayIp: parsed.gatewayIp, localIp } : null;
  }
  if (process.platform === "win32") {
    const out = await execText("route", ["print", "0.0.0.0"]);
    const match = out?.match(/^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+\.\d+\.\d+\.\d+)/m);
    if (!match || !isLanGatewayIpv4(match[1]) || !isLanGatewayIpv4(match[2])) return null;
    return { gatewayIp: match[1], localIp: match[2] };
  }
  return null;
}
function sameGateway(a, b) {
  return a.gatewayIp === b.gatewayIp && a.localIp === b.localIp;
}
function createPortMapSession(onMapped, deps = {}) {
  const discover = deps.discoverGateway ?? defaultDiscoverGateway;
  const tryNatPmp = deps.tryNatPmp ?? defaultTryNatPmp;
  const releaseNatPmp = deps.releaseNatPmp ?? defaultReleaseNatPmp;
  const tryUpnp = deps.tryUpnp ?? defaultTryUpnp;
  let closed = false;
  let desiredPort = null;
  let dirty = false;
  let renewTimer = null;
  let active = null;
  let consecutiveFailures = 0;
  let loop = null;
  const clearTimer = () => {
    if (renewTimer) clearTimeout(renewTimer);
    renewTimer = null;
  };
  const emit = (next) => {
    try {
      onMapped(next);
    } catch {
    }
  };
  const scheduleWake = (delayMs) => {
    clearTimer();
    if (closed) return;
    renewTimer = setTimeout(() => {
      renewTimer = null;
      if (closed || desiredPort === null) return;
      dirty = true;
      ensureLoop();
    }, Math.max(MIN_RENEW_MS, delayMs));
    renewTimer.unref();
  };
  const scheduleFailureRetry = () => {
    const nowMs = Date.now();
    if (active) {
      if (nowMs < active.expiresAtMs) {
        const remainingMs = active.expiresAtMs - nowMs;
        const retryMs = remainingMs <= MIN_RENEW_MS * 2 ? Math.max(MIN_RENEW_MS, remainingMs) : Math.min(INITIAL_RETRY_MS, Math.max(MIN_RENEW_MS, Math.floor(remainingMs / 2)));
        scheduleWake(retryMs);
        return;
      }
      const expired = active;
      active = null;
      emit(null);
      void expired.release().catch(() => void 0);
    }
    consecutiveFailures += 1;
    const backoffMs = Math.min(MAX_RETRY_MS, INITIAL_RETRY_MS * 2 ** Math.min(consecutiveFailures - 1, 10));
    scheduleWake(backoffMs);
  };
  const releaseDetached = async (prev, currentGateway) => {
    if (currentGateway && prev.gatewayIp === currentGateway.gatewayIp) {
      await prev.release().catch(() => void 0);
    } else {
      void prev.release().catch(() => void 0);
    }
  };
  const runLoop = async () => {
    let uncommitted = null;
    try {
      while (!closed && dirty) {
        dirty = false;
        const targetPort = desiredPort;
        if (targetPort === null || targetPort < 1 || targetPort > 65535) {
          if (uncommitted) {
            const orphan = uncommitted;
            uncommitted = null;
            await orphan.release().catch(() => void 0);
          }
          if (active) {
            const prev2 = active;
            active = null;
            emit(null);
            await prev2.release().catch(() => void 0);
          }
          clearTimer();
          continue;
        }
        if (active && active.internalPort !== targetPort) {
          const prev2 = active;
          active = null;
          emit(null);
          await prev2.release().catch(() => void 0);
          if (closed) break;
        }
        if (uncommitted && uncommitted.internalPort !== targetPort) {
          const orphan = uncommitted;
          uncommitted = null;
          await orphan.release().catch(() => void 0);
          if (closed) break;
        }
        const gateway = await discover().catch(() => null);
        if (closed) break;
        if (dirty) continue;
        if (uncommitted && (!gateway || !sameGateway(uncommitted, gateway))) {
          const orphan = uncommitted;
          uncommitted = null;
          await releaseDetached(orphan, gateway);
          if (closed) break;
        }
        if (active && (!gateway || !sameGateway(active, gateway))) {
          const prev2 = active;
          active = null;
          emit(null);
          await releaseDetached(prev2, gateway);
          if (closed) break;
        }
        if (!gateway) {
          scheduleFailureRetry();
          continue;
        }
        let next = null;
        if (uncommitted && sameGateway(uncommitted, gateway) && uncommitted.internalPort === targetPort) {
          next = uncommitted;
          uncommitted = null;
        } else {
          const pmp = await tryNatPmp(gateway.gatewayIp, targetPort, DEFAULT_LIFETIME_SEC).catch(() => null);
          if (closed) {
            if (pmp) void releaseNatPmp(gateway.gatewayIp, targetPort).catch(() => void 0);
            break;
          }
          if (pmp) {
            next = {
              result: pmp,
              gatewayIp: gateway.gatewayIp,
              localIp: gateway.localIp,
              internalPort: targetPort,
              expiresAtMs: Date.now() + pmp.lifetimeSec * 1e3,
              release: () => releaseNatPmp(gateway.gatewayIp, targetPort)
            };
          } else {
            if (dirty) continue;
            const upnp = await tryUpnp(gateway, targetPort, DEFAULT_LIFETIME_SEC).catch(() => null);
            if (closed) {
              if (upnp) void upnp.release().catch(() => void 0);
              break;
            }
            if (upnp) {
              next = {
                result: upnp.result,
                gatewayIp: gateway.gatewayIp,
                localIp: gateway.localIp,
                internalPort: targetPort,
                expiresAtMs: Date.now() + upnp.result.lifetimeSec * 1e3,
                release: upnp.release
              };
            }
          }
        }
        if (dirty) {
          if (next) {
            if (desiredPort !== targetPort) {
              await next.release().catch(() => void 0);
            } else {
              uncommitted = next;
            }
          }
          continue;
        }
        if (!next) {
          scheduleFailureRetry();
          continue;
        }
        consecutiveFailures = 0;
        const prev = active;
        const changed = !prev || prev.result.address !== next.result.address || prev.result.port !== next.result.port || prev.result.protocol !== next.result.protocol;
        if (prev && prev.result.protocol === "upnp" && next.result.protocol === "upnp" && prev.result.port !== next.result.port) {
          void prev.release().catch(() => void 0);
        }
        active = next;
        if (changed) emit(next.result);
        scheduleWake(computePortMapRenewDelayMs(next.result.lifetimeSec));
      }
    } finally {
      if (uncommitted) {
        const orphan = uncommitted;
        uncommitted = null;
        void orphan.release().catch(() => void 0);
      }
    }
  };
  const ensureLoop = () => {
    if (closed || loop) return;
    loop = runLoop().finally(() => {
      loop = null;
      if (!closed && dirty) ensureLoop();
    });
  };
  return {
    refresh(internalPort) {
      if (closed) return;
      clearTimer();
      desiredPort = internalPort;
      consecutiveFailures = 0;
      dirty = true;
      ensureLoop();
    },
    current() {
      return active?.result ?? null;
    },
    async close() {
      if (closed) return;
      closed = true;
      dirty = false;
      clearTimer();
      const prev = active;
      active = null;
      if (prev) await prev.release().catch(() => void 0);
    }
  };
}
function portMappingToCandidate(mapping) {
  return mapping ? { address: mapping.address, port: mapping.port } : null;
}

// packages/agent-net-relay/src/client.ts
import { EventEmitter as EventEmitter2 } from "node:events";
import { createCipheriv as createCipheriv2, createDecipheriv as createDecipheriv2, createHash as createHash4, createPublicKey as createPublicKey3, diffieHellman as diffieHellman2, generateKeyPairSync as generateKeyPairSync3, hkdfSync as hkdfSync2, randomBytes as randomBytes3 } from "node:crypto";
import WebSocket from "ws";

// packages/agent-net-relay/src/identity.ts
import { createHash as createHash2, createHmac as createHmac2, createPrivateKey, createPublicKey as createPublicKey2, generateKeyPairSync as generateKeyPairSync2, hkdfSync, randomBytes as randomBytes2, randomUUID, sign, timingSafeEqual, verify } from "node:crypto";
var sha256 = (bytes) => createHash2("sha256").update(bytes).digest("base64url");
var publicBytes = (key2) => createPublicKey2(key2).export({ format: "jwk" }).x;
function identityFromSeed(context, seed, deviceId) {
  const bytes = Buffer.from(seed, "base64url");
  if (bytes.length !== 32 || bytes.toString("base64url") !== seed || !ID_PATTERN.test(deviceId)) throw new Error("INVALID_IDENTITY_SEED");
  const derive = (label, prefix) => {
    const key2 = Buffer.from(hkdfSync("sha256", bytes, context, label, 32));
    try {
      return createPrivateKey({ key: Buffer.concat([Buffer.from(prefix, "hex"), key2]), format: "der", type: "pkcs8" });
    } finally {
      key2.fill(0);
    }
  };
  try {
    const signingPrivateKey = derive("cindy-agent-net/device-signing/2", "302e020100300506032b657004220420");
    const transportPrivateKey = derive("cindy-agent-net/device-transport/2", "302e020100300506032b656e04220420");
    return { deviceId, signingPrivateKey, transportPrivateKey, signingKey: publicBytes(signingPrivateKey), transportKey: publicBytes(transportPrivateKey) };
  } finally {
    bytes.fill(0);
  }
}
var MAX_PUBLIC_KEY_CACHE = 256;
var MAX_VERIFIED_CERT_CACHE = 512;
var MAX_VERIFIED_DELEGATION_CACHE = 256;
var SIGNATURE_PATTERN = /^[A-Za-z0-9_-]{86}$/;
var publicKeyCache = /* @__PURE__ */ new Map();
var verifiedCertCache = /* @__PURE__ */ new Map();
var verifiedDelegationCache = /* @__PURE__ */ new Map();
function touchLru(cache, key2) {
  const value = cache.get(key2);
  if (value === void 0) return void 0;
  cache.delete(key2);
  cache.set(key2, value);
  return value;
}
function setLru(cache, max, key2, value) {
  if (cache.has(key2)) {
    cache.delete(key2);
  } else if (cache.size >= max) {
    const oldest = cache.keys().next().value;
    if (oldest !== void 0) cache.delete(oldest);
  }
  cache.set(key2, value);
}
var signature = (key2, text) => sign(null, Buffer.from(text), key2).toString("base64url");
function verifySignature(publicKey, text, value) {
  if (!KEY_PATTERN.test(publicKey) || !SIGNATURE_PATTERN.test(value)) return false;
  try {
    const cached = touchLru(publicKeyCache, publicKey);
    const keyObject = cached ?? createPublicKey2({ key: { kty: "OKP", crv: "Ed25519", x: publicKey }, format: "jwk" });
    const ok = verify(null, Buffer.from(text), keyObject, Buffer.from(value, "base64url"));
    if (ok && !cached) setLru(publicKeyCache, MAX_PUBLIC_KEY_CACHE, publicKey, keyObject);
    return ok;
  } catch {
    return false;
  }
}
function issueCertificate(root, input) {
  const issuedAt = input.now ?? Date.now();
  const maximum = input.networkId.startsWith("private:") ? PRIVATE_MEMBERSHIP_EXPIRES_AT - issuedAt : CERT_LIFETIME_MS;
  const lifetime = input.lifetimeMs ?? maximum;
  if (!Number.isSafeInteger(lifetime) || lifetime <= 0 || lifetime > maximum) throw new Error("INVALID_CERTIFICATE_LIFETIME");
  const unsigned = {
    v: 2,
    networkId: input.networkId,
    subject: input.subject,
    deviceId: input.identity.deviceId,
    signingKey: input.identity.signingKey,
    transportKey: input.identity.transportKey,
    role: input.role,
    issuedAt,
    expiresAt: issuedAt + lifetime,
    serial: input.serial ?? randomUUID()
  };
  const result = { ...unsigned, signature: signature(root, certificatePayload(unsigned)) };
  if (!verifyCertificate(publicBytes(root), result, issuedAt)) throw new Error("INVALID_CERTIFICATE");
  return result;
}
function verifyCertificate(root, value, now = Date.now()) {
  if (!certificatePolicyValid(value, now)) return false;
  if (!KEY_PATTERN.test(root) || !SIGNATURE_PATTERN.test(value.signature)) return false;
  const payload = certificatePayload(value);
  const cacheKey2 = createHash2("sha256").update(root).update("\0").update(value.signature).update("\0").update(payload).digest("base64url");
  if (touchLru(verifiedCertCache, cacheKey2)) return true;
  if (!verifySignature(root, payload, value.signature)) return false;
  setLru(verifiedCertCache, MAX_VERIFIED_CERT_CACHE, cacheKey2, true);
  return true;
}
function createRequestProof(identity, method, path, body = "", now = Date.now()) {
  const plain = { at: now, nonce: randomBytes2(18).toString("base64url") };
  return { ...plain, signature: signature(identity.signingPrivateKey, requestPayload(method, path, sha256(body), plain)) };
}
function createDelegation(identity, issuerCertificate, input) {
  if (input.id !== void 0 && !/^[a-f0-9-]{36}$/.test(input.id)) throw new Error("INVALID_DELEGATION_ID");
  const issuedAt = input.now ?? Date.now();
  const unsigned = {
    v: 2,
    id: input.id ?? randomUUID(),
    kind: input.kind,
    resourceId: input.resourceId,
    networkId: issuerCertificate.networkId,
    hostDeviceId: issuerCertificate.deviceId,
    guestDeviceId: input.guest.deviceId,
    guestSigningKey: input.guest.signingKey,
    guestTransportKey: input.guest.transportKey,
    issuedAt,
    expiresAt: issuedAt + Math.min(input.lifetimeMs ?? MAX_GRANT_LIFETIME_MS, MAX_GRANT_LIFETIME_MS),
    issuerCertificate,
    ...input.scope ? { scope: input.scope } : {}
  };
  if ((input.kind === "device-share" || input.scope !== void 0) && !delegationScopeValid(input.scope)) throw new Error("INVALID_DELEGATION_SCOPE");
  return { ...unsigned, signature: signature(identity.signingPrivateKey, delegationPayload(unsigned)) };
}
function verifyDelegation(root, value, now = Date.now()) {
  if (!delegationPolicyValid(value, now)) return false;
  if (!KEY_PATTERN.test(root) || !SIGNATURE_PATTERN.test(value.signature)) return false;
  const payload = delegationPayload(value);
  const digest = createHash2("sha256").update(root).update("\0").update(value.signature).update("\0").update(payload).update("\0").update(certificatePayload(value.issuerCertificate)).update("\0").update(value.issuerCertificate.signature);
  if (value.executors) {
    for (const executor of value.executors) {
      digest.update("\0").update(certificatePayload(executor.certificate)).update("\0").update(executor.certificate.signature);
    }
  }
  const cacheKey2 = digest.digest("base64url");
  if (touchLru(verifiedDelegationCache, cacheKey2)) return true;
  if (!verifyCertificate(root, value.issuerCertificate, now) || !(value.executors?.every((e) => verifyCertificate(root, e.certificate, value.issuedAt)) ?? true) || !verifySignature(value.issuerCertificate.signingKey, payload, value.signature)) {
    return false;
  }
  setLru(verifiedDelegationCache, MAX_VERIFIED_DELEGATION_CACHE, cacheKey2, true);
  return true;
}
var UUID_V4 = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
var TENANT_REQUEST_ID = new RegExp("^" + UUID_V4 + "$");
var TENANT_NETWORK_ID = new RegExp("^private:" + UUID_V4 + "$");

// packages/agent-net-relay/src/udpRelay.ts
import { createHash as createHash3, createHmac as createHmac3, createSecretKey as createSecretKey2, timingSafeEqual as timingSafeEqual2 } from "node:crypto";
var UDP_RELAY_HEADER = "x-agent-net-udp";
var UDP_RELAY_VERSION = "2";
var UDP_RELAY_REGISTER = 225;
var UDP_RELAY_REGISTER_ACK = 226;
var UDP_RELAY_UP = 227;
var UDP_RELAY_DOWN = 228;
var UDP_RELAY_PROBE = 229;
var UDP_RELAY_PROBE_ACK = 230;
var UDP_RELAY_SESSION_BYTES = 8;
var UDP_RELAY_KEY_BYTES = 32;
var UDP_RELAY_COOKIE_BYTES = 16;
var HASH_BYTES = 8;
var MAC_BYTES = 16;
var COUNTER_BYTES = 8;
var UDP_RELAY_PROBE_BYTES = 1350;
var UDP_RELAY_PROBE_MIN_BYTES = 1 + UDP_RELAY_SESSION_BYTES + COUNTER_BYTES + MAC_BYTES;
var UDP_RELAY_PROBE_MAX_BYTES = 1350;
var UDP_RELAY_UP_OVERHEAD = 1 + UDP_RELAY_SESSION_BYTES + COUNTER_BYTES + HASH_BYTES + MAC_BYTES;
var UDP_RELAY_DOWN_OVERHEAD = 1 + HASH_BYTES + MAC_BYTES;
var UDP_RELAY_MAX_FORWARD_BYTES = 1350 - UDP_RELAY_DOWN_OVERHEAD;
var MAX_DATAGRAM_BYTES = 65e3;
function udpRelayPeerHash(deviceId) {
  return createHash3("sha256").update("cindy-agent-net/udp-relay/1\0" + deviceId).digest().subarray(0, HASH_BYTES);
}
function isUdpRelayPacket(packet) {
  return packet.length > 0 && packet[0] >= UDP_RELAY_REGISTER && packet[0] <= UDP_RELAY_PROBE_ACK;
}
var macKeys = /* @__PURE__ */ new WeakMap();
function macKey(key2) {
  let cached = macKeys.get(key2);
  if (!cached) {
    cached = createSecretKey2(key2);
    macKeys.set(key2, cached);
  }
  return cached;
}
function mac(key2, ...parts) {
  const hmac = createHmac3("sha256", macKey(key2));
  for (const part of parts) hmac.update(part);
  return hmac.digest().subarray(0, MAC_BYTES);
}
function sameMac(expected, actual) {
  return actual.length === MAC_BYTES && timingSafeEqual2(expected, actual);
}
function counterBytes(counter) {
  const bytes = Buffer.alloc(COUNTER_BYTES);
  bytes.writeBigUInt64BE(counter);
  return bytes;
}
function readCounter(packet, at) {
  return Buffer.from(packet.buffer, packet.byteOffset + at, COUNTER_BYTES).readBigUInt64BE();
}
var NO_COOKIE = Buffer.alloc(UDP_RELAY_COOKIE_BYTES);
function encodeUdpRegister(credentials, counter, receiving, cookie = null) {
  const header = Buffer.concat([
    Buffer.of(UDP_RELAY_REGISTER),
    credentials.session,
    counterBytes(counter),
    Buffer.of(receiving ? 1 : 0),
    cookie && cookie.length === UDP_RELAY_COOKIE_BYTES ? cookie : NO_COOKIE
  ]);
  return Buffer.concat([header, mac(credentials.key, header)]);
}
function encodeUdpUp(credentials, counter, dstHash, datagram) {
  const header = Buffer.concat([Buffer.of(UDP_RELAY_UP), credentials.session, counterBytes(counter), dstHash]);
  return Buffer.concat([header, mac(credentials.key, header, datagram), datagram]);
}
function verifyUdpRegisterAck(packet, credentials) {
  const counterEnd = 1 + COUNTER_BYTES, end = counterEnd + 1 + UDP_RELAY_COOKIE_BYTES;
  if (packet[0] !== UDP_RELAY_REGISTER_ACK || packet.length !== end + MAC_BYTES) return null;
  if (!sameMac(mac(credentials.key, packet.subarray(0, end), credentials.session), packet.subarray(end))) return null;
  return { counter: readCounter(packet, 1), proven: packet[counterEnd] === 1, cookie: Buffer.from(packet.subarray(counterEnd + 1, end)) };
}
function verifyUdpDown(packet, key2) {
  const headerEnd = 1 + HASH_BYTES, macEnd = headerEnd + MAC_BYTES;
  if (packet[0] !== UDP_RELAY_DOWN || packet.length <= macEnd || packet.length - macEnd > MAX_DATAGRAM_BYTES) return null;
  const datagram = packet.subarray(macEnd);
  if (!sameMac(mac(key2, packet.subarray(0, headerEnd), datagram), packet.subarray(headerEnd, macEnd))) return null;
  return { srcHash: Buffer.from(packet.subarray(1, headerEnd)), datagram: Buffer.from(datagram) };
}
function encodeUdpProbe(credentials, counter, totalBytes = UDP_RELAY_PROBE_BYTES) {
  const size = Math.max(UDP_RELAY_PROBE_MIN_BYTES, Math.min(UDP_RELAY_PROBE_MAX_BYTES, Math.trunc(totalBytes)));
  const header = Buffer.concat([Buffer.of(UDP_RELAY_PROBE), credentials.session, counterBytes(counter)]);
  const padding = Buffer.alloc(size - UDP_RELAY_PROBE_MIN_BYTES);
  return Buffer.concat([header, mac(credentials.key, header, padding), padding]);
}
function verifyUdpProbeAck(packet, credentials) {
  const headerEnd = 1 + COUNTER_BYTES, macEnd = headerEnd + MAC_BYTES;
  if (packet[0] !== UDP_RELAY_PROBE_ACK || packet.length < macEnd || packet.length > UDP_RELAY_PROBE_MAX_BYTES) return null;
  const padding = packet.subarray(macEnd);
  if (!sameMac(mac(credentials.key, packet.subarray(0, headerEnd), credentials.session, padding), packet.subarray(headerEnd, macEnd))) return null;
  return { counter: readCounter(packet, 1), size: packet.length };
}

// packages/agent-net-relay/src/media.ts
var maxPlaintext = 2 * 1024 * 1024 * 1024;

// packages/agent-net-relay/src/client.ts
function udpCredentialsAllowed(wsUrl) {
  const url = new URL(wsUrl);
  return url.protocol === "wss:" || url.protocol === "ws:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
}
var MAX_ACCEPTED_DELEGATION_REQUESTS = 512;
var AgentNetClientError = class extends Error {
  constructor(status, code, retryAt) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryAt = retryAt;
  }
};
function retryDeadline(headers) {
  const value = headers?.get?.("retry-after")?.trim();
  if (!value) return;
  const now = Date.now();
  const serverTime = Date.parse(headers?.get?.("date") ?? "");
  const delay = /^\d+$/.test(value) ? Number(value) * 1e3 : Date.parse(value) - (Number.isFinite(serverTime) ? serverTime : now);
  if (Number.isFinite(delay) && delay >= 0) return now + delay;
}
function unrefTimer2(timer) {
  if (typeof timer !== "number") timer.unref();
}
var GRACEFUL_CLOSE_TIMEOUT_MS = 1500;
function closeWebSocketGracefully(ws, onFailure, code = 1e3, reason = "client_close", timeoutMs = GRACEFUL_CLOSE_TIMEOUT_MS) {
  if (ws.readyState === WebSocket.OPEN && typeof ws.close === "function") {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ws.off?.("close", finish);
      ws.off?.("error", finish);
    };
    const timer = setTimeout(() => {
      if (settled) return;
      finish();
      try {
        ws.terminate();
      } catch (error) {
        onFailure(error);
      }
    }, timeoutMs);
    unrefTimer2(timer);
    ws.once?.("close", finish);
    ws.once?.("error", finish);
    try {
      ws.close(code, reason);
      return;
    } catch (error) {
      onFailure(error);
      finish();
    }
  }
  try {
    ws.terminate();
  } catch (error) {
    onFailure(error);
    throw error;
  }
}
function checkBase(base, transport = {}) {
  const url = new URL(base);
  if (url.username || url.password || url.search || url.hash || url.protocol !== "https:" && !(url.protocol === "http:" && (transport.ownerPinnedHttp || ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))) throw new Error("SECURE_AGENT_NET_URL_REQUIRED");
  return stripTrailingSlashes(base);
}
function authorization(identity, certificate, method, path, body = "", now = Date.now()) {
  return "AgentNet " + Buffer.from(JSON.stringify({ certificate, proof: createRequestProof(identity, method, path, body, now) })).toString("base64url");
}
function guestAuthorization(identity, delegation, method, path, body = "", now = Date.now()) {
  return "AgentNetGuest " + Buffer.from(JSON.stringify({
    networkId: delegation.networkId,
    delegationId: delegation.id,
    proof: createRequestProof(identity, method, guestRequestPath(path, delegation.networkId, delegation.id), body, now)
  })).toString("base64url");
}
async function responseBody(response) {
  const result = await response.json();
  if (!response.ok) throw new AgentNetClientError(response.status, result.error?.code ?? "AGENT_NET_REQUEST_FAILED");
  return result;
}
var DIRECT_STORAGE_RETRY_MS = 10 * 6e4;
var DIRECT_READ_HEADER_TIMEOUT_MS = 6e3;
function isRetryableDirectStatus(status) {
  return status === 408 || status === 429 || status >= 500;
}
function readChunkWithSignal(reader, abortSignal) {
  if (abortSignal.aborted) return Promise.reject(abortSignal.reason ?? new Error("ABORTED"));
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortSignal.reason ?? new Error("ABORTED"));
    abortSignal.addEventListener("abort", onAbort, { once: true });
    reader.read().then(
      (chunk) => {
        abortSignal.removeEventListener("abort", onAbort);
        resolve(chunk);
      },
      (error) => {
        abortSignal.removeEventListener("abort", onAbort);
        reject(error);
      }
    );
  });
}
function parseResponseByteBounds(response) {
  const contentRange = response.headers.get("content-range");
  if (contentRange) {
    const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(contentRange.trim());
    if (match) return { baseOffset: Number(match[1]), expectedEnd: Number(match[2]) };
    return void 0;
  }
  if (response.status === 200) {
    const lengthHeader = response.headers.get("content-length");
    if (lengthHeader && /^\d+$/.test(lengthHeader.trim())) {
      const len = Number(lengthHeader.trim());
      return { baseOffset: 0, expectedEnd: len > 0 ? len - 1 : void 0 };
    }
    return { baseOffset: 0 };
  }
  return void 0;
}
var AgentNetClient = class {
  constructor(base, identity, certificate, rootPublicKey, delegation, transport = {}) {
    this.identity = identity;
    this.certificate = certificate;
    this.rootPublicKey = rootPublicKey;
    this.delegation = delegation;
    this.transport = transport;
    this.base = checkBase(base, transport);
    this.mediaRoute = transport.mediaRoute ?? new DirectMediaRouteState(transport.now ?? Date.now);
    this.clockOffsets = transport.clockOffsets ?? sharedAgentNetClockOffsets;
    this.seenRouteGeneration = this.mediaRoute.generation;
    if (!delegation && (!verifyCertificate(rootPublicKey, certificate) || certificate.deviceId !== identity.deviceId || certificate.signingKey !== identity.signingKey || certificate.transportKey !== identity.transportKey)) throw new Error("IDENTITY_CERTIFICATE_MISMATCH");
    if (delegation && (!verifyDelegation(rootPublicKey, delegation) || delegation.guestDeviceId !== identity.deviceId || delegation.guestSigningKey !== identity.signingKey || delegation.guestTransportKey !== identity.transportKey || delegation.issuerCertificate.signature !== certificate.signature)) throw new Error("IDENTITY_DELEGATION_MISMATCH");
  }
  base;
  directUploads = /* @__PURE__ */ new Map();
  directReads = /* @__PURE__ */ new Map();
  mediaRoute;
  clockOffsets;
  seenRouteGeneration;
  directUnreachableUntil = 0;
  clockOffsetStore() {
    return this.clockOffsets;
  }
  clockOffsetMs() {
    return this.clockOffsets.offsetMs(this.base);
  }
  proofNow() {
    return this.clockOffsets.proofNow(this.base);
  }
  syncClockOffsetFromDate(rawDate, signedOffsetMs) {
    return this.clockOffsets.syncFromDateHeader(this.base, rawDate, signedOffsetMs);
  }
  syncClockOffset(response, signedOffsetMs) {
    if (response.redirected) {
      return signedOffsetMs !== void 0 && this.clockOffsets.hasDiverged(this.base, signedOffsetMs);
    }
    return this.syncClockOffsetFromDate(extractDateHeader(response.headers), signedOffsetMs);
  }
  path(resource) {
    return API + (this.delegation ? "/guest" : "") + resource;
  }
  header(method, path, body = "", now = this.proofNow()) {
    return this.delegation ? guestAuthorization(this.identity, this.delegation, method, path, body, now) : authorization(this.identity, this.certificate, method, path, body, now);
  }
  async request(method, resource, input, options) {
    return this.requestWithClockRetry(method, resource, input, options, options?.retryClockSkew === false);
  }
  async requestWithClockRetry(method, resource, input, options, retriedClockSkew) {
    const path = this.path(resource);
    const body = input === void 0 ? "" : JSON.stringify(input);
    const signedOffset = this.clockOffsetMs();
    const authorization2 = this.header(method, path, body);
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 1e4);
    const abort = () => controller.abort();
    if (options?.signal?.aborted) controller.abort();
    else options?.signal?.addEventListener("abort", abort, { once: true });
    const readTransport = async (read, status, retryAt) => {
      try {
        return await read();
      } catch (error) {
        if (!options?.signal?.aborted) {
          if (status && status >= 400) throw new AgentNetClientError(status, "AGENT_NET_REQUEST_FAILED", retryAt);
          if (controller.signal.aborted) throw new AgentNetClientError(0, "AGENT_NET_REQUEST_TIMEOUT");
          if (error instanceof TypeError || error?.name === "AbortError") {
            throw new AgentNetClientError(0, "AGENT_NET_NETWORK_ERROR");
          }
        }
        throw error;
      }
    };
    let shouldRetryClockSkew = false;
    try {
      const response = await readTransport(() => (this.transport.fetch ?? fetch)(this.base + path, {
        method,
        headers: { authorization: authorization2, ...body ? { "content-type": "application/json" } : {} },
        ...body ? { body } : {},
        redirect: "error",
        signal: controller.signal
      }));
      const clockAdjusted = this.syncClockOffset(response, signedOffset);
      const retryAt = response.status === 429 || response.status === 503 ? retryDeadline(response.headers) : void 0;
      const result = await readTransport(() => response.json(), response.status, retryAt);
      if (!response.ok) {
        const code = result.error?.code ?? "AGENT_NET_REQUEST_FAILED";
        const clockSkewDenied = response.status === 401 && code === "PROOF_INVALID" || response.status === 403 && code === "GRANT_INVALID" && Boolean(options?.rebuildInput);
        if (!retriedClockSkew && clockAdjusted && clockSkewDenied) {
          shouldRetryClockSkew = true;
        } else {
          throw new AgentNetClientError(response.status, code, retryAt);
        }
      } else {
        return result;
      }
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", abort);
    }
    if (shouldRetryClockSkew) {
      return this.requestWithClockRetry(method, resource, options?.rebuildInput ? options.rebuildInput() : input, options, true);
    }
    throw new AgentNetClientError(401, "PROOF_INVALID");
  }
  async directory(signal) {
    const result = await this.request("GET", "/directory", void 0, signal ? { signal } : void 0);
    if (result.rootPublicKey !== this.rootPublicKey || !Array.isArray(result.devices) || result.devices.some((d) => !this.trustedDirectoryEntry(d))) throw new Error("UNTRUSTED_DIRECTORY");
    return result.devices;
  }
  async directorySnapshot(signal) {
    const result = await this.request(
      "GET",
      "/directory",
      void 0,
      signal ? { signal } : void 0
    );
    if (result.rootPublicKey !== this.rootPublicKey || !Array.isArray(result.devices) || result.devices.some((d) => !this.trustedDirectoryEntry(d))) throw new Error("UNTRUSTED_DIRECTORY");
    if (result.delegations !== void 0) {
      if (!Array.isArray(result.delegations) || result.delegations.some((d) => !verifyDelegation(this.rootPublicKey, d) || d.networkId !== this.certificate.networkId || !delegationVisibleTo(d, this.identity, this.delegation))) {
        throw new Error("UNTRUSTED_DELEGATION");
      }
    }
    return { devices: result.devices, ...result.delegations !== void 0 ? { delegations: result.delegations } : {} };
  }
  trustedDirectoryEntry(device) {
    const c = device?.certificate;
    return !!c && c.issuedAt <= Date.now() + 3e4 && verifyCertificate(this.rootPublicKey, c, c.issuedAt) && c.networkId === this.certificate.networkId && c.subject === this.certificate.subject;
  }
  async connect(options = {}) {
    return this.connectWithClockRetry(options.instance, false);
  }
  async probeClockOffsetFromInfo(signedOffset) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3e3);
    unrefTimer2(timer);
    try {
      const response = await (this.transport.fetch ?? fetch)(this.base + API + "/info", {
        method: "GET",
        redirect: "error",
        signal: controller.signal
      });
      await response.body?.cancel().catch(() => void 0);
      return this.syncClockOffset(response, signedOffset);
    } catch {
      return this.clockOffsets.hasDiverged(this.base, signedOffset);
    } finally {
      clearTimeout(timer);
    }
  }
  async connectWithClockRetry(instance, retriedClockSkew) {
    const path = this.path("/ws");
    const signedOffset = this.clockOffsetMs();
    let sawDateHeader = false;
    try {
      return await AgentNetUplink.open(this.base.replace(/^http/, "ws") + path, this.header("GET", path), (devices, delegations, requests) => {
        if (devices.some((d) => !this.trustedDirectoryEntry(d))) throw new Error("UNTRUSTED_DIRECTORY");
        if (delegations.some((d) => !verifyDelegation(this.rootPublicKey, d) || d.networkId !== this.certificate.networkId || !delegationVisibleTo(d, this.identity, this.delegation))) throw new Error("UNTRUSTED_DELEGATION");
        if (requests.length > MAX_ACCEPTED_DELEGATION_REQUESTS || requests.some((r) => this.delegation || !delegationRequestPolicyValid(r, this.certificate))) throw new Error("UNTRUSTED_DELEGATION_REQUEST");
      }, this.transport.createWebSocket, (_statusCode, headers) => {
        const date = extractDateHeader(headers);
        if (date) {
          sawDateHeader = true;
          this.syncClockOffsetFromDate(date, signedOffset);
        }
      }, (headers) => {
        const date = extractDateHeader(headers);
        if (date) this.syncClockOffsetFromDate(date, signedOffset);
      }, instance);
    } catch (error) {
      if (!retriedClockSkew && error instanceof Error && error.message === "AGENT_NET_UPGRADE_401") {
        let clockAdjusted = this.clockOffsets.hasDiverged(this.base, signedOffset);
        if (!clockAdjusted && !sawDateHeader) {
          clockAdjusted = await this.probeClockOffsetFromInfo(signedOffset);
        }
        if (clockAdjusted) {
          return this.connectWithClockRetry(instance, true);
        }
      }
      throw error;
    }
  }
  async acceptDelegationRequest(request, assertCurrent, signal) {
    assertCurrent();
    if (this.delegation || !delegationRequestPolicyValid(request, this.certificate) || request.guestTransportKey === this.identity.transportKey) throw new Error("UNTRUSTED_DELEGATION_REQUEST");
    const expiresAt = Math.min(request.expiresAt, this.certificate.expiresAt);
    if (expiresAt <= request.requestedAt) throw new Error("DELEGATION_REQUEST_EXPIRED");
    let previous;
    try {
      previous = (await this.request("GET", "/grants/" + request.id, void 0, { signal })).delegation;
    } catch (error) {
      if (!(error instanceof AgentNetClientError) || error.status !== 404) throw error;
    }
    assertCurrent();
    const issuedAt = Math.max(Math.min(this.proofNow(), Date.now()), request.requestedAt);
    if (expiresAt <= issuedAt) throw new Error("DELEGATION_REQUEST_EXPIRED");
    let delegation = createDelegation(this.identity, this.certificate, {
      id: request.id,
      kind: request.kind,
      resourceId: request.resourceId,
      scope: request.scope,
      now: issuedAt,
      lifetimeMs: expiresAt - issuedAt,
      guest: { deviceId: request.guestDeviceId, signingKey: request.guestSigningKey, transportKey: request.guestTransportKey }
    });
    if (previous && verifyDelegation(this.rootPublicKey, previous) && delegationPrincipalMatches(previous, delegation) && previous.executors) {
      const plain = { ...delegation, executors: previous.executors.filter((e) => e.expiresAt > issuedAt && e.expiresAt <= delegation.expiresAt) };
      delegation = { ...plain, signature: signature(this.identity.signingPrivateKey, delegationPayload(plain)) };
    }
    assertCurrent();
    await this.request("POST", "/grants", { delegation, ...previous ? { previousSignature: previous.signature } : {} }, { signal });
    assertCurrent();
    return delegation;
  }
  async uploadMedia(recipient, ciphertext) {
    const created = await this.request("POST", "/media", { recipient, size: ciphertext.byteLength });
    for (let offset = 0; offset < ciphertext.byteLength; offset += created.chunkBytes) {
      await this.request("PUT", "/media/" + created.id, { offset, data: Buffer.from(ciphertext.subarray(offset, offset + created.chunkBytes)).toString("base64url") });
    }
    return created.id;
  }
  async downloadMedia(id) {
    return new Uint8Array(await (await this.mediaResponse(id)).arrayBuffer());
  }
  async createMedia(recipient, size, signal) {
    const created = await this.request(
      "POST",
      "/media",
      { recipient, size, chunkFormat: "binary-v1", ...this.directReachable() ? { transfer: MEDIA_TRANSFER_DIRECT } : {} },
      { signal }
    );
    if (created.transfer === MEDIA_TRANSFER_DIRECT) {
      if (this.directUploads.size >= 64) this.directUploads.delete(this.directUploads.keys().next().value);
      this.directUploads.set(created.id, { preferAccelerate: created.preferAccelerate === true });
    }
    return { id: created.id, chunkBytes: created.chunkBytes };
  }
  nowMs() {
    return this.transport.now ? this.transport.now() : Date.now();
  }
  syncRouteGeneration() {
    const generation = this.mediaRoute.generation;
    if (generation !== this.seenRouteGeneration) {
      this.seenRouteGeneration = generation;
      this.directUnreachableUntil = 0;
      this.directReads.clear();
    }
  }
  directReachable() {
    this.syncRouteGeneration();
    return this.nowMs() >= this.directUnreachableUntil;
  }
  directUnreachable() {
    this.directUnreachableUntil = this.nowMs() + DIRECT_STORAGE_RETRY_MS;
    this.directReads.clear();
  }
  resetMediaRoutes() {
    this.mediaRoute.reset();
    this.seenRouteGeneration = this.mediaRoute.generation;
    this.directUnreachableUntil = 0;
    this.directReads.clear();
  }
  directUploadChunkLimit(id, chunkBytes, totalSize, written) {
    const upload = this.directUploads.get(id);
    if (written === 0 && totalSize > DIRECT_UPLOAD_PROBE_THRESHOLD_BYTES && upload && this.mediaRoute.shouldProbeFirstChunk(upload.preferAccelerate)) {
      return Math.min(chunkBytes, DIRECT_UPLOAD_PROBE_CHUNK_BYTES);
    }
    return chunkBytes;
  }
  directGrant(value) {
    return parseDirectMediaGrant(value, new URL(this.base).protocol === "http:");
  }
  async sendDirectUpload(target, body, timeoutMs, signal) {
    const startedAt = this.nowMs();
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    unrefTimer2(timer);
    try {
      const response = await (this.transport.fetch ?? fetch)(target.url, {
        method: target.method,
        headers: target.headers,
        body: new Uint8Array(body),
        redirect: "error",
        signal: controller.signal
      });
      await response.body?.cancel().catch(() => void 0);
      if (response.ok) return { ok: true, elapsedMs: Math.max(0, this.nowMs() - startedAt) };
      return { ok: false, rejected: response.status, unreachable: false, retryable: isRetryableDirectStatus(response.status) };
    } catch (error) {
      if (signal?.aborted) throw error;
      return { ok: false, unreachable: true, retryable: true };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }
  async putDirectMediaChunk(id, offset, body, signal) {
    this.syncRouteGeneration();
    const resource = "/media/" + encodeURIComponent(id);
    const md5 = createHash4("md5").update(body).digest("base64");
    const grant = this.directGrant(await this.request("POST", resource + "/upload", { offset, size: body.length, md5 }, { signal }));
    const noAccelerateTimeoutMs = this.transport.directUploadTimeoutMs ?? DIRECT_UPLOAD_DEFAULT_TIMEOUT_MS;
    const fallbackTimeoutMs = this.transport.directUploadTimeoutMs ?? DIRECT_UPLOAD_FALLBACK_TIMEOUT_MS;
    const primaryCutoffMs = this.transport.directUploadPrimaryCutoffMs ? this.transport.directUploadPrimaryCutoffMs(body.length) : directUploadPrimaryCutoffMs(body.length);
    const useAccelerateFirst = !!grant.accelerate && this.mediaRoute.prefersAccelerate(grant.preferAccelerate);
    const firstTarget = useAccelerateFirst ? grant.accelerate : grant.request;
    const firstTimeoutMs = !grant.accelerate ? noAccelerateTimeoutMs : useAccelerateFirst ? fallbackTimeoutMs : primaryCutoffMs;
    const firstOutcome = await this.sendDirectUpload(firstTarget, body, firstTimeoutMs, signal);
    let result = await this.request("POST", resource + "/commit", void 0, { signal });
    if (result.received === offset + body.length) {
      if (useAccelerateFirst) this.mediaRoute.noteAccelerateHealthy();
      else this.mediaRoute.notePrimaryUploadOutcome(body.length, firstOutcome.ok ? firstOutcome.elapsedMs : 0, !!grant.accelerate);
      if (result.complete) this.directUploads.delete(id);
      return result;
    }
    let primaryOutcome = useAccelerateFirst ? void 0 : firstOutcome;
    if (result.received === offset && grant.accelerate && !firstOutcome.ok && (useAccelerateFirst || firstOutcome.retryable)) {
      const secondTarget = useAccelerateFirst ? grant.request : grant.accelerate;
      if (useAccelerateFirst) this.mediaRoute.clearAccelerate();
      const secondOutcome = await this.sendDirectUpload(secondTarget, body, fallbackTimeoutMs, signal);
      if (useAccelerateFirst) primaryOutcome = secondOutcome;
      result = await this.request("POST", resource + "/commit", void 0, { signal });
      if (result.received === offset + body.length) {
        if (useAccelerateFirst) this.mediaRoute.notePrimaryHealthy();
        else this.mediaRoute.preferAccelerate();
        if (result.complete) this.directUploads.delete(id);
        return result;
      }
    }
    const finalOutcome = primaryOutcome ?? firstOutcome;
    if (!finalOutcome.ok && finalOutcome.unreachable && result.received === offset) {
      this.directUploads.delete(id);
      this.directUnreachable();
      return this.putMediaChunk(id, offset, body, signal);
    }
    const rejected = !finalOutcome.ok ? finalOutcome.rejected : void 0;
    if (result.received !== offset + body.length) throw new AgentNetClientError(rejected ?? 0, rejected ? "MEDIA_STORAGE_REJECTED" : "MEDIA_OFFSET_MISMATCH");
    if (result.complete) this.directUploads.delete(id);
    return result;
  }
  async putMediaChunk(id, offset, body, signal) {
    if (!Number.isSafeInteger(offset) || offset < 0 || body.length === 0 || body.length > MAX_MEDIA_BINARY_CHUNK_BYTES) throw new Error("INVALID_MEDIA_CHUNK");
    if (this.directUploads.has(id)) return this.putDirectMediaChunk(id, offset, body, signal);
    const path = this.path("/media/" + encodeURIComponent(id) + "?offset=" + offset);
    const digest = sha256(body);
    const timeoutSignal = AbortSignal.timeout(6e5);
    const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    for (let attempt = 0; attempt < 2; attempt++) {
      const signedOffset = this.clockOffsetMs();
      const response = await (this.transport.fetch ?? fetch)(this.base + path, {
        method: "PUT",
        headers: { authorization: this.header("PUT", path, body), "content-type": "application/octet-stream", "x-agent-net-content-sha256": digest },
        body: new Uint8Array(body),
        redirect: "error",
        signal: fetchSignal
      });
      const clockAdjusted = this.syncClockOffset(response, signedOffset);
      if (!response.ok && attempt === 0 && response.status === 401 && clockAdjusted) {
        const result = await response.json().catch(() => null);
        const code = result?.error?.code ?? "AGENT_NET_REQUEST_FAILED";
        if (code === "PROOF_INVALID") continue;
        throw new AgentNetClientError(response.status, code);
      }
      return await responseBody(response);
    }
    throw new AgentNetClientError(401, "PROOF_INVALID");
  }
  async mediaResponse(id, range, signal) {
    const cached = this.directReachable() ? this.directReads.get(id) : void 0;
    if (cached && cached.until > this.nowMs()) {
      const response2 = await this.directRead(cached.grant, range, signal);
      if (response2 && response2.status !== 403) return response2;
      await response2?.body?.cancel().catch(() => void 0);
      this.directReads.delete(id);
    }
    const direct = this.directReachable();
    const path = this.path("/media/" + encodeURIComponent(id));
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), 3e4);
    unrefTimer2(timer);
    let response;
    try {
      const fetchSignal = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
      for (let attempt = 0; attempt < 2; attempt++) {
        const signedOffset = this.clockOffsetMs();
        response = await (this.transport.fetch ?? fetch)(this.base + path, { headers: {
          authorization: this.header("GET", path),
          ...direct ? { [MEDIA_TRANSFER_HEADER]: MEDIA_TRANSFER_DIRECT } : {},
          ...range ? { range } : {}
        }, redirect: "error", signal: fetchSignal });
        const clockAdjusted = this.syncClockOffset(response, signedOffset);
        if (!response.ok && attempt === 0 && response.status === 401 && clockAdjusted) {
          const result = await response.json().catch(() => null);
          const code = result?.error?.code ?? "AGENT_NET_REQUEST_FAILED";
          if (code === "PROOF_INVALID") continue;
          throw new AgentNetClientError(response.status, code);
        }
        break;
      }
      if (response.ok && response.headers.get(MEDIA_TRANSFER_HEADER) === MEDIA_TRANSFER_DIRECT) {
        const grant = this.directGrant(await response.json());
        const minExpiry = grant.accelerate ? Math.min(grant.request.expiresAt, grant.accelerate.expiresAt) : grant.request.expiresAt;
        if (this.directReads.size >= 64) this.directReads.delete(this.directReads.keys().next().value);
        this.directReads.set(id, { grant, until: Math.min(minExpiry - 3e4, this.nowMs() + 10 * 6e4) });
        clearTimeout(timer);
        const read = await this.directRead(grant, range, signal);
        if (!read) return await this.mediaResponse(id, range, signal);
        if (read.status === 403) {
          await read.body?.cancel().catch(() => void 0);
          this.directReads.delete(id);
          throw new AgentNetClientError(403, "MEDIA_STORAGE_READ_FAILED");
        }
        return read;
      }
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) await responseBody(response);
    return response;
  }
  wrapDirectReadResponse(response, firstChunk, initialReader, initialAbort, startedAt, idleTimeoutMs, callerSignal, bodyFallback) {
    const bounds = bodyFallback ? parseResponseByteBounds(response) : void 0;
    let activeReader = initialReader;
    let activeAbort = initialAbort;
    let pendingFirst = firstChunk;
    let delivered = 0;
    let switched = false;
    const fetchRemainingFallback = async (fromOffset) => {
      const rangeHeader = bounds?.expectedEnd !== void 0 ? `bytes=${fromOffset}-${bounds.expectedEnd}` : `bytes=${fromOffset}-`;
      const nextAbort = new AbortController();
      const timer = setTimeout(() => nextAbort.abort(), idleTimeoutMs);
      unrefTimer2(timer);
      try {
        const fetchSignal = callerSignal ? AbortSignal.any([callerSignal, nextAbort.signal]) : nextAbort.signal;
        const res = await (this.transport.fetch ?? fetch)(bodyFallback.target.url, {
          method: bodyFallback.target.method,
          headers: { ...bodyFallback.target.headers, range: rangeHeader },
          redirect: "error",
          signal: fetchSignal
        });
        const contentRange = (res.headers.get("content-range") ?? "").trim();
        const expectedPrefix = bounds?.expectedEnd !== void 0 ? `bytes ${fromOffset}-${bounds.expectedEnd}/` : `bytes ${fromOffset}-`;
        if (res.status !== 206 || !res.body || !contentRange.startsWith(expectedPrefix)) {
          await res.body?.cancel().catch(() => void 0);
          nextAbort.abort();
          throw new AgentNetClientError(res.status, "MEDIA_STORAGE_READ_FAILED");
        }
        activeAbort = nextAbort;
        return res.body.getReader();
      } catch (error) {
        nextAbort.abort();
        throw error;
      } finally {
        clearTimeout(timer);
      }
    };
    const stream = new ReadableStream({
      pull: async (controller) => {
        if (pendingFirst !== null) {
          const chunk = pendingFirst;
          pendingFirst = null;
          if (chunk.byteLength > 0) {
            delivered += chunk.byteLength;
            controller.enqueue(chunk);
            return;
          }
        }
        for (; ; ) {
          if (!activeReader) {
            controller.close();
            return;
          }
          const idleAbort = new AbortController();
          const idleTimer = setTimeout(() => {
            activeAbort.abort();
            idleAbort.abort();
          }, idleTimeoutMs);
          unrefTimer2(idleTimer);
          const chunkSignal = callerSignal ? AbortSignal.any([callerSignal, idleAbort.signal]) : idleAbort.signal;
          let next;
          try {
            next = await readChunkWithSignal(activeReader, chunkSignal);
          } catch (error) {
            clearTimeout(idleTimer);
            await activeReader.cancel().catch(() => void 0);
            activeReader = null;
            activeAbort.abort();
            if (!switched && bodyFallback && bounds && !callerSignal?.aborted) {
              switched = true;
              if (bodyFallback.role === "primary") this.mediaRoute.clearAccelerate();
              const nextOffset = bounds.baseOffset + delivered;
              if (bounds.expectedEnd !== void 0 && nextOffset > bounds.expectedEnd) {
                controller.close();
                return;
              }
              activeReader = await fetchRemainingFallback(nextOffset);
              if (bodyFallback.role === "accelerate") this.mediaRoute.preferAccelerate();
              else this.mediaRoute.notePrimaryHealthy();
              continue;
            }
            throw error;
          }
          clearTimeout(idleTimer);
          if (next.done) {
            activeReader = null;
            if (!switched && bodyFallback?.role === "accelerate" && isSlowDirectUpload(delivered, Math.max(0, this.nowMs() - startedAt))) {
              this.mediaRoute.notePrimarySlow();
            }
            controller.close();
            return;
          }
          if (next.value.byteLength > 0) {
            delivered += next.value.byteLength;
            controller.enqueue(next.value);
            return;
          }
        }
      },
      cancel: async () => {
        pendingFirst = null;
        activeAbort.abort();
        const reader = activeReader;
        activeReader = null;
        if (reader) await reader.cancel().catch(() => void 0);
      }
    });
    return new Response(stream, { status: response.status, statusText: response.statusText, headers: response.headers });
  }
  async fetchDirectRead(target, range, signal, timeoutMs, options = {}) {
    const callerSignal = options.callerSignal ?? signal;
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), timeoutMs);
    unrefTimer2(timer);
    let keepAliveReader;
    try {
      const fetchSignal = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
      let response;
      try {
        response = await (this.transport.fetch ?? fetch)(target.url, {
          method: target.method,
          headers: { ...target.headers, ...range ? { range } : {} },
          redirect: "error",
          signal: fetchSignal
        });
      } catch (error) {
        if (callerSignal?.aborted) throw error;
        return { kind: "unreachable" };
      }
      if (response.status === 403) return { kind: "refused", response };
      if (!response.ok) {
        await response.body?.cancel().catch(() => void 0);
        return { kind: "httpError", status: response.status };
      }
      if (!options.awaitFirstChunk || !response.body) return { kind: "ok", response };
      const startedAt = this.nowMs();
      const reader = response.body.getReader();
      keepAliveReader = reader;
      let first;
      try {
        first = await readChunkWithSignal(reader, fetchSignal);
      } catch (error) {
        await reader.cancel().catch(() => void 0);
        deadline.abort();
        keepAliveReader = void 0;
        if (callerSignal?.aborted) throw error;
        return { kind: "unreachable" };
      }
      keepAliveReader = void 0;
      if (first.done) {
        return {
          kind: "ok",
          response: new Response(null, { status: response.status, statusText: response.statusText, headers: response.headers })
        };
      }
      return {
        kind: "ok",
        response: this.wrapDirectReadResponse(response, first.value, reader, deadline, startedAt, timeoutMs, callerSignal, options.bodyFallback)
      };
    } finally {
      clearTimeout(timer);
      if (keepAliveReader) void keepAliveReader.cancel().catch(() => void 0);
    }
  }
  throwDirectReadStatus(status) {
    throw new AgentNetClientError(status, status === 416 ? "INVALID_MEDIA_RANGE" : "MEDIA_STORAGE_READ_FAILED");
  }
  async directRead(grant, range, signal) {
    this.syncRouteGeneration();
    const timeoutMs = this.transport.directReadTimeoutMs ?? DIRECT_READ_HEADER_TIMEOUT_MS;
    if (!grant.accelerate) {
      const outcome = await this.fetchDirectRead(grant.request, range, signal, timeoutMs);
      if (outcome.kind === "ok") {
        this.mediaRoute.notePrimaryHealthy();
        return outcome.response;
      }
      if (outcome.kind === "refused") return outcome.response;
      if (outcome.kind === "httpError") this.throwDirectReadStatus(outcome.status);
      this.directUnreachable();
      return void 0;
    }
    if (this.mediaRoute.prefersAccelerate(grant.preferAccelerate)) {
      const first = await this.fetchDirectRead(grant.accelerate, range, signal, timeoutMs, {
        awaitFirstChunk: true,
        callerSignal: signal,
        bodyFallback: { target: grant.request, role: "primary" }
      });
      if (first.kind === "ok") {
        this.mediaRoute.noteAccelerateHealthy();
        return first.response;
      }
      if (first.kind === "refused") await first.response.body?.cancel().catch(() => void 0);
      this.mediaRoute.clearAccelerate();
      const fallback = await this.fetchDirectRead(grant.request, range, signal, timeoutMs);
      if (fallback.kind === "ok") {
        this.mediaRoute.notePrimaryHealthy();
        return fallback.response;
      }
      if (fallback.kind === "refused") return fallback.response;
      if (fallback.kind === "httpError") this.throwDirectReadStatus(fallback.status);
      this.directUnreachable();
      return void 0;
    }
    return this.hedgedDirectRead(grant.request, grant.accelerate, range, signal, timeoutMs);
  }
  hedgedDirectRead(primary, accelerate, range, signal, timeoutMs) {
    const hedgeDelayMs = this.transport.directReadHedgeDelayMs ?? DIRECT_READ_HEDGE_DELAY_MS;
    return new Promise((resolve, reject) => {
      const primaryController = new AbortController();
      const accelerateController = new AbortController();
      let settled = false;
      let accelerateStarted = false;
      let primaryOutcome;
      let accelerateOutcome;
      let hedgeTimer;
      const cleanup = () => {
        if (hedgeTimer !== void 0) {
          clearTimeout(hedgeTimer);
          hedgeTimer = void 0;
        }
        signal?.removeEventListener("abort", onCallerAbort);
      };
      const finishResolve = (value) => {
        if (settled) {
          if (value) void value.body?.cancel().catch(() => void 0);
          return;
        }
        settled = true;
        cleanup();
        resolve(value);
      };
      const finishReject = (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        primaryController.abort();
        accelerateController.abort();
        reject(error);
      };
      const onCallerAbort = () => {
        primaryController.abort();
        accelerateController.abort();
        finishReject(signal?.reason ?? new Error("MEDIA_CANCELLED"));
      };
      if (signal?.aborted) {
        onCallerAbort();
        return;
      }
      signal?.addEventListener("abort", onCallerAbort, { once: true });
      const maybeFinishAfterBoth = () => {
        if (settled || !primaryOutcome || !accelerateStarted || !accelerateOutcome) return;
        if (primaryOutcome.kind === "refused") {
          if (accelerateOutcome.kind === "refused") void accelerateOutcome.response.body?.cancel().catch(() => void 0);
          finishResolve(primaryOutcome.response);
          return;
        }
        if (primaryOutcome.kind === "httpError" && !isRetryableDirectStatus(primaryOutcome.status)) {
          if (accelerateOutcome.kind === "refused") void accelerateOutcome.response.body?.cancel().catch(() => void 0);
          try {
            this.throwDirectReadStatus(primaryOutcome.status);
          } catch (error) {
            finishReject(error);
          }
          return;
        }
        if (accelerateOutcome.kind === "refused") void accelerateOutcome.response.body?.cancel().catch(() => void 0);
        if (primaryOutcome.kind === "httpError") {
          try {
            this.throwDirectReadStatus(primaryOutcome.status);
          } catch (error) {
            finishReject(error);
          }
          return;
        }
        this.directUnreachable();
        finishResolve(void 0);
      };
      const startAccelerate = () => {
        if (settled || accelerateStarted) return;
        accelerateStarted = true;
        if (hedgeTimer !== void 0) {
          clearTimeout(hedgeTimer);
          hedgeTimer = void 0;
        }
        const accelerateSignal = signal ? AbortSignal.any([signal, accelerateController.signal]) : accelerateController.signal;
        void this.fetchDirectRead(accelerate, range, accelerateSignal, timeoutMs, {
          awaitFirstChunk: true,
          callerSignal: signal,
          bodyFallback: { target: primary, role: "primary" }
        }).then((outcome) => {
          if (settled) {
            if (outcome.kind === "ok" || outcome.kind === "refused") void outcome.response.body?.cancel().catch(() => void 0);
            return;
          }
          accelerateOutcome = outcome;
          if (outcome.kind === "ok") {
            primaryController.abort();
            this.mediaRoute.preferAccelerate();
            finishResolve(outcome.response);
            return;
          }
          maybeFinishAfterBoth();
        }, (error) => {
          if (signal?.aborted) finishReject(error);
          else {
            accelerateOutcome = { kind: "unreachable" };
            maybeFinishAfterBoth();
          }
        });
      };
      hedgeTimer = setTimeout(startAccelerate, hedgeDelayMs);
      unrefTimer2(hedgeTimer);
      const primarySignal = signal ? AbortSignal.any([signal, primaryController.signal]) : primaryController.signal;
      void this.fetchDirectRead(primary, range, primarySignal, timeoutMs, {
        awaitFirstChunk: true,
        callerSignal: signal,
        bodyFallback: { target: accelerate, role: "accelerate" }
      }).then((outcome) => {
        if (settled) {
          if (outcome.kind === "ok" || outcome.kind === "refused") void outcome.response.body?.cancel().catch(() => void 0);
          return;
        }
        primaryOutcome = outcome;
        if (outcome.kind === "ok") {
          accelerateController.abort();
          this.mediaRoute.notePrimaryHealthy();
          finishResolve(outcome.response);
          return;
        }
        if (outcome.kind === "refused" && !accelerateStarted) {
          finishResolve(outcome.response);
          return;
        }
        if (outcome.kind === "httpError" && !isRetryableDirectStatus(outcome.status) && !accelerateStarted) {
          try {
            this.throwDirectReadStatus(outcome.status);
          } catch (error) {
            finishReject(error);
          }
          return;
        }
        if (!accelerateStarted) startAccelerate();
        else maybeFinishAfterBoth();
      }, (error) => {
        if (signal?.aborted) finishReject(error);
        else {
          primaryOutcome = { kind: "unreachable" };
          if (!accelerateStarted) startAccelerate();
          else maybeFinishAfterBoth();
        }
      });
    });
  }
  async withMediaResponse(id, range, consume, signal) {
    const controller = new AbortController();
    let timer = setTimeout(() => controller.abort(), 6e4);
    unrefTimer2(timer);
    const onByteProgress = (bytes) => {
      if (controller.signal.aborted || signal?.aborted || !Number.isFinite(bytes) || bytes <= 0) return;
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), 6e4);
      unrefTimer2(timer);
    };
    try {
      const response = await this.mediaResponse(id, range, signal ? AbortSignal.any([signal, controller.signal]) : controller.signal);
      return await consume(response, onByteProgress);
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
};
function udpCredentials(value) {
  if (!value || typeof value !== "object") return null;
  const { session, key: key2, probe } = value;
  if (typeof session !== "string" || typeof key2 !== "string") return null;
  const sessionBytes = Buffer.from(session, "base64url"), keyBytes = Buffer.from(key2, "base64url");
  if (sessionBytes.length !== UDP_RELAY_SESSION_BYTES || keyBytes.length !== UDP_RELAY_KEY_BYTES) return null;
  return probe === true ? { session: sessionBytes, key: keyBytes, probe: true } : { session: sessionBytes, key: keyBytes };
}
var AgentNetUplink = class _AgentNetUplink extends EventEmitter2 {
  constructor(ws) {
    super();
    this.ws = ws;
    if (Object.getPrototypeOf(ws) === WebSocket.prototype) {
      this.executorClosed = new Promise((resolve, reject) => {
        this.rejectClose = reject;
        ws.once("close", () => {
          if (ws.readyState !== WebSocket.CLOSED) reject(new Error("AGENT_NET_CLOSE_UNVERIFIED"));
          else queueMicrotask(resolve);
        });
      });
      void this.executorClosed.catch(() => {
      });
    }
  }
  kind = "agent-net";
  sent = 0;
  deviceId = "";
  devices = [];
  notifications = false;
  delegations = [];
  delegationRequests = [];
  udp = null;
  reconnectRequested = false;
  receiver = null;
  pending = [];
  pendingBytes = 0;
  datagramGuard;
  setDatagramGuard(guard) {
    this.datagramGuard = guard;
  }
  queues = /* @__PURE__ */ new Map();
  queuedBytes = 0;
  scheduled = false;
  closing = false;
  executorClosed;
  rejectClose = () => {
  };
  static async open(url, header, verifyDirectory, factory, onUnexpectedResponse, onUpgradeResponse, instance) {
    const askUdp = udpCredentialsAllowed(url);
    const socketOptions = {
      headers: {
        authorization: header,
        ...askUdp ? { [UDP_RELAY_HEADER]: UDP_RELAY_VERSION } : {},
        ...instance ? { [INSTANCE_HEADER]: instance } : {}
      },
      maxPayload: MAX_CONTROL_BYTES
    };
    const ws = factory ? await factory(url, socketOptions) : new WebSocket(url, socketOptions);
    const uplink = new _AgentNetUplink(ws);
    return new Promise((resolve, reject) => {
      const terminate = () => {
        try {
          ws.terminate();
        } catch (error) {
          uplink.rejectClose(error);
          reject(error);
        }
      };
      const timer = setTimeout(() => {
        terminate();
        reject(new Error("AGENT_NET_HANDSHAKE_TIMEOUT"));
      }, 1e4);
      unrefTimer2(timer);
      let established = false;
      let ended;
      const fail = (error) => {
        clearTimeout(timer);
        uplink.rejectClose(error);
        if (!established) reject(error);
        else ended ??= /^[A-Z0-9_]{1,80}$/.test(error.message) ? error.message : "AGENT_NET_UPLINK_FAILED";
        terminate();
      };
      ws.on("error", fail);
      ws.once("upgrade", (response) => {
        onUpgradeResponse?.(response?.headers);
      });
      ws.once("unexpected-response", (_request, response) => {
        onUnexpectedResponse?.(response.statusCode, response.headers);
        response.resume();
        fail(new Error("AGENT_NET_UPGRADE_" + response.statusCode));
      });
      ws.on("close", (code, reason) => {
        clearTimeout(timer);
        if (!established) reject(new Error("AGENT_NET_CLOSED_" + code));
        uplink.emit("close", code, reason?.toString() || void 0, ended);
      });
      ws.on("message", (raw, binary) => {
        const bytes = Buffer.isBuffer(raw) ? raw : Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw);
        if (binary) {
          const frame = decodeDatagrams(bytes);
          if (!frame) {
            fail(new Error("INVALID_DATAGRAM_FRAME"));
            return;
          }
          for (const packet of frame.datagrams) {
            if (uplink.receiver) uplink.receiver(frame.deviceId, packet);
            else if (uplink.pending.length < 512 && uplink.pendingBytes + packet.length <= 1024 * 1024) {
              uplink.pending.push([frame.deviceId, packet.slice()]);
              uplink.pendingBytes += packet.length;
            }
          }
          return;
        }
        try {
          const message = JSON.parse(bytes.toString("utf8"));
          if (message.type === RECONNECT_NOTICE && established) {
            uplink.reconnectRequested = true;
            uplink.emit("reconnect");
            return;
          }
          if (!["hello", "directory"].includes(message.type) || !Array.isArray(message.devices)) throw new Error("INVALID_CONTROL");
          if (!Array.isArray(message.delegations)) throw new Error("INVALID_CONTROL");
          const requests = message.delegationRequests ?? [];
          if (!Array.isArray(requests)) throw new Error("INVALID_CONTROL");
          verifyDirectory(message.devices, message.delegations, requests);
          uplink.devices = message.devices;
          uplink.delegations = message.delegations;
          uplink.delegationRequests = requests;
          if (message.type === "hello") {
            if (message.protocolVersion !== 2 || established) throw new Error("INVALID_HELLO");
            uplink.deviceId = message.deviceId;
            uplink.notifications = message.notifications === true;
            uplink.udp = askUdp ? udpCredentials(message.udp) : null;
            established = true;
            clearTimeout(timer);
            resolve(uplink);
          } else uplink.emit("directory", message.devices);
        } catch (error) {
          fail(error instanceof Error ? error : new Error("INVALID_CONTROL"));
        }
      });
    });
  }
  send(deviceId, datagram) {
    if (this.ws.readyState !== WebSocket.OPEN || datagram.length === 0 || datagram.length > 65e3 || this.queuedBytes + datagram.length > 1024 * 1024 || this.queues.size >= 512) return;
    const existing = this.queues.get(deviceId) ?? [];
    existing.push(datagram.slice());
    this.queues.set(deviceId, existing);
    this.queuedBytes += datagram.length;
    if (this.scheduled) return;
    this.scheduled = true;
    setImmediate(() => {
      this.scheduled = false;
      const queues = this.queues;
      this.queues = /* @__PURE__ */ new Map();
      this.queuedBytes = 0;
      for (const [target, packets] of queues) {
        let batch = [];
        let size = 2 + Buffer.byteLength(target);
        const flush = () => {
          if (batch.length && this.ws.readyState === WebSocket.OPEN && this.ws.bufferedAmount <= 1024 * 1024 && this.datagramGuard?.(target) !== false) {
            try {
              this.ws.send(encodeDatagrams(target, batch));
              this.sent += batch.length;
            } catch {
            }
          }
          batch = [];
          size = 2 + Buffer.byteLength(target);
        };
        for (const packet of packets) {
          if (size + 2 + packet.length > MAX_FRAME_BYTES2) flush();
          batch.push(packet);
          size += packet.length + 2;
        }
        flush();
      }
    });
  }
  onDatagram(receiver) {
    this.receiver = receiver;
    for (const [id, packet] of this.pending) receiver(id, packet);
    this.pending = [];
    this.pendingBytes = 0;
  }
  presence(remoteControlEnabled, capabilities, metadata = {}) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({
      type: "presence",
      remoteControlEnabled,
      capabilities,
      platform: metadata.platform,
      app: metadata.app,
      appVersion: metadata.appVersion,
      busy: metadata.busy,
      deviceName: metadata.deviceName,
      ...typeof metadata.remoteDesktopEnabled === "boolean" ? { remoteDesktopEnabled: metadata.remoteDesktopEnabled } : {}
    }));
  }
  close() {
    this.pending = [];
    this.pendingBytes = 0;
    this.queues.clear();
    this.queuedBytes = 0;
    if (this.closing) return;
    this.closing = true;
    closeWebSocketGracefully(this.ws, this.rejectClose);
  }
};

// packages/agent-net/src/relayUdp.ts
var REGISTER_RETRY_MS = 1e3;
var REGISTER_SLOW_RETRY_MS = 5e3;
var SLOW_RETRY_AFTER_MS = 1e4;
var KEEPALIVE_MS = 15e3;
var ACTIVE_REFRESH_MS = 2e3;
var ACTIVE_WINDOW_MS = 5e3;
var UNACKED_DOWN_MS = 4e3;
var UNACKED_DOWN_MAX_MS = 8e3;
var ACK_FRESH_MS = 4e4;
var RESOLVE_REFRESH_MS = 5 * 6e4;
var RESOLVE_RETRY_FIRST_MS = 2e3;
var RESOLVE_RETRY_MAX_MS = 6e4;
var RESOLVE_WHEN_DOWN_MS = 3e4;
var MAX_PENDING_REGISTRATIONS = 16;
var PROBE_RETRY_MS = 1e3;
var PROBE_RETRY_MAX_MS = 2500;
var PROBE_TIMEOUT_MS = 2500;
var PROBE_TIMEOUT_MAX_MS = 6e3;
var PROBE_FRESH_MS = 3e3;
var DATA_SILENCE_MS = 4e3;
var DATA_SILENCE_MIN_RESENDS = 3;
var DATA_SILENCE_MIN_SPAN_MS = 1e3;
var STALL_WINDOW_MS = 6e4;
var STALL_COUNT = 2;
var RETRANSMIT_WINDOW_MS = 5e3;
var RETRANSMIT_MIN_SEGMENTS = 6;
var RETRANSMIT_MIN_SHARE = 0.25;
var HEALTHY_PEER_MIN_ACK_BYTES = 1200;
var HIGH_RTT_MS2 = 500;
var MIN_HEALTHY_PROGRESS_WINDOWS = 3;
var UNACKED_FLAP_WINDOW_MS = 12e4;
var UNACKED_FLAP_THRESHOLD = 3;
var RELAY_UDP_DATA_COOLDOWNS_MS = [3e4, 5 * 6e4, 30 * 6e4];
var RELAY_UDP_PROBE_COOLDOWNS_MS = [15e3, 3e4, 6e4, 12e4, 3e5];
var RelaySendCounters = class {
  last = /* @__PURE__ */ new WeakMap();
  nextId = 1;
  retransmitted = 0;
  sent = 0;
  acknowledgedBytes = 0;
  sample(connections) {
    const { retransmitted, sent, acknowledgedBytes } = this.sampleDetailed(connections);
    return { retransmitted, sent, acknowledgedBytes };
  }
  sampleDetailed(connections) {
    const peers = /* @__PURE__ */ new Map();
    for (const { key: key2, relay, retransmitted, sent, acknowledgedBytes } of connections) {
      const before = this.last.get(key2);
      const id = before?.id ?? this.nextId++;
      let relayRetransmitted = before?.relayRetransmitted ?? 0;
      let relaySent = before?.relaySent ?? 0;
      let relayAcknowledgedBytes = before?.relayAcknowledgedBytes ?? 0;
      if (before?.relay && relay) {
        const dRetrans = Math.max(0, retransmitted - before.retransmitted);
        const dSent = Math.max(0, sent - before.sent);
        const dAck = Math.max(0, acknowledgedBytes - before.acknowledgedBytes);
        this.retransmitted += dRetrans;
        this.sent += dSent;
        this.acknowledgedBytes += dAck;
        relayRetransmitted += dRetrans;
        relaySent += dSent;
        relayAcknowledgedBytes += dAck;
      }
      this.last.set(key2, { id, relay, retransmitted, sent, acknowledgedBytes, relayRetransmitted, relaySent, relayAcknowledgedBytes });
      if (relay) peers.set(id, { retransmitted: relayRetransmitted, sent: relaySent, acknowledgedBytes: relayAcknowledgedBytes });
    }
    return { retransmitted: this.retransmitted, sent: this.sent, acknowledgedBytes: this.acknowledgedBytes, peers };
  }
};
var RelayUdpPath = class {
  constructor(options) {
    this.options = options;
    void this.resolve();
    this.timer = setInterval(() => this.tick(), REGISTER_RETRY_MS);
    this.timer.unref?.();
  }
  server = null;
  preferAlternateServer = false;
  credentials = null;
  counter = 0n;
  upCounter = 0n;
  probeCounter = 0n;
  cookie = null;
  pending = /* @__PURE__ */ new Map();
  pendingProbes = /* @__PURE__ */ new Map();
  ackedAt = Number.NEGATIVE_INFINITY;
  lastVerifiedAt = Number.NEGATIVE_INFINITY;
  provenAddress = false;
  probeVerified = false;
  probeAckedAt = Number.NEGATIVE_INFINITY;
  probeTiming = null;
  probeLastSentAt = Number.NEGATIVE_INFINITY;
  rttSample = null;
  unackedSince = null;
  registeredAt = Number.NEGATIVE_INFINITY;
  sentAt = Number.NEGATIVE_INFINITY;
  hashes = /* @__PURE__ */ new Map();
  bySource = /* @__PURE__ */ new Map();
  timer;
  closed = false;
  resolving = false;
  resolvedAt = Number.NEGATIVE_INFINITY;
  nextResolveAt = Number.NEGATIVE_INFINITY;
  resolveRetryMs = RESOLVE_RETRY_FIRST_MS;
  silentSince = null;
  silentResends = 0;
  silentLastSend = Number.NEGATIVE_INFINITY;
  suspendedUntil = Number.NEGATIVE_INFINITY;
  suspendedFor = 0;
  suspensionReason = "data-silence";
  suspensions = 0;
  stalls = [];
  stalledPeers = /* @__PURE__ */ new Map();
  receivedUdpDatagrams = 0;
  healthySince = null;
  lastHealthyProgressAt = Number.NEGATIVE_INFINITY;
  healthyProgressWindows = 0;
  lastHealthyPeerAt = Number.NEGATIVE_INFINITY;
  unackedStreakAt = Number.NEGATIVE_INFINITY;
  lastTickUp = false;
  unackedFlaps = [];
  sendSamples = [];
  get probeSupported() {
    return this.credentials?.probe === true;
  }
  unackedDownMs() {
    const rtt = this.recentRttMs;
    if (rtt === null) return UNACKED_DOWN_MS;
    return Math.min(UNACKED_DOWN_MAX_MS, Math.max(UNACKED_DOWN_MS, Math.round(rtt * 8)));
  }
  get up() {
    const now = performance.now();
    return this.server !== null && this.credentials !== null && this.credentials === this.options.credentials() && now - this.ackedAt < ACK_FRESH_MS && (this.unackedSince === null || now - this.unackedSince < this.unackedDownMs()) && now >= this.suspendedUntil && (!this.probeSupported || this.probeVerified);
  }
  get suspension() {
    return performance.now() < this.suspendedUntil ? { reason: this.suspensionReason, cooldownMs: this.suspendedFor } : null;
  }
  get verifiedAt() {
    return this.lastVerifiedAt;
  }
  unackedDurationMs(now = performance.now()) {
    if (this.closed || !this.server || !this.credentials || this.credentials !== this.options.credentials()) return 0;
    return this.unackedSince === null ? 0 : Math.max(0, now - this.unackedSince);
  }
  probeRegistrationNow() {
    if (this.closed || !this.server || !this.credentials || this.credentials !== this.options.credentials()) return;
    const now = performance.now();
    if (now - this.registeredAt < REGISTER_RETRY_MS) return;
    this.register();
  }
  networkChanged() {
    if (this.closed) return;
    const now = performance.now();
    this.suspendedUntil = Number.NEGATIVE_INFINITY;
    this.suspensions = 0;
    this.lastTickUp = false;
    this.unackedFlaps = [];
    this.preferAlternateServer = false;
    this.stalls = [];
    this.stalledPeers.clear();
    this.silentSince = null;
    this.silentResends = 0;
    this.provenAddress = false;
    this.probeVerified = false;
    this.probeAckedAt = Number.NEGATIVE_INFINITY;
    this.probeTiming = null;
    this.pendingProbes.clear();
    this.pending.clear();
    this.ackedAt = Number.NEGATIVE_INFINITY;
    this.rttSample = null;
    this.unackedSince = null;
    this.registeredAt = Number.NEGATIVE_INFINITY;
    this.cookie = null;
    this.resolveRetryMs = RESOLVE_RETRY_FIRST_MS;
    this.resetSendWindow();
    this.nextResolveAt = now;
    void this.resolve();
    if (this.server && this.credentials) this.register();
  }
  noteStall(peerId) {
    if (!this.up) return;
    const now = performance.now();
    this.clearHealthyProgress();
    this.stalls = this.stalls.filter((at) => now - at < STALL_WINDOW_MS);
    for (const [id, at] of this.stalledPeers) {
      if (now - at >= STALL_WINDOW_MS) this.stalledPeers.delete(id);
    }
    this.stalls.push(now);
    if (peerId) this.stalledPeers.set(peerId, now);
    const multiPeer = this.stalledPeers.size >= 2;
    if (this.stalls.length >= STALL_COUNT || multiPeer) {
      this.stalls = [];
      this.reportAnomaly("request-timeouts", now, multiPeer);
    }
  }
  noteInbound(viaUdp) {
    this.silentSince = null;
    this.silentResends = 0;
    if (viaUdp) this.receivedUdpDatagrams++;
  }
  get rttMs() {
    return this.up ? this.recentRttMs : null;
  }
  get recentRttMs() {
    const sample = this.rttSample;
    return sample && this.credentials === this.options.credentials() && performance.now() - sample.ackedAt < ACK_FRESH_MS ? sample.ms : null;
  }
  recordRtt(sent, now) {
    const ms = Math.round(now - sent.at);
    if (this.rttSample && sent.sampleAtSend !== this.rttSample && ms > this.rttSample.ms) return;
    this.rttSample = { ms, ackedAt: now };
  }
  send(relayId, datagram) {
    if (!this.up) return false;
    const now = performance.now();
    this.sentAt = now;
    if (this.silentSince === null) {
      this.silentSince = now;
      this.silentResends = 0;
    } else this.silentResends += 1;
    this.silentLastSend = now;
    this.upCounter += 1n;
    this.options.sendUdp(this.server, encodeUdpUp(this.credentials, this.upCounter, this.hash(relayId), datagram));
    return true;
  }
  intercept(datagram) {
    if (!isUdpRelayPacket(datagram)) return false;
    const credentials = this.credentials;
    if (!credentials) return true;
    if (datagram[0] === UDP_RELAY_REGISTER_ACK) {
      const ack = verifyUdpRegisterAck(datagram, credentials);
      if (!ack) return true;
      this.acknowledge(ack.counter, ack.proven, ack.cookie);
      return true;
    }
    if (datagram[0] === UDP_RELAY_PROBE_ACK) {
      const ack = verifyUdpProbeAck(datagram, credentials);
      if (!ack) return true;
      this.acknowledgeProbe(ack.counter);
      return true;
    }
    if (datagram[0] === UDP_RELAY_DOWN) {
      const down = verifyUdpDown(datagram, credentials.key);
      if (!down) return true;
      this.lastVerifiedAt = performance.now();
      const source = this.peerFor(down.srcHash.toString("hex"));
      if (source) {
        this.noteInbound(true);
        this.options.deliver(source, down.datagram);
      }
    }
    return true;
  }
  close() {
    this.closed = true;
    clearInterval(this.timer);
  }
  acknowledge(counter, proven, cookie) {
    const now = performance.now();
    const sent = this.pending.get(counter);
    if (!sent || now - sent.at >= this.unackedDownMs()) return;
    const wasUp = this.up;
    let oldest = null;
    for (const [pendingCounter, registration] of this.pending) {
      if (pendingCounter <= counter) this.pending.delete(pendingCounter);
      else if (oldest === null || registration.at < oldest) oldest = registration.at;
    }
    this.ackedAt = now;
    this.lastVerifiedAt = now;
    this.recordRtt(sent, now);
    this.unackedSince = oldest;
    this.cookie = cookie;
    this.provenAddress = proven;
    if (!wasUp && this.up) this.resetSendWindow();
    const sameCookie = !!sent.cookie && Buffer.from(sent.cookie).equals(cookie);
    if (this.probeSupported && proven && !this.probeVerified && now >= this.suspendedUntil && this.probeTiming === null) {
      this.startProbe(now);
      return;
    }
    if (!proven && !sameCookie) this.register();
    else if (now >= this.suspendedUntil && !wasUp && this.up) this.register();
  }
  acknowledgeProbe(counter) {
    const now = performance.now();
    const timing = this.probeTiming;
    const sent = this.pendingProbes.get(counter);
    if (!timing || !sent || now - timing.startedAt >= timing.timeoutMs) return;
    const wasUp = this.up;
    this.pendingProbes.clear();
    this.probeTiming = null;
    this.probeAckedAt = now;
    this.lastVerifiedAt = now;
    this.recordRtt(sent, now);
    this.probeVerified = true;
    this.suspendedUntil = Number.NEGATIVE_INFINITY;
    this.silentSince = null;
    this.silentResends = 0;
    this.stalls = [];
    this.stalledPeers.clear();
    this.unackedStreakAt = Number.NEGATIVE_INFINITY;
    this.resetSendWindow();
    if (!wasUp && this.up) this.register();
  }
  startProbe(now) {
    if (!this.server || !this.credentials || !this.probeSupported) return;
    const rtt = this.recentRttMs ?? 0;
    const retryMs = Math.min(PROBE_RETRY_MAX_MS, Math.max(PROBE_RETRY_MS, Math.round(rtt * 1.5)));
    const timeoutMs = Math.min(PROBE_TIMEOUT_MAX_MS, Math.max(PROBE_TIMEOUT_MS, rtt * 3 + retryMs));
    this.probeTiming = { startedAt: now, retryMs, timeoutMs };
    this.sendProbe(now);
  }
  sendProbe(now) {
    if (!this.server || !this.credentials) return;
    this.probeLastSentAt = now;
    this.probeCounter += 1n;
    this.pendingProbes.set(this.probeCounter, { at: now, sampleAtSend: this.rttSample });
    if (this.pendingProbes.size > MAX_PENDING_REGISTRATIONS) this.pendingProbes.delete(this.pendingProbes.keys().next().value);
    this.options.sendUdp(this.server, encodeUdpProbe(this.credentials, this.probeCounter));
  }
  reportAnomaly(reason, now, multiPeer = false) {
    if (!this.probeSupported) {
      if (reason === "request-timeouts" && !multiPeer && now - this.lastHealthyPeerAt <= RETRANSMIT_WINDOW_MS) {
        this.stalls = [];
        return;
      }
      this.suspend(reason, now);
      return;
    }
    this.silentSince = null;
    this.silentResends = 0;
    this.stalls = [];
    this.stalledPeers.clear();
    this.unackedStreakAt = Number.NEGATIVE_INFINITY;
    if (now - this.probeAckedAt < PROBE_FRESH_MS) {
      this.resetSendWindow();
      return;
    }
    this.clearHealthyProgress();
    if (this.probeTiming === null) this.startProbe(now);
  }
  async resolve() {
    if (this.closed || this.resolving) return;
    const [host, port] = splitHostPort(this.options.server);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      this.nextResolveAt = Number.POSITIVE_INFINITY;
      return;
    }
    this.resolving = true;
    try {
      const candidates = this.options.resolveHosts ? await this.options.resolveHosts(host) : this.options.resolveHost ? [await this.options.resolveHost(host)] : await resolveUdpHosts(host);
      if (this.closed) return;
      const now = performance.now();
      const unackedDown = this.unackedSince !== null && now - this.unackedSince >= this.unackedDownMs();
      const preferAlt = this.preferAlternateServer || unackedDown;
      const address = selectRelayServerAddress(this.server?.port === port ? this.server.address : null, candidates, preferAlt);
      if (!address) throw new Error(`NO_UDP_HOST_ADDRESS: ${host}`);
      this.resolvedAt = now;
      this.nextResolveAt = now + RESOLVE_REFRESH_MS;
      this.resolveRetryMs = RESOLVE_RETRY_FIRST_MS;
      if (this.server?.address === address && this.server.port === port) {
        if (preferAlt && candidates.length <= 1) this.preferAlternateServer = false;
        return;
      }
      this.server = { address, port };
      this.preferAlternateServer = false;
      this.resetRegistration();
      this.tick();
    } catch {
      this.nextResolveAt = performance.now() + this.resolveRetryMs;
      this.resolveRetryMs = Math.min(RESOLVE_RETRY_MAX_MS, this.resolveRetryMs * 2);
    } finally {
      this.resolving = false;
    }
  }
  resetRegistration() {
    this.resetSendWindow();
    this.silentSince = null;
    this.silentResends = 0;
    this.stalls = [];
    this.stalledPeers.clear();
    this.cookie = null;
    this.provenAddress = false;
    this.probeVerified = false;
    this.probeAckedAt = Number.NEGATIVE_INFINITY;
    this.probeTiming = null;
    this.pendingProbes.clear();
    this.pending.clear();
    this.ackedAt = Number.NEGATIVE_INFINITY;
    this.rttSample = null;
    this.unackedSince = null;
    this.registeredAt = Number.NEGATIVE_INFINITY;
  }
  tick() {
    if (this.closed) return;
    const now = performance.now();
    const downTooLong = this.server !== null && this.credentials !== null && !this.up && now >= this.suspendedUntil && now - this.resolvedAt >= RESOLVE_WHEN_DOWN_MS && (this.unackedSince === null || now - this.unackedSince >= RESOLVE_WHEN_DOWN_MS);
    const canRefreshEarly = downTooLong && this.resolveRetryMs === RESOLVE_RETRY_FIRST_MS;
    if (!this.resolving && (now >= this.nextResolveAt || canRefreshEarly)) void this.resolve();
    if (!this.server) return;
    const current = this.options.credentials();
    if (current !== this.credentials) {
      this.credentials = current;
      this.counter = 0n;
      this.upCounter = 0n;
      this.probeCounter = 0n;
      this.resetRegistration();
    }
    if (!current) return;
    const isUpNow = this.up;
    if (this.lastTickUp && !isUpNow && now >= this.suspendedUntil) {
      this.unackedFlaps = this.unackedFlaps.filter((at) => now - at < UNACKED_FLAP_WINDOW_MS);
      this.unackedFlaps.push(now);
      if (this.unackedFlaps.length >= UNACKED_FLAP_THRESHOLD) {
        this.unackedFlaps = [];
        this.lastTickUp = false;
        this.suspend("unacked-sends", now);
        return;
      }
    }
    this.lastTickUp = isUpNow;
    const probe = this.probeTiming;
    if (probe) {
      if (now - probe.startedAt >= probe.timeoutMs) {
        this.suspend("probe-failed", now);
        return;
      }
      if (now - this.probeLastSentAt >= probe.retryMs) this.sendProbe(now);
    }
    if (this.silentSince !== null && this.up && now - this.silentSince >= DATA_SILENCE_MS && this.silentResends >= DATA_SILENCE_MIN_RESENDS && this.silentLastSend - this.silentSince >= DATA_SILENCE_MIN_SPAN_MS) {
      this.reportAnomaly("data-silence", now);
      if (!this.up) return;
    }
    if (this.up) this.observeSendWindow(now);
    if (now < this.suspendedUntil) {
      if (now - this.registeredAt >= KEEPALIVE_MS) this.register();
      return;
    }
    if (this.suspendedUntil > Number.NEGATIVE_INFINITY) {
      const expiredAt = this.suspendedUntil;
      this.suspendedUntil = Number.NEGATIVE_INFINITY;
      if (this.preferAlternateServer && !this.resolving) this.nextResolveAt = now;
      if (!this.probeSupported && this.registeredAt < expiredAt) {
        this.register();
        return;
      }
    }
    if (this.probeSupported && !this.probeVerified) {
      const regInterval = this.unackedSince !== null || !this.provenAddress ? this.unackedSince !== null && now - this.unackedSince >= SLOW_RETRY_AFTER_MS ? REGISTER_SLOW_RETRY_MS : REGISTER_RETRY_MS : KEEPALIVE_MS;
      if (now - this.registeredAt >= regInterval) this.register();
      if (this.provenAddress && now - this.ackedAt < ACK_FRESH_MS && this.probeTiming === null) this.startProbe(now);
      return;
    }
    const interval = this.unackedSince !== null || !this.up ? this.unackedSince !== null && now - this.unackedSince >= SLOW_RETRY_AFTER_MS ? REGISTER_SLOW_RETRY_MS : REGISTER_RETRY_MS : now - this.sentAt < ACTIVE_WINDOW_MS ? ACTIVE_REFRESH_MS : KEEPALIVE_MS;
    if (now - this.registeredAt >= interval) this.register();
  }
  observeSendWindow(now) {
    const counters = this.options.relayedSendCounters?.();
    if (!counters) return;
    const last = this.sendSamples.at(-1);
    if (last && (now - last.at >= RETRANSMIT_WINDOW_MS || counters.retransmitted < last.retransmitted || counters.sent < last.sent || counters.acknowledgedBytes < last.acknowledgedBytes)) {
      this.sendSamples.length = 0;
      this.unackedStreakAt = Number.NEGATIVE_INFINITY;
    }
    this.sendSamples.push({ at: now, received: this.receivedUdpDatagrams, ...counters });
    while (this.sendSamples.length > 1 && now - this.sendSamples[1].at >= RETRANSMIT_WINDOW_MS) this.sendSamples.shift();
    const first = this.sendSamples[0];
    if (now - first.at < RETRANSMIT_WINDOW_MS) return;
    const retransmitted = counters.retransmitted - first.retransmitted;
    const sent = counters.sent - first.sent;
    const acked = counters.acknowledgedBytes - first.acknowledgedBytes;
    const { healthyPeers, degradedPeers } = this.classifyRelayedPeers(first.peers, counters.peers);
    const anotherPeerHealthy = (counters.peers?.size ?? 0) >= 2 && healthyPeers > 0 && degradedPeers <= 1;
    if (anotherPeerHealthy) this.lastHealthyPeerAt = now;
    else if (degradedPeers >= 2) this.lastHealthyPeerAt = Number.NEGATIVE_INFINITY;
    const highRetransmit = retransmitted >= RETRANSMIT_MIN_SEGMENTS && retransmitted >= RETRANSMIT_MIN_SHARE * Math.max(sent, 1);
    if (highRetransmit && !anotherPeerHealthy) {
      this.clearHealthyProgress();
      const highRtt = (this.recentRttMs ?? 0) >= HIGH_RTT_MS2;
      if (acked === 0 && !highRtt) {
        this.reportAnomaly("unacked-sends", now, degradedPeers >= 2);
        return;
      }
      if (this.unackedStreakAt === Number.NEGATIVE_INFINITY) {
        this.unackedStreakAt = now;
      } else if (now - this.unackedStreakAt >= RETRANSMIT_WINDOW_MS) {
        this.unackedStreakAt = Number.NEGATIVE_INFINITY;
        this.reportAnomaly("unacked-sends", now, degradedPeers >= 2);
      }
      return;
    }
    this.unackedStreakAt = Number.NEGATIVE_INFINITY;
    if (this.suspensions === 0) return;
    if (sent > 0 && acked === 0) {
      this.clearHealthyProgress();
      return;
    }
    const bidirectionalProgress = this.sentAt > first.at && this.receivedUdpDatagrams > first.received && acked > 0;
    if (!bidirectionalProgress) return;
    if (this.lastHealthyProgressAt !== Number.NEGATIVE_INFINITY && (now - this.lastHealthyProgressAt < RETRANSMIT_WINDOW_MS || this.sentAt < this.lastHealthyProgressAt + RETRANSMIT_WINDOW_MS)) {
      return;
    }
    this.healthySince ??= now;
    this.lastHealthyProgressAt = now;
    this.healthyProgressWindows += 1;
    if (this.healthyProgressWindows >= MIN_HEALTHY_PROGRESS_WINDOWS && this.lastHealthyProgressAt - this.healthySince >= STALL_WINDOW_MS) {
      this.suspensions = 0;
      this.unackedFlaps = [];
      this.preferAlternateServer = false;
      this.clearHealthyProgress();
    }
  }
  classifyRelayedPeers(first, current) {
    if (!first || !current || current.size === 0) return { healthyPeers: 0, degradedPeers: 0 };
    let healthyPeers = 0;
    let degradedPeers = 0;
    for (const [id, nowPeer] of current) {
      const prevPeer = first.get(id);
      if (!prevPeer) continue;
      const dAck = nowPeer.acknowledgedBytes - prevPeer.acknowledgedBytes;
      const dRetrans = nowPeer.retransmitted - prevPeer.retransmitted;
      const dSent = nowPeer.sent - prevPeer.sent;
      const peerDegraded = dRetrans >= RETRANSMIT_MIN_SEGMENTS && dRetrans >= RETRANSMIT_MIN_SHARE * Math.max(dSent, 1) || dSent >= RETRANSMIT_MIN_SEGMENTS && dAck <= 0;
      if (peerDegraded) degradedPeers += 1;
      else if (dAck >= HEALTHY_PEER_MIN_ACK_BYTES) healthyPeers += 1;
    }
    return { healthyPeers, degradedPeers };
  }
  clearHealthyProgress() {
    this.healthySince = null;
    this.lastHealthyProgressAt = Number.NEGATIVE_INFINITY;
    this.healthyProgressWindows = 0;
  }
  resetSendWindow() {
    this.sendSamples.length = 0;
    this.lastHealthyPeerAt = Number.NEGATIVE_INFINITY;
    this.unackedStreakAt = Number.NEGATIVE_INFINITY;
    this.clearHealthyProgress();
  }
  suspend(reason, now) {
    const cooldowns = this.probeSupported ? RELAY_UDP_PROBE_COOLDOWNS_MS : RELAY_UDP_DATA_COOLDOWNS_MS;
    this.suspendedFor = cooldowns[Math.min(this.suspensions, cooldowns.length - 1)];
    this.suspensionReason = reason;
    this.suspensions += 1;
    this.suspendedUntil = now + this.suspendedFor;
    this.preferAlternateServer = true;
    this.probeVerified = false;
    this.probeTiming = null;
    this.pendingProbes.clear();
    this.silentSince = null;
    this.silentResends = 0;
    this.stalls = [];
    this.stalledPeers.clear();
    this.resetSendWindow();
    this.register();
  }
  register() {
    if (!this.server || !this.credentials) return;
    const now = performance.now();
    const receiving = this.up;
    this.registeredAt = now;
    this.unackedSince ??= now;
    this.counter += 1n;
    this.pending.set(this.counter, { at: now, cookie: this.cookie, sampleAtSend: this.rttSample });
    if (this.pending.size > MAX_PENDING_REGISTRATIONS) this.pending.delete(this.pending.keys().next().value);
    this.options.sendUdp(this.server, encodeUdpRegister(this.credentials, this.counter, receiving, this.cookie));
  }
  hash(relayId) {
    let hash = this.hashes.get(relayId);
    if (!hash) {
      hash = udpRelayPeerHash(relayId);
      this.hashes.set(relayId, hash);
    }
    return hash;
  }
  peerFor(sourceHex) {
    const known = this.bySource.get(sourceHex);
    if (known !== void 0) return known;
    const next = /* @__PURE__ */ new Map();
    for (const id of this.options.peers()) next.set(this.hash(id).toString("hex"), id);
    this.bySource = next;
    return next.get(sourceHex);
  }
};

// packages/agent-net/src/webrtcOverlay.ts
var AGENT_NET_WEBRTC_CAPABILITY = "webrtc-datagram-v1";
var AGENT_NET_WEBRTC_RESPONDER_CAPABILITY = "webrtc-responder-v1";
var AGENT_NET_WEBRTC_MAX_SDP_BYTES = 24576;
var AGENT_NET_WEBRTC_CONTROL_MAX_BYTES = 32768;
var MAX_OUTBOUND_SIGNAL_LINE_BYTES = AGENT_NET_WEBRTC_CONTROL_MAX_BYTES - 2048;
var AGENT_NET_WEBRTC_MAX_DATAGRAM_BYTES = 16384;
var textEncoder = new TextEncoder();
var RTC_FRAME_DATAGRAM = 0;
var RTC_FRAME_PING = 1;
var RTC_FRAME_PONG = 2;
var RTC_FRAME_ACTIVE = 3;
function isNoiseHandshakeDatagram(datagram) {
  const type = datagram[0];
  return datagram.byteLength > 0 && (type === 129 || type === 130 || type === 131);
}
var DEFAULT_CLOUDFLARE_STUN_SERVERS = Object.freeze([
  Object.freeze({ urls: ["stun:stun.cloudflare.com:3478"] })
]);
var AGENT_NET_RTC_CAPACITY_ERROR = "RTC_CAPACITY";
function isAgentNetRtcCapacityError(error) {
  return error instanceof Error && error.message === AGENT_NET_RTC_CAPACITY_ERROR;
}
var RTC_UNAVAILABLE_ERRORS = /* @__PURE__ */ new Set([
  "RTC_UNAVAILABLE",
  "RTC_RUNTIME_UNAVAILABLE",
  "RTC_RUNTIME_CLOSED",
  "RTC_SESSION_CLOSED"
]);
function runtimeFailureReason(error) {
  if (isAgentNetRtcCapacityError(error)) return "runtime-capacity";
  return error instanceof Error && RTC_UNAVAILABLE_ERRORS.has(error.message) ? "runtime-unavailable" : null;
}
function isRuntimeFailureReason(reason) {
  return reason === "runtime-capacity" || reason === "runtime-unavailable";
}
var RETRY_MEMORY_MS = 30 * 6e4;
var ICE_URL_RE = /^(stun|turn|turns):([a-zA-Z0-9.-]+):(\d{1,5})(\?transport=(udp|tcp))?$/;
var IPV4_LITERAL_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
var ATTEMPT_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
var INITIAL_RETRY_MAX_MS = 6e4;
var ALLOWED_EXACT_ICE_HOSTS = /* @__PURE__ */ new Set([
  "stun.cloudflare.com",
  "turn.cloudflare.com"
]);
var ALLOWED_ICE_HOST_SUFFIXES = [
  ".turn.cloudflare.com",
  ".cindy.app",
  ".cindy.com.cn"
];
function isAllowedIceHostname(host) {
  const lower = host.toLowerCase();
  if (!lower || lower.length > 253 || IPV4_LITERAL_RE.test(lower)) return false;
  if (lower.split(".").some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    return false;
  }
  if (ALLOWED_EXACT_ICE_HOSTS.has(lower)) return true;
  return ALLOWED_ICE_HOST_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}
function validateAgentNetIceServers(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 4) return [];
  const valid = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return [];
    const entry = raw;
    const rawUrls = typeof entry.urls === "string" ? [entry.urls] : entry.urls;
    if (!Array.isArray(rawUrls) || rawUrls.length === 0 || rawUrls.length > 8) return [];
    const urls = [];
    let needsAuth = false;
    for (const item of rawUrls) {
      if (typeof item !== "string" || item.length === 0 || item.length > 512) return [];
      const match = ICE_URL_RE.exec(item);
      if (!match) return [];
      const scheme = match[1];
      const host = match[2];
      const port = Number(match[3]);
      const query = match[4];
      const transport = match[5];
      if (!Number.isInteger(port) || port < 1 || port > 65535) return [];
      if (!isAllowedIceHostname(host)) return [];
      if (scheme === "stun" && query) return [];
      if (scheme === "turns" && query && transport !== "tcp") return [];
      if (scheme === "turn" || scheme === "turns") needsAuth = true;
      urls.push(item);
    }
    if (needsAuth) {
      if (typeof entry.username !== "string" || entry.username.length === 0 || entry.username.length > 256 || typeof entry.credential !== "string" || entry.credential.length === 0 || entry.credential.length > 256) {
        return [];
      }
      valid.push({ urls, username: entry.username, credential: entry.credential });
    } else {
      valid.push({ urls });
    }
  }
  return valid;
}
function selectRelayTlsIceServers(servers) {
  const tiers = [[], [], [], []];
  const stunUrls = [];
  const seenStun = /* @__PURE__ */ new Set();
  for (const server of servers) {
    const rawUrls = Array.isArray(server.urls) ? server.urls : [];
    const hasAuth = typeof server.username === "string" && server.username.length > 0 && typeof server.credential === "string" && server.credential.length > 0;
    const perTier = [[], [], [], []];
    const seenPerTier = [/* @__PURE__ */ new Set(), /* @__PURE__ */ new Set(), /* @__PURE__ */ new Set(), /* @__PURE__ */ new Set()];
    for (const url of rawUrls) {
      if (typeof url !== "string") continue;
      const match = ICE_URL_RE.exec(url);
      if (!match) continue;
      const scheme = match[1];
      const host = match[2];
      const port = Number(match[3]);
      const query = match[4];
      const transport = match[5];
      if (!Number.isInteger(port) || port < 1 || port > 65535 || !isAllowedIceHostname(host)) continue;
      if (scheme === "stun") {
        if (!query && !seenStun.has(url) && stunUrls.length < 8) {
          seenStun.add(url);
          stunUrls.push(url);
        }
        continue;
      }
      if (!hasAuth) continue;
      if (scheme === "turns" && query && transport !== "tcp") continue;
      let tier = -1;
      if (scheme === "turns" && port === 443) tier = 0;
      else if (scheme === "turns") tier = 1;
      else if (scheme === "turn" && transport === "tcp" && (port === 443 || port === 80)) tier = 2;
      else if (scheme === "turn" && transport === "tcp") tier = 3;
      if (tier >= 0 && !seenPerTier[tier].has(url) && perTier[tier].length < 8) {
        seenPerTier[tier].add(url);
        perTier[tier].push(url);
      }
    }
    for (let i = 0; i < 4; i += 1) {
      if (perTier[i].length > 0 && tiers[i].length < 4) {
        tiers[i].push({
          urls: perTier[i],
          username: server.username,
          credential: server.credential
        });
      }
    }
  }
  const chosen = tiers.find((bucket) => bucket.length > 0);
  if (!chosen) return null;
  const local = chosen.slice(0, 4);
  const remote = stunUrls.length > 0 ? [{ urls: stunUrls }, ...local.slice(0, 3)] : local.slice(0, 4);
  return { local, remote };
}
function isTcpHostCandidateLine(line) {
  if (!line.startsWith("a=candidate:")) return false;
  const parts = line.slice("a=candidate:".length).trim().split(/\s+/);
  if (parts.length < 8) return false;
  return parts[2].toLowerCase() === "tcp" && parts[6].toLowerCase() === "typ" && parts[7].toLowerCase() === "host";
}
function stripTcpHostCandidatesFromSdp(sdp) {
  if (!sdp.includes("a=candidate:")) return sdp;
  const eol = sdp.includes("\r\n") ? "\r\n" : "\n";
  const hasTrailingEol = sdp.endsWith("\n");
  const lines = sdp.split(/\r?\n/);
  if (hasTrailingEol) lines.pop();
  let changed = false;
  const filtered = [];
  for (const line of lines) {
    if (isTcpHostCandidateLine(line)) {
      changed = true;
      continue;
    }
    filtered.push(line);
  }
  if (!changed) return sdp;
  return filtered.join(eol) + (hasTrailingEol ? eol : "");
}
function parseAgentNetRtcSignal(value) {
  if (!value || typeof value !== "object") return null;
  const v = value;
  if (v.v !== 1 || typeof v.id !== "string" || !ATTEMPT_ID_RE.test(v.id)) return null;
  if (v.action === "close") {
    return { v: 1, id: v.id, action: "close", ...v.reason === "capacity" ? { reason: "capacity" } : {} };
  }
  if (v.action === "answer") {
    if (typeof v.sdp !== "string" || v.sdp.length === 0 || v.sdp.length > AGENT_NET_WEBRTC_MAX_SDP_BYTES) return null;
    return { v: 1, id: v.id, action: "answer", sdp: v.sdp };
  }
  if (v.action === "offer") {
    if (typeof v.sdp !== "string" || v.sdp.length === 0 || v.sdp.length > AGENT_NET_WEBRTC_MAX_SDP_BYTES) return null;
    const iceServers = v.iceServers !== void 0 ? validateAgentNetIceServers(v.iceServers) : void 0;
    return {
      v: 1,
      id: v.id,
      action: "offer",
      sdp: v.sdp,
      ...iceServers && iceServers.length > 0 ? { iceServers } : {}
    };
  }
  return null;
}
function encodeRtcFrame(kind, payload) {
  const frame = new Uint8Array(1 + payload.byteLength);
  frame[0] = kind;
  frame.set(payload, 1);
  return frame;
}
function encodeRtcPing(nonce) {
  return encodeRtcFrame(RTC_FRAME_PING, nonce);
}
function encodeRtcPong(nonce) {
  return encodeRtcFrame(RTC_FRAME_PONG, nonce);
}
function encodeRtcActive(active) {
  const frame = new Uint8Array(2);
  frame[0] = RTC_FRAME_ACTIVE;
  frame[1] = active ? 1 : 0;
  return frame;
}
function makePingNonce(seq) {
  const buf = new Uint8Array(8);
  const view = new DataView(buf.buffer);
  view.setUint32(0, seq >>> 0, false);
  view.setUint32(4, Math.floor(Math.random() * 4294967295) >>> 0, false);
  return buf;
}
function nonceKey(bytes) {
  if (bytes.byteLength !== 8) return "";
  const view = new DataView(bytes.buffer, bytes.byteOffset, 8);
  return `${view.getUint32(0, false)}:${view.getUint32(4, false)}`;
}
function unrefTimer3(timer) {
  timer.unref?.();
}
var HIGH_RTT_CONFIRMATION_MS = 220;
var SLOW_WEBRTC_SIGNAL_MS = 1500;
var SLOW_WEBRTC_CLOSE_MS = 200;
var RELAY_TLS_STICKY_MS = 10 * 6e4;
var RELAY_TLS_FAST_RETRY_MS = 1e3;
var RELAY_TLS_MAX_CONSECUTIVE_FAILURES = 2;
var POST_ANSWER_HIGH_RTT_THRESHOLD_MS = 800;
var POST_ANSWER_MAX_TIMEOUT_MS = 25e3;
var POST_ANSWER_RTT_MULTIPLIER = 10;
var DIRECT_UDP_FALLBACK_GRACE_MS = 2500;
var DEGRADED_RTT_MARGIN_MS = 50;
var DEGRADED_RTT_CONSECUTIVE_PONGS = 2;
var SEND_DROP_LOG_INTERVAL_MS = 5e3;
var PAIR_TYPE_RE = /^(host|srflx|prflx|relay)-(host|srflx|prflx|relay)$/;
function sanitizePairType(value) {
  return typeof value === "string" && PAIR_TYPE_RE.test(value) ? value : null;
}
var AgentNetWebRtcOverlay = class {
  constructor(options) {
    this.options = options;
    this.detachedRetries = options.retryMemory ?? /* @__PURE__ */ new Map();
    this.rttHysteresisMs = options.rttHysteresisMs ?? 15;
    this.hasExplicitNegotiationTimeout = options.negotiationTimeoutMs !== void 0;
    this.negotiationTimeoutMs = options.negotiationTimeoutMs ?? 15e3;
    this.pingIntervalMs = options.pingIntervalMs ?? 5e3;
    this.pingTimeoutMs = options.pingTimeoutMs ?? 3500;
    this.retryBaseMs = options.retryBaseMs ?? 5e3;
    this.retryMaxMs = options.retryMaxMs ?? 9e5;
    this.slowerRetryMs = options.slowerRetryMs ?? 6e4;
    this.stableResetMs = typeof options.stableResetMs === "number" && Number.isFinite(options.stableResetMs) ? Math.max(0, options.stableResetMs) : 3e4;
    this.verifySamples = typeof options.verifySamples === "number" && Number.isInteger(options.verifySamples) && options.verifySamples >= 1 ? options.verifySamples : 3;
    this.offerStaggerMs = typeof options.offerStaggerMs === "number" && Number.isFinite(options.offerStaggerMs) ? Math.max(0, options.offerStaggerMs) : 250;
    this.directUdpFallbackGraceMs = typeof options.directUdpFallbackGraceMs === "number" && Number.isFinite(options.directUdpFallbackGraceMs) ? Math.max(0, options.directUdpFallbackGraceMs) : DIRECT_UDP_FALLBACK_GRACE_MS;
    this.degradedRttMarginMs = typeof options.degradedRttMarginMs === "number" && Number.isFinite(options.degradedRttMarginMs) ? Math.max(0, options.degradedRttMarginMs) : DEGRADED_RTT_MARGIN_MS;
    this.now = options.now ?? (() => performance.now());
    this.offAvailability = options.runtime.onAvailabilityChanged?.((available) => {
      this.handleAvailabilityChanged(available);
    }) ?? null;
  }
  peers = /* @__PURE__ */ new Map();
  detachedRetries;
  rttHysteresisMs;
  negotiationTimeoutMs;
  hasExplicitNegotiationTimeout;
  pingIntervalMs;
  pingTimeoutMs;
  retryBaseMs;
  retryMaxMs;
  slowerRetryMs;
  stableResetMs;
  verifySamples;
  offerStaggerMs;
  directUdpFallbackGraceMs;
  degradedRttMarginMs;
  now;
  offAvailability;
  closed = false;
  networkEpoch = 0;
  nextAttemptSeq = 0;
  nextPingSeq = 0;
  offersInFlight = 0;
  nextOfferSlotAt = 0;
  capabilityMessage() {
    return {
      rtc: this.options.role === "responder" ? [AGENT_NET_WEBRTC_CAPABILITY, AGENT_NET_WEBRTC_RESPONDER_CAPABILITY] : [AGENT_NET_WEBRTC_CAPABILITY]
    };
  }
  attachPeer(deviceId, port) {
    if (this.closed) return;
    const nowMs = this.now();
    const existing = this.peers.get(deviceId);
    const preservedGraceUntil = existing?.directUdpGraceUntil !== null && existing?.directUdpGraceUntil !== void 0 && existing.directUdpGraceUntil > nowMs ? existing.directUdpGraceUntil : null;
    if (existing) {
      this.rememberRetry(existing);
      this.cleanupPeer(existing, true);
    }
    const saved = this.detachedRetries.get(deviceId);
    this.detachedRetries.delete(deviceId);
    const hasRetry = saved !== void 0 && (saved.failures > 0 || (saved.slowerFailures ?? 0) > 0 || (saved.runtimeFailures ?? 0) > 0) && nowMs - saved.retryAt < RETRY_MEMORY_MS;
    const directPreferred = port.isDirectPreferred?.() === true || hasRetry && saved.directPreferred === true;
    const hasRelayTls = !directPreferred && saved !== void 0 && typeof saved.relayTlsUntil === "number" && saved.relayTlsUntil > nowMs;
    const retryAt = hasRetry ? saved.retryAt : null;
    const peer = {
      deviceId,
      port,
      capable: false,
      peerResponds: false,
      relayPreferred: port.isRelayPreferred?.() === true,
      directPreferred,
      directUdpAvailable: port.isDirectUdp?.() === true,
      directUdpGraceUntil: preservedGraceUntil,
      active: false,
      route: null,
      rttMs: null,
      failures: hasRetry ? saved.failures : 0,
      slowerFailures: hasRetry ? saved.slowerFailures ?? 0 : 0,
      runtimeFailures: hasRetry ? saved.runtimeFailures ?? 0 : 0,
      negotiationFailures: hasRetry ? saved.negotiationFailures : 0,
      retryAt,
      icePolicyMode: hasRelayTls ? "relay-tls" : "all",
      relayTlsUntil: hasRelayTls ? saved.relayTlsUntil : null,
      relayTlsFailures: hasRelayTls ? saved.relayTlsFailures ?? 0 : 0,
      relayTlsFastRetryUsed: hasRelayTls,
      responderCooldownUntil: 0,
      attempt: null,
      retryTimer: null
    };
    this.peers.set(deviceId, peer);
    try {
      port.sendControl(this.capabilityMessage());
    } catch {
    }
  }
  detachPeer(deviceId, port) {
    const peer = this.peers.get(deviceId);
    if (!peer) return;
    if (port && peer.port !== port) return;
    this.peers.delete(deviceId);
    this.rememberRetry(peer);
    this.cleanupPeer(peer, false);
  }
  interruptedRetryAt(peer, nowMs) {
    if (!peer.attempt) return null;
    if (peer.runtimeFailures > 0) return nowMs + this.computeRuntimeRetryDelayMs(peer.runtimeFailures);
    if (peer.failures > 0) return nowMs + this.computeFailureRetryDelayMs(peer.failures, "");
    if (peer.slowerFailures > 0) return nowMs + this.computeSlowerRetryDelayMs(peer.slowerFailures);
    return null;
  }
  rememberRetry(peer) {
    const {
      deviceId,
      failures,
      slowerFailures,
      runtimeFailures,
      negotiationFailures,
      directPreferred,
      icePolicyMode,
      relayTlsUntil,
      relayTlsFailures
    } = peer;
    this.detachedRetries.delete(deviceId);
    if (this.options.role !== "initiator") return;
    const nowMs = this.now();
    const pendingRetryAt = peer.retryAt ?? this.interruptedRetryAt(peer, nowMs);
    const hasRetry = (failures > 0 || slowerFailures > 0 || runtimeFailures > 0) && pendingRetryAt !== null;
    const hasRelayTls = icePolicyMode === "relay-tls" && relayTlsUntil !== null && relayTlsUntil > nowMs;
    if (!hasRetry && !hasRelayTls) return;
    const retryAt = hasRetry ? pendingRetryAt : nowMs;
    if (this.detachedRetries.size >= 128) {
      const oldest = this.detachedRetries.keys().next().value;
      if (oldest !== void 0) this.detachedRetries.delete(oldest);
    }
    this.detachedRetries.set(deviceId, {
      failures: hasRetry ? failures : 0,
      slowerFailures: hasRetry ? slowerFailures : 0,
      runtimeFailures: hasRetry ? runtimeFailures : 0,
      negotiationFailures: hasRetry ? negotiationFailures : 0,
      directPreferred,
      retryAt,
      ...hasRelayTls ? { relayTlsUntil, relayTlsFailures } : {}
    });
  }
  resetRelayTlsState(peer, resetFastRetry = true) {
    peer.icePolicyMode = "all";
    peer.relayTlsUntil = null;
    peer.relayTlsFailures = 0;
    if (resetFastRetry) peer.relayTlsFastRetryUsed = false;
  }
  setRelayPreferred(deviceId, preferred, port) {
    const peer = this.peers.get(deviceId);
    if (!peer || port && peer.port !== port || peer.relayPreferred === preferred) return;
    peer.relayPreferred = preferred;
    if (preferred) {
      if (peer.retryTimer) {
        clearTimeout(peer.retryTimer);
        peer.retryTimer = null;
      }
      if (peer.attempt) {
        this.teardownAttempt(peer, peer.attempt, true);
      } else {
        this.setPeerActive(peer, false, null, null);
      }
    } else if (this.options.role === "initiator" && peer.capable && peer.peerResponds && !peer.attempt) {
      this.resumeOffer(peer);
    }
  }
  setDirectPreferred(deviceId, preferred, port, retryNow = false) {
    const peer = this.peers.get(deviceId);
    if (!peer || port && peer.port !== port || peer.directPreferred === preferred && !retryNow) return;
    peer.directPreferred = preferred;
    if (!preferred) return;
    this.resetRelayTlsState(peer);
    if (peer.relayPreferred || peer.port.isRelayPreferred?.() || peer.port.isDirectUdp?.()) return;
    if (this.options.role === "initiator" && peer.attempt?.icePolicyMode === "relay-tls") {
      this.teardownAttempt(peer, peer.attempt, true);
    }
    if (this.options.role === "initiator" && peer.capable && peer.peerResponds && !peer.attempt) {
      if (peer.retryTimer) {
        clearTimeout(peer.retryTimer);
        peer.retryTimer = null;
      }
      this.clearRetryBackoff(peer);
      this.startOffer(peer);
    }
  }
  setDirectUdp(deviceId, directUdp, port, options) {
    const peer = this.peers.get(deviceId);
    if (!peer || port && peer.port !== port) return;
    if (directUdp) {
      peer.directUdpAvailable = true;
      peer.directUdpGraceUntil = null;
      if (peer.retryTimer) {
        clearTimeout(peer.retryTimer);
        peer.retryTimer = null;
      }
      if (peer.failures === 0 && peer.slowerFailures === 0) {
        peer.retryAt = null;
      }
      if (peer.attempt) {
        this.teardownAttempt(peer, peer.attempt, true);
      } else if (peer.active) {
        this.setPeerActive(peer, false, null, null);
      }
      return;
    }
    const wasDirectUdp = peer.directUdpAvailable;
    peer.directUdpAvailable = false;
    if (wasDirectUdp && this.directUdpFallbackGraceMs > 0 && options?.bypassFallbackGrace !== true) {
      peer.directUdpGraceUntil = this.now() + this.directUdpFallbackGraceMs;
    }
    if (this.options.role === "initiator" && peer.capable && peer.peerResponds && !peer.relayPreferred && !peer.port.isRelayPreferred?.() && !peer.port.isDirectUdp?.() && !peer.attempt) {
      const graceRemaining = peer.directUdpGraceUntil === null ? 0 : Math.max(0, Math.ceil(peer.directUdpGraceUntil - this.now()));
      if (graceRemaining > 0) {
        this.resumeOffer(peer, this.waitsOnRuntimeOnly(peer) ? "runtime-recovery" : "control");
        return;
      }
      if (!peer.retryTimer) this.resumeOffer(peer);
    }
  }
  isActive(deviceId) {
    const peer = this.peers.get(deviceId);
    return Boolean(peer?.active && peer.attempt?.open && !peer.attempt.closed);
  }
  webrtcRoute(deviceId) {
    const peer = this.peers.get(deviceId);
    return peer?.active ? peer.route : null;
  }
  rttMs(deviceId) {
    const peer = this.peers.get(deviceId);
    return peer?.active ? peer.rttMs : null;
  }
  send(deviceId, datagram) {
    if (isNoiseHandshakeDatagram(datagram)) return false;
    const peer = this.peers.get(deviceId);
    if (!peer || peer.relayPreferred || peer.port.isRelayPreferred?.() === true || !peer.active || !peer.attempt || !peer.attempt.open || peer.attempt.closed) {
      return false;
    }
    if (datagram.byteLength === 0 || datagram.byteLength + 1 > AGENT_NET_WEBRTC_MAX_DATAGRAM_BYTES) {
      return false;
    }
    const attempt = peer.attempt;
    try {
      const sent = attempt.session.send(encodeRtcFrame(RTC_FRAME_DATAGRAM, datagram));
      if (!sent) {
        if (attempt.closed || !attempt.open || !peer.active || peer.attempt !== attempt) {
          return false;
        }
        attempt.sendDroppedCount += 1;
        const nowMs = this.now();
        if (nowMs - attempt.sendDropLastLoggedAt >= SEND_DROP_LOG_INTERVAL_MS) {
          attempt.sendDropLastLoggedAt = nowMs;
          this.options.onLog?.(
            "warn",
            `agent-net webrtc(${attempt.route}) send dropped peer=${peer.deviceId.slice(0, 8)} dropped=${attempt.sendDroppedCount}`
          );
        }
      }
      return true;
    } catch {
      this.failAttempt(peer, attempt, "send-failed");
      return false;
    }
  }
  onControl(deviceId, message, port) {
    if (this.closed) return;
    const peer = this.peers.get(deviceId);
    if (!peer || port && peer.port !== port) return;
    if (Array.isArray(message.rtc) && message.rtc.includes(AGENT_NET_WEBRTC_CAPABILITY)) {
      const peerResponds = message.rtc.includes(AGENT_NET_WEBRTC_RESPONDER_CAPABILITY);
      const newlyEligible = !peer.capable || !peer.peerResponds && peerResponds;
      peer.capable = true;
      if (peerResponds) peer.peerResponds = true;
      if (newlyEligible && this.options.role === "initiator" && peer.peerResponds && !peer.attempt) {
        this.resumeOffer(peer);
      }
    }
    if (message.rtcSignal !== void 0) {
      const signal = parseAgentNetRtcSignal(message.rtcSignal);
      if (!signal) return;
      this.handleSignal(peer, signal);
    }
  }
  noteDirectStall(deviceId) {
    if (this.closed) return false;
    const peer = this.peers.get(deviceId);
    const attempt = peer?.attempt;
    if (!peer || !attempt || !peer.active || attempt.route !== "direct") return false;
    this.failAttempt(peer, attempt, "direct-stall");
    return true;
  }
  networkChanged(options) {
    if (this.closed) return;
    const resetBackoff = options?.resetBackoff !== false;
    if (resetBackoff) {
      this.networkEpoch += 1;
      this.detachedRetries.clear();
      this.nextOfferSlotAt = 0;
    }
    for (const peer of this.peers.values()) {
      if (resetBackoff) {
        this.clearRetryBackoff(peer);
        peer.negotiationFailures = 0;
        this.resetRelayTlsState(peer);
        peer.responderCooldownUntil = 0;
        peer.directUdpAvailable = peer.port.isDirectUdp?.() === true;
        peer.directUdpGraceUntil = null;
        if (peer.retryTimer) {
          clearTimeout(peer.retryTimer);
          peer.retryTimer = null;
        }
        const attempt = peer.attempt;
        if (attempt && attempt.open && this.options.role === "initiator") {
          const replaceProbe = attempt.pingTimeout !== null || attempt.pendingPings.size > 0;
          this.resetPathProbes(attempt);
          attempt.baselineRelayRttMs = null;
          if (replaceProbe) this.sendPing(peer, attempt);
        }
      }
      if (this.options.role === "initiator" && peer.capable && peer.peerResponds && !peer.relayPreferred && !peer.port.isRelayPreferred?.() && !peer.port.isDirectUdp?.() && !peer.attempt && (resetBackoff || peer.failures === 0 && (!peer.retryTimer || this.waitsOnRuntimeOnly(peer)))) {
        if (resetBackoff) this.startOffer(peer);
        else this.resumeOffer(peer, "runtime-recovery");
      }
    }
  }
  isRuntimeAvailable() {
    return this.options.runtime.isAvailable?.() !== false;
  }
  handleAvailabilityChanged(available) {
    if (this.closed) return;
    if (!available) {
      this.nextOfferSlotAt = 0;
      for (const peer of this.peers.values()) {
        if (peer.retryTimer) {
          clearTimeout(peer.retryTimer);
          peer.retryTimer = null;
        }
      }
      return;
    }
    for (const peer of this.peers.values()) {
      if (this.options.role === "initiator" && peer.capable && peer.peerResponds && !peer.relayPreferred && !peer.port.isRelayPreferred?.() && !peer.port.isDirectUdp?.() && !peer.attempt && !peer.retryTimer) {
        this.resumeOffer(peer, "runtime-recovery");
      }
    }
  }
  clearRetryBackoff(peer) {
    peer.failures = 0;
    peer.slowerFailures = 0;
    peer.runtimeFailures = 0;
    peer.retryAt = null;
    peer.directUdpGraceUntil = null;
  }
  waitsOnRuntimeOnly(peer) {
    return peer.runtimeFailures > 0 && peer.failures === 0 && peer.slowerFailures === 0;
  }
  resumeOffer(peer, source = "control") {
    const keepRuntimeDelay = source === "control" && peer.runtimeFailures > 0;
    const preserveRetryBackoff = peer.failures > 0 || peer.slowerFailures > 0 || keepRuntimeDelay;
    const retryRemaining = preserveRetryBackoff ? peer.retryAt !== null ? Math.max(0, Math.ceil(peer.retryAt - this.now())) : this.computeFailureRetryDelayMs(peer.failures, "") : 0;
    const graceRemaining = peer.directUdpGraceUntil === null ? 0 : Math.max(0, Math.ceil(peer.directUdpGraceUntil - this.now()));
    const remaining = Math.max(retryRemaining, graceRemaining);
    if (remaining > 0) {
      if (source === "runtime-recovery" && this.waitsOnRuntimeOnly(peer) && peer.retryTimer) {
        clearTimeout(peer.retryTimer);
        peer.retryTimer = null;
      }
      this.scheduleRetry(peer, remaining);
      return;
    }
    this.startOffer(peer);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.offAvailability?.();
    for (const peer of this.peers.values()) {
      this.rememberRetry(peer);
      this.cleanupPeer(peer, false);
    }
    this.peers.clear();
  }
  setPeerActive(peer, active, rttMs, route) {
    const nextRoute = active ? route ?? "direct" : null;
    const routeChanged = peer.active !== active || peer.route !== nextRoute;
    peer.active = active;
    peer.route = nextRoute;
    peer.rttMs = active ? rttMs : null;
    if (routeChanged) {
      peer.port.onActiveChanged?.(active, peer.rttMs, peer.route);
    }
  }
  handleSignal(peer, signal) {
    if (signal.action === "close") {
      const attempt = peer.attempt;
      if (attempt && attempt.id === signal.id) {
        const capacityDecline = this.options.role === "initiator" && !attempt.open && signal.reason === "capacity";
        this.failAttempt(peer, attempt, capacityDecline ? "runtime-capacity" : "peer-closed", false);
      }
      return;
    }
    if (signal.action === "offer") {
      if (this.options.role !== "responder") return;
      if (peer.relayPreferred || peer.port.isRelayPreferred?.() || peer.port.isDirectUdp?.() || peer.responderCooldownUntil > 0 && this.now() < peer.responderCooldownUntil) {
        this.sendSignal(peer, { v: 1, id: signal.id, action: "close" });
        return;
      }
      peer.capable = true;
      if (peer.attempt) this.teardownAttempt(peer, peer.attempt, false);
      this.acceptOffer(peer, signal.id, signal.sdp, signal.iceServers);
      return;
    }
    if (signal.action === "answer") {
      if (this.options.role !== "initiator") return;
      const attempt = peer.attempt;
      if (!attempt || attempt.closed || attempt.id !== signal.id) return;
      if (!attempt.open) attempt.stage = "open";
      this.armPostAnswerNegotiationTimer(peer, attempt);
      const answerStartedAt = this.now();
      void attempt.session.answer(stripTcpHostCandidatesFromSdp(signal.sdp)).then(() => {
        const elapsedMs = Math.max(0, Math.round(this.now() - answerStartedAt));
        if (elapsedMs >= SLOW_WEBRTC_SIGNAL_MS) {
          this.options.onLog?.(
            "warn",
            `agent-net webrtc slow answer peer=${peer.deviceId.slice(0, 8)} elapsedMs=${elapsedMs}`
          );
        }
      }).catch((error) => {
        this.failAttempt(peer, attempt, runtimeFailureReason(error) ?? "answer-failed");
      });
    }
  }
  finishOffer(attempt) {
    if (!attempt.offering) return;
    attempt.offering = false;
    this.offersInFlight = Math.max(0, this.offersInFlight - 1);
  }
  startOffer(peer, staggered = false) {
    if (this.closed || this.peers.get(peer.deviceId) !== peer || !peer.capable || !peer.peerResponds || peer.relayPreferred || peer.port.isRelayPreferred?.() || peer.port.isDirectUdp?.() || peer.attempt) {
      return;
    }
    if (peer.retryTimer) {
      clearTimeout(peer.retryTimer);
      peer.retryTimer = null;
    }
    peer.retryAt = null;
    peer.directUdpGraceUntil = null;
    if (!this.isRuntimeAvailable()) {
      if (this.offAvailability === null) this.scheduleRetry(peer, this.retryBaseMs);
      return;
    }
    const nowMs = this.now();
    if (peer.icePolicyMode === "relay-tls" && (peer.directPreferred || peer.port.isDirectPreferred?.() === true || peer.relayTlsUntil !== null && nowMs >= peer.relayTlsUntil)) {
      this.resetRelayTlsState(peer);
    }
    if (!staggered && this.offerStaggerMs > 0 && (this.offersInFlight > 0 || nowMs < this.nextOfferSlotAt)) {
      const slotAt = Math.max(nowMs, this.nextOfferSlotAt) + this.offerStaggerMs;
      this.nextOfferSlotAt = slotAt;
      this.scheduleRetry(peer, Math.max(1, Math.round(slotAt - nowMs)), true);
      return;
    }
    if (!staggered) {
      this.nextOfferSlotAt = nowMs;
    }
    const id = `rtc-${++this.nextAttemptSeq}-${Math.random().toString(36).slice(2, 8)}`;
    const created = this.createAttempt(peer, id);
    if (created === "unavailable") {
      if (this.isRuntimeAvailable() || this.offAvailability === null) {
        this.scheduleFailureRetry(peer, "runtime-unavailable");
      }
      return;
    }
    if (created === "runtime-capacity" || created === "runtime-unavailable") {
      this.scheduleFailureRetry(peer, created);
      return;
    }
    const attempt = created;
    attempt.offering = true;
    this.offersInFlight += 1;
    peer.attempt = attempt;
    void (async () => {
      try {
        let iceServers = DEFAULT_CLOUDFLARE_STUN_SERVERS;
        if (this.options.runtime.loadIceServers) {
          try {
            const loaded = await this.options.runtime.loadIceServers();
            const sanitized = validateAgentNetIceServers(loaded);
            if (sanitized.length > 0) iceServers = sanitized;
          } catch {
          }
        }
        if (attempt.closed || peer.attempt !== attempt || this.closed) return;
        const relayTlsSelection = this.options.runtime.supportsIceTransportPolicy === true ? selectRelayTlsIceServers(iceServers) : null;
        attempt.hasRelayTlsServers = relayTlsSelection !== null;
        const useRelayTls = peer.icePolicyMode === "relay-tls" && relayTlsSelection !== null && !peer.directPreferred && peer.port.isDirectPreferred?.() !== true;
        attempt.icePolicyMode = useRelayTls ? "relay-tls" : "all";
        const localIceServers = useRelayTls ? relayTlsSelection.local : iceServers;
        const remoteIceServers = useRelayTls ? relayTlsSelection.remote : iceServers;
        const offerStartedAt = this.now();
        const rawOfferSdp = useRelayTls ? await attempt.session.offer(localIceServers, { iceTransportPolicy: "relay" }) : await attempt.session.offer(localIceServers);
        const sdp = stripTcpHostCandidatesFromSdp(rawOfferSdp);
        const offerElapsedMs = Math.max(0, Math.round(this.now() - offerStartedAt));
        if (offerElapsedMs >= SLOW_WEBRTC_SIGNAL_MS) {
          this.options.onLog?.(
            "warn",
            `agent-net webrtc slow offer peer=${peer.deviceId.slice(0, 8)} elapsedMs=${offerElapsedMs}`
          );
        }
        if (attempt.closed || peer.attempt !== attempt || this.closed) return;
        attempt.stage = "answer";
        const sent = this.sendSignal(peer, {
          v: 1,
          id,
          action: "offer",
          sdp,
          iceServers: [...remoteIceServers]
        });
        if (!sent) {
          this.failAttempt(peer, attempt, "signal-oversized", false);
        }
      } finally {
        this.finishOffer(attempt);
      }
    })().catch((error) => {
      const unavailable = !this.isRuntimeAvailable() || error instanceof Error && error.message === "RTC_UNAVAILABLE";
      this.failAttempt(
        peer,
        attempt,
        unavailable ? "suspended" : runtimeFailureReason(error) ?? "offer-failed",
        !unavailable
      );
    });
  }
  acceptOffer(peer, id, offerSdp, peerIceServers) {
    if (!this.isRuntimeAvailable()) {
      this.sendSignal(peer, { v: 1, id, action: "close" });
      return;
    }
    const created = this.createAttempt(peer, id);
    if (typeof created === "string") {
      this.sendSignal(peer, {
        v: 1,
        id,
        action: "close",
        ...created === "runtime-capacity" ? { reason: "capacity" } : {}
      });
      return;
    }
    const attempt = created;
    peer.attempt = attempt;
    const iceServers = peerIceServers && peerIceServers.length > 0 ? peerIceServers : DEFAULT_CLOUDFLARE_STUN_SERVERS;
    void attempt.session.accept(stripTcpHostCandidatesFromSdp(offerSdp), iceServers).then((answerSdp) => {
      if (attempt.closed || peer.attempt !== attempt || this.closed) return;
      if (!attempt.open) attempt.stage = "open";
      const sent = this.sendSignal(peer, {
        v: 1,
        id,
        action: "answer",
        sdp: stripTcpHostCandidatesFromSdp(answerSdp)
      });
      if (!sent) {
        this.failAttempt(peer, attempt, "signal-oversized", true);
        return;
      }
      this.armPostAnswerNegotiationTimer(peer, attempt);
    }).catch((error) => {
      this.failAttempt(peer, attempt, isAgentNetRtcCapacityError(error) ? "runtime-capacity" : "accept-failed");
    });
  }
  createAttempt(peer, id) {
    const startedAt = this.now();
    const attempt = {
      id,
      session: null,
      startedAt,
      activatedAt: null,
      open: false,
      closed: false,
      offering: false,
      route: "direct",
      pairType: null,
      pairGeneration: null,
      icePolicyMode: "all",
      hasRelayTlsServers: false,
      postAnswerTimerArmed: false,
      networkEpoch: this.networkEpoch,
      verified: false,
      stage: this.options.role === "initiator" ? "offer" : "accept",
      verifySamplesCollected: 0,
      verifyBestRttMs: null,
      negotiationTimer: null,
      probeRetryTimer: null,
      activeEchoTimer: null,
      pingInterval: null,
      pingRetryTimer: null,
      pingTimeout: null,
      responderIdleTimer: null,
      pendingPings: /* @__PURE__ */ new Map(),
      lastPongAt: this.now(),
      probeStallSince: null,
      baselineRelayRttMs: null,
      recheckRouteMinSeq: null,
      consecutiveSlowPongs: 0,
      sendDroppedCount: 0,
      sendDropLastLoggedAt: Number.NEGATIVE_INFINITY
    };
    try {
      attempt.session = this.options.runtime.create(id, {
        open: (info) => {
          if (attempt.closed || peer.attempt !== attempt) return;
          attempt.open = true;
          attempt.stage = "verify";
          attempt.route = info?.route === "turn" ? "turn" : "direct";
          attempt.pairType = sanitizePairType(info?.pairType);
          attempt.pairGeneration = Number.isSafeInteger(info?.pairGeneration) ? info.pairGeneration : null;
          attempt.lastPongAt = this.now();
          if (this.options.role === "initiator") {
            this.sendPing(peer, attempt);
            attempt.probeRetryTimer = setInterval(() => {
              if (!attempt.closed && attempt.open && !attempt.verified) {
                this.sendPing(peer, attempt);
              }
            }, 500);
            unrefTimer3(attempt.probeRetryTimer);
          }
        },
        datagram: (frame) => {
          if (attempt.closed || peer.attempt !== attempt) return;
          this.handleDatagram(peer, attempt, frame);
        },
        routeChanged: (route, info) => {
          if (attempt.closed || peer.attempt !== attempt) return;
          const nextPairType = sanitizePairType(info?.pairType);
          if (nextPairType !== null) attempt.pairType = nextPairType;
          const nextPairGeneration = Number.isSafeInteger(info?.pairGeneration) ? info.pairGeneration : null;
          const normalized = route === "turn" ? "turn" : "direct";
          const pairChanged = nextPairGeneration !== null && nextPairGeneration !== attempt.pairGeneration;
          if (pairChanged) {
            attempt.pairGeneration = nextPairGeneration;
            peer.port.onRouteChanged?.(normalized, nextPairGeneration);
          }
          if (attempt.route === normalized && !pairChanged) return;
          attempt.route = normalized;
          this.resetPathProbes(attempt);
          if (!attempt.verified && attempt.open && this.options.role === "initiator") {
            this.sendPing(peer, attempt);
          }
          if (peer.active) {
            this.setPeerActive(peer, true, peer.rttMs, normalized);
            if (this.options.role === "initiator") {
              attempt.recheckRouteMinSeq = normalized === "turn" ? this.nextPingSeq + 1 : null;
              this.sendPing(peer, attempt);
            }
          }
        },
        closed: (reason) => {
          if (attempt.closed || peer.attempt !== attempt) return;
          this.failAttempt(peer, attempt, reason ?? "channel-closed", true);
        }
      });
    } catch (error) {
      attempt.closed = true;
      if (!this.isRuntimeAvailable() || error instanceof Error && error.message === "RTC_UNAVAILABLE") {
        return "unavailable";
      }
      return isAgentNetRtcCapacityError(error) ? "runtime-capacity" : "runtime-unavailable";
    }
    this.armNegotiationTimer(peer, attempt, this.negotiationTimeoutMs);
    return attempt;
  }
  postAnswerTimeoutMs(peer) {
    if (this.hasExplicitNegotiationTimeout) return this.negotiationTimeoutMs;
    const relayRtt = peer.port.relayRttMs();
    if (relayRtt !== null && Number.isFinite(relayRtt) && relayRtt > POST_ANSWER_HIGH_RTT_THRESHOLD_MS) {
      return Math.min(
        POST_ANSWER_MAX_TIMEOUT_MS,
        Math.round(this.negotiationTimeoutMs + (relayRtt - POST_ANSWER_HIGH_RTT_THRESHOLD_MS) * POST_ANSWER_RTT_MULTIPLIER)
      );
    }
    return this.negotiationTimeoutMs;
  }
  armNegotiationTimer(peer, attempt, timeoutMs) {
    if (attempt.negotiationTimer) {
      clearTimeout(attempt.negotiationTimer);
      attempt.negotiationTimer = null;
    }
    if (attempt.closed || attempt.verified) return;
    attempt.negotiationTimer = setTimeout(() => {
      if (!attempt.closed && !attempt.verified) {
        this.failAttempt(peer, attempt, "negotiation-timeout");
      }
    }, timeoutMs);
    unrefTimer3(attempt.negotiationTimer);
  }
  armPostAnswerNegotiationTimer(peer, attempt) {
    if (attempt.postAnswerTimerArmed || attempt.closed || attempt.verified) return;
    attempt.postAnswerTimerArmed = true;
    this.armNegotiationTimer(peer, attempt, this.postAnswerTimeoutMs(peer));
  }
  handleDatagram(peer, attempt, frame) {
    if (frame.byteLength < 1 || frame.byteLength > AGENT_NET_WEBRTC_MAX_DATAGRAM_BYTES) return;
    const kind = frame[0];
    if (kind === RTC_FRAME_DATAGRAM) {
      if (frame.byteLength < 2) return;
      if (this.options.role === "responder" && attempt.open && !peer.active && !peer.relayPreferred && !peer.port.isRelayPreferred?.()) {
        attempt.verified = true;
        peer.negotiationFailures = 0;
        peer.responderCooldownUntil = 0;
        if (peer.icePolicyMode === "relay-tls") {
          this.resetRelayTlsState(peer, false);
        }
        this.clearNegotiationTimers(attempt);
        this.setPeerActive(peer, true, peer.rttMs, attempt.route);
        this.armResponderWatchdog(peer, attempt);
        if (!attempt.closed && peer.attempt === attempt && peer.active) {
          this.options.onLog?.(
            "info",
            `agent-net webrtc(${attempt.route}) responder active peer=${peer.deviceId.slice(0, 8)}${attempt.pairType ? ` pair=${attempt.pairType}` : ""}`
          );
        }
      } else if (this.options.role === "responder" && peer.active) {
        this.armResponderWatchdog(peer, attempt);
      }
      peer.port.deliverDatagram(frame.subarray(1));
      return;
    }
    if (kind === RTC_FRAME_PING) {
      if (frame.byteLength !== 9) return;
      if (this.options.role === "responder" && peer.active) {
        this.armResponderWatchdog(peer, attempt);
      }
      try {
        attempt.session.send(encodeRtcPong(frame.subarray(1)));
      } catch {
        this.failAttempt(peer, attempt, "pong-send-failed");
      }
      return;
    }
    if (kind === RTC_FRAME_PONG) {
      if (frame.byteLength !== 9) return;
      const key2 = nonceKey(frame.subarray(1));
      const pending = attempt.pendingPings.get(key2);
      if (pending === void 0) return;
      for (const [nonce, probe] of attempt.pendingPings) {
        if (probe.seq <= pending.seq) attempt.pendingPings.delete(nonce);
      }
      const nowMs = this.now();
      const previousPongAt = attempt.lastPongAt;
      attempt.lastPongAt = nowMs;
      this.clearPingTimers(attempt);
      const rttMs = Math.max(1, Math.round(nowMs - pending.sentAt));
      if (!attempt.verified && this.options.role === "initiator") {
        if (peer.relayPreferred || peer.port.isRelayPreferred?.()) {
          attempt.verified = true;
          this.clearNegotiationTimers(attempt);
          this.sendActiveAdvisory(attempt, false);
          this.teardownAttempt(peer, attempt, true);
          return;
        }
        attempt.verifySamplesCollected += 1;
        const priorBest = nowMs - previousPongAt <= this.pingTimeoutMs ? attempt.verifyBestRttMs : null;
        const bestRttMs = priorBest === null ? rttMs : Math.min(priorBest, rttMs);
        attempt.verifyBestRttMs = bestRttMs;
        const baseline = peer.port.relayRttMs();
        attempt.baselineRelayRttMs = baseline;
        const directPreferred = peer.port.isDirectPreferred?.() === true;
        const limit = baseline === null ? Infinity : baseline + this.rttHysteresisMs;
        const needsConfirmation = this.verifySamples > 1 && bestRttMs > HIGH_RTT_CONFIRMATION_MS;
        const confirmed = !needsConfirmation || priorBest !== null && Math.max(priorBest, rttMs) <= limit;
        if (directPreferred && attempt.route === "direct" || confirmed && bestRttMs <= limit) {
          attempt.verified = true;
          attempt.pendingPings.clear();
          peer.negotiationFailures = 0;
          peer.slowerFailures = 0;
          peer.runtimeFailures = 0;
          peer.relayTlsFailures = 0;
          if (attempt.icePolicyMode === "all" && attempt.route === "direct" && peer.icePolicyMode === "relay-tls") {
            this.resetRelayTlsState(peer, false);
          }
          this.clearNegotiationTimers(attempt);
          attempt.activatedAt = nowMs;
          if (this.stableResetMs === 0) {
            peer.failures = 0;
            if (attempt.icePolicyMode === "all") peer.relayTlsFastRetryUsed = false;
          }
          this.setPeerActive(peer, true, bestRttMs, attempt.route);
          this.sendActiveAdvisory(attempt, true);
          this.startKeepalive(peer, attempt);
          this.options.onLog?.(
            "info",
            `agent-net webrtc(${attempt.route}) active peer=${peer.deviceId.slice(0, 8)} rtt=${bestRttMs}ms baselineRelay=${baseline === null ? "n/a" : `${Math.round(baseline)}ms`}${attempt.pairType ? ` pair=${attempt.pairType}` : ""}`
          );
          return;
        }
        if (attempt.verifySamplesCollected < this.verifySamples) {
          if (rttMs > limit) this.sendPing(peer, attempt);
          return;
        }
        attempt.verified = true;
        peer.negotiationFailures = 0;
        peer.responderCooldownUntil = 0;
        if (peer.icePolicyMode === "relay-tls") {
          this.resetRelayTlsState(peer, false);
        }
        this.clearNegotiationTimers(attempt);
        const reason = bestRttMs > limit ? "slower than relay" : "inconsistent rtt";
        const relayRtt = baseline === null ? "n/a" : `${Math.round(baseline)}ms`;
        this.options.onLog?.(
          "info",
          `agent-net webrtc(${attempt.route}) skipped (${reason}) peer=${peer.deviceId.slice(0, 8)} rtcRtt=${bestRttMs}ms relayRtt=${relayRtt} samples=${attempt.verifySamplesCollected}`
        );
        this.sendActiveAdvisory(attempt, false);
        this.teardownAttempt(peer, attempt, true);
        this.scheduleSlowerRetry(peer);
        return;
      }
      if (peer.active) {
        if (attempt.recheckRouteMinSeq !== null && pending.seq >= attempt.recheckRouteMinSeq && this.options.role === "initiator") {
          attempt.recheckRouteMinSeq = null;
          const baseline = attempt.baselineRelayRttMs;
          if (baseline !== null && rttMs > baseline + this.rttHysteresisMs && peer.port.isRelayAvailable?.() !== false) {
            this.options.onLog?.(
              "info",
              `agent-net webrtc(${attempt.route}) downgraded to relay after route change peer=${peer.deviceId.slice(0, 8)} rtcRtt=${rttMs}ms relayBaseline=${Math.round(baseline)}ms`
            );
            if (peer.icePolicyMode === "relay-tls") {
              this.resetRelayTlsState(peer, false);
            }
            this.sendActiveAdvisory(attempt, false);
            this.teardownAttempt(peer, attempt, true);
            this.scheduleSlowerRetry(peer);
            return;
          }
        }
        if (this.options.role === "initiator" && attempt.route === "direct" && !peer.directPreferred && peer.port.isDirectPreferred?.() !== true) {
          const baseline = attempt.baselineRelayRttMs;
          const degradedLimit = baseline === null ? Infinity : baseline + Math.max(this.degradedRttMarginMs, this.rttHysteresisMs);
          if (baseline !== null && rttMs > degradedLimit && peer.port.isRelayAvailable?.() !== false) {
            attempt.consecutiveSlowPongs += 1;
            if (attempt.consecutiveSlowPongs >= DEGRADED_RTT_CONSECUTIVE_PONGS) {
              this.options.onLog?.(
                "info",
                `agent-net webrtc(${attempt.route}) downgraded to relay after rtt degradation peer=${peer.deviceId.slice(0, 8)} rtcRtt=${rttMs}ms relayBaseline=${Math.round(baseline)}ms`
              );
              if (peer.icePolicyMode === "relay-tls") {
                this.resetRelayTlsState(peer, false);
              }
              this.sendActiveAdvisory(attempt, false);
              this.teardownAttempt(peer, attempt, true);
              this.scheduleSlowerRetry(peer);
              return;
            }
          } else {
            attempt.consecutiveSlowPongs = 0;
          }
        }
        if (this.options.role === "initiator" && attempt.activatedAt !== null && attempt.recheckRouteMinSeq === null && nowMs - attempt.activatedAt >= this.stableResetMs) {
          if (peer.failures > 0) peer.failures = 0;
          if (attempt.icePolicyMode === "all") peer.relayTlsFastRetryUsed = false;
        }
        peer.rttMs = rttMs;
      }
      return;
    }
    if (kind === RTC_FRAME_ACTIVE) {
      if (frame.byteLength !== 2) return;
      const active = frame[1] === 1 && !peer.relayPreferred && !peer.port.isRelayPreferred?.();
      if (this.options.role === "responder") {
        const wasActive = peer.active;
        const prevRoute = peer.route;
        attempt.verified = true;
        peer.negotiationFailures = 0;
        peer.responderCooldownUntil = 0;
        if (peer.icePolicyMode === "relay-tls") {
          this.resetRelayTlsState(peer, false);
        }
        this.clearNegotiationTimers(attempt);
        this.setPeerActive(peer, active, peer.rttMs, active ? attempt.route : null);
        if (active) {
          this.armResponderWatchdog(peer, attempt);
          if (!attempt.closed && peer.attempt === attempt && peer.active && (!wasActive || prevRoute !== attempt.route)) {
            this.options.onLog?.(
              "info",
              `agent-net webrtc(${attempt.route}) responder active peer=${peer.deviceId.slice(0, 8)}${attempt.pairType ? ` pair=${attempt.pairType}` : ""}`
            );
          }
        } else if (attempt.responderIdleTimer) {
          clearTimeout(attempt.responderIdleTimer);
          attempt.responderIdleTimer = null;
        }
      }
    }
  }
  sendActiveAdvisory(attempt, active) {
    try {
      attempt.session.send(encodeRtcActive(active));
    } catch {
    }
    if (active) {
      attempt.activeEchoTimer = setTimeout(() => {
        if (!attempt.closed && attempt.open) {
          try {
            attempt.session.send(encodeRtcActive(true));
          } catch {
          }
        }
      }, 150);
      unrefTimer3(attempt.activeEchoTimer);
    }
  }
  clearPingTimers(attempt) {
    attempt.probeStallSince = null;
    if (attempt.pingRetryTimer) {
      clearTimeout(attempt.pingRetryTimer);
      attempt.pingRetryTimer = null;
    }
    if (attempt.pingTimeout) {
      clearTimeout(attempt.pingTimeout);
      attempt.pingTimeout = null;
    }
  }
  resetPathProbes(attempt) {
    this.clearPingTimers(attempt);
    attempt.pendingPings.clear();
    attempt.consecutiveSlowPongs = 0;
    attempt.verifySamplesCollected = 0;
    attempt.verifyBestRttMs = null;
  }
  sendPing(peer, attempt) {
    if (attempt.closed || !attempt.open) return;
    const seq = ++this.nextPingSeq;
    const nonce = makePingNonce(seq);
    const key2 = nonceKey(nonce);
    if (attempt.pendingPings.size >= 8) {
      const oldest = attempt.pendingPings.keys().next().value;
      if (oldest !== void 0) attempt.pendingPings.delete(oldest);
    }
    const sentAt = this.now();
    attempt.pendingPings.set(key2, { sentAt, seq });
    try {
      const sent = attempt.session.send(encodeRtcPing(nonce));
      if (!sent) {
        attempt.pendingPings.delete(key2);
        if (attempt.verified) {
          attempt.probeStallSince ??= sentAt;
          if (sentAt - attempt.lastPongAt >= this.pingIntervalMs + this.pingTimeoutMs || sentAt - attempt.probeStallSince >= this.pingTimeoutMs) {
            this.failAttempt(peer, attempt, "ping-backpressure-stall");
            return;
          }
          if (!attempt.pingTimeout) {
            const stallAnchor = attempt.lastPongAt;
            attempt.pingTimeout = setTimeout(() => {
              attempt.pingTimeout = null;
              if (!attempt.closed && attempt.lastPongAt <= stallAnchor) {
                this.failAttempt(peer, attempt, "ping-backpressure-stall");
              }
            }, this.pingTimeoutMs);
            unrefTimer3(attempt.pingTimeout);
          }
        }
        return;
      }
    } catch {
      this.failAttempt(peer, attempt, "ping-send-failed");
      return;
    }
    if (attempt.verified && !attempt.pingTimeout) {
      const retryDelayMs = Math.max(10, Math.floor(this.pingTimeoutMs / 2));
      if (!attempt.pingRetryTimer && retryDelayMs < this.pingTimeoutMs) {
        attempt.pingRetryTimer = setTimeout(() => {
          attempt.pingRetryTimer = null;
          if (!attempt.closed && attempt.open && attempt.lastPongAt < sentAt) {
            this.sendPing(peer, attempt);
          }
        }, retryDelayMs);
        unrefTimer3(attempt.pingRetryTimer);
      }
      attempt.pingTimeout = setTimeout(() => {
        attempt.pingTimeout = null;
        if (attempt.pingRetryTimer) {
          clearTimeout(attempt.pingRetryTimer);
          attempt.pingRetryTimer = null;
        }
        if (!attempt.closed && attempt.lastPongAt < sentAt) {
          this.failAttempt(peer, attempt, "ping-timeout");
        }
      }, this.pingTimeoutMs);
      unrefTimer3(attempt.pingTimeout);
    }
  }
  startKeepalive(peer, attempt) {
    if (attempt.pingInterval) clearInterval(attempt.pingInterval);
    attempt.pingInterval = setInterval(() => {
      if (attempt.closed || peer.attempt !== attempt) return;
      this.sendPing(peer, attempt);
    }, this.pingIntervalMs);
    unrefTimer3(attempt.pingInterval);
  }
  armResponderWatchdog(peer, attempt) {
    if (attempt.responderIdleTimer) {
      clearTimeout(attempt.responderIdleTimer);
      attempt.responderIdleTimer = null;
    }
    if (attempt.closed || peer.attempt !== attempt || !peer.active) return;
    const idleTimeoutMs = this.pingIntervalMs * 2 + this.pingTimeoutMs;
    attempt.responderIdleTimer = setTimeout(() => {
      attempt.responderIdleTimer = null;
      if (!attempt.closed && peer.attempt === attempt && peer.active) {
        this.failAttempt(peer, attempt, "responder-idle-timeout");
      }
    }, idleTimeoutMs);
    unrefTimer3(attempt.responderIdleTimer);
  }
  clearNegotiationTimers(attempt) {
    if (attempt.negotiationTimer) {
      clearTimeout(attempt.negotiationTimer);
      attempt.negotiationTimer = null;
    }
    if (attempt.probeRetryTimer) {
      clearInterval(attempt.probeRetryTimer);
      attempt.probeRetryTimer = null;
    }
  }
  teardownAttempt(peer, attempt, notifyPeer, closeReason) {
    if (attempt.closed) return;
    attempt.closed = true;
    attempt.open = false;
    this.finishOffer(attempt);
    this.clearNegotiationTimers(attempt);
    if (attempt.activeEchoTimer) {
      clearTimeout(attempt.activeEchoTimer);
      attempt.activeEchoTimer = null;
    }
    if (attempt.pingInterval) {
      clearInterval(attempt.pingInterval);
      attempt.pingInterval = null;
    }
    this.clearPingTimers(attempt);
    attempt.pendingPings.clear();
    if (attempt.responderIdleTimer) {
      clearTimeout(attempt.responderIdleTimer);
      attempt.responderIdleTimer = null;
    }
    if (peer.attempt === attempt) peer.attempt = null;
    this.setPeerActive(peer, false, null, null);
    const closeStartedAt = this.now();
    try {
      attempt.session.close();
    } catch {
    }
    const closeElapsedMs = Math.max(0, Math.round(this.now() - closeStartedAt));
    if (closeElapsedMs >= SLOW_WEBRTC_CLOSE_MS) {
      this.options.onLog?.(
        "warn",
        `agent-net webrtc slow close peer=${peer.deviceId.slice(0, 8)} elapsedMs=${closeElapsedMs}`
      );
    }
    if (notifyPeer) {
      this.sendSignal(peer, { v: 1, id: attempt.id, action: "close", ...closeReason ? { reason: closeReason } : {} });
    }
  }
  computeFailureRetryDelayMs(failures, reason) {
    let effectiveFailures = Math.max(1, failures);
    if (reason === "peer-closed" && failures >= 2) {
      effectiveFailures = failures + 2;
    } else if (reason === "negotiation-timeout" && failures >= 2) {
      const nat = this.options.natProfile?.();
      if (nat && (nat.natMapping === "symmetric" || nat.natMapping === "multi-egress") && nat.portPreserving === false) {
        effectiveFailures = failures + 2;
      }
    }
    return Math.min(this.retryMaxMs, this.retryBaseMs * 2 ** Math.min(effectiveFailures - 1, 20));
  }
  jitterLongRetry(delayMs) {
    return delayMs > INITIAL_RETRY_MAX_MS ? Math.floor(delayMs * (0.9 + Math.random() * 0.1)) : delayMs;
  }
  logRetry(peer, reason, failures, delayMs) {
    const cause = /^[a-z-]{1,40}$/.test(reason) ? reason : "runtime-closed";
    this.options.onLog?.(
      "info",
      `agent-net webrtc retry scheduled peer=${peer.deviceId.slice(0, 8)} reason=${cause} failures=${failures} delayMs=${delayMs}`
    );
  }
  computeRuntimeRetryDelayMs(runtimeFailures) {
    return Math.min(INITIAL_RETRY_MAX_MS, this.computeFailureRetryDelayMs(runtimeFailures, ""));
  }
  computeSlowerRetryDelayMs(slowerFailures) {
    const cap = Math.max(this.slowerRetryMs, this.retryMaxMs);
    return Math.min(cap, this.slowerRetryMs * 2 ** Math.min(slowerFailures - 1, 20));
  }
  scheduleSlowerRetry(peer) {
    peer.failures = 0;
    peer.runtimeFailures = 0;
    peer.slowerFailures += 1;
    const delay = this.jitterLongRetry(this.computeSlowerRetryDelayMs(peer.slowerFailures));
    this.logRetry(peer, "slower-than-relay", peer.slowerFailures, delay);
    this.scheduleRetry(peer, delay);
  }
  scheduleFailureRetry(peer, reason) {
    if (this.options.role === "initiator" && !this.closed && this.peers.get(peer.deviceId) === peer && peer.capable && peer.peerResponds && !peer.relayPreferred && !peer.port.isRelayPreferred?.() && !peer.port.isDirectUdp?.()) {
      const runtimeLimited = isRuntimeFailureReason(reason);
      if (runtimeLimited) {
        peer.runtimeFailures += 1;
      } else {
        peer.failures += 1;
        peer.runtimeFailures = 0;
      }
      const failures = runtimeLimited ? peer.runtimeFailures : peer.failures;
      const delay = runtimeLimited ? this.computeRuntimeRetryDelayMs(failures) : this.jitterLongRetry(this.computeFailureRetryDelayMs(failures, reason));
      this.logRetry(peer, reason, failures, delay);
      this.scheduleRetry(peer, delay);
    }
  }
  logNegotiationFailure(peer, reason, elapsedMs, attempt, nextPolicy) {
    peer.negotiationFailures += 1;
    const count = peer.negotiationFailures;
    if (this.options.role === "responder" && count >= 5) {
      const cooldownMs = Math.min(6e4, 2e3 * 2 ** Math.min(count - 5, 5));
      peer.responderCooldownUntil = this.now() + cooldownMs;
    }
    if (count <= 3 || count % 5 === 0) {
      const policySuffix = nextPolicy ? ` nextPolicy=${nextPolicy}` : "";
      this.options.onLog?.(
        "warn",
        `agent-net webrtc negotiation failed peer=${peer.deviceId.slice(0, 8)} role=${this.options.role} reason=${reason} elapsedMs=${elapsedMs} failures=${count} stage=${attempt?.stage ?? "create"} samples=${attempt?.verifySamplesCollected ?? 0}${policySuffix}`
      );
    }
  }
  failAttempt(peer, attempt, reason, notifyPeer = true) {
    if (attempt.closed) return;
    const wasActive = peer.active;
    const wasOpen = attempt.open;
    const elapsedMs = Math.max(0, Math.round(this.now() - attempt.startedAt));
    const suspended = reason === "suspended" || !this.isRuntimeAvailable();
    const capacityDecline = this.options.role === "responder" && !attempt.open && reason === "runtime-capacity";
    this.teardownAttempt(peer, attempt, notifyPeer, capacityDecline ? "capacity" : void 0);
    if (suspended) {
      if (this.isRuntimeAvailable() || this.offAvailability === null) {
        this.scheduleFailureRetry(peer, "runtime-unavailable");
      }
      return;
    }
    if (wasActive) {
      this.options.onLog?.("warn", `agent-net webrtc fallback to relay peer=${peer.deviceId.slice(0, 8)} reason=${reason}`);
    } else if (!isRuntimeFailureReason(reason)) {
      let switchedToRelayTls = false;
      const sameNetworkEpoch = attempt.networkEpoch === this.networkEpoch;
      if (this.options.role === "initiator" && !sameNetworkEpoch) {
        if (!this.closed && this.peers.get(peer.deviceId) === peer && peer.capable && peer.peerResponds && !peer.relayPreferred && !peer.port.isRelayPreferred?.() && !peer.port.isDirectUdp?.()) {
          this.scheduleRetry(peer, 0);
        }
        return;
      }
      if (this.options.role === "initiator") {
        if (attempt.icePolicyMode === "all") {
          const isPostAnswerConnectFailure = attempt.stage === "open" && !wasOpen || attempt.stage === "verify" && attempt.verifySamplesCollected === 0;
          const isBlackholeLikeReason = reason === "negotiation-timeout" || reason === "network-failed" || reason === "peer-closed" || reason === "channel-closed";
          if (this.options.runtime.supportsIceTransportPolicy === true && attempt.hasRelayTlsServers && isPostAnswerConnectFailure && isBlackholeLikeReason && !peer.directPreferred && peer.port.isDirectPreferred?.() !== true) {
            peer.icePolicyMode = "relay-tls";
            peer.relayTlsUntil = this.now() + RELAY_TLS_STICKY_MS;
            peer.relayTlsFailures = 0;
            switchedToRelayTls = true;
          }
        } else {
          peer.relayTlsFailures += 1;
          if (peer.relayTlsFailures >= RELAY_TLS_MAX_CONSECUTIVE_FAILURES) {
            this.resetRelayTlsState(peer, false);
          }
        }
      }
      this.logNegotiationFailure(peer, reason, elapsedMs, attempt, switchedToRelayTls ? "relay-tls" : void 0);
      if (switchedToRelayTls && !peer.relayTlsFastRetryUsed && peer.failures === 0 && !this.closed && this.peers.get(peer.deviceId) === peer && peer.capable && peer.peerResponds && !peer.relayPreferred && !peer.port.isRelayPreferred?.() && !peer.port.isDirectUdp?.()) {
        peer.relayTlsFastRetryUsed = true;
        this.scheduleRetry(peer, Math.min(this.retryBaseMs, RELAY_TLS_FAST_RETRY_MS));
        return;
      }
    }
    this.scheduleFailureRetry(peer, reason);
  }
  scheduleRetry(peer, delayMs, staggered = false) {
    if (this.closed) return;
    const retryAt = this.now() + delayMs;
    if (peer.retryTimer) {
      if (staggered || peer.retryAt !== null && peer.retryAt >= retryAt) return;
      clearTimeout(peer.retryTimer);
      peer.retryTimer = null;
    }
    if (!staggered) {
      peer.retryAt = retryAt;
    }
    peer.retryTimer = setTimeout(() => {
      peer.retryTimer = null;
      if (!staggered) {
        peer.retryAt = null;
      }
      if (!this.closed && this.peers.get(peer.deviceId) === peer && !peer.attempt && peer.capable && peer.peerResponds && !peer.relayPreferred && !peer.port.isRelayPreferred?.()) {
        this.startOffer(peer, staggered);
      }
    }, delayMs);
    unrefTimer3(peer.retryTimer);
  }
  cleanupPeer(peer, notifyPeer) {
    if (peer.retryTimer) {
      clearTimeout(peer.retryTimer);
      peer.retryTimer = null;
    }
    peer.retryAt = null;
    if (peer.attempt) {
      this.teardownAttempt(peer, peer.attempt, notifyPeer);
    } else {
      this.setPeerActive(peer, false, null, null);
    }
  }
  sendSignal(peer, signal) {
    if ((signal.action === "offer" || signal.action === "answer") && signal.sdp.length > AGENT_NET_WEBRTC_MAX_SDP_BYTES) {
      this.options.onLog?.(
        "warn",
        `agent-net webrtc signaling sdp oversized peer=${peer.deviceId.slice(0, 8)} action=${signal.action} len=${signal.sdp.length}`
      );
      return false;
    }
    const payload = { rtcSignal: signal };
    const encodedBytes = textEncoder.encode(`${JSON.stringify(payload)}
`).byteLength;
    if (encodedBytes > MAX_OUTBOUND_SIGNAL_LINE_BYTES) {
      this.options.onLog?.(
        "warn",
        `agent-net webrtc signaling line oversized peer=${peer.deviceId.slice(0, 8)} action=${signal.action} bytes=${encodedBytes}`
      );
      return false;
    }
    try {
      peer.port.sendControl(payload);
      return true;
    } catch {
      return false;
    }
  }
};

// packages/agent-net/src/transport.ts
var PROLOGUE = "cindy/agent-net/device-link/2";
var SEND_PACKET_SIZE = 1350 - UDP_RELAY_UP_OVERHEAD;
var DRAIN_TIMEOUT_MS = 2e3;
var REFUSAL_MEMORY_MS = 3e4;
var DEFAULT_REPROBE_MS = 1e4;
var DEFAULT_NETWORK_REBIND_COOLDOWN_MS = 3e3;
var UDP_SEND_ERROR_THRESHOLD = 3;
var FATAL_UDP_SOCKET_ERRORS = /* @__PURE__ */ new Set(["EBADF", "ENOTSOCK", "EPIPE"]);
var AUTO_REBIND_BACKOFF_MS = [1e4, 3e4, 12e4];
var MAX_AUTO_REBINDS_WITHOUT_INBOUND = 2;
var DEFAULT_UDP_BLACKHOLE_TIMEOUT_MS = 5e3;
var DEFAULT_UDP_HEALTH_POLL_MS = 1e3;
var DATA = 68;
var CONTROL = 67;
var SESSION_LANE_BY_KIND = new Map(Object.entries(SESSION_LANE_KINDS).map(([lane, kind]) => [kind, lane]));
var hex = (bytes) => Buffer.from(bytes).toString("hex");
var CoreChannel = class {
  constructor(connection, localCandidates, reprobeMs, canSendUdpTo, publicOnly = false, relayAddress = () => null, localRelayVia = () => null, webrtcOverlay = null, webrtcDeviceId = null, deliverWebRtcDatagram, onRelayDiagnostics, onRouteEvent, localNetwork, isRelayAvailable) {
    this.connection = connection;
    this.canSendUdpTo = canSendUdpTo;
    this.publicOnly = publicOnly;
    this.webrtcOverlay = webrtcOverlay;
    this.webrtcDeviceId = webrtcDeviceId;
    this.deliverWebRtcDatagram = deliverWebRtcDatagram;
    this.localNetwork = localNetwork;
    this.isRelayAvailable = isRelayAvailable;
    this.remoteId = hex(connection.remotePublicKey);
    this.outbound = this.openDataStream();
    this.control = connection.openStream("interactive");
    this.control.write(Uint8Array.of(CONTROL));
    this.control.write(Buffer.from(`${JSON.stringify({ dataReset: true })}
`));
    this.localCandidates = localCandidates;
    this.router = new PathRouter({
      closed: () => this.events.closed || connection.closed,
      path: () => {
        const address = connection.closed ? null : connection.peerAddress();
        return address ? isLinkAddress(address) ? "relay" : "direct" : null;
      },
      directAddress: () => {
        const address = connection.closed ? null : connection.peerAddress();
        return address && !isLinkAddress(address) ? address : null;
      },
      activeRttMs: () => {
        const address = connection.closed ? null : connection.peerAddress();
        if (address && isLinkAddress(address) && this.webrtcDeviceId && this.webrtcOverlay?.isActive(this.webrtcDeviceId)) return null;
        const srtt = this.stats()?.srttUs;
        return typeof srtt === "number" && srtt > 0 ? srtt / 1e3 : null;
      },
      relayAddress,
      probe: (address) => {
        connection.probe(address);
      },
      measure: (address) => {
        connection.measure(address);
      },
      setPreferRelay: (prefer) => connection.setPreferRelay(prefer),
      writeControl: (line) => this.control.write(Buffer.from(line)),
      onRelayReprobe: () => this.exchange.supplement((line) => this.control.write(Buffer.from(line))),
      localRelayVia,
      ...onRelayDiagnostics ? { onRelayDiagnostics } : {},
      ...onRouteEvent ? { onRouteEvent } : {},
      wireBytes: () => {
        const stats = this.stats();
        return stats ? (stats.wireBytesSent ?? 0) + (stats.wireBytesReceived ?? 0) : null;
      }
    }, reprobeMs, void 0, void 0, localNetwork);
    this.announceCandidates();
    this.router.announceRelayVia();
    connection.on("probe-rtt", (address, rttUs) => this.router.onProbeRtt(address, isLinkAddress(address), rttUs));
    connection.on("stream", (stream) => {
      let kind = null;
      let text = "";
      let bodyKey = null, keyBytes = [];
      stream.on("data", (bytes) => {
        let chunk = bytes;
        if (kind === null) {
          kind = chunk[0];
          chunk = chunk.subarray(1);
          if (kind === DATA) this.activeInboundData.add(stream.id);
        }
        if (kind === DATA) {
          if (chunk.length) this.events.data(chunk, stream.id);
          return;
        }
        if (kind === SESSION_BODY_KIND) {
          if (!this.bodiesDeclared) {
            this.close();
            return;
          }
          while (bodyKey === null && chunk.length) {
            keyBytes.push(chunk[0]);
            chunk = chunk.subarray(1);
            if (keyBytes.length === 4) bodyKey = new DataView(Uint8Array.from(keyBytes).buffer).getUint32(0, false);
          }
          if (bodyKey !== null && chunk.length) this.sessionBody(bodyKey, chunk);
          return;
        }
        const lane = SESSION_LANE_BY_KIND.get(kind);
        if (lane) {
          if (chunk.length) this.sessionData(lane, chunk);
          return;
        }
        if (kind !== CONTROL || chunk.length > AGENT_NET_WEBRTC_CONTROL_MAX_BYTES * 4) {
          this.close();
          return;
        }
        text += Buffer.from(chunk).toString("utf8");
        for (let end = text.indexOf("\n"); end >= 0; end = text.indexOf("\n")) {
          if (end > AGENT_NET_WEBRTC_CONTROL_MAX_BYTES) {
            this.close();
            return;
          }
          this.onControl(text.slice(0, end));
          text = text.slice(end + 1);
          if (this.connection.closed) return;
        }
        if (text.length > AGENT_NET_WEBRTC_CONTROL_MAX_BYTES) {
          this.close();
          return;
        }
      });
      stream.on("end", () => {
        if (kind === DATA) {
          this.activeInboundData.delete(stream.id);
          this.endedInboundData.add(stream.id);
          if (!this.peerDataReset) {
            this.close();
          } else if (this.peerControlEnded && !this.hasPendingInboundData()) {
            clearTimeout(this.peerDrainTimer);
            this.peerDrainTimer = void 0;
            this.close();
          }
        } else if (kind === CONTROL && this.peerDataReset) {
          this.peerControlEnded = true;
          if (!this.hasPendingInboundData()) {
            clearTimeout(this.peerDrainTimer);
            this.peerDrainTimer = void 0;
            this.close();
          } else if (!this.peerDrainTimer) {
            this.peerDrainTimer = setTimeout(() => {
              this.peerDrainTimer = void 0;
              this.close();
            }, DRAIN_TIMEOUT_MS);
            this.peerDrainTimer.unref();
          }
        }
        if (kind === SESSION_BODY_KIND && bodyKey !== null) this.sessionBody(bodyKey, null);
      });
    });
    connection.on("drain", () => {
      this.scrubPendingGuarded();
      this.tryFinishGracefulClose();
    });
    connection.on("close", () => {
      clearTimeout(this.closeTimer);
      this.closeTimer = void 0;
      clearTimeout(this.peerDrainTimer);
      this.peerDrainTimer = void 0;
      this.drainingClose = false;
      this.gracefulFinished = true;
      if (!this.handoffSuppressed) {
        this.handoffUnstartedPendingGuarded(true, this.collectIncompleteReplacements());
      }
      this.router.stop();
      if (this.webrtcDeviceId && this.webrtcPort) {
        this.webrtcOverlay?.detachPeer(this.webrtcDeviceId, this.webrtcPort);
        this.webrtcPort = null;
      }
      this.events.close();
    });
    this.router.start();
  }
  remoteId;
  events = new ChannelEvents();
  closeTimer;
  outbound;
  guardedOutbound = null;
  control;
  peerDataResetState = "unknown";
  get peerDataReset() {
    return this.peerDataResetState === "supported";
  }
  pendingGuarded = [];
  pendingGuardedBytes = 0;
  drainingClose = false;
  gracefulFinished = false;
  peerControlEnded = false;
  activeInboundData = /* @__PURE__ */ new Set();
  endedInboundData = /* @__PURE__ */ new Set();
  expectedCloseDataStreams = null;
  peerDrainTimer;
  exchange = new CandidateExchange();
  localCandidates;
  router;
  sessionCapable = false;
  sessionsDeclared = false;
  peerSessionFeatures = [];
  sessionCapableHandlers = [];
  sessionStreams = null;
  sessionHandler = null;
  earlySession = [];
  earlySessionBytes = 0;
  sessionBodies = true;
  bodyStreams = /* @__PURE__ */ new Map();
  bodyHandler = null;
  earlyBodies = [];
  bodiesDeclared = false;
  pathHandlers = [];
  streamResetHandlers = [];
  webrtcPort = null;
  lastUnderlyingDirectUdp = false;
  earlyRtcControls = [];
  onAdopted() {
    if (this.events.closed || this.webrtcPort || !this.webrtcOverlay || !this.webrtcDeviceId || !this.deliverWebRtcDatagram) {
      return;
    }
    const deviceId = this.webrtcDeviceId;
    const deliver = this.deliverWebRtcDatagram;
    const port = {
      sendControl: (message) => {
        if (!this.events.closed) this.control.write(Buffer.from(`${JSON.stringify(message)}
`));
      },
      deliverDatagram: (datagram) => deliver(datagram),
      relayRttMs: () => {
        const srtt = this.stats()?.srttUs;
        return typeof srtt === "number" && srtt > 0 ? srtt / 1e3 : null;
      },
      isRelayAvailable: () => this.isRelayAvailable?.(deviceId) !== false,
      isDirectUdp: () => {
        const address = this.connection.closed ? null : this.connection.peerAddress();
        return Boolean(address && !isLinkAddress(address));
      },
      isRelayPreferred: () => this.router.effectivePreferRelay(),
      isDirectPreferred: () => this.router.effectivePreferDirect(),
      onActiveChanged: () => {
        if (!this.events.closed) {
          const current = this.path();
          for (const handler of this.pathHandlers) handler(current);
        }
      }
    };
    this.webrtcPort = port;
    this.webrtcOverlay.attachPeer(deviceId, port);
    for (const queued of this.earlyRtcControls.splice(0)) {
      this.webrtcOverlay.onControl(deviceId, queued, port);
    }
  }
  hasPendingInboundData() {
    if (this.activeInboundData.size > 0) return true;
    if (this.expectedCloseDataStreams) {
      for (const id of this.expectedCloseDataStreams) {
        if (!this.endedInboundData.has(id)) return true;
      }
    }
    return false;
  }
  handoffSuppressed = false;
  collectIncompleteReplacements() {
    const items = [];
    for (const stream of [this.outbound, this.guardedOutbound]) {
      const taken = stream?.takeIncompleteReplacements?.();
      if (taken?.length) items.push(...taken);
    }
    return items;
  }
  scrubPendingGuarded() {
    if (this.connection.closed || this.pendingGuarded.length === 0) return;
    let moved = false;
    for (let i = 0; i < this.pendingGuarded.length; ) {
      const entry = this.pendingGuarded[i];
      if (!entry.guard.isAuthorized()) {
        this.pendingGuarded.splice(i, 1);
        this.pendingGuardedBytes -= entry.bytes.length;
        const replacement = entry.guard.replacement;
        if (replacement && replacement.length > 0 && !this.gracefulFinished) {
          this.outbound.write(replacement, void 0, entry.resend, true);
        }
        moved = true;
        continue;
      }
      i += 1;
    }
    if (moved) this.tryFinishGracefulClose();
  }
  handoffUnstartedPendingGuarded(handoffReplacements = false, extraHandoff = []) {
    const handoff = [...extraHandoff];
    const queued = this.pendingGuarded.splice(0);
    this.pendingGuardedBytes = 0;
    for (const entry of queued) {
      if (!entry.guard.isAuthorized()) {
        const replacement = entry.guard.replacement;
        if (replacement && replacement.length > 0) {
          if (!handoffReplacements && !this.gracefulFinished && !this.connection.closed) {
            this.outbound.write(replacement, void 0, entry.resend, true);
          } else {
            handoff.push({ bytes: replacement, ...entry.resend ? { resend: true } : {}, handoffOnClose: true });
          }
        }
        continue;
      }
      handoff.push({ bytes: entry.bytes, guard: entry.guard, ...entry.resend ? { resend: true } : {} });
    }
    if (handoff.length > 0) {
      for (const handler of this.streamResetHandlers) handler(handoff);
    }
  }
  flushPendingGuarded(state) {
    if (this.peerDataResetState === "unknown") this.peerDataResetState = state;
    if (this.connection.closed || this.pendingGuarded.length === 0) return;
    if (this.events.closed && !this.drainingClose) return;
    if (this.drainingClose && !this.peerDataReset) {
      this.handoffUnstartedPendingGuarded();
      this.tryFinishGracefulClose();
      return;
    }
    const queued = this.pendingGuarded.splice(0);
    this.pendingGuardedBytes = 0;
    for (const entry of queued) {
      if (!entry.guard.isAuthorized()) {
        const replacement = entry.guard.replacement;
        if (replacement && replacement.length > 0 && !this.gracefulFinished) {
          this.outbound.write(replacement, void 0, entry.resend, true);
        }
        continue;
      }
      if (this.peerDataReset) {
        this.guardedOutbound ??= this.openDataStream(true);
        this.guardedOutbound.write(entry.bytes, entry.guard, entry.resend);
      } else {
        this.outbound.write(entry.bytes, entry.guard, entry.resend);
      }
    }
    this.tryFinishGracefulClose();
  }
  onControl(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (!message || typeof message !== "object") return;
    if (message.dataReset === true) {
      this.flushPendingGuarded("supported");
    } else if (this.peerDataResetState === "unknown") {
      this.flushPendingGuarded("legacy");
    }
    if (Array.isArray(message.closeDataStreams)) {
      this.expectedCloseDataStreams = new Set(
        message.closeDataStreams.filter((id) => typeof id === "number" && Number.isInteger(id) && id > 0).slice(0, 16)
      );
    }
    this.router.onPeerRelayVia(message);
    if (Array.isArray(message.session) && message.session.includes(AGENT_NET_SESSION_V1) && !this.sessionCapable) {
      this.sessionCapable = true;
      this.peerSessionFeatures = message.session.filter((value) => typeof value === "string" && value !== AGENT_NET_SESSION_V1 && value.length <= 64).slice(0, 16);
      for (const handler of this.sessionCapableHandlers.splice(0)) handler();
    }
    this.router.onPeerPreference(message);
    if (!this.events.closed && this.webrtcDeviceId) {
      if (this.webrtcPort) {
        this.webrtcOverlay?.setRelayPreferred(
          this.webrtcDeviceId,
          this.router.effectivePreferRelay(),
          this.webrtcPort
        );
        this.webrtcOverlay?.setDirectPreferred(
          this.webrtcDeviceId,
          this.router.effectivePreferDirect(),
          this.webrtcPort
        );
      }
      const record4 = message;
      if (record4.rtc !== void 0 || record4.rtcSignal !== void 0) {
        if (this.webrtcPort) {
          this.webrtcOverlay?.onControl(this.webrtcDeviceId, record4, this.webrtcPort);
        } else if (this.earlyRtcControls.length < 8) {
          this.earlyRtcControls.push(record4);
        }
      }
    }
    const batch = this.exchange.read(message, (item) => this.canSendUdpTo(item) && (!this.publicOnly || !isPrivate(item.address)));
    if (!batch) return;
    if (batch.append) this.router.appendCandidates(batch.candidates);
    else {
      this.router.setCandidates(batch.candidates, this.localNetwork?.(true));
    }
  }
  announceCandidates() {
    if (this.events.closed) return;
    const candidates = this.exchange.start(this.localCandidates);
    this.control.write(Buffer.from(`${JSON.stringify({ candidates })}
`));
  }
  pathMetrics(mode) {
    const base = this.router.pathMetrics(mode);
    const address = this.connection.closed ? null : this.connection.peerAddress();
    const isLink = Boolean(address && isLinkAddress(address));
    if (isLink && this.webrtcDeviceId) {
      const rtcRoute = this.webrtcOverlay?.webrtcRoute(this.webrtcDeviceId) ?? null;
      const webrtcRttMs = this.webrtcOverlay?.rttMs(this.webrtcDeviceId) ?? null;
      if (rtcRoute === "direct") return { ...base, directRttMs: webrtcRttMs, directTransport: "webrtc", webrtcRttMs };
      if (rtcRoute === "turn") return { ...base, peerRelayVia: "webrtc", webrtcRttMs };
    }
    return base;
  }
  setPathPreference(preference, retryWebRtc = false) {
    this.router.setPathPreference(preference);
    if (!this.events.closed && this.webrtcDeviceId && this.webrtcPort) {
      this.webrtcOverlay?.setRelayPreferred(
        this.webrtcDeviceId,
        this.router.effectivePreferRelay(),
        this.webrtcPort
      );
      this.webrtcOverlay?.setDirectPreferred(
        this.webrtcDeviceId,
        this.router.effectivePreferDirect(),
        this.webrtcPort,
        retryWebRtc
      );
    }
  }
  isPreferringRelay() {
    return this.router.effectivePreferRelay();
  }
  rerankCandidates() {
    this.router.rerankCandidates();
  }
  onLocalNetworkChanged() {
    this.router.onLocalNetworkChanged();
  }
  directStalled() {
    if (this.events.closed) return;
    this.router.onDirectStalled();
    if (this.webrtcDeviceId) this.webrtcOverlay?.noteDirectStall(this.webrtcDeviceId);
  }
  openDataStream(guarded = false) {
    const stream = this.connection.openStream("normal");
    stream.write(Uint8Array.of(DATA));
    stream.onPartialRevoke((surviving) => {
      const items = surviving;
      if (guarded && this.peerDataReset && (!this.events.closed || this.drainingClose) && !this.connection.closed) {
        try {
          this.guardedOutbound = null;
          for (const entry of items) {
            if (!entry.guard) {
              this.outbound.write(entry.bytes, void 0, entry.resend, true);
            } else {
              this.guardedOutbound ??= this.openDataStream(true);
              this.guardedOutbound.write(entry.bytes, entry.guard, entry.resend);
            }
          }
          this.tryFinishGracefulClose();
          return;
        } catch {
        }
      }
      for (const handler of this.streamResetHandlers) handler(items);
      this.close({ drain: false });
    });
    return stream;
  }
  send(bytes, guard, resend, handoffOnClose = false) {
    if (this.events.closed) return;
    if (this.pendingGuarded.length > 0) this.scrubPendingGuarded();
    if (guard && !guard.isAuthorized()) {
      if (!guard.replacement || guard.replacement.length === 0) return;
      bytes = guard.replacement;
      guard = void 0;
      handoffOnClose = true;
    }
    if (this.bufferedAmount + bytes.length > MAX_CHANNEL_PENDING_BYTES) throw new Error("AGENT_NET_TRANSPORT_BACKPRESSURE");
    if (guard) {
      if (this.peerDataResetState === "supported") {
        this.guardedOutbound ??= this.openDataStream(true);
        this.guardedOutbound.write(bytes, guard, resend);
        return;
      }
      if (this.peerDataResetState === "unknown") {
        this.pendingGuarded.push({ bytes: bytes.slice(), guard, ...resend ? { resend: true } : {} });
        this.pendingGuardedBytes += bytes.length;
        return;
      }
    }
    this.outbound.write(bytes, guard, resend, handoffOnClose);
  }
  get bufferedAmount() {
    return this.outbound.pendingBytes + (this.guardedOutbound?.pendingBytes ?? 0) + this.pendingGuardedBytes + this.control.pendingBytes;
  }
  onData(handler) {
    this.events.onData(handler);
  }
  onClose(handler) {
    this.events.onClose(handler);
  }
  onStreamReset(handler) {
    this.streamResetHandlers.push(handler);
  }
  onDrain(handler) {
    this.connection.on("drain", handler);
  }
  declareSessions(features = []) {
    if (this.sessionsDeclared || this.events.closed) return;
    this.sessionsDeclared = true;
    this.bodiesDeclared = features.includes(AGENT_NET_SESSION_V2);
    this.control.write(Buffer.from(`${JSON.stringify({ session: [AGENT_NET_SESSION_V1, ...features] })}
`));
  }
  sessionFeatures() {
    return this.peerSessionFeatures;
  }
  onSessionCapable(handler) {
    if (this.sessionCapable) handler();
    else this.sessionCapableHandlers.push(handler);
  }
  sessionWire() {
    if (!this.sessionCapable || this.events.closed) return null;
    if (!this.sessionStreams) {
      const open = (lane) => {
        const stream = this.connection.openStream(SESSION_LANE_PRIORITY[lane]);
        stream.write(Uint8Array.of(SESSION_LANE_KINDS[lane]));
        return stream;
      };
      this.sessionStreams = { control: open("control"), normal: open("normal"), background: open("background") };
    }
    const streams = this.sessionStreams, channel2 = this;
    return {
      write: (lane, bytes) => {
        if (!this.events.closed) streams[lane].write(bytes);
      },
      get bufferedAmount() {
        return streams.control.pendingBytes + streams.control.coreBufferedBytes + streams.normal.pendingBytes + streams.normal.coreBufferedBytes + streams.background.pendingBytes + channel2.bodiesBuffered();
      },
      onData: (handler) => {
        this.sessionHandler = handler;
        for (const [lane, bytes] of this.earlySession.splice(0)) handler(lane, bytes);
        this.earlySessionBytes = 0;
      },
      openBody: (lane, key2) => this.openBody(lane, key2),
      onBody: (handler) => {
        this.bodyHandler = handler;
        for (const [key2, bytes] of this.earlyBodies.splice(0)) handler(key2, bytes);
      },
      onDrain: (handler) => this.onDrain(handler)
    };
  }
  bodiesBuffered() {
    let total = 0;
    for (const [stream, lane] of this.bodyStreams) {
      const buffered = stream.pendingBytes + (lane === "background" ? 0 : stream.coreBufferedBytes);
      if (buffered === 0 && stream.handedOver) this.bodyStreams.delete(stream);
      else total += buffered;
    }
    return total;
  }
  openBody(lane, key2) {
    if (this.events.closed) return null;
    let stream;
    try {
      stream = this.connection.openStream(SESSION_LANE_PRIORITY[lane]);
    } catch {
      return null;
    }
    const head = new Uint8Array(5);
    head[0] = SESSION_BODY_KIND;
    new DataView(head.buffer).setUint32(1, key2, false);
    stream.write(head);
    this.bodyStreams.set(stream, lane);
    return {
      write: (bytes) => {
        if (!this.events.closed) stream.write(bytes);
      },
      finish: () => stream.finish(),
      abandon: () => {
        if (stream.abandon() === null) stream.finish();
        this.bodyStreams.delete(stream);
      }
    };
  }
  sessionBody(key2, bytes) {
    if (this.bodyHandler) {
      this.bodyHandler(key2, bytes);
      return;
    }
    this.earlySessionBytes += (bytes?.length ?? 0) + EARLY_BODY_EVENT_BYTES;
    if (this.earlySessionBytes > MAX_EARLY_SESSION_BYTES) {
      this.close();
      return;
    }
    this.earlyBodies.push([key2, bytes && bytes.slice()]);
  }
  sessionData(lane, bytes) {
    if (this.sessionHandler) {
      this.sessionHandler(lane, bytes);
      return;
    }
    this.earlySessionBytes += bytes.length;
    if (this.earlySessionBytes > MAX_EARLY_SESSION_BYTES) {
      this.close();
      return;
    }
    this.earlySession.push([lane, bytes.slice()]);
  }
  stats() {
    return this.connection.closed ? null : this.connection.stats();
  }
  addressKind() {
    const address = this.connection.closed ? null : this.connection.peerAddress();
    if (!address) return null;
    if (isLinkAddress(address)) return "relay";
    const [a, b] = address.address.split(".").map(Number);
    if (address.address.includes(":")) return /^(::1|fe80:|fc|fd)/i.test(address.address) ? "private" : "public";
    if (a === 127) return "loopback";
    const isPrivate2 = a === 10 || a === 172 && b >= 16 && b < 32 || a === 192 && b === 168 || a === 100 && b >= 64 && b < 128 || a === 169 && b === 254;
    return isPrivate2 ? "private" : "public";
  }
  underlyingPath() {
    const address = this.connection.closed ? null : this.connection.peerAddress();
    if (!address) return null;
    return isLinkAddress(address) ? "relay" : "direct";
  }
  syncUnderlyingDirectUdp(path) {
    if (this.events.closed || path === null) return;
    const isDirectUdp = path === "direct";
    if (isDirectUdp === this.lastUnderlyingDirectUdp) return;
    this.lastUnderlyingDirectUdp = isDirectUdp;
    if (this.webrtcDeviceId && this.webrtcPort) {
      this.webrtcOverlay?.setDirectUdp(this.webrtcDeviceId, isDirectUdp, this.webrtcPort);
    }
  }
  path() {
    const address = this.connection.closed ? null : this.connection.peerAddress();
    if (!address) return null;
    if (isLinkAddress(address)) {
      return this.webrtcDeviceId && this.webrtcOverlay?.webrtcRoute(this.webrtcDeviceId) === "direct" ? "direct" : "relay";
    }
    return "direct";
  }
  usesSharedRelay() {
    const address = this.connection.closed ? null : this.connection.peerAddress();
    if (!address || !isLinkAddress(address)) return false;
    return !(this.webrtcDeviceId && this.webrtcOverlay?.isActive(this.webrtcDeviceId));
  }
  onPathChange(handler) {
    this.pathHandlers.push(handler);
  }
  tryFinishGracefulClose() {
    if (!this.drainingClose || this.gracefulFinished || this.connection.closed) return;
    if (this.pendingGuarded.length > 0) return;
    if (this.guardedOutbound && this.guardedOutbound.pendingBytes > 0) return;
    this.finishGracefulClose();
  }
  finishGracefulClose() {
    if (this.gracefulFinished || this.connection.closed) return;
    this.gracefulFinished = true;
    const closeDataStreams = [this.outbound.id, ...this.guardedOutbound ? [this.guardedOutbound.id] : []].filter((id) => typeof id === "number" && Number.isInteger(id) && id > 0);
    if (closeDataStreams.length > 0) {
      this.control.write(Buffer.from(`${JSON.stringify({ closeDataStreams })}
`));
    }
    this.outbound.finish();
    this.guardedOutbound?.finish();
    this.control.finish();
    if (this.sessionStreams) for (const stream of Object.values(this.sessionStreams)) stream.finish();
  }
  close(options) {
    if (this.connection.closed) return;
    if (options?.drain === false) {
      this.handoffSuppressed = true;
      this.drainingClose = false;
      this.gracefulFinished = true;
      this.pendingGuarded.length = 0;
      this.pendingGuardedBytes = 0;
      clearTimeout(this.peerDrainTimer);
      this.peerDrainTimer = void 0;
      this.router.stop();
      this.events.close();
      this.connection.close();
      return;
    }
    if (this.events.closed || this.drainingClose) return;
    this.scrubPendingGuarded();
    this.drainingClose = true;
    this.router.stop();
    this.events.close();
    clearTimeout(this.peerDrainTimer);
    this.peerDrainTimer = void 0;
    this.tryFinishGracefulClose();
    this.closeTimer = setTimeout(() => {
      this.handoffUnstartedPendingGuarded(true, this.collectIncompleteReplacements());
      this.finishGracefulClose();
      this.connection.close();
    }, DRAIN_TIMEOUT_MS);
    this.closeTimer.unref();
  }
};
async function createCoreTransport(options) {
  const relay = options.relay;
  const udp = options.udp !== false;
  const reprobeMs = options.reprobeMs ?? DEFAULT_REPROBE_MS;
  const links = /* @__PURE__ */ new Map();
  const relayIdOf = /* @__PURE__ */ new Map();
  let endpoint3;
  let relayUdp = null;
  const webrtcOverlay = options.webrtcRuntime ? new AgentNetWebRtcOverlay({
    runtime: options.webrtcRuntime,
    role: options.webrtcRole ?? "responder",
    natProfile: () => computeDiagnostics(),
    onLog: options.onLog
  }) : null;
  const relaySends = new RelaySendCounters();
  const linkFor = (relayId) => {
    let link = links.get(relayId);
    if (!link) {
      link = endpoint3.createLink((datagram) => {
        if (relay?.guest?.canSend(relayId) === false) return;
        if (webrtcOverlay?.send(relayId, datagram)) return;
        if (!relayUdp?.send(relayId, datagram)) relay.uplink.send(relayId, datagram);
      }, 1);
      links.set(relayId, link);
      relayIdOf.set(link.id, relayId);
    }
    return link;
  };
  const refused = /* @__PURE__ */ new Map();
  let admissionVersion = options.admissionVersion?.();
  const admit = ({ publicKey, from }) => {
    const version = options.admissionVersion?.();
    if (version !== admissionVersion) {
      refused.clear();
      admissionVersion = version;
    }
    const id = hex(publicKey);
    const source = isLinkAddress(from) ? `relay:${relayIdOf.get(from.link)}` : `${from.address}|${from.port}`;
    const key2 = `${id}|${source}`;
    const now = performance.now();
    const at = refused.get(key2);
    if (at !== void 0 && now - at < REFUSAL_MEMORY_MS) return false;
    const known = options.admit(id);
    const bound = !isLinkAddress(from) || options.relayIdOf?.(id) === relayIdOf.get(from.link);
    if (known && bound) return true;
    if (refused.size >= 1024) refused.clear();
    refused.set(key2, now);
    return false;
  };
  let stun = null;
  let closed = false;
  let rawUdpInboundCount = 0;
  let triggerRebind = () => false;
  const identity = options.identity ?? generateIdentity();
  const bindAddress = options.bindAddress ?? "0.0.0.0";
  const supportsIpv6 = bindAddress.includes(":");
  const canSendUdpTo = ({ address }) => {
    const family = isIP(address);
    return udp && (family === 4 || family === 6 && supportsIpv6);
  };
  const requestedPort = validBindPort(options.bindPort);
  if (options.bindPort !== void 0 && options.bindPort !== 0 && requestedPort === void 0) {
    options.onLog?.("warn", `agent-net ignoring invalid bindPort=${String(options.bindPort)}; using ephemeral UDP port`);
  }
  const createEndpoint = (port) => Endpoint.create({
    identity,
    prologue: PROLOGUE,
    sendPacketSize: SEND_PACKET_SIZE,
    ...options.module ? { module: options.module } : {},
    bind: { address: bindAddress, port },
    udp,
    udpTraffic: options.udpTraffic,
    accept: { admit },
    intercept: (datagram) => {
      rawUdpInboundCount += 1;
      return relayUdp?.intercept(datagram) || (stun?.intercept(datagram) ?? false);
    },
    onUdpSendError: (error, { consecutiveErrors }) => {
      if (closed || !udp) return;
      const errCode = error.code;
      if (consecutiveErrors >= UDP_SEND_ERROR_THRESHOLD || errCode !== void 0 && FATAL_UDP_SOCKET_ERRORS.has(errCode)) {
        triggerRebind("send-errors");
      }
    },
    ...options.tap ? {
      tap: (direction, datagram, address) => direction === "out" && options.tap(datagram, isLinkAddress(address) ? "relay" : "udp")
    } : {}
  });
  if (udp && requestedPort !== void 0) {
    try {
      endpoint3 = await createEndpoint(requestedPort);
      options.onLog?.("info", `agent-net UDP listening on fixed port ${endpoint3.address().port}`);
    } catch (error) {
      const errCode = error?.code;
      if (errCode !== "EADDRINUSE" && errCode !== "EACCES") throw error;
      endpoint3 = await createEndpoint(0);
      options.onLog?.("warn", `agent-net fixed UDP port ${requestedPort} unavailable (${errCode}); fell back to ephemeral port ${endpoint3.address().port}`);
    }
  } else {
    endpoint3 = await createEndpoint(0);
  }
  relay?.uplink.onDatagram((relayId, datagram) => {
    relayUdp?.noteInbound(false);
    linkFor(relayId).deliver(datagram);
  });
  if (udp && relay?.udpCredentials && options.relayUdpServer) {
    const credentials = relay.udpCredentials;
    relayUdp = new RelayUdpPath({
      sendUdp: (to, datagram) => endpoint3.sendUdp(to, datagram),
      server: options.relayUdpServer,
      credentials: () => credentials(),
      peers: () => (options.admittedPeers?.() ?? []).map((peer) => peer.relayId),
      deliver: (relayId, datagram) => linkFor(relayId).deliver(datagram),
      relayedSendCounters: () => relaySends.sampleDetailed((function* () {
        for (const channel2 of channels) {
          const stats = channel2.stats();
          if (stats) yield {
            key: channel2,
            relay: channel2.usesSharedRelay(),
            retransmitted: stats.retransmittedSegments ?? 0,
            sent: stats.packetsSent ?? 0,
            acknowledgedBytes: stats.acknowledgedBytes ?? 0
          };
        }
      })())
    });
  }
  const publicOnly = options.publicCandidatesOnly === true;
  const candidates = [];
  let localInterfaces = [];
  const channels = /* @__PURE__ */ new Set();
  const readInterfaces = () => {
    try {
      return localInterfaceCandidates(endpoint3);
    } catch {
      return localInterfaces;
    }
  };
  const channelFor = (connection) => {
    if (udp) refreshInterfaces();
    const remoteId = hex(connection.remotePublicKey);
    const peerDeviceId = relay ? options.relayIdOf?.(remoteId) ?? null : null;
    const channel2 = new CoreChannel(
      connection,
      candidates,
      reprobeMs,
      canSendUdpTo,
      publicOnly,
      () => {
        const id = relay && options.relayIdOf?.(remoteId);
        return id ? linkFor(id).address : null;
      },
      () => !relay || closed ? null : relayUdp?.up ? "udp" : "websocket",
      webrtcOverlay,
      peerDeviceId,
      peerDeviceId ? (datagram) => linkFor(peerDeviceId).deliver(datagram) : void 0,
      options.onLog ? (info) => {
        const local = computeDiagnostics();
        options.onLog("info", formatPeerRelayDiagnosticsLog({
          peer: peerDeviceId ?? remoteId,
          reason: info.reason,
          peerPublicCandidates: info.peerPublicCandidates,
          peerLocalCandidates: info.peerLocalCandidates,
          localPublicCandidates: local.publicCandidates,
          localLocalCandidates: local.localCandidates,
          directRttMs: info.directRttMs,
          relayRttMs: info.relayRttMs
        }));
      } : void 0,
      options.onLog ? (event) => options.onLog("info", formatPeerRouteEventLog(peerDeviceId ?? remoteId, event)) : void 0,
      (fresh) => ({
        interfaces: fresh && udp ? readInterfaces() : localInterfaces,
        ...options.hasRoute ? { hasRoute: options.hasRoute } : {},
        ...options.routes ? { routes: options.routes } : {}
      }),
      (id) => relay?.isAvailable?.(id) !== false
    );
    channels.add(channel2);
    connection.once("close", () => channels.delete(channel2));
    return channel2;
  };
  endpoint3.on("connection", (connection) => {
    const channel2 = channelFor(connection);
    connection.once("established", () => options.onIncoming(channel2));
  });
  const dial = { ...udp ? { udp: endpoint3.address() } : {}, ...relay ? { relayId: relay.deviceId } : {} };
  const networkRebindCooldownMs = options.udpRebindCooldownMs ?? DEFAULT_NETWORK_REBIND_COOLDOWN_MS;
  const blackholeTimeoutMs = options.udpBlackholeTimeoutMs ?? DEFAULT_UDP_BLACKHOLE_TIMEOUT_MS;
  const autoRebindCooldownMs = (streak) => {
    const base = AUTO_REBIND_BACKOFF_MS[Math.min(streak, AUTO_REBIND_BACKOFF_MS.length - 1)];
    if (options.udpRebindCooldownMs === void 0) return base;
    return Math.max(options.udpRebindCooldownMs, Math.round(options.udpRebindCooldownMs * (base / AUTO_REBIND_BACKOFF_MS[0])));
  };
  let socketOpenedAt = performance.now();
  let lastRebindAt = Number.NEGATIVE_INFINITY;
  let lastUdpAliveAt = Number.NEGATIVE_INFINITY;
  let autoRebindStreak = 0;
  let autoRebindsWithoutInbound = 0;
  let directCollapseAt = null;
  let rebinding = null;
  let pendingNetworkRefresh = false;
  let lastObservedRawUdpInbound = 0;
  const channelDirectState = /* @__PURE__ */ new WeakMap();
  const noteUdpAlive = (at = performance.now()) => {
    if (at > lastUdpAliveAt) lastUdpAliveAt = at;
    if (at > socketOpenedAt) {
      autoRebindStreak = 0;
      autoRebindsWithoutInbound = 0;
    }
  };
  let activeStunServers = dedupeStunServers(options.stunServers ?? []);
  let gathering = 0;
  let stunObservations = [];
  let portMapped = null;
  let lastLoggedDiagnostics = "";
  const computeDiagnostics = () => {
    const localPort = udp ? endpoint3.address().port : null;
    const { natMapping, portPreserving } = classifyNatMapping(stunObservations, localPort);
    let localCandidates = 0;
    let publicCandidates = 0;
    for (const candidate of candidates) {
      if (isPrivate(candidate.address)) localCandidates += 1;
      else publicCandidates += 1;
    }
    return {
      natMapping,
      portPreserving,
      stunResponses: stunObservations.length,
      portMapped: portMapped?.protocol ?? null,
      localCandidates,
      publicCandidates
    };
  };
  const maybeLogDiagnostics = () => {
    if (!options.onLog || !stunObservations.length && !portMapped) return;
    const snapshot = computeDiagnostics();
    const line = formatTransportDiagnosticsLog(snapshot);
    if (line === lastLoggedDiagnostics) return;
    lastLoggedDiagnostics = line;
    const level = snapshot.natMapping === "symmetric" || snapshot.natMapping === "multi-egress" ? "warn" : "info";
    options.onLog(level, line);
  };
  const publishCandidates = () => {
    const roundFound = [...localInterfaces, ...stunObservations];
    const mappedCandidate = portMappingToCandidate(portMapped);
    const combined = mappedCandidate ? [...roundFound, mappedCandidate] : roundFound;
    const next = normalizeCandidates(combined, publicOnly);
    const changed = !sameCandidateList(candidates, next);
    if (changed) {
      candidates.splice(0, candidates.length, ...next);
      for (const channel2 of channels) channel2.announceCandidates();
    }
    maybeLogDiagnostics();
  };
  const enablePortMap = udp && !publicOnly && (options.createPortMap !== void 0 || options.portMapping !== false && bindAddress === "0.0.0.0");
  const portMapper = enablePortMap ? (options.createPortMap ?? createPortMapSession)((mapping) => {
    if (closed) return;
    portMapped = mapping;
    publishCandidates();
  }) : null;
  const queryStunServers = (round, servers) => {
    if (!servers.length || closed || round !== gathering) return;
    if (!stun) stun = new StunClient((to, datagram) => endpoint3.sendUdp(to, datagram));
    const client = stun;
    for (const server of servers) {
      void client.query(server).then((mapped) => {
        if (closed || round !== gathering || !mapped) return;
        noteUdpAlive();
        stunObservations.push(mapped);
        publishCandidates();
      }).catch(() => void 0);
    }
  };
  const refreshInterfaces = () => {
    localInterfaces = readInterfaces();
    publishCandidates();
  };
  const gather = () => {
    const round = ++gathering;
    stun?.close();
    stun = null;
    stunObservations = [];
    localInterfaces = localInterfaceCandidates(endpoint3);
    publishCandidates();
    queryStunServers(round, activeStunServers);
    portMapper?.refresh(endpoint3.address().port);
  };
  const refreshAfterNetworkChange = () => {
    if (closed) return;
    endpoint3.localAddressChanged();
    if (udp) gather();
    relayUdp?.networkChanged();
    for (const channel2 of channels) channel2.onLocalNetworkChanged();
  };
  triggerRebind = (reason) => {
    if (closed || !udp) return false;
    if (rebinding) {
      if (reason === "network-changed") pendingNetworkRefresh = true;
      return true;
    }
    const now = performance.now();
    if (reason !== "network-changed") {
      const maxAuto = reason === "udp-blackhole" && lastUdpAliveAt < socketOpenedAt ? 1 : MAX_AUTO_REBINDS_WITHOUT_INBOUND;
      if (autoRebindsWithoutInbound >= maxAuto) return false;
      if (now - lastRebindAt < autoRebindCooldownMs(autoRebindStreak)) return false;
      autoRebindStreak += 1;
      autoRebindsWithoutInbound += 1;
    } else if (now - lastRebindAt < networkRebindCooldownMs) {
      return false;
    }
    lastRebindAt = now;
    directCollapseAt = null;
    const run = (async () => {
      try {
        if (requestedPort !== void 0) {
          try {
            await endpoint3.rebind({ address: bindAddress, port: requestedPort }, false);
          } catch (error) {
            const errCode = error?.code;
            if (errCode !== "EADDRINUSE" && errCode !== "EACCES") throw error;
            await endpoint3.rebind({ address: bindAddress, port: 0 }, false);
            options.onLog?.("warn", `agent-net fixed UDP port ${requestedPort} unavailable on rebind (${errCode}); fell back to ephemeral port ${endpoint3.address().port}`);
          }
        } else {
          await endpoint3.rebind({ address: bindAddress, port: 0 }, false);
        }
        if (closed) return;
        const previousPort = dial.udp?.port;
        socketOpenedAt = performance.now();
        dial.udp = endpoint3.address();
        if (previousPort !== dial.udp.port) {
          portMapped = null;
          lastLoggedDiagnostics = "";
        }
        options.onLocalPortChanged?.(dial.udp.port, reason);
        refreshAfterNetworkChange();
      } catch {
        if (!closed) refreshAfterNetworkChange();
      }
    })();
    rebinding = run;
    void run.finally(() => {
      if (rebinding === run) rebinding = null;
      if (pendingNetworkRefresh && !closed) {
        pendingNetworkRefresh = false;
        refreshAfterNetworkChange();
      }
    });
    return true;
  };
  const checkUdpHealth = () => {
    if (closed || !udp || rebinding) return;
    const now = performance.now();
    const udpInboundMoved = rawUdpInboundCount > lastObservedRawUdpInbound;
    lastObservedRawUdpInbound = rawUdpInboundCount;
    if (relayUdp && relayUdp.verifiedAt > lastUdpAliveAt) noteUdpAlive(relayUdp.verifiedAt);
    let directCount = 0;
    let directRetransmittingWithoutUdp = false;
    let unwantedRelayCount = 0;
    let collapsedThisTick = false;
    for (const channel2 of channels) {
      const path = channel2.underlyingPath();
      channel2.syncUnderlyingDirectUdp(path);
      const prev = channelDirectState.get(channel2);
      const stats = channel2.stats();
      const packetsReceived = stats?.packetsReceived ?? prev?.packetsReceived ?? 0;
      const retransmitted = stats?.retransmittedSegments ?? prev?.retransmitted ?? 0;
      if (path === "direct") {
        directCount += 1;
        if (!prev || !prev.direct || packetsReceived > prev.packetsReceived && udpInboundMoved) noteUdpAlive(now);
        else if (!udpInboundMoved && retransmitted > prev.retransmitted) directRetransmittingWithoutUdp = true;
        channelDirectState.set(channel2, { direct: true, packetsReceived, retransmitted });
      } else if (path === "relay") {
        if (!channel2.isPreferringRelay()) {
          unwantedRelayCount += 1;
          if (prev?.direct) collapsedThisTick = true;
        }
        channelDirectState.set(channel2, { direct: false, packetsReceived, retransmitted });
      }
    }
    if (directCount > 0) {
      directCollapseAt = null;
      if (directRetransmittingWithoutUdp) relayUdp?.probeRegistrationNow();
      if (relayUdp && relayUdp.verifiedAt >= socketOpenedAt && relayUdp.unackedDurationMs(now) >= blackholeTimeoutMs && now - lastUdpAliveAt >= blackholeTimeoutMs) {
        triggerRebind("udp-blackhole");
      }
      return;
    }
    if (collapsedThisTick && unwantedRelayCount > 0) {
      directCollapseAt ??= now;
      relayUdp?.probeRegistrationNow();
    }
    if (directCollapseAt !== null) {
      if (lastUdpAliveAt > directCollapseAt || unwantedRelayCount === 0) {
        directCollapseAt = null;
      } else if (now - directCollapseAt >= blackholeTimeoutMs) {
        triggerRebind("udp-blackhole");
        return;
      } else {
        relayUdp?.probeRegistrationNow();
      }
    }
    if (relayUdp && relayUdp.unackedDurationMs(now) >= blackholeTimeoutMs && now - lastUdpAliveAt >= blackholeTimeoutMs) {
      triggerRebind("udp-blackhole");
    }
  };
  const healthPollMs = Math.min(DEFAULT_UDP_HEALTH_POLL_MS, Math.max(50, Math.floor(blackholeTimeoutMs / 4)));
  const healthTimer = udp ? setInterval(checkUdpHealth, healthPollMs) : null;
  healthTimer?.unref();
  if (udp) gather();
  return {
    id: hex(endpoint3.publicKey),
    dial,
    async connect(entry) {
      if (!options.admit(entry.id)) throw new Error("peer is not in the roster");
      const target = entry.dial;
      const direct = target.udp && canSendUdpTo(target.udp) ? target.udp : null;
      const via = direct && target.preferUdp ? direct : relay && target.relayId ? linkFor(target.relayId).address : direct;
      if (!via) throw new Error("no way to reach the peer");
      const connection = endpoint3.connect(Buffer.from(entry.id, "hex"), via);
      const channel2 = channelFor(connection);
      const timeoutMs = dialTimeoutMs(target.timeoutMs);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          connection.close();
          reject(new Error("handshake timed out"));
        }, timeoutMs);
        connection.once("established", () => {
          clearTimeout(timer);
          resolve();
        });
        connection.once("close", () => {
          clearTimeout(timer);
          reject(new Error("connection closed"));
        });
      });
      return channel2;
    },
    networkChanged(options2) {
      if (closed) return;
      webrtcOverlay?.networkChanged({ resetBackoff: options2?.resetWebRtcBackoff !== false });
      autoRebindsWithoutInbound = 0;
      autoRebindStreak = 0;
      directCollapseAt = null;
      if (udp && triggerRebind("network-changed")) return;
      refreshAfterNetworkChange();
    },
    refreshLocalCandidates() {
      if (closed || !udp) return;
      refreshInterfaces();
      for (const channel2 of channels) channel2.rerankCandidates();
    },
    setStunServers(servers) {
      if (closed) return;
      const next = dedupeStunServers(servers);
      const previous = new Set(activeStunServers);
      const added = next.filter((server) => !previous.has(server));
      activeStunServers = next;
      if (udp && added.length) queryStunServers(gathering, added);
    },
    relayStalled(peerId) {
      relayUdp?.noteStall(peerId);
    },
    relayUdpRttMs() {
      return closed ? null : relayUdp?.recentRttMs ?? null;
    },
    relayRoute() {
      if (!relay || closed) return null;
      if (relayUdp?.up) return { via: "udp", rttMs: relayUdp.rttMs };
      const suspension = relayUdp?.suspension;
      return suspension ? { via: "websocket", rttMs: null, udpSuspension: suspension } : { via: "websocket", rttMs: null };
    },
    diagnostics() {
      return computeDiagnostics();
    },
    async close() {
      closed = true;
      if (healthTimer) clearInterval(healthTimer);
      stun?.close();
      await endpoint3.close();
      webrtcOverlay?.close();
      await portMapper?.close().catch(() => void 0);
      relayUdp?.close();
      relay?.uplink.close();
    }
  };
}
function localInterfaceCandidates(endpoint3) {
  const local = endpoint3.address();
  const found = [];
  const wildcard = local.address === "0.0.0.0";
  for (const [interfaceName, entries] of Object.entries(os2.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.internal) continue;
      if (wildcard ? entry.family !== "IPv4" : entry.address !== local.address) continue;
      found.push({ address: entry.address, port: local.port, interfaceName, netmask: entry.netmask });
      if (!wildcard) return found;
    }
  }
  if (!wildcard) found.push(local);
  return found;
}
function sameCandidateList(a, b) {
  return a.length === b.length && a.every((item, index) => item.address === b[index].address && item.port === b[index].port);
}
function dedupeStunServers(servers) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const raw of servers) {
    const server = typeof raw === "string" ? raw.trim() : "";
    if (!server || seen.has(server)) continue;
    seen.add(server);
    out.push(server);
  }
  return out;
}
function validBindPort(port) {
  return typeof port === "number" && Number.isInteger(port) && port >= 1 && port <= 65535 ? port : void 0;
}
var isPrivate = isPrivateCandidateAddress;

// apps/desktop/src/shared/providerShareAgentNetLink.ts
var PROVIDER_SHARE_AGENT_NET_LINK_CHANNEL = "provider-share:agent-net-link:v1";
var KEY = /^[A-Za-z0-9_-]{43}$/;
var ID2 = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,127}$/;
var MAX_RETRY_AFTER_MS = 30 * 6e4;
function isKey(value) {
  return typeof value === "string" && KEY.test(value) && /[AEIMQUYcgkosw048]$/.test(value);
}
function parseProviderShareAgentNetLinkResponse(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value;
  if (typeof row.unavailable === "string") {
    const unavailable = ["agent-net-off", "relay-unsupported", "rate-limited", "limit-reached"].includes(row.unavailable) ? row.unavailable : "link-failed";
    const retryAfterMs = typeof row.retryAfterMs === "number" && Number.isFinite(row.retryAfterMs) && row.retryAfterMs > 0 ? Math.min(MAX_RETRY_AFTER_MS, Math.ceil(row.retryAfterMs)) : void 0;
    return retryAfterMs !== void 0 ? { unavailable, retryAfterMs } : { unavailable };
  }
  const route = row.route;
  if (!route || typeof route !== "object" || Array.isArray(route)) return null;
  const { server, networkId, rootPublicKey, hostDeviceId, region } = route;
  if (typeof server !== "string" || server.length > 512 || typeof networkId !== "string" || !ID2.test(networkId) || !isKey(rootPublicKey) || typeof hostDeviceId !== "string" || !ID2.test(hostDeviceId) || region !== "cn" && region !== "global") return null;
  return { route: { server, networkId, rootPublicKey, hostDeviceId, region } };
}

// apps/desktop/src/main/device-link/agentNetLinkedSharesVaultCore.ts
var LINKED_SHARES_LIMITS = {
  guestsPerShare: 512,
  links: 1024,
  vaultBytes: 2 * 1024 * 1024,
  guestActivityPersistMs: 60 * 6e4,
  guestTouchSaveCooldownMs: 5 * 6e4,
  unlinkRetryMs: 10 * 6e4
};
var ID3 = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,127}$/;
var KEY2 = /^[A-Za-z0-9_-]{43}$/;
var stripLinkedServerSlash = (value) => value.replace(/\/+$/, "");
function linkedRouteValid(route) {
  const r = route;
  try {
    const url = new URL(r.server);
    const secure = url.protocol === "https:" || url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return !!r && secure && !url.username && !url.password && !url.search && !url.hash && stripLinkedServerSlash(r.server) === r.server && typeof r.networkId === "string" && ID3.test(r.networkId) && typeof r.rootPublicKey === "string" && KEY2.test(r.rootPublicKey) && typeof r.hostDeviceId === "string" && ID3.test(r.hostDeviceId) && (r.region === "cn" || r.region === "global");
  } catch {
    return false;
  }
}

// apps/desktop/src/main/device-link/agentNetLinkedSharesJoinCore.ts
var LINKED_JOIN_LIMITS = {
  unsupportedCooldownMs: 30 * 6e4,
  reconnectClearFloorMs: 6e4,
  transientBackoffLadderMs: [5e3, 1e4, 3e4, 6e4, 12e4, 3e5],
  hostReconnectWakeFloorMs: 5e3,
  relinkOnHostUnavailableStreak: 3,
  relinkMinIntervalMs: 5 * 6e4,
  linkNextSharePacingMs: 100,
  defaultRateLimitCooldownMs: 6e4,
  maxServerRetryAfterMs: 30 * 6e4,
  maxNotedExecutors: 512
};
function readLinkAnswer(result) {
  if (!result.ok) {
    const code = result.error.code;
    return code === "CHANNEL_NOT_ALLOWED" || code === "ACCESS_REVOKED" ? { kind: "unsupported", reason: code } : { kind: "transient", reason: code };
  }
  const parsed = parseProviderShareAgentNetLinkResponse(result.result);
  if (!parsed || "unavailable" in parsed) {
    const reason = parsed && "unavailable" in parsed ? parsed.unavailable : "invalid";
    if (reason === "rate-limited") return { kind: "rate-limited", reason, retryAfterMs: parsed && "unavailable" in parsed ? parsed.retryAfterMs : void 0 };
    if (reason === "link-failed") return { kind: "transient", reason };
    return { kind: "unsupported", reason };
  }
  return { route: { ...parsed.route, server: stripLinkedServerSlash(parsed.route.server) } };
}
function joinRouteAcceptable(route, expected) {
  return !!expected.base && route.server === expected.base && route.region === expected.realm && route.hostDeviceId === expected.hostDeviceId && route.networkId.startsWith("account:") && linkedRouteValid(route);
}
function linkedTransportIdentity(shareId, seed, device) {
  return identityFromSeed(JSON.stringify(["cindy-agent-net/linked-sharing-transport/1", "provider-share", shareId]), seed, device);
}
export {
  AgentNetClient,
  AgentNetSessionLinks,
  AgentNetSharingClient,
  AgentNetSharingTransport,
  AgentNetSocket,
  PROVIDER_SHARE_AGENT_NET_LINK_CHANNEL,
  agentNetSessionLane,
  agentNetSharingSubject,
  agentNetStunServer,
  createCoreTransport,
  createDelegation,
  createProviderShareMembershipReader,
  delegationPayload,
  identityFromSeed,
  isAgentNetDelegationExpired,
  isAgentNetGuestAuthRejection,
  issueCertificate,
  joinRouteAcceptable,
  linkedTransportIdentity,
  readLinkAnswer,
  routeSessionPeers,
  signature,
  verifyCertificate,
  verifyDelegation
};
