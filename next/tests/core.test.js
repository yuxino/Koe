const {test}=require("node:test");
const assert=require("node:assert/strict");
const C=require("../extension/core.js");
const track=(language,mode="disabled",text="A sentence.")=>({
  kind:"subtitles",mode,language,label:language,activeCues:[{getCueAsHTML:()=>({textContent:text})}]
});
const video=(tracks,paused,width,height)=>({textTracks:tracks,paused,getBoundingClientRect:()=>({width,height})});
test("choose active visible native track over a larger paused video",()=>{
  const active=video([track("en")],false,500,300);
  assert.equal(C.chooseVideo([video([track("en")],true,1200,900),active]),active);
  assert.equal(C.chooseVideo([video([track("en")],false,0,0)]),null);
  assert.equal(C.chooseVideo([video([{kind:"metadata"}],false,100,100)]),null);
});
test("render only text and preserve multiline simultaneous cues",()=>{
  assert.equal(C.cueText({activeCues:[{getCueAsHTML:()=>({textContent:"one"})},{getCueAsHTML:()=>({textContent:"two"})}]}),"one\ntwo");
  assert.equal(C.cueText({activeCues:null}),"");
});
test("restore native caption modes; leave subsequent native change untouched",()=>{
  const t=track("en","showing"), restore=C.setHidden(t);
  assert.equal(t.mode,"hidden");restore();assert.equal(t.mode,"showing");
  const restore2=C.setHidden(t);t.mode="disabled";restore2();assert.equal(t.mode,"disabled");
});
test("all Chrome Translator codes round-trip through distinct language choices",()=>{
  const codes="ar bg bn cs da de el en es fi fr he hi hr hu id it ja kn ko lt mr nl no pl pt ro ru sk sl sv ta te th tr uk vi zh zh-Hant".split(" ");
  assert.deepEqual(Object.keys(C.languages).sort(),codes);
  assert.equal(new Set(Object.values(C.languages)).size,codes.length);
  for (const code of codes) {
    assert.ok(C.languages[code].trim());
    assert.equal(C.language(code),code);
  }
});
test("only known subtitle languages can hide the manual source choice",()=>{
  for (const [tag, code] of Object.entries({
    "zh-hant":"zh-Hant","zh-MO":"zh-Hant","zh-Hans-TW":"zh","zh-Hant-CN":"zh-Hant",
    "iw-IL":"he","in-ID":"id","no-NO":"no","ta-IN":"ta","pt-PT":"pt","eng":"en"
  })) assert.equal(C.language(tag),code);
  for (const tag of ["","!","und","zz","yue-HK","zh-Latn","constructor",null,undefined]) {
    assert.equal(C.language(tag),"");
  }
  assert.equal(C.trackLabel({language:"iw-IL"}),"עברית · iw-IL");
  assert.equal(C.trackLabel({language:"zz",label:"Director"}),"Director · zz");
  assert.equal(C.trackLabel({},"未命名字幕"),"未命名字幕");
});
test("reject unsupported model and unsupported language pairs, no cloud fallback",async()=>{
  await assert.rejects(C.createLocalTranslator(null).prepare("en","ja"),/not supported/);
  await assert.rejects(C.createLocalTranslator({availability:async()=>"unavailable",create:async()=>assert.fail()}).prepare("en","ja"),/unavailable/);
  await assert.rejects(C.createLocalTranslator(null).prepare("en","en"),/different/);
});
test("translate deduplicates, caches, blocks long backlog, resets on dispose", async()=>{
  let count=0, release, destroyed=0;
  const core=C.createLocalTranslator({availability:async()=>"available",create:async()=>({
      translate:async txt=>{count++;await new Promise(r=>release=r);return "译 "+txt;}, destroy(){destroyed++;}
  })});
  assert.equal(await core.prepare("en","zh"),true);
  const p=core.translate("One"), duplicate=core.translate("One"), backlog=core.translate("Two");
  await Promise.resolve();
  assert.equal(count,1);assert.equal(await backlog,"");release();
  assert.equal(await p,"译 One");assert.equal(await duplicate,"译 One");
  assert.equal(await core.translate("One"),"译 One");assert.equal(count,1);
  const old=core.translate("Old");await Promise.resolve();core.dispose();release();
  assert.equal(await old,"");assert.equal(destroyed,1);assert.equal(await core.translate("One"),"");
});
test("stale model preparation is destroyed and cannot become active",async()=>{
  let finish, destroyed=0;
  const core=C.createLocalTranslator({availability:async()=>"downloadable",create:()=>new Promise(r=>finish=r)});
  const p=core.prepare("en","ja");
  await Promise.resolve();core.dispose();finish({translate(){assert.fail()},destroy(){destroyed++}});
  assert.equal(await p,false);assert.equal(destroyed,1);
});
test("synchronous backend failures clear pending and can retry",async()=>{
  let attempts=0;
  const core=C.createLocalTranslator({availability:async()=>"available",create:async()=>({translate(){attempts++;if(attempts===1)throw Error("fault");return "fixed"}})});
  await core.prepare("en","es");
  await assert.rejects(core.translate("x"),/fault/);
  assert.equal(await core.translate("x"),"fixed");assert.equal(attempts,2);
});
test("blank model output never poisons a later retry",async()=>{
  const answers=["  ",null,"重试成功"];
  const core=C.createLocalTranslator({availability:async()=>"available",create:async()=>({
    translate:async()=>answers.shift()
  })});
  await core.prepare("en","zh");
  assert.equal(await core.translate("Retry"),"");
  assert.equal(await core.translate("Retry"),"");
  assert.equal(await core.translate("Retry"),"重试成功");
  assert.equal(await core.translate("Retry"),"重试成功");
  core.dispose();
});
test("YouTube adapter remains host-scoped and reads only visible caption nodes",()=>{
  const node=(text,width,top,visibility="visible")=>({
    textContent:text, getBoundingClientRect:()=>({width,height:2,top}),
    ownerDocument:{defaultView:{getComputedStyle:()=>({visibility})}}
  });
  const v={};let nodes=[node("First",20,80),node("Second",20,90),node("Hidden",0,70),node("Invisible",20,60,"hidden")];
  const player={querySelector:()=>v,querySelectorAll:s=>{assert.equal(s,".ytp-caption-segment");return nodes;}};
  const doc={querySelector:s=>{assert.equal(s,"#movie_player");return player;}};
  assert.equal(C.youtubeAdapter(doc,"youtube.com.example"),null);
  const adapter=C.youtubeAdapter(doc,"www.youtube.com");
  assert.equal(adapter.video,v);assert.equal(C.cueText(adapter.track),"First Second");
  assert.equal(adapter.captionTop(),80);
  nodes=[];assert.equal(C.cueText(adapter.track),"");assert.equal(adapter.captionTop(),null);
});

test("dispose aborts an in-flight browser model request and ignores stale progress", async()=>{
  let signal,progress=0,finish;
  const engine={destroy(){}};
  const api={
    availability:async()=> "downloadable",
    create:options=>{
      signal=options.signal;
      options.monitor({addEventListener(_kind,fn){finish=()=>fn({loaded:0.6});}});
      return new Promise((resolve,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}));
    }
  };
  const c=C.createLocalTranslator(api);
  const preparation=c.prepare("en","zh",()=>progress++);
  await Promise.resolve();await Promise.resolve();
  assert.ok(signal && !signal.aborted);
  c.dispose();
  assert.equal(signal.aborted,true);
  finish();
  assert.equal(progress,0);
  assert.equal(await preparation,false);
});
