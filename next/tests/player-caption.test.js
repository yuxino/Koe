const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {setImmediate: flush} = require("node:timers/promises");
const C = require("../extension/core.js");
const content = fs.readFileSync(require.resolve("../extension/content.js"), "utf8");

function track(language="en",mode="showing",text="Hello") {
  return Object.assign(new EventTarget(), {language,kind:"subtitles",mode,activeCues:[{text}]});
}

// Exercise the production panel and the public player surfaces. These doubles
// deliberately expose no player object, network or private caption APIs.
function setup(kind="videojs",native=[],configure) {
  let frame,observer,now=0;
  const controls={},jobs=[],roots=[],document=new EventTarget(),win=new EventTarget();
  class Node extends EventTarget {
    isConnected=true; style={}; value=""; options=[]; textContent=""; hidden=false;
    ownerDocument=document;
    append(child){child.parentNode=this;this.options.push(child);}
    remove(){this.isConnected=false;}
    setAttribute(k,v){
      this[k]=v;
      if(k==="id")controls[v]=this;
      if(k==="class")for(const c of v.split(" "))controls[c]=this;
    }
    attachShadow(){return Object.assign(new Node(),{host:this});}
    getBoundingClientRect(){return {left:0,top:0,right:800,bottom:450,width:800,height:450};}
    contains(node){return this===node;}
    checkVisibility(){return this.isConnected&&!this.hidden&&!this.covered&&!this.invisible;}
    animate(frames,options){
      this.args={frames,options};
      if(this.blocked)throw Error("player refuses the effect");
      this.covered=true;
      return {cancel:()=>{this.covered=false;}};
    }
  }
  function player(type,native,paused=false){
    const root=new Node(),button=new Node(),video=new Node();
    const classes=new Set(type==="plyr"?["plyr","plyr--captions-active"]:["video-js"]);
    root.classList={contains:c=>classes.has(c)};
    root.matches=selector=>selector.split(",").some(c=>classes.has(c.slice(1)));
    root.contains=node=>node===video || root.nodes.includes(node);
    button.on=true;
    button.getAttribute=name=>name==="aria-pressed"?String(button.on):null;
    const cue=text=>Object.assign(new Node(),{textContent:text,closest:s=>s===".video-js,.plyr"?root:null});
    root.nodes=[cue("Hello")];
    video.textTracks=Object.assign(new EventTarget(),{[Symbol.iterator]:()=>native[Symbol.iterator]()});
    Object.assign(video,{seeking:false,currentTime:1,currentSrc:"blob:first",paused,
      closest:()=>type==="native"?null:root});
    root.querySelector=s=>s==="video"?video:s.includes("captions")||s===".ytp-subtitles-button"?button:null;
    const selector={plyr:".plyr__captions .plyr__caption",videojs:".vjs-text-track-display .vjs-text-track-cue",youtube:".ytp-caption-segment"}[type];
    root.querySelectorAll=s=>s==="video"?[video]:s===selector?root.nodes:[];
    const p={root,video,button,cue,classes};
    roots.push(p);
    return p;
  }
  const main=player(kind,native);
  Object.assign(document,{documentElement:new Node(),createElement:()=>new Node(),
    querySelector:s=>s==="#movie_player" && kind==="youtube"?main.root:null,
    querySelectorAll:s=>s==="video"?roots.map(p=>p.video):[]});
  class Observer {
    constructor(fn){observer=fn;}
    observe(root){assert.ok(roots.some(p=>p.root===root));}
    disconnect(){observer=null;}
  }
  const page={document,innerHeight:840,innerWidth:1280,navigator:{language:"en"},
    setTimeout,clearTimeout,AbortController,URLSearchParams,MutationObserver:Observer,
    location:new URL(kind==="youtube"?"https://www.youtube.com/watch?v=first":"https://example.test/watch"),
    getComputedStyle:node=>({visibility:"visible",opacity:node.covered&&!node.important?"0":"1"}),
    addEventListener:win.addEventListener.bind(win),removeEventListener:win.removeEventListener.bind(win),
    requestAnimationFrame:fn=>{frame=fn;return 1;},cancelAnimationFrame:()=>{frame=null;},
    performance:{now:()=>now},KoeNativeCore:C,
    Translator:{availability:async()=>"available",create:async()=>({
      translate:text=>new Promise((resolve,reject)=>jobs.push({text,resolve,reject}))
    })}
  };
  page.window=document.defaultView=page;
  configure?.(main,player,page);
  const result=vm.runInNewContext(content,page);
  function change(id,value) {
    const el=controls[id];
    if (typeof value==="boolean") el.checked=value;
    else el.value=value;
    el.dispatchEvent(new Event("change"));
  }
  return {...main,document,win,page,controls,roots,jobs,result,change,
    poll(){now+=200;frame?.();},
    mutate(){observer?.([{target:Object.assign(main.root,{nodeType:1})}]);},
    replace(value=true){change("replace-cc",value);},
    async translate(){
      change("from","en");change("local","zh");await flush();
      controls.translate.dispatchEvent(new Event("click"));await flush();
    },
    stop(){page.KoeNativeSession?.stop();}
  };
}

test("an inaccessible track explains the CC and original-page options without starting a session",()=>{
  const s=setup("native",[]);
  assert.equal(s.result.ok,false);
  assert.match(s.result.reason,/No accessible subtitle track/);
  assert.match(s.result.reason,/CC/);
  assert.match(s.result.reason,/original video page/);
  assert.equal(s.page.KoeNativeSession,undefined);
  assert.equal(s.jobs.length,0);
});

for(const kind of ["youtube","videojs","plyr"]) {
  test(kind+" preserves the site's own captions until opted in, restores each cue and keeps CC enabled",()=>{
    const s=setup(kind);
    const first=s.root.nodes[0];
    assert.equal(s.result.adapter,kind+"-visible-cc");
    assert.equal(s.controls["replace-cc"].checked,false);
    assert.equal(!!first.covered,false);
    assert.equal(s.controls.original.hidden,true);
    s.replace();
    assert.equal(first.covered,true);
    assert.equal(first.args.options.fill,"none");
    assert.ok(first.args.options.duration<1000);
    assert.equal(s.controls.original.textContent,"Hello");
    const next=s.cue("Goodbye");
    s.root.nodes=[next];s.mutate();
    assert.equal(first.covered,false);
    assert.equal(next.covered,true);
    assert.equal(s.controls.original.textContent,"Goodbye");
    s.root.nodes=[];s.mutate();
    assert.equal(next.covered,false);
    assert.equal(s.controls.original.hidden,true);
    s.root.nodes=[next];s.poll();s.replace(false);
    assert.equal(next.covered,false);
    assert.equal(s.button.on,true);
    s.replace();s.stop();
    assert.equal(next.covered,false);
    assert.equal(s.button.on,true);
  });

  test(kind+" renders both lines, drops stale replies and immediately restores CC on translation failure",async()=>{
    const s=setup(kind);
    s.replace();await s.translate();
    assert.equal(s.jobs.length,1);
    s.jobs[0].resolve("你好");await flush();
    assert.equal(s.controls.original.textContent,"Hello");
    assert.equal(s.controls.secondary.textContent,"你好");
    s.controls.toggle.dispatchEvent(new Event("click"));
    assert.equal(s.controls.secondary.hidden,true);
    assert.equal(s.root.nodes[0].covered,true);
    s.controls.toggle.dispatchEvent(new Event("click"));
    s.root.nodes[0].textContent="Next";s.mutate();await flush();
    s.root.nodes[0].textContent="Third";
    s.jobs[1].resolve("旧句");await flush();
    assert.equal(s.controls.secondary.hidden,true);
    assert.equal(s.jobs[2].text,"Third");
    s.jobs[2].reject(Error("no output"));await flush();
    assert.equal(s.root.nodes[0].covered,false);
    assert.equal(s.controls["replace-cc"].checked,false);
    assert.equal(s.controls.original.hidden,true);
    assert.equal(s.button.on,true);
    s.stop();
  });

  test(kind+" releases CC during ads, page hiding, seeking and native presentation",()=>{
    const s=setup(kind);
    const node=s.root.nodes[0];
    s.replace();
    const ad=kind==="videojs"?"vjs-ad-playing":"ad-showing";
    s.classes.add(ad);s.mutate();
    assert.equal(node.covered,false);
    assert.equal(s.controls.original.hidden,true);
    s.classes.delete(ad);s.mutate();
    assert.equal(node.covered,true);
    for(const [target,key,a,b,on] of [
      [s.document,"hidden","visibilitychange","visibilitychange",true],
      [s.video,"seeking","seeking","seeked",true],
      [s.document,"fullscreenElement","fullscreenchange","fullscreenchange",s.video],
      [s.video,"pictureInPictureElement","enterpictureinpicture","leavepictureinpicture",s.video]
    ]){
      const holder=key==="seeking"?s.video:s.document;
      holder[key]=on;target.dispatchEvent(new Event(a));
      assert.equal(node.covered,false,key);
      node.textContent+="!";
      holder[key]=null;target.dispatchEvent(new Event(b));s.poll();
      assert.equal(node.covered,true,key);
    }
    s.document.fullscreenElement=s.root;s.document.dispatchEvent(new Event("fullscreenchange"));
    assert.equal(node.covered,true);
    s.document.fullscreenElement=null;s.document.dispatchEvent(new Event("fullscreenchange"));
    s.video.currentSrc="blob:new";s.poll();
    assert.equal(node.covered,false);
    assert.equal(s.page.KoeNativeSession,undefined);
  });
}

test("Plyr uses displayed cues ahead of hidden tracks and respects the CC button",()=>{
  const hidden=track("en","hidden","unused");
  const s=setup("plyr",[hidden]);
  assert.equal(s.result.adapter,"plyr-visible-cc");
  s.replace();
  const node=s.root.nodes[0];
  s.button.on=false;s.mutate();
  assert.equal(node.covered,false);
  assert.equal(s.controls.original.hidden,true);
  assert.equal(hidden.mode,"hidden");
  s.button.on=true;s.mutate();
  assert.equal(node.covered,true);
  s.stop();
  assert.equal(hidden.mode,"hidden");
  assert.equal(setup("plyr",[hidden],({classes})=>classes.delete("plyr--captions-active")).result.ok,false);
});

test("an unavailable or partly protected surface cannot leave any line hidden",()=>{
  const s=setup("videojs");
  const a=s.root.nodes[0],b=s.cue("Second");
  s.root.nodes.push(b);
  b.blocked=true;s.replace();
  assert.equal(a.covered,false);
  assert.equal(s.controls.original.hidden,true);
  b.blocked=false;b.important=true;s.poll();
  assert.equal(a.covered,false);
  assert.equal(b.covered,false);
  b.important=false;s.poll();
  assert.equal(a.covered,true);
  s.controls.original.invisible=true;s.poll();
  assert.equal(a.covered,false);
  assert.equal(b.covered,false);
  s.controls.original.invisible=false;s.poll();
  s.controls.caption.parentNode.host.remove();s.poll();
  assert.equal(a.covered,false);
  assert.equal(s.page.KoeNativeSession,undefined);
});

test("only the active player's visible text is eligible",()=>{
  const s=setup("videojs",[],(main,player)=>{
    main.video.paused=true;
    Object.defineProperty(main.root.nodes[0],"innerText",{get(){assert.fail("unselected transcript read");}});
    const active=player("plyr",[]);
    active.root.nodes[0].textContent="Active";
    active.root.nodes.push(Object.assign(active.cue("Private"),{invisible:true}));
  });
  assert.equal(s.result.picking,true);
  assert.ok(s.roots.every(p=>p.root.nodes.every(c=>!c.covered)));
  s.controls["pick-0"].dispatchEvent(new Event("click"));
  assert.equal(s.controls.source.options[0].textContent,"Plyr visible CC");
  s.replace();
  assert.equal(s.controls.original.textContent,"Active");
  assert.equal(!!s.root.nodes[0].covered,false);
  assert.equal(s.roots[1].root.nodes[0].covered,true);
  assert.equal(!!s.roots[1].root.nodes[1].covered,false);
  s.stop();
  assert.equal(setup("videojs",[],({root})=>{root.nodes=[];}).result.ok,false);
  assert.equal(setup("native").result.ok,false);
});

test("native captions are never suppressed when the replacement is missing or the site changes source",()=>{
  const a=track(),b=track("zh","disabled","你好");
  const s=setup("native",[a,b]);
  assert.equal(a.mode,"hidden");
  s.replace(false);assert.equal(a.mode,"showing");
  s.replace();s.change("target","1");
  assert.deepEqual([a.mode,b.mode],["hidden","hidden"]);
  s.controls.original.invisible=true;s.poll();
  assert.equal(a.mode,"showing");
  s.controls.original.invisible=false;s.poll();
  a.activeCues=[];a.dispatchEvent(new Event("cuechange"));
  assert.equal(a.mode,"showing");
  a.activeCues=[{text:"Back"}];s.poll();
  assert.equal(a.mode,"hidden");
  b.mode="showing";s.video.textTracks.dispatchEvent(new Event("change"));
  assert.equal(s.page.KoeNativeSession,undefined);
  assert.equal(b.mode,"showing");
  assert.notEqual(a.mode,"showing");
});

test("a manual native CC off survives full screen, stop and late callbacks",()=>{
  const a=track(),b=track("zh","disabled","你好");
  const s=setup("native",[a,b]);
  s.change("target","1");
  s.document.fullscreenElement=s.video;s.document.dispatchEvent(new Event("fullscreenchange"));
  assert.deepEqual([a.mode,b.mode],["showing","showing"]);
  a.mode="disabled";s.video.textTracks.dispatchEvent(new Event("change"));
  s.document.fullscreenElement=null;s.document.dispatchEvent(new Event("fullscreenchange"));
  s.poll();
  assert.deepEqual([a.mode,b.mode],["disabled","disabled"]);
  assert.equal(s.page.KoeNativeSession,undefined);
});

test("the open settings panel fits above or below a narrow video without folding or changing the selection",()=>{
  const s=setup("native",[track(),track("zh","disabled","你好")]);
  const panel=s.controls.panel;
  s.page.innerWidth=390;s.page.innerHeight=640;
  let top=231;
  s.video.getBoundingClientRect=()=>({top,left:16,width:343,height:193,bottom:top+193});
  s.change("target","1");s.poll();
  assert.equal(panel["data-fit"],"compact");
  assert.ok(parseFloat(panel.style.top)+parseFloat(panel.style.maxHeight)<top);
  top=85;s.poll();
  assert.ok(parseFloat(panel.style.top)>top+193);
  assert.equal(panel.hidden,false);
  assert.equal(s.controls.target.value,"1");
  s.stop();
});

test("a panel behind another layer or replaced by the page cannot suppress CC",()=>{
  const s=setup("videojs");
  const node=s.root.nodes[0];
  s.document.elementFromPoint=()=>s.video;
  s.replace();
  assert.equal(node.covered,true);
  s.document.elementFromPoint=()=>({});s.poll();
  assert.equal(node.covered,false);
  s.document.elementFromPoint=()=>s.video;
  s.poll();
  assert.equal(node.covered,true);
  node.invisible=true;s.mutate();
  assert.equal(node.covered,false);
  assert.equal(s.controls.original.hidden,true);
  const hidden=s.cue("Site");
  hidden.invisible=true;
  s.root.nodes=[hidden];s.poll();
  assert.equal(!!hidden.covered,false);
  s.stop();
});

test("a paused player picked beside a playing video stays selected when reopening settings",()=>{
  const s=setup("videojs",[],(_,add)=>add("plyr",[],true));
  s.controls["pick-1"].dispatchEvent(new Event("click"));
  s.replace();
  assert.equal(s.page.KoeNativeSession.show(),true);
  assert.equal(s.roots[1].root.nodes[0].covered,true);
  assert.equal(!!s.root.nodes[0].covered,false);
  s.stop();
});

test("a route change on a reused player or active playback moving to a different video releases CC",()=>{
  const s=setup("plyr",[],(_,add)=>add("videojs",[],true));
  assert.equal(s.result.picking,true);
  s.controls["pick-0"].dispatchEvent(new Event("click"));
  s.replace();
  s.video.paused=true;s.roots[1].video.paused=false;
  assert.equal(s.page.KoeNativeSession.show(),false);
  assert.equal(s.root.nodes[0].covered,false);
  s.stop();
  const reused=setup("videojs");
  reused.replace();
  reused.page.location.search="?episode=2";
  reused.win.dispatchEvent(new Event("popstate"));
  assert.equal(reused.root.nodes[0].covered,false);
  assert.equal(reused.page.KoeNativeSession,undefined);
});

test("a Video.js description live region and an ambiguous wrapper are left alone",()=>{
  const region=setup("videojs",[],({root})=>{
    root.nodes[0].closest=()=>root;
  });
  assert.equal(region.result.ok,false);
  const ambiguous=setup("videojs",[],({root,video})=>{
    const query=root.querySelectorAll;
    root.querySelectorAll=s=>s==="video"?[video,{}]:query(s);
  });
  assert.equal(ambiguous.result.ok,false);
  const hidden=track("en","hidden");
  const mixed=setup("videojs",[hidden],({root,video})=>{
    const query=root.querySelectorAll;
    root.querySelectorAll=s=>s==="video"?[video,{}]:query(s);
  });
  assert.equal(mixed.result.ok,false);
  assert.equal(hidden.mode,"hidden");
});

test("translation only borrows the player surface only while a current line can be shown",async()=>{
  const s=setup("videojs");
  await s.translate();
  s.change("translation-only",true);
  assert.equal(!!s.root.nodes[0].covered,false);
  s.jobs[0].resolve("你好");await flush();
  assert.equal(s.controls.original.hidden,true);
  assert.equal(s.root.nodes[0].covered,true);
  s.change("translation-only",false);
  assert.equal(s.controls["replace-cc"].checked,false);
  assert.equal(s.root.nodes[0].covered,false);
  s.stop();
  const en=track("en","disabled");
  const n=setup("native",[en]);
  await n.translate();
  n.change("translation-only",true);
  assert.equal(en.mode,"showing");
  n.jobs[0].reject(Error("offline"));await flush();
  assert.ok(en.mode==="showing" || !n.controls.original.hidden);
  n.stop();
  assert.equal(en.mode,"disabled");
});

test("video fullscreen follows second-track gaps and restores the normal view",()=>{
  const a=track(),b=track("zh","disabled","你好");
  const s=setup("native",[a,b]);
  s.change("target","1");
  s.change("translation-only",true);
  const modes=()=>[a.mode,b.mode];
  s.document.fullscreenElement=s.video;
  s.document.dispatchEvent(new Event("fullscreenchange"));
  assert.deepEqual(modes(),["hidden","showing"]);
  b.activeCues=[];b.dispatchEvent(new Event("cuechange"));
  assert.deepEqual(modes(),["showing","hidden"]);
  b.activeCues=[{text:"回来"}];b.dispatchEvent(new Event("cuechange"));
  assert.deepEqual(modes(),["hidden","showing"]);
  s.document.fullscreenElement=null;s.document.dispatchEvent(new Event("fullscreenchange"));
  assert.deepEqual(modes(),["hidden","hidden"]);
  assert.equal(s.controls.original.hidden,true);
  assert.equal(s.controls.secondary.textContent,"回来");
  s.stop();
  assert.deepEqual(modes(),["showing","disabled"]);
});

test("native handoff on a missing overlay, PiP, cue loss and stop is reversible",()=>{
  const a=track(),b=track("zh","disabled","你好");
  const s=setup("native",[a,b]);
  s.change("target","1");
  s.document.pictureInPictureElement=s.video;
  s.video.dispatchEvent(new Event("enterpictureinpicture"));
  assert.deepEqual([a.mode,b.mode],["showing","hidden"]);
  s.document.pictureInPictureElement=null;
  s.video.dispatchEvent(new Event("leavepictureinpicture"));
  assert.deepEqual([a.mode,b.mode],["hidden","hidden"]);
  s.controls.original.invisible=true;s.poll();
  assert.equal(a.mode,"showing");
  s.stop();
  assert.deepEqual([a.mode,b.mode],["showing","disabled"]);
});

for(const timing of ["immediately","after change"]) {
  test("site switches showing English to Japanese, then Koe stops "+timing,()=>{
    const en=track("en"),ja=track("ja","disabled","こんにちは");
    const s=setup("native",[en,ja]);
    assert.deepEqual([en.mode,ja.mode],["hidden","disabled"]);
    for(const t of s.video.textTracks) if(t.mode==="showing") t.mode="disabled";
    ja.mode="showing";
    if(timing==="after change") s.video.textTracks.dispatchEvent(new Event("change"));
    s.stop();
    assert.deepEqual([...s.video.textTracks].filter(t=>t.mode==="showing").map(t=>t.language),["ja"]);
  });
}

test("unchanged initial dual tracks are restored together, including after Alt+L",()=>{
  const en=track("en"),ja=track("ja","showing","こんにちは");
  const s=setup("native",[en,ja]);
  s.change("target","1");
  s.controls.toggle.dispatchEvent(new Event("click"));
  assert.deepEqual([en.mode,ja.mode],["hidden","hidden"]);
  s.stop();
  assert.deepEqual([en.mode,ja.mode],["showing","showing"]);
});

test("explicit CC off is preserved without waiting for the asynchronous change event",()=>{
  const en=track("en"),ja=track("ja","disabled","こんにちは");
  const s=setup("native",[en,ja]);
  en.mode=ja.mode="disabled";
  s.stop();
  assert.deepEqual([en.mode,ja.mode],["disabled","disabled"]);
});

// With neither an HTML owner nor a verifiable cue list the next movie
// can repurpose the track, so the original no-write rule still applies.
for (const signal of ["currentSrc","srcObject","src","emptied","episode"]) {
  test("no restoration into another movie on the same video element after "+signal,()=>{
    const en=track("en"),ja=track("ja","disabled","こんにちは");
    const s=setup("native",[en,ja]);
    s.change("target","1");
    assert.deepEqual([en.mode,ja.mode],["hidden","hidden"]);
    if (signal==="emptied") s.video.dispatchEvent(new Event("emptied"));
    if (signal==="src") s.video.getAttribute=key=>key==="src"?"next.mp4":null;
    if (signal==="currentSrc") s.video.currentSrc="blob:second";
    if (signal==="srcObject") s.video.srcObject={};
    if (signal==="episode") s.page.location.search="?episode=next";
    s.stop();
    assert.deepEqual([en.mode,ja.mode],["hidden","hidden"]);
  });
}

test("a script track survives reload or an episode-only route change only with the same resource and cues",()=>{
  for (const action of ["load","episode","source","new-object","replaced","extra","off","switch"]) {
    const en=track(),fr=track("fr","disabled","Bonjour");
    en.cues=[...en.activeCues];
    let src="a.mp4";
    const s=setup("native",[en,fr],({video})=>{video.getAttribute=()=>src;});
    assert.equal(en.mode,"hidden");
    if (action==="source") src="b.mp4"; // currentSrc may still be the old URL at emptied.
    if (action==="new-object") s.video.srcObject={};
    if (action==="replaced") en.cues[0]={text:"Hello"};
    if (action==="extra") en.cues.push({text:"Next"});
    if (action==="off") en.mode="disabled";
    if (action==="switch") fr.mode="showing";
    if (action==="episode") {s.page.location.search="?episode=two";s.poll();}
    else s.video.dispatchEvent(new Event("emptied"));
    assert.equal(s.page.KoeNativeSession,undefined);
    assert.equal(en.mode,action==="load" || action==="episode" ? "showing" :
      action==="off" ? "disabled":"hidden",action);
    assert.equal(fr.mode,action==="switch"?"showing":"disabled");
  }
});

function retainedTracks() {
  const en=track("en"),ja=track("ja","disabled","こんにちは"),fr=track("fr","disabled","Bonjour");
  const native=[en,ja,fr];
  const s=setup("native",native,({video})=>{
    video.children=native.map(track=>({localName:"track",parentNode:video,track,src:track.language+".vtt"}));
  });
  s.change("target","1");
  assert.deepEqual(native.map(t=>t.mode),["hidden","hidden","disabled"]);
  return {...s,native,en,ja,fr,modes:()=>native.map(t=>t.mode)};
}

test("PiP reload preserves both native lines only for the same movie and the same pair",()=>{
  for (const scenario of ["reload","program","stopped","off","late-switch","changed-src","changed-cc","new-cue","new-track"]) {
    const en=track(),ja=track("ja","disabled","こんにちは"),fr=track("fr","disabled","Bonjour");
    const list=[en,ja,fr];
    for (const t of list) t.cues=t.activeCues.slice();
    const s=setup("native",list,({video})=>{
      video.src=video.currentSrc;
      video.getAttribute=k=>k==="src"?video.src:null;
      if (!["program","new-cue"].includes(scenario)) {
        video.children=list.map(track=>({localName:"track",parentNode:video,track,src:track.language+".vtt"}));
      }
    });
    const session=s.page.KoeNativeSession;
    s.change("target","1");
    s.document.pictureInPictureElement=s.video;
    s.video.dispatchEvent(new Event("enterpictureinpicture"));
    assert.deepEqual(list.map(t=>t.mode),["showing","hidden","disabled"]);
    if (scenario==="changed-src") s.video.src="blob:next";
    s.video.dispatchEvent(new Event("emptied"));
    if (scenario==="off") en.mode="disabled";
    if (scenario==="changed-cc") s.video.children[0].src="different.vtt";
    if (scenario==="stopped") s.stop();
    if (scenario==="new-cue") en.cues[0]={text:"different"};
    if (scenario==="new-track") list.push(track("es"));
    s.video.dispatchEvent(new Event("loadedmetadata"));
    if (scenario==="late-switch") {en.mode="disabled";fr.mode="showing";}
    s.document.pictureInPictureElement=null;
    s.video.dispatchEvent(new Event("leavepictureinpicture"));
    if (["reload","program"].includes(scenario)) {
      assert.equal(s.page.KoeNativeSession,session,scenario);
      assert.equal(s.controls.original.textContent,"Hello");
      assert.equal(s.controls.secondary.textContent,"こんにちは");
      assert.deepEqual(list.map(t=>t.mode),["hidden","hidden","disabled"]);
    } else assert.equal(s.page.KoeNativeSession,undefined,scenario);
    s.stop();
    assert.equal(ja.mode,"disabled",scenario);
    if (scenario==="off" || scenario==="late-switch") assert.equal(en.mode,"disabled");
    if (scenario==="late-switch") assert.equal(fr.mode,"showing");
    if (scenario==="new-track") assert.equal(list.at(-1).mode,"showing");
  }
});

function editInPip(kind="html",second=true) {
  const list=[track(),track("ja","disabled","こんにちは"),track("fr","disabled","Bonjour")];
  const s=setup("native",list,({video})=>{
    video.src=video.currentSrc;
    video.getAttribute=k=>k==="src"?video.src:null;
    if (kind==="html") video.children=list.map(track=>({localName:"track",parentNode:video,track,src:track.language+".vtt"}));
    if (kind==="script") for (const t of list) t.cues=t.activeCues.slice();
  });
  const session=s.page.KoeNativeSession;
  if (second) s.change("target","1");
  s.document.pictureInPictureElement=s.video;
  s.video.dispatchEvent(new Event("enterpictureinpicture"));
  return {s,list,session,reload() {
    s.video.dispatchEvent(new Event("emptied"));
    s.video.dispatchEvent(new Event("loadedmetadata"));
  },leave() {
    s.document.pictureInPictureElement=null;
    s.video.dispatchEvent(new Event("leavepictureinpicture"));
  }};
}

for (const when of ["first-in-pip","before-reload","after-reload","after-two-reloads"]) {
  test("PiP honors the second track picked in Koe: "+when,()=>{
    const {s,list,session,reload,leave}=editInPip("html",when!=="first-in-pip");
    if (when.startsWith("after-")) reload();
    s.change("target","2");
    if (when!=="after-reload") reload();
    leave();
    assert.equal(s.page.KoeNativeSession,session);
    assert.equal(s.controls.secondary.textContent,"Bonjour");
    assert.deepEqual(list.map(t=>t.mode),["hidden","disabled","hidden"]);
    s.stop();
    assert.deepEqual(list.map(t=>t.mode),["showing","disabled","disabled"]);
  });
}

for (const kind of ["html","script"]) test("a Koe edit cannot adopt a rebound "+kind+" track in PiP",()=>{
  for (const after of [false,true]) {
    const {s,list,reload,leave}=editInPip(kind);
    if (after) reload();
    if (kind==="html") s.video.children[0].src="different.vtt";
    else list[0].cues[0]={text:"new episode"};
    s.change("target","2");
    if (!after) reload();
    leave();
    assert.equal(s.page.KoeNativeSession,undefined);
    assert.equal(list[0].mode,"showing");
  }
});

test("unverified cues still allow a normal edit when the media never reloads",()=>{
  const {s,session,leave}=editInPip("unbound");
  s.change("target","2");
  leave();
  assert.equal(s.page.KoeNativeSession,session);
  assert.equal(s.controls.secondary.textContent,"Bonjour");
  s.stop();
});

test("reloading media releases only retained track elements, including borrowed PiP modes",()=>{
  for (const signal of ["emptied","src","currentSrc","pip","early-stop"]) {
    const s=retainedTracks();
    if (signal==="pip") {
      s.document.pictureInPictureElement=s.video;
      s.video.dispatchEvent(new Event("enterpictureinpicture"));
      assert.deepEqual(s.modes(),["showing","hidden","disabled"]);
    }
    if (signal==="src") s.video.getAttribute=()=>"next.mp4";
    if (signal==="currentSrc" || signal==="early-stop") s.video.currentSrc="next.mp4";
    if (signal==="early-stop") s.stop();
    else if (signal==="src" || signal==="currentSrc") s.poll();
    else s.video.dispatchEvent(new Event("emptied"));
    assert.equal(s.page.KoeNativeSession,undefined);
    assert.deepEqual(s.modes(),["showing","disabled","disabled"],signal);
  }
});

test("media reset never revives a replaced, reassigned or explicitly deselected original",()=>{
  for(const action of ["disabled","site-switch","rebuilt","new-file","moved","pip-off"]) {
    const s=retainedTracks();
    if (action==="disabled") s.en.mode="disabled";
    if (action==="site-switch") s.fr.mode="showing";
    if (action==="rebuilt") {
      s.native[0]=track("en","disabled","different movie");
      s.video.children[0].track=s.native[0];
    }
    if (action==="new-file") s.video.children[0].src="new.vtt";
    if (action==="moved") s.video.ownerDocument={};
    if (action==="pip-off") {
      s.change("source","1");
      s.document.pictureInPictureElement=s.video;
      s.video.dispatchEvent(new Event("enterpictureinpicture"));
      assert.equal(s.ja.mode,"showing");
      s.ja.mode="disabled";
    }
    if (["new-file","moved"].includes(action)) s.stop();
    else s.video.dispatchEvent(new Event("emptied"));
    assert.deepEqual(s.native.filter(t=>t.mode==="showing"),action==="site-switch"?[s.fr]:[],action);
    assert.notEqual(s.en.mode,"showing",action);
    if (action!=="moved") assert.equal(s.ja.mode,"disabled",action);
    if (action==="rebuilt") assert.equal(s.native[0].mode,"disabled");
  }
});

test("a new showing language before its addtrack event also wins",()=>{
  const en=track("en"),available=[en];
  const s=setup("native",available);
  const ja=track("ja","showing","こんにちは");
  available.push(ja);
  s.stop();
  assert.deepEqual(available.map(t=>t.mode),["hidden","showing"]);
});

test("a queued addtrack for a track already removed cannot replace the original",()=>{
  const en=track("en"),s=setup("native",[en]);
  const removed=track("de");
  for (const type of ["addtrack","removetrack"]) {
    s.video.textTracks.dispatchEvent(Object.assign(new Event(type),{track:removed}));
  }
  assert.ok(s.page.KoeNativeSession);
  assert.equal(s.controls.source.options.length,1);
  s.stop();
  assert.equal(en.mode,"showing");
});

test("a new showing language still wins after the addtrack callback",()=>{
  const en=track("en"),available=[en];
  const s=setup("native",available);
  const ja=track("ja","showing","こんにちは");
  available.push(ja);
  s.video.textTracks.dispatchEvent(Object.assign(new Event("addtrack"),{track:ja}));
  s.stop();
  assert.deepEqual(available.map(t=>t.mode),["hidden","showing"]);
});

for (const action of ["off","switch","switch then off","existing choice"]) {
  test("site selections supersede hidden defaults across a cue gap: "+action,()=>{
    const en=track("en"),ja=track("ja"),available=[en,ja];
    const s=setup("native",available);
    const visible=()=>available.filter(t=>t.mode==="showing").map(t=>t.language);
    function add(item) {
      available.push(item);
      s.video.textTracks.dispatchEvent(Object.assign(new Event("addtrack"),{track:item}));
    }
    function select(language) {
      for (const t of available) if (t.mode==="showing") t.mode="disabled";
      const next=track(language);
      add(next);
      return next;
    }
    let current=select("de");
    if (action.startsWith("switch")) current=select("it");
    add(track("fr","disabled"));
    assert.ok(s.page.KoeNativeSession);
    en.activeCues=[];s.poll();
    assert.deepEqual(visible(),[current.language]);
    en.activeCues=[{text:"Back"}];s.poll();
    assert.deepEqual(visible(),[]);
    if (action.endsWith("off")) current.mode="disabled";
    if (action==="existing choice") ja.mode="showing";
    s.video.textTracks.dispatchEvent(new Event("change"));
    s.stop();
    assert.deepEqual(visible(),action==="existing choice"?["ja"]:action==="switch"?["it"]:[]);
  });
}
