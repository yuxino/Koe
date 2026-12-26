const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../extension/core.js');

test("check and create use the same canonical pair, never probing identical or unknown tags", async()=>{
  const calls=[];
  const t=C.createLocalTranslator({
    async availability(pair){calls.push(pair); return "available"},
    async create({sourceLanguage,targetLanguage}){calls.push({sourceLanguage,targetLanguage});return {}}
  });
  await assert.rejects(t.check("en-US","en"),{code:"same"});
  await assert.rejects(t.prepare("zh-HK","zh-Hant"),{code:"same"});
  await assert.rejects(t.check("und","he"),{code:"invalid"});
  await assert.rejects(t.prepare("it","zz"),{code:"invalid"});
  assert.equal(await t.check("iw-IL","zh-TW"),"available");
  assert.equal(await t.prepare("iw-IL","zh-TW"),true);
  assert.deepEqual(calls,Array(3).fill({sourceLanguage:"he",targetLanguage:"zh-Hant"}));
  t.dispose();
});

test('checking a language pack never starts a download and reports all useful states',async()=>{
  let state='downloadable';
  const translator=C.createLocalTranslator({
    async availability(pair){assert.deepEqual(pair,{sourceLanguage:'en',targetLanguage:'ja'});return state},
    create(){assert.fail('no click')}
  });
  for(state of ['downloadable','downloading','available']){
    assert.equal(await translator.check('EN','ja'),state);
  }
  state='unavailable';
  await assert.rejects(translator.check('en','ja'),{code:'unavailable'});
  await assert.rejects(translator.check('en','en'),{code:'same'});
  await assert.rejects(C.createLocalTranslator(null).check('en','ja'),{code:'unsupported'});
});

test('a failed check or download can be retried without exposing browser errors',async()=>{
  let tries=0;
  const t=C.createLocalTranslator({
    async availability(){if(!tries++)throw Error('internal');return 'downloadable'},
    async create(){if(tries===2)throw Error('internal');return {translate:async()=> 'ok'}}
  });
  await assert.rejects(t.check('en','de'),{code:'check'});
  await assert.rejects(t.prepare('en','de'),{code:'download'});
  assert.equal(await t.prepare('en','de'),true);
  assert.equal(await t.translate('x'),'ok');
  t.dispose();
});

test('native fallback restores the selected track after PiP and respects later changes',()=>{
  const track={mode:'disabled'};
  const restore=C.setMode(track,'showing');
  assert.equal(track.mode,'showing');
  restore();
  assert.equal(track.mode,'disabled');
  const reset=C.setMode(track,'showing');
  track.mode='hidden';
  reset();
  assert.equal(track.mode,'hidden');
});

test('no captions, disabled CC and ads cannot look like a working YouTube session',()=>{
  const video={};
  let ad=false,pressed='true',disabled=false;
  const cc={getAttribute:key=>key==='aria-pressed'?pressed:disabled?'true':null,disabled:false};
  const player={
    classList:{contains:name=>ad&&name==='ad-showing'},
    querySelector:s=>s==='video'?video:cc,
    querySelectorAll:()=>[{checkVisibility:()=>false,textContent:'invisible',getBoundingClientRect:()=>({width:100,height:10}),ownerDocument:{defaultView:{getComputedStyle:()=>({})}}}]
  };
  const youtube=C.youtubeAdapter({querySelector:()=>player},'www.youtube.com');
  assert.equal(C.cueText(youtube.track),'');
  assert.equal(youtube.problem(),null);
  pressed='false';assert.equal(youtube.problem(),'off');
  disabled=true;assert.equal(youtube.problem(),'missing');
  ad=true;assert.equal(youtube.problem(),'ad');
});

test('a retry or an evicted model needs an explicit download click and ignores late progress',async()=>{
  let calls=0,late;
  const t=C.createLocalTranslator({
    availability:async()=> 'downloadable',
    create:async({monitor})=>{
      calls++;
      monitor({addEventListener(_,fn){late=fn;}});
      return {};
    }
  });
  await assert.rejects(t.prepare("en","ja",()=>{},false),{code:"confirm"});
  assert.equal(calls,0);
  assert.equal(await t.prepare("en","ja",()=>assert.fail("late progress"),true),true);
  assert.equal(calls,1);
  late({loaded:1});
  t.dispose();
});

test('a YouTube video alone does not imply captions are available',()=>{
  const player={querySelector:s=>s==='video'?{}:null,querySelectorAll:()=>[]};
  const adapter=C.youtubeAdapter({querySelector:()=>player},'youtube.com');
  assert.equal(adapter.problem(),'missing');
});

test("setup copy stays honest during a warm start, partial progress and a pending create",()=>{
  const en=text=>text;
  assert.match(C.packNotice("downloadable",en),/if needed/);
  assert.match(C.packNotice("downloading",en),/preparing/);
  assert.doesNotMatch(C.packProgress(0,en),/download|0%/i);
  assert.match(C.packProgress(0.002,en),/<1%/);
  assert.match(C.packProgress(0.01,en),/· 1%/);
  assert.match(C.packProgress(0.46,en),/46%/);
  assert.doesNotMatch(C.packProgress(0.998,en),/100%/);
  assert.equal(C.packProgress(1,en),"Starting translation…");
});
