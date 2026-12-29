const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright'), assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),http=require('http'),crypto=require('crypto'),os=require('os');
const root=process.cwd(), source=path.join(root,'extension'), scratch=fs.mkdtempSync(path.join(os.tmpdir(),'koe-qa-')), test=path.join(scratch,'extension-qa-only');
// The normal local suite stops at the confirmation UI. On ephemeral Actions
// runners, also probe Chrome's component service with public fixture text.
// KOE_TEST_READER=1 requires real output. Set it to 0 to skip the probe.
const probe=process.env.KOE_TEST_READER==="1"?"required":
  (process.env.GITHUB_ACTIONS==="true" && process.env.KOE_TEST_READER!=="0"?"optional":null);
const executablePath=process.env.CHROME_TEST || chromium.executablePath();
// Chrome for Testing and Google Chrome can return the same availability
// while receiving different component updates. Use the runner's installed
// Chrome for the native probe only, always with a disposable browser profile.
const runnerChrome='/opt/google/chrome/chrome';
const nativeChrome=process.env.KOE_NATIVE_CHROME ||
  (process.env.GITHUB_ACTIONS==="true" && fs.existsSync(runnerChrome) ? runnerChrome : null);
const sourceManifest=JSON.parse(fs.readFileSync(path.join(source,'manifest.json')));
assert.deepEqual(sourceManifest.permissions,['activeTab','scripting']);assert.equal(sourceManifest.host_permissions,undefined);
fs.mkdirSync(test,{recursive:true});fs.cpSync(source,test,{recursive:true});
const manifest={...sourceManifest,name:'Koe QA-only localhost',host_permissions:['http://127.0.0.1/*'],background:{service_worker:'qa-worker.js'}};
fs.writeFileSync(path.join(test,'manifest.json'),JSON.stringify(manifest));fs.writeFileSync(path.join(test,'qa-worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const mime={'.html':'text/html','.mp4':'video/mp4','.vtt':'text/vtt','.webp':'image/webp'};
const server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(path.join(root,'fixture')+'/')||!fs.existsSync(p)){res.writeHead(404);return res.end()}const b=fs.readFileSync(p);res.setHeader('Accept-Ranges','bytes');res.setHeader('Content-Type',mime[path.extname(p)]||'application/octet-stream');const m=/bytes=(\d+)-(\d*)/.exec(req.headers.range||'');if(m){const start=Number(m[1]),end=m[2]?Math.min(Number(m[2]),b.length-1):b.length-1;res.writeHead(206,{'Content-Range':'bytes '+start+'-'+end+'/'+b.length,'Content-Length':end-start+1});res.end(b.subarray(start,end+1))}else{res.setHeader('Content-Length',b.length);res.end(b)}});
const idFor=p=>crypto.createHash('sha256').update(p).digest('hex').slice(0,32).replace(/[0-9a-f]/g,x=>String.fromCharCode(97+parseInt(x,16)));
async function panelAccess(ctx,page,preferReader=true){
 const cdp=await ctx.newCDPSession(page);
 async function node(sel){
   const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});
   const find=(n,readerOnly)=>{
     const shadow=n.shadowRoots?.find(r=>r.shadowRootType==='closed');
     if(shadow && Boolean(n.attributes?.includes('data-koe-reader'))===readerOnly)return shadow;
     for(const child of n.children||[]){const result=find(child,readerOnly);if(result)return result;}
   };
   const shadow=find(root,preferReader)||find(root,!preferReader);assert(shadow,'closed shadow not found');
   const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:shadow.nodeId,selector:sel});
   assert(nodeId,sel);return (await cdp.send('DOM.resolveNode',{nodeId})).object.objectId;
 }
 async function call(sel,fn,args=[]){const objectId=await node(sel);const r=await cdp.send('Runtime.callFunctionOn',{objectId,functionDeclaration:fn,arguments:args.map(value=>({value})),returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
 return call;
}
async function run(){
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/fixture/index.html';
 let ctx,recording;
 try{
 // Chrome's official toolbar-action emulation uses an ephemeral debugging pipe.
 // Load the unmodified extension without any QA worker or site grant.
 const chromePath=(probe && nativeChrome) || executablePath;
 const ignoreDefaultArgs=['--disable-extensions'];
 if(probe) {
   ignoreDefaultArgs.push('--disable-background-networking','--disable-component-update','--disable-component-extensions-with-background-pages');
   console.log('Native probe browser:',chromePath===nativeChrome?'installed Chrome':'test browser');
 }
 // Use the sandbox supplied by the runner's standard Google Chrome install.
 const chromiumSandbox=chromePath===runnerChrome && process.env.GITHUB_ACTIONS==="true";
 ctx=await chromium.launchPersistentContext(path.join(scratch,'exact'),{headless:true,locale:"en-US",executablePath:chromePath,
   chromiumSandbox,ignoreDefaultArgs,args:['--enable-unsafe-extension-debugging']});
 const session=await ctx.browser().newBrowserCDPSession();
 const loaded=await session.send('Extensions.loadUnpacked',{path:source});
 assert.equal(loaded.id,idFor(source));
 await session.detach();
 const p=await ctx.newPage();await p.goto('chrome-extension://'+idFor(source)+'/popup.html');assert.match(await p.title(),/Koe/);
 const initial=await p.evaluate(async()=>({
   granted:(await chrome.permissions.getAll()).origins || [],
   optional:chrome.runtime.getManifest().optional_host_permissions,
   languages:document.querySelector('#from').options.length
 }));
 assert.deepEqual(initial,{granted:[],optional:['https://api.cognitive.microsofttranslator.com/*'],languages:39});
 console.log('PASS production MV3 loads with activeTab+scripting, 39 native choices and zero granted hosts');
 await p.close();
 const tab=await ctx.newPage();
 tab.setDefaultTimeout(6000);
 await require('./qa-native-reader.cjs')({ctx,page:tab,url,extensionId:idFor(source),call:await panelAccess(ctx,tab),probe});
 await ctx.close();ctx=null;
 ctx=await chromium.launchPersistentContext(path.join(scratch,'localhost'),{headless:true,
   ignoreDefaultArgs:['--disable-extensions',...(process.env.KOE_TEST_MODEL?['--disable-background-networking','--disable-component-update']:[])],
   locale:"en-US",executablePath,...(process.env.KOE_RECORD_VIDEO?{recordVideo:{dir:path.join(root,'qa-video'),size:{width:1280,height:720}}}:{}),args:['--enable-unsafe-extension-debugging']});
 // Use the same unpacked loading path as the production check above.
 const qaPath=fs.realpathSync(test);
 const qaSession=await ctx.browser().newBrowserCDPSession();
 try {
   const qaLoaded=await qaSession.send('Extensions.loadUnpacked',{path:qaPath});
   assert.equal(qaLoaded.id,idFor(qaPath));
 } finally { await qaSession.detach(); }
 const page=await ctx.newPage();recording=page.video();page.setDefaultTimeout(5000);await page.goto(url);await page.waitForFunction(()=>document.querySelector('video').readyState>=2);
 const isQA=w=>w.url()==='chrome-extension://'+idFor(qaPath)+'/qa-worker.js';
 const worker=ctx.serviceWorkers().find(isQA)||await ctx.waitForEvent('serviceworker',{predicate:isQA,timeout:10000});
 const result=await worker.evaluate(async url=>{const [tab]=await chrome.tabs.query({url});if(!tab)throw Error('No fixture tab');await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js']});return (await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']}))[0].result;},url);
 console.log(result);assert.equal(result.adapter,'native-texttrack');assert.equal(result.tracks,2);
 const translation=await worker.evaluate(async url=>{const [tab]=await chrome.tabs.query({url});return (await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{let out={api:typeof globalThis.Translator};if(out.api!=='undefined'){for(const to of ['zh','zz-invalid']){try{out[to]=await Translator.availability({sourceLanguage:'en',targetLanguage:to});}catch(e){out[to]=String(e);}}}return out;}}))[0].result;},url);
 console.log('TRANSLATOR AVAILABILITY',translation);

 const call=await panelAccess(ctx,page,false);
 if(process.env.KOE_RECORD_VIDEO)await new Promise(r=>setTimeout(r,900));
 await call('#target','function(v){this.value=v;this.dispatchEvent(new Event("change",{bubbles:true}));}', ['1']);
 if(process.env.KOE_RECORD_VIDEO)await new Promise(r=>setTimeout(r,900));
 await page.evaluate(async()=>{const v=document.querySelector('video');v.currentTime=2.6;await new Promise(r=>v.addEventListener('seeked',r,{once:true}))});
 await new Promise(r=>setTimeout(r,350));
 assert.match(await call('.original','function(){return this.textContent}'),/learning/);
 assert.match(await call('.secondary','function(){return this.textContent}'),/学习/);
 assert.deepEqual(await page.evaluate(()=>[...document.querySelector('video').textTracks].map(t=>t.mode)),['hidden','hidden']);
 await page.screenshot({path:'extension-fixture.png'});
 // Both sessions live in the same extension world but own independent state.
 // Only this QA worker supplies deterministic output; no model is downloaded.
 const reading=await worker.evaluate(async url=>{
   const [tab]=await chrome.tabs.query({url});
   const target={tabId:tab.id};
   await chrome.scripting.executeScript({target,files:['core.js','reader.js','page-dom.js','source-pool.js','page-session.js','lookup.js', 'page.js']});
   return (await chrome.scripting.executeScript({target,func:()=>{
     const local={availability:async()=>'available',create:async()=>({translate:async text=>'测试 '+text})};
     return globalThis.KoeStartPage({from:'en',to:'zh',scope:'article',mode:'dual'},local);
   }}))[0].result;
 },url);
 assert.ok(reading?.ok);
 await page.locator('h1 [data-koe-line]').waitFor();
 assert.match(await page.locator('h1 [data-koe-line]').innerText(),/测试/);
 // Capture the actual keydown so the test can inspect cancellation after dispatch.
 await page.evaluate(()=>{
   window.addEventListener('keydown',e=>{window.lastKey=e;},true);
   const input=document.createElement('input');
   input.id='typing';
   document.body.append(input);
   input.focus({preventScroll:true});
 });
 async function press(key,handled){
   await page.keyboard.press(key);
   assert.deepEqual(await page.evaluate(()=>[window.lastKey.code,window.lastKey.defaultPrevented]),
     ['Key'+key.slice(-1).toUpperCase(),handled],key);
 }
 async function checkLines(both){
   const [target,original,second]=await call('.secondary',`function(){
     const root=this.getRootNode(), first=root.querySelector('.original');
     return [root.querySelector('#target').value,!first.hidden&&first.textContent,!this.hidden&&this.textContent];
   }`);
   assert.equal(target,'1');
   assert.match(original,/learning/);
   if(both)assert.match(second,/学习/);
   else assert.equal(second,false);
 }
 await press('Alt+l',false);
 await page.evaluate(()=>document.querySelector('#typing').remove());
 await call('#target','function(){this.focus()}');
 await press('Alt+l',false);
 await call('#target','function(){this.blur()}');
 const reader=await panelAccess(ctx,page);
 await reader('.edit','function(){this.click()}');
 await reader('.fields input','function(){this.focus()}');
 await press('Alt+l',false);
 await page.keyboard.press('Escape');
 await press('Alt+k',false);
 await press('c',false);
 assert.ok(await page.evaluate(()=>{
   const event=flags=>new KeyboardEvent('keydown',{bubbles:true,cancelable:true,altKey:true,code:'KeyL',key:'l',...flags});
   const consumed=event({});
   consumed.preventDefault();
   document.body.dispatchEvent(consumed);
   return [{repeat:true},{isComposing:true},{keyCode:229},{shiftKey:true},{ctrlKey:true},{metaKey:true}]
     .every(flags=>document.body.dispatchEvent(event(flags)));
 }));
 await checkLines(true);
 // Inserting translation lines above the paused player changes its Y position.
 // Verify the overlay has followed that layout before measuring the toggle.
 await page.locator('main > p [data-koe-line]').waitFor();
 const aligned=()=>call('.caption',`function(){
   const video=document.querySelector('video').getBoundingClientRect();
   const baseline=video.bottom-Math.max(54,video.height*.12);
   return Math.abs(this.getBoundingClientRect().bottom-baseline)<.5;
 }`);
 const deadline=Date.now()+3000;
 while(!await aligned() && Date.now()<deadline) await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
 assert.ok(await aligned(),'captions must follow the translated article layout');
 const initialTop=await call('.original','function(){return this.getBoundingClientRect().top}');
 await call('#minimize','function(){this.click()}');
 const toggle=await call('#toggle',`function(){
   const r=this.getBoundingClientRect();
   return this.getRootNode().querySelectorAll('#toggle').length===1 && r.width && r.height &&
     [r.left+r.width/2,r.top+r.height/2];
 }`);
 assert.ok(toggle,'a single second-line button stays visible with settings folded');
 await page.mouse.click(...toggle);
 assert.equal(await call('.original','function(){return this.getBoundingClientRect().top}'),initialTop);
 await call('#reopen','function(){this.click()}');
 await checkLines(false);
 await page.keyboard.press('Alt+j');
 assert.equal(await page.locator('h1 [data-koe-line]').count(),0);
 await checkLines(false);
 await press('Alt+l',true);
 await checkLines(true);
 assert.equal(await page.locator('h1 [data-koe-line]').count(),0);
 await page.keyboard.press('Alt+j');
 assert.match(await page.locator('h1 [data-koe-line]').innerText(),/测试/);
 await checkLines(true);
 console.log('PASS second-line button, independent Alt+L and Alt+J, typing and player shortcuts');
 assert.equal(await worker.evaluate(async url=>{
   const [tab]=await chrome.tabs.query({url});
   return (await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
     globalThis.KoePage.stop();
     return globalThis.KoeNativeSession.show() && !globalThis.KoePage;
   }}))[0].result;
 },url),true);
 assert.equal(await page.locator('[data-koe-line],[data-koe-reader]').count(),0);
 assert.equal(await page.locator('h1').innerText(),'A quiet garden');
 assert.match(await call('.secondary','function(){return this.textContent}'),/学习/);
 console.log('PASS isolated page scripts, reading and native captions together, independent restore');
 // Check both forms of fullscreen against the real browser top layer.
 for(const selector of ['main','video']){
   await page.evaluate(async selector=>{await document.querySelector(selector).requestFullscreen();},selector);
   try {
     await page.waitForFunction(selector=>{
       const full=document.fullscreenElement;
       if(!full?.matches(selector))return false;
       if(selector==='video')return [...full.textTracks].every(t=>t.mode==='showing'&&t.activeCues?.length===1);
       const host=full.lastElementChild;
       return host?.localName==='div'&&host.getBoundingClientRect().width>0;
     },selector);
     if(selector==='video'){
       const cues=await page.evaluate(()=>[...document.fullscreenElement.textTracks].map(t=>t.activeCues[0].text));
       assert.match(cues[0],/learning/);
       assert.match(cues[1],/学习/);
       assert.equal(await call('.caption','function(){return this.hidden}'),true);
       const modes=()=>page.evaluate(()=>[...document.fullscreenElement.textTracks].map(t=>t.mode));
       await press('Alt+l',true);
       assert.deepEqual(await modes(),['showing','hidden']);
       await press('Alt+l',true);
       assert.deepEqual(await modes(),['showing','showing']);
     }else{
       assert.equal(await call('.panel','function(){const r=this.getBoundingClientRect();return this.getRootNode().host===document.elementFromPoint(r.left+20,r.top+20)}'),true);
       assert.match(await call('.original','function(){return this.innerText}'),/learning/);
       assert.match(await call('.secondary','function(){return this.innerText}'),/学习/);
     }
   } finally {
     await page.evaluate(()=>document.exitFullscreen());
     await page.waitForFunction(()=>!document.fullscreenElement&&document.documentElement.lastElementChild.localName==='div'&&[...document.querySelector('video').textTracks].every(t=>t.mode==='hidden'));
   }
   assert.deepEqual(await page.evaluate(()=>[...document.querySelector('video').textTracks].map(t=>t.mode)),['hidden','hidden']);
   await checkLines(true);
   console.log('PASS fullscreen enter and return:',selector);
 }
 // A source-track switch must not reveal the previous native default CC.
 await call('#source','function(v){this.value=v;this.dispatchEvent(new Event("change",{bubbles:true}));}', ['1']);
 assert.deepEqual(await page.evaluate(()=>[...document.querySelector('video').textTracks].map(t=>t.mode)),['hidden','hidden']);
 assert.match(await call('.original','function(){return this.textContent}'),/学习/);
 assert.equal(await call('.secondary','function(){return this.hidden}'),true);
 assert.equal(await call('#toggle','function(){return this.hidden}'),true);
 await press('Alt+l',false);
 await page.screenshot({path:'extension-original-only.png'});
 if(process.env.KOE_RECORD_VIDEO)await new Promise(r=>setTimeout(r,1100));
 await call('#source','function(v){this.value=v;this.dispatchEvent(new Event("change",{bubbles:true}));}', ['0']);
 await call('#target','function(v){this.value=v;this.dispatchEvent(new Event("change",{bubbles:true}));}', ['1']);
 console.log('PASS source switching and original-only mode without duplicate native captions');
 if(process.env.KOE_RECORD_VIDEO){
   await page.evaluate(()=>document.querySelector('video').play());
   await new Promise(r=>setTimeout(r,1300));
   await page.evaluate(()=>document.querySelector('video').pause());
   await new Promise(r=>setTimeout(r,500));
 }
 async function chooseLocalChinese(){
   await call('#local','function(v){this.value=v;this.dispatchEvent(new Event("change",{bubbles:true}));}', ['zh']);
   const deadline=Date.now()+10000;
   while(await call('#translate','function(){return this.hidden||this.disabled}')){
     if(Date.now()>deadline)throw Error(await call('.status','function(){return this.textContent}'));
     await new Promise(r=>setTimeout(r,50));
   }
 }
 if(process.env.KOE_TEST_CANCEL && translation.api==='function' && translation.zh!=='unavailable'){
   await chooseLocalChinese();
   async function clickTranslate(){const rect=await call('#translate','function(){const r=this.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}');await page.mouse.click(rect.x,rect.y);}
   await clickTranslate();await new Promise(r=>setTimeout(r,900));
   const label=await call('#translate','function(){return this.textContent}');
   assert.match(label,/Cancel preparation|Stop local translation/);
   await clickTranslate();assert.match(await call('.status','function(){return this.textContent}'),/stopped/);
   assert.match(await call('.original','function(){return this.textContent}'),/Koe|learning|window/);
   await page.screenshot({path:'extension-local-cancel.png'});
   console.log('PASS real mouse gesture starts then cancels local model; native original remains');
 }
 if(process.env.KOE_TEST_MODEL && translation.api==='function' && translation.zh!=='unavailable'){
   // Genuine mouse activation on the extension UI, never on a user's normal profile.
   await chooseLocalChinese();
   const rect=await call('#translate','function(){const r=this.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}');
   await page.mouse.click(rect.x,rect.y);
   const deadline=Date.now()+90000;let prior='';
   while(Date.now()<deadline){
     const status=await call('.status','function(){return this.textContent}');
     if(status!==prior){console.log('LOCAL MODEL:',status);prior=status;}
     if(status.includes('Local translation ready')) {
       await page.evaluate(async()=>{const v=document.querySelector('video');v.currentTime=2.6;await new Promise(r=>v.addEventListener('seeked',r,{once:true}))});
       await new Promise(r=>setTimeout(r,1500));
       const result=await call('.secondary','function(){return this.textContent}');
       console.log('LOCAL OUTPUT:',JSON.stringify(result));
       if(result){await page.screenshot({path:'extension-local-model.png'});console.log('PASS real local model produced text for synthetic caption');}
       else console.log('INCOMPLETE local model had no output');
       break;
     }
     if(!status.includes('Preparing')&&!status.includes('Downloading')){console.log('BLOCKED local model:',status);break;}
     await new Promise(r=>setTimeout(r,3000));
   }
   if(Date.now()>=deadline)console.log('BLOCKED local model: 90s bounded preparation timeout');
 }

 await call('#minimize','function(){this.click()}');assert.equal(await call('.panel','function(){return this.hidden}'),true);
 if(process.env.KOE_RECORD_VIDEO)await new Promise(r=>setTimeout(r,900));
 await call('#reopen','function(){this.click()}');assert.equal(await call('.panel','function(){return this.hidden}'),false);
 if(process.env.KOE_RECORD_VIDEO)await new Promise(r=>setTimeout(r,700));
 await call('.close','function(){this.click()}');
 await press('Alt+l',false);
 assert.deepEqual(await page.evaluate(()=>[...document.querySelector('video').textTracks].map(t=>t.mode)),['showing','disabled']);
 if(process.env.KOE_RECORD_VIDEO)await new Promise(r=>setTimeout(r,900));
 // A captionless video must fail clearly rather than silently invoke ASR.
 await page.evaluate(()=>document.querySelectorAll('video track').forEach(track=>track.remove()));
 const noCaptions=await worker.evaluate(async url=>{const [tab]=await chrome.tabs.query({url});return (await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']}))[0].result;},url);
 assert.equal(noCaptions.ok,false);assert.match(noCaptions.reason,/No visible video|No accessible subtitle/);
 console.log('PASS captionless video returns a clear unsupported result; no audio capture');
 console.log('PASS real extension scripts, closed-shadow UI, native tracks + seek, minimize/reopen, native restoration; QA-only loopback host grant for the coexistence and fullscreen tests.');
 }finally{
   try {
     const recordedPath=recording?await recording.path():null;
     if(ctx)await ctx.close();
     if(recordedPath)fs.copyFileSync(recordedPath,path.join(root,'koe-extension-operation.webm'));
   } finally {
     server.close();fs.rmSync(scratch,{recursive:true,force:true});
   }
 }
}
run().catch(e=>{console.error(e);server.close();process.exitCode=1})
