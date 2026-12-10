const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { readFile, writeFile } = require('node:fs/promises');
const origin = 'http://127.0.0.1:8809';

const mockClient = `
(() => {
  const members = [{id:'m1',family_id:'f',user_id:'a',display_name:'Alex',role:'member',xp:125,tokens:90,streak:3,is_active:true,avatar_key:'fox'}];
  const chores = ['Duka bordet','Vattna blommorna','Tömma diskmaskinen'].map((title,i)=>({
    id:'c'+i,kind:'weekly',plan_id:'week',title,is_active:true,xp_reward:25,token_reward:10,difficulty:'Lätt',
    created_at:'2026-12-05T10:00:00Z',chore_assignments:[{user_id:'a',scheduled_for:'2026-12-05'}],quest_submissions:[]
  }));
  chores.push({id:'curse',kind:'curse',title:'En testförbannelse',description:'Torka bordet',
    is_active:true,deadline_at:'2026-12-05T23:15:00Z',created_at:'2026-12-05T10:00:00Z',
    chore_assignments:[{user_id:'a'}],quest_submissions:[]});
  const rows = {families:{name:'Testfamiljen'},family_members:members, weekly_plans:[{id:'week',week_start:'2026-11-30',status:'open'}],chores};
  window.supabase = {createClient(){
    const user={id:'a',user_metadata:{display_name:'Alex'}};
    return {
      auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
      from(table){
        let data=rows[table]||[];
        const q={then:(good,bad)=>Promise.resolve({data,error:null}).then(good,bad)};
        for(const k of ['select','in','order','limit','gt','is','single','maybeSingle'])q[k]=()=>q;
        q.eq=(k,v)=>{if(table==='family_members'&&k==='user_id')data=data.filter(x=>x.user_id===v);return q};
        return q;
      },
      rpc:async()=>({data:[],error:null}),
      channel(){return {on(){return this},subscribe(){return this}}},removeChannel(){}
    };
  }};
})();
`;

(async () => {
  const server = spawn('python3', ['-m', 'http.server', '8809', '--bind', '127.0.0.1'], {
    cwd: path.join(__dirname, '..'), stdio: 'ignore'
  });
  let browser;
  try {
    let ready;
    for (let i = 0; i < 60 && !ready; i++) {
      ready = await fetch(origin).then(r => r.ok, () => false);
      if (!ready) await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(ready);
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox'] });
    for (const [role, inset] of [['admin',34],['member',34],['member',0]]) {
      const page = await browser.newPage({...devices['iPhone 13'],deviceScaleFactor:1});
      const errors = [];
      page.on('pageerror', err => errors.push(String(err)));
      await page.clock.setFixedTime(new Date('2026-12-05T16:30:00Z'));
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin && url.pathname === '/mobile.html') {
          const markup = await readFile(path.join(__dirname,'..','mobile.html'),'utf8');
          return route.fulfill({contentType:'text/html',body:markup.replace('</head>',
            '<style>html{--phone-safe-top:47px;--phone-safe-bottom:'+inset+'px}</style></head>')});
        }
        if (url.origin === origin) return route.continue();
        if (url.hostname === 'cdn.jsdelivr.net') return route.fulfill({contentType:'text/javascript',
          body:mockClient.replace("role:'member'","role:'"+role+"'")});
        return route.abort();
      });
      await page.goto(origin);
      const game = page.frameLocator('#phone-app');
      await game.locator('body.supabase-active').waitFor();
      const menu = game.getByRole('navigation',{name:'Mobilmeny'});
      const bounds = await menu.evaluate(nav => {
        const bar = nav.getBoundingClientRect();
        const buttons = [...nav.querySelectorAll('button')].filter(el=>!el.hidden);
        return {height:bar.height,bg:getComputedStyle(nav).backgroundColor,bottom:bar.bottom,
          viewport:window.innerHeight,count:buttons.length,items:buttons.map(button=>{
            const icon=button.querySelector('.mobile-nav-icon').getBoundingClientRect();
            const text=button.querySelector('small').getBoundingClientRect();
            return {above:icon.top-bar.top,below:bar.bottom-text.bottom,
              hitHeight:button.getBoundingClientRect().height};
          })};
      });
      assert.equal(bounds.bg,'rgb(255, 255, 255)');
      assert.equal(bounds.count,5);
      assert.equal(bounds.bottom,bounds.viewport);
      assert.equal(bounds.height,64+inset);
      for(const item of bounds.items) {
        assert.ok(Math.abs(item.above-item.below)<=2, JSON.stringify(item));
        assert.ok(item.hitHeight>=44);
        assert.ok(item.below>=inset/2);
      }
      if(role==='admin') {
        const trigger=menu.getByRole('button',{name:'Lägg till syssla',exact:true});
        await trigger.tap();
        const shortcuts=game.locator('#admin-quick-actions');
        await shortcuts.waitFor();
        const [bar,overlay]=await Promise.all([menu.boundingBox(),shortcuts.boundingBox()]);
        assert.ok(Math.abs(bar.y-overlay.y-overlay.height)<=1,'overlay ends at the menu border');
        await trigger.tap();
        await shortcuts.waitFor({state:'hidden'});
      }
      await menu.getByRole('button',{name:'Ranking'}).tap();
      await game.locator('.ranking-card').waitFor();
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('Centered phone navigation: '+role+' / '+inset+'px inset');
    }
    for (const [name,device] of [['iPhone',devices['iPhone 13']],['Android',devices['Pixel 7']],['dator',{viewport:{width:1280,height:800}}],['surfplatta',devices['iPad Pro 11']]]) {
      const phone = ['iPhone','Android'].includes(name);
      const page = await browser.newPage({...device, timezoneId:'America/New_York'});
      const errors = [];
      page.on('pageerror', err => errors.push(String(err)));
      await page.clock.setFixedTime(new Date('2026-12-05T16:30:00Z'));
      await page.route('**/*', route => {
        const url = route.request().url();
        if (url.startsWith(origin + '/')) return route.continue();
        if (url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js')) return route.fulfill({ contentType:'text/javascript',body:mockClient });
        return route.abort();
      });
      const cdp = await page.context().newCDPSession(page);
      const {width:w,height:h} = device.viewport;
      const snapshot = async (label,width,height) => {
        const {data} = await cdp.send('Page.captureScreenshot', {format:'png',clip:{x:0,y:0,width,height,scale:1}});
        const png=Buffer.from(data,'base64');
        assert.equal(png.readUInt32BE(16),width);
        assert.equal(png.readUInt32BE(20),height);
        await writeFile(path.join(process.env.PHONE_PREVIEW_DIR,'familjeaventyret-'+label+'.png'),png);
      };
      const resize = (width,height,type,angle) => cdp.send('Emulation.setDeviceMetricsOverride', {
        width,height,screenWidth:w,screenHeight:h,deviceScaleFactor:1,mobile:Boolean(device.isMobile),screenOrientation:{type,angle}
      });
      if (phone) await resize(w,h,'portraitPrimary',0);
      await page.goto(origin);
      if (!phone) {
        await page.locator('body.supabase-active').waitFor({timeout:5000});
        assert.equal(await page.locator('#phone-app').count(),0);
        assert.match(await page.locator('.curse-banner .curse-task small').innerText(),/Deadline: 6 dec[^\d]*00:15/);
      } else {
        const host = page.locator('#phone-app');
        const game = page.frameLocator('#phone-app');
        await game.locator('body.supabase-active').waitFor({timeout:7000});
        assert.equal(new URL(page.url()).pathname,'/mobile.html');
        const original = await game.locator('body').evaluate(el => ({
          width:el.ownerDocument.defaultView.innerWidth, height:el.ownerDocument.defaultView.innerHeight
        }));
        assert.deepEqual(original,{width:w,height:h});
        const toastFit=await game.locator('#toast').evaluate(el=>{
          el.ownerDocument.defaultView.showToast('Kunde inte skicka in sysslan. Försök igen.');
          const toast=el.getBoundingClientRect();
          const nav=el.ownerDocument.querySelector('.mobile-nav').getBoundingClientRect();
          return {bottom:toast.bottom,navTop:nav.top,left:toast.left,right:toast.right};
        });
        assert.ok(toastFit.bottom<=toastFit.navTop-6,`${name}: feedback does not cover the bottom menu (${JSON.stringify(toastFit)})`);
        assert.ok(toastFit.left>=10 && toastFit.right<=w-10,`${name}: feedback fits within the viewport`);

        await game.locator('.mobile-nav [data-view="uppdrag"]').tap();
        await game.locator('.quests-page-head').waitFor({timeout:5000});
        assert.match(await game.locator('.curse-banner .curse-task small').innerText(),/Deadline: 6 dec[^\d]*00:15/);
        await game.locator('body').evaluate(el => {
          el.dataset.orientationSentinel='original';
          el.ownerDocument.defaultView.scrollTo({top:70,behavior:'instant'});
        });
        if (name==='iPhone'&&process.env.PHONE_PREVIEW_DIR) {
          await snapshot('staende',w,h);
        }
        for (const [type,angle,wanted] of [['landscapePrimary',90,'left'],['landscapeSecondary',270,'right']]) {
          await resize(h,w,type,angle);
          await page.locator(`html[data-phone-turn="${wanted}"]`).waitFor({state:'attached',timeout:5000});
          const turn=await host.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).b);
          assert.equal(Math.round(turn),angle===90?-1:1);
          const box=await host.boundingBox();
          assert.deepEqual(box,{x:0,y:0,width:h,height:w});
          assert.deepEqual(await game.locator('body').evaluate(el => ({
            width:el.ownerDocument.defaultView.innerWidth, height:el.ownerDocument.defaultView.innerHeight
          })),original);
          assert.equal(await game.locator('body').getAttribute('data-orientation-sentinel'),'original');
          await game.locator('.quests-page-head').waitFor({timeout:5000});
          await game.locator('body').evaluate(el => el.ownerDocument.defaultView.scrollTo({top:70,behavior:'instant'}));
          const scrollY = () => game.locator('body').evaluate(el => el.ownerDocument.defaultView.scrollY);
          const previousScroll = await scrollY();
          assert.ok(previousScroll > 0);
          // Simulate browser bars taking some of the physical landscape area.
          await resize(h-38,w-38,type,angle);
          await page.waitForFunction(() => Number(document.querySelector('#phone-app').style.getPropertyValue('--portrait-scale')) < 1);
          const smaller = await host.boundingBox();
          assert.ok(smaller.x>=-1 && smaller.y>=-1 && smaller.x+smaller.width<=h-37 && smaller.y+smaller.height<=w-37);
          assert.deepEqual(await game.locator('body').evaluate(el => ({
            width:el.ownerDocument.defaultView.innerWidth, height:el.ownerDocument.defaultView.innerHeight
          })),original);
          assert.equal(await scrollY(),previousScroll);
          await resize(h,w,type,angle);
          await page.waitForFunction(() => Number(document.querySelector('#phone-app').style.getPropertyValue('--portrait-scale'))===1);
          assert.equal(await scrollY(),previousScroll);
          if(name==='iPhone'&&angle===90&&process.env.PHONE_PREVIEW_DIR){
            await snapshot('vriden',h,w);
          }
          await game.locator('.mobile-nav [data-view="ranking"]').tap();
          await game.locator('.ranking-card').waitFor({timeout:5000});
          await game.locator('.mobile-nav [data-view="uppdrag"]').tap();
          await game.locator('.quests-page-head').waitFor({timeout:5000});
        }
        await resize(w,h,'portraitPrimary',0);
        await page.locator('html[data-phone-turn]').waitFor({state:'detached',timeout:5000});
        assert.equal(await game.locator('body').getAttribute('data-orientation-sentinel'),'original');
        await game.locator('.quests-page-head').waitFor({timeout:5000});
        // A short viewport with unchanged physical orientation must not rotate.
        await resize(w,Math.floor(w*0.85),'portraitPrimary',0);
        assert.equal(await page.locator('html[data-phone-turn]').count(),0);
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
    const manifest=await (await fetch(origin+'/manifest.webmanifest')).json();
    assert.equal(manifest.orientation,'portrait-primary');
    console.log('Passed: same live view through both 90° turns, tappable nav, scroll at reduced viewport, keyboard, desktop and tablet.');
  } finally { await browser?.close(); server.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
