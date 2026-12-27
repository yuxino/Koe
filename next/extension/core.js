/* Original prototype; no code copied from competing extensions. */
(() => {
  "use strict";
  // https://developer.chrome.com/docs/ai/translator-api#supported_languages
  // Always check the selected pair on this device before starting.
  const languages=Object.freeze({
    en:"English", zh:"简体中文", "zh-Hant":"繁體中文", ja:"日本語", ko:"한국어",
    fr:"Français", de:"Deutsch", es:"Español", it:"Italiano", pt:"Português",
    nl:"Nederlands", ru:"Русский", uk:"Українська", pl:"Polski", tr:"Türkçe",
    ar:"العربية", hi:"हिन्दी", id:"Bahasa Indonesia", th:"ไทย", vi:"Tiếng Việt",
    bg:"Български", bn:"বাংলা", cs:"Čeština", da:"Dansk", el:"Ελληνικά",
    fi:"Suomi", he:"עברית", hr:"Hrvatski", hu:"Magyar", kn:"ಕನ್ನಡ",
    lt:"Lietuvių", mr:"मराठी", no:"Norsk", ro:"Română", sk:"Slovenčina",
    sl:"Slovenščina", sv:"Svenska", ta:"தமிழ்", te:"తెలుగు"
  });
  function language(tag) {
    try {
      const locale=new Intl.Locale(tag);
      if (locale.language==="zh") {
        const script=locale.maximize().script;
        return script==="Hant" ? "zh-Hant" : script==="Hans" ? "zh" : "";
      }
      return Object.hasOwn(languages,locale.language) ? locale.language : "";
    } catch { return ""; }
  }
  function isCaption(track) {
    return track && ["subtitles", "captions"].includes(track.kind);
  }
  function trackLabel(track, unnamed="Unnamed subtitle") {
    const label=track.label && track.label!==track.language ? track.label : languages[language(track.language)];
    return [label || unnamed, track.language].filter(Boolean).join(" · ");
  }
  function chooseVideo(videos) {
    const candidates = [...videos].map(video => {
      const r = video.getBoundingClientRect();
      return {video, size: Math.max(0, r.width) * Math.max(0, r.height)};
    }).filter(item => item.size > 0 && [...item.video.textTracks].some(isCaption));
    return candidates.sort((a,b) => Number(a.video.paused) - Number(b.video.paused) || b.size-a.size)[0]?.video || null;
  }
  function visible(node) {
    if (!node || node.isConnected===false || node.hidden) return false;
    const box=node.getBoundingClientRect();
    if (!(box.width>0 && box.height>0)) return false;
    if (node.checkVisibility?.({opacityProperty:true,visibilityProperty:true})===false) return false;
    const css=node.ownerDocument?.defaultView?.getComputedStyle?.(node);
    return css?.visibility!=="hidden" && css?.visibility!=="collapse" &&
      css?.display!=="none" && css?.opacity!=="0";
  }

  // Read the rendered player subtree only. No page globals, private player
  // methods, network, cue HTML injection or document-wide subtitle selectors.
  function renderedAdapter(root,video,kind,selector,problem) {
    const names={youtube:"YouTube",videojs:"Video.js",plyr:"Plyr"};
    function sample(probe=false) {
      const issue=problem();
      if (issue) return {issue,text:"",nodes:[],top:null};
      const nodes=[],lines=[];
      let top=Infinity;
      for (const node of root.querySelectorAll(selector)) {
        if (!visible(node)) continue;
        if (kind!=="youtube" && node.closest(".video-js,.plyr")!==root) continue;
        if (node.closest?.('[aria-live="assertive"],.vjs-hidden,[hidden]')) continue;
        if (node.querySelector?.('a,button,input,textarea,select,video,script,style,[hidden],[role="button"],[contenteditable]')) continue;
        if (probe) return {issue:null,nodes:[node]};
        const line=(node.innerText ?? node.textContent ?? "").trim();
        if (!line) continue;
        nodes.push(node);
        lines.push(line);
        top=Math.min(top,node.getBoundingClientRect().top);
      }
      return {issue:null,nodes,text:lines.join(kind==="youtube"?" ":"\n"),top:nodes.length?top:null};
    }
    const track={
      kind:"captions",label:names[kind]+" visible CC",language:"",mode:"showing",
      get activeCues(){
        const text=sample().text;
        return text ? [{text}] : [];
      },
      addEventListener(){},removeEventListener(){}
    };
    return {root,video,kind,name:names[kind],track,sample,problem,captionTop:()=>sample().top};
  }

  function youtubeAdapter(doc, hostname) {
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
    return renderedAdapter(player,video,"youtube",".ytp-caption-segment",problem);
  }

  function customAdapter(video) {
    const root=video.closest?.(".video-js,.plyr");
    // A nested player or ambiguous ad/content pair is not safe to identify.
    if (!root || root===video || root.querySelectorAll("video").length!==1) return null;
    const plyr=root.classList.contains("plyr");
    const selector=plyr?".plyr__captions .plyr__caption":".vjs-text-track-display .vjs-text-track-cue";
    return renderedAdapter(root,video,plyr?"plyr":"videojs",selector,()=>{
      if (root.matches(".vjs-ad-playing,.vjs-ad-loading,.plyr--ads-playing,.ad-showing,.ad-interrupting")) return "ad";
      if (plyr && (!root.classList.contains("plyr--captions-active") ||
          root.querySelector('[data-plyr="captions"]')?.getAttribute("aria-pressed")==="false")) return "off";
      return null;
    });
  }

  function contains(container,node) {
    for (let n=node;n;n=n.getRootNode?.().host) {
      if (container===n || container.contains?.(n)) return true;
    }
    return false;
  }

  function deepElement(doc,key) {
    let current=doc[key];
    while (current?.shadowRoot?.[key] && current.shadowRoot[key]!==current) current=current.shadowRoot[key];
    return current;
  }

  // Browser hit tests retarget an open component's video to the host.
  // Follow only that path, never accepting the host itself as a video.
  function hit(doc,x,y) {
    let node=doc.elementFromPoint?.(x,y);
    for (let i=0;node?.shadowRoot && i<8;i++) {
      const next=node.shadowRoot.elementFromPoint?.(x,y);
      if (!next || next===node) break;
      node=next;
    }
    return node;
  }

  function inView(el) {
    const doc=el.ownerDocument,view=doc.defaultView;
    const full=deepElement(doc,"fullscreenElement");
    if (!view || !visible(el) || (full && !contains(full,el))) return 0;
    const r=el.getBoundingClientRect(),x=r.left??0,y=r.top??0;
    return Math.max(0,Math.min(x+r.width,view.innerWidth)-Math.max(0,x))*
      Math.max(0,Math.min(y+r.height,view.innerHeight)-Math.max(0,y));
  }

  // At activation only. Probe visible component hosts at a bounded number of
  // points. Never walk the page tree, inspect a closed root or read frame text.
  function captionSources(doc,hostname) {
    const candidates=[],seen=new Set();
    let budget=12;
    function scan(owner,frames) {
      const view=owner.defaultView;
      if (!view) return;
      const roots=new Set([owner]);
      const yt=youtubeAdapter(owner,hostname);
      if (!yt && owner.elementFromPoint) {
        const cols=Math.min(12,Math.ceil(view.innerWidth/150));
        const rows=Math.min(9,Math.ceil(view.innerHeight/96));
        for (let i=0;i<cols;i++) for (let j=0;j<rows;j++) {
          const x=(i+.5)*view.innerWidth/cols,y=(j+.5)*view.innerHeight/rows;
          let node=owner.elementFromPoint(x,y);
          for (let n=0;node?.shadowRoot && n<6;n++) {
            roots.add(node.shadowRoot);
            const next=node.shadowRoot.elementFromPoint?.(x,y);
            if (!next || next===node) break;
            node=next;
          }
        }
      }
      for (const root of roots) {
        for (const video of yt?[yt.video]:root.querySelectorAll("video")) {
          if (seen.has(video)) continue;
          seen.add(video);
          const area=inView(video);
          if (!area) continue;
          const player=yt || customAdapter(video);
          if (!player && video.closest?.(".video-js,.plyr")) continue;
          const tracks=[...video.textTracks].filter(isCaption);
          // No transcript (even visible CC) is read from a different player.
          const sample=player?.sample(true);
          const usingDOM=!!sample?.nodes.length || (!!yt && !tracks.length);
          if (!usingDOM && !tracks.length) continue;
          if (!yt && player && !usingDOM &&
              (!tracks.some(t=>t.mode==="showing") || sample.issue)) continue;
          candidates.push({video,player,rendered:usingDOM?player:null,frames,area});
        }
        if (yt || !budget || frames.length>=3) continue;
        for (const frame of root.querySelectorAll("iframe")) {
          if (!budget) break;
          if (inView(frame)<160*90) continue;
          // contentDocument is null for cross-origin and opaque sandbox frames.
          // Keep the document identity; a reused iframe is not the same film.
          let child;
          try { child=frame.contentDocument; } catch { continue; }
          if (!child || !child.defaultView || child.defaultView.frameElement!==frame) continue;
          budget--;
          scan(child,[...frames,{frame,child}]);
        }
      }
    }
    scan(doc,[]);
    return candidates.sort((a,b)=>Number(a.video.paused)-Number(b.video.paused)||b.area-a.area);
  }
  function captionSource(doc,hostname) {
    return captionSources(doc,hostname)[0] || null;
  }

  function attached(frames) {
    return frames.every(({frame,child})=>frame.isConnected && frame.contentDocument===child);
  }

  // Convert a point in the selected document to the toolbar document. A
  // clipped or obscured iframe must never cause us to suppress native CC.
  function project(frames,x,y,check=false) {
    for (let i=frames.length-1;i>=0;i--) {
      const {frame}=frames[i],box=frame.getBoundingClientRect();
      if (!frame.offsetWidth || !frame.offsetHeight || !visible(frame)) return null;
      x=box.left+(frame.clientLeft+x)*box.width/frame.offsetWidth;
      y=box.top+(frame.clientTop+y)*box.height/frame.offsetHeight;
      if (check && hit(frame.ownerDocument,x,y)!==frame) return null;
    }
    return {x,y};
  }

  // Hide only the exact cue elements whose text was just painted by Koe.
  // Each effect expires even if the extension stops running. Canceling it
  // exposes the current site style, including edits made during playback.
  function captionCover() {
    const effects=[];
    function release() {
      for (const effect of effects.splice(0)) {
        try { effect.cancel(); } catch { /* the effect also expires */ }
      }
    }
    function cover(nodes) {
      release();
      if (!nodes.length) return false;
      try {
        for (const node of nodes) {
          if (!visible(node) || !node.animate) {release();return false;}
          const effect=node.animate([{opacity:0},{opacity:0}],{duration:450,fill:"none"});
          effects.push(effect);
          effect.currentTime=0;
          if (node.ownerDocument.defaultView.getComputedStyle(node).opacity!=="0") {
            release();return false;
          }
        }
        return true;
      } catch {release();return false;}
    }
    return {cover,release};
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
  // Chrome masks the per-site installation state. Even a cached pair can
  // report "downloadable", and an immediate progress event can be 0 or 1.
  function packNotice(state, t) {
    return state === "downloading"
      ? t("Chrome is preparing the language pack.","Chrome 正在准备语言包。")
      : t("Chrome may download a language pack if needed.","Chrome 会在需要时下载语言包。");
  }
  function packProgress(progress, t) {
    if (progress >= 1) return t("Starting translation…","正在启动翻译…");
    if (!(progress > 0)) return t("Preparing on this device…","正在本机准备…");
    return t("Preparing language pack · ","正在准备语言包 · ") +
      (progress < 0.01 ? "<1" : Math.min(99, Math.round(progress * 100))) + "%";
  }
  function createLocalTranslator(api, maxEntries=128) {
    let engine = null, preparing=null, epoch=0, cache=new Map(), pending=new Map();
    function dispose() {
      epoch++; preparing?.abort(); preparing=null;
      const old=engine;
      engine=null; cache.clear(); pending.clear();
      try { old?.destroy?.(); } catch { /* A disconnected model must not prevent restoring the page or CC. */ }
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
        if (state!=="available" && !allowDownload) {
          throw Object.assign(failure("confirm","Confirm local translation"), {state});
        }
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
  const api={languages,language,isCaption,trackLabel,chooseVideo,youtubeAdapter,captionSource,captionSources,contains,hit,project,attached,deepElement,inView,captionCover,visible,cueText,setHidden,setMode,createLocalTranslator,packNotice,packProgress};
  globalThis.KoeNativeCore=Object.freeze(api);
  if (typeof module !== "undefined") module.exports=api;
})();
