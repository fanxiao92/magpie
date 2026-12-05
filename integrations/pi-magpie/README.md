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
- `/magpie models`：显示当前模型和文本模式标记；Pi 自带 `/model` 是可搜索的模型选择器。
- `/magpie refresh`：重新发现模型，加入新模型、移除网关已不提供的模型。
- `/login magpie`：重新连接、换地址或更换网关 key。
- `/logout magpie`：使用 Pi 原生退出流程，模型将不再作为已认证模型提供。

启动时自动更新目录；一分钟内的重复目录读取使用缓存。打开模型列表或 Pi 原生刷新时也参与原生 `refreshModels` 流程。网关暂不可达时保留上次成功目录，提示启动网关；不会把网络错误当成「没有模型」，也不会偷偷改用别的供应商。

## 全量发现和能力

先读取标准 `/v1/models`，再使用同一网关 key 读取 Magpie 的 `/v1/magpie/accounts?models=full`，合并所有已启用账户的聊天模型。因此不限于默认的短模型列表、单个供应商或 Sol。路由组保留在标准目录中。无权访问完整账户目录、或旧版网关没有该接口时，保留标准目录并在 `/magpie status` 说明。

图像输入、思考级别、上下文窗口、输出上限、价格和工具能力来自网关目录。这个 package 使用宿主 Pi 的 OpenAI API 实现，不另写一套工具调用、Unicode 或流式解析器，也不安装第二份 SDK。

思考档位兼容 Magpie 的 `{ effort: "high" }` 对象列表和字符串列表，按实际能力生成 Pi 的档位映射。选中支持思考的模型后可用 `Shift+Tab` 切换。当前 Pi 原生档位最高到 `max`，不会把远端额外的 `ultra` 偷换成 `max`。更新 package 后重启 Pi，再 `/magpie refresh` 更新旧目录缓存。

当前 Cindy Remote 适配提供文本回合和远端引擎声明的思考强度控制；选择的档位实际传给供应端。它仍不提供本地工具或图片，思考过程文本目前也没有透传。选择这类模型会提示文本模式，并保留旧工具历史的可读内容，但不会向它声明或执行新工具。没有明确支持关闭思考的 Cindy 模型隐藏 `off`；其他 API 供应商的原有关闭语义保持不变。Magpie 上其他实际支持工具的模型可以正常使用 Pi 的工具循环。图片生成、嵌入、音频等非聊天模型按其操作类型排除，状态会说明数量；不把它们伪装成聊天模型。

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
