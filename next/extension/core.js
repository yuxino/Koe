/* Original prototype; no code copied from competing extensions. */
(() => {
  "use strict";
  function language(tag) {
    try { return Intl.getCanonicalLocales(tag || "")[0] || ""; } catch { return ""; }
  }
  function isCaption(track) {
    return track && ["subtitles", "captions"].includes(track.kind);
  }
  function trackLabel(track) {
    return [track.label, track.language].filter(Boolean).join(" · ") || "Unnamed subtitle";
  }
  function chooseVideo(videos) {
    const candidates = [...videos].map(video => {
      const r = video.getBoundingClientRect();
      return {video, size: Math.max(0, r.width) * Math.max(0, r.height)};
    }).filter(item => item.size > 0 && [...item.video.textTracks].some(isCaption));
    return candidates.sort((a,b) => Number(a.video.paused) - Number(b.video.paused) || b.size-a.size)[0]?.video || null;
  }
  function youtubeAdapter(doc, hostname) {
    // Only visible, already-rendered captions. No private player API, fetch,
    // cookies, signatures, media requests, or access to hidden content.
    if (hostname !== "www.youtube.com" && hostname !== "youtube.com") return null;
    const player=doc.querySelector("#movie_player");
    const video=player?.querySelector("video");
    if (!video) return null;
    function problem() {
      if (player.classList?.contains("ad-showing") || player.classList?.contains("ad-interrupting")) return "ad";
      const cc=player.querySelector(".ytp-subtitles-button");
      if (!cc && ![...player.querySelectorAll(".ytp-caption-segment")].some(visible)) return "missing";
      if (cc?.disabled || cc?.getAttribute?.("aria-disabled")==="true") return "missing";
      if (cc?.getAttribute?.("aria-pressed")==="false") return "off";
      return null;
    }
    function visible(node) {
      const r=node.getBoundingClientRect();
      return r.width>0 && r.height>0 &&
        node.checkVisibility?.({opacityProperty:true,visibilityProperty:true})!==false &&
        node.ownerDocument.defaultView.getComputedStyle(node).visibility!=="hidden";
    }
    const segments=()=>problem()?[]:[...player.querySelectorAll(".ytp-caption-segment")].filter(visible);
    const text=()=>segments().map(node=>node.textContent.trim()).filter(Boolean).join(" ");
    const track={
      kind:"captions",label:"YouTube visible CC",language:"",mode:"showing",
      get activeCues(){
        const sentence=text();
        return sentence ? [{text:sentence,getCueAsHTML:()=>({textContent:sentence})}] : [];
      },
      addEventListener(){},removeEventListener(){}
    };
    return {video,track,problem,captionTop:()=> {
      const nodes=segments();
      return nodes.length?Math.min(...nodes.map(node=>node.getBoundingClientRect().top)):null;
    }};
  }
  function cueText(track) {
    const cues=track?.activeCues;
    if (!cues) return "";
    return [...cues].map(cue => {
      try {
        // Text nodes only. WebVTT markup is not inserted into the page.
        return cue.getCueAsHTML().textContent || "";
      } catch { return String(cue.text || ""); }
    }).filter(Boolean).join("\n").trim();
  }
  function setMode(track, mode) {
    if (!track) return () => {};
    const original = track.mode;
    track.mode = mode;
    return () => { if (track.mode === mode) track.mode = original; };
  }
  const setHidden=track=>setMode(track,"hidden");
  function createLocalTranslator(api, maxEntries=128) {
    let engine = null, preparing=null, epoch=0, cache=new Map(), pending=new Map();
    function dispose() {
      epoch++; preparing?.abort(); preparing=null; engine?.destroy?.(); engine=null; cache.clear(); pending.clear();
    }
    const failure=(code,message)=>Object.assign(new Error(message),{code});
    function pairFor(from,to) {
      const sourceLanguage=language(from), targetLanguage=language(to);
      if (!sourceLanguage || !targetLanguage) throw failure("invalid","Choose two valid languages");
      if (sourceLanguage === targetLanguage) throw failure("same","Choose different languages");
      if (!api?.availability || !api?.create) throw failure("unsupported","Local translation is not supported in this browser");
      return {sourceLanguage,targetLanguage};
    }
    function checked(state) {
      if (!["available","downloadable","downloading"].includes(state)) {
        throw failure("unavailable","This language pair or local model is unavailable");
      }
      return state;
    }
    return {
      dispose,
      async check(from,to) {
        const pair=pairFor(from,to);
        let state;
        try { state=await api.availability(pair); }
        catch { throw failure("check","Could not check language packs"); }
        return checked(state);
      },
      async prepare(from, to, onProgress=()=>{}, allowDownload=true) {
        dispose();
        const current=epoch;
        const pair=pairFor(from,to);
        let state;
        try { state=await api.availability(pair); }
        catch { if (current!==epoch) return false; throw failure("check","Could not check language packs"); }
        if (current !== epoch) return false;
        checked(state);
        if (state!=="available" && !allowDownload) throw failure("confirm","Confirm the language pack download");
        const controller=new AbortController();
        preparing=controller;
        try {
          const next=await api.create({...pair, signal:controller.signal, monitor(monitor) {
            monitor.addEventListener("downloadprogress", e => {
              if (current===epoch && preparing===controller && !controller.signal.aborted) onProgress(e.loaded);
            });
          }});
          if (current !== epoch) { next.destroy?.(); return false; }
          engine=next; return true;
        } catch (error) {
          if (current!==epoch || controller.signal.aborted) return false;
          if (error.name==="NotAllowedError") throw failure("activation","Click to start translation again");
          throw failure(state==="available"?"start":"download","Could not prepare local translation");
        } finally {
          if (preparing===controller) preparing=null;
        }
      },
      async translate(text) {
        if (!engine || !text) return "";
        if (cache.has(text)) {
          const value=cache.get(text); cache.delete(text); cache.set(text,value); return value;
        }
        if (pending.has(text)) return pending.get(text);
        const current=epoch;
        // Never enqueue a long backlog while the video advances.
        if (pending.size >= 1) return "";
        const activeEngine=engine;
        const job=Promise.resolve().then(async()=>{
          try {
            const result=await activeEngine.translate(text);
            if (current !== epoch || typeof result !== "string" || !result.trim()) return "";
            cache.set(text, result);
            while (cache.size > maxEntries) cache.delete(cache.keys().next().value);
            return result;
          } finally { if (current === epoch) pending.delete(text); }
        });
        pending.set(text,job); return job;
      }
    };
  }
  // Versioned global shared only within the extension's isolated world.
  const api={language,isCaption,trackLabel,chooseVideo,youtubeAdapter,cueText,setHidden,setMode,createLocalTranslator};
  globalThis.KoeNativeCore=Object.freeze(api);
  if (typeof module !== "undefined") module.exports=api;
})();
