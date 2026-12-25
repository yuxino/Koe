# Koe 原生字幕重启预览

保留原字幕，一起读懂两种语言。

这是 [草稿 PR #2](https://github.com/yuxino/Koe/pull/2) 中的免费浏览器版预览，不是旧 Koe 的替代升级，也还没有新商店版本。

## 已实测

- HTML5 可访问的文字字幕轨：双轨显示、播放暂停、拖动进度、停止恢复原生字幕。
- **Ego 真实浏览器入口**：临时加载原样 MV3、工具栏点击授权，本地英译中模型实际输出。无需账号、付费 API、麦克风或云翻译。测试结束后已卸载。
- **真实外站**：Wikimedia Commons 的 [1903 年公有领域无音轨版《火车大劫案》](https://commons.wikimedia.org/wiki/File:The_Great_Train_Robbery_(1903)_-_yt.webm)，识别 English 原生 CC，实际显示原文和本地生成的中文译文。

浏览器模型可能译错词，例如 caption 曾译成“标题”；英译中一次成功不代表所有语言、网站和设备都支持。YouTube 可见 CC 仍是实验性，B 站、Netflix 尚未实现。无可访问文字字幕时无法使用，请改用 [Mimi](https://github.com/yuxino/Mimi) 语音识别。

## 本地试用

在 Chromium 扩展管理中加载 `extension/` 为临时解压缩扩展（仅 `activeTab` 和 `scripting`）。从 `next/` 执行 `npm run fixture`，打开输出的本地地址，点击 Koe → Open subtitles on this tab。可选择两种原生字幕，也可手动启用浏览器本地翻译；首次可能下载免费模型。

运行 `npm ci`、`npx playwright install --with-deps chromium`、`npm run qa` 执行自动化。详见 [QA](QA.md)、[真实 Ego 验收记录](EGO-QA.md) 和 [竞品调研](site/RESEARCH.md)。`npm run package:preview` 仅生成独立预览 ZIP，不发布，不改旧版本和官网；旧用户升级、正式分发和主要网站兼容还需评审。
