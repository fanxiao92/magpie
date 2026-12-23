# Pi Magpie

把 Magpie 作为 Pi 原生 custom provider 使用：在 `/login` 中连接，在 `/model` 中搜索、选择网关的全部聊天模型。无需逐个填写供应商、模型 ID，也无需为新模型修改 `models.json`。

## 使用

安装此 fork 中的 package（本地安装后保留目录）：

```powershell
pi install C:\path\to\magpie\integrations\pi-magpie
pi
```

在 Pi 中输入 `/login`，选择 **Magpie · 全部网关模型**：

1. 选择当前网关，默认 `http://127.0.0.1:3426/v1`；也可以输入另一台网关的 HTTPS 地址。
2. 本机默认选择「使用本机默认 key（magpie）」；自定义网关选择填写自己的 key。
3. 连接验证成功后，`/model` 自动出现模型列表，名称包含供应商和模型名。`Ctrl+S` 可按 Pi 原生方式保存自己的默认选择。

之后直接启动 `pi` 使用模型选择器。也可以 `pi --provider magpie`，或 `pi --list-models magpie` 查看当前目录。支持工具的模型保留 Pi 原有读写文件、执行命令等工具循环；文本模型自动以文本模式请求，不需要每次手工添加 `--no-tools`。

如果以前在 `models.json` 中手填过 `providers.magpie.models`，应移除这个静态 `models` 数组，让原生 provider 提供动态目录；Pi 会按设计优先采用用户的静态覆盖。其他供应商配置可以保留。

## 日常管理

- `/magpie status`：网关地址、登录状态、模型数、支持工具的模型数，以及连接失败原因。
- `/magpie usage` 显示当前分支的远端占用、本地重建预算、两者差值和最近压缩时间。
- `/magpie models`：显示当前模型和文本模式标记；Pi 自带 `/model` 是可搜索的模型选择器。
- `/magpie refresh`：重新发现模型，加入新模型、移除网关已不提供的模型。
- `/magpie context`：从网关发布的同一 Cindy Remote 路由中选择本会话窗口，保留思考档位。以 Astra 为例，可直接输入 `/magpie context 436k`、`/magpie context 872k` 或 `/magpie context default`（恢复默认 272K）。其他模型以实际目录为准。

长窗口可能增加费用。Pi 显示的是申请的预算，选择档位本身不发起推理。网关在新远端回合中核验窗口；若无法确认或额度不足，停止该次请求。请用 `/magpie context default` 切回默认后继续。若看不到新档位，先用 `/magpie refresh` 更新目录。
- `/login magpie`：重新连接、换地址或更换网关 key。
- `/logout magpie`：使用 Pi 原生退出流程，模型将不再作为已认证模型提供。

启动时自动更新目录；一分钟内的重复目录读取使用缓存。打开模型列表或 Pi 原生刷新时也参与原生 `refreshModels` 流程。网关暂不可达时保留上次成功目录，提示启动网关；不会把网络错误当成「没有模型」，也不会偷偷改用别的供应商。

## 全量发现和能力

先读取标准 `/v1/models`，再使用同一网关 key 读取 Magpie 的 `/v1/magpie/accounts?models=full`，合并所有已启用账户的聊天模型。因此不限于默认的短模型列表、单个供应商或 Sol。路由组保留在标准目录中。无权访问完整账户目录、或旧版网关没有该接口时，保留标准目录并在 `/magpie status` 说明。

图像输入、思考级别、上下文窗口、输出上限、价格和工具能力来自网关目录。这个 package 使用宿主 Pi 的 OpenAI API 实现，不另写一套工具调用、Unicode 或流式解析器，也不安装第二份 SDK。

思考档位兼容 Magpie 的 `{ effort: "high" }` 对象列表和字符串列表，按实际能力生成 Pi 的档位映射。选中支持思考的模型后可用 `Shift+Tab` 切换。当前 Pi 原生档位最高到 `max`，不会把远端额外的 `ultra` 偷换成 `max`。更新 package 后重启 Pi，再 `/magpie refresh` 更新旧目录缓存。

Cindy Remote 适配现已支持 Pi 本机工具循环：yan 提出工具请求，Magpie 返回标准工具调用，Pi 在当前电脑执行并回传结果。读写文件、执行命令沿用 Pi 的权限设置。更新网关后，在 Pi 运行 `/magpie refresh`，再用 `/model` 选择 yan 模型；启动参数不要带 `--no-tools`。每次工具调用后会打开新的远端会话，并带回已经完成的工具历史，因此有额外启动开销。图片与思考过程文本目前仍未透传。思考档位实际传给供应端，没有明确支持关闭思考的 Cindy 模型隐藏 `off`；其他供应商的行为保持不变。明确不支持工具的其他模型仍使用文本模式。图片生成、嵌入、音频等非聊天模型按其操作类型排除。

## 保存位置

- Pi 原生 `auth.json`：网关 key 和绑定的地址（`env.MAGPIE_BASE_URL`）；不读取 Cindy 账号凭据。
- Pi agent 目录中的 `magpie.json`：当前网关地址，无 key。
- `magpie-models-cache.json`：公开模型元数据、读取时间和凭据作用域指纹，无 key。换 key、换地址或退出后不会继续展示旧凭据的模型。

高级或无交互环境可使用 `PI_MAGPIE_API_KEY`，以及可选的 `PI_MAGPIE_BASE_URL`。远程网关要求 HTTPS，地址中不能夹带 key；请求不跟随重定向。

原有 `pi-remote-providers` 本地 package 仍是独立保底，不依赖 Magpie；本 package 不更改其配置或默认模型。

## 验证

```powershell
npm test --prefix integrations/pi-magpie
```

需要 Pi SDK peer dependencies，或已有 Pi 官方独立安装。离线测试覆盖登录、全量发现、能力映射、新增/删除、缓存、失败和取消；还会启动真实 Pi CLI 连接本地 fixture 网关，验证未选入短目录的模型发现，以及在客户端完成一次本地读文件的工具循环。测试不调用真实供应商、不读取真实网关 key。

## Cindy Remote 耗时日志

仅对 `cindy-remote/` 模型，插件将 Pi 提供的会话 ID 作为 `X-Magpie-Session` 发给网关，便于网关区分不同对话。显式设置的同名请求头优先；没有有效 ID 时不生成共享默认值。会话标识不代表授权或保证远端上下文可复用。

默认将 Cindy Remote 请求的开始／完成和本机工具耗时写到 Pi agent 目录的 `magpie-profile.jsonl`。其他 Magpie 供应商的请求保持原生路径；设置 `PI_MAGPIE_PROFILE=0` 可关闭日志。更新 package 后在已运行的 Pi 执行 `/reload`。

记录包含 Pi 本轮准备时间 `pi_prepare_ms`、原生 SDK 耗时、HTTP 发起和响应头时间、首个内容时间、受限的字节／数量统计，以及工具类别和耗时。HTTP 请求／响应和 SDK 事件原样交给原生实现，不另写流式解析器，也不添加模型请求或重试。

新版 Cindy 适配器在成功响应 ID 中包含生成的 `cr_...` 诊断编号，Pi 日志据此关联 Magpie 的 `response_id` 与远端日志。仅记录合法的这种诊断编号；不记录对话、答案、工具参数／结果、HTTP 地址／头、账号、会话身份或凭据。日志写入失败不影响生成。首包缺失时字段缺席，不能当成零；HTTP 等待包含网关排队和远端处理，不能直接当作网络耗时。

Cindy Remote 的 JSON 或 SSE 结束帧中，`cindy_context.tokens` 表示当前远端上下文总占用。Pi 直接将其用作 `usage.totalTokens`，即使压缩后变小也不再添加输出量。原始总量单独保留在 `measuredTotalTokens`，输入、输出、缓存和费用分项不变。仅在工具交接缺少远端占用和实测用量时，Pi 会将 `cindy_context.estimated_tokens` 用于状态栏和原生压缩判断，`/magpie usage` 会标明“工具交接上下文（估算）”。估算不会写入计费分项，也不会替代后续实测值。没有可靠基准时保留未知状态。插件不拦截输入、主动调用本地压缩或修改 Pi 的压缩阈值。

当网关在完整重建后收到原因不明的远端模型错误，且估算达到窗口的 90% 时，错误提示会列出重建用量和剩余空间。此时可先使用 `/compact` 压缩当前分支。提示不会触发自动重放，也不代表远端已确认超限。

### 查看两种上下文占用

`/magpie usage` 使用当前分支、当前模型最近一次成功回复的数据。远端上下文反映正在使用的会话。本地完整重建估算来自 `cindy_context.rebuild_tokens` 和 `rebuild_limit`，包含当前分支的指令、工具定义、消息、已回传的工具结果和本次回复。尚未发给网关的工具结果会在下一次回复中计入。差值按本地重建估算减去远端占用计算。两者各自按对应窗口计算百分比。远端与 Pi 本地的最近压缩时间均按本机时区显示。

远端压缩后，Pi 的完整分支仍可能很长。网关按未经缩短的历史估算重建开销。实际重建有时可以复用重复的工具输出，供应商也可能增加额外开销。这个数值只用于提醒，不会写入 Pi 的 `usage.totalTokens` 或计费分项。旧版网关没有完整数据时显示未知。

0.1.12 的交互终端分别跟踪本地重建和远端占用，在 80%、90% 和 100% 分级提醒。降至 85% 以下后可再次提醒高档位，低于 75% 后重置全部档位。切换会话、模型、`/tree` 分支或 Pi 本地压缩时重置提醒状态。长工具运行期间可先查看 `/magpie usage`，等工具结束后再按需使用 `/compact`。插件不会自动切换模型、扩大窗口或主动压缩。网关 0.1.42 在有效续接不可用且无损缩短后仍达到 90% 时，会在完整重建发送前返回超限信号。Pi 按自己的自动压缩设置处理，未开启时可手动使用 `/compact`。

In the Pi 1.10 interactive terminal the extension temporarily wraps the assistant renderer and bug-report suggestion for identified, empty Cindy Remote context overflow 400 messages. Native recovery still owns cancellation, compaction, retry and failure reporting. No session data is changed. If recovery never starts, the error is reported at settlement. Other clients and disabled compaction keep normal errors.

### Cindy image tool results (0.1.13)

On image-capable Cindy routes, the Pi adapter binds the SDK's synthetic
image envelope to its originating tool replies before invoking any custom
payload hook. Both call IDs and every image must match the original Pi
tool group in order. Unknown layouts and actual user messages stay intact.
This requires a gateway with Cindy image tool support (0.1.44 or newer).
