// Run locally with Playwright and optional CHROMIUM_EXECUTABLE. External requests are intercepted.
const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const {spawn}=require('node:child_process');
const {readFile}=require('node:fs/promises');
const path=require('node:path');
const origin='http://127.0.0.1:8835';
const root=path.resolve(__dirname,'..');
const gate=()=>{let open;const promise=new Promise(resolve=>{open=resolve});return {promise,open}};
const mock=`window.supabase={createClient(){return {
 auth:{getUser:async()=>({data:{user:null},error:{name:'AuthSessionMissingError'}}),onAuthStateChange(){}}
}}}`;

(async()=>{
 const server=spawn('python3',['-m','http.server','8835','--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});let browser;
 try {
  let up=false;for(let i=0;i<60&&!up;i++){up=await fetch(origin).then(r=>r.ok,()=>false);if(!up)await new Promise(r=>setTimeout(r,50));}
  assert.ok(up);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
  const outputs=process.env.STARTUP_CHECK_SHOTS;
  for(const [mobile,reducedMotion] of [[false,'no-preference'],[true,'no-preference'],[false,'reduce'],[true,'reduce']]){
   const page=await browser.newPage({
     ...(mobile?{...devices['iPhone 13'],deviceScaleFactor:1}:{viewport:{width:1280,height:800}}),
     reducedMotion
   });
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   const css=gate(),cdn=gate(),html=gate();let cssRequested=false,htmlRequested=false;
   await page.route('**/*',async route=>{
     const url=new URL(route.request().url());
     if(url.origin===origin&&url.pathname==='/styles.css'){cssRequested=true;await css.promise;return route.continue();}
     if(url.origin===origin&&url.pathname==='/index.html'&&mobile){htmlRequested=true;await html.promise;return route.continue();}
     if(url.origin===origin&&url.pathname==='/mobile.html'&&mobile){
       const markup=await readFile(path.join(root,'mobile.html'),'utf8');
       return route.fulfill({contentType:'text/html',body:markup.replace('</head>','<style>html{--phone-safe-top:47px;--phone-safe-bottom:34px}</style></head>')});
     }
     if(url.origin===origin)return route.continue();
     if(url.hostname==='cdn.jsdelivr.net'){await cdn.promise;return route.fulfill({contentType:'text/javascript',body:mock});}
     return route.abort();
   });
   await page.goto(origin+(mobile?'/mobile.html':'/'),{waitUntil:'commit'});
   const splash=page.locator('#startup-screen');
   await splash.waitFor();
   assert.equal(await splash.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(237, 240, 255)');
   const art=await splash.locator('.startup-art').boundingBox();
   assert.ok(art.width>=200&&art.width<=224);
   if(reducedMotion==='reduce'){
     // Check the visible first paint with game CSS, auth and the phone iframe held back.
     assert.equal(await splash.evaluate(el=>el.getAnimations({subtree:true}).length),0);
     assert.equal(await splash.locator('.startup-chest').evaluate(el=>getComputedStyle(el).opacity),'1');
     assert.match(await splash.getByRole('status').innerText(),/Laddar familjens äventyr/);
   }else{
     await page.waitForFunction(()=>document.querySelector('.startup-chest')?.getAnimations().length===1);
     const frames=await splash.evaluate(screen=>{
       const chest=screen.querySelector('.startup-chest');
       const shadow=screen.querySelector('.startup-shadow');
       const animation=chest.getAnimations()[0];
       const shadeAnimation=shadow.getAnimations()[0];
       const originalTime=animation.currentTime;
       const originalShadeTime=shadeAnimation.currentTime;
       const duration=animation.effect.getTiming().duration;
       try {
         return [0,100,180,duration*.38,duration*.72,duration-1,duration].map(time=>{
           animation.currentTime=time;
           shadeAnimation.currentTime=time;
           const style=getComputedStyle(chest);
           const matrix=new DOMMatrixReadOnly(style.transform);
           return { x:matrix.e, y:matrix.f, opacity:Number(style.opacity), shadow:Number(getComputedStyle(shadow).opacity) };
         });
       } finally {
         animation.currentTime=originalTime;
         shadeAnimation.currentTime=originalShadeTime;
       }
     });
     const [opening,early,rising,right,left,beforeLoop,loop]=frames;
     assert.ok(Math.abs(opening.x)<.1&&Math.abs(opening.y)<.1&&opening.opacity===1,
       'first HTML frame matches the centred, fully visible iOS launch art');
     assert.ok(early.y<0&&rising.y<early.y,'the first lift starts without a pause');
     assert.ok(right.x>20&&left.x<-10,'the chest still hops along the path');
     assert.ok(frames.every(frame=>frame.opacity===1&&frame.shadow>.5),'no flash at the cycle boundary');
     assert.ok(Math.abs(beforeLoop.x-loop.x)<.2&&Math.abs(beforeLoop.y-loop.y)<.2,'the loop does not jump');

   }
   if(mobile){
     const frame=page.locator('#phone-app');
     assert.equal(await frame.evaluate(e=>getComputedStyle(e).visibility),'hidden');
     for(let i=0;i<40&&!htmlRequested;i++)await new Promise(r=>setTimeout(r,25));
     assert.ok(htmlRequested,'mobile wrapper shows the chest while the frame document is still blocked');
     if(outputs&&reducedMotion==='no-preference')await page.screenshot({path:path.join(outputs,'Familjeaventyret-start-direkt.png')});
     html.open();
   }
   for(let i=0;i<40&&!cssRequested;i++)await new Promise(r=>setTimeout(r,25));
   assert.ok(cssRequested);
   assert.ok(await splash.isVisible(),'CSS is blocked but the visible splash is already complete');
   cdn.open();
   const game=mobile?page.frameLocator('#phone-app'):page;
   await game.locator('#auth-form').waitFor({state:'attached'});
   assert.ok(await splash.isVisible(),'the splash stays until the game stylesheet is ready');
   css.open();
   await splash.waitFor({state:'hidden'});
   if(mobile){
     const frame=page.locator('#phone-app');
     await frame.waitFor();
     assert.equal(await page.locator('html').getAttribute('data-phone-phase'),'ready');
     assert.equal(await page.locator('meta[name=theme-color]').getAttribute('content'),'#ffffff');
     assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');
     const bounds=await frame.boundingBox();
     assert.equal(bounds.y,47);
     assert.equal(bounds.y+bounds.height,await page.evaluate(()=>innerHeight));
     assert.equal(await game.locator('html').evaluate(el=>el.style.getPropertyValue('--phone-nav-inset')),'34px');
   }
   await game.locator('#auth-form').waitFor();
   assert.deepEqual(errors,[]);
   await page.close();
   console.log((mobile?'Phone':'Desktop')+' initial paint passed ('+reducedMotion+')');
  }
 }finally{await browser?.close();server.kill();}
})().catch(err=>{console.error(err);process.exitCode=1;});
