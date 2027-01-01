"use strict";
// Size the real action independently of its initial, often tiny viewport.
// Once the browser has painted the preferred width, allow a constrained
// or zoomed window to reflow. A normal tab never needs the sizing pass.
if (chrome.extension?.getViews({type:"popup"}).includes(window)) {
  document.documentElement.classList.add("measuring");
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.documentElement.classList.remove("measuring");
  }));
}
const $ = id => document.querySelector("#" + id);
const zh = /^zh(?:-|$)/i.test(navigator.language);
const t = (en, cn) => zh ? cn : en;
// The popup only needs the language catalogue; paragraph planning stays in the page.
const {languages, language} = globalThis.KoeNativeCore;
const start = $("start"), stop = $("stop"), status = $("status"), translate = $("translate");
const from = $("from"), to = $("to"), scope = $("scope"), mode = $("mode");
const web = $("web"), video = $("video"), restore = $("restore");
const lookup = $("lookup");
const blocked = t("Koe can’t access this page. Open a regular web tab and try again.",
  "Koe 无法访问此页。请在普通网页标签页中重试。");
if (zh) {
  document.documentElement.lang = "zh-CN";
  for (const el of document.querySelectorAll("[data-zh]")) el.textContent = el.dataset.zh;
  $("swap").title = $("swap").ariaLabel = "交换语言";
}
const hint = status.textContent;
const sameLanguage = t("Source and target match. Choose a different language.",
  "原文和译文语言相同，请更改其中一种。");
const pairHint = () => from.value === to.value ? sameLanguage : hint;
let manualSource = false;
let current = null, captions = false, interacted = false, newSelection = false, hasCard = false;
for (const [value, name] of Object.entries(languages)) {
  for (const select of [from, to]) {
    const option = new Option(name, value);
    option.lang = value;
    option.dir = "auto";
    select.add(option);
  }
}
function showChoices() {
  for (const [field, name] of [[from, $("fromName")], [to, $("toName")]]) {
    name.lang = field.value;
    name.textContent = languages[field.value] || "";
  }
  $("scopeName").textContent = scope.selectedOptions?.[0]?.label || "";
  $("modeName").textContent = mode.selectedOptions?.[0]?.label || "";
}
function defaults(source) {
  from.value = source || "en";
  const preferred = language(navigator.language) || "en";
  let savedTarget;
  try {
    savedTarget = language(localStorage.getItem("target"));
    mode.value = localStorage.getItem("mode") === "only" ? "only" : "dual";
  } catch { /* Preferences are optional. */ }
  // Only choose an alternate on first use. Detection must respect a saved target.
  const alternate = from.value === "en" ? "zh" : "en";
  to.value = savedTarget || (preferred !== from.value ? preferred : alternate);
  showChoices();
}
function matches() {
  return current && !current.needsSource && manualSource === Boolean(current.manualSource) && !(newSelection && scope.value === "selection") &&
    current.from === from.value && current.to === to.value && current.scope === scope.value;
}
function showPage(active) {
  $("reading").hidden = !active;
  $("captions").hidden = active;
  web.setAttribute("aria-pressed", String(active));
  video.setAttribute("aria-pressed", String(!active));
  status.textContent = active ? pairHint() : hint;
  if (active && current?.ready && matches()) {
    status.textContent = current.count === 0 && !current.missing?.length && current.mode !== "original"
      ? t("No translations yet. Check From and the translation scope.", "暂无译文，请核对原文语言和翻译范围。")
      : t(current.count + " translated · Alt + J toggles the original.", "已翻译 " + current.count + " 段 · Alt + J 对照原文。");
  }
}
function refresh() {
  showChoices();
  restore.hidden = !current;
  stop.hidden = !captions && !current && !hasCard;
  lookup.hidden = !newSelection;
  start.textContent = captions ? t("Show subtitle settings","展开字幕设置") : t("Open subtitles on this tab","在当前页打开字幕");
  if (matches()) {
    translate.textContent = current.ready && current.mode !== mode.value
      ? t("Apply reading mode","切换阅读模式") : t("Show reading controls","展开阅读工具");
  } else if (scope.value === "selection") {
    translate.textContent = t("Translate selected paragraphs","翻译选中段落");
  } else {
    translate.textContent = scope.value === "page" ? t("Translate full page","翻译整页") : t("Translate main content","翻译正文");
  }
}
const activeTab = async () => {
  const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
  return Number.isInteger(tab?.id) && tab.id >= 0 ? {tabId:tab.id} : null;
};
async function run(target, func, args = []) {
  return (await chrome.scripting.executeScript({target,func,args}))[0]?.result;
}

// Serialized into the active tab. Check geometry only, never captions or text.
function inspectTab() {
  const page=globalThis.KoePage?.state(), captions=Boolean(globalThis.KoeNativeSession);
  const selection=getSelection()?.isCollapsed===false;
  let frames=12;
  function hasPlayer(doc,depth=0) {
    if (!doc?.defaultView) return false;
    const {innerWidth:w,innerHeight:h}=doc.defaultView;
    if (w<300 || h<150) return false;
    function large(node) {
      const r=node.getBoundingClientRect();
      return Math.min(r.right,w)-Math.max(r.left,0)>=300 && Math.min(r.bottom,h)-Math.max(r.top,0)>=150 &&
        node.checkVisibility?.({opacityProperty:true,visibilityProperty:true})!==false;
    }
    if ([...doc.querySelectorAll("video")].some(large)) return true;
    // Follow only hit-tested hosts, with the same bounds as caption discovery.
    const seen=new Set(), cols=Math.min(12,Math.ceil(w/150)), rows=Math.min(9,Math.ceil(h/96));
    for (let i=0;i<cols;i++) for (let j=0;j<rows;j++) {
      const x=(i+.5)*w/cols,y=(j+.5)*h/rows;
      let node=doc.elementFromPoint(x,y);
      for (let n=0;node?.shadowRoot && n<6;n++) {
        const root=node.shadowRoot;
        if (!seen.has(root) && [...root.querySelectorAll("video")].some(large)) return true;
        seen.add(root);
        const next=root.elementFromPoint?.(x,y);
        if (next===node) break;
        node=next;
      }
      if (node?.localName!=="iframe" || depth>=3 || !frames || seen.has(node)) continue;
      seen.add(node);
      if (!large(node)) continue;
      const child=node.contentDocument; // null for cross-origin or opaque frames
      if (child) {
        frames--;
        if (hasPlayer(child,depth+1)) return true;
      }
    }
    return false;
  }
  return {lang:document.documentElement.lang, selection, lookup:Boolean(globalThis.KoeLookup?.active),
    page, captions, video:!selection && !page && !captions && hasPlayer(document)};
}

// A slow tab probe can return while the reader is using a native picker.
const choosing = () => [from,to,scope,mode,$("swap"),translate].includes(document.activeElement);
async function inspect() {
  try {
    const target = await activeTab();
    if (!target) return;
    const info = await run(target, inspectTab);
    if (!info || interacted) return;
    current = info.page;
    captions = info.captions;
    hasCard = info.lookup;
    newSelection = info.selection;
    $("selection").hidden = !(info.selection || current?.scope === "selection");
    if (choosing()) { refresh(); return; }
    if (current) {
      manualSource = Boolean(current.manualSource);
      from.value = (current.needsSource && language(info.lang)) || current.from;
      to.value = current.to;
      scope.value = info.selection ? "selection" : current.scope;
      mode.value = current.mode === "only" ? "only" : "dual";
    } else {
      if (info.selection) scope.value = "selection";
      defaults(language(info.lang));
    }
    refresh();
    showPage(Boolean(current || info.selection || !(info.video || captions)));
    if ((!current || current.needsSource) && !language(info.lang)) {
      // A paused reader may still show the previous article's language.
      if (current) $("checkSource").hidden = false;
      let detected;
      try { detected = language(await chrome.tabs.detectLanguage(target.tabId)); }
      catch { /* Keep the manual choices available if the browser cannot tell. */ }
      if (interacted || choosing()) return;
      if (detected) {
        if (current) {
          from.value = detected;
          showChoices();
          $("checkSource").hidden = true;
        } else defaults(detected);
        if (!$("reading").hidden) status.textContent = pairHint();
      } else $("checkSource").hidden = false;
    }
  } catch { /* The user's chosen action reports any actual access failure. */ }
}
defaults("en");
showPage(true);
inspect();

async function onTab(message, action) {
  interacted = true;
  const controls = [start, stop, translate, restore, from, to, scope, mode, $("swap"), web, video, lookup, $("azureOpen")];
  controls.forEach(c => { c.disabled = true; });
  status.textContent = message;
  try {
    const target = await activeTab();
    if (!target) {
      status.textContent = t("Open a video tab or web page first.","请先打开视频或网页。");
      return;
    }
    status.textContent = await action(target);
  } catch {
    status.textContent = blocked;
  } finally {
    controls.forEach(c => { c.disabled = false; });
    refresh();
  }
}
web.addEventListener("click", () => { interacted = true; showPage(true); });
video.addEventListener("click", () => { interacted = true; showPage(false); });
function changedChoice(sourceChanged, rememberTarget) {
  interacted = true;
  if (sourceChanged) {
    manualSource = true;
    $("checkSource").hidden = true;
  }
  if (rememberTarget) {
    try { localStorage.setItem("target", to.value); } catch { /* Optional. */ }
  }
  status.textContent = pairHint();
  refresh();
}
for (const select of [from,to,scope,mode]) select.addEventListener("change", event => {
  changedChoice(select === from, select === to && event?.isTrusted);
});
$("swap").addEventListener("click", event => {
  [from.value, to.value] = [to.value, from.value];
  changedChoice(true, event?.isTrusted);
});

lookup.addEventListener("click", () => onTab(t("Checking selection…","正在检查选区…"), async target => {
  if (from.value === to.value) return sameLanguage;
  await chrome.scripting.executeScript({target,files:["core.js","lookup.js"]});
  const result = await run(target, pair => globalThis.KoeLookup.open(pair), [{from:from.value,to:to.value}]);
  if (!result?.ok) return result?.reason || blocked;
  window.close();
  return t("See the translation beside the selection.","译文在选区旁。");
}));

translate.addEventListener("click", () => onTab(t("Preparing translation…","正在准备翻译…"), async target => {
  if (from.value === to.value) return sameLanguage;
  const options = {from:from.value, to:to.value, mode:mode.value, scope:scope.value};
  if (manualSource) options.manualSource = true;
  let result;
  if (matches()) {
    result = await run(target, next => {
      if (!globalThis.KoePage) return;
      globalThis.KoePage.switchMode(next);
      globalThis.KoePage.show();
      return {ok:true};
    }, [options.mode]);
  }
  if (!result) {
    await chrome.scripting.executeScript({target, files:["core.js","reader.js","page-dom.js","source-pool.js","page-session.js","lookup.js","page.js"]});
    result = await run(target, config => globalThis.KoeStartPage(config), [options]);
  }
  if (!result?.ok) return result?.reason || blocked;
  try {
    localStorage.setItem("target", options.to);
    localStorage.setItem("mode", options.mode);
  } catch { /* Do not block translation if preferences are disabled. */ }
  current = options;
  window.close();
  return t("Use the reading controls on the page.","请在网页上使用阅读工具。");
}));
restore.addEventListener("click", () => onTab(t("Restoring…","正在恢复…"), async target => {
  await run(target, () => globalThis.KoePage?.stop());
  current = null;
  hasCard = false;
  return t("Page restored.","已恢复原文。");
}));
start.addEventListener("click", () => onTab(t("Looking for captions…","正在查找字幕…"), async target => {
  if (captions && await run(target, () => globalThis.KoeNativeSession?.show?.())) {
    window.close();
    return t("Koe is open.","已展开字幕设置。");
  }
  await chrome.scripting.executeScript({target, files:["core.js"]});
  const [frame] = await chrome.scripting.executeScript({target, files:["content.js"]});
  if (frame?.result?.ok) {
    captions = true;
    window.close();
    if (frame.result.picking) return t("Choose a video on the page.","请在网页上选择一个视频。");
    return t("Koe is open. Choose languages in the video panel.","Koe 已打开，请在视频面板中选择语言。");
  }
  return frame?.result?.reason || t("Turn on captions in the player and try again.","请在播放器里开启字幕再试。");
}));
stop.addEventListener("click", () => onTab(t("Stopping Koe…","正在停止 Koe…"), async target => {
  const stopped = await run(target, () => {
    const running = Boolean(globalThis.KoeNativeSession || globalThis.KoePage || globalThis.KoeLookup?.active);
    globalThis.KoeLookup?.stop();
    globalThis.KoeNativeSession?.stop();
    globalThis.KoePage?.stop();
    return running;
  });
  current = null;
  captions = false;
  hasCard = false;
  return stopped ? t("Koe stopped.","Koe 已停止。") : t("Koe isn’t running on this tab.","此页没有运行 Koe。");
}));
