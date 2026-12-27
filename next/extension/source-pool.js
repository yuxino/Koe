// A reader owns its primary translator. Keep at most two more for explicitly
// tagged text, including any engines that are still being prepared.
(() => {
  "use strict";
  const {languages,language,createLocalTranslator} = globalThis.KoeNativeCore;
  const known = new Set(["invalid","same","unsupported","unavailable","check","confirm","activation","start","download"]);
  const failure = status => Object.assign(new Error(),status);
  const autoTimeout = 4000;

  function create({model,primary,from,to}) {
    const source = language(from), target = language(to);
    const engines = new Map(), failures = new Map();
    let stopped = false;

    function release(code, entry, status) {
      engines.delete(code);
      clearTimeout(entry.timer);
      if (!stopped) failures.set(code,status);
      entry.pending?.reject(failure(status));
      try { entry.translator.dispose(); } catch { /* Continue releasing other engines. */ }
    }

    async function prepare(code, entry, onProgress) {
      // availability() cannot be aborted. Time out automatic checks, never a
      // download the reader has explicitly started.
      if (!entry.confirmed) entry.timer = setTimeout(() => {
        release(code,entry,{code:"timeout"});
      },autoTimeout);
      try {
        const ready = await entry.translator.prepare(code,target,onProgress,entry.confirmed);
        if (engines.get(code) !== entry) return;
        if (!ready) throw failure({code:"start"});
        clearTimeout(entry.timer);
        failures.delete(code);
        entry.pending.resolve(entry.translator);
        entry.pending = null;
      } catch (error) {
        if (engines.get(code) !== entry) return;
        // Retain only the public status, never a raw browser exception.
        const status = {code:known.has(error?.code) ? error.code : "start"};
        if (status.code === "confirm") status.state = error.state === "downloading" ? "downloading" : "downloadable";
        release(code,entry,status);
      }
    }

    async function get(tag, confirmed, onProgress) {
      if (stopped) throw failure({code:"aborted"});
      if (typeof tag !== "string") throw failure({code:"invalid"});
      const code = Object.hasOwn(languages,tag) ? tag : language(tag);
      if (!code || !target) throw failure({code:"invalid"});
      if (code === target) throw failure({code:"same"});
      if (code === source) return primary;
      const cached = engines.get(code);
      if (cached) {
        engines.delete(code);
        engines.set(code,cached);
        if (!cached.pending) return cached.translator;
        if (!confirmed || cached.confirmed) return cached.pending.promise;
        // A user click can arrive during the automatic, download-free check.
        try { return await cached.pending.promise; }
        catch (error) {
          if (error.code !== "confirm") throw error;
          return get(code,true,onProgress);
        }
      }
      if (!confirmed && failures.has(code)) throw failure(failures.get(code));
      if (engines.size >= 2) {
        // Alternating languages in a feed must not continuously reopen models.
        if (!confirmed) {
          failures.set(code,{code:"capacity"});
          throw failure({code:"capacity"});
        }
        const oldest = [...engines].find(([,entry]) => !entry.pending);
        if (!oldest) {
          // Never evict a pending user-confirmed download.
          await Promise.race([...engines.values()].map(entry => entry.pending.promise)).catch(() => {});
          return get(code,confirmed,onProgress);
        }
        release(oldest[0],oldest[1],{code:"capacity"});
      }
      const entry = {translator:createLocalTranslator(model,64),confirmed,pending:Promise.withResolvers()};
      engines.set(code,entry);
      prepare(code,entry,onProgress);
      return entry.pending.promise;
    }

    return {
      acquire:code => get(code,false),
      confirm:(code,onProgress) => get(code,true,onProgress),
      dispose() {
        stopped = true;
        for (const [code,entry] of engines) release(code,entry,{code:"aborted"});
        failures.clear();
      }
    };
  }
  globalThis.KoeSourcePool = Object.freeze({create});
})();
