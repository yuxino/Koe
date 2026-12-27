// Full Chrome only. No Translator stubs and no pre-written bilingual sample.
// The browser itself grants activeTab when the extension toolbar action fires.
const assert = require("node:assert/strict");

module.exports = async function checkReader({ctx,page,url,extensionId,call,probe}) {
  const panel = await ctx.newPage();
  const browser = await ctx.browser().newBrowserCDPSession();
  const reader = page.locator("[data-koe-reader]");
  const article = url.replace("index.html", "reading.html");
  const cycle = page.locator("#intro [data-koe-line]");
  const pair = () => panel.evaluate(async () => {
    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
    const [frame] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{
      if (!globalThis.Translator) return "unsupported";
      return Translator.availability({sourceLanguage:"en",targetLanguage:"zh"});
    }});
    return frame.result;
  });
  async function openPopup(button, expected) {
    await page.bringToFront();
    // openPopup() alone doesn't grant activeTab. Use the actual tab target.
    const {targetInfos} = await browser.send("Target.getTargets",{filter:[{type:"tab"}]});
    const target = targetInfos.find(t=>t.url===page.url());
    assert.ok(target,"Target tab missing");
    await browser.send("Extensions.triggerAction",{id:extensionId,targetId:target.targetId});
    await panel.waitForFunction(({button,expected}) => {
      const doc = chrome.extension.getViews({type:"popup"})[0]?.document;
      if (!doc?.getElementById(button)?.getClientRects().length) return false;
      return !expected || doc.getElementById("scope").value === expected;
    }, {button,expected}, {polling:60,timeout:5000});
    const {action,layout} = await panel.evaluate(button=>{
      const win=chrome.extension.getViews({type:"popup"})[0];
      const id=name=>win.document.getElementById(name);
      const action=[id("from").value,id("to").value,id("scope").value];
      const {documentElement,body}=win.document;
      const layout={viewport:win.innerWidth,client:documentElement.clientWidth,
        body:body.offsetWidth,content:body.scrollWidth,document:documentElement.scrollWidth};
      id(button).click();
      return {action,layout};
    },button);
    // A newly created headless action surface may still have a zero viewport.
    // Check its intrinsic width even then, rather than skipping the popup.
    const measuring=layout.viewport<160;
    assert.equal(layout.body,measuring?392:Math.min(layout.client,392),JSON.stringify(layout));
    assert.ok(layout.body>=280 && layout.content<=layout.body+1,JSON.stringify(layout));
    if (!measuring) assert.ok(layout.document<=layout.client+1,JSON.stringify(layout));
    console.log("PASS production toolbar layout",button,JSON.stringify(layout));
    if (expected) assert.deepEqual(action,["en","zh",expected]);
    if (button==="restore") {
      await panel.waitForFunction(() => {
        const win=chrome.extension.getViews({type:"popup"})[0];
        return win?.document.getElementById("status")?.textContent==="Page restored.";
      },null,{polling:60,timeout:5000});
      await panel.evaluate(()=>chrome.extension.getViews({type:"popup"})[0].close());
    }
    await panel.waitForFunction(()=>chrome.extension.getViews({type:"popup"}).length===0,null,{polling:60,timeout:5000});
  }
  const label = selector => call(selector,"function(){return this.innerText}");
  async function press(selector) {
    const point=await call(selector,"function(){const r=this.getBoundingClientRect();return r.width>0 && r.height>0 ? [r.left+r.width/2,r.top+r.height/2] : null}");
    assert.ok(point,selector+" must be visible");
    await page.mouse.click(...point);
  }
  const blocked = why => {
    if (probe === "required") throw new Error(why);
    console.log("::warning::NATIVE MODEL UNVERIFIED — "+why);
  };
  async function videoFromPopup(){
    await page.goto(url);
    await page.waitForFunction(()=>document.querySelector("video").readyState>=2);
    await openPopup("start");
    await page.evaluate(async()=>{
      const v=document.querySelector("video");
      v.currentTime=2.6;
      await new Promise(r=>v.addEventListener("seeked",r,{once:true}));
    });
  }
  async function closeVideo() {
    await press(".close");
    await page.waitForFunction(()=>document.querySelector("video").textTracks[0].mode==="showing");
    assert.deepEqual(await page.evaluate(()=>[...document.querySelector("video").textTracks].map(t=>t.mode)),["showing","disabled"]);
  }
  async function lookup(requireOutput) {
    const card=page.locator("[data-koe-lookup]");
    const before=await page.locator("article").innerHTML();
    const phrase=page.locator("#intro em");
    await phrase.scrollIntoViewIfNeeded();
    await phrase.evaluate(el=>getSelection().selectAllChildren(el));
    await openPopup("lookup","selection");
    await card.waitFor({state:"attached"});
    assert.equal(await label("blockquote"),"open the window");
    assert.match(await label("span"),/\ben\s*→\s*zh\b/i);
    const pack=await pair();
    const needsStart=pack==="downloadable" || pack==="downloading";
    const deadline=Date.now()+(requireOutput?20000:5000);
    const status=function() {
      const retry=this.getRootNode().querySelector("button.retry");
      return [this.innerText.trim(),this.lang==="zh",!!retry?.getClientRects().length];
    };
    let text="", done=false, waiting=false, confirmed=false;
    do {
      [text,done,waiting]=await call("p[role=status]",status.toString());
      if (done || (!requireOutput && text && (!needsStart || waiting))) break;
      // Never start a download in the cold toolbar check.
      if (requireOutput && waiting && !confirmed) {
        await press("button.retry");
        confirmed=true;
      }
      await page.waitForTimeout(150);
    } while (Date.now()<deadline);
    assert.ok(text,"Missing lookup status");
    assert.equal(await page.locator("[data-koe-reader],[data-koe-line]").count(),0);
    if (requireOutput) {
      assert.ok(done,"Lookup did not produce a translation: "+text);
      assert.match(text,/\p{Script=Han}/u);
      await press("button.close");
    } else {
      if (needsStart) assert.ok(waiting || done,"Missing language pack confirmation");
      await page.keyboard.press("Escape");
    }
    await card.waitFor({state:"detached"});
    assert.equal(await page.locator("article").innerHTML(),before);
    console.log("PASS production popup selection lookup, "+(requireOutput?"native output and close button":"status and Escape"));
  }
  async function publicArticle(requireOutput) {
    // In a clean test profile, a second site can see "downloadable" again.
    // Read only one public paragraph. Do not record the text or the page.
    const response=await page.goto("https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API",
      {waitUntil:"domcontentloaded",timeout:25000});
    assert.ok(response?.ok(),"MDN status "+response?.status());
    const paragraph=page.locator("main p").filter({hasText:"asynchronously"}).first();
    await paragraph.scrollIntoViewIfNeeded();
    const initial=await paragraph.innerHTML();
    await paragraph.evaluate(el=>getSelection().selectAllChildren(el));
    await openPopup("translate","selection");
    await reader.waitFor();
    const state=await pair();
    console.log("MDN site state",state);
    if (requireOutput) {
      const result=paragraph.locator("[data-koe-line]");
      const deadline=Date.now()+25000;
      let consent=false;
      while (!await result.count() && Date.now()<deadline) {
        const detail=await label(".detail");
        if (!consent && /Start translation/.test(detail)) {
          await press(".detail .confirm");
          consent=true;
        }
        await page.waitForTimeout(250);
      }
      assert.match(await result.innerText(),/\p{Script=Han}/u);
      assert.equal(await page.locator("pre [data-koe-line],nav [data-koe-line]").count(),0);
      console.log("PASS native English-Chinese output in a selected MDN paragraph");
    }
    await openPopup("restore");
    await reader.waitFor({state:"detached"});
    assert.equal(await paragraph.innerHTML(),initial);
    console.log("PASS MDN selection, activeTab, restore and inline links");
  }
  await panel.goto("chrome-extension://"+extensionId+"/popup.html");
  await page.bringToFront();
  try {
    await page.goto(article);
    const original=await page.locator("article").innerHTML();
    await lookup(false);
    // The visual midpoint of “open the window” can select only a space.
    await page.locator("#intro em").dblclick({position:{x:8,y:8}});
    assert.equal(await page.evaluate(()=>getSelection().toString().trim()),"open");
    await openPopup("translate","selection");
    await reader.waitFor();
    const status=await pair();
    console.log("Chrome version",ctx.browser().version(),"cold pair",status);
    if (status==="downloadable") {
      await page.waitForFunction(()=>document.querySelector("[data-koe-reader]")?.getBoundingClientRect().width>0);
      assert.match(await label(".detail"),/may download a language pack if needed/);
      assert.equal(await label(".detail .confirm"),"Start translation");
      assert.equal(await page.locator("[data-koe-line]").count(),0);
    }
    await press(".close");
    await reader.waitFor({state:"detached"});
    assert.equal(await page.locator("article").innerHTML(),original);
    console.log("PASS actual Chrome action popup, selected paragraphs, reader close and source preservation (production activeTab)");
    await videoFromPopup();
    await call("#target",'function(){this.value="1";this.dispatchEvent(new Event("change",{bubbles:true}))}');
    await page.waitForTimeout(350);
    assert.match(await label(".original"),/learning/);
    assert.match(await label(".secondary"),/学习/);
    await closeVideo();
    console.log("PASS production toolbar video entry, both native tracks, seek and restore");
    if (process.env.KOE_TEST_MDN==="1") await publicArticle(false);
    if (!probe) {console.log("SKIP native inference (opt in with KOE_TEST_READER=1)");return;}
    if (["unavailable","unsupported"].includes(status)) return blocked(status);
    await page.goto(article);
    // Only monitor browser diagnostics on the bundled, local article. Stop
    // before navigating to any third-party page.
    const diagnose=message=>{
      if (/translat|language pack/i.test(message.text()) && !message.text().includes("Built-In AI features")) {
        console.log("Chrome translation service",message.text().slice(0,200));
      }
    };
    page.on("console",diagnose);
    await openPopup("translate","article");
    await reader.waitFor();
    const started=Date.now();
    const waitUntil=started+90000;
    let prior="", confirmed=false, retried=false;
    while (Date.now()<waitUntil) {
      if (await cycle.count()) break;
      const detail=await label(".detail");
      if (detail!==prior) {console.log("READER SETUP",Date.now()-started,JSON.stringify(detail));prior=detail;}
      if (/Start translation/.test(detail)) {
        assert.ok(!confirmed,"Retry requested a second confirmation for the same language pair");
        await press(".detail .confirm");
        confirmed=true;
      }
      if (/couldn’t prepare|couldn’t start/i.test(detail)) {
        assert.equal(await page.locator("article").innerHTML(),original);
        if (retried) break;
        assert.equal(await label(".detail .confirm"),"Try again");
        console.log("READER RETRY",Date.now()-started,"ms after first start, pair",await pair());
        await press(".detail .confirm");
        retried=true;
      }
      if (/isn’t available|can’t check|needs a supported/i.test(detail)) break;
      await page.waitForTimeout(300);
    }
    page.off("console",diagnose);
    if (!(await cycle.count())) {
      assert.equal(await page.locator("article").innerHTML(),original);
      await press(".close");
      await reader.waitFor({state:"detached"});
      return blocked("No Chrome output after "+(Date.now()-started)+" ms. Last status "+JSON.stringify(prior));
    }
    const first=await cycle.innerText();
    assert.match(first,/\p{Script=Han}/u);
    console.log("NATIVE ARTICLE",Date.now()-started,"ms",retried?"after a retry":"first attempt",JSON.stringify(first),"post-create pair",await pair());
    await page.locator("#rich [data-koe-line]").waitFor({timeout:20000});
    await page.locator("#live [data-koe-line]").waitFor({timeout:20000});
    const old=await page.locator("#live [data-koe-line]").innerText();
    await press('.modes button:nth-child(3)');
    assert.match(await page.locator("#intro").innerText(),/\p{Script=Han}/u);
    assert.equal(await page.locator("#rich a").first().getAttribute("href"),"#guide");
    await page.keyboard.press("Alt+j");
    assert.equal(await page.locator("article").innerHTML(),original);
    await press('.modes button:nth-child(2)');
    await page.locator("#update").click();
    await page.locator("#more").click();
    await page.waitForFunction(old=>{
      const revised=document.querySelector("#live [data-koe-line]")?.innerText||"";
      const added=document.querySelector("#notes [data-koe-line]")?.innerText||"";
      return revised!==old && /\p{Script=Han}/u.test(revised) && /\p{Script=Han}/u.test(added);
    },old,{timeout:30000});
    console.log("NATIVE DYNAMIC",JSON.stringify(await page.locator("#live [data-koe-line]").innerText()),
      JSON.stringify(await page.locator("#notes [data-koe-line]").innerText()));
    await openPopup("restore");
    await reader.waitFor({state:"detached"});
    assert.equal(await page.locator("#live").innerText(),"The bird has flown away.");
    assert.equal(await page.locator("[data-koe-line]").count(),0);
    console.log("PASS Chrome native inference from the reading popup, mode switches, dynamic update and restore");
    await lookup(true);

    await videoFromPopup();
    await call("#local",'function(){this.value="zh";this.dispatchEvent(new Event("change",{bubbles:true}))}');
    const limit=Date.now()+10000;
    while (await call("#translate","function(){return this.disabled||this.hidden}")) {
      if (Date.now()>limit) throw Error(await label(".status"));
      await page.waitForTimeout(100);
    }
    await press("#translate");
    const until=Date.now()+20000;
    let caption="";
    while (Date.now()<until) {
      caption=await label(".secondary");
      if (/\p{Script=Han}/u.test(caption)) break;
      await page.waitForTimeout(200);
    }
    assert.match(await label(".original"),/learning/);
    assert.equal(await call("#target","function(){return this.value}"),"");
    assert.match(caption,/\p{Script=Han}/u);
    console.log("NATIVE SUBTITLE",JSON.stringify(caption));
    await closeVideo();
    console.log("PASS Chrome native translation of the English subtitle with second track off");
    if (process.env.KOE_TEST_MDN==="1") await publicArticle(true);
    else if (probe==="optional") {
      try {await publicArticle(true);}
      catch (e) {console.log("::warning::Live MDN test incomplete — "+e.message.split("\n")[0]);}
    }
  } finally {
    await browser.detach();
    await panel.close();
  }
};
