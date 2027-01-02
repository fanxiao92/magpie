import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto"
import { linkSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { diagnosticError } from "./diagnostics.js"
import { transcriptKey } from "./continuations.js"
import { remoteContext } from "./remote-context.js"

// A remote compaction event contains no summary text. Store only the native
// resume handle and a commitment to the exact client branch. Never persist
// a raw tool payload, permission, reply credential, cursor or client message.
// Locally generated cumulative summaries use a separate encrypted namespace.
// The host returns an empty object after closing an absent or active run.
export function confirmedClose(value) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    value.ok !== false && value.closed !== false && value.accepted !== false
}

const maxAge = 2 * 60 * 60_000
const capacity = 64
const validId = id => typeof id === "string" && id.length > 0 && id.length <= 4096
function discard(file) {
  try { unlinkSync(file) } catch { /* already claimed or inaccessible */ }
}

function directoryKey(directory) {
  const path = join(directory,"checkpoint-key.enc")
  try { return readFileSync(path) } catch (e) { if (e.code !== "ENOENT") throw e }
  const temp = join(directory,randomUUID()+".tmp")
  try {
    writeFileSync(temp,randomBytes(32),{mode:0o600,flag:"wx"})
    // Publish atomically without replacing another plugin host's key.
    try { linkSync(temp,path) } catch (e) { if (e.code !== "EEXIST") throw e }
    return readFileSync(path)
  } finally { discard(temp) }
}

export function createCheckpoints({directory, now=Date.now, ttl=maxAge}={}) {
  const memory = new Map(), pending = new Map(), receipts = new Map()
  const parts = new Map(), attempts = new Map(), catalogs = new Map()
  let secret, nextPrune = 0, writes = 0, generation = 0
  const key = () => secret ??= directoryKey(directory)
  const nameOf = (scope,tool) => tool
    ? transcriptKey(["tool-v1",scope,tool]) + ".tool.bin"
    : transcriptKey(["compact-v1",scope]) + ".bin"
  function remember(cache,name,value) {
    cache.delete(name)
    if (cache.size >= capacity) cache.delete(cache.keys().next().value)
    cache.set(name,value)
  }
  function prune(clear=false) {
    if (!directory) return
    // A flood of finished sessions cannot evict an outstanding tool.
    const groups = {complete:[], pending:[], receipts:[], parts:[], catalogs:[]}
    for (const name of readdirSync(directory)) {
      if (!/^(?:[a-f0-9]{64}(?:\.bin|\.tool\.bin|\.part\.bin|\.catalog\.bin|\.used|\.lock|\.inflight)|[a-f0-9-]{36}\.tmp)$/.test(name)) continue
      const file = join(directory,name)
      let modified
      try { modified = statSync(file).mtimeMs } catch { continue }
      // A completed-claim guard only spans synchronous local I/O. Recover
      // from a crashed process without waiting out the full session TTL.
      const ageLimit = name.endsWith(".lock") ? Math.min(ttl,60_000) : ttl
      if (clear || now()-modified > ageLimit) discard(file)
      else if (!name.endsWith(".tmp") && !name.endsWith(".lock") && !name.endsWith(".inflight")) {
        const group = name.endsWith(".catalog.bin") ? groups.catalogs : name.endsWith(".part.bin") ? groups.parts : name.endsWith(".used") ? groups.receipts : name.endsWith(".tool.bin") ? groups.pending : groups.complete
        group.push({file,modified})
      }
    }
    for (const group of Object.values(groups)) {
      for (const item of group.sort((a,b)=>b.modified-a.modified).slice(capacity)) discard(item.file)
    }
  }
  function duplicate(diagnostics) {
    diagnostics?.mark({checkpoint_duplicate:true})
    throw diagnosticError("checkpoint_duplicate")
  }
  function take(scope,digest,diagnostics,tool,liveRun,followup=false) {
    if (!scope) return
    const name = nameOf(scope,tool)
    // Hold the same exclusive receipt through startup. Only a verified
    // restoration may put the original sealed bytes back before dispatch.
    const owner = tool && !liveRun ? randomUUID() : undefined
    let record, sealed
    if (!directory) {
      const cache = tool ? pending : memory
      record = cache.get(name)
      cache.delete(name)
      if (tool && !record && receipts.get(name)?.until > now()) {
        if (followup && !receipts.get(name).followup && !receipts.get(name).owner) return
        duplicate(diagnostics)
      }
    } else {
      const path = join(directory,name)
      const claim = tool ? path : join(directory,randomUUID()+".tmp")
      const guard = join(directory,name.slice(0,64)+(tool ? ".used" : ".lock"))
      try {
        // On Windows concurrent renames can all report success even for
        // different destinations. Create the guard exclusively before
        // moving a completed handle or consuming this exact tool result.
        statSync(path)
        // A follow-up has no RPC reply to send. Distinguish a competing
        // restore from a normal result that has already been consumed.
        writeFileSync(guard,owner ?? (followup ? "1" : ""),{flag:"wx",mode:0o600})
        if (!tool) {
          try { renameSync(path,claim) }
          finally { discard(guard) }
        }
      } catch (e) {
        if (e.code === "EEXIST") {
          if (tool) duplicate(diagnostics)
          return
        }
        if (e.code !== "ENOENT") {
          diagnostics?.mark({checkpoint_error:true})
          if (tool) throw diagnosticError("session_closed")
        }
        if (tool) {
          // A missing record can also mean that a competing host already
          // claimed it. Do not fall through to a paid history rebuild.
          let age
          try {
            const receipt = statSync(guard)
            if (followup && !receipt.size) return
            age = now()-receipt.mtimeMs
          }
          catch (err) { if (err.code !== "ENOENT") throw diagnosticError("session_closed") }
          if (age <= ttl) duplicate(diagnostics)
        }
        return
      }
      try {
        if (statSync(claim).size>65536) throw Error("Invalid checkpoint")
        const data=readFileSync(claim)
        if (owner) sealed=data
        record = unseal(scope,data)
      } catch { diagnostics?.mark({checkpoint_error:true}); return }
      finally { discard(claim) }
    }
    if (!record || record.expires<=now() || record.digest!==digest()) return
    if (tool && !directory) remember(receipts,name,{until:now()+ttl,followup,owner})
    if (liveRun && record.runId !== liveRun) return
    const result = {...record,fromCheckpoint:true}
    if (owner) result.claim = reservation(name,owner,record,sealed,followup,diagnostics)
    return result
  }

  function reservation(name,owner,record,sealed,followup,diagnostics) {
    const guard = directory && join(directory,name.slice(0,64)+".used")
    let state = "claimed"
    diagnostics?.mark({checkpoint_claimed:true})
    function owns() {
      if (record.expires <= now()) return false
      if (!guard) return receipts.get(name)?.owner === owner
      try { return readFileSync(guard,"utf8") === owner } catch { return false }
    }
    return {
      dispatch() {
        if (state !== "claimed" || !owns()) duplicate(diagnostics)
        state = "dispatched"
        diagnostics?.mark({checkpoint_dispatched:true})
      },
      consume() {
        if (state !== "dispatched") return
        state = "consumed"
        diagnostics?.mark({checkpoint_consumed:true})
        if (!owns()) return
        try {
          if (guard) writeFileSync(guard,followup ? "1" : "")
          else delete receipts.get(name).owner
        } catch { diagnostics?.mark({checkpoint_error:true}) }
      },
      release() {
        if (state !== "claimed" || !owns()) return false
        if (guard) {
          const temp = join(directory,randomUUID()+".tmp")
          try {
            writeFileSync(temp,sealed,{flag:"wx",mode:0o600})
            // Publish without overwriting a newer checkpoint. Until the
            // guard is gone, competing hosts still cannot claim the file.
            linkSync(temp,join(directory,name))
            unlinkSync(guard)
          } catch { diagnostics?.mark({checkpoint_error:true}); return false }
          finally { discard(temp) }
        } else {
          if (pending.has(name)) return false
          remember(pending,name,record)
          receipts.delete(name)
        }
        state = "released"
        diagnostics?.mark({checkpoint_released:true})
        return true
      },
    }
  }
  function maintain(diagnostics) {
    if (++writes < capacity && now() < nextPrune) return
    writes = 0
    nextPrune = now()+60_000
    try { prune() } catch { diagnostics?.mark({checkpoint_error:true}) }
  }
  function seal(scope,record) {
    const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm",key(),iv)
    cipher.setAAD(Buffer.from(scope))
    const body = Buffer.concat([cipher.update(JSON.stringify(record)),cipher.final()])
    return Buffer.concat([iv,cipher.getAuthTag(),body])
  }
  function unseal(scope,data) {
    const decipher = createDecipheriv("aes-256-gcm",key(),data.subarray(0,12))
    decipher.setAAD(Buffer.from(scope))
    decipher.setAuthTag(data.subarray(12,28))
    return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString())
  }

  // Each part is cumulative. A slower writer cannot replace a later part,
  // and an interrupted write leaves the preceding checkpoint readable.
  function segments(scope,count,diagnostics) {
    const version = generation, maxBytes = 256 * 1024
    const nameAt = (i,adaptive) => transcriptKey([adaptive ? "parts-v2" : "parts-v1",scope,i]) + ".part.bin"
    const progress = { completed:0, save, guard }
    // Only a random owner token reaches disk. An unresolved dispatch remains
    // spent across host replacement, including a crash before close.
    function guard(i, acquire=false) {
      const name = transcriptKey(["hidden-send-v1",scope,i]) + ".inflight"
      const path = directory && join(directory,name)
      const owner = randomUUID()
      const blocked = () => {
        diagnostics?.mark({summary_duplicate:true})
        throw diagnosticError("summary_incomplete")
      }
      if (version !== generation) throw diagnosticError("authorization_revoked")
      try {
        if (path) {
          try {
            if (now()-statSync(path).mtimeMs <= ttl) blocked()
            unlinkSync(path)
          } catch (error) { if (error.code !== "ENOENT") throw error }
          if (!acquire) return
          mkdirSync(directory,{recursive:true,mode:0o700})
          writeFileSync(path,owner,{flag:"wx",mode:0o600})
        } else {
          for (const [key,item] of attempts) if (item.until <= now()) attempts.delete(key)
          if (attempts.has(name)) blocked()
          if (!acquire) return
          if (attempts.size >= capacity) blocked()
          attempts.set(name,{owner,until:now()+ttl})
        }
      } catch (error) {
        if (error.code === "EEXIST") blocked()
        if (error.code) diagnostics?.mark({checkpoint_error:true})
        throw diagnosticError("summary_incomplete")
      }
      const release = () => {
        try {
          if (path) {
            if (readFileSync(path,"utf8") === owner) unlinkSync(path)
          } else if (attempts.get(name)?.owner === owner) attempts.delete(name)
        } catch (error) { if (error.code !== "ENOENT") diagnostics?.mark({checkpoint_error:true}) }
      }
      // A competing host may have published and released the same part
      // while this host was opening. Recheck under exclusive ownership.
      if (segments(scope,count).completed >= i) {
        release()
        blocked()
      }
      return release
    }
    for (let i=count; i>0; i--) for (const adaptive of [true,false]) {
      const name = nameAt(i,adaptive)
      try {
        let record = parts.get(name)
        if (directory) {
          const file = join(directory,name)
          if (statSync(file).size > maxBytes) throw Error("Invalid segment")
          record = unseal(name,readFileSync(file))
        }
        if (record?.expires > now() && typeof record.text === "string" && record.text.trim()) {
          diagnostics?.mark({segments_reused:i})
          return {...progress,completed:i,text:record.text,...(adaptive && {splits:record.splits})}
        }
      } catch (error) {
        if (error.code !== "ENOENT") diagnostics?.mark({checkpoint_error:true})
      }
    }
    return progress

    function save(i,text,splits=[]) {
      if (version !== generation || i < 1 || i > count || !text.trim()) return
      const name = nameAt(i,splits.length), record = {text,expires:now()+ttl}
      if (splits.length) record.splits = splits.map(row=>row.slice())
      const temp = directory && join(directory,randomUUID()+".tmp")
      try {
        if (Buffer.byteLength(JSON.stringify(record))+28 > maxBytes) throw Error("Oversized segment")
        if (!directory) return remember(parts,name,record)
        mkdirSync(directory,{recursive:true,mode:0o700})
        writeFileSync(temp,seal(name,record),{flag:"wx",mode:0o600})
        renameSync(temp,join(directory,name))
        maintain(diagnostics)
      } catch { diagnostics?.mark({checkpoint_error:true}) }
      finally { if (temp) discard(temp) }
    }
  }

  // A search result can cause Pi to add tools before it returns that result.
  // Reconstruct the parked catalog from the new definitions. The encrypted
  // index grants no permission and cannot substitute for a live/claimed run.
  function searchTools(scope, tools, save, diagnostics) {
    if (!tools?.length || !tools.some(t=>t.name==="tool_search")) return
    const name = scope+".catalog.bin"
    let temp
    try {
      if (save) {
        const record = {hashes:tools.map(transcriptKey),expires:now()+ttl}
        if (!directory) return remember(catalogs,name,record)
        if (record.hashes.length>512) return
        mkdirSync(directory,{recursive:true,mode:0o700})
        temp = join(directory,randomUUID()+".tmp")
        writeFileSync(temp,seal(name,record),{flag:"wx",mode:0o600})
        renameSync(temp,join(directory,name))
        maintain(diagnostics)
        return
      }
      let record = catalogs.get(name)
      if (directory) {
        const path = join(directory,name)
        if (statSync(path).size>65536) throw Error("Invalid catalog")
        record = unseal(name,readFileSync(path))
      }
      if (!record || record.expires<=now() || !record.hashes.length || tools.length<=record.hashes.length) return
      const current = new Map(tools.map(t=>[transcriptKey(t),t]))
      const original = record.hashes.map(hash=>current.get(hash))
      if (original.every(Boolean)) return original
    } catch (error) {
      if (error.code!=="ENOENT") diagnostics?.mark({checkpoint_error:true})
    } finally { if (temp) discard(temp) }
  }

  function clearMemory() { generation++; catalogs.clear(); parts.clear(); attempts.clear(); memory.clear(); pending.clear(); receipts.clear() }
  return {
    segments, searchTools,
    save(scope,digest,native,diagnostics) {
      // A measured handoff can cross the limit when its result arrives,
      // even before the first native compaction. Completed handles still
      // require a real compaction epoch.
      const pressure = native.runId && native.pressure
      if (!scope || !digest) return false
      const record = {digest,expires:now()+ttl}
      if (native.recoveryOnly && !native.runId) {
        // No native authority. Bind the next explicit instruction to the
        // client's exact tool results and any completed local summary.
        record.recoveryOnly = true
        record.cancelled = true
      } else {
        if (!validId(native.nativeId) || !validId(native.task) || (!(native.context?.epoch > 0) && !pressure)) return false
        record.nativeId=native.nativeId
        record.task=native.task
      if (validId(native.executorDeviceId) && native.executorDeviceId.length <= 128) record.executorDeviceId=native.executorDeviceId
        record.context=remoteContext(native.context)
        if (Number.isSafeInteger(native.context.baseTokens)) record.context.baseTokens=native.context.baseTokens
        if (native.cancelled && !native.runId) {
          record.cancelled=true
          if (native.compactedTool) {
            const {preTokens,postTokens} = native.compactedTool
            if (!Number.isSafeInteger(preTokens) || !Number.isSafeInteger(postTokens) ||
                postTokens <= 0 || postTokens >= preTokens) return false
            record.compactedTool = {preTokens,postTokens}
          }
        }
      }
      if (native.branchRef) record.branchRef=native.branchRef
      if (native.runId) {
        if (pressure) record.pressure={tokens:pressure.tokens,window:pressure.window,extra:pressure.extra}
        record.runId=native.runId
        record.pending=native.awaiting.map(row=>row.index)
      }
      const name = nameOf(scope,native.runId && digest)
      if (!directory) {
        if (record.cancelled && memory.has(name)) return false
        remember(native.runId ? pending : memory,name,record)
        return true
      }
      const temp=join(directory,randomUUID()+".tmp")
      try {
        mkdirSync(directory,{recursive:true,mode:0o700})
        writeFileSync(temp,seal(scope,record),{flag:"wx",mode:0o600})
        // A late cancellation must never replace a newer completed turn.
        if (record.cancelled) linkSync(temp,join(directory,name))
        else renameSync(temp,join(directory,name))
        // A cleanup failure cannot unpublish the record. The live host
        // must still compete with other readers before replying.
        maintain(diagnostics)
        return true
      } catch (error) {
        if (!record.cancelled || error.code !== "EEXIST") diagnostics?.mark({checkpoint_error:true})
        return false
      } finally { discard(temp) }
    },
    take(scope,digest,diagnostics) { return take(scope,digest,diagnostics) },
    // A first, uncompacted handoff may have no restorable native handle.
    // Spend its exact call before delivery too, without storing any payload.
    spendTool(scope,fingerprint,diagnostics,{followup=false}={}) {
      const name = nameOf(scope,fingerprint)
      if (!directory) {
        if (receipts.get(name)?.until > now()) duplicate(diagnostics)
        remember(receipts,name,{until:now()+ttl,followup})
        return
      }
      try {
        mkdirSync(directory,{recursive:true,mode:0o700})
        maintain(diagnostics)
        // A follow-up owns both forms of this callback, including another
        // follow-up on a different host. Use the same marker as consume().
        writeFileSync(join(directory,name.slice(0,64)+".used"),followup ? "1" : "",{flag:"wx",mode:0o600})
      } catch (error) {
        if (error.code === "EEXIST") duplicate(diagnostics)
        diagnostics?.mark({checkpoint_error:true})
        throw diagnosticError("session_closed")
      }
    },
    takeTool(scope,fingerprint,diagnostics,liveRun) {
      if (fingerprint) return take(scope,()=>fingerprint,diagnostics,fingerprint,liveRun)
    },
    takeFollowup(scope,fingerprint,diagnostics) {
      if (fingerprint) return take(scope,()=>fingerprint,diagnostics,fingerprint,undefined,true)
    },
    clear() { clearMemory(); nextPrune=0; try { prune(true) } catch { /* cache may not exist */ } },
    close() { clearMemory(); secret?.fill(0); secret=undefined },
  }
}

// The authenticated prefix includes all prior calls and output. Reconstruct
// only the results that the closed run had not yet consumed, in client order.
export function resultSuffix(record,transcript,end=transcript.length-1) {
  const result=[]
  let prior=0
  for (const index of [...record.pending,end]) {
    if (!Number.isSafeInteger(index) || index<=prior) return
    const call=transcript[index-1], reply=transcript[index]
    if (call?.role!=="assistant" || call.tool_calls?.length!==1 ||
        reply?.role!=="tool" || call.tool_calls[0].id!==reply.tool_call_id) return
    result.push(call,reply)
    prior=index
  }
  for (const row of transcript.slice(end+1)) {
    if (row.role !== "user") return
    result.push(row)
  }
  return result
}
