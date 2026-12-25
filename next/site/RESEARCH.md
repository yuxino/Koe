# Koe 重启：竞品研究与视觉设计依据

观察日期：2026-12-24。以下区分实际公开网页/商店的界面图、网页自身动画、以及文字描述。未运行对手扩展，没有测量真实延迟，未播放包含电影、未知音轨或可能受保护音乐的视频；未复制它们的图形或源代码。

| 竞品／一手来源 | 实际视觉观察 | 文档说明与 Koe 的取舍 |
| --- | --- | --- |
| [Sublens](https://getsublens.com/) | 暗色官网，大字标题与模糊句子；切换 Features 时观察到模糊到清晰的页面视觉过渡。 | 学习场景的模糊、悬停释义及词典是有目的的学习摩擦。Koe 默认不模糊、不停顿，不让阅读原文变成任务。 |
| [DuetSub](https://chromewebstore.google.com/detail/duetsub-%E2%80%93-bilingual-subti/gacjhmmjoinbahljhhnbimhdmpafhdkg) | 第一张商店图呈现深紫面板，选择语言后有进度；第二张图呈现原文白色、第二行字幕贴近其下。 | 原生字幕优先、双语/交换和恢复。官方 [项目说明](https://github.com/semantic-craft/duetsub) 另介绍一段 27 秒模拟播放器演示：选 4 行→在草稿去掉一行→回放 3 行；未确认该 MP4 没有音轨，因此未播放。Koe 明示模型可能首次下载，不拿 100% 进度图假装系统已准备。 |
| [BilingualTube](https://chromewebstore.google.com/detail/bilingualtube/ombapcolopdeailifakdgaijhoncgpgn) | 商店静态截图分别是动画画面、开发者演讲画面；原文白色、译文暖黄，底部两行距视频原生控制近。 | 需要 CC，可选多家翻译商、涉及向服务发字幕。Koe 明示原文/译文来源，优先本地，不让字号或停留时间造成跳动。 |
| [Language Reactor](https://chromewebstore.google.com/detail/language-reactor/hoombieeljmmljlkjmnheibnpciblicm) | 视频海报可见播放器下方双语条；相邻产品截图可见右侧字幕列表、蓝色当前句、单词提示、学习控件。只看海报/截图，不播放其中电影。 | [官方帮助](https://dev.languagereactor.com/help/start/NONE) 描述单句跳转、回放、自动暂停；[适用范围](https://dev.languagereactor.com/help/where-it-works) 指明地区、原生字幕的限制。Koe 不占侧栏、不默认打断观看。 |
| [NekoCap](https://www.nekocap.com/) | 官网页首展示社区字幕卡片，语言、贡献者标识明显；编辑画面的时间轴密集，独立截图展示卡拉 OK 样式。 | 社区提供字幕及字幕编辑。Koe 初期不做社区账号、上传、分发，不下载媒体；来源标识借鉴的是清楚而非复制界面。 |

## 定位与设计
原来的 Koe 依赖 macOS Apple Silicon Helper + Whisper 模型；重启原型是免费的 Chromium 内原生字幕方案，不重复 Mimi 的系统音频识别方向。
- 一次点击开启，由用户当前标签页授权。视频无可访问字幕轨就显示原因、允许切换回原样。
- 原文和第二轨出处可见，两个有效轨道直接展示；仅有原文时使用系统支持的 Chrome 本地 Translator API 作为可选路径，浏览器模型不可用时保留原文而非默默发送到云端。[Chrome 官方文档](https://developer.chrome.com/docs/ai/translator-api) 描述支持/下载/就绪条件。
- 播放器下方和控制栏之间的布局必须留出避让区域；在播放、暂停、拖动、倍速、全屏、视频切换、长字幕时验证，不在交互过程中使字幕闪烁或跳动。
- 通用 HTML5 TextTrack 先验收；YouTube 只尝试可见原字幕 DOM，尚未在线验证；Netflix/Bilibili 不在当前支持声明，不绕过 DRM。只需浏览器主动授予标签权限，不使用通配后台网站权限。
- 官网采用原创成人动漫角色、紫色发丝与字幕形发夹、SVG 标记及克制纸白配色。角色是“帮你留住原字幕的人”而非功能占位。首屏不堆砌功能；用真实双轨示例把主张变成可体验的动作。没有 emoji 图标。
- 优势是假设：观看更轻、隐私更透明，等待扩展真实浏览器手测后再比较，不宣称全面超越。

## 动态素材验证边界
Sublens 官网页面过渡为直接观察；其播放器功能演示、DuetSub 的 27 秒录像、BilingualTube、Language Reactor 及 NekoCap 的播放过程未取得明确无音频且权利适当的可播放演示，所以未查看实际多帧。上述视觉结论仅来自真实网页和可见产品截图；此限制不是测试通过。

## 2026-12-25 · Beta 取舍

这次复核的是公开文档、维护者答复和用户反馈。没有安装竞品，不能据此比较速度或准确度。

- [沉浸式翻译的 YouTube 429 帮助](https://immersivetranslate.com/docs/youtube-subtitle-429/)区分了原字幕请求失败和播放器本身就无法显示字幕。[Dualsub 的维护者记录](https://github.com/muzuiget/dualsub-support/issues/648)也提到下载字幕可能返回错误内容。Koe 只看用户已经能看到的 CC，未开启、没有字幕和广告时分别提示。代价是无法提前翻译下一句。
- [用户反馈的扩展冲突](https://github.com/immersive-translate/immersive-translate/issues/2020)提示，即便关闭自动翻译，常驻的字幕处理仍可能影响其他工具。保留当前标签页手动启动，停止时恢复原生模式，不接管播放器的 CC 开关。
- [DualSub 的外观设置](https://github.com/QuellaMC/DualSub/blob/main/docs/en/configuration.md)提供了原站样式和自定义显示方式。Koe 先保留选原文、选第二轨和收起面板，直接视频全屏时把原生字幕交还播放器。实测中，弹层即使显示为已打开，仍可能被全屏视频挡住。
- [Chrome 本地翻译文档](https://developer.chrome.com/docs/ai/translator-api)说明了语言包检查和下载进度。[画中画文档](https://developer.chrome.com/docs/web-platform/document-picture-in-picture)区分了普通视频小窗和可放任意页面内容的文档小窗。首次使用前展示是否需要下载。普通画中画不搬动原站视频节点，小窗本身能否显示字幕按实际验证说明。

本次 [Ego 验收记录](../BETA-QA.md) 覆盖一节 YouTube 公开课的两个暂停位置，不能推及整个网站。
