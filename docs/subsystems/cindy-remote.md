# Cindy Remote integration (this fork)

This fork's [native provider plugin](../../integrations/cindy-remote/src/plugin.js) adds the `cindy-remote` provider through the existing OpenCode plugin host. Magpie's normal gateway translators reach the plugin's OpenAI Chat fetch, which adapts an isolated remote Agent turn with client tools. The fork also preserves explicit plugin capabilities in its model catalog; it changes no provider migration or agent-wiring ownership. See its [installation and limits](../../integrations/cindy-remote/README.md).

Pi clients use [Pi Magpie](../../integrations/pi-magpie/README.md) for native gateway login and full model discovery. Its `/login`, `/model` and `/magpie` commands replace per-model JSON editing. It merges the standard directory with Magpie's scoped full account-model directory, preserving enabled accounts and public routing groups. Gateway credentials remain in Pi's native auth store, independent of Cindy's source credentials.

## Ownership and source of truth

- Explicit `magpie plugin login cindy-remote` adopts the current Cindy account. Its profile's Windows-encrypted records own the source login. The plugin keeps only a nonsecret marker and profile/device/account selectors in Magpie's native plugin auth store.
- The [pinned core](../../integrations/cindy-remote/third-party/VENDOR.json), extracted from Cindy at the recorded revision and reused from the fallback package, owns source renewal and account-vault commits. Tokens are not in the fork or plugin package. Source logout, account switches and logout tombstones prevent continued reuse, including with an access token cached in memory.
- [backend.js](../../integrations/cindy-remote/src/backend.js) adopts Magpie's existing profile identity into a stable OS-user location and handles device handoff, live share/model discovery and remote connection. It does not read the fallback Pi login/device/settings or start the local Pi CLI. The supplier continues to use its existing remote Agent protocol.
- [catalog.js](../../integrations/cindy-remote/src/catalog.js) merges the supplier's Pi, Codex and Claude Code directories for available engines. Deduplication is scoped to the engine. Matching Pi and Codex models keep separate native IDs and reasoning settings. Public routes use `<owner-alias>/<engine>/<model>`, with Pi's `chatgpt/` namespace omitted from the public model segment. Multiple providers from the same owner add a normalized provider label; remaining collisions fail discovery rather than pick one. Internal `shareId`, `legacyId`, engine and native model ID retain the authorization identity. Only readable IDs are listed, while exact legacy routes remain accepted. The backend re-reads live share authorization and resolves short-lived provider metadata before sending a turn, verifies the original share route, engine and native ID, and opens that engine. Removing a share/model prevents a cached route from granting access. The owner-filtered tunnel directory controls visibility; a default-hidden row explicitly made visible remains available. Missing limit metadata uses conservative values instead of excluding a model.

## Image input and tool replies

The supplier's engine-specific catalog is authoritative. The boolean support flag overrides an optional list of input modalities. Missing declarations stay text-only. Window tiers inherit their base route. The plugin publishes both attachment support and input modalities, which feed the two gateway model directories.

The [image codec](../../integrations/cindy-remote/src/images.js) accepts inline images on user messages and tool results. It checks base64, media signatures, limits and the selected route before dispatch. It never fetches URLs. The [Chat builder](../../internal/gateway/chat.go) keeps Cindy tool images on their original call. This lets the adapter answer a parked call with MCP image blocks, including the permission-then-HTTP path. A fresh or restored send uses indexed attachments in the remote agent's existing upload transport. Only the selected suffix is attached on restore. A full rebuild labels images in transcript order and supplies their bytes from the request. Image digests and block positions affect branch identity. The text tokenizer sees labels and a local 2,048-token allowance per image, independent of provider usage. An image-bearing turn cannot enter text-only segmented summarization.

The regression cases cover direct and deferred tool replies, capability overrides, native restore, changed image bytes, missing handles, compressed upload and admission. Verify both model directories and read a random code drawn only in an image on each engine. Keep retries disabled during live checks.

## Runtime and failure behavior

The [Windows setup wizard](../../integrations/cindy-remote/setup.ps1) selects current-user Cindy adoption or API-only native Magpie configuration. It stores state under the selected `ConfigRoot`, outside the program directory by default, and restores process environment on exit. API-only mode reads no Cindy profile. Missing/ambiguous Cindy profiles and malformed existing options stop adoption; existing scope options are retained unless explicitly changed. The [launcher](../../integrations/cindy-remote/start.ps1) uses that same root and optionally runs Magpie's existing web UI. No separate credential editor or environment-file secret store is introduced. New plugin packages have no publisher-specific owner or region defaults. The [prepack guard](../../integrations/cindy-remote/scripts/check-package.mjs) rejects private configuration in the selected package files; deliberate guard bypass or manually archiving a private profile is outside that guarantee.

Before adoption the plugin lists no models and performs no source authentication. Adoption uses Windows DPAPI under the current Windows account. A host restart reconstructs its state from the marker and source encrypted store; it does not require a fixed access token or the desktop process. Source access renews five minutes before JWT expiry, and rotated refresh tokens commit under Cindy's own cross-process vault lock/rule.

The [Chat adapter](../../integrations/cindy-remote/src/chat.js) reconstructs text and correlated tool history with separate instructions, emits standard JSON or SSE, cancels a remote turn when the reader cancels, and rejects unsupported input before inference. The [remote core](../../integrations/cindy-remote/src/core/cindy-agent.js) exposes only request-declared tools through `pi_client`. A scoped permission request or MCP `tools/call` becomes an OpenAI `tool_calls` completion; the gateway never executes the tool or grants general supplier access. The client owns execution, approval and result delivery in the next request. Each response returns one action; unmatched continuations open a fresh run with the completed history, including error results. `tool_choice: none` hides tools. Forced/required choices, legacy functions, images, assistant prefills and structured output are unsupported. Models advertise the selected source engine's thinking levels independently of tool support. Effort is validated against the catalog, defaults to its declared default, and is rechecked against the current authorized directory before forwarding `effort` and `thinkingEnabled` on the remote open. Disabling thinking requires an explicit source toggle and no reasoning requirement. Thinking text itself is not forwarded, and the final JSON or SSE response reports the latest inference receipt including cached prompt tokens, never cumulative run totals. Explicit context overflow maps to a sanitized context_length_exceeded error for native client compaction; generic failures remain unclassified as overflow. Sampling/length controls are not forwarded by the current remote Agent protocol.

The Go catalog preserves a plugin's explicit tool capability and top-level reasoning declaration instead of guessing those features from a public model name. Cindy Remote supplies reasoning variants from real source metadata and declares `tool_call: true` for the client bridge. Pi Magpie accepts Magpie's object and string level lists, exposes their intersection with Pi's native levels, and uses Pi's native tool loop when the gateway declares tools. Additional source levels such as `ultra` are retained in metadata and never mapped silently to Pi's `max`. Explicitly tool-less models still omit tools. Existing plugins that made no declaration retain the prior inference behavior.

Each isolated run sends once. The [recovery adapter](../../integrations/cindy-remote/src/recovery.js) permits at most four attempts of the same model, engine, thinking level and transcript, with 5s/10s/30s base waits plus 0–20% positive jitter. Pre-send transport failures can reconnect; an explicit terminal model error with a known 429/5xx can retry. An authenticated `providerGroupSwitch` state credential enables a group handoff: the next fresh run retains the task id and sends `groupSwitchToken`, while the group owner retains authorization and member exclusion/selection. Offers remain in request-local memory, are not reused for other requests, and are not logged. A transport retry during handoff retains its current exclusion credential. Old/declining groups offer no guaranteed machine switch. Unknown post-send errors and ambiguous send timeouts without an offer are not replayed. Any text, tool handoff or completion boundary stops recovery; cancellation also stops backoff. Both JSON and SSE retain this conservative boundary, so partial generations are never concatenated. Magpie's global fallback classifier and its treatment of other 409s are unchanged.

### Pi open admission and recovery

The [backend](../../integrations/cindy-remote/src/backend.js) owns one [open queue](../../integrations/cindy-remote/src/open-gate.js) per remote host in its account. Only the Pi open RPC takes a slot. After warmup the limit is two simultaneous opens, or one when the supplier advertises one run. Each host has room for 64 waiters for up to 20 seconds. Cancellation, shutdown, saturation and timeout remove or reject waiters without dispatch. Polls, uploads, cleanup and tool replies bypass the queue.

Two consecutive pressure signals within 30 seconds pause opens for five seconds. These include opaque open refusals but exclude known access and invalid request errors. One queued request probes after the pause. Further failures increase the pause to ten and then fifteen seconds. Success resets the streak. The gate never creates requests or authorizes retries.

The [classifier](../../integrations/cindy-remote/src/open-failure.js) reads structured codes and status only. A first unsent Pi open can retry once on a generic failure, explicit temporary capacity or service pressure, or HTTP 503 without a conflicting code. It needs a confirmed close and waits 5–6 seconds within the same attempt budget. The retry checks live share access, capabilities, model and peer readiness and retains the original task and native binding. Opaque codes, ambiguous delivery, authorization errors, missing cleanup, active tools and exposed output do not grant this retry. Segmented requests use the separate per-run guard below. The [open fixtures](../../integrations/cindy-remote/test/open-recovery.test.mjs) and [parallel tests](../../integrations/cindy-remote/test/open-gate.test.mjs) exercise these boundaries.

The diagnostic open_failure_detail and the client hint open_detail use closed categories. open_queue_wait_ms, open_inflight, open_cooldown_ms and open_probe describe admission. The [health report](../../integrations/cindy-remote/scripts/stream-health.mjs) groups recovery_activity by diagnostic start time, including failures without a response ID. connection_retries counts reconnect and open-retry attempts. same_run_recovery includes tool continuation and poll or reply recovery. model_send_attempts counts distinct outer attempts that dispatched a model send, excluding proven untransmitted writes. replayed means more than one such attempt. Separate summary segments do not count as replay. Legacy logs without this counter are excluded from this breakdown.

An incomplete nonstream turn still returns 409; an incomplete stream emits an error and no successful stop or `[DONE]`. The [diagnostic recorder](../../integrations/cindy-remote/src/diagnostics.js) gives each Chat request a generated `diagnostic_id`, and records a start, at most three bounded retry records, and one terminal completion/failure on plugin stderr. JSON/SSE errors expose the same id, fixed stage and safe reason in both structured fields and the message. Attempt counts and recovery mode show actual recovery; a failed response no longer claims no replay after additional attempts. Recent stages/RPC timings, dispatch/acknowledgment/completion flags and byte/count metrics distinguish authorization, connection, startup, send and completion failures. HTTP status and allowlisted source codes remain structured diagnostic metadata; cleanup cannot replace the failed operation. Unknown failures remain unknown. The recorder emits no request/response contents, raw errors/stacks, tool data, credentials or account/profile/share/device selectors; model identity is hashed. Logger failure cannot change inference or schedule recovery. See the [diagnostic fields and log lookup](../../integrations/cindy-remote/README.md#fault-diagnostics).

`BACKPRESSURE` is classified as `transport_busy`. A boolean `failed_rpc_in_flight`, when available, belongs to the failed RPC, not the whole model turn. Entry into send sets `send_attempted`; its conservative `send_dispatched` flag is cleared only when that exact send throws `BACKPRESSURE` with `inFlight === false`. This transport receipt proves no physical write occurred and permits a fresh same-route reconnect under the same four-attempt budget. Pre-send congestion may also reconnect. A later poll's unsent receipt cannot clear the send flag; absent, malformed or true receipts after send remain non-replayable without an authorized group offer. Partial output, tool handoff and cancellation still prevent recovery. The upstream transport bundle and Magpie's global error classifier are unchanged. Offline [backpressure fixtures](../../integrations/cindy-remote/test/backpressure.test.mjs) cover JSON/SSE reconnect, preserved model/thinking, cleanup ordering, bounded attempts, uncertain delivery, post-send polling, partial output and content-free receipt logging.

Full-text snapshots are scoped to `agentMessageId`, with anonymous and standalone progress supported. Progress and final messages are joined with a blank line without duplicating snapshots; a done result may contain the last message or the aggregate. A changed prefix within one message still fails with `remote_text_prefix_changed` instead of replacing delivered text. A `done` carrying `turnContinuationId` is a boundary, not terminal success. Magpie/client routing and retry rules remain their own.

For foreground Pi output, the [text adapter](../../integrations/cindy-remote/src/chat.js) compares the final snapshot against the concatenated deltas. Pi joins text blocks with two line feeds at message end. If only those internal separators were added, keep the streamed bytes for the client and session fingerprint, and use the snapshot for matching the completion. A new explicit delta after an anonymous final snapshot starts a separate message. Standalone progress, a repeated snapshot and a continuation boundary cannot certify a successful turn. A conflicting replacement still ends the response without replay. The diagnostic fields pi_text_block_join and pi_text_message_boundary record these paths. For a conflict, text_conflict distinguishes snapshot, final_snapshot and completion. The text_conflict_anonymous flag records whether a message ID was absent. These fields contain no output or identifiers. [Text boundary tests](../../integrations/cindy-remote/test/text-boundaries.test.mjs) cover streaming and JSON. [Continuation tests](../../integrations/cindy-remote/test/continue-run.test.mjs) check one tool delivery and one model send.

The retry schedule belongs to `recovery.js`; the native backend opts in without duplicating its default attempt cap. Three waits total at most 54 seconds, excluding connection, startup and generation time. The `retry_delay_ms` field records the jittered planned wait on each retry. Cancellation interrupts the wait. These are user-selected application recovery floors, not TCP RTO values; [RFC 6298](https://www.rfc-editor.org/rfc/rfc6298.txt) estimates RTO from RTT and doubles it after timeout, whereas 5/10/30 seconds is a more conservative step schedule. Offline [backoff tests](../../integrations/cindy-remote/test/backoff.test.mjs) verify the fourth attempt, jitter bounds, lower explicit budgets, cancellation, no delay after success and no extension of replay eligibility.

Cold engine startup across supplier-group members has a 90-second transport budget; long-poll transport has 60 seconds while its requested server wait remains 10 seconds. Other protocol operations retain 30 seconds. Ambiguous writes still end their attempt without replay; interrupted buffered reads use the separate resumption below.

## Resuming interrupted result reads

The [read recovery](../../integrations/cindy-remote/src/recovery.js) retries only the buffered `poll` of the original run and byte cursor after a transient timeout, connection loss or backpressure. The [agent adapter](../../integrations/cindy-remote/src/core/cindy-agent.js) retains its partial event buffer and advances its consumed cursor only after receiving a response. It skips overlapping bytes, does not repeat callbacks, and returns one client tool boundary. No additional open/send, model change or member selection is performed. This remains safe after text has been exposed; whole-run replay keeps its former conservative restrictions.

At most three read resumptions belong to the entire logical Chat request, shared across outer run attempts. They use the existing 5/10/30-second floors and positive 0–20% jitter. Successful or empty reads do not reset the budget. Each RPC and peer restoration retains its bounded transport wait. The existing account relay is reused; reconnect waits for it and single-flights a missing peer handshake without closing siblings. Cancellation races pending reads/waits and then cleans up the original run. A missing/closed run, authorization failure, protocol failure or cursor gap terminates instead of recreating a dispatched task. Server-side delegated authorization remains checked on each poll.

Diagnostics add at most three `poll_retry` and three `poll_resumed` records per request, separate from the existing bounded whole-run retry records. They carry the same diagnostic id, fixed `read_recovery: same_run`, `poll_resume_count`, `poll_resume_successes` and planned `poll_retry_delay_ms`. Read waits have the separate `poll_resume_wait` stage; these reads do not increment the outer attempt or model send counts. No run/peer identity, request contents or raw errors are added. [Poll fixtures](../../integrations/cindy-remote/test/poll-resume.test.mjs) cover JSON/SSE resumption after partial output, UTF-8 and overlap handling, callback/tool deduplication, exhausted budgets, separate outages, cancellation and terminal failures. Shared-connection fixtures cover peer restoration without replacing sibling transports.

## Shared relay ownership for parallel requests

The backend reuses scoped Agent-Net connections within an authorized membership.
Requests share peer handshakes but keep separate leases and run IDs. Revocation
and model access are checked on each request. Cancellation leaves siblings
connected and permits cleanup of the cancelled run. Shutdown drains the router
before closing the sockets.

Two independent clients with the same device identity can supersede each other's peer stream. A metadata-only live probe reproduced a successful first connection timing out once a second opened. Reusing one client passed eight parallel capability queries and preserved the remaining lease after seven closed. Offline shared-connection tests cover concurrent cold starts, cancellation, peer separation, authorization realm changes, shutdown, revoked/paused access and legacy isolated cleanup. This adapter change does not alter Magpie's global error/retry classifier.

Local account admission remains Magpie's native setting: `magpie provider account-concurrency cindy-remote <account-ref> 8` under the existing gateway config root. The CLI resolves the displayed account/key reference to its canonical storage key; read back through the CLI and live concurrency endpoint. This is an installation override; the plugin's conservative default is retained for other installations. Do not equate remote `maxRuns` instance capacity with supplier-group execution concurrency.

## Latency attribution

Successful response IDs are `chatcmpl-<diagnostic_id>`, allowing the native gateway's usage `response_id`/`route_id`, Pi's `responseId` and the content-free server diagnostic to be joined. No client header allowlist or vendor envelope is changed. Server records keep a wall-clock start for correlation, monotonic durations, cumulative stage/RPC totals, first remote event/content times, catalog cache hit and separate cleanup time. The bounded recent-operation ring remains for fault diagnosis. Recovery waits have their own stage; cleanup does not overwrite the failed RPC.

Pi Magpie's optional observer (`PI_MAGPIE_PROFILE=0` disables it) logs Cindy routes to `magpie-profile.jsonl` in the agent directory. It passes the native SDK's fetch responses, events, callbacks, result identity and cancellation through; it neither parses SSE nor adds requests/retries. It records turn preparation, HTTP dispatch/headers, native first content/completion, and safe local-tool categories/durations. Only generated profile/diagnostic references and allowlisted counts/timings are persisted. Other providers use the original stream path. Running Pi sessions load the observer on `/reload`.

Use Magpie's existing loopback concurrency and trace APIs to locate admission time. HTTP header latency includes queueing and remote work, and RPC poll time includes server long-poll waits; neither measures network RTT or pure model compute. A large gateway-minus-adapter interval must be checked against actual busy/waiting/limit observations before attributing it to queueing. Full native trace objects include identities and must be filtered before saving a report. Profiling does not itself change the provider's concurrency or recovery eligibility.

## Transport readiness and error correlation

The factory reports `adapter_initialized` with its package version, even when it finishes late. The selected gateway host reports `adapter_registered` only for the provider owning a registered auth loader. The first actual POST handled by the adapter reports `adapter_serving`. Confirm the request outcome separately using its start and terminal records. See [private transports](provider-plugins.md#private-transports-and-replacement-hosts) for recovery and the local unavailable response.

`run_ref` is the first 24 lowercase hex characters of SHA-256 over UTF-8 `magpie:run:v1:` followed by the lowercase run UUID. This lets an operator with the remote run UUID match run continuations without logging that UUID. It does not send a local diagnostic ID to the provider. For terminal model errors, `remote_error_class` records a closed category from structured status or an allowlisted code. Unknown values stay unknown. No remote messages or SDK objects enter the new fields. Neither classification nor correlation changes retry or replay policy.

## Verification

`npm test --prefix integrations/cindy-remote` and `bun test integrations/cindy-remote/test/recovery.test.mjs integrations/cindy-remote/test/diagnostics.test.mjs integrations/cindy-remote/test/provider.test.mjs integrations/cindy-remote/test/text-boundaries.test.mjs integrations/cindy-remote/test/tool-bridge.test.mjs` use injected backends and protocol fixtures, no live credentials or network. They cover adoption metadata, model routing, text/context, Unicode, message-scoped progress/final snapshots, continuation boundaries, JSON/SSE tool handoff, correlated and failed tool results, undeclared-tool rejection, unsupported requests, unauthorized routes, failed turns, redaction and cancellation. Diagnostic fixtures additionally cover safe correlation through JSON/SSE, authorization status, transport timeout/disconnection, startup/session/model failures, missing terminal events, dispatch versus acknowledgment, cleanup attribution, bounded long polls, unknown/private errors, successful answer/tool-data privacy and a broken log sink. Recovery fixtures cover group offer forwarding, stable task identity with fresh runs, cleanup ordering, preserved model/effort and exclusion credentials, bounded attempts/backoff, cancellation, invalid offers, ambiguous sends and no tool/partial-output replay.

The [explicit live verifier](../../integrations/cindy-remote/scripts/verify-live.mjs) calls a running loopback Magpie gateway. It tests models and selected Chat/SSE, Responses and Messages text requests, sends each once, and can write a credential-free receipt outside the fork. The fallback remains `pi --no-tools --provider yan --model chatgpt/gpt-6.2-sol`; no Magpie process is needed for it.

### Discovery and Pi tool continuations

A backend coalesces discovery for the same share, host and provider. Capabilities and provider listing run concurrently on a cold miss. The normalized rows and capabilities expire after 120 seconds (64 entries per backend). Refresh bypasses the cache. Live share status is checked for each chat, including cache hits. A supplier model change may take up to two minutes to appear. No stale-on-error fallback.

[The continuation store](../../integrations/cindy-remote/src/continuations.js) retains up to 24 single-use Pi replies per backend. HTTP tools/call and scoped pi_client permission handshakes start with 90 seconds for ordinary tools or 20 minutes for bash, batch and codemode. [The backend](../../integrations/cindy-remote/src/backend.js) rechecks live share access and reads the same cursor with hold enabled while a long tool runs. Only a matching live run extends the deadline to at least five minutes from that read, with a hard cap of one hour from parking. A silent or failed read does not extend it. A transient read error permits one early hold retry per outage. Expiry, eviction, a missing or finished run, and revoked access release the pending reply. See [long handoffs](../../integrations/cindy-remote/test/long-handoff.test.mjs) and [protocol round trips](../../integrations/cindy-remote/test/continue-run.test.mjs).

While a reply is parked the backend acquires an optional [path reload hold](plugin-runtime.md#path-edits-while-a-tool-is-running). Claim, eviction, timeout, cleanup and mismatches all release it. The [memory pressure check](plugin-runtime.md#memory-pressure-while-a-tool-is-running) also observes active fetches and holds, subject to its own tighter memory and time limits. Older gateway binaries lack this hook. Their updates still require an idle window.

[Diagnostics](../../integrations/cindy-remote/src/diagnostics.js) attach a separate `handoff_end` event to the original diagnostic ID for long waits and discarded long-tool replies. It carries only an allowlisted outcome, timing and hold counts. A claim transfers ownership once and precedes delivery. See [field definitions](../../integrations/cindy-remote/README.md#discovery-and-pi-tool-continuations).

A single-use binding covers the share, host, route, thinking, instructions, tools, transcript, assistant text and call. Only after the client supplies the matching result can the bridge acknowledge the original inner permission ID once. It then checks the actual MCP tool name and arguments before returning that existing result. Permission mode stays at default. The cursor re-reads any unconsumed tail. Mismatches after acknowledgment fail closed. Permission grants are never retried. Other engines, unmatched histories and expired entries use separate runs. Native errorStatus takes precedence over legacy status for transient retries. Confirmed context errors never switch hosts; usage limits do not trigger blind retries. Redacted diagnostics distinguish metadata_cache_hit, metadata_coalesced, run_parked, run_resumed and permission_result_delivered. A cache hit alone does not imply run reuse.

Pi may request another tool before it retrieves the previous result. Each permission still requires its own client result. The bridge keeps up to 16 pending transcript indexes and request identifiers per run, handles interim text, and answers callbacks by exact name and arguments even in reverse order. Missing or ambiguous matches fail closed. The redacted permission_queued flag identifies this interleaving.

### Same-run tool result delivery

[Result delivery](../../integrations/cindy-remote/src/core/cindy-agent.js) follows Cindy v1 runClient.deliverReply and runHost's pending request map. After validating a Pi MCP result, reuse the exact prepared payload, peer, run and request ID on link loss or backpressure. The host consumes a pending request once and ignores an already resolved ID. Never repeat a permission grant, reupload a result, rerun a command or resend a model prompt. [Recovery](../../integrations/cindy-remote/src/recovery.js) bounds result retries separately from poll reads, honors cancellation and stops on authorization errors and ambiguous timeouts. [Tests](../../integrations/cindy-remote/test/continue-run.test.mjs) cover failures before and after receipt, large payloads, interrupted reconnects and exhaustion.

### Selecting a larger Pi input window

The base route keeps the supplier default. Eligible Pi models with an explicit larger contextWindowMax and no override get additional requested-budget routes. For 272000 and 872000 the desktop expansion rules produce -ctx-436000 and -ctx-872000. These suffixes are gateway selectors only. They never change the native model, effort or output limit. Longer windows may cost more.

On each new long-window run the plugin passes contextWindowBudget in open.options, then calls getContextUsage before send. If maxTokens is missing or too small, the plugin refuses inference with context_budget_unavailable (HTTP 422). The directory is a list of requestable budgets, not evidence of supplier acceptance. Continuations are scoped to the selected tier. No additional probe runs for the default route.

Open, send and reply JSON above 64 KiB is gzip-compressed and uploaded in acknowledged chunks before dispatch, independent of model context compaction.


Send a stable X-Magpie-Session and the full conversational history. The backend checks the exact history prefix, account, subagent, share, route, settings and tools. It claims each completed handle once and opens with resumeSessionId, verifying the returned identity before sending only the new user turn. Provider history stays on its original machine. A rejected restore before dispatch can rebuild on an authorized group member using the effective history in the current client request; ambiguous sends are never replayed. Pending tools still use the separate single-use reply mechanism. When Pi compacts or forks, the new client history wins.

For ordinary completed turns the in-memory map keeps up to 64 bindings for 30 minutes. It holds identifiers, a history fingerprint, usage metadata and an expiration time. Native restores and parked replies skip full-history preflight. Fresh Astra rebuilds still use the selected context limit. See `session_scoped`, `history_cached`, `history_resumed` and `history_fallback` in diagnostics.

Rebuild renders normalized chat records as JSON metadata and verbatim text with a collision-checked separator. Preserve complete tool pairs and Pi summaries. For a fresh Pi history, [preflight](../../integrations/cindy-remote/src/rebuild.js) counts the rendered prompt, instructions and declared tool schemas with o200k_base. It admits fewer than 90% of the selected window, leaving at least 10% for supplier overhead and generation. At 272,000 tokens the first rejected estimate is 244,800. When reversible packing is insufficient, the adapter checks eligibility for bounded branch summarization. If no safe plan fits, a local HTTP 400 with context_length_exceeded lets Pi use its own compaction policy. A generic remote model failure remains ambiguous. No tool or model action is repeated by this check.

A cancelled compacted tool continuation can publish a single-use reference only after a successful reply, a later foreground tool_result, and successful close of the same native run. The [checkpoint store](../../integrations/cindy-remote/src/compact-checkpoints.js) keeps the original tool claim spent. Partial text, pending permissions, an uncertain result or a failed close cannot establish this reference. Only the next user turn with the exact authenticated prefix can claim it. Before sending that one prompt the adapter verifies the same handle, window and a positive in-window context reading. An unverified fallback is subject to fresh preflight.

Remote Pi reports cindy_context in the last JSON/SSE frame. Foreground compact_boundary advances a native-history epoch, preserved across tool handoffs and verified restores. Authoritative status can lower the context watermark; a later foreground inference supersedes it. Background summary receipts never replace foreground usage. Native handles contain no summary text. Native restores and parked replies bypass fresh admission. Successful replies still report a separate branch estimate for the Pi UI, independent of usage or cost. /magpie usage distinguishes remote boundaries from local compactions.

### Pi branch navigation

For a Pi rebuild at or above the safe input threshold with tool history, [branch rendering](../../integrations/cindy-remote/src/branch-history.js) can represent an exact repeated tool block once with numbered references inside the current request. Original IDs stay with the calls and result numbers support out-of-order replies. The marker is absent from the original history. Only the outgoing prompt changes after a second [token count](../../integrations/cindy-remote/src/rebuild.js) confirms it fits. Canonical history remains authoritative for session matching and tool replies. No sibling, remote checkpoint or larger tier is substituted. [Round-trip tests](../../integrations/cindy-remote/test/tree-rebuild.test.mjs) decode the result and [session tests](../../integrations/cindy-remote/test/native-session.test.mjs) verify single dispatch and subsequent native resume.

### Pi checkpoint generation

The standalone Pi summarizer sends one serialized conversation with no structured tool records. At the same 90% threshold, [rebuild](../../integrations/cindy-remote/src/rebuild.js) also checks the initial, update and unfinished-turn forms recognized by [summary policy](../../integrations/cindy-remote/src/summary.js). The exact Pi Magpie text-only suffix is allowed and counted with the summary system instructions. Arbitrary suffixes remain ordinary input. Only the transcript region can use shorter tool labels and exact references to tool output. The previous checkpoint and instruction suffix remain byte-for-byte intact. For recognized Pi inputs still over budget, [segmented compaction](../../integrations/cindy-remote/src/summary-parts.js) processes up to eight chronological parts in separate tools-disabled runs. Each includes the prior rolling checkpoint, original instruction suffix and full system prompt. The bridge rechecks access and counts each candidate with output headroom. Invalid envelopes, excessive part counts and oversized checkpoints stop before the affected send. Cancellation or failure never replays a chain. Only the final checkpoint and last foreground receipt reach Pi. See [segment tests](../../integrations/cindy-remote/test/native-session.test.mjs). A summary never claims the foreground handle or inherits branch continuation instructions.

[Summary policy](../../integrations/cindy-remote/src/summary.js) scopes the [optional summary settings](../../integrations/cindy-remote/README.md#pi-summary-settings) to Pi's exact standalone summarization request. It lowers effort only within the advertised choices, assigns a smaller output target to split-turn prefixes, and keeps both requests separate from resumable foreground history. The complete response and actual usage survive even when the model exceeds its target. A remote context watermark cannot replace Pi's local checkpoint. [Summary tests](../../integrations/cindy-remote/test/summary.test.mjs) cover routing, configuration, normal turns, measurement, JSON and SSE.

### Streaming read cadence

The [remote event reader](../../integrations/cindy-remote/src/core/cindy-agent.js) can coalesce sustained tool-free text across passive handle snapshots. Stop, switch and callback frames take priority. The scheduler only waits after delivering complete text, honors cancellation and never advances the read cursor on a timer. [Poll tests](../../integrations/cindy-remote/test/poll-resume.test.mjs) cover interleaving, partial frames, tool callbacks, cancellation and same-run recovery. See [polling diagnostics](../../integrations/cindy-remote/README.md#polling-diagnostics) for the bounded counters.

## Detecting failed streams

[Chat](../../integrations/cindy-remote/src/chat.js) marks the opening of a successful SSE response separately from its terminal outcome. [Diagnostics](../../integrations/cindy-remote/src/diagnostics.js) record one stream outcome, including cancellation. A late error still ends the stream without a success frame or replay. The [offline health command](../../integrations/cindy-remote/scripts/stream-health.mjs) counts usage rows in a half-open time interval, matching the response ID to the final diagnostic. A gateway error or failure diagnostic wins over HTTP 200. A clean 200 without terminal evidence remains unconfirmed. Only aggregate counts and known reasons leave the reader. See [health tests](../../integrations/cindy-remote/test/stream-health.test.mjs).

## Request deadlines and cancellation

The [request clock](../../integrations/cindy-remote/src/turn-deadline.js) starts
before validation. Provider listing also bounds backend creation and discovery.
One request may join a shared load, leave independently, and release the
discovery lease when the last waiter leaves. A late connection is closed.
Cancellation during a remote RPC releases its open slot and requests a scoped
abort and close. A close has up to 750 ms after cancellation to acknowledge a
checkpoint. A missing close receipt never authorizes replay. The HTTP iterator
allows up to one second of cooperative cleanup.

The first visible text or validated client tool call ends the initial 150 s
budget. A retry does not renew it. Internal Pi summary runs can renew it only
after a complete nonempty checkpoint. Status, hidden thinking, whitespace and
headers do not qualify. An expired request before chat execution returns 504.
A started turn uses 409 or a terminal stream error if headers were sent.
Diagnostics distinguish client cancellation from deadline expiry and record
the budget, stage totals and timer lag without payloads. These limits depend
on local scheduling. A suspended event loop cannot execute a timer until it
runs again. See [deadline tests](../../integrations/cindy-remote/test/turn-deadline.test.mjs).

## Share authorization and interrupted tool recovery in 0.1.46

[Share access](../../integrations/cindy-remote/src/share-access.js) preserves a numeric upstream status and a fixed failure category. Only an authenticated GET of the same-region received-share list can retry. It makes at most three reads, with waits of one and three seconds under the existing deadline. A longer Retry-After takes precedence up to five seconds. Longer waits end the attempt. Connection loss, timeout, backpressure and HTTP 408, 429, 500, 502, 503 or 504 qualify. Account changes, access denial, credential exchange and cross-region POSTs never take this path. Each read rechecks current authority. Exhaustion stops outer recovery. The enclosing authorization failure does not claim a parked tool or send its result.

The [backend](../../integrations/cindy-remote/src/backend.js) matches a single completed call immediately before trailing user messages. The digest covers the selected branch up to the call, its ID, arguments, assistant text, session, subagent, model, tools, instructions and share. Only a previously compacted native run can supply a pending tool checkpoint. A completed cancellation receipt has priority. A single-use claim precedes closing the original run. The old run must acknowledge close, and the restored handle, window and available input budget must be verified before sending the pending results and all following user messages in order. No permission or RPC reply is synthesized. A missing or mismatched binding cannot substitute another branch. The disk guard uses a one-byte marker for a follow-up claim and stores no user data.

[Branch summarization](../../integrations/cindy-remote/src/branch-summary.js) runs on a fresh scoped Pi text rebuild after exact packing fails or on a verified high-pressure tool handoff. Each complete tool exchange stays together. The last exchange and all following user turns remain verbatim. For an ordinary follow-up, the previous turn remains verbatim. A trailing tool without a new user turn also retains the last user instruction. Images, oversized indivisible records and histories needing more than eight summaries fall back to the client's compaction flow. Each hidden call uses a fresh task, no tools, only quoted history and the preceding checkpoint. Each subsequent call rechecks the share. Check the actual token count again before every send, including the visible final reply. Failed or cancelled chains never restart automatically. Only the final run supplies visible usage and session history. The separate branch_summary_sends counter describes additional model calls and is independent of replay counts.

The [health reader](../../integrations/cindy-remote/scripts/stream-health.mjs) groups authorization retries, pending results, restored follow-ups, failed holds and segmented branches by diagnostic start, including a 409 without a response ID. It emits only counts. See [share access tests](../../integrations/cindy-remote/test/share-access.test.mjs), [checkpoint tests](../../integrations/cindy-remote/test/compact-checkpoint.test.mjs) and the [516-message regression](../../integrations/cindy-remote/test/rebuild.test.mjs).

## Authorization time budget

The 20-second authorization clock also covers account checks and backoff.
Each same-region share listing GET, including its response body, has five
seconds. Up to three reads plus the normal one- and three-second waits
need 19 seconds. The outer deadline always wins. A slow credential lookup
or a longer Retry-After can leave fewer attempts. No write or model send
is retried by this policy. Windows helpers and encrypted file reads yield
to the plugin event loop. The bridge rechecks the active account even on
cache hits. Diagnostics separate credential, refresh, list and backoff
time and retain the active step on expiry. See the [budget tests](../../integrations/cindy-remote/test/access-budget.test.mjs).

## Pi tool attachment provenance

[Pi Magpie](../../integrations/pi-magpie/src/tool-images.js) checks the
original tool results against Pi Chat Completions' generated image envelope.
It preserves each call ID across all turns, including parallel tool groups.
Duplicate IDs, different bytes and unrecognized layouts keep the original
messages. The gateway never infers ownership from a user-supplied label.
See the [Pi adapter tests](../../integrations/pi-magpie/test/tool-images.test.mjs).

## Retiring a replaced tool run

For transports without an exclusive guest task, a fresh Pi branch with
a completed tool and a following user message can supersede one parked run.
For a direct guest, see [Pi guest follow-ups](#pi-guest-follow-ups-in-0159).

The [continuation store](../../integrations/cindy-remote/src/continuations.js)
matches the scoped call and prefix digest and checks the original entry
again at completion. A successful final reply or a newly parked tool
releases the old heartbeat and reload hold and closes its run. A failed,
cancelled, unscoped or edited branch cannot retire a run. A checkpoint
claim retains its existing close protocol. Diagnostics use
superseded_run_released on the successor and superseded on long holds.

## Large payloads

[Indexed uploads](../../integrations/cindy-remote/src/chunk-upload.js)
start with two in flight. Leases share at most four per client and peer.
A receipt slower than ten seconds halves the window. The preferred size
is 64 KiB, or 80 KiB above 256 KiB compressed, subject to the advertised
limit and 128-part ceiling. The first failure or cancellation stops new
chunks. Outstanding calls drain before returning. Only a fully acknowledged
payload can be referenced by open, send or reply. Use upload_wall_ms for
elapsed upload time since concurrent RPC durations overlap.

## Slow polls and scheduling in 0.1.47

[Runtime sampling](../../integrations/cindy-remote/src/runtime-timing.js)
uses a monotonic one-second timer for each active gateway turn. It stops
at completion, failure or cancellation. The terminal row records the
largest delay beyond the scheduled tick as `loop_lag_ms`. At poll return
and at termination the sampler checks the pending tick too. A promise can
resolve before an overdue timer gets CPU time.

`slow_polls` counts polls lasting at least 15 seconds. `poll_max_lag_ms`
and `poll_max_cpu_ms` cover the longest poll. `host_cpu_ms` and
`host_rss_peak_mib` describe the plugin process during the request, including
other work. RSS is a sampled peak. Unsupported counters are omitted.
The measurements do not change timeouts or trigger retries.

The [stream health report](../../integrations/cindy-remote/scripts/stream-health.mjs)
counts one instrumented terminal per diagnostic ID in the request-start
window, including failures lacking a usage response ID. The runtime count
can therefore differ from the usage total. A delay of one second or more
counts toward loop_delayed or delayed_deadlines. slow_poll_with_lag counts
requests whose longest slow poll overlapped such a timer delay. This
overlap warrants checking local scheduling before assigning a cause.
See the [clock and RPC tests](../../integrations/cindy-remote/test/runtime-timing.test.mjs).

## Restoring an interrupted tool in 0.1.48

A replacement host [reserves the checkpoint](../../integrations/cindy-remote/src/compact-checkpoints.js)
before closing the parked run. Its exclusive receipt blocks competing
hosts. A startup timeout can return the original encrypted record with
its original expiry only if both closes were acknowledged and no send
began. Publication never overwrites a newer record. A new request still
checks authorization, the exact branch, native session and context.
A live tool reply remains single use.

Dispatch seals the reservation before transport. Acknowledgement marks it
consumed. Cancellation, lost close receipts and uncertain sends never
release it. See the [interruption tests](../../integrations/cindy-remote/test/compact-checkpoint.test.mjs).

## Waiting for Pi to start

After a successful open, the first Pi startup can time out independently
of the first-content clock. [Recovery](../../integrations/cindy-remote/src/recovery.js)
allows one start_retry only before dispatch and after an acknowledged
close. A new run uses the same authorized task, peer and native binding.
It rechecks share access, capabilities and the connection after backoff.
Only the original request owns the reservation during that interval.

The [turn deadline](../../integrations/cindy-remote/src/turn-deadline.js)
still covers both attempts and their wait. A client abort, lost close
receipt, exhausted attempt budget or prior model send excludes this retry.
See the [startup guard tests](../../integrations/cindy-remote/test/open-recovery.test.mjs).

## Duplicate checkpoint responses

A second claim returns HTTP 422 with code and reason checkpoint_duplicate,
retryable false and X-Should-Retry set to false. Keep the tool output,
check the original turn, then send a new instruction after the original
turn ends. A claim alone cannot prove whether another host sent its
reply. Do not delete receipts or repeat the tool. A startup timeout
that returned the checkpoint says so separately. An ordinary closed
session retains its existing HTTP 409 response.

## Reading the 0.1.48 health report

[stream-health.mjs](../../integrations/cindy-remote/scripts/stream-health.mjs)
reports a single request per diagnostic ID within the start window.
The startup section separates scheduled and started retries from completed
recoveries, lost terminal events and missing cleanup confirmations.
The checkpoints section counts claims, dispatches, acknowledgments,
releases and duplicate attempts. A dispatch without a consumption receipt
is uncertain. No retry policy relies on these retrospective counters.

Host events use their own observation time. Compare read delays, host
launches, Windows CPU activity and slow scheduler samples with turn-level
deadline and loop lag. Activity from concurrent work is included.
See [host measurements](provider-plugins.md#measuring-plugin-host-transitions)
and the [offline timing tests](../../integrations/cindy-remote/test/runtime-timing.test.mjs).

## Cumulative segment recovery

The [checkpoint store](../../integrations/cindy-remote/src/compact-checkpoints.js)
can resume a scoped text branch or standalone Pi compaction at its last
complete hidden segment. Each encrypted record binds the account directory,
session and subagent, peer, model, window, thinking, instructions, tools,
plan length and exact input. Visible replies are never cached. Standalone
summaries stay separate from foreground native sessions.

Records expire after two hours. The segment pool has its own 64-entry
pruning budget and a 256 KiB limit per record. A corrupt or missing record
falls back to an earlier valid checkpoint or fresh planning. Revocation
clears the cache. A hit still requires live authorization and a fresh size
check before sending. Diagnostics report only the count in segments_reused.

## Verifying a lost Pi open acknowledgement

For an initial unsent Pi open, a timeout or lost connection can leave a
live run. The [remote core](../../integrations/cindy-remote/src/core/cindy-agent.js)
reconnects the same peer and polls the original run from zero within five
seconds. A live batch enters the ordinary parser once, including handle
and context checks. Only a matching empty missing receipt and confirmed
close permit a new open after backoff and fresh authorization. Unknown
status, failed cleanup and cancellation stop recovery. The parent
first-content deadline covers the probe and retry. The open_run_state
diagnostic is live, missing or unknown.

## Startup after compaction

A segmented request shares one startup retry across hidden calls and the
visible run. [Recovery](../../integrations/cindy-remote/src/recovery.js)
keeps the prepared input and task in the running loop. After a verified
unsent open or startup failure and an acknowledged close, it waits, checks
live share access, model, window, thinking and peer readiness, then opens
a fresh run for that part only. The first-content clock still runs. A send,
failed cleanup, cancellation or changed route stops this recovery.

The branch_summary_sends and summary_hidden_sends counters describe private
work. The foreground send count excludes it. The [fault tests](../../integrations/cindy-remote/test/native-session.test.mjs)
check both JSON and streaming responses and each segment on the wire.

## Warming a new plugin host

The first authorized discovery or lease [warms the account relay](../../integrations/cindy-remote/src/core/cindy-shares.js).
Concurrent callers share the online wait and each peer handshake. Their
cancellation signals stay independent. A failed warmup is forgotten,
and each lease checks the peer again before use.

On a new backend the [Pi open queue](../../integrations/cindy-remote/src/open-gate.js)
admits one real open per host until the first acknowledgement. A failure
hands that slot to one waiter under the existing cooldown rules. Success
restores the supplier-limited concurrency. The most recent 128 warmed host
identifiers stay in memory. The open_warmup flag identifies cold opens.
No speculative model call, new credential or background timer is required.

### Offline restart regression

Run `node --test test/segmented-restart.test.mjs` from integrations/cindy-remote.
The [three-process fixture](../../integrations/cindy-remote/test/segmented-restart.test.mjs)
constructs a 396,703-token branch for a 272,000-token model. The first host
exits after segment one. The second completes the remaining two segments
and loses the close receipt during foreground startup. The third verifies
a missing run, reopens and sends the foreground input once. The fixture
decodes uploaded payloads and checks the original correction, checkpoint
sequence, redaction and SSE completion.

## Waiting for visible output after a Pi tool result

The [turn clock](../../integrations/cindy-remote/src/turn-deadline.js)
starts a separate 150-second first-output budget once, when the actual
MCP result or a claimed checkpoint send receives its transport receipt.
The receipt confirms the RPC returned. It cannot prove that inference
completed. An approval alone, a negative receipt and additional replies
do not renew the budget. Visible output and client cancellation still win.

The [run reader](../../integrations/cindy-remote/src/core/cindy-agent.js)
observes only subsequent polls on that run. tool_running reflects a
boolean turnRunning snapshot. tool_progress_events counts foreground
thinking deltas and compaction boundaries. Poll traffic alone counts as
neither. tool_wait_ms measures time from the acknowledgement. Diagnostic
records contain no thinking text, tool content or raw state.

In 0.1.53 the first foreground auto or manual compact_boundary with
positive integer counts and a real reduction starts a fresh 150-second
idle window. A nonblank thinking delta renews it while a running snapshot
on the same turn is at most ten seconds old. Background and child events,
full snapshots, duplicate boundaries, passive state, retry backoff, a
changed or stopped turn and frames arriving at expiry cannot renew it.
The reader checks expiry before admitting a frame. It uses one cursor.

The tool_total foreground limit starts at HTTP admission, covers
authorization, startup and retries, and defaults to 360 seconds. An
explicit private summary batch accounts for its own elapsed time. Once
that batch finishes, the foreground retains only its unused balance.
tool_first_content indicates an idle timeout.
tool_renewals, tool_idle_ms, tool_after_compact_ms, tool_extension_ms
and tool_total_budget_ms describe the timing without exposing event text.
Visible content releases both guards. Client cancellation remains immediate.

On a timeout after a confirmed tool delivery, the
[chat adapter](../../integrations/cindy-remote/src/chat.js) returns
HTTP 422 with x-should-retry set to false, retryable=false and
tool_reply_incomplete. An already open stream keeps the same terminal
error type. Pi also scans error text, so timeout details stay in the
server record under the matching diagnostic ID. The original response
still applies before delivery. A second checkpoint claim remains blocked.

## Early compaction at a Pi tool boundary

The [handoff check](../../integrations/cindy-remote/src/rebuild.js)
retains measured foreground usage and its window. On an exact single
text result, 0.1.53 adds the result token count to that measurement and
any acknowledged results since it. A fresh usage report, a verified
native restore or a compaction boundary replaces the old anchor. An
unmeasured boundary clears it. The 90% check excludes standalone local
history estimates, mismatched windows, unscoped branches, images and
pending groups. Only a measured handoff can authorize early compaction
before the first native boundary. No uncompacted completed session is
published. A first tool without a resumable handle still spends its call
fingerprint before delivery.

For a 272,000 window, 244,168 measured tokens plus 1,031 new result
tokens reach 245,199, above 244,800. Inspect tool_base_tokens,
tool_prior_result_tokens, tool_result_tokens and tool_projected_tokens.
The projection does not change measured usage or billing.

For an exact result at the branch tip, plan the split before giving up
a live continuation. Preserve the last instruction, call and full tool
result. If a split fits, claim the exact branch, verify closure of its
old writer and recheck authorization before summarizing earlier records.
Only the final send can consume the reservation. Each hidden summary
is an additional model call. Diagnostics include tool_pressure_tokens
and branch_summary_sends. A verified unsent foreground startup timeout
can release the reservation so a replacement can reuse saved summaries.
A missing close receipt or dispatched send keeps it spent.

## Reproducing a post-tool stall offline

After 120 seconds without foreground progress, a fresh running state on
the same turn permits one read-only getContextUsage call on the same
run. Its response must match the call ID and window. The existing reader
keeps its cursor and neither the probe nor a lower count earns time.
Only an explicit foreground boundary confirms compaction. Diagnostics
distinguish tool_probe_status, tool_context_decreased, tool_compacted
and the cleanup receipt in tool_run_state.

After an acknowledged delivery times out and the writer confirms close,
a single-use sealed reference binds the precise client branch to any
completed summary. Only new user messages following that exact prefix
can use it. A tool-tip summary excludes the latest user goal, so its
row index is retained and the goal is prepended once to the verbatim
tail. This reference contains no tool output or resumable native ID.
The native recovery path takes priority after a measured compaction.
A live reply needs its foreground tool echo. A replacement host needs the
successful result for its own reserved send. Both must precede compaction.
Only a completely consumed batch, stable native handle and confirmed close
allow a single-use encrypted native reference. A new user instruction must
match the branch exactly. The same peer must report the selected window,
usage at least the measured post-compaction count and below the old count,
and enough room for the new suffix under the safety threshold. A rejected
handle falls back to the usual checked rebuild after safe cleanup. Logs
carry tool_compact_saved and tool_compact_restored. Neither path releases
the spent tool claim.

The [integration suite](../../integrations/cindy-remote/test/compact-checkpoint.test.mjs)
uses a synthetic 4,898-token result after 241,680 measured tokens, a
native compaction at 146.315 seconds and foreground thinking past the
former 170-second cutoff. It covers JSON and streaming, idle and total
expiry, host replacement and rejection of stale or incomplete evidence.

The [four-process test](../../integrations/cindy-remote/test/tool-pressure-restart.test.mjs)
builds 635 synthetic messages and a 351,913-token rendered prompt.
One process parks a tool at 247,212 measured tokens on a 272,000
window and exits. A second verifies the compressed payloads, sends
one summary and one foreground result, then receives 77 state polls
without useful progress. A third process checks that the spent claim
cannot start a new run. A fourth sends a fresh instruction and verifies
that the saved summary is reused exactly once. The [clock integration cases](../../integrations/cindy-remote/test/compact-checkpoint.test.mjs)
also test visible completion immediately before and at the hard limit.

## Pi notification batches and private summaries in 0.1.51

[Completed histories](../../integrations/cindy-remote/src/session-history.js)
and encrypted completed checkpoints match the prefix before the contiguous
suffix of user messages. The adapter sends the suffix once in order with
its corresponding attachments. For multiple messages it verifies the
native session identity, window, measured occupancy and space for the
whole suffix below the 90% admission boundary. The pending tool protocol
still owns the interval spanning an assistant tool call and its results.

The [summary reader](../../integrations/cindy-remote/src/summary-parts.js)
starts an independent clock on a hidden send acknowledgement. Foreground
thinking deltas and newly appended nonblank text renew a 150-second idle
budget. A 360-second cap applies even while output grows. No hidden text
reaches the visible stream. The original startup clocks still guard opens.
A validated checkpoint starts the next first-content budget.

A segment taking at least 100 seconds can split the next unsent segment
if it occupies at least half its input budget and both resulting groups
contain at least a quarter of the segment. The [planner](../../integrations/cindy-remote/src/segment-plan.js)
uses existing group boundaries and a maximum of eight segments. The
encrypted cumulative checkpoint holds the split positions for recovery
on another host. A separate key namespace keeps adaptive boundaries
distinct from the original fixed layout.

Each scoped hidden send acquires an exclusive marker before dispatch,
then checks for a competing completed checkpoint under that claim.
The marker stores only a random owner token and expires after two hours.
A timeout after dispatch keeps the claim even when cleanup succeeds.
A confirmed close establishes that the run stopped. If the close receipt
is lost, a bounded read of the same run and cursor checks its state.
None of these outcomes authorizes another automatic send. A duplicate
or unconfirmed summary returns HTTP 422 with retryable=false and
x-should-retry=false. Unscoped standalone compaction cannot share
a cross-request checkpoint or claim. See the [adapter guide](../../integrations/cindy-remote/README.md)
for the health report and operator response.

Run `node --test test/long-summary-recovery.test.mjs test/summary-recovery.test.mjs test/native-session.test.mjs`
in `integrations/cindy-remote`. The offline fixture uses 920 synthetic
messages, 810,494 rendered tokens and a 272,000-token window. It checks
a stalled fourth segment across three retries, genuine output over
180 seconds, a later batch of four notifications and restart after a split.

## Quota rejection after a Pi resume in 0.1.52

[The protocol reader](../../integrations/cindy-remote/src/core/cindy-agent.js)
requires a terminal foreground usageLimit event, a matching send result,
a current authenticated group offer and a confirmed close. Output, tool
activity, consumed tool claims, ambiguous frames and cancellation prevent
another send. [Recovery](../../integrations/cindy-remote/src/recovery.js)
retains the issuing task across authorized members. Each run gets its own
identifier. A private segment has a separate task and cannot inherit the
foreground credential. Startup retries share the four-attempt budget.
A terminal quota failure returns usage_limit with automatic retry disabled.

[The backend](../../integrations/cindy-remote/src/backend.js) refreshes
authorization and the catalog, verifies the share, model, window and effort,
and rebuilds the branch without claiming another member's native handle.
The completed binding may reference an encrypted cumulative summary.
[Restoration](../../integrations/cindy-remote/src/branch-summary.js)
verifies the exact prefix, segment count and available window before
appending the verbatim tail. A missing or incompatible checkpoint falls
back to ordinary budget checks. The ready prompt lives only for this request.

[Native session tests](../../integrations/cindy-remote/test/native-session.test.mjs)
exercise the retry limits and unsafe outcomes. [Long branch tests](../../integrations/cindy-remote/test/long-summary-recovery.test.mjs)
cover a host restart and consecutive switches after compaction.
[Tool tests](../../integrations/cindy-remote/test/compact-checkpoint.test.mjs)
check that a result stays spent after a quota rejection.

## Pi tool discovery and long history recovery in 0.1.54

After a scoped tool_search call, the [backend](../../integrations/cindy-remote/src/backend.js)
can match a strictly larger tool catalog. The [checkpoint store](../../integrations/cindy-remote/src/compact-checkpoints.js)
keeps ordered digests of the original definitions in a separate encrypted
index. It is scoped to the original session, peer, model, window, thinking,
instructions, prefix and call. Entries expire after two hours and the disk
pool retains at most 64 catalogs after pruning. A missing index, changed
definition or removed tool provides no alternative match. The original
call fingerprint and single-use receipt still authorize delivery. A later
call uses the current catalog. Added schemas count toward projected input.
Only the number of additions appears in tool_catalog_added.

The [request clock](../../integrations/cindy-remote/src/turn-deadline.js)
separates one private batch from foreground tool time. Acknowledged parts
retain the 150-second idle and 360-second individual limits. At the start
and after each validated checkpoint, the batch allows the larger of one
full part or the remaining count times the greater of 150 seconds and
1.5 times the slowest completed part. Setup adds 30 seconds by default.
The whole batch ends within 20 minutes of its start. A split updates the
remaining count. Polls and retries cannot replenish this budget. Diagnostics
expose summary_batch_ms, summary_batch_budget_ms and the summary_batch
deadline. A private send still needs a verified terminal event.

For an append-only suffix the backend checks exact earlier inputs, looking
back up to eight trailing user records and also checking the tool-result
boundary before the suffix. A matching [tool-tip plan](../../integrations/cindy-remote/src/branch-summary.js)
keeps the original goal, call and result and renders all new instructions
in order. The original segment scope owns the saved layout and every
pending claim. Missing or corrupted checkpoints do not authorize a send
over an unresolved claim. Explicit Pi compaction has its own exact input.
summary_appended records the suffix length.

Offline coverage is in [tool handoffs](../../integrations/cindy-remote/test/compact-checkpoint.test.mjs),
[private summaries](../../integrations/cindy-remote/test/long-summary-recovery.test.mjs)
and [deadline tests](../../integrations/cindy-remote/test/turn-deadline.test.mjs).
The fixtures exercise a 25-to-33 tool expansion, a 1,079-message branch,
an active fourth segment past 360 seconds, new instructions after restart,
and the single-use guard on an interrupted first or fourth send.

## Provider-share guest execution in 0.1.55

[The guest router](../../integrations/cindy-remote/src/guest-execution.js) follows Cindy's
[remote-agent messages](https://github.com/makecindy/cindy/blob/fd153396130991a7311ef9a93dcfde0b21a767a7/packages/device-link/src/remoteAgent.ts)
and [guest controller](https://github.com/makecindy/cindy/blob/fd153396130991a7311ef9a93dcfde0b21a767a7/apps/desktop/src/main/remote-agent/controller/service.ts).
Use the SDK's `providerShareHostPeer` for both owner and executor. It handles the
reserved member slot and padding. The provider catalog remains on its discovery
channel. All task messages use `maker:remote-agent:v1`. [Agent-Net](../../integrations/cindy-remote/src/agent-net.js)
is required for catalog and task RPCs. The DeviceLinkClient codec can use
native sessions or frames on the authenticated Agent-Net socket.

1. The device handoff adopts the existing Magpie ID under the current OS user
   on first start. New installations publish one complete identity by atomic
   link. Corrupt files stop handoff. The device ID is independent of the active
   share, plugin version and Pi fallback package.
2. A caller session and subagent map to a stable, installation- and share-scoped
   UUID. A native or parked task retains its original UUID. Requests without a
   session header and hidden summary tasks get separate task IDs. Never derive
   affinity from a prompt. Each new run allocates on the owner, refreshes the
   proposed peer, then checks its capabilities before any upload or open.
   Subsequent tool replies, hold polls, reconnects and closes use the same
   peer. A sealed checkpoint may carry an executor preference, never a grant.
3. Each allocation and renewal requires `linkedShareExecutor: true` in both
   directions. Retry an empty initial assignment twice with jitter (1s, 2s) on the same task and owner. No grant means no open. Reject an unlinked executor, an unsupported
   operation or a peer lacking direct guest execution. Release any valid
   generation received before the rejection. The owner never relays an open.
   A checkpoint without a known executor cannot be closed by guessing a peer.
4. Grants expire by both monotonic and wall time, starting before allocation.
   Renewal uses the same task and preferred executor after two thirds of the
   lease or 20 minutes, whichever comes first. A changed target cannot replace
   a live writer. Running state changes and 30-second heartbeats carry the
   generation, with coalescing only on advertised batch support. Cleanup
   releases the current generation, including late grants after cancellation.
   A pending tool stays leased until claimed, retired or expired. A hard kill
   or network partition can require server-side lease expiry.

[Routing tests](../../integrations/cindy-remote/test/guest-execution.test.mjs)
cover expiry, late replies, renewal rotation, missing grants and identity races.
[Transport tests](../../integrations/cindy-remote/test/shared-connections.test.mjs)
exercise the Pi chat path with a simulated scoped peer and verify actual
operation destinations including uploads and cross-host cleanup.

### Linked Agent-Net routes

For a new membership only, a short-lived Device Link socket sends public keys
over `provider-share:agent-net-link:v1` and closes even on error. The pairing
client cannot be used for discovery, allocation, execution or recovery.
The answer must match the official Agent-Net
origin for the signed-in realm, the host and an account network. A stable
account signer and independent per-membership transport keys are protected by
Windows CurrentUser DPAPI under `agent-net-v1`. A cached route skips the legacy
WebSocket. A new socket must still obtain a valid signed delegation. Only the
Cindy auth origin receives the bearer token when issuing a network identity card.
The existing share list remains authoritative for membership and model access.

Use the upstream session router on the authorized Agent-Net socket. Negotiate
native sessions for delegated peers, retaining framed RPC on that socket for
older hosts. The per-host `catalog_route` event records the first successful
provider list and changes between `agent_net_session` and `agent_net_frame`.
These events do not count as task executions.

Before contacting an assigned executor, check the signed directory and refresh
it if the owner just added that executor. All operations, including reconnects,
tool continuations, renewals and releases, keep the authorized transport.
A failed owner handshake propagates to the caller. An unsupported share or
executor returns `agent_net_required` without automatic replay. The booleans
`guest_agent_net` and `guest_direct` describe the execution route. Agent-Net
may use a direct network path or its own relay.

[Offline tests](../../integrations/cindy-remote/test/agent-net.test.mjs) connect
a guest, group owner and executor with the official socket and prebuilt WASM
core. An in-memory uplink replaces the external network. The executor is
published after allocation. These tests exercise control and execution RPCs,
encrypted storage, cooldowns, shutdown and refusal to downgrade after denial.

### Agent-Net recovery in 0.1.56

A failed RPC with `ACCESS_REVOKED` is a terminal authorization error. Do not
replay it. A 400 or 403 from the delegation endpoint stops the client and
blocks fresh attempts for five minutes. Network timeouts alone never
authorize a pairing. A new checkout may replace an idle socket after three
connection failures or two failed owner handshakes. Active and parked runs
keep their original transport. Two consecutive missing delegation responses
(404), or three host-unavailable results, permit a new public-key exchange
when the membership is active and its owner is online. Reuse the device,
membership seed and business identity. Check origin, realm and host before
updating the protected route. Limit this exchange to once every five minutes.
Only pairing uses the association channel. There is no legacy execution path.

The plugin coalesces catalog refreshes per backend. Connection failures
back off for 5, 10, 30, 60 and then 120 seconds. A successful refresh clears
the delay. Discovery failures before dispatch are terminal for the HTTP
request, so a gateway retry cannot multiply the wait. The next request
after cooldown can try again. Use the sanitized agent_net_connection events
for the failing stage, protocol code and optional status. These events do
not establish that a model executed.

See [membership health](../../integrations/cindy-remote/src/agent-net-health.js),
[route selection](../../integrations/cindy-remote/src/agent-net.js) and
[catalog tests](../../integrations/cindy-remote/test/catalog-cache.test.mjs).

If a cold catalog has no models, normal Pi routing cannot reach the plugin.
The gateway's [plugin watch loop](../../internal/plugin/store.go) uses a
[scoped refresh](../../internal/plugin/cindy_catalog.go) for a signed-in,
empty Cindy fallback after an online wait or catalog transport failure.
It also handles an incomplete registration without an endpoint or SDK.
The first eligible watch tick is after 35 seconds. Subsequent retries double
up to five minutes. A new listing with models or a permanent authorization
error clears the retry state. It never opens a run.

### Multiple authorized Agent-Net directories and plugin engines (0.1.57)

[Directory discovery](../../integrations/cindy-remote/src/provider-directory.js)
uses the upstream membership reader for official networks and verified
account-network pins from linked shares when the server does not advertise
membership enumeration. Each received list must be fetched again for a new
run. A returned share never selects a server for identity cards. Conflicting
share IDs are quarantined. The [alias map](../../integrations/cindy-remote/src/catalog.js)
uses the same per-user protection as existing route records. Session and
metadata scopes include network and membership. At most four independent
group discoveries run concurrently. Failed sources cannot authorize new runs.

[Transport renewal](../../integrations/cindy-remote/src/agent-net-health.js)
rotates a verified delegation before expiry with a separate hard deadline.
Reject stale callbacks, honor server retry hints and isolate revoked
transports. [Task renewal](../../integrations/cindy-remote/src/guest-execution.js)
checks cancellation before queued writes, staggers batch-capable tasks,
and releases late grants by generation. Only linked memberships request
the linked executor flag. Native grants still need a verified scoped peer.

[Plugin-engine discovery](../../integrations/cindy-remote/src/plugin-engine.js)
uses the host-filtered plugin listing, engine availability, the exact provider
and the shared guest capability. Ordinary ACP tasks use a virtual workspace
on the authorized provider peer. An empty controller MCP server exposes no
executable tools or permissions. An application bridge requires affirmative
controller and engine support. Requests with tools on a text-only route
return HTTP 400. Diagnostics distinguish guest_acp and acp_text_only from
guest_agent_net. A subscription can be unavailable after discovery. Never
replay a failed request elsewhere. See [network regressions](../../integrations/cindy-remote/test/multi-network.test.mjs).

### Agent-Net admission and recovery (0.1.58)

[Guest routing](../../integrations/cindy-remote/src/guest-execution.js) distinguishes an
empty assignment from a missing capability. Only an explicit null gets the two
extra initial allocation calls. The task, executor preference and cancellation
scope stay fixed. Exhaustion reports `grant_unavailable`. Explicit denials stop immediately.

A temporary catalog disconnect or exhausted empty assignment before any
dispatch returns 503 with Retry-After. Pending tools, resumed runs and
summary work remain protected. Access revocation and explicit lack of
Agent-Net capability keep their non-retryable responses.

A task has one writer. During admission or teardown one independent caller
may wait up to two seconds for the reservation to clear. An active writer
(including a parked tool handoff) cannot be displaced by a competing open. A late cancelled grant
is released before ownership changes. Two empty renewal retries retain the
original executor and never move the expiry deadline without a new grant.

Only a structured busy or temporary startup refusal can use the single
startup retry after a confirmed close, before a start, tool action or send.
[Startup handling](../../integrations/cindy-remote/src/core/cindy-agent.js)
treats an opaque unavailable response as inconclusive. Subscription, policy
and limit failures stop the request without guessing from upstream text or
rebuilding a native session.

A rejection while acquiring a guest run cannot invalidate a saved session.
The [backend](../../integrations/cindy-remote/src/backend.js) keeps that failure
out of history reconstruction, so it cannot double the allocation budget.

### Pi guest follow-ups in 0.1.59

An inline image result with a matching call and prefix continues the parked
run by MCP reply. A different guest branch with the same call ID cannot evict
that run. A tool result followed by user rows is a different operation. Older
Pi clients can put images in those rows. [The backend](../../integrations/cindy-remote/src/backend.js)
preserves their roles, text and image order even when a caption looks like a
generated label. Only the Pi adapter has the original tool result to compare.

After a checkpoint miss, [guestFollowup](../../integrations/cindy-remote/src/continuations.js)
can supply a still-live native binding for the exact scoped call, prefix
and task. Before closing, the backend validates the remaining results and
spends the same exclusive receipt used by direct replies. Only the receipt
marker persists. A competing callback cannot send the same result again.
The gateway requires an acknowledged close, the original executor and
native session, and a verified context budget. It sends the outstanding
suffix once
and never falls back to replaying history after a failed live restore.
Diagnostics distinguish `followup_live_hit` from a persisted checkpoint hit.

[Guest admission](../../integrations/cindy-remote/src/guest-execution.js)
reports `guest_task_busy` or `guest_run_busy` for a writer conflict, with
the run ID collision taking precedence when both keys match.
[Open admission](../../integrations/cindy-remote/src/open-gate.js) reserves
`open_queue_full` for the per-peer waiting limit and reports `open_peer_limit`
for the peer table bound. These HTTP 409 responses disable automatic retry.
The [guest handoff tests](../../integrations/cindy-remote/test/shared-connections.test.mjs)
exercise both image layouts, cancellation, concurrent claims and restart.
