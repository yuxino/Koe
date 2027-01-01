(() => {
  "use strict";
  const D = globalThis.KoePageDOM;
  const {translateParagraph, flat, glossary} = globalThis.KoeReader;

  function start(options, translator, notify, pool) {
    const {scope, to, from, selection} = options;
    let mode = options.mode, roots = D.roots(scope, selection), correct = text => text;
    const entries = new Map(), queue = new Set(), failures = new Set(), scans = new Map();
    let active = true, busy = false, interrupted = false, done = 0, scanTimer = 0, updateTimer = 0;

    const inScope = el => el.isConnected && roots.some(root => root.contains(el));
    const rewrites = new WeakMap();
    const nearby = new Set();
    const waiting = new Map();
    let unchanged = 0;
    let bookmark;

    // scrollIntoView can round a paragraph start just above the viewport.
    // Pinning its successor would scroll the first translation out of view.
    const startsInView = top => top >= -1 && top < innerHeight;

    // Keep one visible paragraph after scrolling settles. A full rerender
    // disconnects the old nodes before the mutation observer can measure them.
    function rememberPosition() {
      bookmark = null;
      if (!document.defaultView || document.hidden || !scrollY || selection || mode === "original") return;
      for (const entry of nearby) {
        if (!entry.count) continue;
        const {top, width} = entry.el.getBoundingClientRect();
        if (width && startsInView(top) && (!bookmark || top < bookmark.top)) {
          bookmark = {el:entry.el, top, y:scrollY, url:document.URL};
        }
      }
    }

    // Match a removed node only within its own replacement, at the same
    // structural position. A page-wide text search confuses repeated phrases.
    function replacement(el, records) {
      for (const {removedNodes,addedNodes} of records) {
        if (!addedNodes.length) continue;
        for (let i = 0; i < removedNodes.length; i++) {
          const old = removedNodes[i];
          if (!old.contains(el)) continue;
          const path = [];
          for (let node = el; node !== old; node = node.parentElement) path.push(node);
          let prev = old, next = addedNodes[i];
          while (next && prev.localName === next.localName && prev.id === next.id) {
            if (prev === el) return next;
            const child = path.pop();
            next = next.children[Array.prototype.indexOf.call(prev.children,child)];
            prev = child;
          }
          return;
        }
      }
    }

    // Check the site's scroll position before removing any copied lines.
    // Otherwise an explicit jump to the end can look like a bottom clamp.
    function detachedPosition() {
      if (!bookmark || bookmark.el.isConnected) return;
      const saved = bookmark;
      bookmark = null;
      if (document.hidden || document.URL !== saved.url || mode === "original") return;
      if (scrollY !== saved.y) {
        // Rebuilding from source can shorten the document below the old offset.
        const root = document.scrollingElement;
        if (!root || scrollY <= 0 || saved.y <= scrollY ||
            Math.abs(root.scrollHeight - root.clientHeight - scrollY) > 1) return;
      }
      return saved;
    }

    function restoreRebuild(records, saved) {
      if (!saved) return;
      const {el,top} = saved;
      const next = replacement(el,records);
      if (!next?.isConnected || next.closest(D.excluded) ||
          !el.textContent || next.textContent !== el.textContent) return;
      for (let parent = next; parent && parent !== document.body; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (["fixed","sticky"].includes(style.position) ||
            (parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(style.overflowY))) return;
      }
      // Compensate synchronously, once. The site or reader owns subsequent scrolls.
      const rect = next.getBoundingClientRect();
      if (rect.width && rect.height && rect.top !== top) scrollBy({top:rect.top - top,behavior:"instant"});
    }

    function update() {
      if (updateTimer || !active) return;
      updateTimer = setTimeout(() => {
        updateTimer = 0;
        const missing = [];
        for (const [code,group] of waiting) {
          if ([...group.entries].some(entry => entry.near)) missing.push({code,reason:group.reason});
        }
        notify({done, unchanged, missing, failed:failures.size, mode, interrupted,
          pending:!interrupted && (busy || queue.size > 0 || scans.size > 0)});
      }, 45);
    }

    function clear(entry) {
      queue.delete(entry);
      failures.delete(entry);
      if (entry.waiting) {
        const group = waiting.get(entry.waiting);
        group?.entries.delete(entry);
        if (group && !group.entries.size) waiting.delete(entry.waiting);
        entry.waiting = null;
      }
      unchanged -= entry.unchanged;
      entry.unchanged = 0;
      done -= entry.count;
      for (const unit of entry.units) D.clear(unit);
      entry.units = [];
      entry.observed = null;
      entry.next = 0;
      entry.count = 0;
      entry.revision++;
      entry.read = false;
    }

    function forget(el) {
      const entry = entries.get(el);
      if (!entry) return;
      clear(entry);
      observer.unobserve(el);
      if (entry.proxy) {
        const dependents = proxies.get(entry.proxy);
        dependents.delete(entry);
        if (!dependents.size) {
          proxies.delete(entry.proxy);
          proxyObserver.unobserve(entry.proxy);
        }
      }
      nearby.delete(entry);
      entries.delete(el);
    }

    function enqueue(entry) {
      if (!entry.read && entry.near) queue.add(entry);
    }

    function visibilityChanged(entry) {
      return entry.observed?.some(([node,shown]) => D.canSee(node, node === entry.el) !== shown);
    }

    function visibility(entry, record) {
      const {boundingClientRect:r, rootBounds:root} = record;
      // A shrinking ancestor can cut off a paragraph before transitionend.
      // Recheck it on exit only if it is still inside the prefetch bounds.
      const leavingInside = entry.near && !record.isIntersecting && root &&
        r.bottom > root.top && r.top < root.bottom && r.right > root.left && r.left < root.right;
      // Expanding the only inline child can grow a zero-height paragraph
      // without crossing an intersection threshold. Watch its visibility too.
      entry.near = record.isIntersecting && r.width > 0;
      if ((entry.near || leavingInside) && visibilityChanged(entry)) {
        sync();
        if (entries.get(entry.el) !== entry) return;
        clear(entry);
        mutations.takeRecords();
      }
      if (entry.near) { nearby.add(entry); enqueue(entry); }
      else { nearby.delete(entry); queue.delete(entry); }
      if (entry.waiting) update();
    }
    // display:contents has text but no box. Share one observation of the
    // nearest box, keeping the original text owner for edits and restoration.
    const proxies = new Map();
    let proxyObserver;
    const margin = {rootMargin:"360px 0px"};
    const observer = new IntersectionObserver(records => {
      for (const record of records) {
        const {target,boundingClientRect:r} = record;
        const entry = entries.get(target);
        if (!entry) continue;
        if (!r.width && !r.height && getComputedStyle(target).display === "contents") {
          let box = target.parentElement;
          while (box && getComputedStyle(box).display === "contents") box = box.parentElement;
          if (box) {
            observer.unobserve(target);
            proxyObserver ||= new IntersectionObserver(batches => {
              for (const batch of batches) {
                const group = proxies.get(batch.target);
                if (!group) continue;
                group.last = batch;
                for (const item of group) visibility(item,batch);
              }
              pump();
            },margin);
            if (!proxies.has(box)) {
              proxies.set(box,new Set());
              proxyObserver.observe(box);
            }
            const group = proxies.get(box);
            group.add(entry);
            entry.proxy = box;
            if (group.last) visibility(entry,group.last);
            continue;
          }
        }
        visibility(entry,record);
      }
      pump();
    }, margin);

    function track(el) {
      if (entries.has(el) || !inScope(el)) return;
      const entry = {el, count:0, unchanged:0, units:[], next:0, revision:0, read:false, near:false};
      entries.set(el, entry);
      observer.observe(el);
    }

    function scan(root) {
      if (!root || !inScope(root)) return;
      if (!scans.has(root)) scans.set(root, D.candidates(root, scope, selection));
      if (!scanTimer) scanTimer = setTimeout(walk, 0);
    }
    function walk() {
      scanTimer = 0;
      const deadline = performance.now() + 6;
      for (const [root, iterator] of scans) {
        if (root.isConnected) {
          while (true) {
            const step = iterator.next();
            if (step.done) break;
            if (step.value) track(step.value);
            if (performance.now() >= deadline) {
              scanTimer = setTimeout(walk, 0);
              return;
            }
          }
        }
        scans.delete(root);
      }
      update();
    }

    function invalidate(el) {
      const entry = entries.get(el);
      if (entry) {
        clear(entry);
        if (!inScope(el)) forget(el);
        else enqueue(entry);
      } else if (inScope(el)) {
        // A previously empty block just got its first text node.
        const iterator = D.candidates(el, scope, selection);
        if (iterator.next().value === el) track(el);
      }
    }

    // The observer stays on the document across body swaps. Mutations during
    // our synchronous writes are discarded only after processing the site's.
    const mutations = new MutationObserver(records => changed(records));
    const affectsVisibility = /^(?:display|visibility|opacity|content-visibility|clip(?:-path)?|overflow(?:-[xy])?|(?:max-|min-)?(?:width|height))$/i;
    function visibilityStyles(value) {
      return (value || "").split(";").filter(rule => affectsVisibility.test(rule.split(":",1)[0].trim())).join(";");
    }
    // A fading or sliding disclosure may still be invisible when its
    // class changes. Recheck at the end, with no polling during the effect.
    function transitioned(event) {
      if (event.target?.nodeType === 1 && affectsVisibility.test(event.propertyName)) {
        changed(mutations.takeRecords(),event.target);
      }
    }
    // Media queries can swap inline text without a DOM mutation or a
    // change in intersection. Recheck only nearby entries once resizing settles.
    let resizeTimer;
    function resized() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => changed(mutations.takeRecords(),document.documentElement), 100);
    }
    function changed(records, styleRoot) {
      if ((!records.length && !styleRoot) || !active) return;
      // Read copied markers before forgetting the disconnected source nodes.
      const saved = detachedPosition();
      D.recoverCopies(records);
      let reroot = false;
      const dirty = new Set(), changes = new Set(), styled = new Set();
      if (styleRoot) styled.add(styleRoot);
      for (const record of records) {
        // A router can change <html lang> and restore it in one task.
        // Reading only the final value misses the intermediate article.
        if (record.attributeName === "lang" && record.target === document.documentElement) {
          options.sourceChanged?.(record.oldValue ?? "");
        }
        // Don't retraverse a whole application for animations or styling.
        if (record.attributeName === "class") {
          const blocked = /(?:^|\s)(?:notranslate|sr-only|visually-hidden|CodeMirror|monaco-editor|ytp-caption-window-container|ytp-caption-segment|vjs-text-track-display|vjs-text-track-cue|plyr__captions?)(?:\s|$)/;
          if (blocked.test(record.oldValue || "") === blocked.test(record.target.getAttribute("class") || "")) {
            styled.add(record.target);
            continue;
          }
        }
        if (record.attributeName === "style") {
          if (visibilityStyles(record.oldValue) !== visibilityStyles(record.target.getAttribute("style"))) {
            styled.add(record.target);
          }
          continue;
        }
        const node = record.target.nodeType === 3 ? record.target.parentElement : record.target;
        if (!node || node.closest("[data-koe-reader],[data-koe-lookup]")) continue;
        const parent = node.closest(D.block);
        if (parent) {
          // Don't fight a framework that repeatedly strips foreign nodes.
          const stripped = record.type === "childList" && !record.addedNodes.length &&
            [...record.removedNodes].every(n => n.nodeType === 1 && n.hasAttribute("data-koe-line"));
          if (stripped && rewrites.has(parent)) {
            forget(parent);
            continue;
          }
          if (stripped) rewrites.set(parent,true);
          else rewrites.delete(parent);
          dirty.add(parent);
        }
        if (record.type === "attributes") {
          if (record.attributeName === "lang" || record.attributeName === "role") {
            // A recycled span may become (or cease to be) its own text unit.
            const prior = node.parentElement?.closest(D.block);
            if (prior) dirty.add(prior);
            if (entries.has(node) && !node.matches(D.block)) forget(node);
          }
          if (node.matches(D.block)) dirty.add(node);
          for (const el of node.querySelectorAll(D.block)) if (entries.has(el)) dirty.add(el);
          changes.add(node);
        }
        for (const removed of record.removedNodes) {
          if (removed.nodeType !== 1) continue;
          if (roots.some(root => removed.contains(root))) reroot = true;
          forget(removed);
          for (const el of removed.querySelectorAll(D.block)) forget(el);
        }
        for (const added of record.addedNodes) {
          if (added.nodeType !== 1) continue;
          if (added.localName === "body" || (scope === "article" &&
              !roots.some(root => root !== document.body && root.contains(added)) &&
              (added.matches("main,article,[role=main]") || added.querySelector("main,article,[role=main]")))) reroot = true;
          changes.add(added);
        }
      }
      // A CSS disclosure can affect an inline child, its block or an
      // ancestor. Only check nearby paragraphs, never rescan the whole tree
      // for style changes. Offscreen entries are checked on re-entry.
      if (styled.size) {
        const owners = new Set();
        for (const node of styled) owners.add(node.closest(D.block) || node);
        for (const entry of nearby) {
          if (!entry.observed || dirty.has(entry.el)) continue;
          let node = entry.el;
          while (node && !owners.has(node)) node = node.parentElement;
          if (node && visibilityChanged(entry)) dirty.add(entry.el);
        }
      }
      if (!reroot && !dirty.size && !changes.size) return;
      // Observe the departure even when a translation is in flight or the
      // tab is hidden and the worker cannot check the source yet.
      options.sourceChanged?.();
      if (reroot && document.body) {
        roots = D.roots(scope, selection);
        for (const el of entries.keys()) if (!inScope(el)) forget(el);
        roots.forEach(scan);
      }
      dirty.forEach(invalidate);
      restoreRebuild(records,saved);
      mutations.takeRecords();
      for (const el of changes) scan(el);

      update();
      pump();
    }
    const sync = () => changed(mutations.takeRecords());

    // A single worker shares the bounded per-session cache. Select a visible
    // paragraph before prefetching; a scroll can discard the whole old queue.
    function take() {
      for (const entry of queue) {
        const r = entry.el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) return entry;
      }
      return queue.values().next().value;
    }
    const paused = Symbol("paused");
    const reading = () => active && !interrupted && !document.hidden && mode !== "original" && !options.sourceChanged?.();
    async function pump() {
      if (busy || !reading()) return;
      busy = true;
      const previousCount = done;
      update();
      try {
        while (reading() && queue.size) {
          const entry = take();
          queue.delete(entry);
          const {el, revision} = entry;
          if (!inScope(el)) { forget(el); continue; }
          const current = () => active && revision === entry.revision && inScope(el);
          function check() {
            if (!current() || !entry.near || !reading()) throw paused;
          }
          entry.read = true;
          if (!entry.units.length) {
            entry.observed = [];
            entry.units = D.paragraphs(el, options, entry.observed);
          }
          let measuredFrame;
          for (; entry.next < entry.units.length; entry.next++) {
            const unit = entry.units[entry.next];
            try {
              const code = unit.from || from;
              let engine = translator;
              if (code !== from) {
                try { engine = await pool.acquire(code); }
                catch (error) {
                  if (!current()) break;
                  if (!waiting.has(code)) waiting.set(code,{reason:error.code,entries:new Set()});
                  entry.waiting = code;
                  waiting.get(code).entries.add(entry);
                  break;
                }
                sync();
                check();
              }
              const {display, values} = await translateParagraph(unit.runs, code, source => {
                check();
                return engine.translate(source);
              });
              sync();
              check();
              const same = values.every((value, i) => flat(value) === flat(display[i].text));
              if (same) { unchanged++; entry.unchanged++; continue; }
              unit.display = display;
              unit.values = values;
              // Prefetch can insert a whole line above the reader. Compensate
              // only for the shift left over after browser scroll anchoring.
              const render = () => D.show(unit, mode, to, correct);
              // Lines separated by <br> can finish in one frame. Don't force
              // layout after each write when no other block needs anchoring.
              const frame = document.timeline?.currentTime;
              const measure = frame == null || frame !== measuredFrame || pinned || nearby.size > 1;
              measuredFrame = frame;
              if (measure && el.getBoundingClientRect().top < 0) preservePosition(render, true);
              else render();
              mutations.takeRecords();
              done++;
              entry.count++;
            } catch (error) {
              if (!current()) break;
              if (error?.name === "AbortError" || error?.name === "InvalidStateError") interrupted = true;
              if (error === paused || interrupted) {
                // Keep completed paragraphs. Restart at this unit once the
                // page is visible or the reader reconnects the translator.
                entry.read = false;
                enqueue(entry);
                break;
              }
              failures.add(entry);
            }
            update();
          }
        }
      } finally {
        busy = false;
        if (active && done !== previousCount) rememberPosition();
        update();
      }
    }

    // Stick to the same paragraph across consecutive switches. A previously
    // clipped paragraph can move fully into view when translations disappear.
    let pinned, pinnedTop, scrollAt;
    function preservePosition(render, prefetch = false) {
      if (!entries.get(pinned)?.count || scrollY !== scrollAt) pinned = null;
      let anchor = pinned;
      if (!anchor) for (const entry of entries.values()) {
        if (!entry.near || (!prefetch && !entry.count)) continue;
        const rect = entry.el.getBoundingClientRect();
        if (startsInView(rect.top)) { anchor = entry.el; break; }
      }
      const measured = anchor?.getBoundingClientRect().top;
      // scrollBy rounds to a device pixel. Reuse the original target across
      // consecutive insertions instead of adding that rounding error each time.
      const top = pinned && Math.abs(measured - pinnedTop) < 1 ? pinnedTop : measured;
      render();
      if (anchor?.isConnected) {
        const delta = anchor.getBoundingClientRect().top - top;
        if (delta) scrollBy({top:delta, behavior:"instant"});
        pinned = anchor;
        pinnedTop = top;
        scrollAt = scrollY;
      }
    }

    function repaint(next, terms) {
      if (!active || !["dual","only","original"].includes(next) || (next === mode && !terms)) return;
      if (terms) correct = glossary(terms);
      sync();
      mode = next;
      preservePosition(() => {
        for (const entry of entries.values()) for (const unit of entry.units) D.show(unit, mode, to, correct);
      });
      rememberPosition();
      mutations.takeRecords();
      update();
      pump();
    }

    mutations.observe(document.documentElement, {subtree:true, childList:true, characterData:true,
      attributes:true, attributeOldValue:true, attributeFilter:["class","style","hidden","open","aria-hidden","translate","inert","contenteditable","lang","role","data-private"]});
    roots.forEach(scan);
    document.addEventListener("visibilitychange", pump);
    document.defaultView?.addEventListener("resize", resized);
    document.addEventListener("transitionend", transitioned);
    document.addEventListener("scrollend", rememberPosition);
    update();
    return {
      setMode:next => repaint(next),
      setTerms:terms => repaint(mode, terms),
      async prepareLanguage(code, progress) {
        sync();
        if (!active || !waiting.has(code)) return;
        await pool.confirm(code,progress);
        if (!active) return;
        sync();
        const group = waiting.get(code);
        waiting.delete(code);
        for (const entry of group?.entries || []) {
          entry.waiting = null;
          entry.read = false;
          enqueue(entry);
        }
        update();
        pump();
      },
      resume() {
        interrupted = false;
        update();
        pump();
      },
      retry() {
        sync();
        for (const entry of failures) invalidate(entry.el);
        mutations.takeRecords();
        pump();
      },
      stop() {
        active = false;
        const pending = mutations.takeRecords();
        const saved = detachedPosition();
        D.recoverCopies(pending);
        mutations.disconnect();
        observer.disconnect();
        proxyObserver?.disconnect();
        proxies.clear();
        pool?.dispose();
        waiting.clear();
        document.removeEventListener("visibilitychange", pump);
        document.defaultView?.removeEventListener("resize", resized);
        clearTimeout(resizeTimer);
        document.removeEventListener("transitionend", transitioned);
        document.removeEventListener("scrollend", rememberPosition);
        clearTimeout(updateTimer);
        clearTimeout(scanTimer);
        preservePosition(() => { for (const entry of entries.values()) clear(entry); });
        restoreRebuild(pending,saved);
        nearby.clear();
        entries.clear();
        scans.clear();
      }
    };
  }
  globalThis.KoePageSession = Object.freeze({start});
})();
