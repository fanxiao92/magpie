# Cindy Remote integration (this fork)

This fork's [native provider plugin](../../integrations/cindy-remote/src/plugin.js) adds the `cindy-remote` provider through the existing OpenCode plugin host. Magpie's normal gateway translators reach the plugin's OpenAI Chat fetch, which adapts an isolated remote Agent text turn. The fork also preserves explicit plugin capabilities in its model catalog; it changes no provider migration or agent-wiring ownership. See its [installation and limits](../../integrations/cindy-remote/README.md).

Pi clients use [Pi Magpie](../../integrations/pi-magpie/README.md) for native gateway login and full model discovery. Its `/login`, `/model` and `/magpie` commands replace per-model JSON editing. It merges the standard directory with Magpie's scoped full account-model directory, preserving enabled accounts and public routing groups. Gateway credentials remain in Pi's native auth store, independent of Cindy's source credentials.

## Ownership and source of truth

- Explicit `magpie plugin login cindy-remote` adopts the current Cindy account. Its profile's Windows-encrypted records own the source login. The plugin keeps only a nonsecret marker and profile/device/account selectors in Magpie's native plugin auth store.
- The [pinned core](../../integrations/cindy-remote/third-party/VENDOR.json), extracted from Cindy at the recorded revision and reused from the fallback package, owns source renewal and account-vault commits. Tokens are not in the fork or plugin package. Source logout, account switches and logout tombstones prevent continued reuse, including with an access token cached in memory.
- [backend.js](../../integrations/cindy-remote/src/backend.js) owns Magpie's independent device identity under its config, its device handoff, live share/model discovery and remote connection. It does not read the fallback Pi login/device/settings or start the local Pi CLI. The supplier continues to use its existing remote Agent protocol.
- [catalog.js](../../integrations/cindy-remote/src/catalog.js) merges the supplier's Pi, Codex and Claude Code directories for available engines. Duplicate ChatGPT IDs prefer Pi; Codex-only models are not dropped. Existing Pi routes remain `<share-id>/<supplier-model-id>`; other engines use `<share-id>/<engine>/<supplier-model-id>`. The backend re-reads active authorization and the supplier's live catalog before sending a turn, verifies the selected engine and native ID, and opens that engine. Removing a share/model prevents a cached route from granting access. The owner-filtered tunnel directory controls visibility; a default-hidden row explicitly made visible remains available. Missing limit metadata uses conservative values instead of excluding a model.

## Runtime and failure behavior

Before adoption the plugin lists no models and performs no source authentication. Adoption uses Windows DPAPI under the current Windows account. A host restart reconstructs its state from the marker and source encrypted store; it does not require a fixed access token or the desktop process. Source access renews five minutes before JWT expiry, and rotated refresh tokens commit under Cindy's own cross-process vault lock/rule.

The [Chat adapter](../../integrations/cindy-remote/src/chat.js) reconstructs text history and separate instructions, emits standard JSON or SSE, cancels a remote turn when the reader cancels, and rejects unsupported input before inference. Tools/tool history, images, assistant prefills and structured output are unsupported. The provider labels models `Text only`, leaves reasoning output unadvertised, and does not invent measured token usage. Sampling/length controls are not forwarded by the current remote Agent protocol. Magpie may translate text calls from Responses or Anthropic Messages, which does not add these missing capabilities.

The Go catalog now preserves a plugin's explicit tool capability and its top-level reasoning declaration instead of guessing those features from a public model name. This keeps Cindy's text adapter from being advertised as a coding-tool endpoint. Pi Magpie automatically offers no tools on such a model request, so ordinary text use does not require a manual `--no-tools` flag; other models keep Pi's native tool loop. Existing plugins that made no declaration retain the prior inference behavior.

A failed model turn is never replayed by this adapter. An incomplete nonstream turn returns 409; an incomplete stream emits an error and no successful stop or `[DONE]`. Upstream error details and credentials are not copied into that error. A changed cumulative text prefix fails instead of silently replacing already delivered text. Magpie/client routing and retry rules remain their own.

Cold engine startup across supplier-group members has a 90-second transport budget; long-poll transport has 60 seconds while its requested server wait remains 10 seconds. Other protocol operations retain 30 seconds. A timeout still ends that attempt without replay.

## Verification

`npm test --prefix integrations/cindy-remote` and `bun test integrations/cindy-remote/test/provider.test.mjs` use an injected backend, no live credentials or network. They cover adoption metadata, model routing, text/context, Unicode, SSE completion, unsupported requests, unauthorized routes, failed turns, redaction and cancellation.

The [explicit live verifier](../../integrations/cindy-remote/scripts/verify-live.mjs) calls a running loopback Magpie gateway. It tests models and selected Chat/SSE, Responses and Messages text requests, sends each once, and can write a credential-free receipt outside the fork. The fallback remains `pi --no-tools --provider yan --model chatgpt/gpt-6.2-sol`; no Magpie process is needed for it.
