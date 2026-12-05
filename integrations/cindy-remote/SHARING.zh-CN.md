# 给首次使用者

程序与个人配置分开。这里的程序包没有发布者的账号、API key 或设备身份；首次配置后只使用你自己的连接。

## 第一次使用

Windows 下双击 `Setup-Magpie.cmd`。脚本会查找同目录的 `magpie.exe`，否则使用 PATH 中的 `magpie`。

1. 选择 **1**，复用这台电脑上你已登录的 Cindy 账号和已有分享授权；或选择 **2**，直接配置 API 供应商。选择 **0** 退出，不做配置。
2. 打开 Magpie 原生管理页面。在供应商页面添加自己的 API 地址、key 和模型，例如自己的 sub2api 连接。密钥只在该页面填写，不需要修改脚本或 JSON。
3. 如果使用 Pi，先安装旁边的 `pi-magpie` package，再在 Pi 中 `/login` 选择 Magpie；`/model` 自动读取模型目录。

以后双击 `Start-Magpie.cmd`，使用同一份本地配置启动网关和管理页面。网关仅监听本机 `127.0.0.1:3426`，管理页面仅监听本机。当前本机模式默认放行本机模型请求，Pi 的默认网关 key 为 `magpie`；这不是对外共享网关的鉴权配置。

默认个人配置目录为 `%USERPROFILE%\.config\cindy-remote-gateway\magpie`，位于程序目录之外。`providers.json` 保存你填写的 API key，属于明文私密文件；`plugin-auth.json` 保存本机 Cindy 账号的采用标记与引用。不要把这份个人目录发给别人。

## 也可以使用命令

```powershell
# 只使用 API 供应商，不需要 Cindy 登录；打开 Magpie 页面后配置。
./setup.ps1 -Mode ApiOnly

# 使用本机已有 Cindy 登录，并安装相邻的 Pi package。
./setup.ps1 -Mode Cindy -InstallPi

# 自定义程序和个人配置位置；以后启动时使用相同的 ConfigRoot。
./setup.ps1 -Magpie C:\tools\magpie.exe -ConfigRoot C:\private\my-gateway -Mode ApiOnly
./start.ps1 -Magpie C:\tools\magpie.exe -ConfigRoot C:\private\my-gateway -Web
```

Cindy 登录复用目前要求 Windows 和保存登录的同一 Windows 账号。若同时有多个 Cindy profile，用 `-CindyProfile` 指定；脚本不会替你挑选账号。新用户默认读取自己已授权的全部分享，不预设发布者使用的 yan 或地区。`-Share`、`-ShareRegion` 可以显式缩小范围。重新运行配置时会保留该入口已保存的选项。

## 给分发者

只分发程序、受控打包的 plugin/Pi package 与说明；不要直接压缩工作区或个人配置目录。没有 `local.env` 要复制，也不需要把你的 `.enc` 给别人。正常调用会向所选供应商提交请求和必要鉴权；“不上传配置”指不将本机配置文件发布到源码仓库或程序包，不代表请求完全离线。

仓库已忽略本地配置和密钥文件。打包检查会拒绝程序包中的 `providers.json`、`plugin-auth.json`、`local.env`、`.enc` 等文件；Git 忽略规则不会保护强制添加或手工把整个个人目录压成 ZIP 的操作。
