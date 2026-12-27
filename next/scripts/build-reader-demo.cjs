// Build an offline reader with the exact release scripts. The optional browser
// model route is independent of the labelled, hand-written parallel text.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"..");
const read = file => fs.readFileSync(path.join(root,file),"utf8");
const icon = fs.readFileSync(path.join(root,"extension/icons/icon-128.png")).toString("base64");
const version = require("../extension/manifest.json").version;
const scripts = ["core","reader","page-dom","source-pool","page-session","lookup","page"].map(name => read("extension/"+name+".js"));
if (scripts.some(source => /<\/script/i.test(source))) throw Error("Unexpected script end tag");
const fixture = read("fixture/reading.html");
const body = fixture.slice(fixture.indexOf("<main>"),fixture.indexOf("<aside>"))
  .replace(/    <p lang="zh">.*\n    <p translate="no">.*\n/,"");
const events = fixture.split("<script>")[1].split("</script>")[0];
const words = {
  "field guide":"野外指南",
  "open the window":"推开窗",
  "bird":"鸟",
  "A walk at sunrise":"日出时，去散步",
  "Once you open the window, listen for the first bird.":"推开窗，听听第一声鸟鸣。",
  "Read the [1]field guide[2] before your next walk. Press [3] to search for a bird.":"下次散步前，翻一翻[1]野外指南[2]。按 [3] 搜索鸟名。",
  "The small grey bird under the tree is singing.":"树下的灰色小鸟正在唱歌。",
  "The bird has flown away.":"小鸟已经飞走了。",
  "What to bring":"带些什么",
  "Take a small notebook and a pencil.":"带上一本小笔记本和一支铅笔。",
  "Leave your phone in your pocket.":"手机就放在口袋里吧。",
  "A second bird is building a nest.":"另一只鸟正在筑巢。"
};
const html = [
'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'">',
'<title>Koe · A walk at sunrise</title><link rel="icon" href="data:image/png;base64,' + icon + '">',
fixture.slice(fixture.indexOf("<style>"),fixture.indexOf("</style>")),
'body{max-width:740px}header,footer{font:14px/1.65 system-ui,sans-serif}.brand,.bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}',
'.brand{font-size:24px;font-weight:750;letter-spacing:-.04em}.brand span{color:var(--accent);font-size:12px;letter-spacing:.02em}',
'.brand img{border-radius:12px}header{border-bottom:1px solid var(--line);padding-bottom:20px}header p,footer{color:light-dark(#63596f,#ccc2dc)}',
'button{background:light-dark(white,#282232)}button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}.bar button[aria-pressed=true]{background:var(--accent);color:light-dark(white,#241833);border-color:var(--accent)}',
'footer{margin-top:20px}li+li{margin-top:12px}#feedback{margin:12px 0 0;font-size:13px}#feedback strong{color:var(--accent)}html{scroll-padding-top:12px}</style>',
'<header translate="no"><div class="brand"><img width="44" height="44" alt="" src="data:image/png;base64,'+icon+'">koe <span>Beta '+version+'</span></div>',
'<p data-zh="双语示例使用预写译文，断网也能看。也可以让 Chrome 在本机翻译这篇文章，首次可能需要下载语言包。">Read the hand-written bilingual sample offline or try Chrome’s on-device translation. Your browser may need a language pack.</p>',
'<div class="bar"><button aria-pressed="false" id="sample" data-zh="打开双语示例">Open bilingual sample</button><button aria-pressed="false" id="local" data-zh="用 Chrome 本机翻译">Use Chrome translation</button></div>',
'<p role="status" id="feedback"></p></header>',body,
'<aside translate="no"><button id="update" data-zh="改写观察记录">Change the observation</button><button id="more" data-zh="再添一条笔记">Add a note</button></aside>',
'<footer translate="no" data-zh="选中译文中的一个词，点「译词」就能修改。按 Alt + J 对照原文。关闭阅读工具后，本次修正也会清除。">Select a translated word and open Terms to change it. Press Alt + J to check the original. Closing the reader clears corrections.</footer>',
...scripts.map(script=>"<script>\n"+script+"\n</script>"),"<script>",
events,
"const translations = new Map(Object.entries("+JSON.stringify(words)+"));",
"const zh = /^zh(?:-|$)/i.test(navigator.language);",
'if (zh) for (const el of document.querySelectorAll("[data-zh]")) el.textContent=el.dataset.zh;',
'const sample={sample:true,availability:async()=>"available",create:async()=>({translate:async text=>translations.get(text) || ""})};',
'const options={from:"en", to:"zh", scope:"article", mode:"dual"};',
'const feedback=document.querySelector("#feedback"), offline=document.querySelector("#sample"), local=document.querySelector("#local");',
'let source=null;',
'function reflect(){',
'  if (!globalThis.KoePage) source=null;',
'  offline.setAttribute("aria-pressed",String(source===offline));',
'  local.setAttribute("aria-pressed",String(source===local));',
'  const result=document.querySelector("article [data-koe-line]");',
'  if (source===local && result) local.dataset.rendered="true";',
'  feedback.textContent=!source ? (zh?"选择一种方式，读下面这篇短文。":"Choose how to read the article below.") :',
'    source===offline ? (zh?"预写译文 · 选中 field guide，点「翻译」查看示例。":"Hand-written sample · Select field guide, then choose Translate.") :',
'    local.dataset.rendered ? (zh?"Chrome 本机译文 · 选中英文单词或短句，点「翻译」。":"Translated on this device · Select an English word or phrase, then choose Translate.") :',
'    (zh?"已选择本机翻译。准备进度和重试选项见阅读工具。":"On-device translation selected. See the reading controls for setup and retry options.");',
'}',
'function launch(useSample){',
'  const next=useSample ? offline : local;',
'  if (source===next && globalThis.KoePage){ KoePage.show(); return; }',
'  delete local.dataset.rendered;',
'  source=next;',
'  KoeStartPage(options,useSample ? sample : globalThis.Translator);',
'  reflect();',
'}',
'new MutationObserver(reflect).observe(document.documentElement,{childList:true});',
'new MutationObserver(reflect).observe(document.querySelector("article"),{childList:true,subtree:true});',
'offline.onclick=()=>launch(true);',
'local.onclick=()=>launch(false);',
'reflect();',
'</script></html>'
].join("\n");
const output = path.join(root,"dist","Koe-Reading-"+version+".html");
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,html);
console.log(output);
