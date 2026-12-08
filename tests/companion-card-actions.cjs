// Run: CHROMIUM_EXECUTABLE=/path/to/chromium node tests/companion-card-actions.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { mkdir } = require('node:fs/promises');
const origin = 'http://127.0.0.1:8809';

(async () => {
  const server = spawn('python3', ['-m', 'http.server', '8809', '--bind', '127.0.0.1'],
    { cwd: path.resolve(__dirname, '..'), stdio:'ignore' });
  let browser;
  try {
    let up;
    for (let i=0;i<60&&!up;i++) {
      up=await fetch(origin).then(response=>response.ok,()=>false);
      if(!up) await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.ok(up,'Local test server started');
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
    for (const width of [320,390,1280]) {
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<761});
      await page.clock.install({time:new Date('2026-12-05T16:30:00Z')});
      const errors=[];
      page.on('pageerror',error=>errors.push(String(error)));
      await page.route('**/*',route=>{
        const url=route.request().url();
        if(url.startsWith(origin+'/')) return route.continue();
        if(!url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js')) return route.abort();
        return route.fulfill({contentType:'text/javascript',body:`
          window.supabase={createClient(){
            const session={user:{id:'test'}};
            const c=(id,name,extra={})=>({id,creature_name:name,creature_id:name.toLowerCase(),rarity:'Common',level:1,creature_xp:0,...extra});
            const rows={families:{name:'Testfamilj'},family_members:[{user_id:'test',family_id:'family',role:'player',display_name:'Testspelare',is_active:true,tokens:125,xp:50}],
              creature_inventory:[
                c('ready','Aureon'),
                c('rest','Puddle',{cooldown_until:new Date(Date.now()+15000).toISOString()}),
                c('consumed','Dusty',{consumed_at:new Date(Date.now()-4000).toISOString()}),
                c('locked','Ripple'),
                c('pending','Shadowpaw',{level:2}),
                c('curse','Grumble',{is_cursed:true,rarity:'Common Curse'})
              ],creature_ability_requests:[{creature_instance_id:'pending',requester_id:'test',status:'pending'}]};
            return {
              auth:{getUser:async()=>({data:{user:session.user}}),getSession:async()=>({data:{session}}),onAuthStateChange(){}},
              from(table){
                const result=rows[table]||[];
                const q={then:(res,rej)=>Promise.resolve({data:result,error:null}).then(res,rej)};
                for(const key of ['select','eq','in','order','limit','gt','is','single','maybeSingle'])q[key]=()=>q;
                return q;
              },
              async rpc(name,args){
                if(name==='use_creature_ability'){
                  if(args.p_creature_instance_id!=='ready')throw Error('wrong creature');
                  rows.creature_inventory[0].cooldown_until=new Date(Date.now()+604800000).toISOString();
                  return {data:{ok:true,creature_name:'Aureon'},error:null};
                }
                return {data:[],error:null};
              },
              channel(){return {on(){return this},subscribe(){return this}}},removeChannel(){}
            };
          }};`});
      });
      await page.goto(origin);
      await page.locator('body.supabase-active').waitFor({timeout:5000});
      const nav=width<761?'.mobile-nav':'.main-nav';
      await page.locator(nav+' [data-view="varelser"]').click();
      const card=name=>page.locator('.creature-card').filter({has:page.getByRole('heading',{name:new RegExp(name)})});
      const ready=card('Aureon'),rest=card('Puddle'),locked=card('Ripple'),curse=card('Grumble');
      const action=ready.getByRole('button',{name:'Använd kraft'});
      assert.equal(await action.isEnabled(),true);
      assert.equal(await ready.getByText('Kraften är redo').isVisible(),false);
      assert.ok((await action.boundingBox()).height>=44);
      assert.equal(await rest.locator('[data-power-status]').isVisible(),true);
      assert.match(await rest.locator('[data-power-status]').innerText(),/^Vilar · /);
      assert.equal(await rest.getByRole('button').count(),0,'A resting card has one status, not a second disabled control');
      assert.equal(await card('Dusty').getByText('Förbrukad',{exact:true}).filter({visible:true}).count(),1);
      assert.equal(await locked.getByText('Låses upp på nivå 2').isVisible(),true);
      assert.equal(await locked.getByRole('button').count(),0);
      assert.equal(await curse.getByText('Förbannelse aktiv').isVisible(),true);
      assert.equal(await card('Shadowpaw').getByText('Väntar på admin',{exact:true}).filter({visible:true}).count(),1);
      const curseAction=curse.getByRole('link',{name:'Visa uppgift'});
      assert.ok((await curseAction.boundingBox()).height>=44);
      const layout=await page.locator('.creature-card').evaluateAll(cards=>cards.map(card=>{
        const area=card.getBoundingClientRect();
        const art=card.querySelector('.creature-art').getBoundingClientRect();
        const footer=card.querySelector('.creature-bottom').getBoundingClientRect();
        return area.left>=0&&area.right<=innerWidth+1&&footer.bottom<=area.bottom&&art.bottom<=footer.top+1;
      }));
      assert.ok(layout.every(Boolean),'All cards and their action rows fit the viewport without overlapping artwork');
      const screenshots=process.env.COMPANION_CARD_SCREENSHOTS;
      if(screenshots && width===390){
        await mkdir(screenshots,{recursive:true});
        await page.evaluate(() => window.scrollTo(0,0));
        await page.screenshot({path:path.join(screenshots,'foljeslagare-mobil.png')});
      }
      await page.clock.fastForward(16000);
      assert.equal(await rest.getByRole('button',{name:'Använd kraft'}).isEnabled(),true,'Cooldown expiry restores the usable action without navigation');
      assert.equal(await rest.locator('[data-power-status]').isVisible(),false);
      await action.click();
      await page.locator('[data-use-creature=ready]').click();
      await page.getByRole('button',{name:'Klart',exact:true}).click();
      assert.equal(await ready.getByRole('button').count(),0);
      assert.match(await ready.locator('[data-power-status]').innerText(),/^Vilar · /);
      await curseAction.click();
      assert.equal(await page.getByRole('heading',{name:'Uppdrag',exact:true}).isVisible(),true);
      await page.locator(nav+' [data-view="varelser"]').click();
      await page.getByRole('button',{name:'Varelsebibliotek',exact:true}).click();
      const categories=page.getByRole('group',{name:'Välj varelsekategori'});
      assert.equal(await categories.getByRole('button').count(),7);
      const allCategoriesFit=await categories.evaluate(group=>{
        const area=group.getBoundingClientRect();
        return [...group.querySelectorAll('button')].every(button=>{
          const rect=button.getBoundingClientRect();
          return rect.left>=area.left && rect.right<=area.right+1 && (innerWidth>760 || rect.height>=44);
        }) && group.scrollWidth<=group.clientWidth+1;
      });
      assert.ok(allCategoriesFit,'Every category is fully visible without a sideways swipe');
      if(screenshots && width===390) {
        const header=page.locator('.creature-library > summary');
        await header.scrollIntoViewIfNeeded();
        await page.screenshot({path:path.join(screenshots,'varelsebibliotek-mobil.png')});
      }
      await categories.getByRole('button',{name:/Förbannelser/}).click();
      assert.equal(await categories.getByRole('button',{name:/Förbannelser/}).getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('.library-category:visible').getAttribute('data-library-group'),'Cursed');
      await page.getByRole('searchbox').fill('Grumble');
      assert.equal(await page.locator('.library-card:visible').count(),1);
      await page.getByRole('button',{name:/Visa låst varelse: Grumble/}).click();
      assert.equal(await page.getByRole('heading',{name:'Grumble',exact:true}).isVisible(),true);
      await page.keyboard.press('Escape');
      assert.equal(await page.getByRole('button',{name:/Visa låst varelse: Grumble/}).evaluate(el=>el===document.activeElement),true);
      assert.deepEqual(errors,[]);
      console.log(width+': available action, single unavailable state, expiry, tap targets, curse link and visible library filters');
      await page.close();
    }
  } finally { await browser?.close();server.kill(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
