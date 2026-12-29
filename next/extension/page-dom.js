// No HTML parsing, cloning, or replacing site elements. A bilingual line belongs
// to Koe. In translation-only mode we borrow Text.data and undo only our writes.
(() => {
  "use strict";
  const {flat, readable, language} = globalThis.KoeReader;
  const controls = "button,label,[role=button],[role=menu],[role=toolbar],[role=menuitem],[role=tab]";
  const links = ":is(nav,aside,header,footer,[role=navigation],[role=menu],[role=toolbar],[role=tablist]) a";
  const block = [
    "p,h1,h2,h3,h4,h5,h6,li,dt,dd,blockquote,figcaption,caption,td,th,summary,div,section,article,main,address,header,footer,nav,aside,body,[role=heading],[role=paragraph]",
    "details,figure", controls, links, ":is(header,nav,[role=banner],[role=navigation]) > :is(strong,span)",
    ":is(span,a,strong,b,em,i,small,bdi,time,q,cite)[lang]"
  ].join(",");
  const editable = [
    "input,textarea,select,option,form,[contenteditable]:not([contenteditable=false i])",
    "[role=textbox],[role=searchbox],[role=combobox],[role=spinbutton],.CodeMirror,.monaco-editor,[data-private]"
  ].join(",");
  const excluded = [
    editable,
    // Only the first summary is exposed while closed. A display:contents
    // child can otherwise borrow the visible details box, even when nested.
    "details:not([open]) > :not(summary:first-of-type)",
    "script,style,template,noscript,svg,math,canvas,iframe,object,embed,audio,video",
    "pre,code,kbd,samp,var",
    "[hidden],[inert],[aria-hidden=true i],[translate=no i],.notranslate,.sr-only,.visually-hidden",
    ".katex,mjx-container,.material-icons,.material-symbols-outlined",
    "#movie_player,.ytp-caption-window-container,.ytp-caption-segment,.vjs-text-track-display,.vjs-text-track-cue,.plyr__captions,.plyr__caption",
    "[data-koe-reader],[data-koe-lookup],[data-koe-line]"
  ].join(",");
  const navigation = "nav,aside,footer,[role=navigation],[role=contentinfo],[role=banner],body>header";
  const rejectFor = scope => scope === "page" ? excluded :
    [excluded,controls,scope === "article" ? navigation : ""].filter(Boolean).join(",");
  // IntersectionObserver also reports edge contact. A paragraph can have
  // a full layout box and still be entirely behind a collapsed ancestor.
  // Check the clip, not the window: prefetch and offscreen lines still work.
  function insideClip(el) {
    const clips = overflow => overflow === "hidden" || overflow === "clip";
    let box;
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const css = getComputedStyle(parent);
      if (css.overflow === "visible" || css.display === "contents" || css.display === "inline") continue;
      if ((css.overflowY !== "visible" && !parent.clientHeight) ||
          (css.overflowX !== "visible" && !parent.clientWidth)) return false;
      // A scrolled-away line still belongs to a usable scroll container.
      if (!clips(css.overflowX) && !clips(css.overflowY)) continue;
      box ||= el.getBoundingClientRect();
      const clip = parent.getBoundingClientRect();
      if (clips(css.overflowY) && box.height && (box.top >= clip.bottom || box.bottom <= clip.top)) return false;
      if (clips(css.overflowX) && box.width && (box.left >= clip.right || box.right <= clip.left)) return false;
    }
    return true;
  }
  function canSee(el, paragraph = false) {
    const visible = el.checkVisibility({opacityProperty:true, visibilityProperty:true, contentVisibilityAuto:true});
    const css = getComputedStyle(el);
    // A boxless paragraph borrows its parent's intersection, not permission
    // to read through a hidden parent.
    if (!visible) return css.display === "contents" && css.visibility === "visible" &&
      !!el.parentElement && canSee(el.parentElement, paragraph);
    // Many design systems put accessible labels in a one-pixel clipped box.
    const clipped = css.clip !== "auto" || css.clipPath !== "none";
    if ((clipped || css.overflowX !== "visible") && el.offsetWidth <= 1) return false;
    if ((clipped || css.overflowY !== "visible") && el.offsetHeight <= 1) return false;
    return !paragraph || insideClip(el);
  }
  const isBlock = el => el.matches(block);
  const isInline = el => !isBlock(el) && !el.matches("ol,ul,dl,table,hr,br,fieldset");

  // A range can intersect a Text node at offset 0 or length without
  // selecting a single character of that paragraph.
  function selectsText(range, node) {
    if (range.collapsed || !range.intersectsNode(node)) return false;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.data.length;
    return !!node.data.slice(start, end).trim();
  }

  // Reopening the reader removes bilingual lines and restores Text.data.
  // Pin the range to source nodes before either operation collapses it.
  const sources = new WeakMap();
  function anchorSelection(range) {
    function source(node, index) {
      const line = (node.nodeType === 1 ? node : node.parentElement)?.closest("[data-koe-line]");
      const unit = sources.get(line);
      if (!unit) return node.nodeType === 3 ? {node, included:selectsText(range,node)} : null;
      // A translated line can contain several text nodes around literal code.
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (selectsText(range,text)) return {node:unit.runs.flatMap(run => run.nodes).at(index)?.node, included:true};
      }
    }
    const start = source(range.startContainer, 0), end = source(range.endContainer, -1);
    if (start?.node?.isConnected) {
      if (start.included) range.setStartBefore(start.node);
      else range.setStartAfter(start.node);
    }
    if (end?.node?.isConnected) {
      if (end.included) range.setEndAfter(end.node);
      else range.setEndBefore(end.node);
    }
  }

  function roots(scope, selection) {
    if (scope === "selection") {
      if (!selection || selection.collapsed) return [];
      const node = selection.commonAncestorContainer;
      const parent = node.nodeType === 1 ? node : node.parentElement;
      const root = parent?.closest(block);
      return root && document.body.contains(root) ? [root] : [];
    }
    if (scope !== "article") return [document.body];
    const primary = [];
    for (const el of document.querySelectorAll("main,[role=main],article")) {
      if (!el.closest(rejectFor(scope)) && !primary.at(-1)?.contains(el) && canSee(el)) primary.push(el);
    }
    if (!primary.length) return [document.body];
    return primary.map(el => {
      // A single long article with the page heading (e.g. a README) can sit
      // below a file list in the same main. Don't narrow feeds or discussions.
      if (el.localName === "article") return el;
      const articles = el.querySelectorAll("article");
      const article = articles[0];
      return articles.length === 1 && article.contains(el.querySelector("h1")) &&
        article.querySelectorAll("p").length >= 3 && !article.closest(excluded + "," + navigation) &&
        canSee(article) ? article : el;
    });
  }

  function hasInline(el) {
    for (const node of el.childNodes) {
      if (node.nodeType === 3 && node.data.trim()) return true;
      if (node.nodeType === 1 && isInline(node) && !node.matches(excluded)) return true;
    }
    return false;
  }

  // Traverse lazily. A large thread must not delay the first screen.
  function* candidates(root, scope, selection) {
    const reject = rejectFor(scope);
    if (!root?.isConnected || root.closest(reject) || (selection && !selection.intersectsNode(root))) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, node =>
      node.matches(reject) || (selection && !selection.intersectsNode(node))
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
    for (let el = root; el; el = walker.nextNode()) {
      yield isBlock(el) && hasInline(el) ? el : null;
    }
  }

  function paragraphs(el, {from, to, selection, scope, manualSource}, observed) {
    // An inline continuation can appear without changing its paragraph's
    // intersection or text. Remember the visibility checks we already make.
    function visible(node) {
      const shown = canSee(node, node === el);
      observed?.push([node,shown]);
      return shown;
    }
    if (!el.isConnected || el.closest(rejectFor(scope)) || !visible(el)) return [];
    // The summary is a separate block. Direct text belongs to the open body.
    if (el.localName === "details" && !el.open) return [];
    // A manual source corrects the page default, including one set on body.
    // Keep closer language boundaries such as a quote already in the target.
    const languageOwner = el.closest("[lang]:not(html)");
    const declared = manualSource && languageOwner === document.body ? "" : languageOwner?.lang?.trim();
    const tag = language(declared);
    if (tag === to) return [];
    // Follow local language changes in articles, but keep a source override
    // that differs from the document language. Selections keep their pair.
    if (declared && (scope === "page" ||
        (scope === "article" && language(document.documentElement.lang) === from))) {
      // Never feed an explicitly unsupported language to an unrelated model.
      if (!tag) return [];
      from = tag;
    }
    const result = [];
    let runs = [], end = null;
    function flush() {
      // Keep an already-localized link label when its neighbours need translating.
      for (const run of runs) {
        if (run.anchor && /\p{L}/u.test(run.text) && !readable(flat(run.text), from, to)) {
          run.literal = true;
          run.tag = "span";
        }
      }
      const prose = flat(runs.filter(r => !r.literal).map(r => r.text).join(" "));
      if (end && prose && readable(prose, from, to) &&
          (!selection || runs.some(run => run.nodes.some(n => selectsText(selection,n.node))))) {
        result.push({runs, end, from});
      }
      runs = [];
      end = null;
    }
    function visit(node, anchor = null) {
      if (node.nodeType === 3) {
        const previous = runs.at(-1);
        if (previous && !previous.literal && previous.anchor === anchor) {
          previous.nodes.push({node, original:node.data});
          previous.text += node.data;
        } else if (node.data.trim()) {
          runs.push({nodes:[{node, original:node.data}], text:node.data, anchor});
        } else if (previous) {
          previous.text += node.data;
        }
        return;
      }
      if (node.nodeType !== 1) return;
      if (!isInline(node)) { flush(); return; }
      const preserve = node.matches("code,kbd,samp,var,sup.reference,sup:has(a[href^='#'])");
      const brand = node.matches("span[translate=no i],span.notranslate") && !node.children.length;
      if ((preserve || brand) && !node.matches("[hidden],[inert],[aria-hidden=true i],[contenteditable],.sr-only,.visually-hidden") && visible(node)) {
        const text = node.innerText;
        const tag = brand ? "span" : node.localName === "sup" ? "sup" : "code";
        if (text) runs.push({text, literal:true, tag, nodes:[]});
        return;
      }
      if (node.matches(excluded) || !visible(node)) return;
      visitChildren(node, node.localName === "a" ? node : anchor);
    }
    function visitChildren(parent, anchor = null) {
      for (const child of parent.childNodes) {
        if (child.nodeType === 1 && child.hasAttribute("data-koe-line")) continue;
        visit(child, anchor);
        // A nested language boundary can flush before its wrapper returns.
        if (runs.length) end = child;
      }
    }
    visitChildren(el);
    flush();
    return result;
  }

  // A site can copy the rendered article when appending a paragraph. A copied
  // line has no WeakMap entry. For translation-only text, leave an opaque end
  // marker so a copy can be undone without storing source text in attributes.
  const owner = "koe-" + crypto.getRandomValues(new Uint32Array(2)).join("-");
  const markedLine = 'span[data-koe-line="' + owner + '"]';
  const writes = new Map();
  let serial = 0;

  function recoverCopies(records) {
    // A reader may paste the translated paragraph into an editor on this page.
    const isCopy = line => !sources.has(line) && !line.parentElement?.closest(editable);
    function recoverMarker(marker) {
      const item = writes.get(marker.data);
      if (!item || marker === item.marker || marker.parentElement?.closest(editable)) return;
      const text = marker.previousSibling;
      if (marker.parentElement?.localName === item.parentTag) {
        if (text?.nodeType === 3 && text.data === item.applied) text.data = item.original;
        // Empty Text nodes disappear in an HTML round trip.
        else if (item.applied === "" && text?.nodeType !== 3) marker.before(item.original);
      }
      marker.remove();
    }
    for (const record of records) for (const node of record.addedNodes) {
      if (!node.isConnected) continue;
      if (node.nodeType === 8) { recoverMarker(node); continue; }
      if (node.nodeType !== 1) continue;
      if (node.matches(markedLine) && isCopy(node)) { node.remove(); continue; }
      for (const line of node.querySelectorAll(markedLine)) if (isCopy(line)) line.remove();
      if (!writes.size) continue;
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_COMMENT);
      for (let marker = walker.nextNode(); marker;) {
        const next = walker.nextNode();
        recoverMarker(marker);
        marker = next;
      }
    }
  }

  function clear(unit) {
    unit.line?.remove();
    unit.line = null;
    for (const run of unit.runs) for (const item of run.nodes) {
      if (item.applied !== undefined && item.node.data === item.applied) item.node.data = item.original;
      if (item.marker) {
        writes.delete(item.key);
        item.marker.remove();
        delete item.marker;
      }
      delete item.applied;
    }
  }

  // English spaces around a link don't belong between Chinese characters or
  // before a full-width comma. Keep spacing at Latin and inline code boundaries.
  function tight(left, right, to) {
    if (!left || !right || !(to.startsWith("zh") || to === "ja")) return false;
    return /^[，。、：；！？）》」』】]/u.test(right) ||
      (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}（《「『【]$/u.test(left) &&
       /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(right));
  }

  function show(unit, mode, to, correct) {
    clear(unit);
    if (mode === "original" || !unit.values || !unit.end.isConnected) return;
    const runs = unit.display;
    const values = unit.values.map((text,i) => (runs[i].literal ? text : correct(text)).trim());
    if (mode === "only" && runs === unit.runs) {
      for (const [i, run] of runs.entries()) {
        if (run.literal) continue;
        const text = run.nodes.map(n => n.original).join("");
        const prefix = tight(values[i-1], values[i], to) ? "" : text.match(/^\s*/)[0];
        const suffix = tight(values[i], values[i+1], to) ? "" : text.match(/\s*$/)[0];
        const value = prefix + values[i] + suffix;
        // If the first word was emphasized, don't turn the entire translation bold.
        const dest = run.nodes.find(n => n.node.parentElement === (run.anchor || unit.end.parentElement) &&
          n.original.trim()) || run.nodes[0];
        for (const item of run.nodes) {
          item.applied = item === dest ? value : "";
          if (item.node.data === item.applied) continue;
          item.key = owner + "-" + (++serial);
          item.parentTag = item.node.parentElement.localName;
          item.marker = document.createComment(item.key);
          item.node.after(item.marker);
          writes.set(item.key,item);
          item.node.data = item.applied;
        }
      }
      return;
    }
    const line = document.createElement("span");
    if (mode === "only") {
      line.title = /^zh/i.test(navigator.language) ? "为保留可点击的原文链接，这一段显示双语。" :
        "This paragraph keeps the original links because the translation could not align them.";
    }
    line.dataset.koeLine = owner;
    line.lang = to;
    line.dir = "auto";
    line.translate = false;
    line.style.cssText = "display:block!important;margin-block:.35em .1em;padding-inline-start:min(.7em,12px);border-inline-start:2px solid #9b7bdaaa;color:inherit;line-height:1.55;overflow-wrap:anywhere;white-space:normal;text-indent:0;font-size:.96em;letter-spacing:normal;text-transform:none";
    if (unit.end.parentElement.matches(controls + "," + links)) {
      // Keep the original hit target and accessible name of small controls.
      line.style.cssText += ";pointer-events:none;margin:0;padding:0;border:0;line-height:1.3;font-size:.88em";
      line.setAttribute("aria-hidden","true");
    }
    if (unit.end.parentElement.matches("h1,h2,h3,[role=heading]")) {
      line.style.fontSize = ".78em";
      line.style.lineHeight = "1.4";
    }
    for (const [i, run] of runs.entries()) {
      if (i && !tight(values[i-1],values[i],to) &&
          (/\s$/.test(runs[i-1].text) || /^\s/.test(run.text))) line.append(" ");
      if (run.literal) {
        const literal = document.createElement(run.tag);
        literal.textContent = values[i];
        if (run.tag === "code" && values[i].length <= 14) literal.style.whiteSpace = "nowrap";
        line.append(literal);
      } else line.append(values[i]);
    }
    // Keep the site's closing quote with its text. Earlier segments must
    // stay in place when more source content follows inside the quote.
    let anchor = unit.end;
    if (anchor.parentElement.localName === "q" && !anchor.nextSibling) anchor = anchor.parentElement;
    // Keep a quoted link intact. Its surrounding text may finish translating
    // before the quote, so order the lines by their original text nodes.
    // Stop at the paragraph boundary, even inside a linked card.
    let link = anchor.localName === "a" ? anchor : anchor.parentElement;
    while (link && link.localName !== "a" && (link.localName === "cite" || isInline(link))) link = link.parentElement;
    if (link?.localName === "a" && link.querySelector("q[lang],cite[lang]")) {
      const firstText = part => part.runs.find(run => run.nodes.length).nodes[0].node;
      anchor = link;
      for (let next = link.nextSibling; next; next = next.nextSibling) {
        const prior = sources.get(next);
        if (!prior || !link.contains(prior.end) ||
            !(firstText(prior).compareDocumentPosition(firstText(unit)) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
        anchor = next;
      }
    }
    anchor.after(line);
    unit.line = line;
    sources.set(line,unit);
  }

  globalThis.KoePageDOM = Object.freeze({block, excluded, roots, candidates, paragraphs, canSee, clear, show, anchorSelection, recoverCopies});
})();
