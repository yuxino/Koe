const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {setImmediate: flush} = require("node:timers/promises");
const {createLocalTranslator} = require("../extension/core.js");
const KoeReader = require("../extension/reader.js");
const script = fs.readFileSync(require.resolve("../extension/page-session.js"), "utf8");
const a = "A".repeat(1200), b = "B".repeat(1200);

// One block with several units (e.g. line breaks), including a split paragraph.
// Use the real reader and session cache. Hold one chunk of the long unit.
async function reader(hold = a) {
  const document = Object.assign(new EventTarget(), {documentElement:{}});
  const timers = new Set(), calls = [], lines = new Map(), paints = [];
  let intersect, mutate, release, status;
  document.timeline = {currentTime:0};
  let layoutReads = 0;
  function block(...texts) {
    return {
      texts, isConnected:true, contains:node => node.isConnected,
      closest(selector) { return selector === "p" ? this : null; },
      getBoundingClientRect() {
        layoutReads++;
        return {top:10,bottom:40,width:500,height:30};
      }
    };
  }
  const first = block("Intro",a+b,"End"), other = block("Other");
  const translator = createLocalTranslator({
    availability:async () => "available",
    create:async () => ({async translate(text) {
      calls.push(text);
      if (text === hold) await new Promise(resolve => { release = resolve; });
      return "译" + text;
    }})
  });
  await translator.prepare("en", "zh");
  const context = {
    document, KoeReader, innerHeight:800, scrollY:0, performance:{now:() => 0},
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout:fn => timers.delete(fn),
    IntersectionObserver:class { constructor(fn) { intersect = fn; } observe() {} disconnect() {} },
    MutationObserver:class { constructor(fn) { mutate = fn; } observe() {} disconnect() {} takeRecords() { return []; } },
    KoePageDOM:{
      recoverCopies() {},
      block:"p", roots:() => [first], candidates:() => [first,other].values(),
      paragraphs:el => el.texts.map(text => ({runs:[{text}]})),
      clear:unit => lines.delete(unit),
      show(unit,mode) {
        if (!unit.values || mode === "original") return lines.delete(unit);
        lines.set(unit,unit.values[0]);
        paints.push(unit.runs[0].text);
      }
    }
  };
  function report() {
    for (const fn of [...timers]) { timers.delete(fn); fn(); }
    return status;
  }
  function near(inside, target = first) {
    intersect([{target,isIntersecting:inside,boundingClientRect:target.getBoundingClientRect()}]);
  }
  vm.runInNewContext(script,context);
  const session = context.KoePageSession.start({scope:"article",mode:"dual",from:"en",to:"zh"},translator,s => { status = s; });
  report();
  near(true);
  await flush();
  assert.deepEqual(calls,hold === a ? ["Intro",a] : ["Intro",a,b]);
  return {
    calls, paints, lines, report, near, other,
    get layoutReads() { return layoutReads; },
    nextFrame() { document.timeline.currentTime += 16; },
    hidden(value) { document.hidden = value; document.dispatchEvent(new Event("visibilitychange")); },
    original(value) { session.setMode(value ? "original" : "dual"); },
    offscreen(value) { near(!value); },
    edit() {
      first.texts = ["Changed"];
      mutate([{type:"characterData",target:{nodeType:3,parentElement:first},addedNodes:[],removedNodes:[]}]);
    },
    async finish() { release(); await flush(); },
    stop() { session.stop(); translator.dispose(); }
  };
}

for (const pause of ["hidden","original","offscreen"]) {
  test(pause + " pauses between chunks, preserving finished units and the model cache", async () => {
    const r = await reader();
    r[pause](true);
    await r.finish();
    assert.deepEqual(r.calls,["Intro",a]);
    assert.deepEqual(r.paints,["Intro"]);
    assert.equal(r.report().failed,0);
    assert.equal(r.report().done,1);
    r[pause](false);
    await flush();
    assert.deepEqual(r.calls,["Intro",a,b,"End"]);
    assert.deepEqual([...r.lines.values()],["译Intro","译"+a+"译"+b,"译End"]);
    assert.deepEqual(r.paints,pause === "original" ? ["Intro","Intro",a+b,"End"] : ["Intro",a+b,"End"]);
    assert.equal(r.report().done,3);
    assert.equal(r.report().pending,false);
    r.stop();
    assert.equal(r.lines.size,0);
  });
}

test("a last chunk arriving in the background waits to render until visible", async () => {
  const r = await reader(b);
  r.hidden(true);
  await r.finish();
  assert.deepEqual(r.paints,["Intro"]);
  assert.deepEqual(r.calls,["Intro",a,b]);
  r.hidden(false);
  await flush();
  assert.deepEqual(r.paints,["Intro",a+b,"End"]);
  assert.deepEqual(r.calls,["Intro",a,b,"End"]);
  r.stop();
});

test("an offscreen paragraph yields to the viewport and drops its stale partial result after an edit", async () => {
  const r = await reader();
  r.offscreen(true);
  r.near(true,r.other);
  await r.finish();
  assert.deepEqual(r.calls,["Intro",a,"Other"]);
  r.edit();
  r.offscreen(false);
  await flush();
  assert.deepEqual(r.calls,["Intro",a,"Other","Changed"]);
  assert.deepEqual([...r.lines.values()],["译Other","译Changed"]);
  assert.equal(r.report().done,2);
  r.stop();
});

test("stop while paused discards late work and a visibility event cannot restart it", async () => {
  const r = await reader();
  r.hidden(true);
  r.stop();
  r.hidden(false);
  await r.finish();
  assert.deepEqual(r.calls,["Intro",a]);
  assert.equal(r.lines.size,0);
  assert.deepEqual(r.paints,["Intro"]);
});

test("successive translations in a lone block do not force layout between lines", async () => {
  const r = await reader();
  const first = r.layoutReads;
  await r.finish();
  assert.deepEqual(r.paints, ["Intro", a+b, "End"]);
  assert.equal(r.layoutReads, first);
  r.stop();
});

test("a new frame checks the block position again before rendering", async () => {
  const r = await reader();
  const first = r.layoutReads;
  r.nextFrame();
  await r.finish();
  assert.equal(r.layoutReads, first + 1);
  r.stop();
});
