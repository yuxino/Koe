// Popup only. Azure Translator Text v3, single-service Global resource.
// https://learn.microsoft.com/en-us/azure/ai-services/translator/text-translation/reference/authentication
// https://learn.microsoft.com/en-us/azure/ai-services/translator/text-translation/reference/v3/translate
(() => {
  "use strict";

  // Azure's cloud text column, limited to distinct labels in both Koe locales.
  // https://learn.microsoft.com/en-us/azure/ai-services/Translator/language-support
  // "no" selects Bokmål. Unqualified "pt" is Brazilian Portuguese.
  const shared = [
    "af am ar as az ba bg bho bn bo brx bs ca cs cy da de doi dsb dv el en es et eu",
    "fa fi fil fj fo fr ga gl gu ha he hi hr hsb ht hu hy id ig ikt is it iu iu-Latn",
    "ja ka kk km kn ko ks ky ln lo lt lv mai mg mi mk ml mn-Cyrl mn-Mong mni mr ms",
    "mt my ne nl nso or pa pl ps pt ro ru rw sd si sk sl sm sn so sq sr-Cyrl sr-Latn",
    "st sv sw ta te th ti tk tlh-Latn tn to tr tt ty ug uk ur uz vi xh yo yue zh-Hant zu"
  ].join(" ").split(" ");
  const languages = Object.freeze({
    ...Object.fromEntries(shared.map(code => [code, code])),
    zh:"zh-Hans", no:"nb", "fr-CA":"fr-ca", "pt-PT":"pt-pt",
    "fa-AF":"prs", lg:"lug", ny:"nya", rn:"run", kok:"gom",
    // Azure distinguishes Central Kurdish (ku) from Northern Kurdish (kmr).
    ckb:"ku", "ku-Latn":"kmr"
  });
  const supported = code => typeof code === "string" && Object.hasOwn(languages, code);
  const failure = code => Object.assign(new Error(), {code});

  // Do not retry a potentially billable request or expose a provider error body.
  function statusCode(status) {
    switch (status) {
      case 401: return "key";
      case 403: return "forbidden"; // May also indicate an exhausted free quota.
      case 408: return "timeout";
      case 413: return "length";
      case 429: return "rate";
      default: return "service";
    }
  }

  async function translate(options, request = fetch) {
    const {key, text, from, to, signal} = options ?? {};
    // Local plausibility and header safety only. Azure checks actual validity.
    if (typeof key !== "string" || key.length < 32 || key.length > 128 ||
        !/^[A-Za-z0-9_+\/-]+={0,2}$/.test(key)) throw failure("key");
    if (!supported(from) || !supported(to) || from === to) throw failure("language");
    if (typeof text !== "string") throw failure("text");
    // Koe's selection limit counts Unicode code points. Never split, normalize
    // or trim a previewed selection before sending it.
    if (text.length > 4000 || Array.from(text).length > 2000) throw failure("length");
    if (!text.trim() || /[\u0000\ud800-\udfff]/u.test(text) || text.includes(key)) throw failure("text");
    if (signal?.aborted) throw failure("aborted");

    const url = "https://api.cognitive.microsofttranslator.com/translate?api-version=3.0" +
      "&from=" + languages[from] + "&to=" + languages[to] + "&textType=plain";
    const timeout = AbortSignal.timeout(20000);
    function checkCancelled() {
      if (signal?.aborted) throw failure("aborted");
      if (timeout.aborted) throw failure("timeout");
    }
    let response;
    try {
      response = await request(url, {
        method:"POST", credentials:"omit", redirect:"error", referrerPolicy:"no-referrer",
        cache:"no-store", signal:signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers:{"Content-Type":"application/json; charset=utf-8", "Ocp-Apim-Subscription-Key":key},
        body:JSON.stringify([{Text:text}])
      });
    } catch {
      checkCancelled();
      throw failure("network");
    }
    checkCancelled();
    if (!response || response.redirected) throw failure("response");
    if (response.status !== 200) throw failure(statusCode(response.status));
    let data;
    try {
      data = await response.json();
    } catch {
      checkCancelled();
      throw failure("response");
    }
    checkCancelled();
    const translations = Array.isArray(data) && data.length === 1 && data[0]?.translations;
    const result = Array.isArray(translations) && translations.length === 1 && translations[0]?.text;
    if (typeof result !== "string" || !result.trim() || result.includes(key)) throw failure("response");
    return result;
  }

  globalThis.KoeAzure = Object.freeze({translate, languages});
})();
