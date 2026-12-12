// Run from any dir with Playwright: CHROMIUM_EXECUTABLE=/path/to/chromium node tests/first-companion-chest.cjs
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {mkdir}=require('node:fs/promises');
const path=require('node:path');
const origin='http://127.0.0.1:8812';

const fixture=`
window.supabase={createClient(){
 const user={id:'viewer'};
 const member={user_id:user.id,family_id:'family',role:'player',display_name:'Testspelare',is_active:true,tokens:20,xp:50};
 const creatures=[],credits=[];
 window.testUseChestCredit=(id)=>{
   credits.push({id,chest_type:'diamond',redeemed_at:null});
   window.remoteFamily.chestCredits=credits;
   window.renderGame();
 };
 window.testSetBalance=(tokens)=>{
   member.tokens=tokens;
   window.gameState.tokens=tokens;
   window.renderGame();
 };
 window.testChestCalls=[];
 const rows={families:{name:'Testfamilj'},family_members:[member],creature_inventory:creatures,creature_chest_credits:credits};
 return {
   auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
   from(table){
     const result=rows[table]||[];
     const q={then:(res,rej)=>Promise.resolve({data:result,error:null}).then(res,rej)};
     for(const key of ['select','eq','in','order','limit','gt','is','single','maybeSingle'])q[key]=()=>q;
     return q;
   },
   async rpc(name,args){
     if(name==='open_creature_chest'){
       window.testChestCalls.push(args);
       member.tokens-=35;
       creatures.push({id:'shelly-1',creature_id:'shelly',creature_name:'Shelly',rarity:'Common',level:1,creature_xp:0});
       return {data:{creature_name:'Shelly',rarity:'Common',is_duplicate:false,is_cursed:false},error:null};
     }
     return {data:[],error:null};
   },
   channel(){return {on(){return this},subscribe(){return this}}},removeChannel(){}
 };
}};`;

(async()=>{
 const server=spawn('python3',['-m','http.server','8812','--bind','127.0.0.1'],{cwd:path.resolve(__dirname,'..'),stdio:'ignore'});
 let browser;
 try {
  let up;
  for(let i=0;i<60&&!up;i++){
    up=await fetch(origin).then(r=>r.ok,()=>false);
    if(!up)await new Promise(r=>setTimeout(r,50));
  }
  assert.ok(up,'Local test server started');
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
  const shots=process.env.FIRST_COMPANION_SCREENSHOTS;
  if(shots)await mkdir(shots,{recursive:true});
  for(const width of [320,390,1280]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<761,timezoneId:'Europe/Stockholm'});
    await page.clock.setFixedTime(new Date('2026-12-12T19:00:00Z'));
    const errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(origin+'/'))return route.continue();
      if(!url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js'))return route.abort();
      return route.fulfill({contentType:'text/javascript',body:fixture});
    });
    await page.goto(origin);
    await page.locator('body.supabase-active').waitFor();
    await page.locator((width<761?'.mobile-nav':'.main-nav')+' [data-view="varelser"]').click();

    const shop=page.getByRole('region',{name:'Kistor',exact:true});
    const pick=shop.locator('[data-first-chest]');
    const firstButton=pick.getByRole('button',{name:'Öppna träkista för 35 mynt',exact:true});
    assert.equal(await pick.getByRole('heading',{name:'Din första följeslagare'}).count(),1);
    assert.equal(await firstButton.isEnabled(),false);
    assert.match(await pick.innerText(),/10 % risk för förbannelse/);
    assert.match(await pick.innerText(),/15 mynt saknas/);
    assert.equal(await firstButton.getAttribute('aria-describedby'),'chest-risk-1-outcome chest-risk-1 chest-risk-1-shortfall');
    assert.match(await shop.locator('[data-chest-shop-balance]').innerText(),/20 mynt/);
    const chances=await shop.locator('.chest-risk').allTextContents();
    assert.deepEqual(chances,['10 % risk för förbannelse','5 % risk för förbannelse','2 % risk för förbannelse','1 % risk för förbannelse']);
    assert.equal(await shop.locator('[data-chest][data-price]').count(),4,'No chest hidden or duplicated');
    assert.ok((await firstButton.boundingBox()).height>=44);
    assert.ok((await firstButton.boundingBox()).width>=44);
    assert.ok(await shop.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Shop does not overflow');
    assert.ok(await pick.evaluate(el=>el.getBoundingClientRect().right<=innerWidth),'Featured chest fits');
    if(shots&&width===390)await page.screenshot({path:path.join(shots,'Varelser-forsta-kistan-saknar-mynt.png')});
    await page.getByRole('button',{name:'Varelsebibliotek',exact:true}).click();
    const library=page.locator('.creature-library');
    assert.equal(await library.evaluate(el=>el.open),true);
    assert.equal(await library.locator('summary').evaluate(el=>el===document.activeElement),true);
    await library.locator('summary').click();

    await page.evaluate(()=>window.testSetBalance(35));
    assert.equal(await firstButton.isEnabled(),true);
    assert.equal(await pick.getByText('15 mynt saknas').count(),0);
    if(shots&&width!==320){
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
      await page.screenshot({path:path.join(shots,`Varelser-forsta-kistan-${width}.png`)});
    }
    await firstButton.click();
    await page.getByRole('heading',{name:'Möt Shelly!'}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.testChestCalls.map(({p_family_id,p_chest_type,p_credit_id})=>[p_family_id,p_chest_type,p_credit_id])),[['family','wooden',null]]);
    await page.getByRole('button',{name:'Härligt!'}).click();
    assert.equal(await page.getByRole('heading',{name:'Dina följeslagare'}).isVisible(),true);
    assert.equal(await pick.count(),0,'The focus card is first-time only');
    assert.equal(await shop.locator('[data-chest][data-price]').count(),4);
    assert.deepEqual(errors,[]);
    await page.close();
  }

  const free=await browser.newPage({viewport:{width:390,height:844}});
  await free.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue()
   :route.request().url().startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js')?route.fulfill({contentType:'text/javascript',body:fixture}):route.abort());
  await free.goto(origin);
  await free.locator('body.supabase-active').waitFor();
  await free.locator('.mobile-nav [data-view="varelser"]').click();
  await free.evaluate(()=>window.testUseChestCredit('free-diamond'));
  const credit=free.getByRole('button',{name:'Öppna gratis diamantkista'});
  await credit.waitFor();
  assert.equal(await free.locator('[data-first-chest]').count(),0,'A free chest takes priority over the paid suggestion');
  assert.ok(await credit.evaluate(el=>el.closest('.creature-chest-credits').nextElementSibling?.classList.contains('chest-row')));
  assert.equal(await free.locator('.chest-row [data-chest]').count(),4);
  console.log('First companion: recommended chest, exact shortfall, risk, free chest priority, library focus, and existing purchase flow passed (320/390/1280).');
 }finally{
  await browser?.close();
  server.kill();
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
