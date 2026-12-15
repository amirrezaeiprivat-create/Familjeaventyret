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
  for(const [mobile,reducedMotion,installed,outsideTop=0] of [[false,'no-preference',false],[true,'no-preference',false],[false,'reduce',false],[true,'reduce',false],[true,'no-preference',true],[true,'no-preference',true,59],[true,'no-preference',true,121]]){
   const page=await browser.newPage({
     ...(mobile?{...devices['iPhone 13'],deviceScaleFactor:1}:{viewport:{width:1280,height:800}}),
     reducedMotion
   });
   if(installed)await page.addInitScript(gap=>{
     Object.defineProperty(navigator,'standalone',{value:true});
     Object.defineProperty(screen,'height',{get:()=>window.innerHeight+gap});
   },outsideTop);
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   const css=gate(),cdn=gate(),html=gate();let cssRequested=false,htmlRequested=false;
   await page.route('**/*',async route=>{
     const url=new URL(route.request().url());
     if(url.origin===origin&&url.pathname==='/styles.css'){cssRequested=true;await css.promise;return route.continue();}
     if(url.origin===origin&&url.pathname==='/index.html'&&mobile){htmlRequested=true;await html.promise;return route.continue();}
     if(url.origin===origin&&url.pathname==='/mobile.html'&&mobile){
       const markup=await readFile(path.join(root,'mobile.html'),'utf8');
       return route.fulfill({contentType:'text/html',body:markup.replace('</head>','<style>html{--phone-safe-top:47px;--phone-safe-bottom:34px;--launch-safe-top:47px}</style></head>')});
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
   assert.equal(art.width,76);
   assert.equal(art.height,76);
   assert.equal(await splash.locator('.startup-art g path').count(),4,'uses the in-app mountain and star mark');
   assert.equal(await splash.locator('.startup-chest,.startup-path').count(),0);
   assert.ok(Math.abs(art.x+art.width/2-await page.evaluate(()=>innerWidth/2))<1);
   const verticalOffset=art.y+art.height/2-await page.evaluate(()=>innerHeight/2);
   const acceptedGap=outsideTop<=64?outsideTop:0;
   const expected=installed?-Math.max(47,acceptedGap)/2:0;
   assert.ok(Math.abs(verticalOffset-expected)<1,'installed iOS corrects the logo using the larger of the inset and measured top gap');
   if(installed)assert.equal(await splash.locator('.startup-footer').evaluate(el=>getComputedStyle(el).bottom),'22px');
   assert.equal(await splash.evaluate(el=>el.getAnimations({subtree:true}).length),0,
     'the first visible frame has no motion, even with no motion preference set');
   const mark=splash.locator('.startup-art');
   assert.equal(await mark.evaluate(el=>getComputedStyle(el).opacity),'1');
   const caption=splash.getByRole('status');
   assert.equal(await caption.innerText(),'Laddar familjens äventyr…');
   assert.ok((await caption.boundingBox()).y>art.y+art.height, 'the caption is below the picture');
   const initialMark=await mark.boundingBox();
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.deepEqual(await mark.boundingBox(),initialMark,'the logo is in the same position while app content is blocked');
   if(mobile){
     const frame=page.locator('#phone-app');
     assert.equal(await frame.evaluate(e=>getComputedStyle(e).visibility),'hidden');
     for(let i=0;i<40&&!htmlRequested;i++)await new Promise(r=>setTimeout(r,25));
     assert.ok(htmlRequested,'mobile wrapper shows the logo while the frame document is still blocked');
     if(outputs&&reducedMotion==='no-preference')await page.screenshot({path:path.join(outputs,'Familjeaventyret-logga-start.png')});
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
  for(const mobile of [false,true]){
   const page=await browser.newPage(mobile?devices['iPhone 13']:{viewport:{width:1280,height:800}});
   let fail=true;
   if(mobile)await page.clock.install();
   await page.route('**/*',route=>{
     const url=new URL(route.request().url());
     if(url.origin===origin){
       if(mobile&&fail&&url.pathname==='/index.html')return route.abort('failed');
       return route.continue();
     }
     if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.startsWith('/npm/@supabase/supabase-js')){
       if(fail)return route.abort('failed');
       return route.fulfill({contentType:'text/javascript',body:mock});
     }
     return route.abort();
   });
   await page.goto(origin+(mobile?'/mobile.html':'/'));
   const screen=page.locator('#startup-screen');
   if(mobile){
     assert.ok(await screen.isVisible(),'a failed mobile frame must not replace the splash with a blank screen');
     await page.clock.runFor(10001);
     assert.match(await screen.innerText(),/lite längre tid/);
   }
   const retry=screen.getByRole('button',{name:'Försök igen'});
   await retry.waitFor();
   fail=false;
   await retry.click();
   const game=mobile?page.frameLocator('#phone-app'):page;
   await game.locator('#auth-form').waitFor();
   await screen.waitFor({state:'hidden'});
   await page.close();
   console.log((mobile?'Phone':'Desktop')+' recovers from a startup failure when retry is pressed.');
  }
 }finally{await browser?.close();server.kill();}
})().catch(err=>{console.error(err);process.exitCode=1;});
