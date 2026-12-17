import test from "node:test"
import assert from "node:assert/strict"
import { createMetadataCache } from "../src/metadata.js"

const value = id => ({ caps: { available: true }, rows: [{ id }] })

test("metadata joins cold calls, isolates abort and reports only hit and join flags", async () => {
  const cache = createMetadataCache()
  const gate = Promise.withResolvers(), flags = []
  const diagnostics = { mark: fields => flags.push(fields) }
  let calls = 0
  const get = signal => cache.get("fixture", () => { calls++; return gate.promise }, { diagnostics, signal })
  const caller = new AbortController()
  const first = get(caller.signal), next = get()
  caller.abort()
  await assert.rejects(first, { name: "AbortError" })
  gate.resolve({ ...value(1), unrelated: "discard" })
  assert.deepEqual(await next, value(1))
  assert.deepEqual(await get(), value(1))
  assert.equal(calls, 1)
  assert.deepEqual(flags, [
    { metadata_cache_hit: false, metadata_coalesced: false },
    { metadata_cache_hit: false, metadata_coalesced: true },
    { metadata_cache_hit: true, metadata_coalesced: false }
  ])
})

test("refresh supersedes pending work and concurrent refreshes share their own fetch", async () => {
  const cache = createMetadataCache()
  const gate = Promise.withResolvers()
  const cold = cache.get("key", () => gate.promise)
  const refresh = cache.get("key", () => value(2), { force: true })
  const joined = cache.get("key", () => value(3), { force: true })
  assert.deepEqual(await refresh, value(2))
  assert.deepEqual(await joined, value(2))
  gate.resolve(value(1))
  await cold
  assert.deepEqual(await cache.get("key", () => value(4)), value(2))
})

test("metadata expiry, failures, explicit invalidation and clear all require a fresh load", async () => {
  let now = 0, calls = 0
  const cache = createMetadataCache(() => now)
  const get = () => cache.get("key", () => value(++calls))
  await get()
  now = 119999
  assert.deepEqual(await get(), value(1))
  now++
  assert.deepEqual(await get(), value(2))
  await assert.rejects(cache.get("key", () => { throw Error("failed") }, { force: true }), /failed/)
  assert.deepEqual(await get(), value(3))
  cache.invalidate("key")
  assert.deepEqual(await get(), value(4))
  cache.clear()
  assert.deepEqual(await get(), value(5))
})

test("metadata retains at most 64 keys and preserves the most recently accessed", async () => {
  const cache = createMetadataCache()
  for (let i = 0; i < 64; i++) await cache.get(i, () => value(i))
  await cache.get(0, () => value(-1))
  await cache.get(64, () => value(64))
  assert.deepEqual(await cache.get(1, () => value(-1)), value(-1))
  assert.deepEqual(await cache.get(0, () => value(-1)), value(0))
})
