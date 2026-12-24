const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright'), assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),http=require('http'),crypto=require('crypto'),os=require('os');
const root=process.cwd(), source=path.join(root,'extension'), scratch=fs.mkdtempSync(path.join(os.tmpdir(),'koe-qa-')), test=path.join(scratch,'extension-qa-only');
const executablePath=process.env.CHROME_TEST || chromium.executablePath();
const sourceManifest=JSON.parse(fs.readFileSync(path.join(source,'manifest.json')));
assert.deepEqual(sourceManifest.permissions,['activeTab','scripting']);assert.equal(sourceManifest.host_permissions,undefined);
fs.mkdirSync(test,{recursive:true});fs.cpSync(source,test,{recursive:true});
const manifest={...sourceManifest,name:'Koe QA-only localhost',host_permissions:['http://127.0.0.1/*'],background:{service_worker:'qa-worker.js'}};
fs.writeFileSync(path.join(test,'manifest.json'),JSON.stringify(manifest));fs.writeFileSync(path.join(test,'qa-worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const mime={'.html':'text/html','.mp4':'video/mp4','.vtt':'text/vtt'};
const server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(path.join(root,'fixture')+'/')||!fs.existsSync(p)){res.writeHead(404);return res.end()}const b=fs.readFileSync(p);res.setHeader('Accept-Ranges','bytes');res.setHeader('Content-Type',mime[path.extname(p)]||'application/octet-stream');const m=/bytes=(\d+)-(\d*)/.exec(req.headers.range||'');if(m){const start=Number(m[1]),end=m[2]?Math.min(Number(m[2]),b.length-1):b.length-1;res.writeHead(206,{'Content-Range':'bytes '+start+'-'+end+'/'+b.length,'Content-Length':end-start+1});res.end(b.subarray(start,end+1))}else{res.setHeader('Content-Length',b.length);res.end(b)}});
const idFor=p=>crypto.createHash('sha256').update(p).digest('hex').slice(0,32).replace(/[0-9a-f]/g,x=>String.fromCharCode(97+parseInt(x,16)));
async function run(){
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/fixture/index.html';
 let ctx;
 try{
 ctx=await chromium.launchPersistentContext(path.join(scratch,'exact'),{headless:true,executablePath,args:['--disable-extensions-except='+source,'--load-extension='+source]});
 const p=await ctx.newPage();await p.goto('chrome-extension://'+idFor(source)+'/popup.html');assert.match(await p.title(),/Koe/);console.log('PASS production MV3 loads with only activeTab+scripting; popup title verified');
 await ctx.close();ctx=null;
 ctx=await chromium.launchPersistentContext(path.join(scratch,'localhost'),{headless:true,executablePath,args:['--disable-extensions-except='+test,'--load-extension='+test]});
 const page=await ctx.newPage();page.setDefaultTimeout(5000);await page.goto(url);await page.waitForFunction(()=>document.querySelector('video').readyState>=2);
 let worker=ctx.serviceWorkers()[0];if(!worker)worker=await ctx.waitForEvent('serviceworker',{timeout:10000});
 const result=await worker.evaluate(async url=>{const [tab]=await chrome.tabs.query({url});if(!tab)throw Error('No fixture tab');await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js']});return (await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']}))[0].result;},url);
 console.log(result);assert.equal(result.adapter,'native-texttrack');assert.equal(result.tracks,2);
 const translation=await worker.evaluate(async url=>{const [tab]=await chrome.tabs.query({url});return (await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{let out={api:typeof globalThis.Translator};if(out.api!=='undefined'){for(const to of ['zh','zz-invalid']){try{out[to]=await Translator.availability({sourceLanguage:'en',targetLanguage:to});}catch(e){out[to]=String(e);}}}return out;}}))[0].result;},url);
 console.log('TRANSLATOR AVAILABILITY ONLY (no model download)',translation);

 const cdp=await ctx.newCDPSession(page);
 async function node(sel){const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});const find=n=>n.shadowRoots?.find(r=>r.shadowRootType==='closed')||n.children?.map(find).find(Boolean);const shadow=find(root);assert(shadow,'closed shadow not found');const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:shadow.nodeId,selector:sel});assert(nodeId,sel);return (await cdp.send('DOM.resolveNode',{nodeId})).object.objectId}
 async function call(sel,fn,args=[]){const objectId=await node(sel);const r=await cdp.send('Runtime.callFunctionOn',{objectId,functionDeclaration:fn,arguments:args.map(value=>({value})),returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
 await call('#target','function(v){this.value=v;this.dispatchEvent(new Event("change",{bubbles:true}));}', ['1']);
 await page.evaluate(async()=>{const v=document.querySelector('video');v.currentTime=2.6;await new Promise(r=>v.addEventListener('seeked',r,{once:true}))});
 await new Promise(r=>setTimeout(r,350));
 assert.match(await call('.original','function(){return this.textContent}'),/learning/);
 assert.match(await call('.secondary','function(){return this.textContent}'),/学习/);
 assert.deepEqual(await page.evaluate(()=>[...document.querySelector('video').textTracks].map(t=>t.mode)),['hidden','hidden']);
 await page.screenshot({path:'extension-fixture.png'});
 await call('#minimize','function(){this.click()}');assert.equal(await call('.panel','function(){return this.hidden}'),true);
 await call('#reopen','function(){this.click()}');assert.equal(await call('.panel','function(){return this.hidden}'),false);
 await call('.close','function(){this.click()}');
 assert.deepEqual(await page.evaluate(()=>[...document.querySelector('video').textTracks].map(t=>t.mode)),['showing','disabled']);
 console.log('PASS real extension scripts, closed-shadow UI, native tracks + seek, minimize/reopen, native restoration; QA-only loopback host grant, not production activeTab click.');
 }finally{if(ctx)await ctx.close();server.close();fs.rmSync(scratch,{recursive:true,force:true})}
}
run().catch(e=>{console.error(e);server.close();process.exitCode=1})
