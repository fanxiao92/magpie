# Cindy Remote for Magpie

This fork adds a native provider plugin for existing, authorized Cindy provider shares. Magpie supplies its local gateway and protocol translators; the plugin supplies Cindy account renewal, share discovery and remote turns with client tool calls. It does not use the local Pi CLI or Pi SDK. The supplier's existing remote-agent protocol runs an isolated session with the engine that actually serves the selected model (Pi, Codex or Claude Code).

The verified `pi-remote-providers` 0.1.2 local package is an independent fallback. Installing this plugin does not change its files, configuration or model selection.

## Install and connect

For a Windows first-use wizard and native Magpie configuration page, run `Setup-Magpie.cmd` (or `./setup.ps1 -Magpie C:\path\to\magpie.exe`). Choose the current Windows user's existing Cindy login or API-only mode. API addresses and keys are entered in Magpie's native Providers page. `Start-Magpie.cmd` reopens the same gateway and configuration page. See [first use and safe distribution](SHARING.zh-CN.md). Defaults store private state outside the program directory in `~/.config/cindy-remote-gateway/magpie`; neither config nor credentials are distributed. New installations have no preselected owner or share region.

Windows and the Windows account that owns the current Cindy login are required for this first version. Install Node.js 22.19+ to install/test the package. Magpie runs the plugin on its own Bun runtime.

From this fork's root:

```powershell
npm ci --prefix integrations/cindy-remote --ignore-scripts
magpie plugin add ./integrations/cindy-remote
magpie plugin login cindy-remote
magpie serve
```

`plugin login` explicitly adopts Cindy's current account. It asks for no API key and submits no provider-share join request. Defaults use `%APPDATA%\CindyGlobal`; for another Cindy profile, set plugin package options before login:

```powershell
magpie plugin options ./integrations/cindy-remote '{"profile":"C:\\path\\to\\CindyGlobal","share":"yan","shareRegion":"cn"}'
```

`share` optionally selects an owner display name or a share ID. Leave it out to list all active shares in `shareRegion` (the source account's region by default). An explicit `sourceDeviceId` is also supported. Use the same plugin path as the installed entry when setting its options. After changing package options, sign in again if adopting another profile/account.

For a separate Magpie configuration, set an absolute `XDG_CONFIG_HOME` before **every** command; Magpie keeps its files in `<XDG_CONFIG_HOME>/magpie`. Set `MAGPIE_NO_ACCOUNTS=1` to disable discovery of other applications' subscription accounts. The development verification uses a separate configuration and `MAGPIE_ADDR=127.0.0.1:3426`, leaving the default gateway and all agent configs alone.

After installing and signing in under that configuration, `./integrations/cindy-remote/start.ps1 -Magpie <binary> -ConfigRoot <the-same-XDG_CONFIG_HOME>` starts a loopback gateway on port 3426. Its default configuration root is `~/.config/cindy-remote-gateway`; use the same root for installation and login. `-Web` starts the native configuration page as well, `-NoOpen` suppresses opening a browser, `-WebPort` selects its loopback port (default 3430), `-Port` changes the model gateway port, and `-BunPath` selects an existing Bun runtime. Scripts restore their environment when they end and support Windows PowerShell 5 and PowerShell 7.

## Connect a client

With that development gateway running, use:

```text
OpenAI base URL: http://127.0.0.1:3426/v1
API key: magpie (Magpie's default loopback gateway setting)
Model: choose the exact id returned by GET /v1/models
```

Model discovery merges all three engine directories that the supplier declares available. Matching routes are labeled [Pi] and [Codex], including Pi window tiers. Pi and Codex routes remain separately selectable even when their model names match. The engine segment identifies the supplier runtime, independent of the local client. Public model IDs use the owner's readable name and engine: `cindy-remote/yan/codex/gpt-6.1-sol` or `cindy-remote/yan/pi/gpt-6.2-sol`. The Pi-only `chatgpt/` namespace is retained internally in the supplier model ID. Names are normalized for path segments; multiple shared providers from one owner add the provider label, such as `yan/openai/codex/...`. Ambiguous names fail discovery and require selecting one share with the existing `share` option instead of silently choosing a supplier. Private share IDs remain the authorization and routing identity. Legacy GUID-based requests still match their exact authorized catalog row but are not listed; existing Pi sessions can refresh with `/magpie refresh` and select the readable name with `/model`. The supplier's projected directory controls visibility and authorization; the adapter does not discard an owner-visible model merely because its default visibility is false. Unknown limits use conservative fallbacks rather than hiding the model.

Display names include the supplier's name. Use Magpie's gateway access controls for a gateway shared beyond loopback; the Cindy token is never the client's API key. Local API connections such as Cindy's sub2api can separately be configured as ordinary Magpie API-key providers, keeping their native tools and capabilities; they do not need the remote adapter.

Magpie's Chat Completions, Responses and Anthropic Messages translators reach the same adapter. [Pi Magpie](../pi-magpie/README.md) supplies native Pi login, complete model discovery and Pi's local tool loop. After updating a running gateway, use `/magpie refresh` in Pi and select the yan model with `/model`. Pi must have its tools enabled (omit `--no-tools`); its own approval settings govern local execution.

OpenAI function tools are advertised to the isolated supplier as the application's `pi_client` MCP tools. When the supplier requests one, either through a scoped permission request or an MCP call, the adapter returns an ordinary `tool_calls` completion and may park a matching Pi run. The client executes the tool and sends the actual result in its next request. The gateway executes no file or shell operations itself and never grants general supplier access. Only tools declared in that request can be returned. Each response carries one tool action; the next request can produce another action or a final answer. Local paths retain the client's meaning.

## Authorization and state

- `plugin-auth.json` contains only a nonsecret adoption marker and the selected profile, source device ID and account key. No Cindy refresh/access token is copied into it or this package.
- The selected profile's `Local State` and `.enc` records are read through Windows DPAPI. Source refresh uses Cindy's device identity; rotated credentials are committed under Cindy's existing account-vault lock and commit rule. Access tokens renew five minutes before expiry.
- The first start adopts Magpie's existing `<Magpie config>/cindy-remote/cindy-remote-device.json`. On Windows the canonical identity is `%LOCALAPPDATA%\Magpie\cindy-remote\cindy-remote-device.json`, shared by all Magpie profiles for this Windows user. The fallback is `~/.magpie/cindy-remote/cindy-remote-device.json`. Keep this file when upgrading or moving a profile on the same computer. The independent Pi package and Cindy Desktop retain their own identities. Device handoff credentials stay in memory.
- Each request checks the source account and re-reads live share authorization before sending. Model and capability metadata are cached for at most 120 seconds. Logout/account changes stop reuse; sign in again to adopt an intended account. No automatic share application is sent.
- The native plugin runs once in Magpie's existing plugin host; it starts no second HTTP server. Its models use a nonresolving `.invalid` API URL because all requests are handled by its custom fetch. No request goes to that hostname.
- The source repository and plugin package exclude local configuration. `npm pack` runs a private-file guard in addition to its file allowlist; it fails if a selected file is `providers.json`, `plugin-auth.json`, `local.env`, `.enc` or another credential store. This is a distribution check, not network isolation: inference still sends the request and necessary credentials to the selected service. Do not distribute your entire runtime configuration directory or bypass the package guard.

## Current limits

### Context windows

The model directory publishes the supplier's explicit working window (`contextWindowOverride`) when present, otherwise its default (`contextWindow`). `contextWindowMax` describes route capacity; it does not prove that an isolated remote run uses that capacity. Pi Magpie preserves the published working window. Changing Pi's JSON or substituting the maximum in Magpie cannot enlarge the supplier's runtime.

For a larger window, the share owner must configure and enable that working window on the actual execution computers and publish it in the shared directory. With a provider group, check the members that may execute the route. Refresh Magpie's source directory, then run `/magpie refresh` in Pi and reselect the same model with `/model`. Confirm the effective remote window before sending a long conversation. A metadata-only probe of the current yan Pi GPT-6.3-Astra route on 2026-12-17 found a 272,000 default and an 872,000 declared maximum; requesting 872,000 at startup and through `setModel` still yielded `getContextUsage.maxTokens = rawMaxTokens = 272000`. That source needs configuration or protocol/runtime support before this adapter can truthfully advertise the larger window. No long-context inference was tested.

This remote-agent adapter supplies text, inline images on supported routes, client tools and the selected engine's declared thinking controls. Assistant prefills, legacy `functions`, forced/required `tool_choice` and structured-output requests are rejected before a model call. `tool_choice: none` hides tools. Tool-call IDs and matching results are checked before dispatch; missing, duplicate or orphan results fail rather than silently losing execution state. Thinking intensity and tool support are independent. The model's `reasoning` flag and variants describe effort control; the adapter does not currently forward the supplier's thinking/reasoning text. Multi-turn text and tool results are reconstructed as a transcript; the adapter reuses matching pending tool replies and restores completed Pi sessions when eligible. Sampling parameters and token caps are not forwarded by the current supplier Agent protocol. JSON and final SSE chunks expose the latest inference receipt (including cache reads in prompt tokens), not cumulative billing across internal calls. Pi retains its native compaction policy. Unknown usage is omitted by the plugin (Magpie may represent it as zero); zero is not a measured token count.

Thinking levels and their default come from the engine serving the model. A request's `reasoning_effort` is validated against that directory and forwarded as the remote session's `effort`, with thinking explicitly enabled. An omitted level uses the source's declared default. `none` is advertised and forwarded as `thinkingEnabled: false` only when the source explicitly allows disabling thinking and does not require it. The fresh authorized catalog is checked again before opening a remote run, so stale or unsupported choices fail instead of silently using another level. Pi exposes its native levels through `max`; a source's additional `ultra` level remains in Magpie's directory but is not aliased to Pi's `max`.

Each isolated run sends once. The adapter can open up to four fresh attempts under the bounded recovery policy below; it keeps the exact model, engine and thinking level. Magpie routing and client retry settings remain independent. Cancellation releases the remote run. Progress and final messages keep separate full-text snapshots and are joined with a blank line; a final snapshot for one message does not replace the entire turn. A continuation boundary is not a successful terminal completion. A changed prefix within one message ends the response with an error.

Pi can insert blank lines between text blocks when it sends a final snapshot. If these separators are the only difference, the bridge keeps the exact text already streamed. An explicit new delta after a completed anonymous Pi message starts another message. A conflicting replacement still fails without replay. Check completed actions before resuming an incomplete answer.

Opening an isolated engine allows 90 seconds and each transport long-poll allows 60 seconds, accommodating cold starts and another member of a supplier group. These are bounded waits, not retries; other protocol operations retain 30-second transport limits.

The source profile remains machine/user-bound Windows storage. Copying `.enc` files to another Windows account or computer is not a login method. A gateway can run without the Cindy desktop process once that profile's authorized login exists.

## Verify

Offline tests never read a real Cindy account or call a supplier:

```powershell
npm test --prefix integrations/cindy-remote
bun test integrations/cindy-remote/test/provider.test.mjs
node --expose-gc integrations/cindy-remote/test/context-soak.mjs
bun --expose-gc integrations/cindy-remote/test/context-soak.mjs
```

The optional context stress run uses the two integration directories in this checkout. It creates four isolated child processes, checks exclusive claims, compares branch estimates against full tokenization, and measures retained heap across synthetic JSON and SSE turns. It needs no gateway, Pi history, supplier login or external network. See the [validation report](../../docs/subsystems/cindy-remote-context-validation.md) for the tested scope and limitations.

The following is an explicit **live** check. It lists the gateway's authorized models and sends one HTTP request per selected API. The verifier does not resubmit failed HTTP requests; the plugin may perform its bounded remote recovery:

```powershell
node integrations/cindy-remote/scripts/verify-live.mjs --base-url http://127.0.0.1:3426
```

Use `--cases stream,responses,messages` to select checks, `--model <exact-id>` to select another model, and `--output <path>` for a credential-free receipt. A gateway with a nondefault key reads it from `MAGPIE_GATEWAY_KEY`, never a command-line argument.

The extracted core originates from `pi-remote-providers` 0.1.2's Cindy modules. The local agent-engine selection patch, original source hash, current file hashes and upstream Cindy revision are recorded in [third-party/VENDOR.json](third-party/VENDOR.json). Both original MIT and upstream Apache-2.0 licenses are included in `third-party/`.

## Fault diagnostics

Every Chat request has a generated `diagnostic_id` (`cr_...`). Errors keep the existing incomplete-turn response code but append `diagnostic_id`, `stage` and `reason` to the message, so clients that only display the message still expose the reference. JSON errors and mid-stream SSE errors also carry these three structured fields. Automatic recovery is bounded as described below; the message no longer claims no replay after a recovery was actually attempted.

The plugin writes a start, one terminal completion/failure, and at most three bounded `retry` records per request. Interrupted result reads can additionally write up to three `poll_retry` and three `poll_resumed` records under the same diagnostic id. Magpie captures plugin stderr in its normal log. Search that log for the `cr_...` shown by Pi. A terminal record contains the current stage, recent stage transitions and RPC timings, elapsed time, safe reason/source codes, byte/count metrics, and whether open/send were dispatched or acknowledged and terminal completion was seen. Cleanup does not replace the failed operation. Healthy polls do not emit extra log lines.

Stages include `validation`, `authorization`, `share_connect`, `model_lookup`, `capabilities`, `opening`, `waiting_start`, `sending`, and `waiting_completion`. Reasons distinguish `timeout`, `connection_lost`, `transport_busy` (`BACKPRESSURE`), `authentication_failed`, `authorization_revoked`, `payload_too_large`, `remote_start_failed`, `remote_model_error`, `session_missing`, `session_closed`, `protocol_invalid`, and `missing_completion`. An unrecognized failure stays `unknown`; arbitrary upstream codes/messages are not printed. A known source HTTP status is retained as metadata. A boolean `failed_rpc_in_flight`, when supplied by the transport, describes only the failed RPC. `send_attempted` records entry into send; `send_dispatched` remains conservative unless that exact send returns `BACKPRESSURE` with `inFlight === false`. A later unsent poll does not prove the earlier send was unsent. Missing receipt metadata means unknown, never false. `attempt`, `max_attempts`, `retry_count` and `recovery_mode` show the bounded recovery; group-offer/request flags reveal whether a handoff credential was received and sent, without storing it.

No prompts, answers, system instructions, tool schemas/arguments/results, raw error messages/stacks, credentials, URLs, account/share/device identifiers or profile paths enter these diagnostic records. Model identity is a short SHA-256 reference and engine name; the gateway's existing request log and the diagnostic id identify the selected route. This policy concerns the new diagnostic records, not separate logging configured elsewhere.

### 当前 Windows 启动方式下查看日志

本工作区现有后台启动器将日志写到 `integration-artifacts/magpie-autostart.stderr.log`。从工作区执行：

```powershell
Get-Content integration-artifacts/magpie-autostart.stderr.log -Tail 100 | Select-String 'cindy-remote|diagnostic_id'
# 将下面的示例关联编号换成 Pi 报错中的值；它不是账号或密钥。
Select-String -Path integration-artifacts/magpie-autostart.stderr.log -SimpleMatch 'cr_REPLACE_WITH_ERROR_REFERENCE'
```

其他启动方式应查看其对应的 Magpie stderr 日志。旧日志无法补回此前未保存的底层原因；新记录从插件重新加载后产生。诊断与有界恢复不能保证消除所有原始 409 故障。

## 自动重试与 Cindy 组内恢复

TCP 会按 RTT 与时延变化估计 RTO，并在超时后将 RTO 翻倍（[RFC 6298 §2/§5.5](https://www.rfc-editor.org/rfc/rfc6298.txt)）。这里恢复的是整个应用请求，采用用户指定的 5/10/30 秒保守阶梯，第三档不是严格两倍指数增长，也不修改系统 TCP 参数。随机错峰避免多个客户端在固定时间同时重试；安全性仍由下列发送／输出边界决定。

本地 cindy-remote 默认对每个请求最多尝试 **4 次**（初次加最多三次恢复），三档基础等待分别为 **5 秒、10 秒、30 秒**；每档额外增加 0–20% 随机延迟，因此实际计划等待范围为 5–6 秒、10–12 秒、30–36 秒。三次等待总计最多 54 秒，不含授权、连接、远端启动和模型生成耗时；客户端取消会中断等待。**模型、引擎、思考档位和已完成的工具历史保持不变**；本功能不修改 Magpie 全局路由，不添加替代模型。

- 发送前的连接丢失或超时：重建连接后再次尝试。
- Pi 第一次打开会话时，普通无错误码异常、通用 REMOTE_ERROR、明确的临时容量或服务繁忙信号、无相冲突错误码的 HTTP 503，可在确认旧运行已关闭且模型请求尚未发出后，等待 5～6 秒再打开一次。此次重试计入原有上限。未知自定义错误码、权限和请求错误、配额限制、关闭回执丢失、分段摘要和已接手的工具不会触发这项恢复。
- 再次打开前会重新验证分享授权、模型和连接状态。仅在目标连接缺失时恢复握手，不中断其他 Pi 会话。
- Cindy 组发来绑定当前任务的 `providerGroupSwitch` 凭证：先清理旧 run，再带回凭证开启新 run，由组所在电脑按现有授权、模型能力和失败成员排除规则重新分配。任务 ID 保持一致，run ID 更新；分享受邀者不枚举真实成员或绕过组设置。
- 上游明确报告额度受限时，按下文 0.1.52 的换机规则处理，不套用通用重试。
- 其他已明确终止的模型错误，且带有明确的 429／5xx 状态：在没有输出时允许有界重试。未知终态错误没有组凭证时仍返回错误，避免把上下文等请求问题一再重发。
- 已输出任何文字、交出工具调用、收到完成边界，或用户取消：不会重放该请求。发送之后超时且没有换机凭证，执行状态不确定，同样停止自动恢复。

SSE 和 JSON 使用相同保守边界；已经有局部回答时不把另一次生成拼在其后。客户端实际执行过的工具结果只作为原对话历史，不重新执行工具。旧版供应端未提供换机凭证、组关闭自动切换、没有备用成员或不能授权换机时，不承诺切到另一台。重连本身不代表已经更换物理机器。

发送拥塞（`BACKPRESSURE`）显示为 `transport_busy`。发送前的拥塞可重新连接；已经进入发送调用后，只有该次发送的底层错误明确带 `inFlight === false`，才允许按原模型、引擎和思考档位重新连接，仍共用初次加最多三次恢复、基础间隔 5/10/30 秒的预算。已发出、没有明确发送状态、已输出文本或已交接工具的请求不会因此自动重放。后续 poll 的未发送标记不能用于重放先前已发送的模型请求。旧日志没有此标记时，无法追溯断言请求未发出。

`retry` 日志包含同一个 `diagnostic_id`、失败尝试的阶段／原因、下一次尝试号、随机错峰后的计划等待 `retry_delay_ms`（毫秒）以及 `recovery_mode`（`reconnect`、`open_retry`、`group_switch`、`transient_retry`）。终态记录报告实际尝试次数；`group_switch_offered`／`group_switch_requested` 只记录布尔值。换机凭证、会话标识、真实电脑身份和请求内容不会写入日志。

Pi 打开失败时，`open_failure_kind` 记录固定分类，`open_cleanup_ok` 表示是否确认清理。离线健康检查的 `open_recovery` 按诊断开始时间去重，包含没有响应 ID 的 409。可分别查看计划重试、开始尝试、连接就绪、收到打开回执和请求最终完成的数量。`success_rate` 为成功数除以成功与失败之和，取消及结果未知的请求单列。没有确定结果时返回 null。

### Pi 并行打开与失败诊断（0.1.41）

每个账户后端按远端主机排队，同时最多执行两次 Pi 打开调用。远端仅支持一个运行时降为一次。每台主机最多排队 64 个请求，最长等待 20 秒，超出后分别报告 open_queue_full 或 open_wait_timeout。权限回复、工具结果和轮询独立进行。取消的等待者不会打开会话。

同一主机在 30 秒内连续出现两次容量、连接或无法确定原因的拒绝后，暂停新的打开调用 5 秒。到期只放行一个等待中的真实请求。若继续失败，暂停时间依次增加到 10 秒和 15 秒。打开成功会重置计数。冷却不会自行发起请求，也不会重放已失败的任务。

错误提示中的 open_detail 与日志的 open_failure_detail 只使用固定分类，例如 capacity、temporary、policy、unknown_code。open_queue_wait_ms、open_inflight、open_cooldown_ms、open_probe 分别记录排队时长、进入时正在打开的调用数、触发的冷却时长和是否为冷却后的首个请求。

健康报告的 recovery_activity 按请求开始时间去重，独立统计连接重试、同一运行的续接或读写恢复、模型重发以及冷却。一次请求可同时命中多项。model_send_attempts 表示到达模型发送步骤的外层尝试数，明确未发出的写入不计入。仅当该值大于 1 时标注 replayed。分段摘要的不同段不计为重放。旧版日志没有该计数，不能仅凭旧版 replayed 判断是否重复发送。

这是 cindy-remote 自身的恢复，保持现有 409 错误码，不把所有 409 都改为可重试。每个请求结束后丢弃换机凭证，不将它写入磁盘、客户端报错或其他请求。

## Resume interrupted result reads

A transient timeout, connection loss or backpressure during `poll` resumes the same remote run at the same buffered byte cursor. This can recover a turn that has already produced text. It does not repeat `open`, `send`, callback replies or client tool execution, change the model/thinking level, or request another supplier machine. Overlapping bytes are skipped and an incomplete UTF-8/event line remains buffered. A tool handoff ends reading and is returned to the client once.

There are at most three read resumptions for the entire Chat request, including all outer run attempts and separate outages. Successful or empty polls do not reset this budget. They use the existing 5/10/30-second floors with 0–20% positive jitter; each RPC and peer reconnection still has its own bounded transport wait. The shared account relay is retained; a missing peer handshake is restored single-flight without stopping sibling runs. Cancellation interrupts waiting and in-flight reads and cleans up the original run. Authorization failures, a missing/closed run, invalid protocol data and cursor gaps stop instead of recreating a sent task.

`poll_retry` records the fixed `read_recovery: same_run`, cumulative `poll_resume_count` and planned `poll_retry_delay_ms`. A successful read after interruption writes `poll_resumed`; terminal records retain `poll_resume_count` and `poll_resume_successes`. The `poll_resume_wait` timing stage separates read backoff from execution. These reads do not increment outer `attempt`/`retry_count` or set `replayed`; those continue to describe whole-run recovery. An eventual incomplete-turn error can still say no replay was attempted because reading buffered results is not resending inference. Run ids, peer identity, cursor contents and tool payloads are not added to the logs.

## Latency profiling

Successful Chat responses use `chatcmpl-<diagnostic_id>` as their standard OpenAI response id. This links Pi's `responseId`, Magpie's native usage `response_id`/`route_id`, and the existing Cindy diagnostic record without adding headers, prompts or supplier-side metadata. Errors retain their existing diagnostic fields.

Diagnostic records add `started_at_ms` for cross-layer alignment, monotonic elapsed time, cumulative `stage_ms`, bounded per-operation `rpc_totals`, first remote event/content times, `catalog_cache_hit` and separate `cleanup_ms`. `retry_wait` isolates recovery backoff from generation. Poll totals include intentional long-poll waits and are not a network RTT measurement; remote completion includes execution and relay polling, not pure model compute.

Use native loopback `/v1/magpie/concurrency` for busy/waiting/limit and `/v1/magpie/trace` or `usage.jsonl` for the matching gateway route. Save only allowlisted timing/status fields from these native sources: their full records may include account or session details. A large difference between gateway duration and adapter duration means time before/after the adapter; queue observations are needed to attribute it to admission. Concurrent-account limits apply across client sessions. Pi Magpie supplies the corresponding client and local-tool timing records.

## Parallel Cindy requests

Magpie's native account-concurrency override controls local admission. Set the current account through `magpie provider account-concurrency cindy-remote <account-ref> 8` under the gateway's existing config root; use the reference printed by `magpie provider account-concurrency cindy-remote`. `default` removes that account override. The plugin's conservative default remains 1; changing one installation need not raise other users' limits.

The backend shares an authenticated Agent-Net connection within a membership and
coalesces handshakes to the same peer. Catalog reads and model runs use separate
leases. Cancelling a lease permits cleanup of its own run and leaves siblings
connected. Backend shutdown drains grants and closes the scoped connections.
Each request checks the current share and model authorization.

Independent relay clients carrying the same device identity are unsafe in parallel: a read-only two-connection probe reproduced the first connection timing out after the second opened. An isolated eight-way shared-client metadata probe completed 8/8 capability calls with one relay client and no model requests, and closing seven leases left the last request usable. This is transport verification, not an eight-model load-test claim.

### Discovery and Pi tool continuations

A backend coalesces discovery for the same share, host and provider. Capabilities and provider listing run concurrently on a cold miss. The normalized rows and capabilities expire after 120 seconds (64 entries per backend). Refresh bypasses the cache. Live share status is checked for each chat, including cache hits. A supplier model change may take up to two minutes to appear. No stale-on-error fallback.

The backend keeps up to 24 pending Pi tool replies. The initial deadline is 90 seconds for ordinary tools and 20 minutes for `bash`, `batch` and `codemode`. This applies to both the HTTP `tools/call` callback and the scoped `pi_client` permission handshake. Time starts when the bridge parks the reply. It includes local execution and delivery back to the bridge. A confirmed live run keeps the reply available for at least five more minutes, up to one hour from parking. An empty poll or failed read grants no extension. This never changes the tool's own timeout.

During a long wait, a zero-wait poll about once per minute rechecks the share and keeps the original run alive at the same cursor. A failed read gets one earlier retry after 15 seconds per outage. A revoked share or an explicitly missing or finished run releases the binding. Host restarts, capacity eviction, and supplier deadlines can still end the wait early.

The original request's `diagnostic_id` links to a separate `handoff_end` record for long tools that required a hold, waited at least 90 seconds, or were discarded. It records `handoff_wait_ms`, `hold_count`, `hold_failures` and `handoff_outcome`. Outcomes are `claimed`, `expired`, `evicted`, `mismatch`, `unavailable` (share or run lost) and `cleared`. A claim transfers the reply to the next request. Check that request's terminal event to verify delivery. Do not count this separate record as another request.

A single-use binding covers the share, host, route, thinking, instructions, tools, transcript, assistant text and call. Only after the client supplies the matching result can the bridge acknowledge the original inner permission ID once. It then checks the actual MCP tool name and arguments before returning that existing result. Permission mode stays at default. The cursor re-reads any unconsumed tail. Mismatches after acknowledgment fail closed. Permission grants are never retried. Other engines, unmatched histories and expired entries use separate runs. Redacted diagnostics distinguish metadata_cache_hit, metadata_coalesced, run_parked, run_resumed and permission_result_delivered. A cache hit alone does not imply run reuse.

Pi may request another tool before it retrieves the previous result. Each permission still requires its own client result. The bridge keeps up to 16 pending transcript indexes and request identifiers per run, handles interim text, and answers callbacks by exact name and arguments even in reverse order. Missing or ambiguous matches fail closed. The redacted permission_queued flag identifies this interleaving.

### Recovering a disconnected tool result

Cindy remote-agent v1 resolves each pending request ID once within its run. When a verified Pi MCP result encounters link loss or backpressure, the bridge reconnects to the same peer and delivers the same prepared result to that same run and request ID. This covers both a dropped result and a lost acknowledgment. Large results reuse the original upload reference. No new model send, tool execution, approval or supplier switch occurs. A timeout alone, a failed upload, a missing run or an authorization error stops result delivery.

Result delivery has its own budget of three waits per Chat request, with the same 5, 10 and 30 second floors and up to 20% jitter as poll recovery. Cancellation interrupts waits and reconnects. The reply_retry and reply_resumed events and reply_resume_wait timing are separate from poll retries. Terminal records retain reply_resume_count and reply_resume_successes without request IDs or result data.

### Selecting a larger Pi input window

The base route keeps the supplier default. Eligible Pi models with an explicit larger contextWindowMax and no override get additional requested-budget routes. For 272000 and 872000 the desktop expansion rules produce -ctx-436000 and -ctx-872000. These suffixes are gateway selectors only. They never change the native model, effort or output limit. Longer windows may cost more.

On each new long-window run the plugin passes contextWindowBudget in open.options, then calls getContextUsage before send. If maxTokens is missing or too small, the plugin refuses inference with context_budget_unavailable (HTTP 422). The directory is a list of requestable budgets, not evidence of supplier acceptance. Continuations are scoped to the selected tier. No additional probe runs for the default route.

Open, send and reply payloads above 64 KiB use lossless gzip uploads following Cindy runClient.ts. The operation references the upload only after all chunks are acknowledged.

### Native Pi sessions

Send a stable X-Magpie-Session and the full conversational history. The backend checks the exact history prefix, account, subagent, share, route, settings and tools. It claims each completed handle once and opens with resumeSessionId, verifying the returned identity before sending only the new user turn. Provider history stays on its original machine. A rejected restore before dispatch can rebuild on an authorized group member using the effective history in the current client request; ambiguous sends are never replayed. Pending tools still use the separate single-use reply mechanism. When Pi compacts or forks, the new client history wins.

For ordinary completed turns the in-memory map keeps up to 64 bindings for 30 minutes. It holds identifiers, a history fingerprint, usage metadata and an expiration time. Native restores and parked replies skip full-history preflight. Fresh Astra rebuilds still use the selected context limit. See `session_scoped`, `history_cached`, `history_resumed` and `history_fallback` in diagnostics.

### Pi 重建保护与取消恢复（0.1.42）

网关优先续接仍有效的远端会话或工具回调。确需完整重建时，将指令、工具定义和历史合计估算，达到窗口的 90% 后先尝试无损缩短。272K 窗口从 244,800 tokens 起受保护。仍放不下时，网关在发送前返回 Pi 可识别的超限信号。开启自动压缩时由 Pi 处理，关闭时可用 `/compact`。这条保护线不改变计费，也不能证明任何既往远端错误的原因。

若用户在已压缩的会话中取消，必须已确认工具结果送达、后续收到前台工具结果事件，并成功关闭原运行，才可保留一次性检查点。出现部分回答、未决回调、结果不明或关闭失败时放弃保存。下一条用户消息需精确匹配原分支，远端句柄、窗口和实际占用也需通过检查。只发送新消息，已消费的工具结果保持不可重用。可检查 `cancelled_checkpoint_saved` 和 `cancelled_checkpoint_restored`。

### Recovery after remote compaction

After a foreground Pi compaction, a scoped session can also save a single-use reference to the supplier's native history. A remote boundary contains no summary text. The reference expires after two hours. The adapter claims it atomically, checks the exact client prefix and verifies the reopened session identity, positive token count and window. The live host uses the original parked reply when it can claim its reference. If a replacement has already claimed it, the old host stops before replying. If a tool run was lost, the adapter first confirms closure of the prior run. After verification it sends only the outstanding call and result pairs from the client as a continuation. It never repeats a permission grant or runs a client tool. A changed branch, expired record or unavailable native history can require a fresh rebuild. An ambiguous send or unconfirmed tool close stops recovery.

The profile's `cindy-remote/compact-v1` directory holds encrypted records scoped to the account and device. Each contains native identifiers, a transcript digest, boundary metadata, expiry and, for pending tools, the run identifier and outstanding positions. No messages, tool arguments, outputs or reply credentials are stored. Keep the entire directory private because it also contains the local key. Each cleanup keeps up to 64 completed sessions, 64 pending tool references and 64 empty tool receipts per account and device directory. Cleanup runs on the next save after a minute or after 64 writes, so temporary totals can be higher. Without a profile directory the cache lives in memory only.

A completed session uses an exclusive file guard during the claim. Cleanup can remove a guard left by a crashed process after one minute. Tool references are keyed by scope and exact call fingerprint. Exclusive creation of an empty receipt lets only one host claim the result. While the receipt is retained, a competing or repeated delivery ends with `session_closed` before any permission, reply or fresh send. Receipt retention is bounded by capacity and a two-hour lifetime. A genuine cache miss can still rebuild from client history. Diagnostics include `checkpoint_saved`, `checkpoint_restored`, `checkpoint_duplicate` and `checkpoint_error`.

### Context at tool handoff

When a Pi tool handoff has no foreground receipt, the final JSON or SSE frame can include `cindy_context.estimated_tokens`. The adapter uses o200k_base as a text-size approximation across Pi models. It counts a fresh prompt and tool definitions or adds new results, assistant text and call arguments to the matching session's last known count. A new compaction invalidates the earlier baseline. Missing baselines stay unknown. The estimate is independent of billed usage and the gateway's rebuild limit. Pi can use it for the context gauge and its native compaction trigger. Actual readings take priority. Diagnostics distinguish `handoff_estimate` and `handoff_estimate_error`.

Successful chat responses also expose X-Cindy-Rebuild-Tokens when available; clients can fall back to the body after an early stream keepalive.

Rebuild renders normalized chat records as JSON metadata and verbatim text with a collision-checked separator. Preserve complete tool pairs and Pi summaries. If the selected window is insufficient, the adapter tries bounded branch summarization when eligible. Otherwise use native client compaction.

### Diagnosing a failed rebuild

On an acknowledged fresh Pi send ending in an opaque `remote_model_error`, the terminal diagnostic includes `rebuild_headroom`, `rebuild_permille` and `rebuild_pressure`. The client sees the estimated input, window and remaining tokens with a manual `/compact` suggestion only at 90% or more and without a more specific upstream status or recognized cause. The same advice can appear in a late SSE error. This is an estimate. The error stays `remote_turn_incomplete` and adds no retry. Restored sessions, parked replies, summaries and new remote compactions are excluded. The versioned `adapter_initialized` event reports factory initialization. With the matching gateway, look for `adapter_registered` when the host accepts the auth loader and `adapter_serving` on first use. A late initialization alone does not show readiness. The local 409 code `cindy_adapter_unavailable` means the private transport is missing. A run digest (run_ref) links continuations. The remote_error_class field categorizes structured terminal errors without including raw remote messages.

### Remote context and local rebuild budget

The final JSON or SSE frame carries `cindy_context`. A foreground `compact_boundary` advances the remote epoch. Verified restores and tool handoffs preserve it. An authoritative status can lower the current count. Later foreground receipts take priority and background summaries cannot replace them.

`rebuild_tokens` estimates the cost in tokens of serializing the entire current Pi branch through the visible assistant reply, including tool schemas, tool calls, results already received and the supplied instructions. `rebuild_limit` is the selected input window. The adapter counts the ordinary unshortened rendering with o200k_base even on a native restore or parked reply. It reuses up to 2,048 block digests and counts per backend. Each new response uses the client's branch. A new tool result enters the estimate on the response to the request carrying that result. Standalone summary calls do not update these counters.

This is an advisory estimate. Shortening repeated tool output can reduce an actual rebuild, while supplier overhead and future input can increase usage. Only a fresh Pi preflight can reject a rebuild. Its diagnostics include `rebuild_threshold` and `rebuild_blocked`. A measurement failure leaves the pair absent and never changes the response, triggers compaction or starts a model call. Diagnostics allow `local_rebuild_tokens`, `local_rebuild_limit` and `local_rebuild_error` separately from the preflight's `rebuild_estimate`.

Pi's `/magpie usage` shows the remote and rebuild counts, their windows, the signed difference and the latest remote and local compaction times. Pi Magpie 0.1.12 warns independently at 80%, 90% and 100% of each budget. The estimate has no effect on the native context gauge, billing, tool delivery or automatic compaction.

### Returning to a Pi branch

Pi's footer and the gateway's rebuild check can report different sizes. After /tree, the remote session may have continued down another branch or already compacted its own history. Restoring that tip would include different messages. A fresh run uses only the selected branch, its tool results and the system instructions.

If a fresh Pi rebuild reaches 90% of the selected window, the gateway tries a shorter, reversible representation before sending anything. It keeps the original call IDs and arguments, pairs results by number and refers to identical blocks of tool output within this request. It counts the new prompt again. If whole blocks still reach the threshold, it also checks for identical spans in tool outputs with different prefixes or line endings. A supervisor message after a tool result remains a separate user turn, including when restoring a matching tool checkpoint. All text outside the exact matches stays in place. When the new prompt still reaches the threshold, the adapter checks whether older turns can be summarized safely. No automatic upgrade to a larger window occurs. The rebuild_estimate and rebuild_saved_tokens diagnostics are local estimates. The supplier can add its own context overhead.

### Pi summary settings

Cindy Remote recognizes Pi's standalone two-message summarization request by its exact system instruction, with no tools. It keeps that request out of the foreground native session map. Pi 1.10 may need both a history checkpoint and a checkpoint for the start of an unfinished turn. A remote compaction boundary reports usage and does not supply the local checkpoint text. Both Pi steps remain available.

If Pi's own summary input reaches the same threshold, the bridge also checks the serialized conversation inside the summary. The same handling covers the fixed Pi Magpie text-mode instruction. It can abbreviate tool labels and reuse exact tool output from that same text. Prior checkpoints, custom instructions and the requested summary format remain intact.

If that still reaches the threshold, a recognized Pi compaction may use up to eight sequential model calls. Each call can add latency and cost. The bridge checks each full input again with at least 10% headroom, carries the last checkpoint into the next segment, and returns only the final checkpoint and its latest usage receipt. A failed segment stops the chain without replay. Oversized envelopes and histories requiring more parts still need a larger window. Ordinary in-budget chat and live tool replies skip this step. Check summary_part and summary_parts in the diagnostics.

Optional plugin settings can be merged into the existing package options alongside the current profile and share.

- **summaryEffort** defaults to **medium**. Choose **inherit** to use the foreground setting, or a ceiling from minimal, low, medium, high, xhigh, max and ultra. The bridge picks the highest supported level at or below the ceiling and the requested level. If no such level exists it keeps the original. Disabled reasoning stays disabled.
- **summaryTargetTokens** defaults to **1800** for history. **turnPrefixTargetTokens** defaults to **900** for a split turn. Use integers from 256 to 8192. An invalid target falls back to its default and the model output window bounds each target. The supplier protocol has no per-request output cap. These are prompt targets. Pi receives the whole answer including essential identifiers and custom instructions.
- Compare summary_kind, summary_effort and summary_target_tokens with summary_output_tokens and summary_over_target in the diagnostic record. Output fields require a measured receipt. Gateway usage can still show the caller's original effort. Normal tool turns and other engines keep their requested reasoning.

### Polling diagnostics

For tool-free output, the first seven small text reads stay immediate. From the eighth, the adapter spaces read starts up to 200 ms apart, counting time already spent in the read. Passive handle snapshots can accompany text or arrive separately. A standalone metadata read never sleeps. Callbacks, stop and switch signals, partial frames, empty reads, batches of 32 KiB or more and requests with tools keep the immediate path. Cancellation interrupts any added wait.

The diagnostic record counts decisions in poll_batch_reasons. Look for warmup, metadata, batched, slow (the read already took the interval), control, tools, partial, backlog, idle and terminal. poll_state_batches counts reads with handle snapshots. poll_batch_wait_ms totals the planned delay and is absent if none was added. RPC totals can also include failed reads with no scheduling decision. No event bodies or state values are logged.

### Streaming health

An SSE response can fail after HTTP 200. Its terminal diagnostic records `stream_http_status` and `stream_outcome` (complete, failure or cancelled). Read an interval of gateway usage and plugin stderr offline with Node. Use ISO timestamps including the time zone. The end is exclusive.

```sh
node scripts/stream-health.mjs usage.jsonl magpie-autostart.stderr.log 2026-12-18T18:00:00+08:00 2026-12-19T08:39:00+08:00
```

Only counters and known reason names are printed. Exit 1 flags failures behind HTTP 200. Exit 2 flags unreadable or incomplete data, including HTTP 200 without a terminal diagnostic or explicit error. Other HTTP failures and caller cancellations have separate counts in the report. No model or gateway request is sent.

### Image input in 0.1.44

Check the selected model's `modalities.input` in either model directory. A route that lists `image` accepts Chat user and tool blocks containing an `image_url` object with an inline base64 PNG, JPEG, GIF or WebP data URL. Remote URLs and local paths are not fetched. Limits are 20 MiB per image, 24 MiB of decoded images and 32 images per request, with at most 512 blocks per native turn.

The adapter sends the attachment bytes through Cindy Remote. A resumed native session receives just new images. The current client transcript must include earlier images if it needs to rebuild a branch. Checkpoints and diagnostics keep no image bytes. Refresh the model list in existing Pi terminals after upgrading.

### Request timeouts in 0.1.45

The adapter allows 20 seconds for authorization, 30 seconds each for catalog
lookup and share connection, 90 seconds for opening a run, 60 seconds for
startup and 30 seconds for a send. Ordinary requests have 150 seconds for
the first visible text or tool call, including retries. Long replies can
continue after that output. A validated intermediate Pi summary renews
the idle budget. Tool-result requests also have the total limit below.

On timeout check the diagnostic stage, `deadline_kind`, `deadline_ms` and
`deadline_lag_ms`. A large lag means the timer itself ran late. Check completed
actions before continuing an interrupted turn. Cancelling a client requests
remote cleanup. It cannot undo work the supplier already performed.

### Interrupted tools and branch recovery in 0.1.46

A temporary share-list failure can retry twice before the remote turn opens. Status codes and retry counts appear in diagnostics. The adapter checks permission again before delivering a pending result. Keep the tool result in the current branch. When a matching compacted checkpoint survives, follow-up messages and outstanding results travel together without repeating the tool.

If a fresh Pi text branch still exceeds the safe threshold after exact repacking, up to eight extra tools-disabled summary calls may add latency and cost. The last exchange and new instructions stay verbatim. A summary failure stops the chain. Images, an oversized current exchange or too many segments still require client compaction. Use /compact before continuing if the client reports overflow.

Look for authorization_step, authorization_retries, tool_result_pending, hold_failure_reason, followup_checkpoint_hit, branch_parts, branch_summary_sends and branch_input_tokens. The stream health report includes a branch_recovery section when these cases occur.

### Authorization, tool results and slow polls in 0.1.47

Share-list reads now have a per-attempt budget within the 20-second
authorization limit. Check auth_credential_ms, auth_refresh_ms,
auth_share_list_ms and auth_backoff_ms to see where time went.
Pair with Pi Magpie 0.1.13 to retain the original tool call for images.
A successful matching follow-up can release its superseded tool run.
Large uploads use bounded parallel chunks and wait for every receipt.

The stream health report adds a runtime section for instrumented turns.
Compare slow_poll_requests (at least 15 seconds) with slow_poll_with_lag
(the longest poll overlapped at least one second of timer delay). High
loop_lag_ms can also occur outside polling. host_cpu_ms and
host_rss_peak_mib include the entire plugin process. These signals help
investigate a timeout without assuming the remote server caused it.

### Startup recovery in 0.1.48

If a Pi run opened but did not start, the adapter can wait once and
reconnect after receiving a close acknowledgement. The original
first-output deadline still applies. The same task and a verified
native checkpoint can continue without calling the tool again.
Unconfirmed sends and missing close receipts stop this path.

HTTP 422 checkpoint_duplicate means that another attempt claimed the
same tool result. Check the original turn before sending a new user
instruction. Preserve the result and avoid rerunning the tool. Ordinary
closed sessions keep HTTP 409. The stream health report adds startup,
checkpoints and plugin_host sections when those events are present.

Install the corresponding Magpie executable to get path-read grace
and host scheduling measurements. The adapter alone can report its
own startup and checkpoint events. Pi Magpie remains at 0.1.13.

### Interrupted compaction and cold starts in 0.1.49

An identical scoped request can reuse completed intermediate summaries
after a host exits. The adapter stores these summaries encrypted under
the account-specific compact-v1 directory for up to two hours of reuse.
Summaries can include private conversation details. Protect the directory
and its local key together. The adapter checks access again and keeps
the last tool exchange and follow-up instructions in the foreground input.
A different session, subagent, input, model or window starts a separate plan.

If a Pi open times out, the adapter checks the original run. A live run
continues from the verified poll. A missing run needs a confirmed close
before another open. One startup retry is shared across all segments and
the final reply. Uncertain sends and failed cleanup stop automatic recovery.

Look for segments_reused, branch_summary_sends, summary_hidden_sends,
open_run_state and open_warmup. On a new host, concurrent requests share
relay warmup. One initial Pi open per remote host establishes readiness
before normal concurrency resumes.

### Pi tool results

An acknowledged result starts a 150-second idle timer. The first measured
native compaction on the foreground turn restarts the timer. A nonempty
thinking delta on the same recently active turn can renew it again.
The six-minute foreground limit covers setup, retries and result delivery.
An explicit batch of private summaries runs on a separate, bounded clock.
After the batch, only the unused foreground time remains. Permissions,
heartbeats and usage checks do not extend either budget.

HTTP 422 tool_reply_incomplete means the tool result was delivered
but the final outcome is unknown. Check the original task and follow
up in the same branch. Do not rerun the tool. Use the diagnostic ID
to look up deadline_kind, tool_wait_ms, tool_progress_events and
tool_extension_ms. A second claim remains blocked.

At 90% context pressure (244,800 tokens on a 272,000 window),
a scoped Pi text tool handoff can summarize earlier records before
sending the result. This requires an exact match, a confirmed close
and enough space to keep the last instruction, call and result intact.
Each hidden segment incurs a separate model call. The encrypted
reservation can be saved before the first native compaction.
Check tool_pressure_tokens, branch_summary_sends and segments_reused.
Images, outstanding groups of replies and estimates alone are excluded.

### Pi session recovery in 0.1.51

Several user messages can arrive together when Pi delivers subagent
notifications. The adapter verifies the complete earlier conversation and
the native window before appending the new messages in order. A changed
prefix, different session or insufficient room keeps the rebuild safeguards.

A private summary can run for up to six minutes after send acknowledgement.
It must make progress at least once every 150 seconds. Growing foreground
text or a nonempty thinking delta counts. A poll, heartbeat or repeated
snapshot does not. After a slow segment the adapter can divide a large
unsent segment at a record boundary. Each extra segment is a separate
model call. The limit remains eight segments. The whole batch is bounded
by the remaining part count and the slowest completed part, with an
absolute ceiling of 20 minutes. Only a completed part can change the
estimate. See summary_batch_ms, summary_batch_budget_ms and the
summary_batch deadline in diagnostics.

HTTP 422 `summary_incomplete` means a private summary could not be confirmed
or the same segment is already claimed. Automatic retries are disabled.
Check the original Pi session. If it is running, wait for that turn to
finish. If it stopped with this error, check what already ran, use
`/compact` in the idle branch and send only the outstanding instruction.
Other sessions remain available. A duplicate send is blocked for up to
two hours. Completed segments can be reused when only new user messages
were appended to the same verified branch.

The `summary_recovery` section in `scripts/stream-health.mjs` counts
hidden sends, reused segments, adaptive requests, stalled and capped waits,
blocked duplicates and batched resumes. Per-request diagnostics include
`summary_run_state`, `summary_progress_events` and `summary_idle_ms` for a
stalled segment. Summary text and remote run identifiers stay private.

### 0.1.52 额度受限时的会话恢复

如果已恢复的 Pi 会话遇到上游额度限制，适配器会核对本轮的换机凭证、发送结果和关闭回执。只有上游明确拒绝本轮、尚无输出或工具操作且授权仍然有效时，才能在同一分享组内换机。组控制端选择可用成员。换机保留任务 ID，使用新的运行和会话，最多尝试四次，包含首次请求。

新成员会收到完整的有效历史，或已核实的累计摘要和未摘要的对话。适配器会核对历史前缀、模型和上下文窗口。工具回传、未确认的发送、部分输出和用户取消都会阻止自动重放。私有摘要任务使用独立的任务 ID。

无法安全换机或尝试次数用尽时，响应包含 `usage_limit` 和 `retryable: false`。在流开始前返回 HTTP 422 和 `x-should-retry: false`。已开始的流以错误结束。请先检查本轮进度，在额度恢复或选用其他可用账号后继续。压缩上下文不会重置上游额度。

`scripts/stream-health.mjs` 的 `usage_limits` 按逻辑请求统计限额、已恢复会话、换机机会、计划换机、成功恢复、失败和未确认的结果。报告不包含换机凭证或会话内容。

### 0.1.54 动态工具与分段摘要恢复

同一 Pi 会话中，tool_search 返回后如果只增加了工具，并且原工具的名称、描述、
参数结构和原调用均匹配，网关会继续使用原有工具回传凭据。新增工具的定义也计入
上下文预估。若工具被删除、原定义改变或切换分支，网关不会将结果交给旧连接。

分段摘要每段最多 360 秒，连续 150 秒没有有效进展会停止。整批上限按剩余段数和
已完成段的耗时调整，最长 20 分钟。新增消息可以沿用原分支已确认的摘要。
同一段已经发出但未确认时，仍会阻止重复发送。收到 422 后，其他会话可以正常使用。
原分支仍在工作时请等待。本轮已报错停止时，先核对工具执行结果，在空闲分支执行
/compact，完成后再发剩余指令。不要重复执行已完成的工具操作。

### 工具结果回传与超时恢复

Pi 返回单个文本工具结果后，适配器会把结果的本地 token 数加到同一分支最近的远端实测值上。
连续回传只累计已确认且尚未被新测量覆盖的结果。收到新的用量或压缩边界后重新计算。
例如实测 244,168 加上本次 1,031，预计为 245,199，达到 272,000 窗口的 90% 阈值 244,800。
只有能完整保留最后指令、调用和结果，且旧运行确认关闭、授权复核通过，才会提前摘要。
本地估算不会计入账单，也不会覆盖远端实测值。排查时可查看
`tool_base_tokens`、`tool_prior_result_tokens`、`tool_result_tokens` 和 `tool_projected_tokens`。

工具结果已确认，连续 120 秒没有前台进展且同一回合仍在运行时，适配器最多查询一次远端上下文。
`tool_probe_status` 表示查询结果，`tool_context_decreased` 表示用量是否下降。
只有明确的压缩事件才会置位 `tool_compacted`。心跳和查询都不会延长等待。

首次确认远端压缩成功后，重新给予 150 秒等待首个可见回复。最近 10 秒有同一回合的运行快照时，
新的前台思考增量可以续期。工具回传的前台等待上限为 360 秒，包含授权和重连。
分段摘要单独计时，结束后继续使用前台剩余时间。收到可见输出后解除首字保护。诊断中的 `tool_first_content`
表示无进展超时，`tool_total` 表示已达到前台等待上限。`tool_idle_ms` 和
`tool_after_compact_ms` 分别记录距最后有效进展和压缩完成的时间。

遇到 HTTP 422 `tool_reply_incomplete`，请核对任务进度，再在原分支发送新指令。
适配器记录已使用的调用指纹，阻止重复回传。若已核实结果回执、压缩边界和关闭回执，
下次会优先核对远端会话、窗口、实际用量和新指令所需空间，通过后只发送新增指令。
可在日志中查看 `tool_compact_saved` 和 `tool_compact_restored`。核验未通过时，
会按原分支历史和可用的加密摘要执行重建检查。工具原文不会写入恢复记录。

### 0.1.55 供应商组访客直连

Magpie 首次运行时优先沿用原配置目录里的设备 ID。迁移后以当前系统用户的固定身份文件为准。
并发启动只采用成功写入的那一份。身份文件损坏或不可读时，启动会失败，请恢复原文件。
升级时请保留该文件，不要手工复制到另一台电脑。握手和 MCP 版本均来自插件清单。

每个新任务先向组主机请求分配，再校验执行机能力。执行机负责上传、打开、轮询、工具回传和关闭。
同一 Pi 会话使用相同的任务 UUID，子代理和分段摘要各自隔离。

组主机和执行机都必须支持同区 Agent-Net 授权。新设备首次关联时通过 Device Link
交换公钥，配对完成即关闭该连接。分享列表仍使用 Cindy 的授权接口。
Magpie 用 Windows 当前用户的 DPAPI 保护密钥和路由，保存在设备身份目录下的
`agent-net-v1`。已关联的分享重启后直接使用 Agent-Net。

目录读取、任务执行和工具续接都走 Agent-Net。每次分配和续租都要求组主机确认
`linkedShareExecutor=true`。执行机必须在签名目录内，并声明支持访客直连。
授权缺失或执行机不支持时会停止本次运行，释放已收到的租约，并报告
`agent_net_required`。握手超时不会触发 Device Link 回退或组主机代转。

`catalog_route` 只记录目录连接。实际执行请核对同一请求的 `guest_agent_net=true`
和 `guest_direct=true`。Agent-Net 底层仍可能经其自身的中继传输。

等待本地工具时仍保持续租和状态心跳。租约失效时客户端会停止等待，不能靠重复发送原任务恢复。
更换宿主后，直连检查点只允许在重新获准的原执行机上关闭旧运行。正常结束、取消和宿主有序退出会尝试释放租约。
强制终止、断电或持续断网可能阻止释放送达，此时依赖服务端租约到期回收。

### 0.1.56 访客连接恢复

分享明确拒绝授权时停止重试。连接连续失败后，在没有在途任务或待回传工具的情况下重建连接。
当组主机在线且持续无法签发授权时，使用同一设备和密钥限频重新关联。目录、分配和执行仍仅使用 Agent-Net。
目录连接失败会触发 5 至 120 秒退避，不自动重发原请求。诊断事件 agent_net_connection 仅记录连接阶段、受限错误码和状态。

### Agent-Net directories and ACP in 0.1.57

Keep the existing Magpie device. Read official Agent-Net memberships and
received shares from verified network origins, including encrypted local
pins from linked shares. Linked-only accounts keep their original pairing
channel. No model request falls back to a legacy relay.

Each share has its own catalog and a persistent public alias. An unreachable
group does not clear a healthy one. Ordinary ACP guests use a virtual
workspace and are advertised as text only. Use Pi with --no-tools for
those routes. Requests with tools or tool history are rejected before
model dispatch. A subscription can still be busy or exhausted after discovery.

### Agent-Net admission in 0.1.58

An empty allocation is retried twice on the original task before open.
A signed-in directory still loading may return 503 and Retry-After.
Respect the delay. A 422 for a pending tool, unconfirmed summary, denied
share or missing subscription must not trigger a blind retry. A structured
busy start can reopen once after the original run closes, before any send.

### Pi 工具回传与并发诊断（0.1.59）

工具图片随工具结果返回时，Magpie 在原运行中直接答复。旧版 Pi 可能把图片放在后续用户消息里。此时 Magpie 保留图片和追问，按会话、历史和工具调用匹配内存中的原任务。只有原运行确认关闭、执行机和原生会话一致、上下文余量充足时，才发送尚未处理的结果和后续消息。恢复失败会停止，不自动重做工具。

遇到 HTTP 409 时请先核对原任务进度，保留已有工具结果。`guest_task_busy` 表示同一任务已有写入者，`guest_run_busy` 表示运行标识冲突。`open_peer_limit` 表示跟踪的远端主机数达到上限。只有 `open_queue_full` 表示目标主机的打开队列已满。
