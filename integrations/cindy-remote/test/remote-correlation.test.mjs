import assert from "node:assert/strict"
import test from "node:test"
import { createHash } from "node:crypto"
import { createDiagnostics, diagnosticError } from "../src/diagnostics.js"

const run = "8fc8273a-8053-4b46-9612-5f2c7269c1fe"
const ref = createHash("sha256").update("magpie:run:v1:" + run).digest("hex").slice(0,24)
const fail = data => {
  const lines = []
  const d = createDiagnostics({ write: line => lines.push(line) })
  d.beginAttempt(1, 4, "initial")
  d.remoteRun(run)
  d.stage("waiting_completion")
  d.mark({ run_resumed: true, permission_result_delivered: true })
  d.remoteError(data)
  const result = d.fail(diagnosticError("remote_model_error", data))
  assert.equal(result.run_ref,ref)
  assert.equal(result.reason,"remote_model_error")
  assert.equal(result.replayed,false)
  assert.equal(result.model_send_attempts,0)
  assert.equal(result.same_run_recovery,true)
  assert.equal(lines.length,2)
  assert.ok(!lines.join("").includes(run))
  assert.doesNotMatch(lines.join(""), /never_log_me/)
  return result
}

test("remote errors retain only closed categories and the run digest", () => {
  for (const [data,expected] of [
    [{ status:503 }, "upstream_5xx"], [{ errorStatus:403 }, "access"],
    [{ status:429, code:"timeout" }, "rate_limit"], [{ status:418 },"upstream_4xx"],
    [{ sdkError:"ETIMEDOUT" }, "timeout"], [{ codexErrorInfo:"overloaded_error" }, "overloaded"],
    [{ code:"ECONNRESET" }, "transport"], [{ code:"never_log_me", sdkError:{ secret:"never_log_me" } }, "unknown"]
  ]) {
    const result=fail({ ...data, message:"never_log_me", requestId:"never_log_me" })
    assert.equal(result.remote_error_class,expected)
  }
})
test("handoffs share the same reference and retries clear stale references", () => {
  const d = createDiagnostics({write:()=>{}})
  d.remoteRun(run.toUpperCase())
  assert.equal(d.complete().run_ref,ref)
  const other = createDiagnostics({write:()=>{}})
  other.remoteRun(run)
  other.remoteError({status:500})
  other.beginAttempt(2,4,"reconnect")
  other.remoteRun("never_log_me")
  const result = other.complete()
  assert.equal(result.run_ref, undefined)
  assert.equal(result.remote_error_class, undefined)
})
