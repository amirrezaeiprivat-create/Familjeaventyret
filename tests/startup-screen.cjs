// Run with Playwright available and CHROMIUM_EXECUTABLE set if needed. No live Supabase access.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const path=require('node:path');
const origin='http://127.0.0.1:8832';

(async()=>{
  const server=spawn('python3',['-m','http.server','8832','--bind','127.0.0.1'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});
  let browser;
  try {
    let up=false;
    for(let i=0;i<60&&!up;i++){up=await fetch(origin).then(r=>r.ok,()=>false);if(!up)await new Promise(r=>setTimeout(r,50));}
    assert.ok(up);
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
    for(const [mode,width] of [['saved',390],['signed-out',320],['network-error',390],['no-library',390],['no-family',1280],['slow',390],['sign-out-during-startup',390]]){
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<761});
      const errors=[];
      page.on('pageerror',err=>errors.push(String(err)));
      await page.route('**/*',route=>{
        const url=route.request().url();
        if(url.startsWith(origin+'/'))return route.continue();
        if(!url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js')||mode==='no-library')return route.abort();
        return route.fulfill({contentType:'text/javascript',body:`
          window.supabase={createClient(){
            const mode=${JSON.stringify(mode)};
            const user={id:'mock-player',user_metadata:{display_name:'Testspelare'}};
            const member={family_id:'mock-family',user_id:user.id,display_name:'Testspelare',role:'player',xp:0,tokens:0,streak:0,is_active:true};
            const authGate=new Promise(resolve=>{window.finishMockAuth=resolve});
            const dataGate=new Promise(resolve=>{window.finishMockFamily=resolve});
            const dataFor=table=>table==='family_members'?(mode==='no-family'?[]:[member]):table==='families'?{name:'Testfamilj'}:[];
            return {
              auth:{
                async getUser(){
                  await authGate;
                  if(mode==='network-error')return {data:{user:null},error:{message:'Offline',name:'AuthRetryableFetchError'}};
                  if(mode==='signed-out')return {data:{user:null},error:{message:'Auth session missing!',name:'AuthSessionMissingError'}};
                  return {data:{user},error:null};
                },
                onAuthStateChange(cb){
                  queueMicrotask(()=>cb('INITIAL_SESSION',mode==='signed-out'?null:{user}));
                  window.signOutMock=()=>cb('SIGNED_OUT',null);
                }
              },
              from(table){
                const q={then:(resolve,reject)=>Promise.resolve(table==='families'?dataGate:null).then(()=>resolve({data:dataFor(table),error:null}),reject)};
                for(const k of ['select','eq','in','order','limit','gt','is','single','maybeSingle','gte','lte'])q[k]=()=>q;
                return q;
              },
              rpc:async()=>({data:[],error:null}),
              channel(){return {on(){return this},subscribe(){return this}}},removeChannel(){}
            };
          }};`});
      });
      if(mode==='slow')await page.clock.install();
      await page.goto(origin);
      const screen=page.locator('#startup-screen'), shell=page.locator('.app-shell'), login=page.locator('#auth-form');
      assert.ok(await screen.isVisible());
      assert.equal(await shell.isVisible(),false,'the app shell cannot appear before confirmed startup');
      assert.equal(await login.count(),0,'the login screen must not flash before session status resolves');
      if(mode==='saved'){
        const txt=await screen.locator('[data-startup-status]').boundingBox();
        const art=await screen.locator('.startup-art').boundingBox();
        assert.ok(txt.y>790 && art.y+art.height/2>300 && art.y+art.height/2<500);
        assert.equal(await screen.locator('.startup-trail,[role="progressbar"]').count(),0);
        const chest=screen.locator('.startup-chest');
        assert.equal(await chest.locator('.startup-rings').count(),0);
        assert.equal(await chest.locator('.startup-stars path').count(),2);
        const trail=screen.locator('.startup-art > .startup-path');
        assert.equal(await trail.count(),1,'the trail remains outside the moving illustration');
        assert.ok(await trail.locator('.startup-path-light').count()>3);
        assert.ok(await trail.locator('.startup-path-light').evaluateAll(nodes=>nodes.every((node,i)=>i===0||parseFloat(getComputedStyle(node).animationDelay)>parseFloat(getComputedStyle(nodes[i-1]).animationDelay))),'the trail lights from left to right');


        const frames=await chest.evaluate(el=>{
          const anim=el.getAnimations()[0];
          anim.pause();
          const duration=anim.effect.getTiming().duration;
          const positions=[0,.09,.18,.27,.38,.50,.61,.72,.81,.91,1].map(fraction=>{
            anim.currentTime=fraction*duration;
            const style=getComputedStyle(el);
            const m=new DOMMatrixReadOnly(style.transform);
            return [m.e,m.f,Number(style.opacity)];
          });
          anim.play();
          return positions;
        });
        assert.ok(frames.slice(0,5).every(([x],n)=>n===0||x>frames[n-1][0]),'the chest starts by hopping forward along the path');
        assert.ok(frames[1][1]<frames[2][1]&&frames[3][1]<frames[4][1]&&frames[5][1]<frames[6][1],'the chest rises and lands repeatedly');
        assert.ok(frames.every(frame=>frame[2]===1),'the chest stays visible through the return');
        assert.deepEqual(frames[0],frames.at(-1),'the next loop has the same starting pose');
        const dots=screen.locator('.startup-caption-dots');
        assert.equal(await dots.getAttribute('aria-hidden'),'true');
        assert.deepEqual(await dots.locator('i').evaluateAll(nodes=>nodes.map(e=>getComputedStyle(e).animationDelay)),['0s','0.12s','0.24s']);
        await page.emulateMedia({reducedMotion:'reduce'});
        assert.equal(await chest.evaluate(e=>e.getAnimations().length),0);
        assert.equal(await trail.evaluate(e=>e.getAnimations({subtree:true}).length),0);

        assert.equal(await dots.locator('i').evaluateAll(nodes=>nodes.reduce((count,e)=>count+e.getAnimations().length,0)),0);
        await page.emulateMedia({reducedMotion:'no-preference'});
        if(process.env.STARTUP_SCREENSHOT)await page.screenshot({path:process.env.STARTUP_SCREENSHOT});
      }
      if(mode==='no-library'){
        await screen.getByRole('button',{name:'Försök igen'}).waitFor();
        assert.match(await screen.innerText(),/Kunde inte öppna/);
      }else if(mode==='slow'){
        await page.clock.runFor(10001);
        assert.match(await screen.innerText(),/lite längre tid/);
        await screen.getByRole('button',{name:'Försök igen'}).waitFor();
        await page.evaluate(()=>{window.finishMockAuth();window.finishMockFamily();});
        await screen.waitFor({state:'hidden'});
        await shell.waitFor();
      }else if(mode==='sign-out-during-startup'){
        await page.evaluate(()=>{window.signOutMock();window.finishMockAuth();window.finishMockFamily();});
        await login.waitFor();
        await screen.waitFor({state:'hidden'});
        assert.equal(await shell.isVisible(),false);
      }else {
        await page.evaluate(()=>window.finishMockAuth());
        if(mode==='network-error'){
          await screen.getByRole('button',{name:'Försök igen'}).waitFor();
          assert.equal(await login.count(),0,'network errors are not mistaken for sign-out');
          assert.equal(await screen.locator('.startup-chest').evaluate(e=>e.getAnimations().length),0);
        }else if(mode==='signed-out'){
          await login.waitFor();
          await screen.waitFor({state:'hidden'});
        }else if(mode==='no-family'){
          await page.locator('#family-form').waitFor();
          await screen.waitFor({state:'hidden'});
        }else{
          assert.equal(await login.count(),0);
          assert.ok(await screen.isVisible(),'initial data still loading');
          await page.evaluate(()=>window.finishMockFamily());
          await screen.waitFor({state:'hidden'});
          await shell.waitFor();
          assert.equal(await login.count(),0);
        }
      }
      assert.deepEqual(errors,[]);
      console.log(mode+' passed');
      await page.close();
    }
  }finally{await browser?.close();server.kill();}
})().catch(err=>{console.error(err);process.exitCode=1;});
