// Run from next/ with node qa-caption-adapters.cjs (after npm ci and
// npx playwright install chromium). Uses the repository's silent MP4.
// Real HTMLVideoElement, TextTrack and VTTCue. Custom player DOM is a
// fixture, not an installed third-party player. No model or remote requests.
const {chromium}=require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,p));
const core=read("extension/core.js").toString();
const content=read("extension/content.js").toString();
const movie=read("fixture/fixture.mp4").toString("base64");

async function fixture(browser,kind="native") {
  const page=await browser.newPage({viewport:{width:1350,height:820},locale:"en-US"});
  page.setDefaultTimeout(6000);
  // Chrome can reject fullscreen on about:blank. Give the fixture a local
  // origin without opening a server or allowing any network requests.
  const url="http://127.0.0.1/koe-test.html";
  await page.route("**/*",route=>route.request().url()===url
    ? route.fulfill({contentType:"text/html",body:"<!doctype html>"})
    : route.abort());
  await page.goto(url);
  await page.setContent('<!doctype html><style>body{margin:0}main,aside{position:relative;width:720px;height:405px}video{width:100%;height:100%}.cc{position:absolute;bottom:68px;left:260px;color:white;background:black}</style><main><video controls muted playsinline></video></main>');
  await page.evaluate(async ({kind,movie})=>{
    const video=document.querySelector("video");
    const root=document.querySelector("main");
    const clip=new Blob([Uint8Array.from(atob(movie),c=>c.charCodeAt(0))],{type:"video/mp4"});
    video.muted=true;
    video.src=URL.createObjectURL(clip);
    await video.play();
    await new Promise(r=>video.addEventListener("timeupdate",r,{once:true}));
    video.pause();
    if (!video.videoWidth || !(video.currentTime>0)) throw Error("Video did not play");
    const state=window.qa={root,video,clip};
    if (kind==="native" || kind==="single") {
      for(const [lang,text] of [["en","English line"],["ja","日本語の字幕"]]){
        if (kind==="single" && lang!=="en") continue;
        const track=video.addTextTrack("captions",lang,lang);
        track.mode=lang==="en"?"showing":"disabled";
        track.addCue(new VTTCue(0,5.9,text));
        state[lang]=track;
      }
    } else {
      const plyr=kind==="plyr";
      root.className=plyr?"plyr plyr--captions-active":"video-js";
      const box=document.createElement("div");
      box.className=plyr?"plyr__captions":"vjs-text-track-display";
      const cue=document.createElement("span");
      cue.className="cc "+(plyr?"plyr__caption":"vjs-text-track-cue");
      cue.textContent="First";
      box.append(cue);root.append(box);
      state.cue=cue;
      const second=document.createElement("aside");
      second.className=root.className;
      second.append(document.createElement("video"),box.cloneNode(true));
      document.body.append(second);
      state.other=second.querySelector(".cc");
      state.other.textContent="Other player";
    }
    // Retain a test handle to the closed ShadowRoot in this local fixture.
    // No extension file or production permission is changed.
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(options){
      const result=attach.call(this,options);
      state.panel=result;
      return result;
    };
  },{kind,movie});
  if(kind==="native" || kind==="single") await page.waitForFunction(()=>qa.en.activeCues?.length===1);
  await page.evaluate(core);
  return page;
}

async function start(page,adapter="native-texttrack"){
  const result=await page.evaluate(content);
  assert.equal(result.ok,true);
  if (adapter==="native-texttrack") {
    assert.equal(result.adapter,adapter);
  } else {
    assert.equal(result.picking,true);
    const label=await page.evaluate(()=>{
      if ([qa.cue,qa.other].some(c=>getComputedStyle(c).opacity!=="1")) throw Error("premature takeover");
      qa.panel.querySelector("#pick-0").click();
      return qa.panel.querySelector("#source option").textContent;
    });
    assert.equal(label,adapter==="videojs-visible-cc"?"Video.js visible CC":"Plyr visible CC");
  }
}
const modes=page=>page.evaluate(()=>[qa.en.mode,qa.ja.mode]);

async function native(browser) {
  const page=await fixture(browser);
  try {
    for (const scenario of ["immediate","change","dual","off","untouched","switch media"]) {
      await page.evaluate(dual=>{
        qa.en.mode="showing";qa.ja.mode=dual?"showing":"disabled";
      },scenario==="dual");
      await page.waitForFunction(()=>qa.en.activeCues?.length===1);
      await start(page);
      assert.equal((await modes(page))[0],"hidden");
      if (scenario==="immediate" || scenario==="change") {
        await page.evaluate(immediate=>{
          // Real-world selector: sites often only disable *showing* tracks.
          for (const t of qa.video.textTracks) if (t.mode==="showing") t.mode="disabled";
          qa.ja.mode="showing";
          if(immediate) window.KoeNativeSession.stop();
        },scenario==="immediate");
        await page.waitForFunction(()=>!window.KoeNativeSession);
        const selected=await page.evaluate(()=>[...qa.video.textTracks].filter(t=>t.mode==="showing").map(t=>t.language));
        assert.deepEqual(selected,["ja"]);
      } else if (scenario==="off") {
        await page.evaluate(()=>{qa.en.mode="disabled";window.KoeNativeSession?.stop();});
        assert.deepEqual(await modes(page),["disabled","disabled"]);
      } else if (scenario==="switch media") {
        const result=await page.evaluate(()=>{
          qa.video.src=URL.createObjectURL(qa.clip);
          const before=qa.en.mode;
          window.KoeNativeSession?.stop();
          return [before,qa.en.mode];
        });
        assert.equal(result[0],result[1]);
      } else {
        await page.evaluate(()=>window.KoeNativeSession.stop());
        assert.deepEqual(await modes(page),["showing",scenario==="dual"?"showing":"disabled"]);
      }
      console.log("PASS native",scenario);
    }
  } finally {await page.close();}
}

async function dynamicSelection(browser) {
  for (const action of ["off","switch"]) {
    for (const enabled of [false,true]) {
      const page=await fixture(browser,"single");
      try {
        if (enabled) await start(page);
        const select=async lang=>{
          await page.evaluate(lang=>{
            // Sites may only see and deselect showing tracks. Koe has
            // already hidden those defaults when its replacement is visible.
            for (const t of qa.video.textTracks) if (t.mode==="showing") t.mode="disabled";
            qa.current=qa.video.addTextTrack("captions",lang,lang);
            qa.current.addCue(new VTTCue(0,5.9,"Current "+lang));
            qa.current.mode="showing";
          },lang);
          // Let the actual browser deliver addtrack before the next choice.
          await page.waitForFunction(mode=>qa.current.mode===mode &&
            qa.current.activeCues?.length===1,enabled?"hidden":"showing");
        };
        await select("de");
        if (action==="switch") await select("it");
        else {
          await page.evaluate(()=>{qa.current.mode="disabled";});
          await page.waitForFunction(()=>!window.KoeNativeSession);
        }
        const showing=await page.evaluate(()=>{
          window.KoeNativeSession?.stop();
          return [...qa.video.textTracks].filter(t=>t.mode==="showing").map(t=>t.language);
        });
        assert.deepEqual(showing,action==="off"?[]:["it"]);
        console.log("PASS dynamic selection",action,enabled?"Koe":"control");
      } finally {await page.close();}
    }
  }
}

async function presentation(browser) {
  const page=await fixture(browser);
  try {
    await start(page);
    for (const kind of ["wrapper","video","pip"]) {
      const issue=await page.evaluate(async kind=>{
        try {
          if (kind==="pip") {
            if (!document.pictureInPictureEnabled || !qa.video.requestPictureInPicture) return "unsupported";
            await qa.video.requestPictureInPicture();
          } else {
            if (!document.fullscreenEnabled) return "unsupported";
            await (kind==="wrapper"?qa.root:qa.video).requestFullscreen();
          }
        } catch(e) {
          if (["NotAllowedError","NotSupportedError","InvalidStateError"].includes(e.name)) return e.name;
          throw e;
        }
      },kind);
      if (issue) {console.log("SKIP",kind,issue);continue;}
      await page.waitForFunction(kind=>{
        const shield=qa.panel.querySelector(".caption");
        return kind==="wrapper"?qa.panel.host.parentNode===qa.root && !shield.hidden:
          qa.en.mode==="showing" && shield.hidden;
      },kind);
      if (kind==="pip") {
        // Select a second track after entering PiP, then change it after a
        // same-URL reload. The site, media element and original remain intact.
        await page.evaluate(()=>{
          qa.session=window.KoeNativeSession;
          qa.fr=qa.video.addTextTrack("captions","fr","fr");
          qa.fr.mode="disabled";
          qa.fr.addCue(new VTTCue(0,5.9,"Bonjour"));
        });
        await page.waitForFunction(()=>qa.panel.querySelector("#target").options.length===4);
        const choose=index=>page.evaluate(index=>{
          const field=qa.panel.querySelector("#target");
          field.value=String(index);
          field.dispatchEvent(new Event("change"));
        },index);
        await choose(1);
        await page.waitForFunction(()=>qa.ja.mode==="hidden" && qa.ja.activeCues?.length===1);
        await page.evaluate(async()=>{
          qa.video.load();
          await qa.video.play();
          qa.video.pause();
        });
        await page.waitForFunction(()=>document.pictureInPictureElement===qa.video &&
          qa.en.activeCues?.length===1 && window.KoeNativeSession===qa.session);
        await choose(2);
        await page.waitForFunction(()=>qa.fr.mode==="hidden" && qa.fr.activeCues?.length===1);
      }
      await page.evaluate(async kind=>{
        if (kind==="pip") await document.exitPictureInPicture();
        else await document.exitFullscreen();
      },kind);
      await page.waitForFunction(()=>qa.en.mode==="hidden" && !qa.panel.querySelector(".caption").hidden);
      if (kind==="pip") {
        await page.waitForFunction(()=>window.KoeNativeSession===qa.session &&
          qa.panel.querySelector(".secondary").textContent==="Bonjour");
        assert.deepEqual(await modes(page),["hidden","disabled"]);
      }
      console.log("PASS presentation handoff and return",kind);
    }
    await page.evaluate(()=>window.KoeNativeSession.stop());
    assert.deepEqual(await modes(page),["showing","disabled"]);
    assert.equal(await page.evaluate(()=>!qa.fr || qa.fr.mode==="disabled"),true);
  } finally {await page.close();}
}

async function rendered(browser,kind) {
  const page=await fixture(browser,kind);
  try {
    await start(page,kind+"-visible-cc");
    const visible=()=>page.evaluate(()=>getComputedStyle(qa.cue).opacity==="1");
    assert.equal(await visible(),true);
    await page.evaluate(()=>qa.panel.querySelector("#replace-cc").click());
    const current=text=>page.waitForFunction(text=>{
      const line=qa.panel.querySelector(".original");
      return !line.hidden && line.textContent===text && getComputedStyle(qa.cue).opacity==="0" &&
        getComputedStyle(qa.other).opacity==="1";
    },text);
    await current("First");
    await page.evaluate(()=>{qa.cue.textContent="Next";});
    await current("Next");
    await page.evaluate(()=>{qa.root.classList.add("ad-showing");});
    await page.waitForFunction(()=>qa.panel.querySelector(".original").hidden);
    assert.equal(await visible(),true);
    await page.evaluate(()=>{qa.root.classList.remove("ad-showing");});
    await current("Next");
    await page.evaluate(()=>qa.cue.remove());
    await page.waitForFunction(()=>qa.panel.querySelector(".original").hidden);
    await page.evaluate(()=>{
      qa.root.querySelector(".plyr__captions,.vjs-text-track-display").append(qa.cue);
      qa.cue.textContent="Third";
    });
    await current("Third");
    await page.evaluate(()=>{qa.panel.querySelector(".caption").style.display="none";});
    await page.waitForFunction(()=>getComputedStyle(qa.cue).opacity==="1");
    await page.evaluate(()=>{qa.panel.querySelector(".caption").style.display="";});
    await current("Third");
    await page.evaluate(()=>window.KoeNativeSession.stop());
    assert.equal(await visible(),true);
    console.log("PASS real local playback with simulated",kind,"surface, ad, CC loss, occlusion, restore");
  } finally {await page.close();}
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_TEST || chromium.executablePath()});
  try {
    await native(browser);
    await dynamicSelection(browser);
    await presentation(browser);
    for(const kind of ["videojs","plyr"]) await rendered(browser,kind);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
