// Only fixed protocol names and bounded numbers may cross the diagnostic boundary.
const codes = new Set([
  "AGENT_NET_SHARING_HOST_UNAVAILABLE", "AGENT_NET_SHARING_FAILED", "AGENT_NET_NETWORK_ERROR",
  "AGENT_NET_REQUEST_TIMEOUT", "AGENT_NET_HANDSHAKE_TIMEOUT", "AGENT_NET_SHARING_REQUEST_CHANGED",
  "AGENT_NET_CLOSED_4401", "AGENT_NET_CLOSED_4403", "AGENT_NET_CLOSED_4408", "AGENT_NET_CLOSED_4410",
  "AGENT_NET_UPGRADE_401", "AGENT_NET_UPGRADE_403", "AGENT_NET_UPGRADE_502",
  "UNTRUSTED_AGENT_NET_SHARING_TRANSPORT", "UNTRUSTED_DELEGATION_REQUEST", "GRANT_INVALID",
  "ACCOUNT_AUTH_INVALID", "PRIVATE_IDENTITY_INVALID", "PROOF_INVALID", "PERMISSION_DENIED",
  "SHARING_AUTHORIZATION_DENIED", "SHARING_AUTHORIZATION_FAILED", "NOT_FOUND", "ACCESS_REVOKED",
  "UNAUTHORIZED", "FORBIDDEN", "RATE_LIMITED", "NOT_CONNECTED", "DEVICE_OFFLINE", "LINK_NOT_OPEN",
  "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT",
  "ERR_TLS_CERT_ALTNAME_INVALID", "CERT_HAS_EXPIRED", "UNABLE_TO_VERIFY_LEAF_SIGNATURE"
])

export function networkEvent(stage, fields) {
  try { console.error("[cindy-remote] " + JSON.stringify({schema:1,event:"agent_net_connection",stage,...fields})) }
  catch { /* Optional diagnostics. */ }
}

export function networkFailure(error) {
  const code = [error?.code, error?.message, error?.cause?.code].find(value => codes.has(value)) ?? "unknown"
  const status = error?.upstreamStatus ?? error?.status
  return { code, ...(Number.isInteger(status) && status >= 400 && status <= 599 ? {status} : {}) }
}

// A membership outlives its sockets. Count actual SDK failures independently of
// the number of HTTP callers waiting for a socket. Never reuse a failed grant.
export function membershipHealth(now) {
  let unavailable = 0, missing = 0, failures = 0, lastRelink = -Infinity
  let lastLog = -Infinity, lastCode
  const state = {
    blockedUntil:0, retryAt:0, rebuild:false,
    failure(stage, error) {
      const { code, status } = networkFailure(error)
      const lease = stage === "acquire" || stage === "renew" || stage === "replace"
      unavailable = lease && code === "AGENT_NET_SHARING_HOST_UNAVAILABLE" ? unavailable+1 : 0
      missing = lease && status === 404 ? missing+1 : 0
      const rejected = code === "ACCESS_REVOKED" || (lease && (status === 400 || status === 401 || status === 403 || code === "GRANT_INVALID"))
      if (rejected) state.blockedUntil = now() + 300_000
      if (status === 429) {
        const delay = Number.isFinite(error.retryAt) ? error.retryAt-now() : 60_000
        state.retryAt = now() + Math.min(1_800_000, Math.max(1000, delay))
      }
      if (++failures >= 3 || rejected) state.rebuild = true
      const fingerprint = stage + code + status
      if (fingerprint !== lastCode || now()-lastLog >= 60_000 || failures === 3 || missing === 2) {
        networkEvent(stage,{ outcome:"failed",code,status,failures })
        lastLog = now()
        lastCode = fingerprint
      }
      return rejected
    },
    connected() {
      if (failures) networkEvent("connect",{outcome:"ok",failures})
      failures = unavailable = missing = 0
      state.rebuild = false
      state.retryAt = 0
    },
    shouldRelink(share) {
      return (share.hostDeviceOnline ?? share.hostOnline) === true &&
        (unavailable >= 3 || missing >= 2) && now()-lastRelink >= 300_000
    },
    beginRelink() { lastRelink = now() },
    replaced() { failures = 0; state.rebuild = false },
    relinked() { unavailable = missing = 0 },
  }
  return state
}

// One renewal owner per socket. A queued timer or a late replacement from an
// earlier socket must not extend the lifetime of its successor.
export function renewDelegation({grant, acquire, replace, active, invalidate, report, connected, expire,
  now=Date.now, schedule=setTimeout, clear=clearTimeout, random=Math.random}) {
  let wake, deadline, attempt=0, closed=false, renewing=false, requested=false, blocked=0
  const current=()=>!closed && active()
  const later=(fn,delay)=>{
    const id=schedule(fn,Math.max(1,Math.ceil(delay)))
    id.unref?.()
    return id
  }
  function stop() { closed=true; clear(wake); clear(deadline) }
  function valid() {
    if(!current())return false
    if(now()<grant.expiresAt)return true
    stop()
    expire()
    return false
  }
  function arm() {
    clear(deadline)
    clear(wake)
    if(!valid())return
    const left=grant.expiresAt-now()
    deadline=later(()=>{ if(valid())arm() },left)
    wake=later(renew,Math.max(1000,left-60_000))
  }
  async function renew() {
    if(!valid() || renewing)return
    renewing=true
    let next
    try {
      next=await acquire()
      if(!valid())return
      if(!Number.isFinite(next?.expiresAt) || next.expiresAt<=now())throw new Error("GRANT_INVALID")
      await replace(next)
      if(!valid())return
      grant=next
      attempt=blocked=0
      arm()
      if(current())connected()
    } catch(error) {
      if(!valid())return
      invalidate(error,next ?? grant)
      report(next ? "replace" : "renew",error)
      if(!valid())return
      const backoff=Math.min(30_000,1000*2**Math.min(5,attempt++))*(0.7+0.3*random())
      blocked=Math.max(now()+backoff,Number.isFinite(error?.retryAt)?error.retryAt:0)
      clear(wake)
      wake=later(renew,blocked-now())
    } finally {
      renewing=false
      if(requested && current()) { requested=false; reschedule() }
    }
  }
  function reschedule() {
    if(!valid())return
    if(renewing){requested=true;return}
    clear(wake)
    wake=later(renew,Math.max(1,blocked-now()))
  }
  arm()
  return {stop,valid,refresh:reschedule,current:()=>grant}
}
