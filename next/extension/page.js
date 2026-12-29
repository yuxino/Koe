(() => {
  "use strict";
  const {languages} = globalThis.KoeReader;
  const t = (en, zh) => /^zh(?:-|$)/i.test(navigator.language) ? zh : en;
  const labels = {
    original:t("Original","原文"), dual:t("Both","双语"), only:t("Translation","译文")
  };
  const errors = {
    unsupported:t("Local translation needs a supported desktop Chrome on a secure page.","请在支持本地翻译的桌面 Chrome 中打开安全网页。"),
    unavailable:t("This pair isn’t available right now. Retry or change languages in Koe.","这组语言暂时不可用。请重试或在 Koe 中更换语言。"),
    activation:t("Start local translation from this page.","请在网页上点击开始翻译。"),
    download:t("Chrome couldn’t prepare translation. You can keep reading the original.","Chrome 未能启动翻译。你可以继续阅读原文。"),
    check:t("Can’t check the language pack.","暂时无法检查语言包。")
  };

  function bindSource(from, manualSource) {
    // A page-derived source survives same-language navigation. Once the
    // declared language changes, don't apply the old pair to the next article.
    if (!manualSource) {
      const {language} = globalThis.KoeReader;
      let tag = document.documentElement.lang;
      if (language(tag) !== from) return null;
      return (previous = tag) => {
        if (previous !== tag && language(previous) !== from) return true;
        const next = document.documentElement.lang;
        if (next === tag) return false;
        if (language(next) !== from) return true;
        tag = next;
        return false;
      };
    }
    // A manual correction belongs to this page, including its fragment links.
    const route = () => location.hash.match(/^#!?\/[^#]*/)?.[0] || "";
    const {pathname, search} = location;
    const hash = route(), html = document.documentElement.lang, body = document.body.lang;
    return (previous = html) => previous !== html || location.pathname !== pathname ||
      location.search !== search || route() !== hash || document.documentElement.lang !== html || document.body?.lang !== body;
  }

  function open({from, to, mode, scope, manualSource = false}, model = globalThis.Translator) {
    if (!document.body || !Object.hasOwn(languages, from) || !Object.hasOwn(languages, to) || from === to) {
      return {ok:false, reason:t("Choose two different languages.","请选择不同的原文和译文语言。")};
    }
    if (!["dual","only"].includes(mode) || !["article","page","selection"].includes(scope)) return {ok:false};
    const selection = scope === "selection" && getSelection();
    if (scope === "selection" && (!selection?.rangeCount || selection.isCollapsed ||
        globalThis.KoeLookup?.protectedSelection(selection.getRangeAt(0)) || !selection.toString().trim())) {
      return {ok:false, reason:t("Select text in a paragraph first.","请先选中需要翻译的段落。")};
    }
    const options = {from,to,mode,scope,manualSource,selection:selection ? selection.getRangeAt(0).cloneRange() : null};
    // History can restore the URL and lang before the old article is gone.
    // A match permits confirmation, never an automatic restart.
    const away = bindSource(from, manualSource);
    let pausedForSource = false;
    if (away) options.sourceChanged = previous => pausedForSource ||= away(previous);
    if (selection) globalThis.KoePage?.anchorSelection?.(options.selection);
    globalThis.KoePage?.stop();
    globalThis.KoeLookup?.stop();
    const translator = globalThis.KoeNativeCore.createLocalTranslator(model, 256);
    let session, active = true, count = 0, action, lastMode = mode;
    const host = document.createElement("div");
    host.dataset.koeReader = "";
    host.translate = false;
    const root = host.attachShadow({mode:"closed"});
    function add(parent, tag, attrs = {}, text = "") {
      const el = document.createElement(tag);
      for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
      el.textContent = text;
      parent.append(el);
      return el;
    }
    add(root,"style",{},styles);
    const dock = add(root,"section",{role:"region","aria-label":t("Koe page translation","Koe 网页翻译")});
    const row = add(dock,"div",{class:"row"});
    const fold = add(row,"button",{class:"logo",title:t("Minimize Koe","收起 Koe"),"aria-label":t("Minimize Koe","收起 Koe")},"koe");
    const modes = add(row,"div",{class:"modes",role:"group","aria-label":t("Reading mode","阅读模式")});
    modes.hidden = true;
    const buttons = new Map();
    for (const [key,label] of Object.entries(labels)) {
      const button = add(modes,"button",{"aria-pressed":String(key === mode)},label);
      if (key === "original") {
        button.title = t("Compare with original · Alt + J","对照原文 · Alt + J");
        button.setAttribute("aria-keyshortcuts","Alt+J");
      }
      button.onclick = () => switchMode(key);
      buttons.set(key,button);
    }
    const meter = add(row,"span",{class:"meter"});
    const edit = add(row,"button",{class:"edit","aria-expanded":"false",title:t("Correct a translated term","修正译文中的用词")},t("Terms","译词"));
    edit.hidden = true;
    const close = add(row,"button",{class:"close",title:t("Restore page and stop","恢复网页并停止翻译"),"aria-label":t("Restore page and stop","恢复网页并停止翻译")},"×");
    const detail = add(dock,"div",{class:"detail"});
    const status = add(detail,"span",{role:"status"});
    const accept = add(detail,"button",{class:"confirm"});
    const packs = add(dock,"div",{class:"packs",hidden:""});
    const packHint = add(packs,"div",{role:"status"});
    const packButtons = add(packs,"div",{class:"row"});
    const reopen = add(root,"button",{class:"reopen",title:t("Show reading controls","展开阅读工具")},"koe");
    reopen.hidden = true;
    // Corrections belong only to this tab's session. Never change a site's text
    // by searching the document; apply them to the raw model output at render.
    const terms = new Map();
    const editor = add(dock,"form",{class:"editor",autocomplete:"off"});
    editor.hidden = true;
    const help = t("Replace words in translations on this page. Stop to clear.",
      "只替换本页译文中的用词，停止翻译后清除。");
    const editorHint = add(editor,"div",{role:"status"},help);
    const fields = add(editor,"div",{class:"fields"});
    function input(label) {
      return add(fields,"input",{type:"text","aria-label":label,placeholder:label,maxlength:"64",
        autocomplete:"off",spellcheck:"false",required:""});
    }
    const before = input(t("Translated word","原译词"));
    const after = input(t("Replace with","改为"));
    add(fields,"button",{type:"submit",class:"confirm"},t("Apply","应用"));
    const list = add(editor,"div",{class:"terms"});
    document.documentElement.append(host);

    function renderTerms() {
      session.setTerms(terms);
      list.replaceChildren();
      for (const [word,value] of terms) {
        const label = word + " → " + value;
        const remove = add(list,"button",{type:"button",title:t("Undo ","撤销 ") + label},label + "  ×");
        remove.onclick = () => { terms.delete(word); renderTerms(); };
      }
    }
    editor.onsubmit = event => {
      event.preventDefault();
      const word = before.value.trim(), value = after.value.trim();
      if (!word || !value || word === value) {
        editorHint.textContent = t("Enter two different terms.","请填写两个不同的词。");
        return;
      }
      if (terms.size >= 16 && !terms.has(word)) {
        editorHint.textContent = t("Remove a term before adding another.","最多保留 16 个词，请先移除一个。");
        return;
      }
      terms.set(word,value);
      renderTerms();
      editorHint.textContent = help;
      before.value = after.value = "";
      before.focus({preventScroll:true});
    };
    edit.onmousedown = event => {
      if (getSelection()?.anchorNode?.parentElement?.closest("[data-koe-line]")) event.preventDefault();
    };
    edit.onclick = () => {
      editor.hidden = !editor.hidden;
      edit.setAttribute("aria-expanded", String(!editor.hidden));
      if (editor.hidden) return;
      const selected = getSelection();
      if (selected?.anchorNode?.parentElement?.closest("[data-koe-line]") &&
          selected.focusNode === selected.anchorNode && selected.toString().length <= 64) {
        before.value = selected.toString().trim();
      }
      (before.value ? after : before).focus({preventScroll:true});
    };

    function message(text, label, fn) {
      detail.hidden = !text;
      status.textContent = text;
      accept.hidden = !label;
      accept.textContent = label || "";
      action = fn;
      if (label && !session) collapse(false);
    }
    function collapse(value) {
      dock.hidden = value;
      reopen.hidden = !value;
    }
    function switchMode(next) {
      if (!session) return;
      mode = next;
      if (next !== "original") lastMode = next;
      globalThis.KoeLookup?.dismiss();
      for (const [key,button] of buttons) button.setAttribute("aria-pressed", String(key === mode));
      session.setMode(next);
    }
    let reconnecting = false, preparing = "", missing = [], packKey = "", unchanged = 0;
    function showPacks() {
      packs.hidden = mode === "original" || (!preparing && !missing.length);
      if (preparing || packs.hidden) return;
      const key = JSON.stringify(missing);
      if (key === packKey) return;
      packKey = key;
      packButtons.replaceChildren();
      packHint.textContent = t("These languages stay in the original. Choosing one may download a language pack.",
        "这些语言暂时保留原文。点击后，浏览器可能会下载语言包。");
      for (const {code,reason} of missing) {
        const button = add(packButtons,"button",{type:"button",lang:code,dir:"auto"},languages[code]);
        if (reason === "capacity") button.title = t("Switch one of the two additional language packs.","切换当前使用的两个附加语言包之一。");
        button.onclick = async event => {
          if (!event.isTrusted || preparing || !active) return;
          preparing = code;
          for (const sibling of packButtons.children) sibling.disabled = true;
          packHint.textContent = languages[code] + " · " + globalThis.KoeNativeCore.packNotice(null,t);
          try {
            await session.prepareLanguage(code, progress => {
              if (active) packHint.textContent = languages[code] + " · " + globalThis.KoeNativeCore.packProgress(progress,t);
            });
            missing = missing.filter(item => item.code !== code);
            packKey = "";
          } catch (error) {
            packHint.textContent = languages[code] + " · " + (errors[error.code] || errors.unavailable);
          } finally {
            preparing = "";
            for (const sibling of packButtons.children) sibling.disabled = false;
            if (active) showPacks();
          }
        };
      }
    }
    function update({done,failed,pending,interrupted,missing:languagesWaiting,unchanged:same}) {
      count = done;
      unchanged = same;
      if (options.sourceChanged?.()) {
        packs.hidden = true;
        meter.textContent = meter.title = "";
        if (away() || selection || mode === "original" || interrupted) {
          message(t("Translation paused. Check the source language in Koe and click Translate again.",
            "翻译已暂停。请打开 Koe，核对原文语言后重新点击翻译。"));
          return;
        }
        const pair = languages[from] + " → " + languages[to];
        message(t("Translation paused. Wait for the original article before resuming.",
          "翻译已暂停。等原来的正文显示后再继续。"),
          t("Resume · ","继续 · ") + pair, () => {
            if (!active || away()) return;
            pausedForSource = false;
            message("");
            session.resume();
          });
        return;
      }
      missing = languagesWaiting;
      showPacks();
      meter.textContent = pending ? done + "…" : t(String(done), done + " 段");
      meter.title = languages[from] + " → " + languages[to] + " · " +
        (t(done + " translated", "已翻译 " + done + " 段"));
      if (reconnecting) return;
      if (interrupted) {
        message(t("Translation stopped. Retry to continue without reloading the page.","本机翻译中断了。点重试继续翻译，无需刷新网页。"),
          t("Retry","重试"), () => prepare());
      } else if (failed) {
        message(t(failed + " blocks failed", failed + " 处翻译失败"), t("Retry","重试"), () => session.retry());
      } else if (!done && !pending && !missing.length && !preparing && mode !== "original") {
        if (unchanged) return message(t("The browser returned the original text. Check the source language.",
          "浏览器返回了原文，请核对原文语言。"));
        message(t("No translation here yet. Scroll or check the source language and scope in Koe.",
          "暂无译文。请向下滚动，或在 Koe 中核对原文语言和翻译范围。"));
      } else message("");
    }
    let setupAttempt = 0, slowTimer;
    async function prepare(allowDownload = false) {
      const attempt = ++setupAttempt;
      reconnecting = Boolean(session);
      // Some browsers expose Translator but never resolve availability().
      // A quiet download may still finish, so let the reader choose to retry.
      const watch = () => {
        clearTimeout(slowTimer);
        slowTimer = setTimeout(() => {
          if (!active || attempt !== setupAttempt) return;
          message(t("Chrome hasn’t responded yet. You can wait or retry.","Chrome 暂时没有响应，可以继续等或重试。"),
            t("Try again","重试"), () => prepare(allowDownload));
        }, 12000);
      };
      message(t("Preparing on this device…","正在本机准备…"));
      watch();
      try {
        const ready = await translator.prepare(from, to, progress => {
          if (active && attempt === setupAttempt && Number.isFinite(progress)) {
            watch();
            message(globalThis.KoeNativeCore.packProgress(progress, t));
          }
        }, allowDownload);
        if (!ready || !active || attempt !== setupAttempt) return;
        message("");
        modes.hidden = edit.hidden = false;
        reconnecting = false;
        if (session) session.resume();
        else {
          const pool = globalThis.KoeSourcePool.create({model,primary:translator,from,to});
          session = globalThis.KoePageSession.start(options, translator, update,pool);
          globalThis.KoeLookup?.watch({from,to}, model);
        }
      } catch (error) {
        if (!active || attempt !== setupAttempt) return;
        if (error.code === "confirm") {
          message(languages[from] + " → " + languages[to] + " · " + globalThis.KoeNativeCore.packNotice(error.state,t),
            t("Start translation","开始翻译"), () => prepare(true));
        } else {
          message(errors[error.code] || t("Translation couldn’t start.","暂时无法启动翻译。"),
            t("Try again","重试"), () => prepare(allowDownload));
        }
      } finally {
        if (attempt === setupAttempt) clearTimeout(slowTimer);
      }
    }
    function stop() {
      if (!active) return;
      active = false;
      clearTimeout(slowTimer);
      session?.stop();
      globalThis.KoeLookup?.stop();
      translator.dispose();
      host.remove();
      window.removeEventListener("pagehide", stop);
      document.removeEventListener("keydown", shortcut);
      if (globalThis.KoePage?.stop === stop) delete globalThis.KoePage;
    }
    function shortcut(event) {
      if (!session || root.activeElement?.matches("input") || event.defaultPrevented || event.repeat || event.isComposing || !event.altKey ||
          event.ctrlKey || event.metaKey || event.shiftKey || event.code !== "KeyJ" ||
          event.composedPath().some(el => el.matches?.("input,textarea,select,[contenteditable],[role=textbox]"))) return;
      event.preventDefault();
      switchMode(mode === "original" ? lastMode : "original");
    }
    fold.onclick = () => { collapse(true); reopen.focus({preventScroll:true}); };
    reopen.onclick = () => { collapse(false); fold.focus({preventScroll:true}); };
    close.onclick = stop;
    accept.onclick = event => { if (event.isTrusted) action?.(); };
    // Outside the closed shadow tree the site sees a div, not the text box.
    // Keep typing out of player shortcuts without suppressing native editing.
    for (const type of ["keypress","keyup"]) editor.addEventListener(type, e => e.stopPropagation());
    root.addEventListener("keydown", e => {
      if (editor.contains(e.target)) e.stopPropagation();
      if (e.key !== "Escape" || e.isComposing || e.keyCode === 229) return;
      e.stopPropagation();
      if (editor.hidden) fold.click();
      else { edit.click(); edit.focus({preventScroll:true}); }
    });
    document.addEventListener("keydown", shortcut);
    window.addEventListener("pagehide", stop);
    globalThis.KoePage = {stop, switchMode, show:() => collapse(false), anchorSelection:globalThis.KoePageDOM.anchorSelection,
      state:() => {
        const needsSource = Boolean(options.sourceChanged?.());
        return {from, to, scope, mode, manualSource:manualSource && !needsSource, needsSource,
          count, unchanged, missing, ready:Boolean(session)};
      }};
    prepare();
    return {ok:true};
  }

  const styles = [
    ":host{all:initial!important;position:fixed!important;inset:auto 16px max(16px,env(safe-area-inset-bottom)) auto!important;z-index:2147483647!important;color-scheme:light dark!important;direction:ltr!important}",
    "*{box-sizing:border-box} [hidden]{display:none!important}",
    "section,.reopen{--accent:light-dark(#6941a5,#ceb3ff);--soft:light-dark(#f0eaff,#423454);--ink:light-dark(#282335,#f6f3fb);font:500 13px/1.45 system-ui,sans-serif;color:var(--ink);background:light-dark(#fff,#25222e);border:1px solid #9281b940;border-radius:17px;max-height:calc(100dvh - 32px);overflow:auto;box-shadow:0 5px 26px #21133b22,0 1px 4px #21133b0a;padding:6px;max-width:calc(100vw - 32px);width:max-content}",
    ".row,.modes,.detail{display:flex;align-items:center;gap:3px;flex-wrap:wrap}.row{justify-content:space-between}.modes{gap:0}",
    "button{font:inherit;border:0;border-radius:10px;background:transparent;color:inherit;padding:7px 10px;cursor:pointer}button:hover{background:#9074c81c}button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}",
    ".logo,.reopen{font-size:17px;letter-spacing:-.06em;color:var(--accent);font-weight:800;padding:5px 9px}.reopen{padding:8px 13px}.reopen:hover{background:var(--soft)}",
    "[aria-pressed=true]{color:var(--accent);background:var(--soft);font-weight:650}.close{font:21px/1 system-ui;padding:6px 9px}.meter{font-size:12px;margin:0 3px;font-variant-numeric:tabular-nums;color:var(--accent)}.meter:empty{display:none}",
    ".detail{margin:5px 6px 6px;gap:10px;max-width:290px;line-height:1.6}.confirm{background:#6941a5;color:white;font-weight:650}.confirm:hover{background:#503084}",
    ".editor{border-top:1px solid #9074c834;margin:6px 6px 4px;padding:10px 0 2px;width:285px;max-width:calc(100vw - 60px);font-size:12px;line-height:1.5}.fields{display:flex;gap:6px;margin-top:9px}.fields input{color:var(--ink);border:1px solid #9074c866;font:inherit;min-width:0;flex:1;border-radius:8px;padding:6px 8px;background:transparent}.terms{display:flex;flex-wrap:wrap;gap:4px;max-height:110px;overflow:auto}.terms:not(:empty){margin-top:8px}.terms button,.edit[aria-expanded=true]{color:var(--accent);background:var(--soft);overflow-wrap:anywhere;max-width:100%}.edit{font-size:12px;padding:6px}",
    ".packs{border-top:1px solid #9074c834;margin:6px;padding-top:7px;max-width:min(290px,100vw - 58px);font-size:12px}.packs .row{justify-content:start;margin-top:6px;gap:5px}.packs button{background:var(--soft);color:var(--accent);padding:6px 10px}.packs button:disabled{opacity:.65;cursor:wait}",
    "@media(max-width:405px){button{padding:7px 6px}.meter{display:none}.row{gap:0}}"
  ].join("\n");
  globalThis.KoeStartPage = open;
})();
