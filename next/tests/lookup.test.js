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
