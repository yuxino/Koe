// Loaded only in the extension popup, after popup.js and azure.js.
(() => {
  "use strict";
  const {languages, translate} = globalThis.KoeAzure;
  const permission = {origins:["https://api.cognitive.microsofttranslator.com/*"]};
  const storageKey = "azureKey";
  const panel = $("azurePanel"), key = $("azureKey"), remember = $("azureRemember");
  const source = $("azureFrom"), target = $("azureTo"), preview = $("azurePreview");
  const result = $("azureResult"), status = $("azureStatus");
  const changed = t("The tab or selection changed. Refresh the preview.",
    "标签页或选区已变更，请重新读取选区。");
  const storageError = t("Can’t update local storage. Check your browser settings.",
    "无法更新本地存储，请检查浏览器设置。");
  const errors = {
    key:t("Check your Azure Translator Global key.", "请检查 Azure Translator 全球资源密钥。"),
    language:t("Choose two different languages.", "请选择不同的原文和译文语言。"),
    text:t("Check the selected text.", "请检查选中的文字。"),
    length:t("Select up to 2,000 characters.", "选区不能超过 2,000 个字符。"),
    forbidden:t("Check Azure access and quota.", "请检查 Azure 权限和可用额度。"),
    rate:t("Too many requests. Try again later.", "请求过于频繁，请稍后重试。"),
    timeout:t("Azure timed out.", "Azure 请求超时。"),
    aborted:t("Canceled.", "已取消。"),
    network:t("Couldn’t reach Azure.", "无法连接 Azure。"),
    service:t("Azure couldn’t translate this selection.", "Azure 未能翻译此选区。"),
    response:t("Invalid response from Azure.", "Azure 返回了无效结果。")
  };
  let selection, task, pendingGrant;

  function fillLanguages() {
    const locale = t("en","zh-CN");
    const names = new Intl.DisplayNames(locale, {type:"language", fallback:"none"});
    const labels = {
      zh:t("Simplified Chinese","简体中文"), "zh-Hant":t("Traditional Chinese","繁体中文"),
      pt:t("Brazilian Portuguese","葡萄牙语（巴西）"), no:t("Norwegian Bokmål","挪威语（书面语）"),
      "ku-Latn":t("Northern Kurdish","北库尔德语")
    };
    const choices = Object.keys(languages).map(code => [code, labels[code] || names.of(code) || code]);
    choices.sort((a,b) => a[1].localeCompare(b[1], locale));
    for (const [code,label] of choices) {
      for (const select of [source,target]) select.add(new Option(label,code));
    }
  }
  function controls() {
    $("azureFromName").textContent = source.options[source.selectedIndex]?.label || "";
    $("azureToName").textContent = target.options[target.selectedIndex]?.label || "";
    for (const item of [source,target,key,remember,$("azureRefresh"),$("azureForget")]) {
      item.disabled = Boolean(task);
    }
    // A fast reply can arrive between the two clicks of a double click.
    $("azureSend").disabled = !selection || !result.hidden || Boolean(task || pendingGrant);
    $("azureCancel").hidden = !task;
  }
  function clearResult() {
    result.hidden = true;
    result.textContent = "";
    status.textContent = "";
  }
  function discard() {
    selection = null;
    preview.textContent = "";
    $("azureCount").textContent = "";
    clearResult();
  }
  function cancel() {
    task?.abort();
    task = null;
    // A second click on the same spot must never become a billable Send.
    discard();
    if (!remember.checked) key.value = "";
    controls();
    status.textContent = t("Canceled. Refresh the selection to try again.","已取消。如需再试，请重新读取选区。");
  }
  function close() {
    cancel();
    key.value = "";
    remember.checked = false;
    panel.hidden = true;
    $("home").hidden = false;
  }
  async function run(message, work) {
    if (task) return;
    const current = task = new AbortController();
    controls();
    clearResult();
    status.textContent = message;
    try {
      await work(current.signal);
    } catch {
      if (!current.signal.aborted) {
        const reason = selection ? changed : t("Can’t read the selection. Try a regular web page.",
          "无法读取选区，请在普通网页中重试。");
        discard();
        status.textContent = reason;
      }
    } finally {
      if (task === current) {
        task = null;
        controls();
      }
    }
  }

  // Confine both reads to the original main document in the isolated world.
  async function read({tabId,documentId}, signal) {
    const [frame] = await chrome.scripting.executeScript({
      target:{tabId,documentIds:[documentId]}, func:() => globalThis.KoeLookup.read()
    });
    signal.throwIfAborted();
    if (frame?.frameId !== 0 || frame.documentId !== documentId ||
        (await activeTab())?.tabId !== tabId) throw Error();
    signal.throwIfAborted();
    return frame.result;
  }
  function refresh() {
    discard();
    return run(t("Reading selection…","正在读取选区…"), async signal => {
      const tab = await activeTab();
      signal.throwIfAborted();
      if (!tab) throw Error();
      const [frame] = await chrome.scripting.executeScript({target:tab,files:["lookup.js"]});
      signal.throwIfAborted();
      if (frame?.frameId !== 0 || !frame.documentId) throw Error();
      const doc = {tabId:tab.tabId,documentId:frame.documentId};
      const data = await read(doc,signal);
      signal.throwIfAborted();
      if (data?.ok !== true || typeof data.text !== "string" || !data.text.trim()) {
        status.textContent = data?.ok === false && typeof data.reason === "string" ? data.reason : errors.text;
      } else if (data.text.length > 4000 || Array.from(data.text).length > 2000) {
        status.textContent = errors.length;
      } else {
        selection = {...doc,text:data.text};
        preview.textContent = data.text;
        preview.scrollTop = 0;
        preview.lang = source.value;
        const count = Array.from(data.text).length;
        $("azureCount").textContent = t("Selected text · " + count + " / 2,000", "已选 " + count + " / 2,000 个字符");
        status.textContent = "";
      }
    });
  }

  function send() {
    clearResult();
    const doc = selection;
    if (!doc || preview.textContent !== doc.text) {
      status.textContent = changed;
      return;
    }
    const options = {key:key.value,from:source.value,to:target.value,text:doc.text};
    if (options.key.length < 32 || options.key.length > 128 || !/^[A-Za-z0-9_+\/-]+={0,2}$/.test(options.key)) {
      status.textContent = errors.key;
      return;
    }
    if (doc.text.includes(options.key)) {
      status.textContent = errors.text;
      return;
    }
    if (options.from === options.to || !Object.hasOwn(languages,options.from) || !Object.hasOwn(languages,options.to)) {
      status.textContent = errors.language;
      return;
    }
    return run(t("Checking access…","正在检查权限…"), async signal => {
      // No await before request. Chrome needs the original user activation.
      pendingGrant = chrome.permissions.request(permission).catch(() => false);
      const granted = await pendingGrant;
      pendingGrant = null;
      controls();
      signal.throwIfAborted();
      if (!granted) {
        status.textContent = t("Access not granted. Nothing sent.", "未授权，未发送选区。");
        return;
      }
      if ((await activeTab())?.tabId !== doc.tabId) throw Error();
      signal.throwIfAborted();
      const data = await read(doc,signal);
      signal.throwIfAborted();
      if (data?.ok !== true || data.text !== doc.text || preview.textContent !== doc.text) throw Error();
      status.textContent = t("Translating…","正在翻译…");
      try {
        const text = await translate({...options,signal});
        if (signal.aborted) return;
        result.textContent = text;
        result.lang = options.to;
        result.hidden = false;
        result.scrollTop = 0;
        status.textContent = "";
        if (!remember.checked) key.value = "";
        else {
          // Keep a previous key on auth failure and keep a paid result on
          // storage failure. Neither case should trigger another request.
          try { localStorage.setItem(storageKey,options.key); }
          catch { status.textContent = storageError; remember.checked = false; key.value = ""; }
        }
      } catch (error) {
        if (!signal.aborted) status.textContent = Object.hasOwn(errors,error?.code) ? errors[error.code] : errors.service;
      }
    });
  }

  function forget() {
    key.value = "";
    remember.checked = false;
    let cleared = true;
    try { localStorage.removeItem(storageKey); } catch { cleared = false; }
    return run(t("Removing access…","正在撤销权限…"), async signal => {
      // A canceled permission dialog can still complete after Cancel.
      await pendingGrant;
      let revoked = false;
      try {
        await chrome.permissions.remove(permission);
        revoked = !await chrome.permissions.contains(permission);
      } catch { /* Report the partial failure below. */ }
      if (signal.aborted) return;
      const warnings = [];
      if (!cleared) warnings.push(t("The saved key may remain in this browser.","本机可能仍保存着密钥。"));
      if (!revoked) warnings.push(t("Check site access in extension settings.", "请在扩展设置中检查网站访问权限。"));
      status.textContent = warnings.join(" ") || t("Key cleared and access removed.", "已清除密钥并撤销访问权限。");
    });
  }

  function click(id, action) {
    const button = $("azure"+id);
    button.addEventListener("click", event => {
      if (!event.isTrusted || button.disabled || button.hidden || panel.hidden !== (id === "Open")) return;
      return action();
    });
  }
  click("Open", () => {
    if (!source.options.length) fillLanguages();
    source.value = from.value || "en";
    target.value = to.value || (source.value === "en" ? "zh" : "en");
    try { key.value = localStorage.getItem(storageKey) || ""; } catch { key.value = ""; }
    remember.checked = Boolean(key.value);
    $("home").hidden = true;
    panel.hidden = false;
    $("azureBack").focus();
    return refresh();
  });
  click("Back", () => { close(); $("azureOpen").focus(); });
  click("Refresh",refresh);
  click("Cancel",cancel);
  click("Forget",forget);
  click("Send",send);
  remember.addEventListener("change", event => {
    if (event.isTrusted && !remember.checked) {
      try { localStorage.removeItem(storageKey); } catch { status.textContent = storageError; }
    }
  });
  for (const select of [source,target]) select.addEventListener("change", () => {
    preview.lang = source.value;
    clearResult();
    controls();
  });
  window.addEventListener("pagehide", close);
})();
