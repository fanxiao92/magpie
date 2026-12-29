# Cindy source attribution

Source: https://github.com/makecindy/cindy

Revision: e39f54d24165ad2e4d03988e66ed928efda883c2

The generated src/cindy-upstream/{auth,link,credential}.js files bundle selected code from packages/auth-client, packages/device-link, packages/device-link-protocol, and the Desktop account-vault commit and cross-process lock modules. The lock's logger is replaced with an injected silent logger; its locking logic is unchanged. Copyright XD Inc. and Cindy contributors. Licensed under Apache-2.0; see CINDY-LICENSE. zod remains an external runtime dependency. No Cindy desktop process is used.

Rebuild with npm run build:cindy after obtaining this revision in the adjacent cindy-source directory.

This Magpie integration preserves the upstream notice above. Its extracted files are under src/core/cindy-upstream; the original pi-remote-providers package performed the extraction. VENDOR.json records current module hashes and the local cindy-agent.js patch that selects the supplier's actual engine, allows bounded startup/poll transport waits, forwards explicit thinking controls, and hands application-scoped tool requests to the client's tool loop. The native Magpie adapter does not depend on the Pi SDK.

The local diagnostic patch records only fixed stage/reason codes, RPC timing, byte counts and completion flags. Share and session wrappers retain structured failure status/codes; renewal, authorization, vault locking and the no-replay policy are unchanged. Raw errors and request contents are not logged.

The group-recovery patch follows Cindy remoteAgent.ts acceptsGroupSwitch/providerGroupSwitch/groupSwitchToken and its 16–64 character relay-key shape. The group owner retains member selection and authorization; only its authenticated task-scoped credential is forwarded, in memory. Each isolated run sends once; the outer adapter owns bounded recovery before output/tool handoff.

The local application adapter distinguishes attempted sends from explicitly unsent transport failures. Only a BACKPRESSURE failure of the send itself with `inFlight === false` clears its dispatch marker; any bounded reconnect remains owned by the outer recovery adapter. The upstream transport bundle is unchanged.

Cleanup profiling measures only elapsed milliseconds; it does not change the remote close operation or error precedence.

The local shares adapter adds opt-in account-scoped connection reuse. Concurrent requests share the relay and peer handshake, while run IDs, authorization, cancellation and cleanup remain request scoped. The backend owns final link shutdown.

The local result-read patch retries only the original run and buffered byte cursor after transient poll failures. Its request-wide bounded budget, cancellation and content-free diagnostic events are owned by the outer adapter. A missing shared peer handshake is restored on the same client; no run, send, callback or tool action is replayed. The upstream transport bundle is unchanged.

Local changes to cindy-agent.js also accept prevalidated capabilities and support bounded, single-use continuation of pending Pi MCP HTTP tool requests.

The Pi client bridge can acknowledge a single matched permission handshake after client result delivery and answer the corresponding MCP call without re-executing it.

The Pi bridge handles overlapping permission requests and progress text before callbacks.

The agent adapter additionally checks the requested Pi context window before inference. Expansion tiers follow the desktop budget picker in Cindy 0.1.188 (16adc2ce).

The agent maps explicit context overflow to a sanitized client error.

Normalize native errorStatus, usage limits and structured context errors without forwarding remote messages.

Open, send and reply payloads above 64 KiB use lossless gzip uploads following Cindy runClient.ts. The operation references the upload only after all chunks are acknowledged.

Native session recovery validates handles and preserves task identity across tool handoffs.

## Agent-Net guest transport

Copyright XD Inc. and Cindy contributors. Licensed under Apache-2.0, see
[CINDY-LICENSE](CINDY-LICENSE). The [pinned Cindy source](https://github.com/makecindy/cindy/tree/f97e6d2ee60a41a636c67592bd325312a40e6a6b)
supplies the Agent-Net socket, transport, protocol and relay client, the Device
Link protocol helpers and the desktop linked-share parsers. The generated
`src/core/cindy-upstream/agent-net.js` bundles selected exports with esbuild
0.25.12. The `ws` package remains external. The companion `agent-net-core.wasm`
is the unmodified prebuilt `packages/agent-net-core/prebuilt/core.wasm` from
that revision. The script checks the binary against the upstream manifest and
the pinned SHA-256 before copying it.

Run `node scripts/vendor-agent-net.mjs <Cindy-checkout> [path-to-esbuild-main]`
to reproduce the bundle. See [VENDOR.json](VENDOR.json) for checksums.
