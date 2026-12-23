import { diagnosticError } from "./diagnostics.js"

// Device Link accepts indexed chunks out of order. Keep the four background
// slots shared by all leases on this transport and peer, not four per turn.
const transports = new WeakMap()
const slots = 4

export function chunkSize(bytes, advertised = 512 * 1024) {
  // Leave room in a 128 KiB fragment for base64 and the envelope. Increase
  // the size beyond that only to meet the receiver's 128-part limit.
  const preferred = bytes > 256 * 1024 ? 80 * 1024 : 64 * 1024
  return Math.min(advertised, 512 * 1024, Math.max(preferred, Math.ceil(bytes / 128)))
}

function pump(pool) {
  while (pool.busy < slots) {
    const job = [...pool.jobs].find(j => !j.stopped && j.next < j.count && j.busy < j.window)
    if (!job) return
    // Round robin, including a later arrival while another upload is busy.
    pool.jobs.delete(job)
    pool.jobs.add(job)
    pool.busy++
    job.busy++
    job.peak = Math.max(job.peak,job.busy)
    void send(pool, job, job.next++)
  }
}

function stop(job,error) {
  if (!job.stopped) { job.stopped = true; job.error = error }
}

async function send(pool, job, index) {
  try {
    const began = job.now()
    const ack = await job.invoke(index)
    if (ack == null || ack === false || ack.ok === false || ack.accepted === false) throw diagnosticError("protocol_invalid")
    job.window = job.now() - began > 10_000
      ? Math.max(1,Math.floor(job.window / 2)) : Math.min(slots,job.window + 1)
  } catch (error) {
    stop(job,error)
  } finally {
    pool.busy--
    job.busy--
    job.finish()
    pump(pool)
  }
}

export function uploadChunks(connection, count, invoke, signal, diagnostics, now = () => performance.now()) {
  signal?.throwIfAborted()
  const owner = connection.client ?? connection
  let peers = transports.get(owner)
  if (!peers) { peers = new Map(); transports.set(owner,peers) }
  let pool = peers.get(connection.peer)
  if (!pool) { pool = {jobs:new Set(),busy:0}; peers.set(connection.peer,pool) }
  const started = now()
  return new Promise((resolve,reject) => {
    const job = { count, invoke, now, next:0, busy:0, peak:0, window:2, stopped:false,
      finish() {
        if (job.busy || (!job.stopped && job.next < count)) return
        pool.jobs.delete(job)
        if (!pool.jobs.size) peers.delete(connection.peer)
        signal?.removeEventListener("abort",abort)
        diagnostics?.mark({upload_peak:job.peak, upload_wall_ms:Math.max(0,Math.round(now()-started))})
        if (job.stopped) reject(job.error)
        else resolve()
      }
    }
    function abort() {
      stop(job,signal.reason)
      job.finish()
    }
    pool.jobs.add(job)
    signal?.addEventListener("abort",abort,{once:true})
    pump(pool)
  })
}
