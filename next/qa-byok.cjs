// CI only. Load the shipped popup in an isolated HTTP origin, without a server,
// extension installation, real permissions, provider account or network access.
const {chromium} = require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const origin = "http://koe.test";
const assets = new Map(["popup.html","popup.css","icons/icon-128.png","core.js",
  "popup.js","azure.js","azure-popup.js"].map(file => [origin+"/"+file,path.join(__dirname,"extension",file)]));
const key = "fake-local-only-".repeat(3);
const original = "The <strong>garden</strong> gate is open.";
const selection = "Un <b>jardin</b>\n" + "x".repeat(120);
const answer = "一座 <em>花園</em>\n" + "Y".repeat(120);

function installMocks({origin,original,answer}) {
  if (location.origin !== origin) return;
  const state = window.qa = {
    selection:original, grant:false, access:false, grants:0, revokes:0, hold:false, aborted:0, sends:[]
  };
  const frame = {frameId:0,documentId:"fixture"};
  const expected = request => request.origins?.length === 1 &&
    request.origins[0] === "https://api.cognitive.microsofttranslator.com/*";
  Object.assign(window.chrome ??= {}, {
    tabs:{query:async () => [{id:42}]},
    scripting:{executeScript:async ({target,files}) => {
      if (target.tabId !== 42) return [];
      if (files) return files.join() === "lookup.js" ? [frame] : [];
      if (!target.documentIds) return [{...frame,result:{lang:"en",selection:true}}];
      return target.documentIds[0] === frame.documentId
        ? [{...frame,result:{ok:true,text:state.selection}}] : [];
    }},
    permissions:{
      request:async request => {
        state.grants++;
        return state.access = expected(request) && state.grant;
      },
      remove:async request => {
        if (!expected(request)) return false;
        state.revokes++;
        state.access = false;
        return true;
      },
      contains:async () => state.access
    }
  });
  window.fetch = async (url,init) => {
    const {searchParams} = new URL(url);
    state.sends.push({text:JSON.parse(init.body)[0].Text,from:searchParams.get("from"),to:searchParams.get("to")});
    if (state.hold) return new Promise((resolve,reject) => {
      init.signal.addEventListener("abort", () => { state.aborted++; reject(init.signal.reason); },{once:true});
    });
    return Response.json([{translations:[{text:answer}]}]);
  };
}

async function check(browser,locale,width) {
  // Include a constrained 196 CSS px layout on the same 392 physical pixels.
  // This exercises reflow at 2x density without changing browser preferences.
  const context = await browser.newContext({locale,viewport:{width,height:600},
    deviceScaleFactor:width === 196 ? 2 : 1,
    offline:true,serviceWorkers:"block",colorScheme:width === 320 ? "dark" : "light"});
  const errors = [];
  await context.route("**/*", route => {
    const request = route.request();
    const file = assets.get(request.url());
    if (request.url() === origin+"/favicon.ico" && request.method() === "GET") return route.fulfill({status:204});
    if (file && request.method() === "GET") return route.fulfill({path:file,headers:{
      "Content-Security-Policy":"default-src 'self'; connect-src 'none'; object-src 'none'; form-action 'none'"
    }});
    errors.push("Unexpected request: "+request.resourceType());
    return route.abort();
  });
  await context.addInitScript(installMocks,{origin,original,answer});
  const p = await context.newPage();
  p.setDefaultTimeout(6000);
  p.on("pageerror",error => errors.push(error.message));
  const t = (en,zh) => locale === "zh-CN" ? zh : en;
  const field = name => p.locator("#azure"+name);
  const focused = async name => assert.equal(await p.evaluate(() => document.activeElement.id),"azure"+name);
  const status = async text => {
    await p.waitForFunction(text => document.querySelector("#azureStatus").textContent === text,text);
    assert.ok(await field("Status").isVisible());
  };
  const fits = async () => assert.deepEqual(await p.evaluate(() =>
    [...document.querySelectorAll("html,body,main,button,.pair,.choice,.option,#azurePreview,#azureResult")]
      .filter(el => el.scrollWidth > el.clientWidth+1).map(el => [el.id || el.className || el.tagName,
        el.querySelector("select")?.id,el.clientWidth,el.scrollWidth])),[]);
  // A native select can clip the selected value without causing page overflow.
  // Exercise every choice in both directions, including long and RTL labels.
  const checkPair = async (ids,count) => {
    const problems = await p.evaluate(({ids,count}) => {
      const issues = [];
      for (const id of ids) {
        const field = document.getElementById(id), value = document.getElementById(id+"Name");
        const saved = field.value;
        const choose = code => {
          field.value = code;
          field.dispatchEvent(new Event("change",{bubbles:true}));
        };
        if (field.options.length !== count || !field.labels.length || value.getAttribute("aria-hidden") !== "true") issues.push(id);
        for (const option of field.options) {
          choose(option.value);
          const box = field.getBoundingClientRect(), text = value.getBoundingClientRect();
          if (value.textContent !== option.label || !text.width || !text.height ||
              value.scrollWidth > value.clientWidth+1 || value.scrollHeight > value.clientHeight+1 ||
              text.top < box.top || text.bottom > box.bottom || text.left < box.left || text.right > box.right ||
              (count === 39 && ["ar","he"].includes(option.value) && getComputedStyle(value).direction !== "rtl")) {
            issues.push([id,option.value,option.label]);
          }
        }
        choose(saved);
      }
      return issues;
    }, {ids,count});
    assert.deepEqual(problems,[],locale+" at "+width+"px");
  };
  const open = async () => {
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => !document.querySelector("#azureSend").disabled);
    await focused("Back");
    assert.ok(await p.locator("#home").isHidden());
    assert.ok(await field("Panel").isVisible());
  };
  await p.goto(origin+"/popup.html");
  await p.locator("#lookup").waitFor();
  assert.ok(await field("Panel").isHidden());
  await fits();
  await checkPair(["from","to"],39);
  await checkPair(["scope"],3);
  await checkPair(["mode"],2);
  if (width === 392) {
    await p.evaluate(() => document.documentElement.style.zoom = "1.5");
    await fits();
    await checkPair(["from","to"],39);
    await checkPair(["scope"],3);
    await checkPair(["mode"],2);
    await p.evaluate(() => document.documentElement.style.zoom = "");
  }
  await p.locator("#from").selectOption("id");
  await p.locator("#to").selectOption("ar");
  await p.locator("#from").focus();
  await p.keyboard.press("Tab");
  assert.equal(await p.evaluate(()=>document.activeElement.id),"swap");
  await p.keyboard.press("Enter");
  assert.equal(await p.locator("#fromName").textContent(),"العربية");
  assert.equal(await p.locator("#toName").textContent(),"Bahasa Indonesia");
  await p.keyboard.press("Tab");
  assert.equal(await p.evaluate(()=>document.activeElement.id),"to");
  // On macOS ArrowDown opens the system picker without committing a value.
  // Exercise the native select via keyboard type-ahead there.
  if (process.platform === "darwin") {
    await p.keyboard.press("f");
    assert.equal(await p.locator("#to").inputValue(),"fr");
  } else {
    await p.keyboard.press("ArrowDown");
  }
  assert.notEqual(await p.locator("#to").inputValue(),"id");
  assert.equal(await p.locator("#toName").textContent(),await p.locator("#to").evaluate(el=>el.selectedOptions[0].label));
  await p.locator("#from").selectOption("en");
  await p.locator("#to").selectOption("zh");
  await field("Open").focus();
  await open();
  assert.equal(await field("Preview").textContent(),original);
  assert.ok(await field("Notice").isVisible());
  assert.ok(await field("Send").isVisible());
  assert.equal(await field("Key").getAttribute("type"),"password");
  assert.equal(await field("Remember").isChecked(),false);
  assert.match(await p.locator(".remember").innerText(),t(/unencrypted/,/未加密/));
  assert.match(await field("Notice").innerText(),/Microsoft/);
  assert.match(await field("Send").innerText(),t(/charges may apply/,/可能收费/));
  assert.equal(await field("Send").getAttribute("aria-describedby"),"azureNotice");
  assert.equal(await field("Status").getAttribute("role"),"status");
  await checkPair(["azureFrom","azureTo"],129);
  for (const name of ["From","To"]) {
    const options = await field(name).evaluate(el => [...el.options].map(o => [o.value,o.label.trim()]));
    assert.equal(options.length,129);
    for (const column of [0,1]) assert.equal(new Set(options.map(o => o[column]).filter(Boolean)).size,129);
  }
  await fits();
  for (const name of ["Refresh","Preview","From","To","Key","Remember","Send"]) {
    await p.keyboard.press("Tab");
    await focused(name);
    if (name === "Key") await p.keyboard.insertText(key);
    if (name === "Remember") await p.keyboard.press("Space");
  }
  assert.ok(await field("Remember").isChecked());
  assert.equal(await p.evaluate(() => qa.grants),0);
  await p.keyboard.press("Enter");
  await status(t("Access not granted. Nothing sent.","未授权，未发送选区。"));
  assert.deepEqual(await p.evaluate(() => [qa.grants,qa.sends.length,localStorage.getItem("azureKey")]),[1,0,null]);

  await field("Remember").uncheck();
  await p.evaluate(() => { qa.grant = qa.hold = true; });
  await field("Send").click();
  await status(t("Translating…","正在翻译…"));
  assert.ok(await field("Send").isHidden());
  assert.ok(await field("Key").isDisabled());
  await field("Cancel").click();
  await status(t("Canceled. Refresh the selection to try again.","已取消。如需再试，请重新读取选区。"));
  assert.ok(await field("Send").isDisabled());
  assert.deepEqual(await p.evaluate(() => [qa.sends.length,qa.aborted]),[1,1]);
  assert.equal(await field("Key").inputValue(),"");
  assert.ok(await field("Result").isHidden());

  await p.evaluate(text => { qa.selection = text; qa.hold = false; },selection);
  await field("Refresh").click();
  await p.waitForFunction(() => !document.querySelector("#azureSend").disabled);
  assert.equal(await field("Preview").textContent(),selection);
  await field("From").selectOption("fr");
  await field("To").selectOption("zh-Hant");
  await field("Key").fill(key);
  await field("Remember").check();
  await field("Send").click();
  await field("Result").waitFor();
  assert.deepEqual(await p.evaluate(() => qa.sends[1]),{text:selection,from:"fr",to:"zh-Hant"});
  assert.equal(await field("Result").textContent(),answer);
  assert.equal(await p.locator("#azurePreview *,#azureResult *").count(),0);
  assert.equal(await field("Status").textContent(),"");
  assert.ok(await p.evaluate(value => localStorage.getItem("azureKey") === value,key));
  await fits();
  await field("Back").press("Enter");
  await focused("Open");
  await open();
  assert.ok(await field("Remember").isChecked());
  assert.equal(await field("Key").inputValue(),key);
  assert.ok(await field("Result").isHidden());
  await field("Forget").click();
  await status(t("Key cleared and access removed.","已清除密钥并撤销访问权限。"));
  assert.equal(await field("Remember").isChecked(),false);
  assert.equal(await field("Key").inputValue(),"");
  assert.deepEqual(await p.evaluate(() => [qa.sends.length,qa.revokes,qa.access,localStorage.getItem("azureKey")]),
    [2,1,false,null]);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log("PASS offline popup",locale,width,"keyboard, all 39 native and 129 Azure labels, RTL, denial, cancel, plain text, save and revoke");
}

(async () => {
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_TEST || chromium.executablePath(),
    args:["--disable-background-networking","--disable-extensions","--host-resolver-rules=MAP * ~NOTFOUND"]});
  try {
    for (const locale of ["en-US","zh-CN"]) for (const width of [159,164,196,280,320,342,392]) await check(browser,locale,width);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
