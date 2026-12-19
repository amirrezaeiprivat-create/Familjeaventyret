const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');
const origin = 'http://submission-fixture.test/';
const member = {user_id:'p',family_id:'family',display_name:'Testspelare',role:'player',is_active:true,xp:0,tokens:0};
const plan = {id:'w',week_start:'2026-11-30',status:'open',auto_close_due_at:'2026-12-06T22:59Z'};
const chore = (id,title) => ({
 id,title,kind:'weekly',plan_id:'w',weekly_plans:plan,is_active:true,xp_reward:25,token_reward:10,difficulty:'Lätt',
 chore_assignments:[{user_id:'p',scheduled_for:'2026-12-05'}],quest_submissions:[]
});
const task=chore('task','Töm diskmaskinen'), other=chore('other','Duka bordet');
const shim = `window.supabase={createClient(){
 const user={id:'p'}, rows={families:{name:'Testfamilj'},family_members:[${JSON.stringify(member)}],
   weekly_plans:[${JSON.stringify(plan)}],chores:${JSON.stringify([task,other])},quest_submissions:[]};
 return {auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
  from(table){const q={then:(ok,fail)=>Promise.resolve({data:rows[table]||[],error:null}).then(ok,fail)};
  for(const k of ['select','eq','in','order','limit','gt','is','single','maybeSingle'])q[k]=()=>q;return q;},
  rpc:(name,args)=>fetch('/rpc',{method:'POST',body:JSON.stringify({name,args})}).then(r=>r.json()).then(answer=>{
   if(name==='submit_chore'&&!answer.error){
    const chore=rows.chores.find(c=>c.id===args.p_chore_id);
    const submission={id:'saved',chore_id:chore.id,user_id:'p',status:'pending_approval',submitted_at:'2026-12-05T14:00Z',chores:{title:chore.title,kind:'weekly',difficulty:'Lätt'}};
    chore.quest_submissions.push(submission);rows.quest_submissions.push(submission);
   }
   return answer;
  }),channel(){return{on(){return this},subscribe(){return this}}},removeChannel(){}};
 }};`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
 try{
 for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<761,timezoneId:'Europe/Stockholm'});
  const calls=[],errors=[];
  let release,entered,otherFailed=false;
  const gate=new Promise(resolve=>{release=resolve;});
  const first=new Promise(resolve=>{entered=resolve;});
  page.on('pageerror',err=>errors.push(String(err)));
  await page.clock.setFixedTime(new Date('2026-12-05T14:00Z'));
  await page.route('**/*',async r=>{
   const url=r.request().url();
   if(url===origin+'rpc'){
    const {name,args}=r.request().postDataJSON();
    if(name==='submit_chore'){
     calls.push(args.p_chore_id);
     if(args.p_chore_id==='other'&&!otherFailed){otherFailed=true;return r.fulfill({json:{data:null,error:{message:'Technical text that should not be exposed'}}});}
     if(args.p_chore_id==='task'&&calls.filter(id=>id==='task').length===1){entered();await gate;return r.fulfill({json:{data:null,error:{message:'Technical text that should not be exposed'}}});}
    }
    return r.fulfill({json:{data:null,error:null}});
   }
   if(url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js'))return r.fulfill({contentType:'text/javascript',body:shim});
   if(!url.startsWith(origin))return r.abort();
   const name=new URL(url).pathname.slice(1)||'index.html';
   return r.fulfill({path:path.join(__dirname,'..',name)});
  });
  const button=page.locator('[data-quest=task]'), otherButton=page.locator('[data-quest=other]');
  const failureMessage=button.locator('..').locator('.quest-submit-failure');
  const assertFeedbackVisible = async text => {
   const toast=page.locator('#toast.show').filter({hasText:text});
   await toast.waitFor();
   const box=await toast.boundingBox();
   assert.ok(box && box.x>=0 && box.x+box.width<=width,'submission feedback fits the viewport');
   if(width<761){
    const nav=await page.locator('.mobile-nav').boundingBox();
    assert.ok(nav && box.y+box.height<=nav.y-6,'submission feedback leaves the bottom menu clear');
   }
  };

  await page.goto(origin);
  await page.locator('body.supabase-active').waitFor();
  await page.getByRole('button',{name:'Markera som klar: Töm diskmaskinen',exact:true}).waitFor({timeout:3000});
  assert.equal(await otherButton.isVisible(),true,'Short lists show the other chore directly');
  const choreLabel=await page.getByText('Töm diskmaskinen',{exact:true}).boundingBox();
  const choreAction=await button.boundingBox();
  assert.ok(choreAction.x>=choreLabel.x+choreLabel.width || choreAction.y>=choreLabel.y+choreLabel.height,'primary action must not cover the title');
  assert.ok(choreAction.width>=44&&choreAction.height>=44,'primary action stays thumb-friendly');
  for(const reducedMotion of ['no-preference','reduce']){
   await page.emulateMedia({reducedMotion});
   await page.mouse.move(choreAction.x+choreAction.width/2,choreAction.y+choreAction.height/2);
   await page.mouse.down();
   await button.evaluate(el=>el.getAnimations().forEach(a=>a.finish()));
   const pressed=await button.boundingBox();
   if(reducedMotion==='reduce') assert.deepEqual(pressed,choreAction);
   else assert.ok(pressed.width<choreAction.width && pressed.y>choreAction.y,'primary action depresses immediately');
   await page.mouse.move(1,1);
   await page.mouse.up();
   await page.waitForFunction(()=>!document.querySelector('[data-down]'));
   assert.deepEqual(calls,[],'dragging off cancels the action');
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  const shot=async label=>{
   if(process.env.AUDIT_CHORE_SHOTS&&width===390){
    if(label==='Uppdrag-Forsok-igen') await failureMessage.evaluate(el=>el.scrollIntoView({block:'center'}));
    else await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:path.join(process.env.AUDIT_CHORE_SHOTS,label+'.png'),animations:'disabled',style:'#toast{visibility:hidden!important}'});
   }
  };
  await shot('Spelare-Hem');
  if(!await otherButton.isVisible())await page.locator('.home-today-more > summary').click();
  await otherButton.click();
  const retryOther=page.getByRole('button',{name:'Försök igen: Duka bordet',exact:true});
  await retryOther.waitFor();
  assert.equal(await retryOther.locator('[data-quest-retry-icon]').isVisible(),true,'secondary Home action should switch from checkmark to retry');
  assert.equal(await retryOther.locator('img').count(),0,'retry no longer looks like the mark-as-done checkmark');
  assert.equal(await retryOther.locator('..').getByRole('status').innerText(),'Kunde inte bekräfta inskicket.');
  assert.deepEqual(calls,['other']);
  await page.locator('.home-today-more > summary').click();
  calls.length=0;
  await button.click();
  await first;
  try{
   assert.equal(await button.isDisabled(),true);
   assert.equal(await button.getAttribute('aria-label'),'Skickar…: Töm diskmaskinen');
   assert.equal(await button.locator('.quest-submit-indicator').isVisible(),true,'Home visibly switches to a sending icon');
   assert.equal(await button.locator('img').count(),0,'sending does not still look like the mark-as-done checkmark');
   assert.equal(await otherButton.locator('.quest-submit-indicator').count(),0);

   await page.locator(`${width<761?'.mobile-nav':'.main-nav'} [data-view="uppdrag"]`).click();
   assert.equal(await button.isDisabled(),true,'pending action stays disabled across navigation');
   assert.equal(await button.innerText(),'Skickar…');
   assert.equal(await button.getAttribute('aria-label'),'Skickar…: Töm diskmaskinen');
   await page.locator(`${width<761?'.mobile-nav':'.main-nav'} [data-view="hem"]`).click();
   assert.equal(await button.locator('.quest-submit-indicator').isVisible(),true,'Home retains the sending icon after a rerender');
   await page.locator(`${width<761?'.mobile-nav':'.main-nav'} [data-view="uppdrag"]`).click();
   assert.equal(await otherButton.isEnabled(),true);
   assert.deepEqual(calls,['task']);
  } finally {release();}
  await assertFeedbackVisible('Kunde inte bekräfta inskicket.');
  assert.equal(await page.locator('#toast [data-kind=error]').count(),1);
  const feedback=failureMessage;
  assert.equal(await feedback.innerText(),'Kunde inte bekräfta inskicket.');
  await page.evaluate(()=>window.renderGame());
  assert.equal(await feedback.isVisible(),true,'unconfirmed submit feedback survives a rerender');
  await shot('Uppdrag-Forsok-igen');
  assert.equal(await button.isEnabled(),true);
  await page.getByRole('button',{name:'Försök igen: Töm diskmaskinen',exact:true}).click();
  await assertFeedbackVisible('Sysslan är skickad och väntar på godkännande.');
  assert.equal(await page.locator('#toast [data-kind=sent]').count(),1);
  assert.equal(await page.locator('#toast [data-kind=approved]').count(),0);
  assert.equal(await button.count(),0);
  assert.deepEqual(calls,['task','task']);
  await page.locator('[data-quest-group="pending"]').click();
  assert.match(await page.locator('.quest-results').innerText(),/Töm diskmaskinen/);
  assert.equal(await page.locator('[data-quest-status="pending"] .quest-reward').count(),0);
  await shot('Uppdrag-Vantar');
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('Chore submit: pending through navigation, Swedish retry, correct pending list on 320/390/1280px.');
 } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
