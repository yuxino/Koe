<div align="center">
  <a href="docs/brand/koe-portrait.png"><img src="https://cdn.jsdelivr.net/gh/yuxino/Koe@832f02953731d1f19908f86c9e93e13019b0e602/docs/brand/koe-portrait.png" width="96" alt="Koe"></a>
  <h1>Koe</h1>
  <p>读外文网页、看视频，原文和译文一起看。</p>
  <p><a href="https://koe.yuxino.cn/">官网</a> · <a href="https://github.com/yuxino/Koe/releases/tag/v0.2.6-beta">Chrome 测试版</a> · <a href="https://github.com/yuxino/Koe/releases/tag/v1.9.6">Mac 稳定版</a></p>
  <p><a href="README.md">English</a> · <strong>简体中文</strong></p>
</div>

- **翻译网页或视频已有的字幕**，用 [Koe Beta 0.2.6](https://github.com/yuxino/Koe/releases/tag/v0.2.6-beta)。这款桌面 Chrome 扩展会保留原文。本机翻译免费，无需密钥。
- **视频没有字幕**，用 [Mac 稳定版 1.9.6](https://github.com/yuxino/Koe/releases/tag/v1.9.6)。它用 Whisper 在 Mac 上识别语音，生成字幕。

## Chrome 扩展 · Beta 0.2.6

免安装[试读一篇双语短文](https://koe.yuxino.cn/reading.html)，或[试试双语字幕](https://koe.yuxino.cn/captions.html)。短文用预写译文，无声短片自带两条字幕。要试浏览器的翻译效果，在试读页点「用 Chrome 本机翻译」。

**手动安装和更新**。先停用旧版 Koe Beta，Mac 稳定版和 Helper 可以保留。将 [Koe-Beta-0.2.6.zip](https://github.com/yuxino/Koe/releases/download/v0.2.6-beta/Koe-Beta-0.2.6.zip) 解压到新文件夹。在桌面 Chrome 打开 `chrome://extensions`，开启「开发者模式」，点「加载已解压的扩展程序」，选择含 `manifest.json` 的目录。Beta 不会自动更新或迁移设置。

- **读网页** — 打开 Koe Beta →「网页翻译」→「翻译网页」，译文就在原段落下方。选中词句，点「只翻译选中文字」。想读上下文时，点「翻译选中段落」。按 **Alt + J** 隐藏或恢复译文。暂不支持 PDF、图片和内嵌网页。
- **看视频** — 先开原字幕，再选「视频字幕」→「在当前页打开字幕」。可以选第二条已有字幕，也可以翻译第一条。按 **Alt + L**（Mac 用 **⌥ L**）切换原文和双语。YouTube 支持仍在试验中，需手动打开 CC，换视频后请重新打开 Koe。

本机翻译需要 Chrome 支持所选语言，首次使用可能需要联网下载语言包。部分 Linux 环境无法启动翻译，仍可对照视频自带的两条字幕。Beta 不会自动切换到云端，不识别语音，也不录制或上传音频。网页脚本可以读取显示在页面上的译文。

**可选的 Azure 选文翻译**。核对选文，点击「发送至 Azure 翻译」并允许访问后，Koe 才会把选文、语言对和你提供的密钥发给 Microsoft，可能产生费用。请勿发送敏感内容。密钥默认临时使用，选择保存后会以明文留在扩展存储中。

## Mac 稳定版 · 1.9.6

在 Chromium 浏览器里播放视频时，可以用这个版本从声音生成字幕。默认由 Whisper 在 Mac 上识别语音。本机翻译成简体中文需要 macOS 26 或更高版本和相应的 Apple 语言包。

### 工作方式

- **默认关闭** — 播放视频、切换页面、保存设置或打开 Koe 都不会启动字幕。只有通过 Koe 控件或右键菜单明确执行开启操作才会启动会话；开启后会跟随视频切换，直到你停止。**Alt+K** 只打开控制器。
- **本地精准（默认）** — Koe Helper 在 Mac 上运行 Whisper `large-v3`。兼容的公开 HLS 直接按媒体时间线处理；没有可用 HLS 来源时，可回退到本地标签页音频识别。
- **DashScope** — 采集标签页声音并使用云端识别，可选中文翻译；需要用户自己的 DashScope API Key。
- **同语言不重复翻译** — 默认情况下，如果能够确定字幕语言与浏览器语言一致，字幕只显示一行原文。可在侧边栏关闭这一设置；无法确定语言时，仍会尝试翻译。
- **字幕跟随播放** — 拖动进度、切换视频或进入全屏时，字幕也会更新；状态与错误不会显示在视频画面上。
- **一次为一个标签页生成字幕** — 工具栏显示全局状态，侧边栏保留近期确认字幕和诊断信息；停止后结束标签页音频采集。

### 安装

当前轻量安装支持 **Apple Silicon Mac、macOS 15 或更高版本**；安装器适配并测试过的浏览器是 [ego-lite](https://www.egolite.ai/download)。Intel Mac 暂不支持。

1. 下载并完整解压 [Koe-1.9.6-macOS-arm64.zip](https://github.com/yuxino/Koe/releases/download/v1.9.6/Koe-1.9.6-macOS-arm64.zip)。
2. 双击解压目录中的 `Install Koe.command`。如果 macOS 阻止直接打开，请按住 Control 点击文件，选择**打开**并确认一次。
3. 安装器会把扩展复制到固定的应用支持目录并打开 ego-lite；Koe 会自动出现，无需进入扩展页，也无需在重开浏览器后反复导入。

安装后可以移动或删除解压目录。安装器会为当前用户注册 ego-lite 自动恢复项，并在隔离的空任务中核对浏览器发布者、Koe 的固定身份、安装路径、版本和文件哈希。运行 `~/Library/Application Support/Koe/Disable Koe Auto-Load.command` 可停用；重新运行安装器即可再次启用。

打开视频，点击 Koe，再点击开启按钮。无需 Xcode、Swift、管理员权限或扩展 ID。下载包不包含开发构建缓存，也不包含 Whisper 模型。

首次开启本地字幕会自动下载约 626 MB 的 Whisper 模型，之后复用本机缓存。也可以在侧边栏切换到 **DashScope**，并保存自己的 API Key。

> 从 1.8.3 或更早版本升级：请移除旧 Koe、运行安装器，并重新填写旧扩展保存的 DashScope API Key。若此前手动加载过 1.9.0–1.9.4，请重新运行安装器并重启 ego-lite 一次；若旧的手动加载项仍在，请将其移除。之后更新只需重新运行安装器。

### Koe Helper

只有本地精准模式需要 Koe Helper。下载中包含两套 Apple Silicon 预编译 Helper：macOS 15–25 使用兼容版，本地识别可用但只显示原文；macOS 26+ 使用翻译版，安装所需 Apple 语言包后可做本机翻译。`Install Koe.command` 会自动选择、校验、安装并注册正确版本。

安装包里的 Koe Helper 仍是开发预览版，尚未使用 Developer ID 签名或完成 Apple 公证。Mac 扩展界面目前只有简体中文。安装器只会为通过完整性与签名结构校验的 Helper 复制件移除下载隔离标记。

安装器也会写入 Google Chrome 的兼容注册，但自动恢复只针对 ego-lite。Chrome 仍需在 `chrome://extensions` 手动加载 `~/Library/Application Support/Koe/Extension`。

需要从源码重建 Helper 的开发者才需要 Swift 6，以及 macOS 15.4 与 macOS 26 SDK。一次更新两套预编译 Helper：

```sh
scripts/update-helper-payload.sh all
./Install\ Koe.command
```

也可用 `baseline` 或 `macos26` 参数只更新其中一套。首次构建会下载 Swift 依赖。

媒体直读支持公开、未加密、非 byte-range 的 HLS VOD，以及 MPEG-TS AAC 或 CMAF/fMP4 分片。Koe 不绕过 DRM，也不读取浏览器 Cookie 或 Authorization；浏览器内部页面无法采集。没有可用 HLS 直读来源的页面可以尝试本地标签页音频回退。准确边界见 [Koe Helper 文档](helper/README_ZH.md)。

### 隐私

- **权限：**Koe 使用的浏览器权限包括所有网站访问、页面脚本、标签页音频采集、本地存储、Native Messaging、侧边栏和网络规则，用于发现媒体、显示字幕、保存设置、连接 Koe Helper 和为 DashScope 请求鉴权。只有明确执行开启操作后才会开始音频识别。
- **本地精准：**识别留在 Mac，不会发送给 DashScope。Koe 可能下载 Whisper 模型，并从原媒体服务器读取所需分片；Apple 语言包需用户另行在系统设置中安装。
- **DashScope：**标签页音频会直接发送给 DashScope 识别。翻译还会发送识别文本和最多五组近期原文/译文作为上下文；视频文件本身不会上传。
- API Key 保存在浏览器配置中，只会发往 DashScope 为请求鉴权，不会发送给 Koe Helper。近期字幕保存在浏览器会话存储中；诊断日志记录时序和错误，不保存字幕正文。

## 开发

[Beta 源码](https://github.com/yuxino/Koe/tree/v0.2.6-beta/next)单独维护。以下步骤适用于 `main` 分支的 Mac 版。

扩展使用 Manifest V3，无需构建。修改后在 `chrome://extensions` 重新加载。可选 Helper 是 `helper/` 下的 Swift Package。

```sh
for test_file in test/*.test.js; do node "$test_file" || exit 1; done
swift run --package-path helper koe-helper-core-checks
scripts/package-release.sh
```

发布脚本从空目录按运行文件白名单组装 ZIP，不会复制 `.git`、`helper/.build`、测试、文档、Swift Helper 源码或模型。生成的预览包位于 `dist/`；正式公开分发前仍需使用 Developer ID 对 Helper 签名并完成 Apple 公证。

© 2026 yuxino
