// Paragraph planning is independent of the DOM and the translation provider.
(() => {
  "use strict";
  const {languages, language} = typeof module !== "undefined" ? require("./core.js") : globalThis.KoeNativeCore;
  const nonLatin = new Set(Object.keys(languages).filter(tag => new Intl.Locale(tag).maximize().script !== "Latn"));

  const flat = value => value.replace(/\s+/gu, " ").trim();
  function readable(text, from, to) {
    if (!/\p{L}/u.test(text) || /^(?:https?:\/\/|www\.)\S+$/i.test(text)) return false;
    if (/^\S+\.(?:[cm]?[jt]sx?|css|html?|json|md|yml|yaml|xml|svg|toml|py|rs|sh|zip|pdf|png|jpe?g)$/i.test(text)) return false;
    // A document's language often describes the UI, not every post or quotation.
    const script = text.match(/\p{L}/gu);
    const majority = pattern => script.filter(c => pattern.test(c)).length > script.length * .7;
    // Short Japanese labels such as 受付終了 can consist entirely of Han.
    if (to.startsWith("zh") && from !== "ja" && !from.startsWith("zh") &&
        majority(/\p{Script=Han}/u) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return false;
    if (to === "ja" && /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return false;
    if (to === "ko" && majority(/\p{Script=Hangul}/u)) return false;
    if (to === "ar" && majority(/\p{Script=Arabic}/u)) return false;
    if (to === "he" && majority(/\p{Script=Hebrew}/u)) return false;
    if (to === "en" && nonLatin.has(from) && majority(/\p{Script=Latin}/u)) return false;
    return true;
  }

  // Preserve sentence boundaries where possible. Never truncate or break a surrogate pair.
  function split(text, locale, limit = 1200) {
    if (text.length <= limit) return [text];
    const pieces = [];
    let next = "";
    const sentences = new Intl.Segmenter(locale, {granularity:"sentence"}).segment(text);
    for (const {segment} of sentences) {
      if (next && next.length + segment.length > limit) { pieces.push(next); next = ""; }
      for (const ch of segment) {
        if (next.length + ch.length > limit) {
          const space = next.lastIndexOf(" ");
          const end = space > limit * .6 ? space + 1 : next.length;
          pieces.push(next.slice(0, end));
          next = next.slice(end);
        }
        next += ch;
      }
    }
    if (next) pieces.push(next);
    return pieces;
  }

  function checked(source, value) {
    const translated = value.trim();
    // Rare local-model failure on short names: one word loops for the
    // entire output. Retain the name rather than displaying fabricated text.
    const repeated = /^([\p{L}\p{N}]{1,16})(?:[，、,\s]*\1){3,}[。.!]?$/u;
    if (/\p{L}/u.test(source) && !/[\p{L}\p{N}]/u.test(translated)) return source;
    if (translated.length >= 2 * source.length && repeated.test(translated) && !repeated.test(source)) return source;
    return translated;
  }

  async function translateText(text, from, request) {
    let output = "";
    for (const piece of split(text, from)) {
      const source = flat(piece);
      if (!source) { output += piece; continue; }
      const response = await request(source);
      if (!response?.trim()) throw new Error("empty translation");
      output += piece.match(/^\s*/)[0] + checked(source, response) + piece.match(/\s*$/)[0];
    }
    return output;
  }

  // A run is prose, a link label, or a literal (e.g. inline code). Keep prose
  // across formatting spans together. Only hard boundaries need alignment.
  async function translateRuns(runs, from, request, requireAlignment = false) {
    if (runs.length === 1) return [await translateText(runs[0].text, from, request)];
    const input = runs.filter(r => !r.literal).map(r => r.text).join("");
    const parts = [""], slots = [null];
    const separate = () => { parts.push(""); slots.push(null); };
    for (const [i, run] of runs.entries()) {
      if (run.literal) { separate(); continue; }
      if (slots.at(-1) !== null) separate();
      parts[parts.length - 1] = run.text;
      slots[slots.length - 1] = i;
    }
    // Don't treat references already in a paper as alignment marks.
    if (!/\[\s*\d+\s*\]/.test(input) && parts.length <= 48 && input.length < 1100) {
      const marked = parts.map((part, i) => (i ? "[" + i + "]" : "") + part).join("");
      const answer = await request(flat(marked));
      const marks = answer.match(/\[\s*\d+\s*\]/g) || [];
      const values = answer.split(/\[\s*\d+\s*\]/g);
      if (values.length === parts.length && marks.every((m, i) => m.replace(/\s+/g, "") === "[" + (i + 1) + "]") &&
          parts.every((part, i) => Boolean(flat(part)) === Boolean(flat(values[i])))) {
        const result = runs.map(run => run.text);
        slots.forEach((slot, i) => { if (slot !== null) result[slot] = checked(parts[i].trim(), values[i]); });
        // A spaced marker can also accompany moved words. Keep the previous
        // fallback if checking any aligned fragment restored its source.
        if (!marks.some(m => /\s/.test(m)) ||
            slots.every((slot, i) => slot === null || result[slot] === values[i].trim())) return result;
      }
    }
    if (requireAlignment) return null;
    // The remaining boundaries are literals that cannot go through the model.
    const result = [];
    for (const run of runs) {
      result.push(run.literal || !/\p{L}/u.test(run.text) ? run.text :
        await translateText(run.text.trim(), from, request));
    }
    return result;
  }

  async function translateParagraph(runs, from, request) {
    const links = runs.some(run => run.anchor && !run.literal);
    const aligned = await translateRuns(runs, from, request, links);
    if (aligned) return {display:runs, values:aligned};
    // If link boundaries were lost, keep the original clickable paragraph.
    // Regroup prose before retrying so a word like "of" isn't translated alone.
    const display = [];
    for (const run of runs) {
      const previous = display.at(-1);
      if (run.literal) display.push(run);
      else if (previous && !previous.literal) previous.text += run.text;
      else display.push({text:run.text});
    }
    return {display, values:await translateRuns(display, from, request)};
  }

  // Match original output once. A replacement must never feed another rule.
  function glossary(terms) {
    if (!terms.size) return text => text;
    const words = [...terms.keys()].sort((a,b) => b.length - a.length);
    const pattern = new RegExp(words.map(w => w.replace(/[.*+?^{}()|[\]\\$]/g, "\\$&")).join("|"), "gu");
    return text => text.replace(pattern, word => terms.get(word));
  }

  const api = {languages, language, flat, readable, split, translateRuns, translateParagraph, glossary};
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.KoeReader = Object.freeze(api);
})();
