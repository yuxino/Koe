const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {setImmediate: flush} = require("node:timers/promises");
const content = fs.readFileSync(require.resolve("../extension/content.js"), "utf8");

// Run the shipped panel and adapter. Only the DOM, animation clock and browser
// model are fakes. Model replies can arrive before the next caption poll.
async function session({configure, observeSetup, nativeTracks} = {}) {
  const elements = {}, jobs = [], writes = [];
  let caption;
  class Element extends EventTarget {
    value = "";
    style = {};
    options = [];
    setAttribute(key, value) {
      this[key] = value;
      if (key === "id") elements[value] = this;
      if (key === "class" && value === "status") elements.status = this;
      if (key === "class" && value === "caption") caption = this;
      if (key === "class" && value.split(" ").includes("secondary")) {
        elements.secondary = this;
        Object.defineProperty(this, "textContent", {
          get: () => writes.at(-1),
          set: text => writes.push(text)
        });
      }
    }
    append(child) { child.parentNode = this; this.options.push(child); }
    remove() { this.parentNode = null; }
    attachShadow() { return new Element(); }
    getBoundingClientRect() { return {width: 640, height: 360, top: 0, left: 0, bottom: 360}; }
  }
  const video = Object.assign(new Element(), {
    isConnected: true, seeking: false, currentTime: 1,
    textTracks: Object.assign(new EventTarget(), {[Symbol.iterator]: function* () {}})
  });
  const cc = {on: true, getAttribute: key => key === "aria-pressed" ? String(cc.on) : null};
  const cue = Object.assign(new Element(), {textContent: "First"});
  const player = {
    querySelector: selector => selector === "video" ? video : selector === ".ytp-subtitles-button" ? cc : null,
    querySelectorAll: selector => selector === ".ytp-caption-segment" ? [cue] : []
  };
  const document = Object.assign(new EventTarget(), {
    documentElement: new Element(), createElement: () => Object.assign(new Element(),{ownerDocument:document}),
    querySelector: selector => selector === "#movie_player" ? player : null
  });
  const win = new EventTarget();
  let now = 200, frame;
  const page = {
    setTimeout, clearTimeout, document, navigator: {language: "en"}, innerHeight: 800, innerWidth:1280, AbortController, URL, URLSearchParams,
    location: new URL("https://www.youtube.com/watch?v=abcdefghijk"),
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win),
    getComputedStyle: () => ({visibility: "visible"}),
    performance: {now: () => now},
    requestAnimationFrame: fn => { frame = fn; return 1; },
    cancelAnimationFrame: () => { frame = null; },
    KoeNativeCore: require("../extension/core.js"),
    Translator: {
      availability: async () => "available",
      create: async () => ({translate: text => new Promise((resolve,reject) => jobs.push({text, resolve, reject}))})
    }
  };
  configure?.(page);
  page.window = document.defaultView = page;
  cue.ownerDocument = document;
  video.ownerDocument = document;
  if (nativeTracks) {
    page.location = new URL("https://example.test/watch");
    document.querySelectorAll = selector => selector === "video" ? [video] : [];
    video.textTracks[Symbol.iterator] = () => nativeTracks[Symbol.iterator]();
    assert.equal(vm.runInNewContext(content, page).adapter, "native-texttrack");
    return {video, elements, page, writes};
  }
  assert.equal(vm.runInNewContext(content, page).adapter, "youtube-visible-cc");
  for (const [select, value] of [[elements.from, "en"], [elements.local, "zh"]]) {
    select.value = value;
    select.dispatchEvent(new Event("change"));
  }
  await flush();
  if (observeSetup) return {elements, page, jobs, writes};
  assert.equal(elements.translate.disabled, false);
  elements.translate.dispatchEvent(new Event("click"));
  await flush();
  assert.deepEqual(jobs.map(job => job.text), ["First"]);
  return {
    video, cc, cue, page, win, jobs, document, caption, writes, elements,
    toggleLine() {
      assert.equal(elements.toggle?.hidden, false, "the second line toggle must remain available");
      elements.toggle.dispatchEvent(new Event("click"));
    },
    advance() { now += 200; },
    visibility(hidden) {
      document.hidden = hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    },
    poll() { now += 200; frame?.(); },
    async replyLate() {
      jobs[0].resolve("旧句");
      await flush();
      assert.ok(!writes.includes("旧句"), "a stale translation reached the overlay");
    },
    async checkNextCue() {
      cue.textContent = "Second";
      this.poll();
      await flush();
      assert.deepEqual(jobs.map(job => job.text), ["First", "Second"]);
      jobs[1].resolve("新句");
      await flush();
      assert.equal(writes.at(-1), "新句");
    }
  };
}

for (const outcome of ["resolve", "reject"]) {
  test("hiding the second line ignores a late " + outcome + " and resumes only the current YouTube cue", async () => {
    const s = await session();
    const original = s.page.KoeNativeSession;
    s.toggleLine();
    // The CC is still current when the old request settles.
    s.jobs[0][outcome](outcome === "resolve" ? "旧句" : Error("late failure"));
    await flush();
    s.cue.textContent = "Skipped";
    s.poll();
    s.visibility(true);
    s.cue.textContent = "Second";
    s.visibility(false);
    s.win.dispatchEvent(new Event("focus"));
    await flush();
    assert.equal(s.elements.secondary.hidden, true);
    assert.equal(s.jobs.length, 1);
    s.toggleLine();
    await flush();
    assert.deepEqual(s.jobs.map(job => job.text), ["First", "Second"]);
    s.jobs[1].resolve("新句");
    await flush();
    assert.ok(!s.writes.includes("旧句"));
    assert.equal(s.writes.at(-1), "新句");
    assert.equal(s.page.KoeNativeSession, original);
    original.stop();
  });
}

test("the second line toggle keeps cached cues, respects a hidden seek and cleans up on stop", async () => {
  const s = await session();
  s.jobs[0].resolve("cached");
  await flush();
  s.toggleLine();
  assert.equal(s.elements.secondary.hidden, true);
  s.toggleLine();
  await flush();
  assert.equal(s.elements.secondary.hidden, false);
  assert.equal(s.writes.at(-1), "cached");
  assert.equal(s.jobs.length, 1);
  s.toggleLine();
  const beforeSeek = s.writes.length;
  s.video.seeking = true;
  s.video.currentTime = 42;
  s.video.dispatchEvent(new Event("seeking"));
  s.video.seeking = false;
  s.video.dispatchEvent(new Event("seeked"));
  s.toggleLine(); // YouTube still exposes the previous line.
  await flush();
  assert.equal(s.elements.secondary.hidden, true);
  s.cue.textContent = "Second";
  s.poll();
  await flush();
  assert.deepEqual(s.jobs.map(job => job.text), ["First", "Second"]);
  s.toggleLine();
  s.page.KoeNativeSession.stop();
  s.jobs[1].resolve("late");
  s.elements.toggle.dispatchEvent(new Event("click"));
  s.win.dispatchEvent(new Event("focus"));
  await flush();
  assert.equal(s.page.KoeNativeSession, undefined);
  assert.equal(s.jobs.length, 2);
  assert.ok(!s.writes.slice(beforeSeek).some(Boolean));
});

test("an empty CC gap before a seek cannot let a cached old line flash on return", async () => {
  const s = await session();
  s.jobs[0].resolve("old");
  await flush();
  s.cue.textContent = "";
  s.poll();
  assert.equal(s.writes.at(-1), "");
  s.video.seeking = true;
  s.video.currentTime = 42;
  s.video.dispatchEvent(new Event("seeking"));
  s.cue.textContent = "First";
  s.video.seeking = false;
  s.video.dispatchEvent(new Event("seeked"));
  await flush();
  assert.equal(s.writes.at(-1), "");
  assert.equal(s.writes.filter(line => line === "old").length, 1);
  await s.checkNextCue();
});

test("reopening from the popup offers late native tracks without losing selections or duplicating the panel", async () => {
  const track = (language, mode) => Object.assign(new EventTarget(), {
    kind:"subtitles", language, mode, activeCues:[{text:language}]
  });
  const nativeTracks = [track("en", "showing")];
  const {video, elements, page, writes} = await session({nativeTracks});
  const originalSession = page.KoeNativeSession;
  const push = item => {
    nativeTracks.push(item);
    video.textTracks.dispatchEvent(Object.assign(new Event("addtrack"), {track:item}));
  };
  assert.equal(elements.target.parentNode.hidden, true);
  elements.minimize.dispatchEvent(new Event("click"));
  const second = track("zh", "disabled");
  push(second);
  video.textTracks.dispatchEvent(Object.assign(new Event("addtrack"), {track:second}));
  assert.equal(page.KoeNativeSession.show(), true);
  assert.equal(elements.target.parentNode.hidden, false);
  assert.equal(elements.target.options.length, 3);
  elements.target.value = "1";
  elements.target.dispatchEvent(new Event("change"));
  second.activeCues = [{text:"next"}];
  second.dispatchEvent(new Event("cuechange"));
  assert.equal(writes.at(-1), "next");
  const lateDefault = track("fr", "showing");
  push(lateDefault);
  assert.equal(page.KoeNativeSession.show(), true);
  assert.equal(page.KoeNativeSession, originalSession);
  assert.equal(elements.source.options.length, 3);
  assert.equal(elements.target.value, "1");
  assert.deepEqual(nativeTracks.map(t=>t.mode), ["hidden","hidden","hidden"]);
  lateDefault.mode = "disabled"; // The player changed its mind after Koe hid this track.
  page.KoeNativeSession.stop();
  // Turning off the newly selected language must not re-enable English.
  assert.deepEqual(nativeTracks.map(t=>t.mode), ["hidden","disabled","disabled"]);
  assert.equal(page.KoeNativeSession, undefined);
});

test("reopening a visible CC adapter requests native injection only when captions arrive", async () => {
  const s = await session();
  const tracks = [{kind:"metadata"}];
  s.video.textTracks[Symbol.iterator] = () => tracks[Symbol.iterator]();
  assert.equal(s.page.KoeNativeSession.show(), true);
  tracks.push({kind:"captions"});
  assert.equal(s.page.KoeNativeSession.show(), false);
  s.page.KoeNativeSession.stop();
});

test("seeking suppresses late output even while the player still shows the old CC", async () => {
  const s = await session();
  s.video.currentTime = 42;
  s.video.seeking = true;
  s.video.dispatchEvent(new Event("seeking"));
  s.poll();
  await s.replyLate();
  s.video.seeking = false;
  s.cue.textContent = "Second";
  s.video.dispatchEvent(new Event("seeked"));
  await s.checkNextCue();
});

test("CC updated just after seeked wins over an older reply on the same watch ID", async () => {
  const s = await session();
  s.page.location.searchParams.set("t", "42s");
  s.video.currentTime = 42;
  s.video.seeking = true;
  s.video.dispatchEvent(new Event("seeking"));
  s.video.seeking = false;
  s.video.dispatchEvent(new Event("seeked"));
  s.cue.textContent = "Second";
  await s.replyLate();
  await s.checkNextCue();
});

test("turning CC off before the next poll blocks a late reply, then CC can resume", async () => {
  const s = await session();
  s.cc.on = false;
  await s.replyLate();
  s.cc.on = true;
  await s.checkNextCue();
});

test("a new watch ID cannot inherit the previous session on a reused video", async () => {
  const s = await session();
  s.page.location.search = "?v=secondvideo";
  await s.replyLate();
  s.poll();
  assert.equal(s.page.KoeNativeSession, undefined);
});

test("pagehide ends the old session before delayed events and replies arrive", async () => {
  const s = await session();
  s.win.dispatchEvent(new Event("pagehide"));
  s.video.dispatchEvent(new Event("seeked"));
  await s.replyLate();
  assert.equal(s.page.KoeNativeSession, undefined);
});

test("a hidden tab clears its translated line and resumes the current CC without waiting for a frame", async () => {
  const s = await session();
  s.jobs[0].resolve("old");
  await flush();
  assert.equal(s.writes.at(-1), "old");
  s.visibility(true);
  assert.equal(s.caption.hidden, true);
  assert.equal(s.writes.at(-1), "");
  s.cue.textContent = "Hidden";
  s.video.dispatchEvent(new Event("seeked"));
  s.video.dispatchEvent(new Event("timeupdate"));
  await flush();
  assert.equal(s.jobs.length, 1);
  s.cue.textContent = "Second";
  s.visibility(false);
  assert.equal(s.caption.hidden, false);
  await flush();
  assert.deepEqual(s.jobs.map(job => job.text), ["First", "Second"]);
  await s.checkNextCue();
});

test("hiding the document rejects late replies even before the next animation frame", async () => {
  const s = await session();
  s.visibility(true);
  await s.replyLate();
  s.cue.textContent = "Second";
  s.visibility(false);
  await s.checkNextCue();
});

test("focus restores current CC and position even when visibility never changed", async () => {
  const s = await session();
  s.jobs[0].resolve("old");
  await flush();
  s.video.getBoundingClientRect = () => ({left: 45, width: 800, height: 450, top: 10, bottom: 460});
  s.cue.textContent = "Second";
  s.win.dispatchEvent(new Event("focus"));
  assert.equal(s.caption.style.left, "45px");
  assert.equal(s.writes.at(-1), "");
  await flush();
  assert.equal(s.jobs[1].text, "Second");
  await s.checkNextCue();
});

test("visible YouTube playback polls on timeupdate if animation frames stall", async () => {
  const s = await session();
  s.jobs[0].resolve("old");
  await flush();
  s.cue.textContent = "Second";
  s.advance();
  s.video.dispatchEvent(new Event("timeupdate"));
  await flush();
  assert.deepEqual(s.jobs.map(job => job.text), ["First", "Second"]);
  await s.checkNextCue();
});

test("regaining focus cannot reopen a closed session or inherit the old watch ID", async () => {
  const s = await session();
  s.visibility(true);
  s.page.location.search = "?v=secondvideo";
  s.visibility(false);
  assert.equal(s.page.KoeNativeSession, undefined);
  s.win.dispatchEvent(new Event("focus"));
  s.video.dispatchEvent(new Event("timeupdate"));
  await s.replyLate();
  assert.equal(s.jobs.length, 1);
});

for (const mode of ["fullscreenElement", "pictureInPictureElement"]) {
  test("focus and visibility respect native-only handoff in " + mode, async () => {
    const s = await session();
    const fullscreen = mode === "fullscreenElement";
    function toggle(on) {
      s.document[mode] = on ? s.video : null;
      if (fullscreen) s.document.dispatchEvent(new Event("fullscreenchange"));
      else s.video.dispatchEvent(new Event((on ? "enter" : "leave") + "pictureinpicture"));
    }
    toggle(true);
    s.visibility(true);
    s.cue.textContent = "Second";
    await s.replyLate();
    s.visibility(false);
    s.win.dispatchEvent(new Event("focus"));
    s.advance();
    s.video.dispatchEvent(new Event("timeupdate"));
    assert.equal(s.caption.hidden, true);
    assert.equal(s.jobs.length, 1);
    toggle(false);
    assert.equal(s.caption.hidden, false);
    await s.checkNextCue();
  });
}

test("a seek completed while hidden cannot repaint a cached line before YouTube replaces the CC", async () => {
  const s = await session();
  s.jobs[0].resolve("old");
  await flush();
  s.visibility(true);
  s.video.seeking = true;
  s.video.currentTime = 126;
  s.video.dispatchEvent(new Event("seeking"));
  s.video.seeking = false;
  s.video.dispatchEvent(new Event("seeked"));
  // The old caption DOM still exists when the tab first becomes visible.
  s.advance();
  s.advance();
  s.advance();
  s.advance();
  s.visibility(false);
  s.win.dispatchEvent(new Event("focus"));
  await flush();
  assert.equal(s.writes.at(-1), "");
  assert.equal(s.writes.filter(text => text === "old").length, 1);
  await s.checkNextCue();
});

test("seeking within the same YouTube line recovers without another model call", async () => {
  const s = await session();
  s.jobs[0].resolve("same line");
  await flush();
  s.video.seeking = true;
  s.video.currentTime = 1.2;
  s.video.dispatchEvent(new Event("seeking"));
  s.video.seeking = false;
  s.video.dispatchEvent(new Event("seeked"));
  await flush();
  assert.equal(s.writes.at(-1), "");
  for (let i=0; i<4; i++) s.poll();
  await flush();
  assert.equal(s.writes.at(-1), "same line");
  assert.equal(s.jobs.length, 1);
});

test("a transient empty CC node cannot release the cached pre-seek line", async () => {
  const s = await session();
  s.jobs[0].resolve("old");
  await flush();
  s.visibility(true);
  s.video.currentTime = 126;
  s.cue.textContent = "";
  s.visibility(false);
  s.cue.textContent = "First";
  s.poll();
  await flush();
  assert.equal(s.writes.at(-1), "");
  await s.checkNextCue();
});

test("a second hidden interval cannot count towards the same-CC wait", async () => {
  const s = await session();
  s.jobs[0].resolve("old");
  await flush();
  s.visibility(true);
  s.video.currentTime = 126;
  s.visibility(false);
  s.visibility(true);
  for (let i=0; i<4; i++) s.advance();
  s.visibility(false);
  await flush();
  assert.equal(s.writes.at(-1), "");
  await s.checkNextCue();
});

test("the captions panel does not claim a new download for a cached pair on a new site", async () => {
  for (const language of ["en","zh-CN"]) {
    const {elements,page,jobs}=await session({observeSetup:true,configure(win){
      win.navigator.language=language;
      win.Translator.availability=async()=>"downloadable";
    }});
    assert.equal(jobs.length,0);
    assert.match(elements.status.textContent,/if needed|需要时/);
    assert.match(elements.translate.textContent,/^(Start translation|开始翻译)$/);
    elements.translate.dispatchEvent(new Event("click"));
    await flush();
    assert.equal(jobs.length,1);
    assert.match(elements.status.textContent,/translation ready|翻译已开启/);
    page.KoeNativeSession.stop();
  }
});

test("a failed start after pack setup offers retry without guessing the cause", async () => {
  const {elements,page,jobs}=await session({observeSetup:true,configure(win){
    const create=win.Translator.create;
    win.Translator.availability=async()=>"downloadable";
    win.Translator.create=async()=>{
      win.Translator.create=create;
      throw Error("translation service crashed");
    };
  }});
  elements.translate.dispatchEvent(new Event("click"));
  await flush();
  assert.equal(jobs.length,0);
  assert.match(elements.status.textContent,/original captions/);
  assert.doesNotMatch(elements.status.textContent,/connection|space|download/i);
  assert.equal(elements.translate.textContent,"Try again");
  elements.translate.dispatchEvent(new Event("click"));
  await flush();
  assert.equal(jobs.length,1);
  page.KoeNativeSession.stop();
});

test("a stalled caption check can be retried without letting the old check change the controls", async () => {
  let slow, resume, checks=0;
  const {elements,page}=await session({observeSetup:true,configure(win){
    win.setTimeout=fn=>{slow=fn;return 123;};
    win.clearTimeout=()=>{slow=null;};
    win.Translator.availability=()=>++checks===1 ? new Promise(resolve=>{resume=resolve;}) : Promise.resolve("available");
  }});
  assert.ok(elements.translate.disabled);
  slow();
  assert.equal(elements.translate.textContent,"Check again");
  elements.translate.dispatchEvent(new Event("click"));
  await flush();
  resume("unavailable");
  await flush();
  assert.equal(checks,2);
  assert.equal(elements.translate.textContent,"Start translation");
  assert.equal(elements.translate.disabled,false);
  assert.equal(slow,null);
  page.KoeNativeSession.stop();
});

test("empty output for the active caption keeps native CC and allows a real retry", async () => {
  const {elements,page,jobs,writes}=await session({observeSetup:true});
  const start=()=>elements.translate.dispatchEvent(new Event("click"));
  start();
  await flush();
  jobs[0].resolve("  ");
  await flush();
  assert.equal(elements.translate.textContent,"Try again");
  assert.match(elements.status.textContent,/original captions/);
  assert.equal(writes.at(-1),"");
  start();
  await flush();
  assert.equal(jobs.length,2);
  jobs[1].resolve("恢复");
  await flush();
  assert.equal(writes.at(-1),"恢复");
  page.KoeNativeSession.stop();
});
