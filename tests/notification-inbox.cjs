const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const path=require('node:path');
const defs=(id,notices=false)=>`window.supabase={createClient(){
 const admin1={family_id:'family',user_id:'a1',display_name:'Testadmin',role:'admin',xp:270,tokens:115,streak:6,is_active:true};
 const admin2={family_id:'family',user_id:'a2',display_name:'Vuxen två',role:'admin',xp:0,tokens:0,is_active:true};
 const child={family_id:'family',user_id:'p1',display_name:'Sam med ett mycket långt testnamn',role:'player',xp:16500,tokens:5190,streak:12,is_active:true};
 const session='${id}'==='signedout'?null:{user:{id:'${id}'}};
 const entry=(id,title,date,plan='current',kind='weekly')=>({id,title,difficulty:'Lätt',description:'En uppgift hemma',kind,plan_id:plan,is_active:true,xp_reward:25,token_reward:10,chore_assignments:[{user_id:'p1',scheduled_for:date}],quest_submissions:[]});
 const chores=[{...entry('home-today','Vika kläder','2026-12-04'),chore_assignments:[{user_id:'a1',scheduled_for:'2026-12-04'}]}, {...entry('home-next','Tömma diskmaskinen','2026-12-06'),chore_assignments:[{user_id:'a1',scheduled_for:'2026-12-06'}]},entry('w1','Duka bordet','2026-12-05'),entry('dw-f','Tömma diskmaskinen · fredag','2026-12-04'),entry('dw-m','tömma  diskmaskinen · måndag','2026-11-30'),entry('dw-n','Tömma diskmaskinen · tillfälle 3/3',null),entry('dish-extra','Tömma diskmaskinen efter festen','2026-12-06'),entry('dw-next','Tömma diskmaskinen · tisdag','2026-12-08','next'),entry('w2','Plocka undan','2026-12-05'),entry('w3','Nästa veckas uppgift','2026-12-08','next')];
 const bank=[{id:'bank',title:'Vattna växterna',description:'Blommorna i vardagsrummet',is_active:true,required_people:2,scheduled_for:'2026-12-05',round_version:'v1',active_cycle_id:'cycle',estimated_minutes:10,xp_reward:25,token_reward:10,difficulty:'Lätt'}];
 const past=entry('past','Plocka disken efter frukost','2026-12-04');past.deadline_at='2026-12-04T10:00:00+01:00';chores.push(past);
 const rows={chore_bank_items:bank,family_members:[admin1,admin2,child],families:{name:'Testfamiljen'},notifications:${notices?JSON.stringify([{message:"En syssla har godkänts",created_at:"2026-12-04T20:00:00Z"}]):"[]"},family_ranking_prizes:[{day_prize:'Välj kvällens spel',week_prize:'Bestäm fredagsmyset'}], weekly_plans:[{id:'current',week_start:'2026-11-30',status:'open'},{id:'next',week_start:'2026-12-07',status:'open'}],chores};
 const rpc=async(name,args)=>await (await fetch('/mock-api',{method:'POST',body:JSON.stringify({name,args,user:session?.user.id})})).json();
 return {
 auth:{getUser:async()=>({data:{user:session?.user||null}}),getSession:async()=>({data:{session}}),onAuthStateChange(){}},
 from(table){
   let result=rows[table]||[];
   let isSingle=false,deleting=false;
   const q={then(resolve,reject){
     const read=table==='creature_ability_requests'?rpc('test_abilities',{}):table==='creature_chest_credits'?rpc('read_test_chests',{}):table==='chore_bank_reservations'?rpc('read_test_bank',{}):table==='notifications'?rpc(deleting?'clear_test_notices':'read_test_notices',{}):table==='quest_submissions'?rpc('read_test_submissions',{}):table==='chores'?rpc('read_test_submissions',{}).then(packet=>{
      for(const chore of chores){chore.quest_submissions=packet.data.filter(row=>row.chore_id===chore.id);if(chore.kind==='curse'&&chore.quest_submissions.some(row=>row.status==='approved'))chore.resolved_at='2026-12-04T18:00:00Z';}return rpc('read_deleted',{}).then(packet=>({data:chores.filter(chore=>!packet.data.includes(chore.id)),error:null}));
     }):Promise.resolve({data:isSingle&&Array.isArray(result)?result[0]:result,error:null});
     return read.then(resolve,reject);
   }};
   q.delete=()=>{deleting=true;return q};
   for(const name of ['select','in','order','limit','gt','is'])q[name]=()=>q;
   q.eq=(key,value)=>{if(key==='user_id'&&table==='family_members')result=result.filter(row=>row.user_id===value);return q};
   q.single=q.maybeSingle=()=>{isSingle=true;return q};
   return q;
 },
 rpc,channel(){return{on(){return this},subscribe(){return this}}},removeChannel(){},
 };
}};`;
(async()=>{
 const origin='http://127.0.0.1:8805', errors=[], mutations=[];
 const server=spawn('python3',['-m','http.server','8805','--bind','127.0.0.1'],{cwd:path.resolve(__dirname,'..'),stdio:'ignore'});
 let browser;
 try {
  for(let i=0;i<60;i++){
   if(await fetch(origin).then(r=>r.ok,()=>false))break;
   if(i===59)throw new Error('Local test server failed to start');
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox']});
 const time='2026-12-05T11:00:00+01:00';
 let notes=[
  {id:'p01',user_id:'p1',message:'Diskmaskinen nekades. Anledning: Prova igen.',created_at:time,read_at:null},
  {id:'a01',user_id:'a1',message:'Ny varelsebegäran: Snöugglan',created_at:time,read_at:null},
  {id:'b01',user_id:'a2',message:'Den andra vuxnas beslut',created_at:time,read_at:null},
 ],credits=[],missingRpc=false,failNextMark=false;
 const actions=[
  {id:'k01',status:'pending',requester_id:'p1',chore_id:'dw-f',request_type:'remove',created_at:time,effect_key:'r'},
  {id:'k02',status:'pending',requester_id:'a1',chore_id:'dw-f',request_type:'transfer',created_at:time,effect_key:'t'},
  {id:'k03',status:'approved',requester_id:'p1',chore_id:'dw-f',request_type:'transfer',created_at:time,effect_key:'t'},
 ];
 const sub=[{id:'p-submit',chore_id:'dw-f',user_id:'p1',status:'pending_approval',submitted_at:time,xp_reward:25,token_reward:10,chores:{title:'Tömma diskmaskinen · fredag',kind:'weekly'}}];
 async function boot(user,width=390){
  const page=await browser.newPage({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width<761,hasTouch:width<761,timezoneId:'Europe/Stockholm'});
  page.on('pageerror',err=>errors.push(String(err)));
  await page.route('**/*',async r=>{
   const url=r.request().url();
   if(url===origin+'/mock-api'){
    const {name,args,user}=r.request().postDataJSON();let data=[],error=null;
    if(name==='read_test_chests')data=credits.filter(c=>c.user_id===user&&!c.redeemed_at);
    if(name==='read_test_notices')data=notes.filter(n=>n.user_id===user);
    if(name==='test_abilities')data=actions;
    if(name==='read_test_submissions')data=sub;
    if(name==='mark_family_notifications_read'){
      mutations.push({name,user,args});
      if(failNextMark){failNextMark=false;error={code:'500',message:'Test failure'};}
      else if(missingRpc)error={code:'PGRST202'};
      else {let tally=0;notes.forEach(n=>{if(n.user_id===user&&args.p_notification_ids.includes(n.id)&&!n.read_at){n.read_at=time;tally++}});data=tally;}
    }
    if(name==='clear_test_notices')throw Error('History must not be deleted');
    return r.fulfill({json:{data,error}});
   }
   if(url.startsWith(origin+'/'))return r.continue();
   if(url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js'))return r.fulfill({contentType:'text/javascript',body:defs(user)});
   return r.abort();
  });
  await page.clock.setFixedTime(new Date(time));await page.goto(origin+'/');await page.locator('body.supabase-active').waitFor();
  return page;
 }
 const dialog='dialog.notice-inbox[open]', mark='[data-mark-notifications-read]';
 async function open(p){await p.locator('.notification-button').click();await p.locator(dialog).waitFor();}
  const a=await boot('a1'); await open(a);
  const replyTab=a.getByRole('button',{name:'Behöver svar, 2 väntar'});
  const newsTab=a.getByRole('button',{name:'Senaste nytt, 1 oläst'});
  assert.equal(await replyTab.getAttribute('aria-pressed'),'true');
  await newsTab.click();
  assert.equal(await newsTab.getAttribute('aria-pressed'),'true');
  assert.match(await a.locator(dialog).innerText(),/Ny varelsebegäran: Snöugglan/);
  assert.equal(await a.locator('[data-notification-action]').count(),0);
  await a.evaluate(()=>window.renderGame());
  assert.equal(await newsTab.getAttribute('aria-pressed'),'true');
  if(process.env.NOTIFICATIONS_SCREENSHOTS)await a.screenshot({animations:'disabled',path:process.env.NOTIFICATIONS_SCREENSHOTS+'/Aviseringar-Senaste-nytt.png'});
  await replyTab.click();
  assert.equal(await replyTab.getAttribute('aria-pressed'),'true');
  assert.doesNotMatch(await a.locator(dialog).innerText(),/Snöugglan/);
  if(process.env.NOTIFICATIONS_SCREENSHOTS)await a.screenshot({animations:'disabled',path:process.env.NOTIFICATIONS_SCREENSHOTS+'/Aviseringar-Behover-svar.png'});
  assert.equal(await a.locator('[data-action-id="k02"],[data-action-id="k03"]').count(),0);
  await a.locator('[data-action-id="k01"]').click();
  await a.waitForFunction(()=>document.activeElement?.dataset.abilityRequest==='k01');
  assert.equal(await a.locator(dialog).count(),0);
  await open(a);
  await a.locator('[data-action-id="p-submit"]').click();
  await a.waitForFunction(()=>document.activeElement?.dataset.submission==='p-submit');
  await open(a); await a.keyboard.press('Escape');
  await a.waitForFunction(()=>document.activeElement?.matches('.notification-button'));
  const child=await boot('p1',Number(process.env.NOTIFICATIONS_PLAYER_WIDTH)||390);await open(child);
  // A native dialog's close event can arrive after the next open. The
  // stale close must neither remove the reopened inbox nor steal focus.
  await child.evaluate(async()=>{
    const inbox=document.querySelector('dialog.notice-inbox[open]');
    const nativeClose=new Promise(resolve=>inbox.addEventListener('close',resolve,{once:true}));
    inbox.close();
    // Reopen synchronously so a network refresh cannot win this race.
    window.showNotifications();
    await nativeClose;
  });
  assert.equal(await child.locator(dialog).count(),1);
  assert.equal(await child.locator('[data-notifications-close]').evaluate(el=>el===document.activeElement),true);
  await child.keyboard.press('Escape');
  await child.locator('dialog.notice-inbox').waitFor({state:'detached'});
  assert.equal(await child.locator('.notification-button').evaluate(el=>el===document.activeElement),true);
  await open(child);
  assert.equal(await child.locator('[data-notification-action]').count(),0);
  assert.equal(await child.locator('[data-unread]').count(),1);
  assert.equal(await child.getByRole('group',{name:'Typ av avisering'}).count(),0);
  assert.equal(await child.locator(mark).innerText(),'Markera som läst');
  failNextMark=true;
  const feedback=child.locator(dialog+' [data-notice-read-error]');
  await child.locator(mark).click();
  await feedback.filter({hasText:'Försök igen'}).waitFor();
  assert.match(await feedback.innerText(),/Försök igen/);
  assert.equal(await child.locator('[data-unread]').count(),1);
  assert.equal(await child.locator(mark).evaluate(el=>el===document.activeElement),true);
  await child.evaluate(()=>window.renderGame());
  assert.match(await feedback.innerText(),/Försök igen/);
  assert.equal(await child.locator(mark).isEnabled(),true);
  await child.locator(mark).press('Enter');
  await child.locator(mark).waitFor({state:'hidden'});
  assert.equal(await feedback.innerText(),'');
  assert.equal(mutations.length,2);
  assert.equal(await child.locator('[data-unread]').count(),0);
  assert.equal(await child.evaluate(()=>document.activeElement?.id),'latest-news-title');
  await child.evaluate(()=>{
    window.gameState.notifications.unshift({id:'local-refresh',message:'Nyhet som kom efter läsning',createdAt:Date.now(),readAt:null});
    window.renderGame();
  });
  assert.equal(await child.locator(dialog).getByText('Nyhet som kom efter läsning').count(),1);
  assert.equal(await child.evaluate(()=>document.activeElement?.id),'latest-news-title',
    'New live content should not take focus away from the news heading');
  assert.match(await child.locator(dialog).innerText(),/Anledning: Prova igen/);
  assert.deepEqual(mutations[0].args,{p_family_id:'family',p_notification_ids:['p01']});
  assert.equal(notes.find(n=>n.id==='a01').read_at,null);
  await child.reload();await child.locator('body.supabase-active').waitFor();await open(child);
  assert.equal(await child.locator('[data-unread]').count(),0);
  // A local history can exceed the server's 20-item limit. An unread
  // entry older than the displayed history must not leave a stuck bell.
  await child.evaluate(()=>{
    const recent=Array.from({length:20},(_,i)=>({
      id:'recent-'+i,message:'Läst nyhet '+i,createdAt:Date.now()-i,readAt:Date.now()
    }));
    window.gameState.notifications=[
      {id:'old-unread',message:'Gammal oläst nyhet',createdAt:Date.now()-10000,readAt:null},
      ...recent
    ];
    window.renderGame();
  });
  assert.equal(await child.locator(dialog+' .notice-row').count(),20);
  assert.equal(await child.locator(mark).count(),0);
  assert.equal(await child.locator('.notification-button i').getAttribute('hidden'),'');
  assert.equal(await child.locator('.notification-button').getAttribute('aria-label'),'Aviseringar');
  const cSame=await boot('p1');await open(cSame);assert.equal(await cSame.locator('[data-unread]').count(),0);
  notes.push(
   {id:'p02',user_id:'p1',message:'Nyhet två',created_at:'2026-12-05T10:00:00+01:00',read_at:null},
   {id:'p03',user_id:'p1',message:'Nyhet tre',created_at:'2026-12-05T10:30:00+01:00',read_at:null},
  );
  for(const width of [320,1280]){
   for(const note of notes.filter(n=>['p02','p03'].includes(n.id)))note.read_at=null;
   const bulk=await boot('p1',width);
   await open(bulk);
   const button=bulk.getByRole('button',{name:'Markera alla som lästa',exact:true});
   await button.waitFor({timeout:2000});
   assert.equal(await bulk.locator('[data-unread]').count(),2);
   assert.equal(await bulk.locator(dialog).evaluate(el=>el.scrollWidth<=el.clientWidth),true);
   assert.ok(await button.evaluate(el=>el.offsetHeight>=44&&el.offsetWidth>=44));
   await button.click();
   await button.waitFor({state:'hidden'});
   assert.equal(await bulk.locator('[data-unread]').count(),0);
   const receipt=mutations.at(-1).args;
   assert.equal(receipt.p_family_id,'family');
   assert.deepEqual([...receipt.p_notification_ids].sort(),['p02','p03']);
   await bulk.close();
  }
  missingRpc=true;
  const b=await boot('a2',320);await open(b);
  await b.getByRole('button',{name:/^Senaste nytt/}).click();
  assert.equal(await b.locator(dialog).evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await b.locator(mark).click();await b.locator(mark).waitFor({state:'hidden'});
  await b.reload();await b.locator('body.supabase-active').waitFor();await open(b);
  await b.getByRole('button',{name:/^Senaste nytt/}).click();
  assert.equal(await b.locator('[data-unread]').count(),0);assert.match(await b.locator(dialog).innerText(),/Den andra vuxnas beslut/);
  credits.push({id:'diamond-b',family_id:'family',user_id:'a2',chest_type:'diamond',source:'weekly_reward:test',created_at:time});
  await b.evaluate((c)=>{window.remoteFamily.chestCredits.push(c);document.dispatchEvent(new Event('visibilitychange'));},credits[0]);
  assert.equal(await b.locator('.weekly-chest-notice[open]').count(),0);
  await b.keyboard.press('Escape');await b.locator('.weekly-chest-notice[open]').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Admin real actions, own request excluded, row links and focus, Escape/restoration, player history and persistence across fresh context, account-only mutations, 320/390 px, failed read receipt and retry, missing migration local fallback, compatible chest popup passed.');
 }finally{await browser?.close();server.kill()}
})().catch(err=>{console.error(err);process.exit(1)});
