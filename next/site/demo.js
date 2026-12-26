(() => {
  // Preserve the visited section across the static localized pages.
  for(const link of document.querySelectorAll('[data-locale-link]')){
    link.addEventListener('click',()=>{
      const hash=location.hash;
      if(['#demo','#privacy','#faq','#main'].includes(hash))link.href=new URL(link.getAttribute('href').split('#')[0]+hash,location.href).href;
    });
  }
  const mobileNav=document.querySelector('.mobile-nav');
  if(mobileNav){
    mobileNav.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{mobileNav.open=false;}));
    mobileNav.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&mobileNav.open){mobileNav.open=false;mobileNav.querySelector('summary').focus();}
    });
    document.addEventListener('click',event=>{if(mobileNav.open&&!mobileNav.contains(event.target))mobileNav.open=false;});
  }
  const root=document.querySelector('[data-demo]');
  if(!root) return;
  const video=root.querySelector('video'), range=root.querySelector('input[type=range]');
  const original=root.querySelector('[data-original]'), translated=root.querySelector('[data-translated]');
  const play=root.querySelector('[data-play]'), time=root.querySelector('[data-time]'), status=root.querySelector('[data-status]');
  const originalButton=root.querySelector('[data-mode=original]'), dualButton=root.querySelector('[data-mode=dual]');
  const secondTrackStatus=root.querySelector('[data-track-status]');
  const core=globalThis.KoeNativeCore;
  let dual=true, started=false;
  const strings= document.documentElement.lang==="zh-CN" ? {
    dual:"原文和第二轨均来自示例视频自带的 VTT 字幕。", original:"现在仅显示原文。切换回双语，不会打断播放。",
    pause:"暂停示例视频",play:"播放示例视频",available:"已选中",hidden:"未选中",error:"示例视频无法播放；可以阅读静态字幕示例。"
  } : {
    dual:"Both lines come from the example video's own VTT tracks.", original:"Original only. Switch back to dual without interrupting playback.",
    pause:"Pause sample video",play:"Play sample video",available:"Selected",hidden:"Not selected",error:"The sample could not play; the static subtitle example is still available."
  };
  const playIcon=play.querySelector('[data-play-icon]');
  const pauseIcon=play.querySelector('[data-pause-icon]');
  function text(node,value){if(node.textContent!==value)node.textContent=value;node.hidden=!value;}
  function mode(value){
    dual=value==="dual";originalButton.setAttribute("aria-pressed",String(!dual));dualButton.setAttribute("aria-pressed",String(dual));
    translated.hidden=!dual||!translated.textContent;secondTrackStatus.textContent=dual?strings.available:strings.hidden;
    status.textContent=dual?strings.dual:strings.original;
  }
  function currentTrack(language){return [...video.textTracks].find(track=>track.language===language);}
  for(const t of video.textTracks){t.mode='hidden';t.addEventListener('cuechange',render);}
  function render(){
    if (started) {
      const en=core?.cueText(currentTrack('en'))||"";
      const zh=core?.cueText(currentTrack('zh'))||"";
      text(original,en);text(translated,zh);
      // Keep hidden state tied to the actual current mode and cue.
      translated.hidden=!dual||!zh;
    }
    const elapsed=Math.floor(video.currentTime||0),duration=Number.isFinite(video.duration)?Math.floor(video.duration):6;
    time.textContent='0:'+String(elapsed).padStart(2,'0')+' / 0:'+String(duration).padStart(2,'0');
    range.value=String(video.currentTime||0);
  }
  originalButton.addEventListener('click',()=>{mode('original');if(started)render();});
  dualButton.addEventListener('click',()=>{mode('dual');if(started)render();});
  function setPlaying(){
    const active=!video.paused&&!video.ended;
    playIcon.hidden=active;pauseIcon.hidden=!active;play.setAttribute('aria-label',active?strings.pause:strings.play);
  }
  video.addEventListener('play',()=>{started=true;setPlaying();render();});
  video.addEventListener('pause',setPlaying);
  video.addEventListener('ended',setPlaying);
  video.addEventListener('loadedmetadata',()=>{range.max=String(video.duration);render();});
  video.addEventListener('timeupdate',render);
  video.addEventListener('seeked',()=>{started=true;render();});
  video.addEventListener('error',()=>{status.textContent=strings.error;});
  play.addEventListener('click',()=>{
    if(!video.paused&&!video.ended){video.pause();return;}
    if(video.ended){video.currentTime=0;}
    video.play().catch(()=>{status.textContent=strings.error;});
  });
  range.addEventListener('input',()=>{started=true;video.currentTime=Number(range.value);render();});
  mode('dual');setPlaying();
})();
