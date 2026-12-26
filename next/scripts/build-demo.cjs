const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file, encoding) => fs.readFileSync(path.join(root, file), encoding);
const base64 = file => read(file, 'base64');
const core = read('extension/core.js', 'utf8');
const content = read('extension/content.js', 'utf8');
if (/<\/script/i.test(core + content)) throw Error('Cannot embed a script end tag');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src blob:; base-uri 'none'; form-action 'none'">
<title>Koe Beta</title>
<link rel="icon" type="image/png" sizes="32x32" href="data:image/png;base64,${base64('extension/icons/icon-32.png')}">
<style>
*{box-sizing:border-box}
body{margin:0;background:#fbf9f5;color:#24202c;font:16px/1.55 system-ui,sans-serif}
main{width:min(1240px,100%);margin:auto;padding:28px;display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:32px}
header,.controls{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
header{font-size:23px;font-weight:780;letter-spacing:-.04em}
header span{font-size:13px;letter-spacing:0;font-weight:600;color:#66419e}
h1{margin:20px 0 4px;font-size:clamp(26px,3vw,38px);letter-spacing:-.04em;line-height:1.2}
h2{font-size:18px;margin:0 0 6px}
p{color:#615a6c;font-size:14px;margin:0 0 18px}
aside{margin-top:123px;padding:12px 10px;max-width:310px}
aside p+h2{margin-top:28px}
video{display:block;width:100%;aspect-ratio:16/9;border-radius:18px;background:#17141c}
#player:fullscreen video,video:fullscreen{height:100%;object-fit:contain;border-radius:0}
.controls{margin:18px 0 12px}
button{font:600 14px/1.3 system-ui,sans-serif;padding:11px 14px;border:1px solid #dfd9e7;border-radius:10px;background:#fff;color:inherit;cursor:pointer}
button:hover{border-color:#7655c0}
button:focus-visible{outline:3px solid #7655c0;outline-offset:3px}
#open{background:#66419e;color:white;border-color:#66419e}
#open:hover{background:#553584}
@media(max-width:900px){main{display:block;padding:18px}aside{margin:20px 0 0;padding:0;max-width:520px}.controls{gap:8px}button{padding:10px}}
</style>
</head>
<body>
<main>
  <section>
    <header><img src="data:image/png;base64,${base64('extension/icons/icon-128.png')}" width="36" height="36" alt="">Koe <span>Beta · ${require('../extension/manifest.json').version}</span></header>
    <h1 data-zh="安静的花园">A quiet garden</h1>
    <p data-zh="免安装体验 · 6 秒原创无声短片，内含英文和简体中文字幕。">No installation needed · Six seconds of silent video with English and Chinese captions.</p>
    <div id="player">
      <video controls playsinline preload="auto" muted poster="data:image/webp;base64,${base64('fixture/fixture.webp')}">
        <track kind="subtitles" label="English" srclang="en" default>
        <track kind="subtitles" label="简体中文" srclang="zh">
      </video>
    </div>
    <div class="controls">
      <button id="open" data-zh="打开字幕">Open subtitles</button>
      <button id="player-full" data-zh="播放器全屏">Player fullscreen</button>
      <button id="video-full" data-zh="视频全屏">Video fullscreen</button>
      <button id="pip" data-zh="画中画">Picture-in-picture</button>
    </div>
    <p role="status" id="feedback"></p>
  </section>
  <aside>
    <h2 data-zh="先看双语字幕">Try both tracks</h2>
    <p data-zh="打开字幕，第二条选「简体中文」。按 Alt + L（Mac 上用 ⌥ L）只看原文，再按一次核对中文。收起面板后也能切换。">Open subtitles and pick 简体中文 as the second track. Press Alt + L (⌥ L on Mac) to hide the second line. Press again to check your answer, even with settings closed.</p>
    <h2 data-zh="想试试本地翻译？">Try local translation</h2>
    <p data-zh="如果浏览器支持本地翻译，在面板里选好语言后手动开始。首次使用可能需要联网下载语言包。内置的两条字幕可离线使用。">If your browser supports local translation, pick a language and start it in the panel. First use may require a language pack download. Both included tracks work offline.</p>
  </aside>
</main>
<script>
${core}
</script>
<script>
// Keep the extension's entry point intact and run it only on a click.
function startKoe() {
  const result =
${content}
  return result;
}

const zh = /^zh(?:-|$)/i.test(navigator.language);
if (zh) {
  document.documentElement.lang = 'zh-CN';
  for (const el of document.querySelectorAll('[data-zh]')) el.textContent = el.dataset.zh;
}
const video = document.querySelector('video');
const player = document.querySelector('#player');
const openButton = document.querySelector('#open');
const feedback = document.querySelector('#feedback');

// Same-document blobs also work from file:// without fetching sibling files.
function media(bytes, type) {
  return URL.createObjectURL(new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], {type}));
}
video.querySelector('[srclang="en"]').src = media('${base64('fixture/en.vtt')}', 'text/vtt');
video.querySelector('[srclang="zh"]').src = media('${base64('fixture/zh.vtt')}', 'text/vtt');
video.src = media('${base64('fixture/fixture.mp4')}', 'video/mp4');

function syncPanel() {
  const active = Boolean(globalThis.KoeNativeSession);
  openButton.textContent = active ? (zh ? '停止 Koe' : 'Stop Koe') : (zh ? '打开字幕' : 'Open subtitles');
  document.querySelector('aside').hidden = active;
}
// The panel can also be closed with its own button.
new MutationObserver(syncPanel).observe(document.documentElement, {childList:true});
document.addEventListener('fullscreenchange', syncPanel);
openButton.addEventListener('click', () => {
  feedback.textContent = '';
  if (globalThis.KoeNativeSession) globalThis.KoeNativeSession.stop();
  else if (!startKoe()?.ok) feedback.textContent = zh ? '未找到字幕，请重新打开文件。' : 'No subtitle tracks found. Reopen the file.';
  syncPanel();
});

function bindMode(id, action, error) {
  document.querySelector(id).addEventListener('click', async () => {
    feedback.textContent = '';
    try { await action(); } catch { feedback.textContent = error; }
  });
}
const noFull = zh ? '无法进入全屏，请检查浏览器是否支持。' : 'Fullscreen is unavailable in this browser.';
bindMode('#player-full', () => player.requestFullscreen(), noFull);
bindMode('#video-full', () => video.requestFullscreen(), noFull);
bindMode('#pip', () => document.pictureInPictureElement === video
  ? document.exitPictureInPicture() : video.requestPictureInPicture(),
  zh ? '无法切换画中画，请先播放视频或检查浏览器是否支持。' : 'Picture-in-picture unavailable. Start the video or check browser support.');
</script>
</body>
</html>
`;
const dest = path.join(root, 'dist', 'Koe-Beta-Try.html');
fs.mkdirSync(path.dirname(dest), {recursive: true});
fs.writeFileSync(dest, html);
console.log(dest);
