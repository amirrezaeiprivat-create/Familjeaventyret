// Uses local app files and mock family data. No production calls.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const base='http://bank-fixture.test/';
const a={family_id:'family',user_id:'a',display_name:'Adam',role:'player',is_active:true,xp:0,tokens:0};
const b={...a,user_id:'b',display_name:'Britt'};
const other={...a,user_id:'c',display_name:'Calle',role:'admin'};
const current={id:'w0',week_start:'2026-11-30',status:'open',auto_close_due_at:'2026-12-06T22:59Z'};
const next={id:'w1',week_start:'2026-12-07',status:'open',auto_close_due_at:'2026-12-13T22:59Z'};
const item=(id,title,date)=>({id,title,scheduled_for:date,required_people:2,xp_reward:25,token_reward:10,estimated_minutes:10,difficulty:'Lätt',is_active:true,round_version:id+'v1'});
const chore=(id,title,date,users,plan=current)=>({id,title,bank_round_id:id+'cycle',plan_id:plan.id,kind:'weekly',is_active:true,weekly_plans:plan,created_at:'2026-12-05T07:00Z',description:'En hjälpsam syssla',xp_reward:25,token_reward:10,difficulty:'Lätt',chore_assignments:users.map(user_id=>({user_id,scheduled_for:date})),quest_submissions:[]});
const row1=item('today','Rensa lådan','2026-12-05');
const row2=item('thisweek','Vattna växter','2026-12-06');
const row3=item('nextweek','Tvätta bilen','2026-12-08');
const full=item('full','Fullbokad grupp','2026-12-05');
full.active_cycle_id='fullcycle';
const items=[row1,row2,row3,full];
const reservations=[{item_id:row1.id,user_id:'c',cycle_id:'obsolete'}, ...['b','c'].map(user_id=>({item_id:full.id,user_id,cycle_id:full.active_cycle_id}))];
const chores=[chore('secret','Hemlig syssla','2026-12-08',['c'],next)];
const submissions=[], calls=[];
let bankFault=null;
function holdBankCall(kind,item,onRelease=()=>{}){
 let enter,release;
 const entered=new Promise(r=>enter=r),released=new Promise(r=>release=r);
 bankFault={kind,item,enter,released,onRelease};
 return {entered,release};
}
const shim=user=>`window.supabase={createClient(){
 const user=${JSON.stringify(user)},session={user:{id:user}},post=async(body)=>(await(await fetch('/fixture',{method:'POST',body:JSON.stringify({...body,user})})).json());
 const callbacks=[];
 window.fireFixture=(table)=>callbacks.filter(entry=>entry.table===table).forEach(entry=>entry.fn());
 return {auth:{getUser:async()=>({data:{user:session.user}}),getSession:async()=>({data:{session}}),onAuthStateChange(){}},rpc:(rpc,args)=>post({rpc,args}),from(table){
   let single=false;const filters={};
   const q={then(resolve,reject){return post({table,single,filters}).then(resolve,reject)},eq(key,value){filters[key]=value;return q},single(){single=true;return q},maybeSingle(){single=true;return q}};
   for(const method of ['select','in','order','limit','gt','is'])q[method]=()=>q;
   return q
 },channel(){return{on(_name,{table},fn){callbacks.push({table,fn});return this},subscribe(){return this}}},removeChannel(){}}}};`;
const done=(id,user,status)=>({id:id+user,chore_id:id,user_id:user,status,submitted_at:'2026-12-05T11:00Z',decided_at:status==='approved'?'2026-12-05T12:00Z':null,xp_reward:25,token_reward:10,chores:{title:chores.find(c=>c.id===id).title,kind:'weekly'}});
let time='2026-12-05T15:00:00+01:00';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined,headless:true,args:['--no-sandbox']});
 try{
 const errors=[];
 async function boot(user,width=390){
  const page=await browser.newPage({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width<761,hasTouch:width<761,timezoneId:'Europe/Stockholm'});
  page.on('pageerror',err=>errors.push(String(err)));
  await page.route('**/*',async r=>{
   const url=r.request().url();
   if(url===base+'fixture'){
    const {user,table,filters,single,rpc,args}=r.request().postDataJSON();let data=[],error=null;
    if(table){
     data={families:[{name:'Familj'}],family_members:[a,b,other],weekly_plans:[current,next],chores,chore_bank_items:items,chore_bank_reservations:reservations,quest_submissions:submissions}[table]||[];
     if(filters.user_id&&table==='family_members')data=data.filter(x=>x.user_id===filters.user_id);
     if(single)data=data[0]??null;
    }else{
     calls.push({rpc,args,user});
     if(bankFault?.kind===rpc&&bankFault.item===args?.p_item_id){
      const fault=bankFault;bankFault=null;fault.enter();
      const message=await fault.released;
      fault.onRelease();
      return r.fulfill({json:{data:null,error:{message}}});
     }
     if(rpc==='claim_chore_bank_round'){
      const i=items.find(r=>r.id===args.p_item_id);
      assert.equal(args.p_expected_round,i.round_version);
      i.active_cycle_id ||= i.id+'cycle';
      reservations.push({item_id:i.id,user_id:user,cycle_id:i.active_cycle_id});
      const held=reservations.filter(r=>r.item_id===i.id&&r.cycle_id===i.active_cycle_id);
      if(held.length===i.required_people){
       data='chore-'+i.id;
       chores.push(chore(data,i.title,i.scheduled_for,held.map(r=>r.user_id),i===row3?next:current));
       reservations.splice(0,reservations.length,...reservations.filter(r=>r.cycle_id!==i.active_cycle_id));
       i.active_cycle_id=null;i.round_closed_at='2026-12-05T07:00Z';i.round_version+='done';
      }else data=null;
     }
     if(rpc==='cancel_chore_bank_reservation'){
      const i=items.find(r=>r.id===args.p_item_id);
      reservations.splice(0,reservations.length,...reservations.filter(r=>r.cycle_id!==i.active_cycle_id||r.user_id!==user));
     }
     if(rpc==='submit_chore'){
      const c=chores.find(entry=>entry.id===args.p_chore_id);
      assert.ok(c.chore_assignments.some(assignment=>assignment.user_id===user));
      data='submission-'+c.id;
      submissions.push(done(c.id,user,'pending_approval'));
     }
    }
    return r.fulfill({json:{data,error}});
   }
   if(url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js'))return r.fulfill({contentType:'text/javascript',body:shim(user)});
   if(!url.startsWith(base))return r.abort();
   const pathname=new URL(url).pathname.replace(/^\//,'')||'index.html';
   try{return await r.fulfill({path:path.join(root,pathname),...(pathname.endsWith('.js')?{contentType:'text/javascript'}:{})})}
   catch(e){return r.abort()}
  });
  await page.clock.setFixedTime(new Date(time));
  await page.goto(base);
  await page.locator('body.supabase-active').waitFor();
  await page.locator((width<761?'.mobile-nav ':'.main-nav ')+'[data-view="uppdrag"]').click();
  await openBank(page);
  return page;
 }
 const bank=p=>p.getByRole('region',{name:'Sysselbanken'});
 const card=(p,title)=>bank(p).locator('.chore-bank-offer').filter({hasText:title});
 const openBank=async p=>{
  const tab=p.locator('[data-quest-workspace="bank"]');
  if(await tab.getAttribute('aria-pressed')!=='true')await tab.click();
  await bank(p).waitFor();
 };
 const reserve=async(p,title)=>{await openBank(p);await card(p,title).getByRole('button',{name:'Reservera plats'}).click();};
 const wait=(p,title,label)=>card(p,title).getByText(label,{exact:true}).waitFor();
 const link=async(p,title)=>{await openBank(p);await bank(p).getByRole('link',{name:'Visa sysslan: '+title}).click();};
 const target=(p,id)=>p.locator('[data-bank-quest-target="'+id+'"]');
 const status=async(p,id,s)=>assert.equal(await target(p,id).locator('.quest-row').getAttribute('data-quest-status'),s);
 const page=await boot('a');
 const pageB=await boot('b');
 assert.match(await card(page,row1.title).innerText(),/Sista bokningsdag: lördag 5 dec./);
 assert.match(await card(page,row1.title).locator('.bank-booking-expiry').innerText(),/Bokningen löper ut om gruppen inte blir full den dagen/);
 await wait(page,row1.title,'2 platser kvar');
 const fullGroup=bank(page).locator('[data-player-disclosure="bank-full"]');
 assert.equal(await fullGroup.evaluate(el=>el.open),false);
 assert.equal(await bank(page).getByRole('region',{name:'Hitta en syssla'}).getByText(full.title).count(),0);
 await fullGroup.locator('summary').click();
 await wait(page,full.title,'Fullbokat');
 assert.equal(await card(page,full.title).getByRole('button').count(),0);
 // Realtime can replace the original button while its request is still in flight.
 for (const width of [320,390,1250]){
  const slow=await boot('a',width);
  const selector=()=>card(slow,row1.title).getByRole('button',{name:'Reservera plats'});
  const delayed=holdBankCall('claim_chore_bank_round',row1.id);
  try{
   const count=()=>calls.filter(x=>x.rpc==='claim_chore_bank_round'&&x.args.p_item_id===row1.id).length;
   const before=count();
   await selector().click();
   await delayed.entered;
   const pendingBooking=card(slow,row1.title).getByRole('button',{name:'Bokar plats…'});
   assert.equal(await pendingBooking.getAttribute('aria-busy'),'true');
   await slow.evaluate(()=>window.renderGame());
   assert.equal(await pendingBooking.isDisabled(),true,'a refreshed card must remain disabled while saving');
   assert.equal(await card(slow,row2.title).getByRole('button',{name:'Reservera plats'}).isEnabled(),true);
   assert.equal(count(),before+1);
  }finally{delayed.release('Failed to fetch');}
  await slow.locator('#toast').getByText('Kunde inte reservera platsen. Försök igen.',{exact:true}).waitFor();
  assert.equal(await selector().isEnabled(),true,'the refreshed button must be retryable after a failed request');
  await selector().click();
  await wait(slow,row1.title,'Din plats är bokad');
  const nav=width<761?'.mobile-nav':'.main-nav';
  await slow.locator(nav+' [data-view="hem"]').click();
  const bookingLink=slow.locator('.home-schedule-group > .quest-path')
    .getByRole('link',{name:'Visa reservation för '+row1.title});
  assert.equal(await bookingLink.isVisible(),true,'When no chore is assigned, show the booked one directly on Home');
  assert.equal(await slow.locator('.home-next-empty').count(),0);
  const bookingBounds=await bookingLink.boundingBox();
  assert.ok(bookingBounds.height>=44&&bookingBounds.width>=44,'The booking link needs a 44px touch target');
  assert.ok(await bookingLink.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return rect.left>=0&&rect.right<=document.documentElement.clientWidth;
  }),'The booking shortcut must fit within the screen');

  // A fresh assignment must replace the reservation as the next action,
  // but leave the reservation available under today's other items.
  const real=chore('real-today','Plocka ur diskmaskinen','2026-12-05',['a']);
  delete real.bank_round_id;
  chores.push(real);
  try{
   await slow.evaluate(()=>window.fireFixture('chores'));
   const priority=slow.locator('.home-schedule-group > .quest-path .is-next');
   await priority.getByText(real.title,{exact:true}).waitFor();
   assert.equal(await priority.locator('[data-quest-primary]').isVisible(),true);
   assert.equal(await bookingLink.count(),0,'An assignment should take precedence over a reservation');
   const more=slow.locator('.home-today-more');
   assert.equal(await more.evaluate(el=>el.open),false);
   await more.locator('summary').click();
   await more.getByRole('link',{name:'Visa reservation för '+row1.title}).waitFor({state:'visible'});
  }finally{chores.splice(chores.indexOf(real),1);}
  await slow.evaluate(()=>window.fireFixture('chores'));
  await bookingLink.waitFor();
  await bookingLink.press('Enter');
  const focusedBooking=card(slow,row1.title);
  assert.equal(await focusedBooking.evaluate(el=>el===document.activeElement),true);
  assert.equal(await focusedBooking.getAttribute('aria-label'),row1.title);
  await slow.evaluate(()=>window.renderGame());
  assert.equal(await focusedBooking.evaluate(el=>el===document.activeElement),true,
   'A refresh must not steal focus from the reservation opened from Home');
  assert.equal(await slow.locator('[data-quest-workspace="bank"]').getAttribute('aria-pressed'),'true');
  const stale=holdBankCall('cancel_chore_bank_reservation',row1.id,()=>{
   row1.round_version+='-new';
   reservations.splice(0,reservations.length,...reservations.filter(r=>r.item_id!==row1.id||r.user_id!=='a'));
  });
  await card(slow,row1.title).getByRole('button',{name:'Lämna platsen'}).click();
  await stale.entered;
  const pendingCancel=card(slow,row1.title).getByRole('button',{name:'Lämnar platsen…'});
  assert.equal(await pendingCancel.isDisabled(),true);
  stale.release('Omgången har ändrats. Ladda om listan.');
  await wait(slow,row1.title,'2 platser kvar');
  await slow.locator('#toast').getByText('Sysslan har ändrats. Kontrollera de aktuella platserna.',{exact:true}).waitFor();
  await slow.close();
 }
 // Update instances opened before the new mock round versions.
 await page.evaluate(()=>window.fireFixture('chore_bank_items'));
 await page.waitForFunction(()=>document.querySelector('[data-claim-bank-chore="today"]').dataset.bankRound===window.remoteFamily.choreBankItems.find(i=>i.id==='today').round_version&&window.remoteFamily.choreBankItems.find(i=>i.id==='today').round_version.endsWith('-new-new'));
 await pageB.evaluate(()=>window.fireFixture('chore_bank_items'));
 await pageB.waitForFunction(()=>window.remoteFamily.choreBankItems.find(i=>i.id==='today').round_version.endsWith('-new-new'));
 await reserve(page,row1.title);
 await wait(page,row1.title,'1 person till behövs');
 await wait(page,row1.title,'Din plats är bokad');
 assert.equal(await page.locator('#toast').innerText(),'Din plats är bokad.');
 const myReservations=bank(page).getByRole('region',{name:'Mina bokningar'});
 assert.equal(await myReservations.getByText(row1.title,{exact:true}).isVisible(),true);
 assert.ok((await myReservations.boundingBox()).y < (await bank(page).getByRole('region',{name:'Hitta en syssla'}).boundingBox()).y);
 assert.equal(await fullGroup.evaluate(el=>el.open),true);
 await fullGroup.locator('summary').click();
 if(process.env.BANK_PREVIEW_PATH){await bank(page).screenshot({path:process.env.BANK_PREVIEW_PATH,style:'#toast,.mobile-nav{visibility:hidden!important}'});}
 await page.reload();await page.locator('body.supabase-active').waitFor();await page.locator('.mobile-nav [data-view="uppdrag"]').click();await openBank(page);
 await wait(page,row1.title,'1 person till behövs');
 await card(page,row1.title).getByRole('button',{name:'Lämna platsen'}).click();
 await wait(page,row1.title,'2 platser kvar');
 assert.equal(await myReservations.count(),0);
 await reserve(page,row1.title);await wait(page,row1.title,'1 person till behövs');
 await reserve(pageB,row1.title);await wait(pageB,row1.title,'Att göra');
 await page.evaluate(()=>window.fireFixture('chore_bank_items'));
 await wait(page,row1.title,'Att göra');
 assert.equal(await card(page,row1.title).getByRole('button',{name:'Lämna platsen'}).count(),0);
 await link(page,row1.title);await status(page,'chore-today','ready');
 assert.equal(await target(page,'chore-today').evaluate(el=>el===document.activeElement),true);
 await page.evaluate(()=>window.renderGame());
 assert.equal(await target(page,'chore-today').evaluate(el=>el===document.activeElement),true,
  'A refresh must not steal focus from the assigned bank chore');
 await target(page,'chore-today').getByRole('button',{name:'Markera som klar'}).click();
 await page.getByText('Sysslan är skickad och väntar på godkännande.',{exact:true}).waitFor();
 await openBank(page);
 await wait(page,row1.title,'Väntar på godkännande');
 await link(page,row1.title);await status(page,'chore-today','pending');
 assert.equal(await page.locator('[data-quest-group="pending"]').getAttribute('aria-pressed'),'true');
 submissions[0]=done('chore-today','a','rejected');
 await page.reload();await page.locator('body.supabase-active').waitFor();await page.locator('.mobile-nav [data-view="uppdrag"]').click();await openBank(page);
 await wait(page,row1.title,'Gör om');
 await link(page,row1.title);await status(page,'chore-today','rejected');
 assert.equal(await page.locator('[data-quest-group="returned"]').getAttribute('aria-pressed'),'true');
 submissions[0]=done('chore-today','a','approved');
 await page.reload();await page.locator('body.supabase-active').waitFor();await page.locator('.mobile-nav [data-view="uppdrag"]').click();
 await openBank(page);await wait(page,row1.title,'Godkänd');
 await link(page,row1.title);await status(page,'chore-today','approved');
 assert.equal(await page.locator('[data-quest-group="approved"]').getAttribute('aria-pressed'),'true');
 await link(pageB,row1.title);await status(pageB,'chore-today','ready');
 for(const item of [row2,row3]){
  await reserve(page,item.title);await wait(page,item.title,'1 person till behövs');
  await reserve(pageB,item.title);await wait(pageB,item.title,'Planerad');
  await page.evaluate(()=>window.fireFixture('chore_bank_items'));await wait(page,item.title,'Planerad');
 }
 await link(page,row2.title);await status(page,'chore-thisweek','planned');
 assert.equal(await target(page,'chore-thisweek').locator('.quest-action').isDisabled(),true);
 assert.equal(await page.locator('.quest-results').getByText(row3.title,{exact:true}).count(),0);
 await link(page,row3.title);await status(page,'chore-nextweek','planned');
 assert.equal(await page.locator('.bank-v2-quest-preview').getByText(row3.title,{exact:true}).isVisible(),true);
 assert.equal(await target(page,'chore-nextweek').locator('.quest-action').isDisabled(),true);
 await page.getByRole('button',{name:'Tillbaka till Sysselbanken',exact:true}).click();
 assert.equal(await page.locator('.bank-v2-quest-preview').count(),0);
 assert.equal(await bank(page).getByRole('link',{name:'Visa sysslan: '+row3.title}).evaluate(el=>el===document.activeElement),true);
 const admin=await boot('c',1250);
 assert.equal(await card(admin,row1.title).count(),0);
 assert.equal(await card(admin,row2.title).count(),0);
 assert.equal(await card(admin,row3.title).count(),0);
 await wait(admin,'Hemlig syssla','Planerad');
 const deskFull=bank(admin).locator('[data-player-disclosure="bank-full"]');
 assert.equal(await deskFull.evaluate(el=>el.open),false);
 await deskFull.locator('summary').click();
 await wait(admin,full.title,'Fullbokat');
 assert.equal(await page.getByText('Hemlig syssla',{exact:true}).count(),0);
 time='2026-12-06T23:59:01+01:00';
 const cutoff=await boot('b');
 await link(cutoff,row2.title);
 const expiredTarget=target(cutoff,'chore-thisweek');
 assert.equal(await expiredTarget.isVisible(),true);
 assert.equal(await expiredTarget.getByRole('button',{name:'Markera som klar'}).count(),0);
 assert.match(await expiredTarget.innerText(),/Tiden för inlämning har gått ut|Veckan är stängd/);
 assert.deepEqual(errors,[]);
 console.log('Pass: distinct current slots, stale cycles ignored, full, reserve/cancel, reload, assignment on realtime, ready/pending/approved focus, this-week/next-week planned, disabled early action, own-only for player/admin, expired assignment has no submit after cutoff; pending buttons survive rerenders, retry after request failure and refresh after stale cancellation at 320/390/1250.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
