const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const script = fs.readFileSync(require.resolve("../extension/popup.js"), "utf8");
const markup = fs.readFileSync(require.resolve("../extension/popup.html"), "utf8");

function popup({tabs = [{id: 42}], run = () => {}, language = "en-US", info, detectLanguage, saved = new Map()} = {}) {
  const elements = {};
  const document = {
    documentElement: {lang: "en"},
    querySelectorAll(selector) {
      assert.equal(selector, "[data-zh]");
      return Object.values(elements).filter(element => element.dataset?.zh);
    },
    querySelector(selector) {
      return elements[selector] ??= {
        disabled: false, add() {}, focus() { document.activeElement = this; }, setAttribute(key,value) { this[key] = value; },
        addEventListener(event, callback) { this[event] = callback; }
      };
    }
  };
  for (const [, kind, id, zh, text] of markup.matchAll(/<(\w+)(?: id="([^"]+)")?[^>]* data-zh="([^"]+)">([^<]*)/g)) {
    Object.assign(document.querySelector(id ? "#" + id : kind), {dataset: {zh}, textContent: text});
  }
  const chrome = {
    tabs: {detectLanguage, query: async options => {
      assert.equal(options.active, true);
      assert.equal(options.currentWindow, true);
      return tabs;
    }},
    scripting: {executeScript: async options => [{result: options.func?.toString().includes("document.documentElement.lang")
      ? (typeof info==="function" ? await info(options) : info) : await run(options)}]}
  };
  document.querySelector("#scope").value = "article";
  document.querySelector("#mode").value = "dual";
  vm.runInNewContext(script, {document, chrome, navigator: {language}, window:{close(){}},
    Option:class {}, KoeNativeCore:require("../extension/core.js"),
    localStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)}});

  return {elements, saved, start: elements["#start"], stop: elements["#stop"], status: elements["#status"], lang: document.documentElement.lang};
}

test("popup startup loads the language catalogue without paragraph planning", () => {
  const startupScripts = [...markup.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(startupScripts, ["core.js", "popup.js", "azure.js", "azure-popup.js"]);
  assert.equal(popup().elements["#from"].value, "en");
});

test("opening the toolbar recognizes embedded players without reading their captions or starting Koe", async () => {
  const box=(width=360,height=180,top=0)=>({
    clientWidth:width,clientHeight:height,
    getBoundingClientRect:()=>({width,height,left:0,right:width,top,bottom:top+height}),
    checkVisibility:()=>true,
    get textTracks(){assert.fail("unexpected track access");},
    get innerText(){assert.fail("unexpected page text access");}
  });
  const doc=(videos=[],hit=null)=>({
    documentElement:{lang:"en"},defaultView:{innerWidth:390,innerHeight:640},
    querySelectorAll:selector=>{assert.equal(selector,"video");return videos;},
    elementFromPoint:()=>hit
  });
  const frame=child=>Object.assign(box(),{localName:"iframe",contentDocument:child});
  const open=child=>({shadowRoot:child});
  const inspect=async(document,selected=false,page=null,manual=false)=>{
    let calls=0;
    const {elements}=popup({info:({func,target})=>{
      calls++;
      assert.deepEqual({...target},{tabId:42});
      return vm.runInNewContext("("+func+")()",{document,getSelection:()=>({isCollapsed:!selected}),KoePage:{state:()=>page}});
    },run:()=>{calls++;}});
    if (manual) elements["#web"].click();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls,1);
    return elements["#video"]["aria-pressed"]==="true";
  };
  const player=doc([box()]);
  assert.equal(await inspect(player),true);
  assert.equal(await inspect(doc([],frame(player))),true);
  assert.equal(await inspect(doc([],open(player))),true);
  assert.equal(await inspect(doc([],open(doc([],frame(player))))),true);
  assert.equal(await inspect(doc([box(160,90)],frame(null))),false);
  assert.equal(await inspect(doc([box(360,180,680)],open(doc([box(150,90)])))),false);
  assert.equal(await inspect(doc([],Object.assign(frame(player),{checkVisibility:()=>false}))),false);
  assert.equal(await inspect(doc([],frame(player)),true),false);
  assert.equal(await inspect(player,false,{scope:"article",mode:"dual",from:"en",to:"zh"}),false);
  assert.equal(await inspect(player,false,null,true),false);
});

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

test("selected paragraphs default to the detected language and use only the active tab", async () => {
  const files = [], args = [];
  const {elements, saved} = popup({language:"zh-CN", info:{lang:"ja-JP", selection:true}, run: options => {
    assert.equal(options.target.tabId, 42);
    assert.equal(options.target.allFrames, undefined);
    if (options.files) files.push(...options.files);
    if (options.args) args.push(...options.args);
    return {ok:true};
  }});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements["#from"].value,"ja");
  assert.equal(elements["#to"].value,"zh");
  assert.equal(elements["#scope"].value,"selection");
  await elements["#translate"].click();
  assert.deepEqual(files,["core.js","reader.js","page-dom.js","source-pool.js","page-session.js","lookup.js","page.js"]);
  assert.deepEqual({...args[0]}, {from:"ja",to:"zh",mode:"dual",scope:"selection"});
  assert.deepEqual([...saved], [["target","zh"],["mode","dual"]]);
});

test("restoring the page leaves captions alone; stop all disposes both", async () => {
  const stopped = [];
  const tab = {KoeNativeSession:{stop(){stopped.push("cc")}},KoePage:{stop(){stopped.push("web")}}};
  const {elements, stop} = popup({run: ({func}) => vm.runInNewContext('(' + func + ')()',tab)});
  await elements["#restore"].click();
  assert.deepEqual(stopped,["web"]);
  await stop.click();
  assert.deepEqual(stopped,["web","cc","web"]);
});

test("changing reading mode reuses an existing session and keeps the model warm", async () => {
  const changes = [];
  const tab = {KoePage:{switchMode(mode){changes.push(mode)},show(){changes.push("show")}}};
  const {elements} = popup({
    info:{page:{from:"de",to:"en",mode:"dual",ready:true,scope:"page",count:42}},
    run: ({func,args}) => vm.runInNewContext('(' + func + ')(...args)', {...tab,args})
  });
  await new Promise(resolve=>setImmediate(resolve));
  elements["#mode"].value = "only";
  elements["#mode"].change();
  await elements["#translate"].click();
  assert.deepEqual(changes,["only","show"]);
});

test("language labels follow detection, native selection, swap and an open reader", async () => {
  const {elements} = popup({info:{lang:"id-ID"},language:"zh-CN"});
  const reopened = popup({info:{page:{from:"he",to:"id",scope:"page",mode:"dual"}}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements["#fromName"].textContent,"Bahasa Indonesia");
  assert.equal(elements["#toName"].textContent,"简体中文");
  elements["#to"].value = "ar";
  elements["#to"].change();
  assert.equal(elements["#toName"].textContent,"العربية");
  elements["#swap"].click();
  assert.equal(elements["#fromName"].lang,"ar");
  assert.equal(elements["#fromName"].textContent,"العربية");
  assert.equal(elements["#toName"].lang,"id");
  assert.equal(elements["#toName"].textContent,"Bahasa Indonesia");
  assert.equal(reopened.elements["#fromName"].textContent,"עברית");
  assert.equal(reopened.elements["#toName"].textContent,"Bahasa Indonesia");
  assert.equal(reopened.elements["#web"]["aria-pressed"],"true");
  assert.equal(reopened.elements["#video"]["aria-pressed"],"false");
  assert.equal(reopened.elements["#reading"].hidden,false);
  assert.equal(reopened.elements["#captions"].hidden,true);
});

test("a late player probe cannot hide the focused language or change its value", async () => {
  let finish;
  const info = new Promise(resolve => { finish = resolve; });
  const {elements} = popup({info:()=>info});
  elements["#from"].focus();
  finish({lang:"ja",video:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements["#from"].value,"en");
  assert.equal(elements["#web"]["aria-pressed"],"true");
  assert.equal(elements["#reading"].hidden,false);
});

test("the primary action names the selected scope",async()=>{
  const {elements}=popup({info:{lang:"en"}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements["#translate"].textContent,"Translate main content");
  elements["#scope"].value="page";
  elements["#scope"].change();
  assert.equal(elements["#translate"].textContent,"Translate full page");
});

test("exact lookup only sends the language pair to the active tab and leaves the reader running", async () => {
  const calls = [];
  const {elements,saved,status} = popup({info:{lang:"en",selection:true,page:{from:"en",to:"ar",mode:"dual",scope:"article"}},
    run: options => { calls.push(options); return {ok:true}; }});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements["#lookup"].hidden,false);
  await elements["#lookup"].click();
  assert.equal(calls.length,2);
  assert.deepEqual([...calls[0].files],["core.js","lookup.js"]);
  assert.equal(calls[1].target.tabId,42);
  assert.deepEqual({...calls[1].args[0]}, {from:"en",to:"ar"});
  assert.match(calls[1].func.toString(), /KoeLookup.open/);
  assert.equal(saved.size,0);
  elements["#to"].value = "en";
  await elements["#lookup"].click();
  assert.match(status.textContent,/different/);
  assert.equal(calls.length,2);
});

test("lookup can be stopped on its own, and explains expired selections", async () => {
  let stopped = false;
  const tab = {KoeLookup:{active:true,stop(){stopped=true;},open(){return {ok:false,reason:"Select again."}}}};
  const {elements,status} = popup({info:{lang:"en",selection:true,lookup:true},
    run: ({func,args}) => func && vm.runInNewContext('(' + func + ')(...args)', {...tab,args})});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements["#stop"].hidden,false);
  await elements["#lookup"].click();
  assert.equal(status.textContent,"Select again.");
  await elements["#stop"].click();
  assert.ok(stopped);
  assert.equal(elements["#stop"].hidden,true);
});

test("unmatched language warns about the fallback until the reader checks the source", async () => {
  for (const detectLanguage of [async () => "und", async () => "cy", async () => { throw Error("tab closed"); }]) {
    const {elements:el, saved} = popup({language:"zh-CN",info:{lang:""},detectLanguage});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(el["#checkSource"]?.hidden,false);
    assert.equal(el["#from"].value,"en");
    assert.equal(el["#to"].value,"zh");
    el["#mode"].change();
    assert.equal(el["#checkSource"].hidden,false);
    el["#from"].change();
    assert.equal(el["#checkSource"].hidden,true);
    assert.equal(saved.size,0);
  }
});

test("the browser can supply a missing language, but cannot overrule a manual swap", async () => {
  const found = popup({info:{lang:""},detectLanguage:async () => "fr-CA"});
  let finish;
  const pending = popup({info:{lang:""},detectLanguage:() => new Promise(resolve => { finish=resolve; })});
  const unknown = popup({info:{lang:""},detectLanguage:async () => "und"});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(found.elements["#fromName"].textContent,"Français");
  assert.notEqual(found.elements["#checkSource"]?.hidden,false);
  assert.equal(unknown.elements["#checkSource"]?.hidden,false);
  unknown.elements["#swap"].click();
  assert.equal(unknown.elements["#checkSource"].hidden,true);
  pending.elements["#swap"].click();
  finish("fr");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pending.elements["#from"].value,"zh");
  assert.equal(pending.elements["#to"].value,"en");
  assert.notEqual(pending.elements["#checkSource"]?.hidden,false);
});

test("a detected source can match a saved target without silently reversing direction", async () => {
  const saved = new Map([["target","zh"],["mode","only"]]);
  const options = {language:"zh-CN",info:{lang:"zh-Hans",selection:true}};
  const calls = [];
  const first = popup(options);
  const {elements:e,status} = popup({...options,saved,run:op=>{calls.push(op);return {ok:true};}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(first.elements["#to"].value,"en");
  assert.equal(first.saved.size,0);
  assert.equal(e["#from"].value,"zh");
  assert.equal(e["#to"].value,"zh");
  assert.equal(e["#toName"].textContent,"简体中文");
  assert.match(status.textContent,/相同/);
  await e["#translate"].click();
  await e["#lookup"].click();
  assert.equal(calls.length,0);
  e["#video"].click();
  assert.doesNotMatch(status.textContent,/相同/);
  e["#web"].click();
  assert.match(status.textContent,/相同/);
  e["#from"].value = "ja";
  e["#from"].change({isTrusted:true});
  assert.doesNotMatch(status.textContent,/相同/);
  await e["#translate"].click();
  assert.deepEqual({...calls[1].args[0]},{from:"ja",to:"zh",mode:"only",scope:"selection",manualSource:true});
});

test("late language detection and reopening preserve an explicit target and swap", async () => {
  const saved = new Map([["target","zh-Hant"],["mode","only"]]);
  const auto = popup({saved,info:{lang:""},detectLanguage:async()=>"zh-HK"});
  let finish;
  const pending = new Promise(resolve=>{finish=resolve;});
  const {elements:e} = popup({saved,info:{lang:""},detectLanguage:()=>pending});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(auto.elements["#from"].value,"zh-Hant");
  assert.equal(auto.elements["#toName"].textContent,"繁體中文");
  assert.match(auto.status.textContent,/different/);
  e["#to"].value = "fr";
  e["#to"].change({isTrusted:true});
  finish("zh-CN");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(e["#toName"].textContent,"Français");
  const next = popup({saved,info:{lang:"ja"}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(next.elements["#to"].value,"fr");
  next.elements["#swap"].click({isTrusted:true});
  assert.equal(next.elements["#from"].value,"fr");
  assert.equal(next.elements["#toName"].textContent,"日本語");
  assert.deepEqual([...saved],[["target","ja"],["mode","only"]]);
  const last = popup({saved,info:{lang:"de"}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(last.elements["#from"].value,"de");
  assert.equal(last.elements["#to"].value,"ja");
});

test("a deliberate source correction can restart an empty session with the same pair", async () => {
  const calls = [];
  const page = {from:"ja",to:"zh",mode:"dual",scope:"page",count:0,ready:true};
  const {elements:e,status,saved} = popup({language:"zh",info:{page},run:opts=>{calls.push(opts);return {ok:true};}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(status.textContent,/原文语言/);
  assert.equal(e["#translate"].textContent,"展开阅读工具");
  for (const code of ["en","ja"]) {
    e["#from"].value=code;
    e["#from"].change({isTrusted:true});
  }
  assert.equal(e["#translate"].textContent,"翻译整页");
  await e["#translate"].click();
  assert.deepEqual({...calls[1].args[0]}, {from:"ja",to:"zh",mode:"dual",scope:"page",manualSource:true});
  assert.deepEqual([...saved],[["target","zh"],["mode","dual"]]);
});

test("a paused page rechecks an unmarked article without resetting the reader", async () => {
  const page = {from:"ja",to:"zh",mode:"only",scope:"page",ready:true,needsSource:true};
  const calls = [];
  const {elements:e,saved} = popup({info:{page,lang:""},language:"zh-CN",
    saved:new Map([["target","es"]]), detectLanguage:async () => "fr-CA",
    run:op=>{calls.push(op);return {ok:true};}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(e["#fromName"].textContent,"Français");
  assert.equal(e["#toName"].textContent,"简体中文");
  assert.equal(e["#translate"].textContent,"翻译整页");
  assert.equal(saved.get("target"),"es");
  await e["#translate"].click();
  assert.deepEqual({...calls[1].args[0]}, {from:"fr",to:"zh",mode:"only",scope:"page"});
});

test("only a stale source needs confirmation when detection fails", async () => {
  for (const needsSource of [true,false]) {
    const page = {from:"ja",to:"en",mode:"dual",scope:"article",ready:true,needsSource};
    let checks = 0;
    const {elements:e} = popup({info:{page,lang:""},detectLanguage:async()=>{checks++;return "und";}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(e["#checkSource"].hidden === false,needsSource);
    assert.equal(checks,Number(needsSource));
    assert.equal(e["#fromName"].textContent,"日本語");
    e["#swap"].click();
    assert.equal(e["#checkSource"].hidden,true);
  }
});
