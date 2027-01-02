// Regenerate from a clean makecindy/cindy checkout with esbuild 0.25.12.
// node scripts/vendor-agent-net.mjs <checkout> [path to esbuild/lib/main.js]
import { createRequire } from "node:module"
import { resolve, join } from "node:path"
import { fileURLToPath } from "node:url"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
const revision = "225e182294b253b109e331b2edfeac017840b7b2"
const require = createRequire(import.meta.url)
const esbuild = require(process.argv[3] || "esbuild")
const root = resolve(process.argv[2])
const out = fileURLToPath(new URL("../src/core/cindy-upstream/", import.meta.url))
const git = (...argv) => execFileSync("git", ["-C",root,...argv],{encoding:"utf8"}).trim()
if (esbuild.version !== "0.25.12" || git("rev-parse",revision) !== revision) throw Error("Unexpected Agent-Net build inputs")
const dir = "packages/agent-net-core/prebuilt"
const wasm = readFileSync(join(root,dir,"core.wasm"))
const digest = createHash("sha256").update(wasm).digest("hex")
if (digest !== "636aba3bb2183ad51bf8b856f2c728d5bf5285c9b6b3f70ea273bf7f7bb0dc2b" ||
    digest !== JSON.parse(readFileSync(join(root,dir,"manifest.json"),"utf8")).binaryDigest) throw Error("Unexpected Agent-Net core")
const entry = [
  'export { AgentNetSessionLinks, agentNetSessionLane } from "./packages/agent-net/src/session/sessionLinks.ts"',
  'export { routeSessionPeers } from "./packages/agent-net/src/session/sessionRouting.ts"',
  'export { createProviderShareMembershipReader } from "./packages/agent-net/src/sharingMemberships.ts"',
  'export { AgentNetSharingClient } from "./packages/agent-net/src/sharingClient.ts"',
  'export { AgentNetSharingTransport, isAgentNetDelegationExpired, isAgentNetGuestAuthRejection } from "./packages/agent-net/src/sharingTransport.ts"',
  'export { AgentNetSocket } from "./packages/agent-net/src/portableSocket.ts"',
  'export { createCoreTransport } from "./packages/agent-net/src/transport.ts"',
  'export { identityFromSeed, signature, verifyCertificate, verifyDelegation, issueCertificate, createDelegation } from "./packages/agent-net-relay/src/identity.ts"',
  'export { AgentNetClient } from "./packages/agent-net-relay/src/client.ts"',
  'export { agentNetSharingSubject, agentNetStunServer, delegationPayload } from "./packages/agent-net-protocol/src/index.ts"',
  'export { linkedTransportIdentity, joinRouteAcceptable, readLinkAnswer } from "./apps/desktop/src/main/device-link/agentNetLinkedSharesJoinCore.ts"',
  'export { PROVIDER_SHARE_AGENT_NET_LINK_CHANNEL } from "./apps/desktop/src/shared/providerShareAgentNetLink.ts"',
].join("\n")
const result = await esbuild.build({
  absWorkingDir:root, stdin:{contents:entry,resolveDir:root,sourcefile:"magpie-agent-net.ts",loader:"ts"},
  write:false, bundle:true, platform:"node", format:"esm", target:"node22", external:["ws"], metafile:true,
  alias: {
    "@cindy/agent-net-relay/client":"./packages/agent-net-relay/src/client.ts",
    "@cindy/agent-net-relay":"./packages/agent-net-relay/src/identity.ts",
    "@cindy/agent-net-protocol":"./packages/agent-net-protocol/src/index.ts",
    "@cindy/agent-net-core/node":"./packages/agent-net-core/wasm/node.mts",
    "@cindy/device-link-protocol":"./packages/device-link-protocol/src/index.ts",
    "@cindy/device-link":"./packages/device-link/src/index.ts"
  },
  banner:{js:"// Generated from makecindy/cindy @ "+revision+". Apache-2.0. See third-party/CINDY-NOTICE.md."}
})
const inputs=Object.keys(result.metafile.inputs).filter(path=>path!=="magpie-agent-net.ts")
if (inputs.some(path=>!path.startsWith("packages/") && !path.startsWith("apps/desktop/src/")) ||
    git("diff","--name-only",revision,"--",...inputs) || git("ls-files","--others","--",...inputs)) throw Error("Unverified source in Agent-Net bundle")
writeFileSync(join(out,"agent-net.js"),result.outputFiles[0].contents)
writeFileSync(join(out,"agent-net-core.wasm"),wasm)
