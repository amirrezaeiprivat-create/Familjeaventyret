// Run from any directory: CHROMIUM_EXECUTABLE=/path/to/chromium node tests/week-readiness-popup.cjs
// Requires Playwright; serves this checkout locally and mocks Supabase.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const origin = 'http://127.0.0.1:8791';

const fixture = (mode) => {
  const members = ['a', 'p'].map((user_id) => ({
    user_id, family_id: 'family', role: user_id === 'a' ? 'admin' : 'player', display_name: user_id === 'a' ? 'Testadmin' : 'Testspelare', is_active: true, xp: 0, tokens: 0
  }));
  const current = { id: 'current', week_start: '2026-11-30', status: mode === 'closed' ? 'closed' : 'open', auto_close_due_at: '2026-12-06T22:59:00Z' };
  const entry = (id, users, kind = 'weekly', plan_id = 'current') => ({
    id, kind, plan_id, title: ({unassigned:'Dammsuga hallen', rejected:'Tömma diskmaskinen · söndag', late:'tömma  diskmaskinen · lördag', curse:'Sopa entrén', shared:'Duka bordet'})[id] || 'Syssla ' + id, is_active: true, xp_reward: 25, token_reward: 10, difficulty: 'Lätt',
    created_at: '2026-12-04T10:00:00Z', chore_assignments: users.map(user_id => ({ user_id, scheduled_for: kind === 'weekly' ? '2026-12-06' : null })), quest_submissions: []
  });
  const put = (c, user_id, status, submitted_at = '2026-12-04T11:00:00Z') => {
    c.quest_submissions.push({ id: c.id + user_id, chore_id: c.id, user_id, status, submitted_at, xp_reward: 25, token_reward: 10, chores: { title: c.title, kind: c.kind } });
  };
  const chores = [entry('next', [], 'weekly', 'next'), entry('old-bank', [], 'weekly', 'other')];
  if (mode !== 'empty') {
    const shared = entry('shared', ['a', 'p']);
    put(shared, 'a', 'approved');
    put(shared, 'p', mode === 'ready' ? 'approved' : 'pending_approval');
    chores.push(shared);
  }
  if (mode === 'mixed') {
    const unassigned = entry('unassigned', []);
    const rejected = entry('rejected', ['p']);
    put(rejected, 'p', 'rejected');
    const late = entry('late', ['p','a']);
    for (const assignment of late.chore_assignments) assignment.scheduled_for = '2026-12-05';
    put(late, 'p', 'approved', current.auto_close_due_at);
    const curse = entry('curse', ['p'], 'curse', null);
    const cursePending = entry('cursePending', ['a'], 'curse', null);
    put(cursePending, 'a', 'pending_approval');
    const resolved = entry('resolved', ['p'], 'curse', null);
    resolved.resolved_at = '2026-12-03T22:00:00Z';
    chores.push(unassigned, rejected, late, curse, cursePending, resolved);
  }
  return {
    families: {name: 'Testfamilj'}, family_members: members, chores,
    weekly_plans: [current, { id: 'next', week_start: '2026-12-07', status: 'open' }],
    quest_submissions: chores.flatMap((c) => c.quest_submissions)
  };
};

(async () => {
  const server = spawn('python3', ['-m', 'http.server', '8791', '--bind', '127.0.0.1'], {cwd: path.resolve(__dirname, '..'), stdio: 'ignore'});
  let browser;
  try {
    let up = false;
    for (let i=0;i<60&&!up;i++) {
      up = await fetch(origin).then(response => response.ok, () => false);
      if (!up) await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(up, 'Local test server started');
    browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox']});
    for (const [mode, width, time] of [
      ['mixed', 320, '2026-12-06T22:58:59Z'], ['mixed', 1280, '2026-12-06T22:58:59Z'], ['mixed', 390, '2026-12-06T22:58:59Z'],
      ['ready', 1280, '2026-12-06T22:58:59Z'], ['empty', 390, '2026-12-06T22:58:59Z'],
      ['cutoff', 390, '2026-12-06T22:59:00Z'], ['closed', 390, '2026-12-06T22:59:00Z']
    ]) {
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
      if(width<=760){
        await page.locator('.admin-quick-trigger').click();
        await page.locator('[data-admin-shortcut="panel"]').click();
      }else await page.locator('.admin-nav-item[data-view="admin"]').click();
      await page.getByRole('button',{name:'Veckoplan',exact:true}).click();
      const card = page.locator('#weekly-plan-card');
      await card.waitFor();
      const status = await card.locator('.level-chip').innerText();
      if (mode === 'mixed') {
        assert.equal(status,'PÅGÅR');
        assert.deepEqual(await card.locator('li strong').allInnerTexts(), ['1','4','2','2']);
        const dialog = page.locator('.readiness-task-dialog');
        const unassigned = card.getByRole('button',{name:'Visa uppgifter: Utan ansvarig'});
        const missing = card.getByRole('button',{name:'Visa uppgifter: Saknar inskick'});
        await unassigned.click();
        await dialog.waitFor();
        assert.equal(await dialog.getByRole('heading').innerText(),'Utan ansvarig');
        assert.equal(await page.locator(':focus').getAttribute('aria-label'),'Stäng uppgiftslistan');
        const dust = dialog.locator('summary').filter({hasText:'Dammsuga hallen'});
        assert.equal(await dust.locator('..').getAttribute('open'), null);
        assert.equal(await dust.locator('.admin-add-quest-icon-vertical').evaluate(el=>getComputedStyle(el).visibility),'visible');
        await dust.press('Enter');
        assert.equal(await dialog.locator('ol li:visible small').innerText(),'Ingen ansvarig');
        assert.equal(await dust.locator('.admin-add-quest-icon-vertical').evaluate(el=>getComputedStyle(el).visibility),'hidden');
        await dust.press('Space');
        assert.equal(await dialog.locator('ol li:visible').count(),0);
        await dust.click();
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        assert.equal(await unassigned.evaluate(el=>el===document.activeElement),true);
        await missing.click();
        await dialog.waitFor();
        assert.equal(await dialog.getByRole('heading').innerText(),'Saknar inskick');
        assert.equal(await dialog.locator('details[open]').count(),0);
        const dishes = dialog.locator('summary').filter({hasText:/tömma\s+diskmaskinen/i});
        const curse = dialog.locator('summary').filter({hasText:'Sopa entrén'});
        assert.equal(await dishes.count(),1);
        assert.equal(await dishes.locator('small').innerText(),'2 tillfällen');
        await dishes.click();
        assert.deepEqual(await dialog.locator('ol li:visible b').allInnerTexts(), ['Tillfälle 1 · lör 5 dec.','Tillfälle 2 · sön 6 dec.']);
        assert.deepEqual(await dialog.locator('ol li:visible small').allInnerTexts(), ['Testspelare, Testadmin','Testspelare']);
        await curse.click();
        assert.equal(await dialog.locator('details[open]').count(),2);
        assert.equal(await curse.locator('..').locator('ol li small').innerText(),'Testspelare · Förbannelse');
        await curse.click();
        assert.equal(await dialog.evaluate(el=>el.scrollWidth <= el.clientWidth),true);
        const closeBounds = await dialog.getByRole('button',{name:'Stäng uppgiftslistan'}).boundingBox();
        assert.ok(closeBounds.width >= 44 && closeBounds.height >= 44);
        if (width === 390 && process.env.SCREENSHOT) {
          await page.screenshot({path:process.env.SCREENSHOT});
        }
        await dialog.getByRole('button',{name:'Stäng uppgiftslistan'}).click();
        await dialog.waitFor({state:'hidden'});
        assert.equal(await missing.evaluate(el=>el===document.activeElement),true);
        await missing.click();
        assert.equal(await dialog.locator('details[open]').count(),0);
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        await card.locator('[data-week-readiness-jump="curses"]').click();
        assert.equal(await page.locator(':focus').innerText(), 'Förbannelser att hantera');
        await page.getByRole('button',{name:'Veckoplan',exact:true}).click();
        await card.locator('[data-week-readiness-jump="inbox"]').click();
        assert.equal(await page.locator(':focus').innerText(), 'Godkännanden');
      } else if (mode === 'ready') {
        assert.equal(status,'REDO');
        assert.deepEqual(await card.locator('li strong').allInnerTexts(), ['0','0','0','0']);
      } else if (mode === 'empty') {
        assert.equal(status,'INGA VECKOSYSSLOR');
        assert.equal(await card.locator('li').count(),0);
      } else {
        assert.equal(status,'STÄNGD');
        await card.getByRole('button',{name:'Öppna Godkännanden'}).click();
        assert.equal(await page.locator(':focus').innerText(), 'Godkännanden');
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors,[]);
      assert.ok(rpc.every(name => ['expire_chore_bank_rounds','admin_list_family_creatures','list_unseen_weekly_chests'].includes(name)),rpc.join(', '));
      await page.close();
    }
    console.log('Passed: mixed, ready, empty and closed weekly reward checklist; exact modal rows, Stockholm cutoff, navigation/focus and mobile overflow.');
  } finally { await browser?.close(); server.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
