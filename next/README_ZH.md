<img src="artwork/koe.png" width="120" height="120" alt="Koe">

# Koe Beta 0.1.3

把原文留在画面里，再加一条现成字幕或本地译文。这个版本在 [草稿 PR #2](https://github.com/yuxino/Koe/pull/2) 的 `next/` 里，与 Koe 1.9.6 和 Helper 分开使用。

## 免安装体验

在 `next/` 中运行 `node scripts/build-demo.cjs`，双击生成的 `dist/Koe-Beta-Try.html`。点「打开字幕」，第二条选「简体中文」，把进度拖到 2.6 秒。六秒原创无声短片、两条 WebVTT 字幕和扩展的字幕脚本都在文件里，断网也能看双语字幕。这个页面只能体验自带短片。

## 在其他网页上使用

1. 运行 `npm run package:preview`。把 `dist/Koe-Beta-0.1.3.zip` 解压到新文件夹。在允许加载未打包扩展的 Chromium 浏览器里选择含 `manifest.json` 的目录。请保留原来的 Koe 和设置。
2. 运行 `npm run fixture`，打开终端显示的本机地址。点击工具栏里的「Koe Beta」和「在当前页打开字幕」。仅使用 `activeTab` 和 `scripting` 两项权限。
3. 选原文和第二条字幕。点「收起」保留字幕，点「停止 Koe」恢复原生轨道。卸载时只移除「Koe Beta」。
4. 试本地翻译时，先选目标语言。浏览器缺少语言包时，点「下载并翻译」才开始下载。取消准备会终止本次请求，后续下载与缓存由浏览器管理。浏览器或语言组合不支持时，可以继续看原有字幕。

无需付费 API、登录、麦克风或录音，没有云翻译。模型会译错词，实测曾把 caption 译成“标题”。浏览器语言为中文时显示简体中文，其他语言显示英文。

## 支持范围

- 支持网页视频公开的原生文字字幕轨，之前在 [Wikimedia Commons](EGO-QA.md) 验证过。YouTube 先打开 CC，再在面板里选择原字幕语言。切换视频后请重新打开 Koe。只读主播放器正在显示的字幕，目前仅在两节公开课上验证，仍属实验功能。
- 标签页隐藏时，Koe 会清空叠加字幕。切回时重新读取当前句和播放器位置。跳转后如果 YouTube 仍显示上一句，译文可能稍等约半秒再出现。
- 播放器容器全屏时保留 Koe 面板。视频本身全屏时交给浏览器显示所选的原生字幕，标准画中画交回原文轨。小窗能否显示字幕取决于浏览器，退出后恢复本地翻译。
- 无字幕视频不做语音识别。未接入 B 站、Netflix、跨域内嵌播放器或私有字幕接口。音频识别可用 [Mimi](https://github.com/yuxino/Mimi)。

## 验证

在 `next/` 下运行 `npm run check` 和 `npm test`。现有浏览器 CI 使用 `npm ci`、`npx playwright install --with-deps chromium` 和 `npm run qa`。测试用的本机站点授权和脚本不会进入 ZIP。详见 [Beta 验收](BETA-QA.md)、[早期记录](QA.md)、[竞品调研](site/RESEARCH.md) 和 [English](README.md)。

本次只提供独立候选包，未上架、迁移或自动升级。旧版本、更新器及官网保持原样。
