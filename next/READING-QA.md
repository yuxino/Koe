# Koe 0.2.0 网页翻译实测

2026-12-26 · [安装与试用](README_ZH.md) · [English guide](README.md)

**先读正文，随时能核对。** 在英译中样本里，页面看起来翻完了，翻译却可能把「异步」说成「同步」。所以默认用双语，切换时保留阅读位置，原文和原有链接随时可用。以下是本轮实际观察、取舍和仍未解决的问题。

## 参考了什么

| 对象与证据 | 实际观察 | 在 Koe 里怎么做 |
| --- | --- | --- |
| [沉浸式翻译官方演示](https://immersivetranslate.com/zh-Hans/learn/) | 观看网页里的双语与原文切换演示，核对了译文相对原段的位置。没有安装完整扩展。 | 按段紧挨原文显示，译文沿用网页字体和配色。阅读工具可收起，Alt + J 随时对照。旧 Koe 已占用 Alt + K。 |
| [Read Frog 的页面控制](https://github.com/mengxi-ream/read-frog/blob/04dfa7415c16acc9dabab07adee677c0af1e44f6/src/entrypoints/content-runtime/host/translation-control/page-translation.ts#L851-L890) 和 [行内标记](https://github.com/mengxi-ream/read-frog/blob/04dfa7415c16acc9dabab07adee677c0af1e44f6/src/utils/host/translate/inline-atom-tokens.ts) | 阅读源码。先挂观察器，再分批找段落。监听文档根能捕获整块 body 替换。模型可能增删或移动标记。 | 视区优先，前后各预读 360 像素。按约 6 毫秒一批遍历。校验返回的标记数、顺序和空段，异常时合并链接两边的文字重译。 |
| [TWP 10.2.1.0 的网页脚本](https://github.com/FilipePS/Traduzir-paginas-web/blob/50a92116542ab93524594cc210f4bf4e5d86a925/src/contentScript/pageTranslator.js#L410-L480) 和 [还原逻辑](https://github.com/FilipePS/Traduzir-paginas-web/blob/50a92116542ab93524594cc210f4bf4e5d86a925/src/contentScript/pageTranslator.js#L1196-L1245) | 阅读源码并在 Chrome 中运行原版网页脚本。动态翻译打开时，新增段落得到处理，直接改写同一个文字节点后仍是英文。停止时保留了网站的新内容。 | 同时观察节点增删和文字改写。过期的翻译结果会被丢弃。仅当文字仍等于 Koe 写入的内容时才还原，避免覆盖网站刚做的修改。 |

TWP 测试用本地配置和消息桥代替扩展后台，开启动态翻译，语言设为中文。用带前缀的固定回包观察分组和 DOM 变化。通过 [同一篇测试文章](fixture/reading.html) 的两个按钮改写文字并新增段落，等新增段落翻完再比较。TWP 原脚本也跑了下方三份快照。它会翻译导航和部分按钮，三个快照停止后均恢复了原结构。Koe 默认跳过导航，在「整个网页」才扩大范围。两边的默认范围和分组不同，不能用分组数推算速度或费用。没有复制竞品代码、资源或打包它们的服务。

## 逐页测了什么

在 Linux Chrome Headless Shell 147、1300 × 850 视口中加载公开网页的静态副本。保留页面结构和主要样式，移除脚本、外部资源和嵌入页。GitHub 先滚到 README。以下使用固定回包，每条传入文字前加一个「译」字，以隔离模型差异。计数包含视区附近的预读，单位为标题、段落、列表项等可读块。

| 样本 | 首次显示 / 模型调用 | 跳到约 34% 的段落后累计显示 | 三次切换时最大偏移 | 切换增加调用 | 停止后正文结构 |
| --- | ---: | ---: | ---: | ---: | --- |
| [MDN · Intersection Observer](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API) | 12 / 12 | 29 | 0.31 px | 0 | 一致 |
| [GitHub · Koe README](https://github.com/yuxino/Koe) | 17 / 17 | 31 | 0.03 px | 0 | 一致 |
| [Wikipedia · Translation](https://en.wikipedia.org/wiki/Translation) | 14 / 14 | 31 | 0.34 px | 0 | 一致 |

切换前记下首个顶部位于可视区内的已翻译块，依次切到译文、原文、双语，测量同一元素的顶部坐标。停止后将正文的 `innerHTML` 与启动前逐字比较。三个样本均未在导航、代码块、按钮、表单或已有译文里再次插入译文。动态站点、嵌套滚动容器和页面底部需要单独验证。

- 维基百科的数字脚注起初被当成位置标记，导致 14 段调用了 63 次。单独保留脚注后，同样输入降为 14 次。
- GitHub 的文件列表和 README 同处一个 main。改成优先选独立且含页面主标题的长文章，并排除裁切到 1 像素的无障碍标题。
- 只要前一段在切换时刚好进入屏幕，下一次切换就可能重新选段。曾测到 53 像素偏移。现在连续切换沿用同一个段落，滚动后再重新选择。

## 换成真实模型会发生什么

另用本机 [Argos 英译中模型](https://github.com/argosopentech/argos-translate) 1.9、CTranslate2 CPU 和 SentencePiece 运行相同的阅读脚本。替换的只有翻译接口。该模型未加入安装包。译文长度和耗时会改变视区内能看到的段落数量。

| 样本 | 显示 / 模型调用 | 发现与处理 |
| --- | ---: | --- |
| 测试文章 | 7 / 7，改写和新增后共 9 次调用 | 单独翻斜体前的 “Once you” 得到“曾经你”。把整句交给模型后变成“打开窗户后…”。“field guide” 仍误作“字段指南”。可以在「译词」中改为“观鸟图鉴”，即时生效，点击可撤销。 |
| MDN | 11 / 11 | 模型把异步含义翻成了同步，技术名词也有误译。保留原文对照，不能只凭流畅程度判断对错。 |
| GitHub | 10 / 11 | 模型把 Koe 连续重复成六个“小可”，已改成保留原名。原本的简体中文链接曾变成一串下划线，现保留目标语言链接。 |
| Wikipedia | 11 / 13 | 链接密集段落丢失标记时，逐片翻译会把 “of the” 译成“会议日程和议程”。合并可读文字重试后，同样 11 段从 43 次降到 13 次，原文链接继续可用。模型仍把 Etymology 译成“伦理学”。 |

## 如何复核

在 `next/` 中执行以下命令。完整浏览器测试需要可加载扩展的 Chromium。

```sh
npm ci
npx playwright install --with-deps chromium
npm run qa
npm run package:preview
node scripts/build-reader-demo.cjs
```

- [阅读回归](qa-reading.cjs) 用固定回包验证原链接和事件、正文范围、选段、词语纠正、下载确认、失败重试、600 段跳读、整页替换、迟到回包、窄屏深色布局及离线示例。确定性的自动测试只依赖仓库内的页面。
- [扩展回归](qa-extension.cjs) 单独加载正式清单，另用只允许本机测试页的副本验证网页和视频同时工作。打包时拒绝后台脚本和常驻网站授权。无账号、无远端翻译服务，页面译文会和网站原文一样出现在页面 DOM 中。
- 再手测时，可在支持 [Chrome Translator API](https://developer.chrome.com/docs/ai/translator-api) 的桌面浏览器打开安全网页，确认语言包，选中一句后启动 Koe。滚动、切换三种模式、改词、还原并核对链接。首装下载与已缓存的语言包要分开测。
- [首轮扩展 CI](https://github.com/yuxino/Koe/actions/runs/51883896580) 中，Chrome 返回英译中语言包可下载。另在本地 Headless Shell 中点击「用 Chrome 本机翻译」，浏览器暴露了接口，等了 33 秒仍未就绪。网页阅读工具现在连续 12 秒没收到进度就提供重试，用户也可继续等。慢速下载不会被自动中断。
- 本轮未在真实用户配置中走完 Chrome 语言包首次下载与网页推理。免安装示例默认使用人工预写文本，需点第二个按钮才使用 Chrome 模型。上述独立模型的例子和脚本对照不能证明任意网站或语种的准确率。

## 0.2.1 复核 · 从 Chrome 工具栏启动

[Chrome 官方说明](https://developer.chrome.com/docs/ai/translator-api) 提到，为了保护隐私，不同网站首次创建翻译器前，同一语言对可能再次返回 `downloadable`。这个状态不能单独证明用户需要重新下载。网页和字幕现在使用「开始翻译」和按需下载说明，进度走完后等创建成功才进入翻译状态。字幕的语言检查卡住时，可以重新检查，旧请求稍后返回也不会覆盖新状态。

1. [Chrome 工具栏测试接口](https://developer.chrome.com/blog/debug-extensions-puppeteer-devtools-agents) 会触发本次操作的 `activeTab` 授权。只调 `chrome.action.openPopup()` 时，正式扩展能显示弹窗，却无法注入测试页。现用 `Extensions.triggerAction` 在一次性测试配置中打开正式扩展，再操作弹窗里的按钮。正式清单没有站点授权和测试后台。另一个副本只在本机页面上做共存和全屏测试。
2. 从 ZIP 解压后，在 Chrome for Testing 159.0.8154.6 实测选段、开启及恢复。在线 MDN、维基百科和 GitHub 的三个选段，分别有 1、11 和 1 个链接。停止后检查原段落仍连接到页面，内部 HTML 逐字一致。视频从相同工具栏入口启动，跳到 2.6 秒，双轨显示，关闭后原轨道模式恢复。以上检查无需模型输出。
3. 在当前 Linux 测试机的全新配置中，Chrome for Testing 159.0.8154.112 返回 `downloadable`，点击后 12 秒看到重试提示，等待 90 秒仍没读到中文。161.0.8219.4 在此环境返回 `unavailable`。旧版 147 的视频翻译准备也曾超时。这些结果只代表对应测试环境。
4. 换成 Google Chrome 159.0.8154.112，浏览器日志确认安装了 TranslateKit 和英译中语言包，随即报告翻译服务崩溃。这个容器没有提供进程读取的 CPU 信息。此时英译中仍返回 `downloadable`。原先只建议查网络和存储空间，现提示可以继续读原文或看原字幕。从 ZIP 实测时，已确认的语言对点一次「重试」就重新启动了翻译进程。进程再次失败，文章仍保持原样。关掉第二条视频字幕后，翻译失败时英文仍在，退出后原生轨道正常恢复。
5. 本地执行 `npm run qa:extension` 只验收入口。设 `KOE_TEST_READER=1` 要求全新配置真实产出中文，不能使用固定回包或第二条字幕替代。用 `KOE_NATIVE_CHROME` 指定 Google Chrome 可执行文件的路径，可加 `KOE_TEST_MDN=1` 检查第二个网站。需要联网，Chrome 可能下载语言包。若语言对不可用或超时，严格模式会失败。
6. GitHub Actions 优先用临时机器上的 Google Chrome 和一次性配置尝试原生翻译。若组件服务不可用，日志会显示 `NATIVE MODEL UNVERIFIED` 警告，其他回归仍继续。只有 `NATIVE ARTICLE`、`NATIVE DYNAMIC`、`NATIVE SUBTITLE` 和在线 MDN 的独立输出检查才能证明对应场景已拿到译文。设 `KOE_TEST_READER=0` 可关闭在线探测。
