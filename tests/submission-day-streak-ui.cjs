// Local Playwright integration with mocked data; no requests to production.
const { chromium }=require('playwright');
const { spawn }=require('node:child_process');
const assert=require('node:assert/strict');
const path=require('node:path');
const origin='http://127.0.0.1:8809';
(async()=>{
 const server=spawn('python3',['-m','http.server','8809','--bind','127.0.0.1'],{cwd:path.resolve(__dirname,'..'),stdio:'ignore'});
 let browser;
 try {
  for(let i=0;i<60;i++){if(await fetch(origin).then(r=>r.ok,()=>false))break;await new Promise(r=>setTimeout(r,80));}
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
  for(const [width,legacy] of [[320,false],[390,true],[1280,false]]){
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<761,timezoneId:'America/New_York'});
   const errors=[];page.on('pageerror',err=>errors.push(err.message));
   await page.clock.install({time:new Date('2026-12-14T08:30:00Z')});
   await page.route('**/*',route=>{
    const url=route.request().url();
    if(url.startsWith(origin+'/'))return route.continue();
    if(!url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js'))return route.abort();
    return route.fulfill({ contentType:'text/javascript',body:`
     window.supabase={createClient(){
      const user={id:'p'}, member={user_id:'p',family_id:'f',role:'player',display_name:'Testspelare',is_active:true,avatar_key:'fox',xp:0,tokens:0,streak:4,last_streak_date:'2026-12-12',streak_v2_best:4};
      const sub={id:'s',family_id:'f',user_id:'p',chore_id:'c',status:'pending_approval',submitted_at:'2026-12-13T21:59:00Z',chores:{kind:'weekly',title:'Vika tvätten'}};
      const rows={family_members:[member],families:{name:'Testfamilj'},quest_submissions:[sub]};
      return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
       from(table){
        let error=null;
        const q={then:(fn,rej)=>Promise.resolve({data:rows[table]||[],error}).then(fn,rej),select(fields){
          if(table==='family_members'&&${legacy}&&fields.includes('streak_v2_best'))error={code:'42703',message:'column family_members.streak_v2_best does not exist'};
          return q;
        }};
        for(const m of ['eq','in','order','limit','gt','is','single','maybeSingle'])q[m]=()=>q;
        return q;
       },
       rpc:async()=>({data:[],error:null}),
       channel(){return {on(_,filter,callback){
        if(filter.table==='quest_submissions')window.testApprove=async()=>{
         sub.status='approved';sub.decided_at='2026-12-14T08:35:00Z';
         sub.xp_reward=25;sub.token_reward=10;member.xp=25;member.tokens=10;
         member.streak=5;member.streak_v2_best=5;member.last_streak_date='2026-12-13';
         await callback();
        };return this;
       },subscribe(){return this}}},removeChannel(){}
      };
     }};`});
   });
   await page.goto(origin);
   await page.locator('body.supabase-active').waitFor();
   const pill=page.locator('.streak-pill');
   assert.equal(await pill.getAttribute('aria-label'),legacy?'4 dagars svit':'4 dagars svit · Väntar på godkännande');
   await page.locator(width<761?'.top-avatar':'.sidebar-player').click();
   assert.equal(await page.locator('[data-profile-streak-note]').isVisible(),!legacy);
   const record=page.locator('[data-profile-streak-record]');
   const awards=page.locator('.profile-awards');
   await awards.locator('summary').click();
   const streakAward=awards.locator('.achievement').filter({hasText:'Fem dagars svit'}).locator('.award-state');
   assert.equal(await streakAward.getAttribute('data-unlocked'),'false');
   if(legacy) assert.equal(await record.count(),0,'no historical record without a reliable source');
   if(!legacy){
    assert.equal(await record.innerText({timeout:1500}),'Rekord: 4 dagar');
    const reward=page.locator('#toast.show [data-kind=approved]');
    assert.equal(await reward.count(),0,'no reward on initial sync');
    await page.evaluate(()=>window.testApprove());
    await reward.waitFor({timeout:2500});
    assert.match(await reward.innerText(),/\+25 XP · \+10 mynt/);
    await page.evaluate(async()=>{
     document.getElementById('toast').classList.remove('show');
     await window.testApprove();
     await new Promise(resolve=>requestAnimationFrame(resolve));
    });
    assert.equal(await reward.count(),0,'a repeated sync does not replay the reward');
    await page.waitForFunction(()=>document.querySelector('.streak-pill').getAttribute('aria-label')==='5 dagars svit');
    assert.equal(await page.locator('[data-profile-streak-count]').textContent(),'5');
    assert.equal(await page.locator('[data-profile-streak-note]').isVisible(),false);
    assert.equal(await record.innerText({timeout:1500}),'Rekord: 5 dagar');
    assert.equal(await streakAward.innerText(),'Upplåst');
    const box=await record.boundingBox();
    assert.ok(box&&box.x>=0&&box.x+box.width<=width,'record text fits viewport');
    await page.clock.setSystemTime(new Date('2026-12-14T22:59:58Z'));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    assert.equal(await pill.getAttribute('aria-label'),'5 dagars svit');
    await page.clock.runFor(2100);
    assert.equal(await pill.getAttribute('aria-label'),'0 dagars svit');
    assert.equal(await page.locator('[data-profile-streak-count]').textContent(),'0');
    assert.equal(await record.innerText({timeout:1500}),'Rekord: 5 dagar');
    assert.equal(await streakAward.innerText(),'Upplåst');
    // A home-screen web app can be suspended past midnight and resume without window focus.
    await page.clock.setSystemTime(new Date('2026-12-14T22:59:58Z'));
    await page.evaluate(()=>{
     window.dispatchEvent(new Event('focus'));
     Object.defineProperty(document,'hidden',{configurable:true,value:true});
     document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await pill.getAttribute('aria-label'),'5 dagars svit');
    await page.clock.setSystemTime(new Date('2026-12-15T07:30:00Z'));
    assert.equal(await pill.getAttribute('aria-label'),'5 dagars svit');
    await page.evaluate(()=>{
     Object.defineProperty(document,'hidden',{configurable:true,value:false});
     document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await pill.getAttribute('aria-label'),'0 dagars svit');
    assert.equal(await page.locator('[data-profile-streak-count]').textContent(),'0');
    assert.equal(await record.innerText({timeout:1500}),'Rekord: 5 dagar');
    assert.equal(await streakAward.innerText(),'Upplåst');
   }
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log('PASS profile and header waiting/approval/reset/resume and historical record, plus previous schema fallback at 320/390/1280px');
 }finally{await browser?.close();server.kill();}
})().catch(err=>{console.error(err);process.exitCode=1;});
