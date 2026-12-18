import test from "node:test"
import assert from "node:assert/strict"
import { resolveCindyAuthorization } from "../src/core/cindy-account.js"

function makeAccount() {
  const state = { checks: 0, current: true, expires: Date.now() + 3600000 }
  const identity = { membership: { id: "member" } }
  const account = {
    sessionBridge: { async getAccessToken() {
      state.checks++
      if (!state.current) throw new Error("signed out")
      return "source"
    } },
    device: { name: "test" }, endpoints: { region: "global" },
    client: {
      getMe: async () => identity,
      createQrHandoff: async () => ({ region: "global" }),
      claimQrHandoff: async () => {},
      qrHandoffState: async () => ({ status: "claimed" }),
      decideQrHandoff: async () => {},
      pollQrHandoff: async () => ({ status: "approved", outcome: { ...identity, status: "ok" } }),
    },
    credentialFromPair: () => ({ access: "device", expires: state.expires }),
    provider: { auth: { oauth: { async refresh() {
      state.current = false
      return { access: "new-device", expires: Date.now() + 3600000 }
    } } } },
  }
  return { state, account }
}

test("warm authorizations use one live account check each and fail closed on logout", async () => {
  const { state, account } = makeAccount()
  await resolveCindyAuthorization(account)
  assert.equal(state.checks, 2)
  const warm = await Promise.all(Array.from({ length: 24 }, () => resolveCindyAuthorization(account)))
  assert.ok(warm.every(result => result.auth.apiKey === "device"))
  assert.equal(state.checks, 26)
  state.current = false
  await assert.rejects(resolveCindyAuthorization(account), /signed out/)
})

test("logout during handoff or device refresh never returns device authorization", async () => {
  const first = makeAccount()
  first.account.client.decideQrHandoff = async () => { first.state.current = false }
  await assert.rejects(resolveCindyAuthorization(first.account), /signed out/)
  const second = makeAccount()
  second.state.expires = Date.now() - 1
  await resolveCindyAuthorization(second.account)
  await assert.rejects(resolveCindyAuthorization(second.account), /signed out/)
})
