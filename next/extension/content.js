(() => {
  "use strict";
  globalThis.KoeNativeSession?.stop();
  const C=globalThis.KoeNativeCore;
  const zh=/^zh(?:-|$)/i.test(navigator.language);
  const t=(en,cn)=>zh?cn:en;
  const player=C.youtubeAdapter(document,location.hostname);
  const watchKey=()=>player && [location.pathname,new URLSearchParams(location.search).get("v")].join(":");
  const initialWatch=watchKey();
  const nativeVideo=C.chooseVideo(player?[player.video]:document.querySelectorAll("video"));
  const youtube=nativeVideo ? null : player;
  const video=nativeVideo || youtube?.video;
  if (!video) return {ok:false,reason:t("No visible video with accessible subtitles. Open the video page and turn on captions first.","没找到可读取的字幕。请在视频原网页打开字幕后重试。")};
  const problems={
    ad:t("Wait for the YouTube ad to finish, then reopen Koe.","等 YouTube 广告结束后再打开 Koe。"),
    missing:t("YouTube captions are unavailable here. Try another video.","此视频暂时没有可用的 YouTube 字幕。请换一个视频试试。"),
    off:t("Turn on CC in YouTube, then reopen Koe.","请先打开 YouTube 的 CC 字幕，再打开 Koe。")
  };
  const problem=player?.problem();
  if (problem==="ad" || (youtube && problem)) return {ok:false,reason:problems[problem]};
  const tracks=youtube?[youtube.track]:[...video.textTracks].filter(C.isCaption);
  if (!tracks.length) return {ok:false,reason:t("No accessible subtitle track. Koe does not transcribe audio.","没有可读取的字幕轨。Koe 不录音转写。")};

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
.caption{display:flex;align-items:center;flex-direction:column;gap:4px;position:absolute;transform:translateY(-100%);text-align:center;pointer-events:none;padding:0 12px;box-sizing:border-box}
.line{font-weight:650;font-size:clamp(16px,3vw,28px);line-height:1.3;color:#fff;white-space:pre-wrap;overflow-wrap:anywhere;max-width:96%;-webkit-text-stroke:.3px #222;text-shadow:0 1px 3px #000,0 0 7px #0009}
.secondary{font-size:clamp(15px,2.5vw,24px);color:#fff1c5}
[hidden]{display:none!important}
`);
  const panel=add(root,"div",{class:"panel"});
  const title=add(panel,"div",{class:"title"});
  add(title,"strong",{},"Koe · "+t("Subtitles","字幕"));
  const minimize=add(title,"button",{id:"minimize"},t("Hide","收起"));
  const close=add(title,"button",{class:"close","aria-label":t("Stop subtitles","停止字幕")},"×");
  const languages=[
    ["zh","简体中文"],["zh-Hant","繁體中文"],["en","English"],["ja","日本語"],
    ["ko","한국어"],["es","Español"],["fr","Français"],["de","Deutsch"],["pt","Português"]
  ];
  function select(id,label,options=[]) {
    const row=add(panel,"div");
    add(row,"label",{for:id},label);
    const el=add(row,"select",{id});
    for (const [value,name] of options) add(el,"option",{value},name);
    return el;
  }
  const source=select("source",t("Original","原文字幕"));
  const target=select("target",t("Second subtitle track","第二条字幕"),[["",t("None","无")]]);
  function addChoice(track,index) {
    const label=C.trackLabel(track);
    for (const el of [source,target]) add(el,"option",{value:String(index)},label);
  }
  tracks.forEach(addChoice);
  source.value=String(Math.max(0,tracks.findIndex(track=>track.mode==="showing")));
  source.parentNode.hidden=!!youtube;
  target.parentNode.hidden=tracks.length<2;
  const from=select("from",youtube?t("YouTube CC language","YouTube CC 字幕语言"):t("Original language","原文语言"),[["",t("Choose a language","选择语言")],...languages]);
  const local=select("local",t("Translate on this device","本地翻译"),[["",t("Off","关闭")],...languages]);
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
  const original=add(caption,"div",{class:"line original"});
  const second=add(caption,"div",{class:"line secondary"});
  const mini=add(root,"div",{class:"mini"});
  const reopen=add(mini,"button",{id:"reopen","aria-label":t("Open Koe settings","打开 Koe 设置")},"Koe");
  reopen.hidden=true;
  const errors={
    unsupported:t("This browser can’t translate here. You can still use the video’s own captions.","当前浏览器无法在此页翻译，仍可使用视频原有的字幕。"),
    unavailable:t("This language pair isn’t available here. Try another language.","当前环境不支持这组语言，请换一种语言。"),
    same:t("Choose a language different from the original.","请选择与原文不同的语言。"),
    invalid:t("Choose the language of the original captions.","请先选择原文字幕的语言。"),
    check:t("Couldn’t check the language pack. Try again.","暂时无法检查语言包，请重试。"),
    download:t("Chrome couldn’t prepare translation. The original captions are still on.","Chrome 未能启动翻译。原字幕仍会显示。"),
    activation:t("Click again to allow the browser to start translation.","请再点一次，让浏览器启动本地翻译。"),
    start:t("Translation didn’t start. Retry or keep watching with the original captions.","翻译未启动。可以重试，或继续看原字幕。")
  };
  let restore=[],cleanup=[],active=true,isLocal=false,isPreparing=false,frame=0,revision=0;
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
    toggleLabel.textContent=originalOnly?t("Show both","恢复双语"):t("Original only","只看原文");
    toggle.title=toggleLabel.textContent+" · "+shortcut;
  }
  function fold(collapsed) {
    panel.hidden=collapsed;
    reopen.hidden=!collapsed;
    (collapsed?mini:switchRow).append(toggle);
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
        event.getModifierState?.("AltGraph") || root.activeElement?.matches("select") ||
        event.composedPath().some(node=>node.isContentEditable ||
          node.matches?.("input,textarea,select,[contenteditable],[role=textbox],[role=searchbox],[role=combobox]"))) return;
    event.preventDefault();
    switchCaptions();
  }
  function resetTranslation() {
    clearSlow();
    generation++; isLocal=false; isPreparing=false; checking=false;
    originalOnly=false; caption.style.paddingBottom=""; updateToggle();
    translator.dispose(); latestOriginal=""; latestTranslation=""; translationBusy=false; attemptedRevision=-1;
    translate.disabled=false; translate.textContent=startLabel;
  }
  function failure(error) {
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
      status.textContent=youtube?t("Only visible YouTube captions are translated.","只翻译 YouTube 正在显示的字幕。"):t("Uses existing captions. No audio capture.","只读现有字幕，不录音。");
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
  function restoreTracks(){restore.splice(0).reverse().forEach(fn=>fn());}
  function applyModes() {
    restoreTracks();
    if (youtube) return;
    const first=selected(source),secondTrack=selected(target);
    const visible=tracks.filter(track=>track.mode==="showing");
    const pip=document.pictureInPictureElement===video;
    for (const track of new Set([first,secondTrack,...visible].filter(Boolean))) {
      const native=nativeOnly && (track===first || (!pip && !originalOnly && track===secondTrack));
      restore.push(C.setMode(track,native?"showing":"hidden"));
    }
  }
  function applyTracks() {
    revision++;
    if (source.value===target.value) target.value="";
    resetTranslation();
    for (const option of target.options) option.disabled=option.value===source.value;
    from.parentNode.hidden=!!C.language(selected(source)?.language);
    applyModes(); checkPack(); tick();
  }
  function stillWatching() {
    if (active && (!video.isConnected || watchKey()!==initialWatch)) stop();
    return active;
  }
  function suspended() { return document.hidden || video.seeking || player?.problem()==="ad"; }
  // YouTube may keep the previous CC nodes through seeked and the first
  // visible frame. A different line can be used immediately. If a seek
  // stayed within the same line, allow it again after a short visible wait.
  let lastCC="",waitingForCC=false,unchangedSince=null;
  function waitForNewCC() {
    waitingForCC=!!lastCC;
    unchangedSince=null;
  }
  function readOriginal() {
    const current=C.cueText(selected(source));
    if (!youtube) return current;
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
  function tick() {
    if (!stillWatching() || nativeOnly) return;
    const pausedCaptions=suspended();
    const current=pausedCaptions?"":readOriginal();
    show(original,youtube?"":current);
    if (!isLocal) {show(second,pausedCaptions||originalOnly?"":C.cueText(selected(target)));return;}
    if (latestOriginal!==current) {latestOriginal=current; latestTranslation=""; revision++;}
    if (originalOnly) {show(second,"");return;}
    show(second,latestTranslation);
    if (!current||latestTranslation||translationBusy||attemptedRevision===revision) return;
    const expected=revision,session=generation;
    translationBusy=true; attemptedRevision=expected;
    // A seek or CC toggle may precede our next animation frame. Check the
    // visible cue again before displaying either a result or an error.
    function stillCurrent() {
      if (!stillWatching() || session!==generation || expected!==revision) return false;
      if (!suspended() && C.cueText(selected(source))===current) return true;
      tick();
      return false;
    }
    translator.translate(current).then(result=>{
      if (stillCurrent()) {
        if (!result) throw new Error("Empty caption translation");
        latestTranslation=result; show(second,result);
      }
    }).catch(()=>{
      if (stillCurrent()) {
        resetTranslation(); failure({code:"start"}); tick();
      }
    }).finally(()=>{
      if (session===generation) {
        translationBusy=false;
        if (expected!==revision) tick();
      }
    });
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
    const nativeTop=youtube?.captionTop();
    const bottom=Number.isFinite(nativeTop)?nativeTop-8:bounds.bottom-Math.max(54,bounds.height*.12);
    const top=Math.max(bounds.top+48,bottom);
    // A narrow window often has space below the video but none beside it.
    const below=window.innerWidth<=600 && bounds.bottom>0 && innerHeight-bounds.bottom>=350;
    const panelTop=below?bounds.bottom+12:16;
    const nextPosition=[bounds.left,bounds.width,top,panelTop].join(",");
    if (nextPosition!==lastPosition) {
      lastPosition=nextPosition;
      panel.style.top=panelTop+"px";
      panel.style.maxHeight="calc(100vh - "+(panelTop+16)+"px)";
      caption.style.left=bounds.left+"px";caption.style.width=bounds.width+"px";caption.style.top=top+"px";
    }
    caption.hidden=!bounds.width||!bounds.height||bounds.bottom<=0||bounds.top>=innerHeight;
    if (player) {
      const issue=player.problem();
      show(notice,youtube||issue==="ad"?problems[issue]||"":"");
    }
    tick();
  }
  function mount() {
    const full=document.fullscreenElement;
    const pip=document.pictureInPictureElement===video;
    const container=full&&full!==video&&full.contains(video)?full:document.documentElement;
    if (host.parentNode!==container) container.append(host);
    // A fullscreen <video> can cover even an open top-layer popover in Ego.
    // Delegate selected native tracks to the player until normal view returns.
    nativeOnly=pip||full===video;
    revision++; attemptedRevision=-1;
    caption.hidden=nativeOnly;
    show(notice,pip?t("In PiP, the browser may hide captions. Return here for both lines.","画中画可能不显示字幕。回到本页可继续看双语字幕。"):"");
    applyModes(); refresh();
  }
  function stop() {
    if (!active) return;
    active=false; revision++; resetTranslation(); cancelAnimationFrame(frame);
    cleanup.splice(0).forEach(fn=>fn()); restoreTracks();
    host.remove();
    if (globalThis.KoeNativeSession?.stop===stop) delete globalThis.KoeNativeSession;
  }
  listen(source,"change",()=>{from.value="";applyTracks();});
  listen(target,"change",()=>{local.value="";applyTracks();});
  for (const el of [local,from]) listen(el,"change",()=>{resetTranslation();checkPack();tick();});
  listen(close,"click",stop);
  listen(toggle,"click",switchCaptions);
  listen(document,"keydown",shortcutKey);
  listen(minimize,"click",e=>{fold(true);if (e.detail===0) reopen.focus({preventScroll:true});});
  listen(reopen,"click",e=>{fold(false);if (e.detail===0) minimize.focus({preventScroll:true});});
  listen(document,"fullscreenchange",mount);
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
  if (youtube) listen(video,"timeupdate",poll);
  listen(window,"pagehide",stop);
  listen(video,"enterpictureinpicture",mount);
  listen(video,"leavepictureinpicture",mount);
  listen(video,"seeking",()=>{waitForNewCC();tick();});
  listen(video,"seeked",tick);
  listen(video,"emptied",stop);
  for (const track of tracks) listen(track,"cuechange",tick);
  listen(video.textTracks,"removetrack",event=>{if (tracks.includes(event.track)) stop();});
  listen(video.textTracks,"addtrack",({track})=>{
    if (!C.isCaption(track) || tracks.includes(track)) return;
    if (youtube) {
      status.textContent=t("Captions changed. Reopen Koe to refresh the list.","字幕轨有变化，重新打开 Koe 可刷新列表。");
      return;
    }
    // Append instead of renumbering the current selections or resetting translation.
    addChoice(track,tracks.length);
    tracks.push(track);
    target.parentNode.hidden=false;
    listen(track,"cuechange",tick);
    if (track.mode==="showing") restore.push(C.setHidden(track));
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
      target.value=""; applyModes();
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
    if (youtube && [...video.textTracks].some(C.isCaption)) return false;
    fold(false);return true;
  }};
  mount();applyTracks();position();
  return {ok:true,tracks:tracks.length,adapter:youtube?"youtube-visible-cc":"native-texttrack"};
})();
