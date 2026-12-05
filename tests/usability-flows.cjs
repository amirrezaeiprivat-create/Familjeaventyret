// Run from any directory: CHROMIUM_EXECUTABLE=/path/to/chromium node tests/usability-flows.cjs
// Requires Playwright; serves this checkout locally and mocks Supabase.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const origin = 'http://127.0.0.1:8794';

const fixture = (mode) => {
  const members = ['a', 'p', 'alex'].map((user_id) => ({
    user_id, family_id: 'family', role: user_id === 'a' ? 'admin' : 'player', display_name: user_id === 'a' ? 'Testadmin' : user_id === 'alex' ? 'Alex' : 'Testspelare', is_active: true, xp: 0, tokens: user_id === 'a' ? 70 : 0
  }));
  const current = { id: 'current', week_start: '2026-11-30', status: mode === 'closed' ? 'closed' : 'open', auto_close_due_at: '2026-12-06T22:59:00Z' };
  const entry = (id, users, kind = 'weekly', plan_id = 'current') => ({
    id, kind, plan_id, title: ({unassigned:'Dammsuga hallen', rejected:'Tömma diskmaskinen · söndag', late:'tömma  diskmaskinen · lördag', curse:'Sopa entrén', shared:'Duka bordet', urgent:'Torka bordet', flexible:'Sortera tvätten', expired:'Vika filtar'})[id] || 'Syssla ' + id, is_active: true, xp_reward: 25, token_reward: 10, difficulty: 'Lätt',
    created_at: '2026-12-04T10:00:00Z', chore_assignments: users.map(user_id => ({ user_id, scheduled_for: kind === 'weekly' ? '2026-12-06' : null })), quest_submissions: []
  });
  const put = (c, user_id, status, submitted_at = '2026-12-04T11:00:00Z') => {
    c.quest_submissions.push({ id: c.id + user_id, chore_id: c.id, user_id, status, submitted_at, decided_at: status === 'approved' ? '2026-12-05T13:00:00Z' : null, xp_reward: 25, token_reward: 10, chores: { title: c.title, kind: c.kind } });
  };
  const chores = [entry('next', [], 'weekly', 'next'), entry('old-bank', [], 'weekly', 'other')];
  if (mode !== 'empty') {
    const shared = entry('shared', ['a', 'p']);
    put(shared, 'a', 'approved');
    put(shared, 'p', 'approved');
    chores.push(shared);
  }
  if (mode === 'mixed') {
    const unassigned = entry('unassigned', []);
    const rejected = entry('rejected', ['p']);
    put(rejected, 'p', 'rejected');
    const late = entry('late', ['p','a']);
    for (const assignment of late.chore_assignments) assignment.scheduled_for = '2026-12-05';
    put(late, 'p', 'approved', current.auto_close_due_at);
    late.quest_submissions[0].decided_at = null;
    const curse = entry('curse', ['p'], 'curse', null);
    const cursePending = entry('cursePending', ['a'], 'curse', null);
    put(cursePending, 'a', 'pending_approval');
    const resolved = entry('resolved', ['p'], 'curse', null);
    resolved.resolved_at = '2026-12-03T22:00:00Z';
    chores.push(unassigned, rejected, late, curse, cursePending, resolved);
  }
  const urgent = entry('urgent',['a']);
  urgent.deadline_at='2026-12-05T19:00:00+01:00';
  urgent.chore_assignments[0].scheduled_for='2026-12-05';
  const flexible=entry('flexible',['a']);
  flexible.deadline_at='2026-12-06T10:00:00+01:00';
  flexible.chore_assignments[0].scheduled_for=null;
  const expired=entry('expired',['a']);
  expired.deadline_at='2026-12-05T12:00:00+01:00';
  expired.chore_assignments[0].scheduled_for=null;
  chores.push(flexible,expired,urgent);
  return {
    families: {name: 'Testfamilj'}, family_members: members, chores,
    weekly_plans: [current, { id: 'next', week_start: '2026-12-07', status: 'open' }],
    quest_submissions: chores.flatMap((c) => c.quest_submissions)
  };
};

(async () => {
  const server = spawn('python3', ['-m', 'http.server', '8794', '--bind', '127.0.0.1'], {cwd: path.resolve(__dirname, '..'), stdio: 'ignore'});
  let browser;
  try {
    let up = false;
    for (let i=0;i<60&&!up;i++) {
      up = await fetch(origin).then(response => response.ok, () => false);
      if (!up) await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(up, 'Local test server started');
    browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox']});
    for (const width of [320, 390, 1280]) {
      const mode='mixed', time='2026-12-05T16:30:00Z';
      const page = await browser.newPage({ viewport: {width,height:844}, timezoneId: 'America/New_York' });
      const errors = [];
      const rpc = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.clock.setFixedTime(new Date(time));
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url === origin + '/mock-rpc') {
          rpc.push(route.request().postDataJSON().name);
          return route.fulfill({ json: { data: [], error: null } });
        }
        if (url.startsWith(origin + '/')) return route.continue();
        if (!url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js')) return route.abort();
        return route.fulfill({ contentType: 'text/javascript', body: `
          window.supabase = {createClient() {
            const rows = ${JSON.stringify(fixture(mode))};
            const session = {user:{id:'a'}};
            return {
              auth:{getUser:async()=>({data:{user:session.user}}),getSession:async()=>({data:{session}}),onAuthStateChange(){}},
              from(table) {
                let result = rows[table] || [];
                const q = {then:(res,rej)=>Promise.resolve({data:result,error:null}).then(res,rej)};
                for (const k of ['select','in','order','limit','gt','is','single','maybeSingle']) q[k]=()=>q;
                q.eq=(k,v)=>{if(table==='family_members'&&k==='user_id') result=result.filter(row=>row.user_id===v);return q};
                return q;
              },
              rpc:(name,args)=>fetch('/mock-rpc',{method:'POST',body:JSON.stringify({name,args})}).then(r=>r.json()),
              channel(){return {on(){return this},subscribe(){return this}}},removeChannel(){}
            };
          }};` });
      });
      await page.goto(origin);
      await page.locator('body.supabase-active').waitFor();
      const navigate = view => page.locator(`${width <= 760 ? '.mobile-nav' : '.main-nav'} [data-view="${view}"]`).click();
      await navigate('varelser');
      await page.locator('.creature-library > summary').click();
      const shelly=page.locator('[data-library-creature="shelly"]');
      await shelly.focus();
      await shelly.press('Enter');
      const modal=page.getByRole('dialog',{name:'Shelly'});
      await modal.waitFor();
      assert.equal(await modal.getByRole('button',{name:'Stäng',exact:true}).evaluate(el=>el===document.activeElement),true);
      for(let i=0;i<5;i++){
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(()=>document.querySelector('.app-modal-surface[open]')?.contains(document.activeElement)||document.activeElement===document.body),true);
      }
      await page.keyboard.press('Escape');
      await modal.waitFor({state:'hidden'});
      await page.waitForFunction(()=>document.activeElement?.dataset.libraryCreature==='shelly',null,{timeout:2500});
      await shelly.click();
      await modal.getByRole('button',{name:'Klart'}).click();
      assert.equal(await modal.count(),0);
      await page.waitForFunction(()=>document.activeElement?.dataset.libraryCreature==='shelly',null,{timeout:2500});
      const search=page.getByRole('searchbox',{name:'Sök i varelsebiblioteket'});
      await search.fill('SHÉLLY');
      assert.equal(await page.locator('.library-card:visible').count(),1);
      assert.equal(await page.locator('[data-library-results-count]').innerText(),'1 träff');
      await page.getByRole('button',{name:/Legendariska/}).click();
      assert.equal(await page.locator('.library-card:visible').count(),0);
      assert.equal(await page.locator('[data-library-empty]').isVisible(),true);
      await page.getByRole('button',{name:/^Alla/}).click();
      await search.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await search.inputValue(),'SHÉLLY');
      assert.equal(await search.evaluate(el=>el===document.activeElement),true);
      assert.equal(await page.locator('.library-card:visible').count(),1);
      if(width===390 && process.env.SCREENSHOT_PREFIX){
        await page.locator('.library-search-label').evaluate(el=>el.scrollIntoView({block:'start'}));
        await page.screenshot({path:process.env.SCREENSHOT_PREFIX+'-sok.png'});
      }
      await page.getByRole('button',{name:'Rensa',exact:true}).click();
      assert.equal(await search.inputValue(),'');
      assert.ok(await page.locator('.library-card:visible').count()>50);
      assert.match(await page.locator('[data-chest-shop-balance]').innerText(),/70 mynt/);
      const silver=page.getByRole('button',{name:'Öppna silverkista för 70 mynt'});
      const gold=page.getByRole('button',{name:'Öppna guldkista för 110 mynt'});
      assert.equal(await silver.isEnabled(),true);
      assert.equal(await gold.isEnabled(),false);
      assert.match(await gold.locator('..').innerText(),/40 mynt saknas/);
      assert.match(await gold.getAttribute('aria-describedby'),/chest-risk-3-shortfall/);
      assert.match(await page.locator('.chest-shop-note').innerText(),/kopplade till ditt konto/);
      if(width===390 && process.env.SCREENSHOT_PREFIX){
        await page.locator('.shop-card').scrollIntoViewIfNeeded();
        await page.locator('.shop-card').screenshot({path:process.env.SCREENSHOT_PREFIX+'-kistor.png'});
      }
      await navigate('ranking');
      const day=page.getByRole('button',{name:'Dag',exact:true});
      await day.click();
      assert.equal(await day.getAttribute('aria-pressed'),'true');
      assert.equal(await day.evaluate(el=>el===document.activeElement),true);
      assert.match(await page.locator('.ranking-period-note').innerText(),/Delad ledning/);
      assert.deepEqual(await page.locator('.ranking-row .rank-number').allInnerTexts(), ['1','1','–']);
      assert.equal(await page.locator('.ranking-row').filter({hasText:'Alex'}).getByText('Du',{exact:true}).count(),0);
      assert.equal(await page.locator('.ranking-row').filter({hasText:'Testadmin'}).getByText('Du',{exact:true}).count(),1);
      assert.match(await page.locator('.ranking-row').filter({hasText:'Alex'}).innerText(),/Inga poäng än/);
      await page.getByRole('button',{name:'Säsong',exact:true}).click();
      assert.match(await page.locator('.ranking-card h2').innerText(),/Säsongens/);
      await navigate('uppdrag');
      const open=page.locator('.quest-results');
      assert.deepEqual(await open.locator('.quest-info b').allInnerTexts(), ['Torka bordet','Sortera tvätten','tömma diskmaskinen · lördag']);
      assert.match(await open.locator('.quest-due-label').first().innerText(),/Senast idag kl. 19:00/);
      assert.match(await open.locator('.quest-due-label').nth(1).innerText(),/sön 6 dec.*10:00/);
      assert.match(await page.locator('.quest-expired-list').textContent(),/Vika filtar/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors,[]);
      assert.ok(rpc.every(name => ['expire_chore_bank_rounds','admin_list_family_creatures','list_unseen_weekly_chests'].includes(name)),rpc.join(', '));
      await page.close();
    }
    console.log('Passed: usability flows at 320, 390 and 1280px.');
  } finally { await browser?.close(); server.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
