const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");

// Use the shipped paragraph planner and renderer. The range fixture models
// the DOM rule that a Text endpoint at offset 0 still intersects that node.
const context = {
  crypto, KoeReader:require("../extension/reader.js"), NodeFilter:{SHOW_TEXT:4},
  getComputedStyle:()=>({clip:"auto",clipPath:"none"}),
  document:{
    createElement:()=>({
      dataset:{},style:{},childNodes:[],
      closest(selector) { return selector === "[data-koe-line]" ? this : null; },
      append(data) { this.childNodes.push({nodeType:3,data,parentElement:this,isConnected:true}); },
      remove() {}
    }),
    createTreeWalker(node) {
      const nodes = node.childNodes.values();
      return {nextNode:()=>nodes.next().value};
    }
  }
};
vm.runInNewContext(fs.readFileSync(require.resolve("../extension/page-dom.js"),"utf8"),context);
const D = context.KoePageDOM;

function text(data) {
  const p = {isConnected:true,closest:()=>null,checkVisibility:()=>true,matches:()=>false,dir:"ltr"};
  const node = {nodeType:3,data,parentElement:p,isConnected:true,after(){}};
  p.childNodes = [node];
  return node;
}
function range(nodes,start,end) {
  return {
    startContainer:nodes[0],startOffset:start,endContainer:nodes.at(-1),endOffset:end,
    intersectsNode:node=>nodes.includes(node),
    setStartBefore(node){this.first = ["before",node];},
    setStartAfter(node){this.first = ["after",node];},
    setEndBefore(node){this.last = ["before",node];},
    setEndAfter(node){this.last = ["after",node];}
  };
}
function paragraphs(node,selection) {
  return D.paragraphs(node.parentElement,{from:"en",to:"zh",selection});
}

test("paragraph selection ignores empty or whitespace-only edges before and after reopening",()=>{
  const nodes = [text("Above.  "),text("Read this."),text("  Below.")];
  for (const [start,end] of [[8,0],[6,2]]) {
    const selection = range(nodes,start,end);
    assert.deepEqual(nodes.map(node=>paragraphs(node,selection).length),[0,1,0]);
    D.anchorSelection(selection);
    assert.deepEqual(selection.first,["after",nodes[0]]);
    assert.deepEqual(selection.last,["before",nodes[2]]);
  }
  assert.deepEqual(nodes.map(node=>paragraphs(node,null).length),[1,1,1]);
});

test("only selected characters count, but the whole selected paragraph is translated",()=>{
  const line = text("First   last.");
  assert.equal(paragraphs(line,range([line],5,8)).length,0);
  const selection = range([line],8,9);
  assert.equal(paragraphs(line,selection)[0].runs[0].text,line.data);
  D.anchorSelection(selection);
  assert.deepEqual(selection.first,["before",line]);
  assert.deepEqual(selection.last,["after",line]);
});

test("a bilingual line anchors back to its source and sets direction only on the added line",()=>{
  const original = text("A garden.");
  const [unit] = paragraphs(original,null);
  unit.display = unit.runs;
  unit.values = ["حديقة"];
  D.show(unit,"dual","ar",value=>value);
  assert.equal(unit.line.dir,"auto");
  assert.equal(original.parentElement.dir,"ltr");
  const adjacent = range([text("Previous."),...unit.line.childNodes],2,0);
  D.anchorSelection(adjacent);
  assert.equal(adjacent.last,undefined, "touching an empty line edge must not select its source");
  const selection = range(unit.line.childNodes,1,3);
  D.anchorSelection(selection);
  assert.deepEqual(selection.first,["before",original]);
  assert.deepEqual(selection.last,["after",original]);
  D.clear(unit);
  assert.equal(original.data,"A garden.");
});

test("article honours embedded language when reading in the document's language",()=>{
  const sample = text("20e Janvier 2016");
  const el = sample.parentElement;
  let declared = "fr";
  el.closest = selector => selector === "[lang]:not(html)" ? {lang:declared} : null;
  const route = (scope,from) => D.paragraphs(el,{scope,from,to:"zh"})[0]?.from;
  context.document.documentElement = {lang:"en-US"};
  try {
    assert.equal(route("article","en"),"fr");
    assert.equal(route("article","de"),"de");
    assert.equal(route("selection","en"),"en");
    assert.equal(route("page","de"),"fr");
    declared = "zh-CN";
    assert.equal(route("article","en"),undefined);
    declared = "xx";
    assert.equal(route("article","en"),undefined);
    declared = "";
    assert.equal(route("article","en"),"en");
  } finally { delete context.document.documentElement; }
});

test("only an explicit source overrides a body language, never a local target tag",()=>{
  const el = text("東京都美術館 休館日").parentElement;
  context.document.documentElement = {lang:"en"};
  context.document.body = {lang:"zh-CN"};
  let owner = context.document.body;
  el.closest = selector => selector === "[lang]:not(html)" ? owner : null;
  const route = (scope,manualSource) => D.paragraphs(el,{scope,from:"ja",to:"zh",manualSource})[0]?.from;
  try {
    for (const scope of ["page","article","selection"]) {
      owner = context.document.body;
      assert.equal(route(scope,false),undefined);
      assert.equal(route(scope,true),"ja");
      owner = {lang:"zh-CN",localName:"q"};
      assert.equal(route(scope,true),undefined);
    }
    owner = context.document.body;
    owner.lang = "en";
    assert.equal(route("page",true),"ja");
    owner = {lang:"fr-CA"};
    el.childNodes[0].data="20e Janvier 2016";
    assert.equal(route("page",true),"fr");
  } finally {
    delete context.document.body;
    delete context.document.documentElement;
  }
});
