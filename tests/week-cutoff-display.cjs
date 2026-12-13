// Run with Playwright: CHROMIUM_EXECUTABLE=/path/to/chromium node tests/week-cutoff-display.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const origin = 'http://127.0.0.1:8809';
const cutoff = '2026-12-06T22:59:00Z'; // Sunday 23.59 in Stockholm, 17.59 on the test phone.
const plan = { id: 'week', week_start: '2026-11-30', status: 'open', auto_close_due_at: cutoff };
const member = { user_id: 'p', family_id: 'family', role: 'player', display_name: 'Testspelare', is_active: true, xp: 0, tokens: 0, streak: 0 };
function fixture(withOpenQuest) {
  const makeChore = (id, title, deadline_at) => ({
    id, title, kind: 'weekly', plan_id: plan.id, weekly_plans: plan, is_active: true,
    difficulty: 'Lätt', xp_reward: 25, token_reward: 10, deadline_at,
    chore_assignments: [{ user_id: 'p', scheduled_for: '2026-12-06' }], quest_submissions: []
  });
  const held = makeChore('submitted', 'Redan inskickad syssla', null);
  const submission = {
    id: 'pending', chore_id: held.id, user_id: 'p', status: 'pending_approval', submitted_at: '2026-12-06T20:00:00Z',
    chores: { title: held.title, kind: 'weekly', difficulty: 'Lätt' }
  };
  held.quest_submissions.push(submission);
  const extended = makeChore('grace', 'Extra tid på sysslan', '2026-12-06T22:00:00Z');
  const late = makeChore('late', 'Deadline efter veckans slut', '2026-12-07T01:00:00Z');
  return {
    families: {name: 'Testfamilj'}, family_members: [member], weekly_plans: [plan],
    chores: withOpenQuest ? [held, late, extended] : [held], quest_submissions: [submission],
    chore_bank_items: withOpenQuest ? ['A','B','C'].map(letter=>({
      id:'reserved-'+letter, title:'Reserverad '+letter, scheduled_for:'2026-12-06',
      is_active:true, active_cycle_id:'cycle-'+letter, required_people:3
    })) : [],
    chore_bank_reservations: withOpenQuest ? ['A','B','C'].map(letter=>({
      item_id:'reserved-'+letter, cycle_id:'cycle-'+letter, user_id:'p'
    })) : [],
    creature_effects: withOpenQuest ? [{ effect_key:'deadline_grace', uses_remaining:1, payload:{chore_id:'grace'}, expires_at:'2026-12-07T02:00:00Z' }] : []
  };
}
(async () => {
  const server = spawn('python3', ['-m','http.server','8809','--bind','127.0.0.1'], {cwd:path.resolve(__dirname,'..'),stdio:'ignore'});
  let browser;
  try {
    let up;
    for (let i=0;i<60&&!up;i++) {
      up=await fetch(origin).then(r=>r.ok,()=>false);
      if(!up) await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.ok(up);
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
    for(const width of [390,1280]) {
      for(const scenario of ['home-priority','no-open-timer','return-to-app','same-label']) {
        const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<760,timezoneId:'America/New_York'});
        const errors=[];
        page.on('pageerror',error=>errors.push(String(error)));
        const start=Date.parse(cutoff)-30000-(scenario==='home-priority'?86400000:0);
        await page.clock.install({time:new Date(start-5000)});
        await page.clock.pauseAt(new Date(start));
        await page.route('**/*',route=>{
          const url=route.request().url();
          if(url.startsWith(origin+'/')) return route.continue();
          if(!url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js')) return route.abort();
          return route.fulfill({contentType:'text/javascript',body:`
            window.supabase={createClient(){
              const rows=${JSON.stringify(fixture(scenario==='same-label'||scenario==='home-priority'))};
              if(${scenario==='home-priority'}){
                for(const chore of rows.chores) for(const a of chore.chore_assignments) a.scheduled_for='2026-12-05';
                for(const item of rows.chore_bank_items) item.scheduled_for='2026-12-05';
              }
              const session={user:{id:'p'}};
              return {
                auth:{getUser:async()=>({data:{user:session.user}}),getSession:async()=>({data:{session}}),onAuthStateChange(){}},
                from(table) {
                  const value=rows[table]||[];
                  const q={then:(res,rej)=>Promise.resolve({data:value,error:null}).then(res,rej)};
                  for(const k of ['select','eq','in','order','limit','gt','is','single','maybeSingle'])q[k]=()=>q;
                  return q;
                },
                rpc:async()=>({data:[],error:null}),
                channel(){return {on(){return this},subscribe(){return this}}},removeChannel(){}
              };
            }};`});
        });
        await page.goto(origin);
        await page.locator('body.supabase-active').waitFor();
        if(scenario==='home-priority') {
          const home=page.locator('.home-schedule');
          const mainRows=home.locator('.home-schedule-group > .quest-path > li');
          assert.equal(await mainRows.count(),1);
          assert.match(await mainRows.first().innerText(),/Extra tid på sysslan/);
          assert.equal(await mainRows.first().locator('[data-quest="grace"]').isEnabled(),true);
          assert.equal(await home.locator('.home-bank-link').count(),3);
          assert.equal(await home.locator('.home-bank-link').first().isVisible(),false);
          assert.deepEqual(errors,[]);
          await page.close();
          continue;
        }
        if(scenario==='same-label') {
          const home=page.locator('.home-schedule');
          const mainRows=home.locator('.home-schedule-group > .quest-path > li');
          assert.equal(await mainRows.count(),1);
          assert.match(await mainRows.first().innerText(),/Deadline efter veckans slut/);
          assert.equal(await mainRows.first().locator('[data-quest="late"]').isEnabled(),true);
          assert.equal(await mainRows.first().locator('.schedule-hint').count(),0);
          await home.locator('.home-today-more > summary').click();
          const graceHome=home.locator('.quest-row').filter({hasText:'Extra tid på sysslan'});
          const graceText=await graceHome.innerText();
          assert.equal((graceText.match(/Extra tid för inlämning/g)||[]).length,1);
          assert.equal(await home.locator('.home-bank-link').count(),3);

          assert.match(await home.locator('.quest-row').filter({hasText:'Deadline efter veckans slut'}).innerText(),/Sista tid kl\. 23:59/);
          assert.match(await home.locator('.quest-row').filter({hasText:'Extra tid på sysslan'}).innerText(),/Extra tid för inlämning · Senast idag kl\. 23:59/);
        }
        await page.locator(`${width<760?'.mobile-nav':'.main-nav'} [data-view="uppdrag"]`).click();
        const challenge=page.locator('.quest-family-challenge');
        assert.equal(await challenge.locator('.level-chip').innerText(),'Sista dagen');
        const result=challenge.getByRole('progressbar',{name:'Veckans familjeutmaning'});
        assert.match(await result.getAttribute('aria-valuetext'),/^\d+ av \d+ godkända$/);
        assert.match(await challenge.locator('> p').innerText(),/före söndag 23.59/);
        if(scenario==='same-label') {
          assert.deepEqual(await page.locator('.quest-due-label').allInnerTexts(), ['Senast idag kl. 23:59','Senast idag kl. 23:59']);
        }
        if(scenario==='return-to-app') {
          await page.clock.setSystemTime(new Date(cutoff));
          // Simulate a suspended timer when the app is resumed within the same Stockholm date.
          await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
        } else {
          await page.clock.runFor(29999);
          assert.equal(await challenge.locator('.level-chip').innerText(),'Sista dagen');
          await page.clock.runFor(1);
        }
        assert.equal(await challenge.locator('.level-chip').innerText(),'Veckan stängd',`${width}: ${scenario}`);
        assert.match(await challenge.locator('> p').innerText(),/skickats in i tid kan fortfarande godkännas/);
        if(scenario==='same-label') {
          assert.equal(await page.locator('[data-quest="grace"],[data-quest="late"]').count(),0);
          assert.match(await page.locator('.quest-expired-list summary').innerText(),/Förfallna sysslor \(2\)/);
        }
        await page.locator('[data-quest-group="pending"]').click();
        assert.match(await page.locator('.quest-results').innerText(),/Redan inskickad syssla/);
        assert.match(await page.locator('.quest-results').innerText(),/Inskickad.*21:00/);
        assert.deepEqual(errors,[]);
        await page.close();
      }
    }
    console.log('Stockholm weekly cutoff labels, waiting submissions, idle timer and tab resume passed at 390px/1280px in America/New_York');
  } finally {
    await browser?.close();
    server.kill();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
