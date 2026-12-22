// Only closed categories may leave this module. Supplier messages, peer IDs
// and arbitrary codes may contain private data. Never parse error messages.
const capacity = new Set(["DIRECT_CAPACITY_FULL", "DIRECT_QUEUE_FULL", "TOO_MANY_RUNS", "MAX_RUNS_EXCEEDED", "CONCURRENCY_LIMIT_EXCEEDED"])
const temporary = new Set(["SERVER_BUSY", "HOST_BUSY", "TEMPORARILY_UNAVAILABLE", "SERVICE_UNAVAILABLE"])
const denied = new Set(["ACCESS_REVOKED", "CHANNEL_NOT_ALLOWED", "REMOTE_DISABLED", "FORBIDDEN", "UNAUTHORIZED", "TOKEN_EXPIRED"])
const invalid = new Set(["REMOTE_AGENT_INVALID", "PLATFORM_UNSUPPORTED", "BAD_REQUEST", "VERSION_MISMATCH", "PAYLOAD_TOO_LARGE"])
const details = new Set(["capacity", "temporary", "policy", "request", "rate_limit", "http", "unknown_code",
  "wrapped_error", "named_error", "peer_reset", "ipc_error", "generic", "transport", "cancelled", "ambiguous", "unknown"])
export const safeOpenDetail = value => details.has(value) ? value : "unknown"

export function openDetail(error, failure) {
  const code = error?.code
  if (["authentication_failed","authorization_revoked"].includes(failure.reason) ||
      denied.has(code) || [401,403].includes(failure.upstream_status)) return "policy"
  if (failure.reason === "cancelled") return "cancelled"
  if (failure.reason === "rate_limited" || failure.upstream_status === 429) return "rate_limit"
  if (invalid.has(code) || failure.reason === "request_invalid") return "request"
  if (error?.retryable === false) return "policy"
  if (["timeout","connection_lost","transport_busy"].includes(failure.reason)) return "transport"
  if (error?.inFlight === true) return "ambiguous"
  if (error?.cause) return "wrapped_error"
  if (code === "IPC_ERROR") return "ipc_error"
  if (code === "LINK_OPEN_LOST" || code === "PEER_RESET") return "peer_reset"
  if (error?.name !== "Error" && error?.name !== "DeviceLinkError") return "named_error"
  const statuses = [error.upstreamStatus, error.status, error.statusCode].filter(v => v != null)
  if (statuses.some(v => v !== 503)) return "http"
  if (capacity.has(code)) return "capacity"
  if (temporary.has(code)) return "temporary"
  if (code != null && code !== "REMOTE_ERROR") return "unknown_code"
  if (failure.upstream_status === 503) return "temporary"
  return error.name === "Error" ? "generic" : "named_error"
}
