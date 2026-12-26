const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const base = path.join(__dirname,"../extension");
const script = file => fs.readFileSync(path.join(base,file),"utf8");
const key = "B".repeat(32);
const origin = {origins:["https://api.cognitive.microsofttranslator.com/*"]};
const plain = object => JSON.parse(JSON.stringify(object));
const response = {status:200,json:async () => [{translations:[{text:"<b>你好</b>"}]}]};

// A popup with the real adapter, fake extension APIs and no network primitives.
function popup(zh = false) {
  const elements = {};
  function element(id) {
    const listeners = {};
    return elements[id] ??= {
      textContent:"", value:"", checked:false, disabled:false, hidden:false, options:[],
      add(option) { this.options.push(option); }, focus() {},
      addEventListener(type,listener) { listeners[type] = listener; },
      fire(type = "click", isTrusted = true) { return listeners[type]?.({isTrusted}); }
    };
  }
  const ui = {
    tab:7, doc:"abc", frame:0, selected:{ok:true,text:"  A <i>word</i>\n"},
    storage:new Map(), grants:[], removals:[], scripts:[], requests:[],
    allow:async () => true, reply:async () => response, granted:false,
    el:name => element("azure"+name), click:(name,trusted) => ui.el(name).fire("click",trusted),
    close:() => element("window").fire("pagehide")
  };
  ui.el("Panel").hidden = true;
  const context = vm.createContext({
    AbortSignal, AbortController, $:element, t:(en,cn) => zh ? cn : en,
    window:element("window"), from:{value:"en"}, to:{value:"zh-Hant"},
    Option:class { constructor(label,value) { this.label = label; this.value = value; } },
    activeTab:async () => ui.tab === null ? null : {tabId:ui.tab},
    localStorage:{
      getItem:id => ui.storage.get(id), setItem:(id,value) => ui.storage.set(id,value),
      removeItem:id => ui.storage.delete(id)
    },
    KoeLookup:{read:() => ui.selected},
    chrome:{
      scripting:{executeScript:async options => {
        ui.scripts.push(options);
        return [{frameId:ui.frame,documentId:ui.doc,result:options.func?.()}];
      }},
      permissions:{
        request:async options => {
          ui.grants.push(plain(options));
          return ui.granted = await ui.allow();
        },
        remove:async options => { if (ui.blockRemoval) throw Error(); ui.removals.push(plain(options)); ui.granted = false; },
        contains:async () => ui.granted
      }
    },
    fetch:async (url,options) => { ui.requests.push({url,options}); return ui.reply(); }
  });
  vm.runInContext(script("azure.js"),context);
  vm.runInContext(script("azure-popup.js"),context);
  return ui;
}
async function ready() {
  const ui = popup();
  await ui.click("Open");
  ui.el("Key").value = key;
  return ui;
}

test("only a trusted open reads the preview, and only a trusted send asks for access", async () => {
  const ui = popup(true);
  await ui.click("Open",false);
  await ui.click("Send");
  assert.equal(ui.scripts.length,0);
  await ui.click("Open");
  assert.equal(ui.el("Preview").textContent,ui.selected.text);
  assert.equal(ui.el("From").options.length,129);
  assert.equal(ui.el("To").value,"zh-Hant");
  assert.equal(ui.el("To").options.find(o => o.value === "zh-Hant").label,"繁体中文");
  ui.el("Key").value = key;
  await ui.click("Send",false);
  await ui.click("Refresh",false);
  assert.equal(ui.scripts.length,2);
  assert.equal(ui.grants.length,0);
  assert.equal(ui.requests.length,0);
  const sent = ui.click("Send");
  assert.deepEqual(ui.grants,[origin]); // Synchronous, still in the trusted click.
  await ui.click("Send");
  await sent;
  assert.equal(ui.grants.length,1);
  assert.deepEqual(plain(ui.scripts),[
    {target:{tabId:7},files:["lookup.js"]},
    {target:{tabId:7,documentIds:["abc"]}},
    {target:{tabId:7,documentIds:["abc"]}}
  ]);
  for (const read of ui.scripts.slice(1)) assert.match(String(read.func),/^\(\) => globalThis\.KoeLookup\.read\(\)$/);
  assert.equal(ui.requests.length,1);
  assert.equal(ui.requests[0].options.headers["Ocp-Apim-Subscription-Key"],key);
  assert.deepEqual(JSON.parse(ui.requests[0].options.body),[{Text:ui.selected.text}]);
  assert.equal(ui.el("Result").textContent,"<b>你好</b>");
  assert.equal(ui.el("Result").hidden,false);
  assert.equal(ui.el("Key").value,"");
  assert.equal(ui.storage.size,0);
  ui.el("From").fire("change");
  assert.equal(ui.el("Result").hidden,true);
});

test("missing selection, empty preview, invalid key and equal languages need no permission", async () => {
  const ui = popup();
  ui.selected = {ok:false,reason:"Select text first."};
  await ui.click("Open");
  assert.equal(ui.el("Status").textContent,ui.selected.reason);
  assert.equal(ui.el("Send").disabled,true);
  for (const text of [" ", "x".repeat(2001)]) {
    ui.selected = {ok:true,text};
    await ui.click("Refresh");
    assert.equal(ui.el("Send").disabled,true);
  }
  ui.selected = {ok:true,text:"OK"};
  await ui.click("Refresh");
  assert.equal(ui.el("Send").disabled,false);
  ui.el("Key").value = "bad";
  await ui.click("Send");
  ui.el("Key").value = key;
  ui.el("To").value = "en";
  await ui.click("Send");
  assert.equal(ui.grants.length,0);
  assert.equal(ui.requests.length,0);
});

test("refuse stale tabs, documents, frames, selections and modified previews after approval", async () => {
  for (const change of [
    ui => { ui.tab = 9; }, ui => { ui.tab = null; }, ui => { ui.doc = "def"; },
    ui => { ui.frame = 1; }, ui => { ui.selected = {ok:false}; },
    ui => { ui.selected.text = ui.selected.text.trim(); }, ui => { ui.el("Preview").textContent = "edited"; }
  ]) {
    const ui = await ready();
    ui.el("Remember").checked = true;
    ui.allow = async () => { change(ui); return true; };
    await ui.click("Send");
    assert.equal(ui.requests.length,0);
    assert.equal(ui.storage.size,0);
    assert.equal(ui.el("Send").disabled,true);
    assert.equal(ui.el("Preview").textContent,"");
  }
});

test("denial and rejected permission never persist the key or read again, retry stays manual", async () => {
  const ui = await ready();
  ui.el("Remember").checked = true;
  for (const allow of [async () => false, async () => { throw Error(key); }]) {
    ui.allow = allow;
    await ui.click("Send");
    assert.equal(ui.scripts.length,2);
    assert.equal(ui.requests.length,0);
    assert.equal(ui.storage.size,0);
    assert.ok(!ui.el("Status").textContent.includes(key));
  }
  ui.allow = async () => true;
  await ui.click("Send");
  assert.deepEqual([...ui.storage.values()],[key]);
  await ui.click("Back");
  assert.equal(ui.el("Key").value,"");
  assert.equal(ui.el("Preview").textContent,"");
  await ui.click("Open");
  assert.equal(ui.el("Key").value,key);
  assert.equal(ui.el("Remember").checked,true);
  assert.equal(ui.requests.length,1);
  await ui.click("Forget");
  assert.equal(ui.el("Key").value,"");
  assert.equal(ui.storage.size,0);
  assert.deepEqual(ui.removals,[origin]);
  assert.equal(ui.granted,false);
});

test("canceled permission cannot send later or undo a subsequent revoke", async () => {
  const ui = await ready();
  const prompt = Promise.withResolvers();
  ui.allow = () => prompt.promise;
  const sent = ui.click("Send");
  await ui.click("Cancel");
  // A second permission request may be denied while the first dialog is still open.
  ui.el("Key").value = key;
  ui.allow = async () => false;
  await ui.click("Send");
  const forgotten = ui.click("Forget");
  await new Promise(resolve => setImmediate(resolve));
  prompt.resolve(true);
  await Promise.all([sent,forgotten]);
  assert.equal(ui.requests.length,0);
  assert.equal(ui.granted,false);
  assert.equal(ui.el("Key").value,"");
});

test("a failed clear and revoke reports both problems",async()=>{
  const ui = await ready();
  ui.storage.delete = () => {throw Error();};
  ui.blockRemoval = true;
  await ui.click("Forget");
  assert.match(ui.el("Status").textContent,/saved key may remain.*site access/);
});

test("unchecking remember removes the saved key before another send", async () => {
  const ui = await ready();
  ui.el("Remember").checked = true;
  await ui.click("Send");
  assert.deepEqual([...ui.storage.values()],[key]);
  ui.el("Remember").checked = false;
  ui.el("Remember").fire("change");
  assert.equal(ui.storage.size,0);
  await ui.click("Refresh");
  await ui.click("Send");
  assert.equal(ui.storage.size,0);
  assert.equal(ui.el("Key").value,"");
  assert.equal(ui.requests.length,2);
});

test("a second click after a fast paid response cannot submit the same preview again",async()=>{
  const ui = await ready();
  ui.el("Remember").checked = true;
  await ui.click("Send");
  await ui.click("Send");
  assert.equal(ui.grants.length,1);
  assert.equal(ui.requests.length,1);
  assert.equal(ui.el("Send").disabled,true);
  ui.el("To").value = "ar";
  ui.el("To").fire("change");
  assert.equal(ui.el("Send").disabled,false);
  await ui.click("Send");
  assert.equal(ui.requests.length,2);
});

test("cancel, back and pagehide abort in-flight fetches and ignore late responses", async () => {
  for (const exit of ["Cancel","Back","pagehide"]) {
    const ui = await ready();
    const started = Promise.withResolvers(), late = Promise.withResolvers();
    ui.reply = () => { started.resolve(); return late.promise; };
    const sent = ui.click("Send");
    await started.promise;
    if (exit === "pagehide") ui.close(); else await ui.click(exit);
    assert.equal(ui.requests[0].options.signal.aborted,true);
    late.resolve(response);
    await sent;
    assert.equal(ui.el("Key").value,"");
    assert.equal(ui.el("Result").textContent,"");
    assert.equal(ui.el("Result").hidden,true);
    assert.equal(ui.el("Panel").hidden,exit !== "Cancel");
  }
});

test("network errors never echo the provider message and retry requires a new click", async () => {
  const ui = await ready();
  ui.reply = async () => { throw Error(key+ui.selected.text); };
  await ui.click("Send");
  assert.equal(ui.requests.length,1);
  assert.equal(ui.el("Status").textContent,"Couldn’t reach Azure.");
  assert.equal(ui.el("Result").textContent,"");
  ui.reply = async () => response;
  await ui.click("Send");
  assert.equal(ui.requests.length,2);
  assert.equal(ui.el("Result").hidden,false);
});

test("a remembered key and a double click on Cancel cannot issue a second request",async()=>{
  const ui = await ready();
  ui.el("Remember").checked = true;
  const started = Promise.withResolvers(), late = Promise.withResolvers();
  ui.reply = () => { started.resolve(); return late.promise; };
  const sent = ui.click("Send");
  await started.promise;
  await ui.click("Cancel");
  ui.reply = async () => response;
  await ui.click("Send");
  late.resolve(response);
  await sent;
  assert.equal(ui.requests.length,1);
  assert.equal(ui.storage.size,0);
  assert.equal(ui.el("Send").disabled,true);
  await ui.click("Refresh");
  assert.equal(ui.el("Send").disabled,false);
});

test("failed authentication preserves a previous key even when the replacement was opted in",async()=>{
  const ui = await ready();
  ui.storage.set("azureKey","C".repeat(32));
  ui.el("Remember").checked = true;
  ui.reply = async () => ({status:401});
  await ui.click("Send");
  assert.equal(ui.storage.get("azureKey"),"C".repeat(32));
  assert.match(ui.el("Status").textContent,/Check your Azure/);
});

test("a local save failure after a reply keeps the paid result visible without resending",async()=>{
  const ui = await ready();
  ui.storage.set = () => {throw Error("quota");};
  ui.el("Remember").checked = true;
  await ui.click("Send");
  assert.equal(ui.el("Result").textContent,"<b>你好</b>");
  assert.equal(ui.el("Send").disabled,true);
  assert.match(ui.el("Status").textContent,/local storage/);
  assert.equal(ui.requests.length,1);
});
