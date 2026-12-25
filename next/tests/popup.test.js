const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const script = fs.readFileSync(require.resolve("../extension/popup.js"), "utf8");
const markup = fs.readFileSync(require.resolve("../extension/popup.html"), "utf8");

function popup({tabs = [{id: 42}], run = () => {}, language = "en-US"} = {}) {
  const elements = {};
  const document = {
    documentElement: {lang: "en"},
    querySelectorAll(selector) {
      assert.equal(selector, "[data-zh]");
      return Object.values(elements).filter(element => element.dataset?.zh);
    },
    querySelector(selector) {
      return elements[selector] ??= {
        disabled: false,
        addEventListener(event, callback) { this[event] = callback; }
      };
    }
  };
  for (const [, kind, id, zh, text] of markup.matchAll(/<(\w+)(?: id="([^"]+)")?[^>]* data-zh="([^"]+)">([^<]*)/g)) {
    Object.assign(document.querySelector(id ? "#" + id : kind), {dataset: {zh}, textContent: text});
  }
  const chrome = {
    tabs: {query: async options => {
      assert.equal(options.active, true);
      assert.equal(options.currentWindow, true);
      return tabs;
    }},
    scripting: {executeScript: async options => [{result: await run(options)}]}
  };
  vm.runInNewContext(script, {document, chrome, navigator: {language}});
  return {start: elements["#start"], stop: elements["#stop"], status: elements["#status"], lang: document.documentElement.lang};
}

test("open targets just the active tab and blocks stop until injection completes", async () => {
  const files = [];
  const {start, stop, status} = popup({run: options => {
    assert.equal(options.target.tabId, 42);
    assert.equal(options.target.allFrames, undefined);
    files.push(...options.files);
    return {ok: true, tracks: 2, adapter: "native-texttrack"};
  }});
  const opening = start.click();
  assert.equal(stop.disabled, true);
  assert.equal(start.disabled, true);
  await opening;
  assert.deepEqual(files, ["core.js", "content.js"]);
  assert.match(status.textContent, /^Koe is open\./);
  assert.equal(stop.disabled, false);
  assert.equal(start.disabled, false);
});

test("open preserves the caption failure reason supplied by the video panel", async () => {
  const reason = "No accessible subtitle track. Koe does not transcribe audio.";
  const {start, status} = popup({run: () => ({ok: false, reason})});
  await start.click();
  assert.equal(status.textContent, reason);
});

test("distinguishes a missing tab from a restricted page and allows another attempt", async () => {
  const missing = popup({tabs: []});
  await missing.start.click();
  assert.match(missing.status.textContent, /open a video tab/i);
  const blocked = popup({run: () => { throw Error("internal error with page data"); }});
  await blocked.start.click();
  assert.match(blocked.status.textContent, /access this page/);
  assert.doesNotMatch(blocked.status.textContent, /internal error/);
  assert.equal(blocked.start.disabled, false);
  assert.equal(blocked.stop.disabled, false);
});

test("stop reports success only for a running session", async () => {
  let stopped = 0;
  const tab = {};
  const {start, stop, status} = popup({run: ({func}) => vm.runInNewContext(`(${func})()`, tab)});
  await stop.click();
  assert.match(status.textContent, /isn’t running/);
  tab.KoeNativeSession = {stop() { stopped++; }};
  const stopping = stop.click();
  assert.equal(start.disabled, true);
  await stopping;
  assert.equal(stopped, 1);
  assert.equal(status.textContent, "Koe stopped.");
  assert.equal(start.disabled, false);
});

test("Chinese browser locales get localized instructions, actions and feedback", async () => {
  for (const language of ["zh", "zh-CN", "ZH-Hant"]) {
    const {start, stop, status, lang} = popup({language, run: ({func}) => func ? false : {ok: true}});
    assert.equal(lang, "zh-CN");
    assert.match(start.textContent, /打开字幕/);
    assert.equal(stop.textContent, "停止 Koe");
    assert.match(status.textContent, /下载语言包/);
    await start.click();
    assert.match(status.textContent, /选择语言/);
    await stop.click();
    assert.match(status.textContent, /没有运行/);
  }
  const blocked = popup({language: "zh-CN", run: () => { throw Error("inaccessible"); }});
  await blocked.start.click();
  assert.match(blocked.status.textContent, /无法访问/);
  const fallback = popup({language: "ja-JP"});
  assert.equal(fallback.lang, "en");
  assert.equal(fallback.start.textContent, "Open subtitles on this tab");
});
