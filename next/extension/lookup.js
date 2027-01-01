// An exact selection is independent of the paragraph queue. Selecting alone
// never starts a translator, and the card never rewrites the site's markup.
(() => {
  "use strict";
  if (globalThis.KoeLookup) return;
  const t = (en, zh) => /^zh(?:-|$)/i.test(navigator.language) ? zh : en;
  const excluded = [
    "input,textarea,select,option,form,[contenteditable]:not([contenteditable=false i])",
    "[role=textbox],[role=searchbox],[role=combobox],[role=spinbutton],.CodeMirror,.monaco-editor,[data-private]",
    "[data-koe-reader],[data-koe-lookup]"
  ].join(",");
  const element = node => node.nodeType === 1 ? node : node.parentElement;
  function protectedSelection(range) {
    const root = element(range.commonAncestorContainer);
    if (!root || document.designMode === "on" || document.activeElement?.closest(excluded) ||
        root.closest(excluded) || root.getRootNode() !== document) return true;
    if (range.commonAncestorContainer.nodeType === 3) return false;
    return [...root.querySelectorAll(excluded)].some(node => range.intersectsNode(node));
  }
  function read() {
    const selection = getSelection();
    const empty = {ok:false,reason:t("Select text outside a form or editor first.","请先在表单和编辑器以外的地方选中文字。")};
    if (selection?.rangeCount !== 1 || selection.isCollapsed || protectedSelection(selection.getRangeAt(0))) return empty;
    const text = selection.toString();
    if (!text.trim()) return empty;
    if (text.length > 4000 || Array.from(text).length > 2000) return {
      ok:false,reason:t("Select up to 2,000 characters. For longer passages choose Selected paragraphs.",
        "一次最多选 2,000 个字符。长文可改用「选中段落」。")
    };
    return {ok:true,text};
  }

  let card, watcher;
  function dismiss() { card?.close(); }
  function stop() { watcher?.abort(); watcher = null; dismiss(); }
  function watch(pair, model) {
    stop();
    watcher = new AbortController();
    const {signal} = watcher;
    const suggest = () => requestAnimationFrame(() => {
      // selectionchange can run after the frame requested by Shift + Arrow.
      if (signal.aborted || card?.current() || getSelection()?.isCollapsed !== false ||
          globalThis.KoePage?.state().mode === "only") return;
      // Selecting a translated term is also the reader's correction shortcut.
      const selection = getSelection();
      if ([selection.anchorNode,selection.focusNode].some(node => node && element(node)?.closest("[data-koe-line]"))) return;
      open(pair, model, true);
    });
    document.addEventListener("pointerup", event => {
      if (event.isTrusted && !event.defaultPrevented && event.button === 0 &&
          !event.target.closest?.(excluded)) suggest();
    }, {signal});
    document.addEventListener("keyup", event => {
      if (event.isTrusted && !event.defaultPrevented && !event.isComposing && event.shiftKey &&
          /^(Arrow|Home|End)/.test(event.key)) suggest();
    }, {signal});
  }

  function open({from,to}, model = globalThis.Translator, suggest = false) {
    const {languages,createLocalTranslator,packProgress,packNotice} = globalThis.KoeNativeCore;
    if (!Object.hasOwn(languages,from) || !Object.hasOwn(languages,to) || from === to) {
      return {ok:false,reason:t("Choose two different languages.","请选择不同的原文和译文语言。")};
    }
    const selected = read();
    if (!selected.ok) return selected;
    dismiss();
    const range = getSelection().getRangeAt(0).cloneRange();
    const url = location.href, {text} = selected;
    const host = document.createElement("div");
    host.dataset.koeLookup = "";
    host.translate = false;
    const root = host.attachShadow({mode:"closed"});
    function add(parent,tag,content,cls) {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      el.textContent = content;
      parent.append(el);
      return el;
    }
    add(root,"style",styles);
    const chip = add(root,"button",t("Translate","翻译"),"lookup");
    const panel = add(root,"section","");
    panel.setAttribute("aria-label",t("Koe selection translation","Koe 选文翻译"));
    const row = add(panel,"header","");
    add(row,"strong","koe");
    add(row,"span",from + " → " + to);
    const closeButton = add(row,"button","×","close");
    closeButton.setAttribute("aria-label",t("Close translation","关闭选文翻译"));
    const quote = add(panel,"blockquote",text);
    quote.lang = from;
    const status = add(panel,"p","");
    quote.dir = status.dir = "auto";
    status.setAttribute("role","status");
    const retry = add(panel,"button","","retry");
    panel.hidden = suggest;
    chip.hidden = !suggest;
    document.documentElement.append(host);

    const events = new AbortController(), {signal} = events;
    let translator, timer;
    function close() {
      if (signal.aborted) return;
      events.abort();
      clearTimeout(timer);
      translator?.dispose();
      host.remove();
      card = null;
    }
    card = {close,current};
    function current() {
      if (signal.aborted) return false;
      // Keep the completed card in place when the user selects its translation
      // for native copy. A selection outside this shadow still dismisses it.
      if (status.lang && root.getSelection?.()?.anchorNode?.getRootNode() === root) return true;
      const selection = getSelection();
      if (host.isConnected && url === location.href && range.startContainer.isConnected &&
          selection?.rangeCount === 1 && selection.toString() === text) {
        const now = selection.getRangeAt(0);
        if (["startContainer","startOffset","endContainer","endOffset"].every(key => range[key] === now[key])) return true;
      }
      close();
      return false;
    }
    function position() {
      const rect = range.getBoundingClientRect();
      const pad = 10, gap = matchMedia("(pointer:coarse)").matches ? 26 : 9;
      const w = document.documentElement.clientWidth, h = innerHeight;
      if (!rect.height || rect.bottom < 0 || rect.top > h) { close(); return; }
      const x = Math.max(pad, Math.min(w - host.offsetWidth - pad, rect.left));
      const below = h - rect.bottom - gap, above = rect.top - gap;
      const y = below >= host.offsetHeight + pad || below >= above ? rect.bottom + gap : above - host.offsetHeight;
      host.style.setProperty("--koe-x",x + "px");
      host.style.setProperty("--koe-y",Math.max(pad, Math.min(h - host.offsetHeight - pad, y)) + "px");
    }
    function message(value,label,allowDownload = false) {
      status.textContent = value;
      retry.hidden = !label;
      retry.textContent = label || "";
      retry.onclick = event => { if (event.isTrusted) translate(allowDownload); };
      position();
    }
    async function translate(allowDownload = false) {
      if (!current()) return;
      const focus = root.activeElement === chip || root.activeElement === retry;
      chip.hidden = true;
      panel.hidden = false;
      if (focus) closeButton.focus({preventScroll:true});
      translator?.dispose();
      const job = translator = createLocalTranslator(model,1);
      message(t("Translating on this device…","正在本机翻译…"));
      // Positioning can close a card whose selection has left the viewport.
      if (signal.aborted) return;
      const again = t("Retry","重试");
      const resetTimer = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (translator !== job || !current()) return;
          translator = null;
          job.dispose();
          message(t("No response from the browser. Try again.","浏览器没有响应，请重试。"),again);
        },30000);
      };
      resetTimer();
      try {
        const ready = await job.prepare(from,to,progress => {
          if (translator === job && current()) { resetTimer(); message(packProgress(progress,t)); }
        },allowDownload);
        if (!ready || translator !== job || !current()) return;
        const result = await job.translate(text);
        if (translator !== job || !current()) return;
        if (!result && model?.sample) {
          message(t("No sample for this phrase. Try “field guide”.","这句没有预写译文，试试选中 field guide。"));
          return;
        }
        if (!result) throw Error();
        status.lang = to;
        message(result);
      } catch (error) {
        if (translator !== job || !current()) return;
        if (error?.code === "confirm" || error?.code === "activation") {
          message(packNotice(error.state,t),t("Start translation","开始翻译"),true);
        } else if (error?.code === "unsupported" || error?.code === "unavailable") {
          message(t("This pair needs a supported browser and language pack. Change languages in Koe.",
            "此浏览器暂不支持这组本机翻译，请在 Koe 中换一组语言。"),again);
        } else message(t("Couldn’t translate this selection.","暂时无法翻译选文。"),again);
      } finally {
        if (translator === job) { clearTimeout(timer); job.dispose(); translator = null; }
      }
    }
    root.addEventListener("mousedown",e => { if (e.target.matches("button")) e.preventDefault(); });
    closeButton.onclick = close;
    chip.onclick = event => { if (event.isTrusted) translate(); };
    document.addEventListener("pointerdown",e => { if (e.target !== host) close(); },{signal,capture:true});
    document.addEventListener("keydown",e => {
      if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && e.keyCode !== 229) close();
    },{signal});
    document.addEventListener("selectionchange",current,{signal});
    window.addEventListener("pagehide",close,{signal});
    window.addEventListener("popstate",close,{signal});
    window.addEventListener("resize",position,{signal});
    window.addEventListener("scroll",e => { if (e.target !== host) position(); },{signal,capture:true,passive:true});
    if (suggest) position();
    else translate();
    if (signal.aborted) return {ok:false,reason:t("Bring the selection into view and try again.",
      "请将选区滚动到可见位置后重试。")};
    return {ok:true};
  }

  const styles = [
    ":host{all:initial!important;position:fixed!important;left:var(--koe-x,10px)!important;top:var(--koe-y,10px)!important;z-index:2147483647!important;direction:ltr!important;color-scheme:light dark!important}",
    "*{box-sizing:border-box}[hidden]{display:none!important}",
    "button,section{font:500 14px/1.55 system-ui,sans-serif;box-shadow:0 4px 22px #28134729,0 1px 3px #28134717}",
    "button{background:#6941a5;color:white;cursor:pointer;font-weight:650;padding:7px 13px;border:0;border-radius:11px}",
    "button:hover{background:#503084}button:focus-visible{outline:2px solid currentColor;outline-offset:-4px}",
    "section{background:light-dark(white,#25222e);color:light-dark(#282335,#f6f3fb);border:1px solid #9281b940;border-radius:16px;padding:10px 15px 14px;width:min(310px,100vw - 24px);max-height:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain}",
    "header{display:flex;align-items:center;gap:10px;color:light-dark(#6941a5,#ceb3ff);font-size:12px}",
    "strong{font-size:18px;font-weight:800;letter-spacing:-.06em}.close{background:none;color:inherit;font:21px/1 system-ui;box-shadow:none;margin-left:auto;padding:6px 9px}.close:hover{background:#9074c81c}",
    "blockquote,p{margin:6px 0 0;overflow-wrap:anywhere;white-space:pre-wrap;overflow:auto;max-height:30dvh;overscroll-behavior:contain}",
    "blockquote{color:light-dark(#665e77,#c6bfd6);font-size:13px;max-height:18dvh}p[lang]{font-size:16px}.retry{margin-top:10px;box-shadow:none}",
    "@media(pointer:coarse){button{min-height:44px;min-width:44px}}"
  ].join("\n");
  globalThis.KoeLookup = Object.freeze({read,protectedSelection,open,watch,dismiss,stop,get active(){return Boolean(card);}});
})();
