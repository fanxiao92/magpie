import { transcriptKey } from "./continuations.js"

// Only a contiguous suffix of new user records can follow a completed
// assistant turn. Tool-result and cancellation claims have separate rules.
export function userSuffixStart(transcript) {
  let i = transcript.length
  while (i && transcript[i-1].role === "user") i--
  return i
}

// Account-local. Never infer identity from user text, and never persist native paths.
// A matching prefix is a single-use capability: concurrent branches cannot mutate
// the same supplier history. The client remains authoritative after /compact.
export function createHistory({ ttl = 30 * 60_000 } = {}) {
  const records = new Map()
  function drop(key) {
    const entry = records.get(key)
    if (!entry) return
    records.delete(key)
    clearTimeout(entry.timer)
    return entry
  }
  return {
    take(key, transcript) {
      if (!key || transcript.at(-1)?.role !== "user") return
      const entry = drop(key)
      if (!entry || entry.expires <= Date.now() || entry.digest !== transcriptKey(transcript.slice(0,userSuffixStart(transcript)))) return
      return entry
    },
    save(key, transcript, text, native) {
      if (!native || !key || !text) return false
      // Hash transient request data once. No message, tool output or callback
      // closing over the request belongs in the cross-request map.
      const digest = transcriptKey([...transcript, {role:"assistant", text}])
      drop(key)
      if (records.size >= 64) drop(records.keys().next().value)
      const timer = setTimeout(drop, ttl, key)
      timer.unref?.()
      records.set(key, {nativeId:native.nativeId, task:native.task, ...(native.executorDeviceId && {executorDeviceId:native.executorDeviceId}), ...(native.branchRef && {branchRef:native.branchRef}), ...(native.context ? {context:native.context} : {}), digest, timer, expires:Date.now()+ttl})
      return true
    },
    clear() { for (const key of records.keys()) drop(key) },
  }
}
