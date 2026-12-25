const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {setImmediate: flush} = require("node:timers/promises");
const content = fs.readFileSync(require.resolve("../extension/content.js"), "utf8");

// Run the shipped panel and adapter. Only the DOM, animation clock and browser
// model are fakes. Model replies can arrive before the next caption poll.
async function session() {
  const elements = {}, jobs = [], writes = [];
  class Element extends EventTarget {
    value = "";
    style = {};
    options = [];
    setAttribute(key, value) {
      this[key] = value;
      if (key === "id") elements[value] = this;
      if (key === "class" && value.split(" ").includes("secondary")) {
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
    documentElement: new Element(), createElement: () => new Element(),
    querySelector: selector => selector === "#movie_player" ? player : null
  });
  const win = new EventTarget();
  let now = 200, frame;
  const page = {
    document, navigator: {language: "en"}, innerHeight: 800, AbortController, URL, URLSearchParams,
    location: new URL("https://www.youtube.com/watch?v=abcdefghijk"),
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win),
    getComputedStyle: () => ({visibility: "visible"}),
    performance: {now: () => now},
    requestAnimationFrame: fn => { frame = fn; return 1; },
    cancelAnimationFrame: () => { frame = null; },
    KoeNativeCore: require("../extension/core.js"),
    Translator: {
      availability: async () => "available",
      create: async () => ({translate: text => new Promise(resolve => jobs.push({text, resolve}))})
    }
  };
  page.window = document.defaultView = page;
  cue.ownerDocument = document;
  assert.equal(vm.runInNewContext(content, page).adapter, "youtube-visible-cc");
  for (const [select, value] of [[elements.from, "en"], [elements.local, "zh"]]) {
    select.value = value;
    select.dispatchEvent(new Event("change"));
  }
  await flush();
  assert.equal(elements.translate.disabled, false);
  elements.translate.dispatchEvent(new Event("click"));
  await flush();
  assert.deepEqual(jobs.map(job => job.text), ["First"]);
  return {
    video, cc, cue, page, win,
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
