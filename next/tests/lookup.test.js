const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const script = fs.readFileSync(require.resolve("../extension/lookup.js"),"utf8");

function read(text,options={}) {
  const document = {designMode:options.designMode, activeElement:{closest:()=>options.focused}};
  const parent = {nodeType:1,closest:()=>options.editor, getRootNode:()=>options.shadow?{}:document,
    querySelectorAll:()=>[{}]};
  const range = {commonAncestorContainer:options.cross ? parent : {nodeType:3,parentElement:parent},
    intersectsNode:()=>options.cross};
  const selection = {isCollapsed:options.empty,rangeCount:options.count ?? 1,getRangeAt:()=>range,
    toString:()=>{ assert.equal(options.unread,undefined);return text; }};
  const world = vm.createContext({navigator:{language:"en-US"},document,getSelection:()=>selection});
  vm.runInContext(script,world);
  return world.KoeLookup.read();
}

test("preview never reads editor, form, shadow, missing or ambiguous selections",()=>{
  for (const options of [{focused:true},{designMode:"on"},{editor:true},{cross:true},{shadow:true},{empty:true},{count:0},{count:2}]) {
    const data = read("secret",{...options,unread:true});
    assert.equal(data.ok,false);
    assert.equal(data.text,undefined);
    assert.doesNotMatch(data.reason,/secret/);
  }
});
test("preview preserves selected text and rejects long selections without truncation",()=>{
  for (const text of ["\n field guide ", "שלום\nكتاب", "🐦".repeat(2000)]) {
    assert.deepEqual({...read(text)},{ok:true,text});
  }
  for (const text of ["  \n", "a".repeat(2001), "🐦".repeat(2001)]) {
    const data = read(text);
    assert.equal(data.ok,false);
    assert.equal(data.text,undefined);
  }
});

const flush = () => new Promise(resolve => setImmediate(resolve));
const src = {
  "core.js": fs.readFileSync(require.resolve("../extension/core.js"), "utf8"),
  "lookup.js": script
};
function harness(){
 const nodes=[],hosts=[],pending=new Map(),window=new EventTarget(),document=new EventTarget();
 let serial=0;
 class E extends EventTarget{
  nodeType=1;dataset={};style={setProperty(){}};isConnected=true;offsetWidth=180;offsetHeight=90;clientWidth=600;
  constructor(tag){super();this.tag=tag;nodes.push(this)}
  closest(){return null}getRootNode(){return document}setAttribute(k,v){this[k]=v}
  append(){} attachShadow(){hosts.push(this);return new E("shadow")}remove(){this.isConnected=false}
 }
 document.createElement=t=>new E(t);document.documentElement=new E('html');
 const parent=new E('p'),text={nodeType:3,parentElement:parent,isConnected:true};
 const rect={top:50,bottom:70,height:20,left:10};
 const range={commonAncestorContainer:text,startContainer:text,endContainer:text,startOffset:0,endOffset:7,cloneRange(){return {...this}},getBoundingClientRect:()=>rect};
 const sel={isCollapsed:false,rangeCount:1,getRangeAt:()=>range,toString:()=>"fixture"};
 const ctx=vm.createContext({window,document,getSelection:()=>sel,location:{href:"https://fixture.invalid/"},navigator:{language:"zh-CN"},innerHeight:500,matchMedia:()=>({matches:false}),AbortController,
 setTimeout(fn,ms){assert.equal(ms,30000);pending.set(++serial,fn);return serial},clearTimeout(id){pending.delete(id)}});
 function inject(){for(const n of ["core.js","lookup.js"])vm.runInContext(src[n],ctx)}
 inject();
 const lookup=ctx.KoeLookup,open=model=>lookup.open({from:'en',to:'zh'},model);
 const by=k=>nodes.findLast(n=>n.className===k||n.tag===k);


 const ok=async()=>{await flush();assert.equal(by('p').textContent,'新译文');assert.equal(hosts.filter(h=>h.isConnected).length,1);assert.equal(pending.size,0);lookup.stop();assert(!lookup.active)};
 return {lookup,by,open,ok,pending,rect};
}
const model=(create=async()=>({translate:async()=> '新译文'}))=>({availability:async()=>'available',create});
test('native rejection without a reason still offers immediate retry',async()=>{
 const h=harness();let n=0;h.open(model(async()=>({translate:()=>++n===1?Promise.reject(null):'新译文'})));await flush();
 assert.equal(h.by('retry').textContent,'重试');h.by('retry').onclick({isTrusted:true});await h.ok()
});
test('offscreen selection closed by initial position must not start a model or timer',async()=>{
 const h=harness();h.rect.top=900;h.rect.bottom=920;let probes=0;
 const response=h.open({...model(),availability:async()=>{probes++;return 'available'}});await flush();
 assert(!h.lookup.active);assert.deepEqual({probes,timers:h.pending.size},{probes:0,timers:0});assert.equal(response.ok,false);assert.match(response.reason,/选区/);
 h.rect.top=50;h.rect.bottom=70;h.open(model());await h.ok();
});
