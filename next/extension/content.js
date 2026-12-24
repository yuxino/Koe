(() => {
  "use strict";
  globalThis.KoeNativeSession?.stop();
  const C=globalThis.KoeNativeCore;
  const nativeVideo=C.chooseVideo(document.querySelectorAll("video"));
  const youtube=nativeVideo ? null : C.youtubeAdapter(document, location.hostname);
  const video=nativeVideo || youtube?.video;
  if (!video) return {ok:false, reason:"No visible video with accessible native subtitle tracks was found. Try enabling the site's captions first."};
  const tracks=youtube?[youtube.track]:[...video.textTracks].filter(C.isCaption);
  if (!tracks.length) return {ok:false,reason:"No accessible subtitle track. Koe does not transcribe audio."};
  const host=document.createElement("div");
  const root=host.attachShadow({mode:"closed"});
  root.innerHTML=`<style>
:host{all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;font-family:system-ui,sans-serif;color:#fff}
.panel{position:absolute;pointer-events:auto;box-sizing:border-box;width:min(310px,calc(100vw - 20px));top:16px;right:16px;padding:12px 14px;border-radius:16px;background:#181724f5;color:#fbfafc;box-shadow:0 6px 30px #0003;font-size:13px;line-height:1.45}
.title{display:flex;gap:8px;align-items:center;justify-content:space-between;font-weight:700;font-size:15px}.title strong{letter-spacing:.01em}
label{display:block;margin:9px 0 3px;color:#dad4e6}
select,button{font:inherit;border:1px solid #ffffff36;color:inherit;background:#312d42;border-radius:8px;padding:7px;box-sizing:border-box}
select{width:100%;cursor:pointer}button{cursor:pointer}button:focus-visible,select:focus-visible{outline:2px solid #c0adff;outline-offset:2px}.close{padding:2px 7px;background:transparent;font-size:18px}
.actions{display:flex;align-items:center;gap:6px;margin-top:10px}.primary{background:#bfa6ff;color:#201634;font-weight:650;flex:1;border:none}
.status{color:#cdc2e4;font-size:11px;margin-top:7px;min-height:1.4em}
.caption{display:flex;align-items:center;justify-content:end;flex-direction:column;gap:4px;position:absolute;transform:translateY(-100%);text-align:center;pointer-events:none;padding:0 12px;box-sizing:border-box}
.line{font-weight:650;font-size:clamp(16px,3vw,28px);line-height:1.3;color:#fff;white-space:pre-wrap;overflow-wrap:anywhere;max-width:96%;-webkit-text-stroke:.3px #222;text-shadow:0 1px 3px #000,0 0 7px #0009}
.secondary{font-size:clamp(15px,2.5vw,24px);color:#fff1c5}
[hidden]{display:none!important}
</style>
<div class="panel">
<div class="title"><strong>Koe · Subtitles</strong><button class="close" aria-label="Stop Koe">×</button></div>
<label for="source">Original</label><select id="source"></select>
<label for="target">Second language</label><select id="target"><option value="">None</option></select>
<div id="from-row" hidden><label for="from">Original subtitle language</label><select id="from"><option value="">Select the active CC language</option><option value="zh">中文</option><option value="zh-Hant">繁體中文</option><option value="en">English</option><option value="ja">日本語</option><option value="ko">한국어</option><option value="es">Español</option><option value="fr">Français</option><option value="de">Deutsch</option><option value="pt">Português</option></select></div><label for="local">Or translate locally</label><select id="local"><option value="">Select a language</option><option value="zh">中文</option><option value="zh-Hant">繁體中文</option><option value="en">English</option><option value="ja">日本語</option><option value="ko">한국어</option><option value="es">Español</option><option value="fr">Français</option><option value="de">Deutsch</option><option value="pt">Português</option></select>
<div class="actions"><button class="primary" id="translate">Prepare local translation</button><button id="minimize">Hide</button></div>
<div class="status" role="status">Existing subtitles only. No audio capture.</div>
</div><div class="caption" aria-live="off"><div class="line original" hidden></div><div class="line secondary" hidden></div></div>
<button id="reopen" aria-label="Open Koe settings" hidden style="position:absolute;top:12px;right:12px;pointer-events:auto;background:#181724ef;color:#fff;border-radius:20px;padding:6px 14px">Koe</button>`;
  const q=s=>root.querySelector(s);
  const source=q("#source"), target=q("#target"), local=q("#local"), from=q("#from"), translate=q("#translate");
  if (youtube) { q("#from-row").hidden=false; target.disabled=true; }
  const status=q(".status"), caption=q(".caption"), original=q(".original"), second=q(".secondary");
  const panel=q(".panel"), reopen=q("#reopen");
  let restore=[], cleanup=[], active=true, isLocal=false, isPreparing=false, frame=0, revision=0;
  let latestOriginal="", latestTranslation="", translationBusy=false, localGeneration=0, attemptedRevision=-1;
  const translator=C.createLocalTranslator(globalThis.Translator);
  function listen(node,event,fn,opts) { node.addEventListener(event,fn,opts); cleanup.push(()=>node.removeEventListener(event,fn,opts)); }
  function addOption(select,value,label) {
    const option=document.createElement("option"); option.value=value; option.textContent=label; select.append(option);
  }
  tracks.forEach((track,index)=>{ addOption(source,String(index),C.trackLabel(track)); addOption(target,String(index),C.trackLabel(track)); });
  source.value=String(Math.max(0,tracks.findIndex(track=>track.mode==="showing")));
  function selected(select) { return select.value === "" ? null : tracks[Number(select.value)] || null; }
  function show(node,text) { if (node.textContent!==text) node.textContent=text; node.hidden=!text; }
  function resetTranslation() {
    isLocal=false; isPreparing=false; localGeneration++; translationBusy=false; translator.dispose(); latestOriginal=""; latestTranslation=""; attemptedRevision=-1;
    translate.disabled=false; translate.textContent="Prepare local translation";
  }
  // Suppress any currently visible native captions, including a previously
  // selected default track. Restore only our own mode changes on stop.
  function hideNativeTracks(...selectedTracks) {
    if (youtube) return;
    for (const track of new Set([...selectedTracks, ...tracks.filter(t => t.mode === "showing")].filter(Boolean))) {
      restore.push(C.setHidden(track));
    }
  }
  function applyTracks() {
    revision++; restore.splice(0).reverse().forEach(fn=>fn()); resetTranslation();
    if (source.value===target.value) target.value="";
    hideNativeTracks(selected(source),selected(target));
    status.textContent=youtube?"Turn on YouTube CC, then choose its language and prepare local translation.":"Existing subtitles only. No audio capture.";
    tick();
  }
  function tick() {
    if (!active) return;
    const current=C.cueText(selected(source));
    show(original,youtube?"":current);
    if (!isLocal) { show(second,C.cueText(selected(target))); return; }
    if (latestOriginal !== current) {
      latestOriginal=current; latestTranslation=""; revision++;
    }
    show(second,latestTranslation);
    if (!current || latestTranslation || translationBusy || attemptedRevision === revision) return;
    const expected=revision, generation=localGeneration;
    translationBusy=true; attemptedRevision=expected;
    translator.translate(current).then(result=>{
      if (active && revision===expected && generation===localGeneration) {
        latestTranslation=result; show(second,result);
      }
    }).catch(()=>{
      if (active && generation===localGeneration) {
        resetTranslation(); status.textContent="Translation unavailable; original subtitles remain.";
      }
    }).finally(()=>{ if (generation===localGeneration) translationBusy=false; });
  }
  let lastPosition="", lastPoll=0;
  function position() {
    if (!active) return;
    if (!video.isConnected) { stop(); return; }
    const now=performance.now();
    if (now-lastPoll<120) { frame=requestAnimationFrame(position); return; }
    lastPoll=now;
    const bounds=video.getBoundingClientRect();
    const nativeTop=youtube?.captionTop();
    const top=Number.isFinite(nativeTop)?Math.max(bounds.top+48,nativeTop-8):Math.max(bounds.top+48,bounds.bottom-Math.max(46,bounds.height*.12));
    const nextPosition=[bounds.left,bounds.width,top].join(",");
    if (nextPosition!==lastPosition) {
      lastPosition=nextPosition;
      caption.style.left=bounds.left+"px"; caption.style.width=bounds.width+"px";
      caption.style.top=top+"px";
    }
    const hidden=!bounds.width || !bounds.height || bounds.bottom<=0 || bounds.top>=innerHeight;
    caption.hidden=hidden;
    tick();
    frame=requestAnimationFrame(position);
  }
  function mount() {
    const full=document.fullscreenElement;
    (full && full.contains(video) && full !== video ? full : document.documentElement).append(host);
  }
  function stop() {
    if (!active) return;
    active=false; revision++; resetTranslation(); cancelAnimationFrame(frame);
    cleanup.splice(0).forEach(fn=>fn()); restore.splice(0).reverse().forEach(fn=>fn());
    host.remove(); if (globalThis.KoeNativeSession?.stop===stop) delete globalThis.KoeNativeSession;
  }
  listen(source,"change",applyTracks);listen(target,"change",applyTracks);
  listen(local,"change",()=>{ resetTranslation(); tick(); });
  listen(from,"change",()=>{resetTranslation();tick();});
  listen(q(".close"),"click",stop);
  listen(q("#minimize"),"click",()=>{panel.hidden=true;reopen.hidden=false;});
  listen(reopen,"click",()=>{panel.hidden=false;reopen.hidden=true;});
  listen(document,"fullscreenchange",mount);
  listen(video,"seeked",tick);
  listen(video,"emptied",stop);
  for (const track of tracks) listen(track,"cuechange",tick);
  listen(video.textTracks,"removetrack",stop);
  listen(video.textTracks,"addtrack",()=>{ status.textContent="Subtitle tracks changed. Reopen Koe to refresh the list."; });
  listen(translate,"click",async()=>{
    if (isPreparing || isLocal) {
      resetTranslation(); tick(); status.textContent="Local translation stopped. Original subtitles remain."; return;
    }
    if (!local.value) { status.textContent="Choose the local target language first."; return; }
    resetTranslation(); const generation=localGeneration;
    const lang=youtube?from.value:selected(source)?.language;
    if (!lang) { status.textContent="The original subtitle has no language tag."; return; }
    isPreparing=true; translate.textContent="Cancel preparation"; status.textContent="Preparing the browser's local language model…";
    try {
      const ready=await translator.prepare(lang,local.value,p=>{
        if (active&&generation===localGeneration) status.textContent="Downloading language model "+Math.round(p*100)+"%";
      });
      if (!active||generation!==localGeneration||!ready) return;
      target.value=""; // Restore an old secondary track, if any.
      restore.splice(0).reverse().forEach(fn=>fn()); hideNativeTracks(selected(source));
      isLocal=true;isPreparing=false;latestOriginal="";latestTranslation="";revision++;
      status.textContent="Local translation ready. No subtitle text leaves Koe.";
      translate.textContent="Stop local translation"; tick();
    } catch (error) {
      if (active&&generation===localGeneration) status.textContent=error.message || "Unable to prepare local translation.";
    } finally { if (active&&generation===localGeneration) { isPreparing=false; if(!isLocal) translate.textContent="Prepare local translation"; } }
  });
  globalThis.KoeNativeSession={stop};
  mount();applyTracks();position();
  return {ok:true,tracks:tracks.length,adapter:youtube?"youtube-visible-cc":"native-texttrack"};
})();
