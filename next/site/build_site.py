from pathlib import Path
from html import escape
import json

icons={
'arrow':'<path d="m5 12 14 0m-6-6 6 6-6 6"/>',
'github':'<path d="M9 19c-4 1.4-4-2-6-3m12 6v-3.84a3.3 3.3 0 0 0-.9-2.46c3.08-.34 6.32-1.51 6.32-6.84A5.3 5.3 0 0 0 19 5.2 5 5 0 0 0 18.9 1S17.73.66 15 2.48a13 13 0 0 0-7 0C5.27.66 4.1 1 4.1 1A5 5 0 0 0 4 5.2a5.3 5.3 0 0 0-1.42 3.66c0 5.33 3.24 6.5 6.32 6.84a3.3 3.3 0 0 0-.9 2.46V22"/>',
'check':'<path d="m5 12 4 4L19 6"/>',
'shield':'<path d="M12 3 5 6v6c0 4.7 2.7 7.2 7 9 4.3-1.8 7-4.3 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
'captions':'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 10h10M7 14h6"/>',
'bolt':'<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
'plus':'<path d="M12 5v14M5 12h14"/>',
'play':'<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>',
'pause':'<path d="M9 5v14M15 5v14" stroke-width="3"/>'
}
def icon(n,attrs=''):
    return f'<svg aria-hidden="true" {attrs} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">{icons[n]}</svg>'

en={
'lang':'en','title':'Koe — Keep the original. Watch in two languages.','description':'A free, viewing-first browser subtitle extension in development. Display accessible native captions together and optionally use Chrome’s local translator. No audio capture or paid key.',
'navDemo':'Demo','navWorks':'How it works','navFAQ':'FAQ','language':'中文','brandTag':'Browser subtitles','skip':'Skip to content','eyebrow':'FREE · LOCAL-FIRST · DEVELOPMENT PREVIEW','h1':'Keep the original.','h1Accent':'Watch in two languages.','heroCopy':'Koe brings accessible video captions together in one readable view. Start with the subtitle tracks already available, or choose local translation when your browser supports it. Keep watching, without a second app.',
'primary':'Try dual subtitles','secondary':'GitHub','heroNote':'Preview only. Browser and site verification still in progress.','mascotAlt':'Original Koe illustration: a friendly purple-haired interpreter holding a bilingual caption card','mascotLabel':'KOE / THE INTERPRETER','strip':['No audio capture','Existing subtitles first','No account or paid key'],
'kickerDemo':'01 / SEE THE DIFFERENCE','demoH':'One video. Two lines.','demoCopy':'Try an original silent example. The two lines are real subtitle tracks inside the sample video, not an AI transcription.',
'tab':'A quiet garden','sample':'ORIGINAL SAMPLE','play':'Play sample video','seek':'Example playback position','demoTitle':'Choose how you read','demoSub':'Change this sample while it plays.','original':'Original only','dual':'Dual subtitles','trackLabel':'Available tracks','english':'English · EN','chinese':'中文 · ZH','native':'Native VTT','selected':'Selected','unselected':'Not selected','status':'Both lines come from the example video’s own VTT tracks.',
'flowTitle':'A natural viewing flow','flow':['Open a captioned video','Pick the second language','Keep watching'],'flowDesc':['Start Koe only when you want captions on the active tab.','Use a second accessible subtitle track first. When needed, prepare a local browser translation model.','Read the lines in sync, or go back to just the original. No separate player.'],
'privacyK':'02 / PRIVACY BY DESIGN','privacyH':'Let the browser do the work.','privacyCopy':'The prototype asks only for permission to act on the active tab. It reads available text captions instead of capturing video sound. Local translation is a separate, explicit action, and there is no silent cloud fallback.',
'privacyTitle':'A lighter boundary','privacyList':['No microphone or tab audio permission.','No external translation provider configured.','No tracking, watch history, or uploaded subtitle text.','Stop Koe to restore the selected native caption modes.'],
'compatK':'03 / COMPATIBILITY','compatH':'What works today, honestly.','compatCopy':'This is the restart prototype, not the current public release. Broader website support will be listed only after real-player testing.',
'compatRows':[['HTML5 native captions','Verified with sample','Works when the active video exposes text tracks. Tested in an isolated HTML5 player; site-specific support is not yet confirmed.'],['Chrome local translation','Experimental','The browser reports EN→ZH model availability, but real model output is not yet verified. First use may download language packs.'],['YouTube visible CC','Experimental','Reads only captions already shown by the player. Live site test still pending.'],['Bilibili and Netflix','Not implemented','Do not rely on Koe for these sites yet.'],['Videos without text captions','Not supported','Koe does not transcribe audio.']],
'faqK':'04 / BEFORE YOU START','faqH':'A few honest answers.','faq':[
['Is Koe free?','The restart prototype has no paid API key, subscription or account. The built-in translation model is subject to browser and hardware support. The existing public Koe release is a different, legacy product.'],
['Can Koe translate a video without captions?','No. This version is designed to work with existing accessible text captions. It does not record, transcribe or download video audio.'],
['Which languages are supported?','Two native text tracks may be paired if the player actually provides and exposes them. Optional local translation depends on the browser’s available source/target pair. Chrome may need to download language packs before the first translation.'],
['Does it work on YouTube or Netflix?','YouTube’s visible-caption adapter is experimental and has not yet been verified against the live website. Netflix and Bilibili have not been implemented. The website will list actual support once verified.'],
['Can I install Koe now?','This page is a private development preview. The source repository contains the older product; the new implementation and sample are currently isolated for testing. No new public release or browser store listing is available yet.']],
'ctaTitle':'Stay with the video.','ctaCopy':'Explore the original silent demo while the next Koe is being built.','footer':'Koe · independent project by yuxino','footerDemo':'Demo','footerPrivacy':'Privacy','footerGit':'Source history','warning':'Private visual prototype — not a published extension or live support claim.'
}
zh={
'lang':'zh-CN','title':'Koe｜保留原字幕，不必切换播放器','description':'Koe 是正在重启的免费、以观看为先的浏览器字幕插件，可将可访问的原生字幕放在一起，按需使用 Chrome 本地翻译，不采集音频，不需要付费 Key。',
'navDemo':'体验演示','navWorks':'工作方式','navFAQ':'常见问题','language':'EN','brandTag':'浏览器字幕','skip':'跳到主要内容','eyebrow':'免费 · 本地优先 · 开发预览','h1':'保留原字幕，','h1Accent':'一起读懂两种语言。','heroCopy':'Koe 让视频中已有的字幕并排出现在一个清晰的视图里。优先使用原生字幕；浏览器支持时，可按需启用本地翻译。不用离开正在看的视频，也不用打开另一个应用。',
'primary':'体验双语字幕','secondary':'GitHub','heroNote':'开发预览，实际浏览器和网站验证仍在进行。','mascotAlt':'Koe 原创角色：持有双语字幕卡片的友好紫发翻译者','mascotLabel':'KOE / 字幕翻译者','strip':['不采集音频','优先原生字幕','无需账号或付费 Key'],
'kickerDemo':'01 / 亲自试试','demoH':'一段视频，两行字幕。','demoCopy':'使用原创无声示例体验。两行文字来自视频中的真实 VTT 字幕轨，不是 AI 生成的语音转录。',
'tab':'安静的花园','sample':'原创示例','play':'播放示例视频','seek':'示例视频播放位置','demoTitle':'选择阅读方式','demoSub':'播放时也能切换。','original':'仅原文','dual':'双语字幕','trackLabel':'可用字幕轨','english':'English · EN','chinese':'简体中文 · ZH','native':'原生 VTT','selected':'已选中','unselected':'未选中','status':'两行字幕均来自示例视频自带的 VTT 字幕轨。',
'flowTitle':'不打断观看的流程','flow':['打开带字幕的视频','选择第二种语言','继续观看'],'flowDesc':['想看字幕时，才在当前标签页开启 Koe。','优先选用可访问的第二轨字幕；需要时准备浏览器本地翻译模型。','两行字幕跟随视频播放，也可以切回单行原文。'],
'privacyK':'02 / 本地优先','privacyH':'让浏览器完成工作。','privacyCopy':'当前原型仅申请操作主动开启的标签页，不录制视频声音，而是读取可访问的文字字幕。本地翻译需要明确开启，不会悄悄切换到云端服务。',
'privacyTitle':'更少权限，更清楚的边界','privacyList':['不申请麦克风或标签页音频权限。','未配置外部翻译服务商。','无追踪、观看记录或字幕文本上传。','关闭 Koe 后可恢复所选的原生字幕轨状态。'],
'compatK':'03 / 适用范围','compatH':'如实说明当前能力。','compatCopy':'这是重启中的原型，并非当前公开版本。更多网站的支持将在真实播放器验证后列出。',
'compatRows':[['HTML5 原生字幕','原生夹具已验证','视频须提供可访问的文字字幕轨；已在隔离 HTML5 播放器验证，具体网站待验收。'],['Chrome 本地翻译','实验性','浏览器报告英译中模型可下载，实际模型输出尚未验证，首次使用可能下载语言包。'],['YouTube 可见 CC','实验性','仅读取已在播放器显示的字幕，仍待真实网站验证。'],['B 站、Netflix','尚未实现','暂时不要将 Koe 用于这些网站。'],['无文字字幕的视频','不支持','Koe 不做音频转录。']],
'faqK':'04 / 开始之前','faqH':'几个常见问题。','faq':[
['Koe 免费吗？','重启原型无需付费 API Key、订阅或账号。浏览器自带翻译模型受浏览器和设备支持限制。现有公开的 Koe 是不同的旧版产品。'],
['能翻译完全没有字幕的视频吗？','不能。这一版本面向已有且可访问的文字字幕，不录音、不转录，也不下载视频音频。'],
['支持哪些语言？','如果播放器提供并公开两条可访问的原生字幕轨，就能选择组合。本地翻译取决于浏览器实际可用的源语言和目标语言，首次翻译可能需要下载语言包。'],
['支持 YouTube、Netflix 吗？','YouTube 的可见字幕适配目前是实验性的， chưa 未进行真实网站验证。Netflix 和 B 站尚未实现，实际支持范围会在测试后更新。'],
['现在可以安装 Koe 吗？','这是私有开发预览。GitHub 仓库包含此前的旧版产品；新实现和示例目前隔离测试，尚无新公开版本或商店安装链接。']],
'ctaTitle':'不必离开视频。','ctaCopy':'新版 Koe 开发中，先体验原创无声示例。','footer':'Koe · yuxino 独立项目','footerDemo':'演示','footerPrivacy':'隐私','footerGit':'源码历史','warning':'私有视觉原型，非已发布扩展或真实网站支持承诺。'
}
zh['faq'][3][1]=zh['faq'][3][1].replace(' chưa ','')
def render(d,base):
    canon='https://koe.yuxino.cn/'+('zh/' if d['lang']=='zh-CN' else '')
    locale_link='../' if d['lang']=='zh-CN' else 'zh/'
    alt='https://koe.yuxino.cn/zh/'
    schema=json.dumps({"@context":"https://schema.org","@type":"WebSite","name":"Koe","url":"https://koe.yuxino.cn/","inLanguage":["en","zh-CN"],"description":d['description']},ensure_ascii=False).replace('</','<\\/')
    faq=''.join(f'<details><summary>{escape(q)}{icon("plus")}</summary><p>{escape(a)}</p></details>' for q,a in d['faq'])
    flow=''.join(f'<article class="step"><span class="step-tag">0{i+1} /</span><h3>{escape(title)}</h3><p>{escape(d["flowDesc"][i])}</p></article>' for i,title in enumerate(d['flow']))
    privacy=''.join(f'<li>{icon("check")}<span>{escape(x)}</span></li>' for x in d['privacyList'])
    compat=''.join(f'<div class="compat-item"><strong>{escape(title)}</strong><span class="badge{(" native" if i==0 else "")}">{escape(status)}</span><p>{escape(detail)}</p></div>' for i,(title,status,detail) in enumerate(d['compatRows']))
    strip=''.join(f'<span>{icon(n)}{escape(x)}</span>' for n,x in zip(['shield','captions','bolt'],d['strip']))
    return f'''<!doctype html>
<html lang="{d['lang']}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(d['title'])}</title><meta name="description" content="{escape(d['description'])}"><meta name="robots" content="noindex,nofollow">
<link rel="canonical" href="{canon}"><link rel="alternate" hreflang="en" href="https://koe.yuxino.cn/"><link rel="alternate" hreflang="zh-CN" href="{alt}"><link rel="alternate" hreflang="x-default" href="https://koe.yuxino.cn/">
<meta property="og:type" content="website"><meta property="og:title" content="{escape(d['title'])}"><meta property="og:description" content="{escape(d['description'])}"><meta property="og:url" content="{canon}"><meta name="theme-color" content="#fbf9f5">
<link rel="icon" href="{base}assets/koe-mark.svg" type="image/svg+xml"><link rel="stylesheet" href="{base}styles.css"><script type="application/ld+json">{schema}</script>
</head><body><a class="skip" href="#main">{d['skip']}</a>
<header class="header wrap"><a class="brand" href="{base or './'}"><img src="{base}assets/koe-mark.svg" alt="" width="36" height="36"><span>Koe</span><small>{d['brandTag']}</small></a><nav aria-label="{('主导航' if d['lang']=='zh-CN' else 'Primary navigation')}" class="nav"><a class="nav-link" href="#demo">{d['navDemo']}</a><a class="nav-link secondary-nav" href="#privacy">{d['navWorks']}</a><a class="nav-link secondary-nav" href="#faq">{d['navFAQ']}</a><a class="language" data-locale-link href="{locale_link}" hreflang="{('en' if d['lang']=='zh-CN' else 'zh-CN')}" lang="{('en' if d['lang']=='zh-CN' else 'zh-CN')}">{d['language']}</a><details class="mobile-nav"><summary aria-label="{('菜单' if d['lang']=='zh-CN' else 'Menu')}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M5 12h14M5 17h14"/></svg></summary><div class="mobile-nav-panel"><a href="#privacy">{d['navWorks']}</a><a href="#faq">{d['navFAQ']}</a></div></details></nav></header>
<main id="main" class="wrap" tabindex="-1">
<section class="hero" aria-labelledby="hero-title"><div class="hero-content"><div class="eyebrow"><span class="marker"></span>{d['eyebrow']}</div><h1 id="hero-title">{d['h1']}<em>{d['h1Accent']}</em></h1><p>{escape(d['heroCopy'])}</p><div class="actions"><a class="btn btn-primary" href="#demo">{d['primary']}{icon('arrow')}</a><a class="btn btn-secondary" href="https://github.com/yuxino/Koe">{icon('github')}{d['secondary']}</a></div><div class="hero-note">{icon('shield')}{d['heroNote']}</div></div><div class="mascot-panel"><img class="mascot" src="{base}assets/koe-mascot.webp" alt="{escape(d['mascotAlt'])}" width="816" height="900" fetchpriority="high"><span class="character-caption">{d['mascotLabel']}</span></div></section>
<div class="status-strip">{strip}</div>
<section id="demo" class="section" aria-labelledby="demo-title"><div class="section-head"><div><span class="kicker">{d['kickerDemo']}</span><h2 id="demo-title">{d['demoH']}</h2></div><p>{escape(d['demoCopy'])}</p></div>
<div class="demo" data-demo><div class="watch"><div class="browserbar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="tab-label">{d['tab']}</span><span class="meta">{d['sample']}</span></div>
<div class="frame"><video muted playsinline preload="metadata" src="{base}assets/garden.mp4" poster="{base}assets/garden.webp" aria-label="{d['tab']}"><track kind="subtitles" srclang="en" label="English" src="{base}assets/en.vtt"><track kind="subtitles" srclang="zh" label="简体中文" src="{base}assets/zh.vtt"></video><div class="cues" aria-live="off"><span class="cue" lang="en" data-original>The window looks out onto a quiet garden.</span><span class="cue secondary" lang="zh-CN" data-translated>窗外是一座安静的花园。</span></div></div>
<div class="playbar"><button type="button" class="icon-button" data-play aria-label="{d['play']}">{icon('play','data-play-icon')}{icon('pause','data-pause-icon hidden')}</button><input class="seek" type="range" min="0" max="6" step=".05" value="0" aria-label="{d['seek']}"><span class="time" data-time>0:00 / 0:06</span></div></div>
<div class="demo-controls"><h3 class="demo-control-title">{d['demoTitle']}</h3><p class="demo-control-sub">{d['demoSub']}</p><div class="choices" role="group" aria-label="{d['demoTitle']}"><button class="switch" type="button" aria-pressed="false" data-mode="original">{d['original']}</button><button class="switch" type="button" aria-pressed="true" data-mode="dual">{d['dual']}</button></div><span class="small-label">{d['trackLabel']}</span><div class="trackrow"><span>{d['english']}</span><span class="badge native">{d['native']}</span></div><div class="trackrow"><span>{d['chinese']}</span><span class="badge" data-track-status>{d['selected']}</span></div><div class="demo-feedback">{icon('captions')}<span data-status role="status">{escape(d['status'])}</span></div></div></div>
<noscript><p>{('已展示第一条原生字幕。启用 JavaScript 可播放及切换演示。' if d['lang']=='zh-CN' else 'The first native caption is shown above. Enable JavaScript to play and switch the sample.')}</p></noscript>
<div class="flow" aria-label="{d['flowTitle']}">{flow}</div></section>
<section id="privacy" class="section split" aria-labelledby="privacy-title"><div class="copy"><span class="kicker">{d['privacyK']}</span><h2 id="privacy-title">{d['privacyH']}</h2><p>{escape(d['privacyCopy'])}</p></div><aside class="privacy-panel"><h3>{d['privacyTitle']}</h3><ul>{privacy}</ul></aside></section>
<section id="compatibility" class="section" aria-labelledby="compat-title"><div class="section-head"><div><span class="kicker">{d['compatK']}</span><h2 id="compat-title">{d['compatH']}</h2></div><p>{escape(d['compatCopy'])}</p></div><div class="compat">{compat}</div></section>
<section id="faq" class="section" aria-labelledby="faq-title"><span class="kicker">{d['faqK']}</span><h2 id="faq-title">{d['faqH']}</h2><div class="faq">{faq}</div></section>
<section class="cta"><div><h2>{d['ctaTitle']}</h2><p>{d['ctaCopy']}</p></div><a class="btn btn-primary" href="#demo">{d['primary']}{icon('arrow')}</a></section>
</main><footer class="footer wrap"><div><a class="brand" href="{base or './'}"><img src="{base}assets/koe-mark.svg" alt="" width="29" height="29">Koe</a><p>{d['footer']}</p><p class="preview-warning">{d['warning']}</p></div><nav aria-label="{('页脚导航' if d['lang']=='zh-CN' else 'Footer navigation')}"><a href="#demo">{d['footerDemo']}</a><a href="#privacy">{d['footerPrivacy']}</a><a href="https://github.com/yuxino/Koe">{d['footerGit']}</a><a data-locale-link href="{locale_link}">{d['language']}</a></nav></footer>
<script defer src="{base}assets/caption-core.js"></script><script defer src="{base}demo.js"></script></body></html>'''
Path('index.html').write_text(render(en,''),encoding="utf-8")
Path('zh/index.html').write_text(render(zh,'../'),encoding="utf-8")
