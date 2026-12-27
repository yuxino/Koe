// A local copy of the feed fixture with the same scripts as the toolbar reader.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"..");
const read = file => fs.readFileSync(path.join(root,file),"utf8");
const version = require("../extension/manifest.json").version;
const icon = fs.readFileSync(path.join(root,"extension/icons/icon-128.png")).toString("base64");
const scripts = ["core","reader","page-dom","source-pool","page-session","lookup","page"]
  .map(name => read("extension/"+name+".js"));
if (scripts.some(source => /<\/script/i.test(source))) throw Error("Unexpected script end tag");

function setup() {
  const zh = /^zh(?:-|$)/i.test(navigator.language);
  const t = (en,cn) => zh ? cn : en;
  const bar = document.querySelector("#demo");
  const button = bar.querySelector("button");
  const hint = bar.querySelector("[role=status]");
  bar.lang = zh ? "zh-CN" : "en";
  function reflect() {
    const active = Boolean(globalThis.KoePage);
    button.textContent = active ? t("Stop and restore","停止并恢复原文") : t("Translate on device","本机翻译整页");
    hint.textContent = active
      ? t("Try New post or Change topic. Press Alt + J to compare the original.",
          "试试新增帖子或切换话题。按 Alt + J 对照原文。")
      : t("Sample feed. Chrome may ask you to download language packs. Use sample data only.",
          "模拟信息流。Chrome 可能提示下载语言包，请勿填写真实信息。");
  }
  button.addEventListener("click",event => {
    if (!event.isTrusted) return;
    if (globalThis.KoePage) globalThis.KoePage.stop();
    else globalThis.KoeStartPage({from:"en",to:"zh",scope:"page",mode:"dual"});
    reflect();
  });
  // Closing the reader itself should also make the demo ready for another run.
  new MutationObserver(reflect).observe(document.documentElement,{childList:true});
  reflect();
}

const fixture = read("fixture/feed.html");
const policy = "default-src 'none'; connect-src 'none'; img-src data:; script-src 'unsafe-inline'; " +
  "style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";
const bar = `<div id="demo" translate="no">
  <img width="40" height="40" alt="" src="data:image/png;base64,${icon}">
  <div><strong>Koe Beta ${version} · English → 简体中文</strong><div role="status"></div></div>
  <button type="button" id="local"></button>
</div>`;
const css = `
#demo{max-width:1160px;margin:auto;display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:16px 20px;border-bottom:1px solid #dbd3e7;font-size:14px}
#demo>div{flex:1 1 280px}#demo [role=status]{color:#62596c;font-size:13px}
#local{background:#6941a5;color:white;font-weight:600;min-height:42px;border:0}
#local:focus-visible{outline:2px solid #6941a5;outline-offset:3px}
@media(max-width:480px){#local{width:100%}#demo>div{flex-basis:180px}}
`;
const html = fixture
  .replace('<meta charset="utf-8">',match => match+'\n<meta http-equiv="Content-Security-Policy" content="'+policy+'">')
  .replace("</style>",() => css+"</style>")
  .replace("<header>",() => bar+"\n<header>")
  .replace("</html>",() => [...scripts,"("+setup.toString()+")();"].map(js => "<script>\n"+js+"\n</script>").join("\n")+"\n</html>");
if (!html.includes(policy) || !html.includes(bar) || !html.includes(setup.toString())) throw Error("Unexpected feed markup");
const output = path.join(root,"dist","Koe-Beta-"+version+"-Feed.html");
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,html);
console.log(output);
