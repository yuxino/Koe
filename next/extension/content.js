(() => {
  "use strict";
  globalThis.KoeNativeSession?.stop();
  const C=globalThis.KoeNativeCore;
  const zh=/^zh(?:-|$)/i.test(navigator.language);
  const t=(en,cn)=>zh?cn:en;
  const topDoc=document;
  const find=()=>C.captionSources(topDoc,location.hostname);
  function activate() {
    const choices=find();
    if (!choices.length) return {ok:false,reason:t(
      "No accessible subtitle track. Turn on CC or try Koe on the original video page.",
      "暂时读不到字幕。请打开 CC，或到视频原站再试。")};
    return choices.length>1 ? pick(choices) : attach(choices[0],false);
  }

  // Never change a track to identify a player. Buttons stay attached to
  // the same video across layout shifts, even if the play order changes.
  function pick(choices) {
    const host=topDoc.createElement("div"),root=host.attachShadow({mode:"closed"});
    const style=topDoc.createElement("style");
    style.textContent=":host{all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none}button{position:absolute;pointer-events:auto;background:#211b31;color:#fff;border:1px solid #ffffffa0;border-radius:12px;padding:9px 14px;font:600 14px/1.5 system-ui;cursor:pointer;box-shadow:0 2px 8px #19122440}button:focus-visible,button:hover{background:#64419e;outline:2px solid white}#dismiss{top:12px;right:12px}";
    root.append(style);
    const events=new AbortController();
    let frame,lastLayout=-Infinity;
    function stop() {
      events.abort();cancelAnimationFrame(frame);host.remove();
      if (globalThis.KoeNativeSession?.stop===stop) delete globalThis.KoeNativeSession;
    }
    function button(id,label,action) {
      const el=topDoc.createElement("button");
      el.setAttribute("id",id);el.textContent=label;
      el.addEventListener("click",action);
      root.append(el);
      return el;
    }
    const entries=choices.map(({video,frames},i)=>{
      const el=button("pick-"+i,t("Use video ","选视频 ")+(i+1),()=>{
        if (events.signal.aborted) return;
        stop();
        const chosen=find().find(c=>c.video===video);
        if (chosen) attach(chosen,true);
      });
      return {el,video,frames};
    });
    button("dismiss",t("Cancel","取消选择"),stop);
    function layout() {
      if (!host.isConnected) return stop();
      frame=requestAnimationFrame(layout);
      if (performance.now()-lastLayout<120) return;
      lastLayout=performance.now();
      let count=0;
      for (const {video,frames,el} of entries) {
        if (!C.attached(frames) || !C.inView(video)) {el.hidden=true;continue;}
        const r=video.getBoundingClientRect();
        // Avoid obscuring our own hit test. Never hide a focused button.
        if (frames.length) el.style.pointerEvents="none";
        const point=C.project(frames,r.left+r.width/2,r.top+r.height/2,true);
        if (frames.length) el.style.pointerEvents="";
        if (!point || point.x<0 || point.x>innerWidth || point.y<0 || point.y>innerHeight) {el.hidden=true;continue;}
        el.style.left=point.x+"px";el.style.top=point.y+"px";el.style.transform="translate(-50%,-50%)";
        el.hidden=false;count++;
      }
      if (!count) return stop();
    }
    topDoc.addEventListener("keydown",event=>{if(event.key==="Escape"&&!event.isComposing)stop();},{signal:events.signal});
    window.addEventListener("pagehide",stop,{signal:events.signal});
    (C.deepElement(topDoc,"fullscreenElement") || topDoc.documentElement).append(host);
    globalThis.KoeNativeSession={stop,show(){return host.isConnected;}};
    layout();
    return {ok:host.isConnected,picking:true};
  }

  return activate();

  function attach(choice,multiple) {
  const {video,player,rendered,frames}=choice;
  const startedPlaying=!video.paused;
  const document=video.ownerDocument,view=document.defaultView;
  const embedded=document!==topDoc;
  const fullscreen=()=>C.deepElement(document,"fullscreenElement");
  const inPip=()=>C.deepElement(document,"pictureInPictureElement")===video;
  const youtube=player?.kind==="youtube";
  function watchKey() {
    const query=new URLSearchParams(location.search);
    const keys=youtube?["v"]:["v","video","episode","id"];
    return [location.pathname,...keys.map(name=>query.get(name))].join(":");
  }
  const initialWatch=watchKey();
  let initialMedia=video.currentSrc;
  const initialSrc=video.getAttribute?.("src");
  const initialURL=video.src;
  const initialObject=video.srcObject;
  let emptied=false;
  function sameResource() {
    return (!initialMedia || video.currentSrc===initialMedia) &&
      video.getAttribute?.("src")===initialSrc && video.srcObject===initialObject;
  }
  function sameMedia() {
    return !emptied && watchKey()===initialWatch && sameResource();
  }
  const cover=C.captionCover();
  const problems={
    ad:t("Captions paused during the ad.","广告期间暂停字幕。"),
    missing:t("Captions are unavailable right now.","暂时没有可用的字幕。"),
    off:t("Turn on CC in the player to resume.","请在播放器中打开 CC 字幕以继续。")
  };
  const problem=player?.problem();
  if (problem==="ad" || (rendered && problem)) return {ok:false,reason:problems[problem]};
  const tracks=rendered?[rendered.track]:[...video.textTracks].filter(C.isCaption);
  const initialTracks=new Set([...video.textTracks].filter(C.isCaption));

  // Build nodes directly so pages enforcing Trusted Types can display the panel.
  const host=document.createElement("div");
  const root=host.attachShadow({mode:"closed"});
  function add(parent,tag,attrs={},text="") {
    const el=document.createElement(tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    el.textContent=text;
    parent.append(el);
    return el;
  }
  add(root,"style",{},`
:host{all:initial;position:fixed;inset:0;margin:0;border:0;padding:0;width:auto;height:auto;background:transparent;z-index:2147483647;pointer-events:none;font-family:system-ui,sans-serif;color:#fff}
.panel{position:absolute;z-index:1;pointer-events:auto;box-sizing:border-box;width:min(310px,calc(100vw - 24px));max-height:calc(100vh - 32px);overflow:auto;top:16px;right:12px;padding:15px 16px;border-radius:16px;background:#181724f7;color:#fbfafc;box-shadow:0 6px 30px #0003;font-size:13px;line-height:1.45}
.title{display:flex;align-items:center;gap:10px;font-size:16px}
#minimize{margin-left:auto;border:0;background:transparent;color:#d6c5ff;font-size:13px;padding:4px 6px}
label{display:block;margin:10px 0 4px;color:#dad4e6}
select,button{font:inherit;border:1px solid #ffffff36;color:inherit;background:#312d42;border-radius:8px;padding:7px;box-sizing:border-box;cursor:pointer}
select{width:100%}button:focus-visible,select:focus-visible{outline:2px solid #c0adff;outline-offset:2px}.close{padding:1px 7px;background:transparent;font-size:18px}
.replace{display:flex;align-items:center;gap:7px;cursor:pointer}.replace input{margin:0;accent-color:#ae93ed}
.primary{margin-top:12px;width:100%;background:#c9b5ff;color:#201634;font-weight:650;border:none}
:disabled{opacity:.58;cursor:default}
.status,.notice{color:#e2daef;font-size:12px;margin-top:9px}
#toggle{display:flex;align-items:center;justify-content:space-between;width:100%;padding:8px 12px;margin-top:12px;background:#302a43;border-color:#b39bff66;color:#efe7ff;font-weight:600}
kbd{font:500 12px system-ui;color:#dfd0ff;border:1px solid #c0adff66;border-radius:5px;padding:1px 5px}
.mini{display:flex;align-items:center;position:absolute;top:12px;right:12px;background:#181724ef;border-radius:20px;pointer-events:auto;font:13px/1.45 system-ui}
.mini button,.mini #toggle{background:transparent;border:0;border-radius:20px;padding:7px 13px;margin:0}
.mini #toggle{position:relative;color:#dfd0ff;min-width:6em;justify-content:center}
.mini #toggle::before{content:"";position:absolute;left:0;height:14px;width:1px;background:#ffffff38}
.mini kbd{display:none}
.mini button:hover,#toggle:hover,#minimize:hover{background:#453961}
.panel[data-fit="compact"]{padding:0 12px 10px;overscroll-behavior:contain;scroll-padding-top:46px;scrollbar-width:thin}
.panel[data-fit="compact"] .title{position:sticky;top:0;z-index:1;background:#1a1826;gap:6px;font-size:14px;min-height:44px;flex-wrap:wrap}
.panel[data-fit="compact"] .title button{min-height:34px;padding:4px 7px}
.panel[data-fit="compact"] div:has(>select){display:grid;grid-template-columns:30% minmax(0,1fr);gap:8px;align-items:center;margin-bottom:5px}
.panel[data-fit="compact"] label{margin:0;overflow-wrap:anywhere}
.panel[data-fit="compact"] select{min-width:0;min-height:36px}
.panel[data-fit="compact"] .replace{min-height:36px}
.panel[data-fit="compact"] #toggle,.panel[data-fit="compact"] .primary{margin-top:5px}
.caption{display:flex;align-items:center;flex-direction:column;gap:4px;position:absolute;transform:translateY(-100%);text-align:center;pointer-events:none;padding:0 12px;box-sizing:border-box}
.line{font-weight:650;font-size:clamp(16px,3vw,28px);line-height:1.3;color:#fff;white-space:pre-wrap;overflow-wrap:anywhere;max-width:96%;-webkit-text-stroke:.3px #222;text-shadow:0 1px 3px #000,0 0 7px #0009}
.secondary{font-size:clamp(15px,2.5vw,24px);color:#fff1c5}
@supports (font-size:1cqw){
  .caption{container-type:inline-size}
  .line{font-size:clamp(16px,3.45cqw,28px)}
  .secondary{font-size:clamp(15px,3cqw,24px)}
}
[hidden]{display:none!important}
`);
  const panel=add(root,"div",{class:"panel"});
  // Keep controls outside a small embed. During child fullscreen they
  // travel with the caption layer into the active document.
  const outer=embedded?topDoc.createElement("div"):null;
  const outerRoot=outer?.attachShadow({mode:"closed"});
  if (outerRoot) outerRoot.append(root.querySelector("style").cloneNode(true));
  const title=add(panel,"div",{class:"title"});
  add(title,"strong",{},"Koe · "+t("Subtitles","字幕"));
  const choose=multiple?add(title,"button",{id:"choose"},t("Switch","换视频")):null;
  const minimize=add(title,"button",{id:"minimize"},t("Hide","收起"));
  const close=add(title,"button",{class:"close","aria-label":t("Stop subtitles","停止字幕")},"×");
  const languages=Object.entries(C.languages);
  function select(id,label,options=[]) {
    const row=add(panel,"div");
    add(row,"label",{for:id},label);
    const el=add(row,"select",{id});
    for (const [value,name] of options) add(el,"option",value?{value,lang:value,dir:"auto"}:{value},name);
    return el;
  }
  const source=select("source",t("Original","原文字幕"));
  const target=select("target",t("Second subtitle track","第二条字幕"),[["",t("None","无")]]);
  function addChoice(track,index) {
    const label=C.trackLabel(track,t("Unnamed subtitle","未命名字幕"));
    for (const el of [source,target]) add(el,"option",{value:String(index),dir:"auto"},label);
  }
  tracks.forEach(addChoice);
  source.value=String(Math.max(0,tracks.findIndex(track=>track.mode==="showing")));
  source.parentNode.hidden=!!rendered;
  target.parentNode.hidden=tracks.length<2;
  const from=select("from",rendered?t(rendered.name+" CC language",rendered.name+" CC 字幕语言"):t("Original language","原文语言"),[["",t("Choose a language","选择语言")],...languages]);
  const local=select("local",t("Translate on this device","本地翻译"),[["",t("Off","关闭")],...languages]);
  // Existing native rendering keeps its original default. For player-drawn
  // captions, translation alone never authorizes replacing the site's CC.
  const replacement=add(panel,"label",{class:"replace"});
  const replace=add(replacement,"input",{type:"checkbox",id:"replace-cc"});
  replace.checked=!rendered;
  add(replacement,"span",{},t("Show original captions in Koe","用 Koe 显示原字幕"));
  const translationRow=add(panel,"label",{class:"replace"});
  const translationOnly=add(translationRow,"input",{type:"checkbox",id:"translation-only"});
  add(translationRow,"span",{},t("Translation only","只看译文"));
  const switchRow=add(panel,"div");
  const shortcut=/Mac/.test(navigator.platform)?"⌥ L":"Alt + L";
  const toggle=add(switchRow,"button",{id:"toggle","aria-keyshortcuts":"Alt+L"});
  const toggleLabel=add(toggle,"span");
  add(toggle,"kbd",{"aria-hidden":"true"},shortcut);
  const startLabel=t("Start translation","开始翻译");
  const translate=add(panel,"button",{id:"translate",class:"primary"},startLabel);
  const status=add(panel,"div",{class:"status",role:"status"});
  const notice=add(panel,"div",{class:"notice",role:"status"});
  const caption=add(root,"div",{class:"caption","aria-live":"off"});
  const original=add(caption,"div",{class:"line original",dir:"auto"});
  const second=add(caption,"div",{class:"line secondary",dir:"auto"});
  const mini=add(root,"div",{class:"mini"});
  const reopen=add(mini,"button",{id:"reopen","aria-label":t("Open Koe settings","打开 Koe 设置")},"Koe");
  reopen.hidden=true;
  const errors={
    unsupported:t("This browser can’t translate here. You can still use the video’s own captions.","当前浏览器无法在此页翻译，仍可使用视频原有的字幕。"),
    unavailable:t("This language pair isn’t available here. Try another language or keep the original.","这组语言暂时不可用，可换一种语言或保留原字幕。"),
    same:t("Choose a language different from the original.","请选择与原文不同的语言。"),
    invalid:t("Choose the language of the original captions.","请先选择原文字幕的语言。"),
    check:t("Couldn’t check the language pack. Try again.","暂时无法检查语言包，请重试。"),
    download:t("Chrome couldn’t prepare translation. The original captions are still on.","Chrome 未能启动翻译。原字幕仍会显示。"),
    activation:t("Click again to allow the browser to start translation.","请再点一次，让浏览器启动本地翻译。"),
    start:t("Translation didn’t start. Retry or keep watching with the original captions.","翻译未启动。可以重试，或继续看原字幕。")
  };
  let cleanup=[],active=true,isLocal=false,isPreparing=false,frame=0,revision=0;
  let latestOriginal="",latestTranslation="",translationBusy=false,generation=0,attemptedRevision=-1;
  let nativeOnly=false,checking=false,packState=null,slowTimer,originalOnly=false;
  function clearSlow() {
    if (slowTimer !== undefined) clearTimeout(slowTimer);
    slowTimer=undefined;
  }
  function watchSetup(current) {
    clearSlow();
    slowTimer=setTimeout(()=>{
      if (!active || current!==generation) return;
      if (checking) {
        translate.disabled=false;
        translate.textContent=t("Check again","重新检查");
        status.textContent=t("Chrome hasn’t responded. Wait or check again.","Chrome 暂时没有响应，可以继续等或重新检查。");
      } else if (isPreparing) {
        status.textContent=t("Still preparing. You can wait or cancel and keep the original captions.","仍在准备。可继续等，或取消准备并保留原字幕。");
      }
    },12000);
  }
  const translator=C.createLocalTranslator(globalThis.Translator);
  function listen(node,event,fn) {
    node.addEventListener(event,fn);
    cleanup.push(()=>node.removeEventListener(event,fn));
  }
  function selected(el) { return el.value==="" ? null : tracks[Number(el.value)]; }
  function sourceLanguage(){return from.parentNode.hidden ? selected(source).language : from.value;}
  function show(node,text) {
    if (node.textContent!==text) node.textContent=text;
    if (node.hidden!==!text) node.hidden=!text;
    if (node===second && text && caption.style.paddingBottom) caption.style.paddingBottom="";
  }
  function updateToggle() {
    toggle.hidden=!isLocal && !selected(target);
    translationRow.hidden=toggle.hidden;
    replacement.hidden=translationOnly.checked && !originalOnly;
    translationOnly.disabled=originalOnly;
    toggleLabel.textContent=originalOnly?
      (translationOnly.checked?t("Show translation","恢复译文"):t("Show both","恢复双语")):t("Original only","只看原文");
    toggle.title=toggleLabel.textContent+" · "+shortcut;
  }
  function fold(collapsed) {
    panel.hidden=collapsed;
    reopen.hidden=!collapsed;
    (collapsed?mini:switchRow).append(toggle);
    refresh();
  }
  function switchCaptions() {
    if (!stillWatching() || toggle.hidden) return;
    // Invalidate replies for the previous view, keeping the engine and its cache.
    originalOnly=!originalOnly;
    revision++;
    // Leave the original under the reader's eyes while the answer is hidden.
    if (originalOnly && !caption.hidden && !original.hidden && !second.hidden) {
      caption.style.paddingBottom=second.getBoundingClientRect().height+4+"px";
    }
    updateToggle();
    if (nativeOnly) applyModes();
    else refresh();
  }
  function shortcutKey(event) {
    if (toggle.hidden || event.code!=="KeyL" || !event.altKey || event.ctrlKey || event.shiftKey ||
        event.metaKey || event.defaultPrevented || event.repeat || event.isComposing || event.keyCode===229 ||
        event.getModifierState?.("AltGraph") || (root.activeElement || outerRoot?.activeElement)?.matches("select") ||
        event.composedPath().some(node=>node.isContentEditable ||
          node.matches?.("input,textarea,select,[contenteditable],[role=textbox],[role=searchbox],[role=combobox]"))) return;
    event.preventDefault();
    switchCaptions();
  }
  function resetTranslation() {
    clearSlow();
    generation++; isLocal=false; isPreparing=false; checking=false;
    originalOnly=false; translationOnly.checked=false; caption.style.paddingBottom=""; updateToggle();
    translator.dispose(); latestOriginal=""; latestTranslation=""; translationBusy=false; attemptedRevision=-1;
    translate.disabled=false; translate.textContent=startLabel;
  }
  function failure(error) {
    // Revert to the player if it has a visible default. With all native
    // tracks initially off, keep displaying the user's selected original.
    if (replace.checked && (rendered || tracks.some(track=>(held.get(track)?.before ?? track.mode)==="showing"))) {
      replace.checked=false;refresh();
    }
    status.textContent=errors[error.code] || errors.start;
    translate.disabled=["same","unavailable","unsupported","invalid"].includes(error.code);
    translate.hidden=translate.disabled;
    translate.textContent=t("Try again","重试");
  }
  async function checkPack() {
    const current=generation;
    packState=null;
    translate.textContent=startLabel;
    translate.hidden=!local.value;
    if (!local.value) {
      status.textContent=rendered?t("Only visible player captions are translated.","只翻译播放器正在显示的字幕。"):t("Uses existing captions. No audio capture.","只读现有字幕，不录音。");
      return;
    }
    if (!sourceLanguage()) {failure({code:"invalid"});return;}
    checking=true; translate.disabled=true;
    watchSetup(current);
    status.textContent=t("Checking language pack…","正在检查语言包…");
    try {
      const state=await translator.check(sourceLanguage(),local.value);
      if (!active||generation!==current) return;
      packState=state;
      translate.disabled=false;
      if (state==="available") {
        status.textContent=t("Ready on this device. Captions stay here.","本机已有语言包，字幕只在本地处理。");
      } else {
        status.textContent=C.packNotice(state,t);
      }
      translate.textContent=startLabel;
    } catch(error) {
      if (active&&generation===current) failure(error);
    } finally { if (generation===current) {clearSlow();checking=false;} }
  }
  // Own only modes changed by this session. A manual CC change wins,
  // including when it occurs between a seek and the next animation frame.
  const held=new Map(),expectedModes=new Map();
  // A video.load() or new video.src normally ends this session, but the browser
  // retains <track> nodes and the modes we wrote to them. Remember the
  // binding once when taking ownership, never by language or index.
  function trackBinding(track) {
    const node=Array.from(video.children || []).find(el=>el.localName==="track" && el.track===track);
    if (node) return {node,src:node.src,kind:track.kind,language:track.language};
    // addTextTrack has no HTML owner. Keep identities only, never cue
    // text. A disabled track first exposes its cue list in hidden mode.
    const cues=track.cues;
    if (!initialMedia || !cues?.length) return null;
    const source=initialSrc ? null : Array.from(video.children || []).find(el=>
      el.localName==="source" && el.src===initialMedia);
    if (!initialSrc && !source) return null;
    return {cues:Array.from(cues),source};
  }
  function retained(track,binding,unchanged) {
    if (!binding) return unchanged;
    if (binding.cues) {
      if (unchanged) return true;
      // At emptied, currentSrc can still point at the previous movie.
      // Also verify the requested URL and the live cue objects.
      const {cues,source}=binding,live=track.cues;
      return sameResource() && video.src===initialURL &&
        (!source || (source.parentNode===video && source.src===initialMedia)) &&
        live?.length===cues.length && cues.every((cue,i)=>cue===live[i]);
    }
    const {node,src,kind,language}=binding;
    return node.parentNode===video && node.track===track && node.src===src &&
      track.kind===kind && track.language===language;
  }
  function changedByPlayer(){
    return !rendered && tracks.some(track=>expectedModes.has(track) && expectedModes.get(track)!==track.mode);
  }
  // PiP shows the native original, so it is no longer in held. Keep a
  // separate identity check for both selected tracks until the user returns.
  let pipPair=null;
  function rememberPair(reloaded=false) {
    if (player || !initialMedia || initialObject || !selected(target)) return null;
    const sourceNode=initialSrc ? null : Array.from(video.children || []).find(el=>
      el.localName==="source" && el.src===initialMedia);
    if (!initialSrc && !sourceNode) return null;
    const pair=[source,target].map(field=>{
      const track=selected(field);
      return {field,track,binding:trackBinding(track)};
    });
    return {sourceNode,pair,reloaded};
  }
  function samePair({editing=false}={}) {
    if (!pipPair || !sameMedia() || video.src!==initialURL || changedByPlayer()) return false;
    const {sourceNode,pair}=pipPair;
    if (sourceNode && (sourceNode.parentNode!==video || sourceNode.src!==initialMedia)) return false;
    const live=[...video.textTracks].filter(C.isCaption);
    return !live.some(t=>t.mode==="showing" && expectedModes.get(t)!=="showing") &&
      pair.every(({field,track,binding})=>(editing || selected(field)===track) && live.includes(track) &&
        binding && retained(track,binding,false));
  }
  function endReload() {
    emptied=true;stop();
  }
  function restoreTracks(){
    // A site may only turn off *showing* tracks before selecting another.
    // Our old original is hidden, so comparing that track alone would bring
    // two languages back. Snapshot the entire selection before any writes.
    if (held.size && video.ownerDocument===document) {
      const unchanged=sameMedia();
      const live=new Set([...video.textTracks].filter(C.isCaption));
      const changedSelection=[...live].some(track=>{
        if (track.mode==="showing") return expectedModes.get(track)!=="showing";
        return track.mode==="disabled" &&
          (held.get(track)?.before==="showing" || expectedModes.get(track)==="showing");
      });
      for (const [track,{before,after,binding}] of held) {
        if (!live.has(track) || track.mode!==after) continue;
        if (!retained(track,binding,unchanged)) continue;
        if (before==="showing" && changedSelection) continue;
        track.mode=before;
      }
    }
    held.clear();expectedModes.clear();
  }
  function applyModes(painted=false,hasCue=false) {
    if (rendered) return;
    if (!sameMedia() || changedByPlayer()) {stop();return;}
    const first=selected(source),secondTrack=selected(target);
    const pip=inPip();
    const nativeTranslation=nativeOnly && !pip && !originalOnly && translationOnly.checked;
    const hasTranslation=nativeTranslation && !!C.cueText(secondTrack);
    const paused=!nativeOnly && suspended();
    const hasDefault=tracks.some(track=>(held.get(track)?.before ?? track.mode)==="showing");
    for (const track of tracks) {
      const before=held.get(track)?.before ?? track.mode;
      let next=before;
      if (nativeOnly) {
        if (track===first) next=hasTranslation?"hidden":"showing";
        else if (track===secondTrack) next=!pip && !originalOnly && (!nativeTranslation || hasTranslation)?"showing":"hidden";
        else if (before==="showing") next="hidden";
      } else if (!paused) {
        if (painted && (track===first || track===secondTrack || before==="showing")) next="hidden";
        else if (track===first && !hasDefault && hasCue && (replace.checked || translationOnly.checked)) next="showing";
        // A disabled track must be enabled to obtain its first active cue.
        else if ((track===first || track===secondTrack) && before==="disabled") next="hidden";
      }
      if (track.mode!==next) track.mode=next;
      if (before===next) held.delete(track);
      else if (held.has(track)) held.get(track).after=next;
      else held.set(track,{before,after:next,binding:trackBinding(track)});
      expectedModes.set(track,next);
    }
  }
  function applyTracks() {
    // The select already holds the user's new choice. Verify the previous
    // bindings before replacing them so a site change still takes priority.
    const canRemember=!pipPair || samePair({editing:true});
    if (!canRemember && pipPair.reloaded) return endReload();
    revision++;
    if (source.value===target.value) target.value="";
    resetTranslation();
    for (const option of target.options) option.disabled=option.value===source.value;
    from.parentNode.hidden=!!C.language(selected(source)?.language);
    if (nativeOnly) {
      applyModes();
      if (active && inPip() && canRemember) pipPair=rememberPair(pipPair?.reloaded);
    }
    checkPack();refresh();
  }
  function stillWatching() {
    initialMedia ||= video.currentSrc;
    if (active && (!video.isConnected || video.ownerDocument!==document || !C.attached(frames) ||
        host.isConnected===false || (outerRoot && panel.parentNode===outerRoot && !outer.isConnected) || !sameMedia() ||
        player?.root.contains?.(video)===false ||
        (player && !youtube && player.root.querySelectorAll("video").length!==1) ||
        changedByPlayer())) stop();
    return active;
  }
  function suspended() {
    return topDoc.hidden || document.hidden || video.seeking || !!player?.problem() ||
      frames.some(({frame})=>!C.inView(frame)) || !C.inView(video);
  }
  // YouTube may keep the previous CC nodes through seeked and the first
  // visible frame. A different line can be used immediately. If a seek
  // stayed within the same line, allow it again after a short visible wait.
  let lastCC="",waitingForCC=false,unchangedSince=null;
  function waitForNewCC() {
    waitingForCC=!!lastCC;
    unchangedSince=null;
  }
  function readOriginal(sample) {
    const current=sample?sample.text:C.cueText(selected(source));
    if (!rendered) return current;
    // A blank between lines can also arrive just before the seeking event.
    if (!current) {
      unchangedSince=null;
      return "";
    }
    if (waitingForCC && current===lastCC) {
      unchangedSince??=performance.now();
      if (performance.now()-unchangedSince<500) return "";
    }
    waitingForCC=false;
    lastCC=current;
    return current;
  }
  // Refuse takeover when even a real text line would be hidden, clipped
  // out of the video, or under our controls. Keep translation above site CC.
  function canPaint(line) {
    if (caption.hidden || line.hidden || !C.visible(line)) return false;
    const r=line.getBoundingClientRect(),v=video.getBoundingClientRect();
    const x=r.left+r.width/2,y=r.top+r.height/2;
    if (r.left<0 || r.top<0 || r.right>view.innerWidth || r.bottom>view.innerHeight ||
        r.top<v.top-1 || r.bottom>v.bottom+1 || x<v.left || x>v.left+v.width) return false;
    const point=C.project(frames,x,y,true);
    if (!point) return false;
    const control=panel.hidden?mini:panel;
    if (control.getClientRects?.().length) {
      const box=control.getBoundingClientRect();
      const bounds=control.ownerDocument===document?r:{
        left:point.x-r.width/2,right:point.x+r.width/2,top:point.y-r.height/2,bottom:point.y+r.height/2};
      if (bounds.left<box.right && bounds.right>box.left && bounds.top<box.bottom && bounds.bottom>box.top) return false;
    }
    if (!document.elementFromPoint) return true;
    const hit=C.hit(document,x,y);
    return hit===video || !!(hit && player?.root.contains?.(hit));
  }
  function paint(current,sample) {
    const only=translationOnly.checked && !originalOnly;
    const requested=!!current && (only?!second.hidden:replace.checked);
    show(original,requested && !only?current:"");
    let painted=requested && canPaint(only?second:original);
    if (painted && rendered) painted=cover.cover(sample.nodes);
    if (!painted) {
      show(original,"");
      if (Number.isFinite(sample?.top)) setTop(Math.max(video.getBoundingClientRect().top+48,sample.top-8));
      else if (current) setTop(Math.max(video.getBoundingClientRect().top+48,baseTop-50));
    }
    if (!rendered) applyModes(painted,!!current);
    const issue=sample ? sample.issue : player?.problem();
    show(notice,problems[issue] || (requested && !painted ?
      t("The player is showing the original captions.","当前由播放器显示原字幕。"):""));
  }
  function tick() {
    if (!stillWatching()) return;
    if (nativeOnly) {
      if (translationOnly.checked && selected(target)) applyModes();
      return;
    }
    // Cancel before sampling. A caption hidden by the site must not be
    // mistaken for our own effect. Read, lay out and cover in the same turn.
    cover.release();
    // If a custom renderer has appeared over a native track, return
    // ownership to it. A new toolbar action can choose that renderer.
    if (player && !rendered && player.sample().text) {stop();return;}
    const pausedCaptions=suspended();
    const sample=!pausedCaptions && rendered ? rendered.sample() : null;
    const current=pausedCaptions?"":readOriginal(sample);
    if (latestOriginal!==current) {latestOriginal=current; latestTranslation=""; revision++;}
    show(second,pausedCaptions || originalOnly ? "" : isLocal?latestTranslation:C.cueText(selected(target)));
    setTop(baseTop);
    paint(current,sample);
    if (!isLocal || originalOnly || !current || latestTranslation || translationBusy || attemptedRevision===revision) return;
    const expected=revision,session=generation;
    translationBusy=true; attemptedRevision=expected;
    // A seek, ad or CC toggle can precede both a model reply and the next poll.
    function stillCurrent() {
      if (!stillWatching() || nativeOnly || session!==generation || expected!==revision) return false;
      tick();
      return active && session===generation && expected===revision && latestOriginal===current;
    }
    translator.translate(current).then(result=>{
      if (stillCurrent()) {
        if (!result) throw new Error("Empty caption translation");
        latestTranslation=result;tick();
      }
    }).catch(()=>{
      if (stillCurrent()) {
        resetTranslation();failure({code:"start"});tick();
      }
    }).finally(()=>{
      if (session===generation) {
        translationBusy=false;
        if (expected!==revision) tick();
      }
    });
  }
  let baseTop=0;
  function setTop(top) {
    if (caption.style.top!==top+"px") caption.style.top=top+"px";
  }
  let lastPosition="",lastPoll=-Infinity;
  function position() {
    if (!stillWatching()) return;
    frame=requestAnimationFrame(position);
    poll();
  }
  function poll() {
    if (!document.hidden && !nativeOnly && performance.now()-lastPoll>=120) refresh();
  }
  function refresh() {
    if (!stillWatching() || nativeOnly) return;
    if (document.hidden) {
      caption.hidden=true;
      tick();
      return;
    }
    lastPoll=performance.now();
    const bounds=video.getBoundingClientRect();
    const bottom=bounds.bottom-Math.max(54,bounds.height*.12);
    const top=baseTop=Math.max(bounds.top+48,bottom);
    // Use the free space around the selected movie. The compact panel
    // scrolls independently and keeps the focused control in the same DOM.
    const panelView=panel.ownerDocument.defaultView;
    const viewport=panelView.visualViewport;
    const width=panelView.document?.documentElement?.clientWidth || panelView.innerWidth;
    const w=viewport?.width || width,h=viewport?.height || panelView.innerHeight;
    const left=viewport?.offsetLeft || 0,y=viewport?.offsetTop || 0;
    const right=Math.max(0,width-w-left)+12;
    const map=(x,y)=>panel.ownerDocument===document ? {x,y} : C.project(frames,x,y);
    const start=map(bounds.left,bounds.top),end=map(bounds.left+bounds.width,bounds.bottom);
    let panelTop=y+16,maxHeight=h-32;
    if (start && end && end.x>left+w-334 && end.y>y && start.y<y+h) {
      const above=start.y-y-18,below=h+y-end.y-18;
      if (Math.max(above,below)>=136) {
        panelTop=below>above?end.y+8:y+10;
        maxHeight=Math.max(above,below);
      } else {
        // A tall movie can occupy the entire viewport. Keep the bottom
        // caption area free where possible; canPaint still verifies it.
        panelTop=y+8;
        maxHeight=Math.min(h-16,Math.max(112,(map(bounds.left,top)?.y??(y+h))-y-104));
      }
    }
    const nextPosition=[bounds.left,bounds.width,top,panelTop,maxHeight,right,w,y].join(",");
    if (nextPosition!==lastPosition) {
      lastPosition=nextPosition;
      panel.style.top=panelTop+"px";
      panel.style.right=mini.style.right=right+"px";
      mini.style.top=y+12+"px";
      panel.style.width=Math.min(310,w-24)+"px";
      panel.style.maxHeight=maxHeight+"px";
      panel.setAttribute("data-fit",maxHeight<420?"compact":"normal");
      caption.style.left=bounds.left+"px";caption.style.width=bounds.width+"px";caption.style.top=top+"px";
    }
    caption.hidden=!bounds.width||!bounds.height||bounds.bottom<=0||bounds.top>=view.innerHeight;
    tick();
  }
  function mount() {
    cover.release();
    const full=fullscreen();
    const pip=inPip();
    if (pipPair?.reloaded && !samePair()) return endReload();
    if (!pip) pipPair=null;
    const container=full&&full!==video&&C.contains(full,video)?full.shadowRoot||full:document.documentElement;
    if (host.parentNode!==container) container.append(host);
    if (outerRoot) {
      const parentFull=C.deepElement(topDoc,"fullscreenElement");
      const outside=!full && !frames.some(({frame})=>C.deepElement(frame.ownerDocument,"fullscreenElement")===frame);
      if (outside) {
        const holder=parentFull?.shadowRoot || parentFull || topDoc.documentElement;
        if (outer.parentNode!==holder) holder.append(outer);
      }
      const controls=outside?outerRoot:root;
      if (panel.parentNode!==controls) controls.append(panel,mini);
      if (!outside) outer.remove();
    }
    // A fullscreen <video> can cover even an open top-layer popover in Ego.
    // Delegate selected native tracks to the player until normal view returns.
    nativeOnly=pip||full===video;
    revision++; attemptedRevision=-1;
    caption.hidden=nativeOnly;
    show(notice,pip?t("In PiP, the browser may hide captions. Return here for both lines.","画中画可能不显示字幕。回到本页可继续看双语字幕。"):"");
    if (nativeOnly) applyModes(); else refresh();
    if (active && pip && !pipPair) pipPair=rememberPair();
  }
  function stop() {
    if (!active) return;
    active=false; cover.release(); revision++; resetTranslation(); cancelAnimationFrame(frame);
    cleanup.splice(0).forEach(fn=>fn()); restoreTracks();
    host.remove();outer?.remove();
    if (globalThis.KoeNativeSession?.stop===stop) delete globalThis.KoeNativeSession;
  }
  listen(replace,"change",()=>{
    translationOnly.checked=false;updateToggle();refresh();
  });
  listen(translationOnly,"change",()=>{
    updateToggle();
    if (nativeOnly) applyModes(); else refresh();
  });
  if (choose) listen(choose,"click",()=>{stop();activate();});
  listen(video.textTracks,"change",()=>{if (changedByPlayer()) stop();});
  if (player && typeof MutationObserver==="function") {
    // Observe only the selected player. Cue replacement, CC toggles and
    // ads must release the previous line before the next paint.
    const relevant=".ytp-caption-window-container,.caption-window,.ytp-caption-segment,.ytp-subtitles-button,.plyr__captions,.vjs-text-track-display,[data-plyr=captions]";
    const observer=new MutationObserver(changes=>{
      if (changes.some(change=>{
        const el=change.target.nodeType===1?change.target:change.target.parentElement;
        return el===player.root || el?.closest(relevant) ||
          [...change.addedNodes,...change.removedNodes].some(node=>node.matches?.(relevant) || node.querySelector?.(relevant));
      })) refresh();
    });
    observer.observe(player.root,{subtree:true,childList:true,characterData:true,attributes:true,
      attributeFilter:["class","style","hidden","aria-pressed","aria-disabled","disabled"]});
    cleanup.push(()=>observer.disconnect());
  }
  listen(source,"change",()=>{from.value="";applyTracks();});
  listen(target,"change",()=>{local.value="";applyTracks();});
  for (const el of [local,from]) listen(el,"change",()=>{resetTranslation();checkPack();tick();});
  listen(close,"click",stop);
  listen(toggle,"click",switchCaptions);
  listen(document,"keydown",shortcutKey);
  if (embedded) listen(topDoc,"keydown",shortcutKey);
  listen(minimize,"click",e=>{fold(true);if (e.detail===0) reopen.focus({preventScroll:true});});
  listen(reopen,"click",e=>{fold(false);if (e.detail===0) minimize.focus({preventScroll:true});});
  listen(document,"fullscreenchange",mount);
  for (const {frame,child} of frames) {
    listen(frame.ownerDocument,"fullscreenchange",mount);
    listen(child.defaultView,"pagehide",stop);
    listen(frame,"load",()=>{if (!C.attached(frames)) stop();});
  }
  // Animation frames can stall while the window is covered. Re-read the
  // current line and its position before painting the returning tab.
  let hiddenAt=null;
  listen(document,"visibilitychange",()=>{
    if (document.hidden) {
      hiddenAt=video.currentTime;
      unchangedSince=null;
    } else {
      if (hiddenAt!==null && hiddenAt!==video.currentTime) waitForNewCC();
      hiddenAt=null;
    }
    refresh();
  });
  listen(window,"focus",refresh);
  if (player) listen(video,"timeupdate",poll);
  listen(window,"popstate",refresh);
  listen(window,"pagehide",stop);
  listen(video,"enterpictureinpicture",mount);
  listen(video,"leavepictureinpicture",mount);
  listen(video,"seeking",()=>{waitForNewCC();tick();});
  listen(video,"seeked",tick);
  listen(video,"emptied",()=>{
    if (!inPip() || !samePair()) return endReload();
    pipPair.reloaded=true;
    revision++;
    latestOriginal=latestTranslation="";
  });
  listen(video,"loadedmetadata",()=>{
    if (pipPair?.reloaded && !samePair()) endReload();
  });
  listen(video,"error",()=>{if (pipPair?.reloaded) endReload();});
  for (const track of tracks) listen(track,"cuechange",tick);
  listen(video.textTracks,"removetrack",event=>{if (tracks.includes(event.track)) stop();});
  listen(video.textTracks,"addtrack",({track})=>{
    // addtrack is queued, so a temporary <track> may already be gone.
    if (!C.isCaption(track) || tracks.includes(track) || ![...video.textTracks].includes(track)) return;
    if (pipPair?.reloaded && track.mode==="showing") return endReload();
    if (rendered) {
      status.textContent=t("Captions changed. Reopen Koe to refresh the list.","字幕轨有变化，重新打开 Koe 可刷新列表。");
      return;
    }
    // A player selecting a new language may turn off only showing tracks.
    // Retire the defaults we hid on its behalf now, before a cue gap or
    // Stop can bring them back. Keep observing subsequent player changes.
    if (track.mode==="showing") {
      for (const [old,{before,after}] of held) {
        if (before==="showing" && after==="hidden" && old.mode===after) held.delete(old);
      }
    }
    // Append instead of renumbering the current selections or resetting translation.
    addChoice(track,tracks.length);
    tracks.push(track);
    target.parentNode.hidden=false;
    listen(track,"cuechange",tick);
    if (nativeOnly) applyModes(); else refresh();
  });
  listen(translate,"click",async()=>{
    if (isPreparing||isLocal) {
      const cancelled=isPreparing;
      resetTranslation(); tick();
      status.textContent=cancelled?t("Setup stopped. The browser may keep downloading the pack.","已取消准备。浏览器可能继续下载语言包。"):t("Local translation stopped. Original subtitles remain.","已停止翻译，保留原字幕。");
      translate.textContent=cancelled?t("Try again","重试"):startLabel;
      return;
    }
    if (!local.value||translate.disabled) return;
    if (checking) {resetTranslation();checkPack();return;}
    if (!packState) {checkPack();return;}
    resetTranslation();
    const session=generation;
    isPreparing=true; translate.textContent=t("Cancel preparation","取消准备");
    watchSetup(session);
    status.textContent=t("Preparing on this device…","正在本机准备…");
    try {
      const ready=await translator.prepare(sourceLanguage(),local.value,progress=>{
        if (!active||session!==generation||!Number.isFinite(progress)) return;
        watchSetup(session);
        status.textContent=C.packProgress(progress,t);
      },packState!=="available");
      if (!active||session!==generation||!ready) return;
      clearSlow();
      target.value=""; if (nativeOnly) applyModes();
      packState="available"; isLocal=true; isPreparing=false; revision++;
      updateToggle();
      status.textContent=t("Local translation ready. Captions stay on this device.","本地翻译已开启，字幕只在本机处理。");
      translate.textContent=t("Stop local translation","停止翻译"); tick();
    } catch(error) {
      if (!active||session!==generation) return;
      clearSlow();
      isPreparing=false;
      if (error.code==="confirm") {checkPack();return;}
      if (error.code==="check") packState=null;
      failure(error);
    }
  });
  globalThis.KoeNativeSession={stop,show(){
    // A visible-CC session needs a fresh native adapter from the popup.
    if (!stillWatching()) return false;
    if (rendered && [...video.textTracks].some(track=>C.isCaption(track) && !initialTracks.has(track))) return false;
    cover.release();
    // Opening settings cannot silently move the session to a second movie.
    const available=find();
    if (available.some(candidate=>candidate.video!==video) &&
        (!multiple || (startedPlaying && video.paused && !available[0].video.paused))) {stop();return false;}
    fold(false);return true;
  }};
  mount();applyTracks();position();
  return {ok:true,tracks:tracks.length,adapter:rendered?rendered.kind+"-visible-cc":"native-texttrack"};
  }
})();
