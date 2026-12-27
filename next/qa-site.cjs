const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert=require('node:assert/strict');
const http=require('http'),fs=require('fs'),path=require('path');
const root=process.cwd();
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.vtt':'text/vtt','.mp4':'video/mp4','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{let p=path.resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);if(!p.startsWith(root+'/')){res.writeHead(403);return res.end()}if(fs.existsSync(p)&&fs.statSync(p).isDirectory())p=path.join(p,'index.html');if(!fs.existsSync(p)){res.writeHead(404);return res.end()}res.setHeader('Content-Type',mime[path.extname(p)]||'application/octet-stream');const b=fs.readFileSync(p);res.setHeader('Accept-Ranges','bytes');let m=/bytes=(\d+)-(\d*)/.exec(req.headers.range||'');if(m){const start=Number(m[1]),end=m[2]?Math.min(Number(m[2]),b.length-1):b.length-1;res.writeHead(206,{'Content-Range':'bytes '+start+'-'+end+'/'+b.length,'Content-Length':end-start+1});res.end(b.subarray(start,end+1));}else {res.setHeader('Content-Length',b.length);res.end(b)}});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_TEST || chromium.executablePath()});
 try {for(const width of [320,390,1440]){
 const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5000);console.log("start",width);
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(url+'/site/');await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:'site-'+width+'.png',fullPage:true});
 await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').getAttribute('class'),'skip');
 // Chromium may dispatch same-page navigation after the key event returns.
 await page.keyboard.press('Enter');
 await page.waitForURL(/#main$/);
 await page.locator('main#main:focus').waitFor();
 await page.locator('.hero .btn-primary').click();await page.waitForURL(/#demo$/);
 assert.equal(await page.title(),'Koe — Keep the original. Watch in two languages.');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
 const original=page.locator('[data-mode=original]'),dual=page.locator('[data-mode=dual]');
 console.log('layout ok');await original.focus();await page.keyboard.press('Space');assert.equal(await original.getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('[data-translated]').isVisible(),false);
 await dual.focus();await page.keyboard.press('Space');assert.equal(await dual.getAttribute('aria-pressed'),'true');
 console.log('keyboard ok');const video=page.locator('video'),play=page.locator('[data-play]');
 await play.click();console.log('play',await video.evaluate(v=>({t:v.currentTime,paused:v.paused,error:v.error?.message,ready:v.readyState})));await page.waitForFunction(()=>document.querySelector('video').currentTime>0.25);
 console.log('playback ok');await play.click();assert.equal(await video.evaluate(v=>v.paused),true);
 const slider=page.locator('input[type=range]');
 await slider.focus();await page.keyboard.press('Home');
 const bounds=await slider.boundingBox();await slider.click({position:{x:Math.round(bounds.width*.43),y:Math.round(bounds.height/2)}});
 await page.waitForFunction(()=>document.querySelector('video').currentTime>=2.1&&document.querySelector('video').currentTime<4);
 // Click the real slider, not a programmatic media seek.

 await page.waitForFunction(()=>!document.querySelector('video').seeking);console.log('seek',await video.evaluate(v=>({t:v.currentTime,seekable:v.seekable.length,tracks:[...v.textTracks].map(t=>({l:t.language,n:t.cues?.length,active:[...t.activeCues||[]].map(c=>c.text)}))})));await page.waitForFunction(()=>document.querySelector('[data-original]').textContent.includes('learning'));
 assert.match(await page.locator('[data-translated]').textContent(),/学习/);
 await page.screenshot({path:'demo-'+width+'.png',fullPage:false});
 // Click every meaningful internal visitor control, including previously hidden mobile links.
 if(width<=650){
   const menu=page.locator('.mobile-nav'),summary=menu.locator('summary');
   await summary.click();assert.equal(await menu.evaluate(m=>m.open),true);
   await page.screenshot({path:'mobile-menu-'+width+'.png'});
   await page.keyboard.press('Escape');assert.equal(await menu.evaluate(m=>m.open),false);
   await summary.click();await menu.locator('a[href="#privacy"]').click();await page.waitForURL(/#privacy$/);
   assert.equal(await menu.evaluate(m=>m.open),false);
   await summary.click();await menu.locator('a[href="#faq"]').click();await page.waitForURL(/#faq$/);
 } else {
   await page.locator('header a.secondary-nav[href="#privacy"]').click();await page.waitForURL(/#privacy$/);
   await page.locator('header a.secondary-nav[href="#faq"]').click();await page.waitForURL(/#faq$/);
 }
 for(const faq of await page.locator('.faq details').all()){
   const summary=faq.locator('summary');await summary.click();assert.equal(await faq.evaluate(e=>e.open),true);assert.equal(await faq.locator('p').isVisible(),true);
   await summary.click();assert.equal(await faq.evaluate(e=>e.open),false);
 }
 await page.locator('footer [data-locale-link]').click();await page.waitForURL(/\/site\/zh\/#faq$/);
 assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
 await page.locator('footer a[href="#demo"]').click();await page.waitForURL(/#demo$/);
 await page.locator('footer [data-locale-link]').click();await page.waitForURL(/\/site\/#demo$/);
 await page.locator('header .brand').click();await page.waitForURL(/\/site\/$/);
 // Validate the external CTA destination without fetching third-party content in CI.
 let external=false;await page.route('https://github.com/yuxino/Koe/pull/2',route=>{external=true;return route.fulfill({status:200,body:'External navigation destination verified'})});
 await page.locator('.hero .btn-secondary').click();assert.equal(external,true);assert.equal(page.url(),'https://github.com/yuxino/Koe/pull/2');
 await page.goto(url+'/site/zh/');

 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'zh overflow '+width);
 assert.equal(errors.length,0,errors.join(';'));
 console.log('PASS site',width,'EN/ZH, overflow, keyboard, play/pause/real slider seek, active VTT cues, CTA, menu, FAQ, locale anchors, external destination, console');await page.close();
 }} finally {await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
