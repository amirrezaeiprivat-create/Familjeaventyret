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
    id, kind, plan_id, title: ({unassigned:'Dammsuga hallen', rejected:'Tömma diskmaskinen · söndag', late:'tömma  diskmaskinen · lördag', curse:'Sopa entrén', shared:'Duka bordet', urgent:'Torka bordet', flexible:'Sortera tvätten', expired:'Vika filtar', oldMine:'Skura trappan', oldOther:'Plocka in skorna', oldDone:'Bädda gästsängen'})[id] || 'Syssla ' + id, is_active: true, xp_reward: 25, token_reward: 10, difficulty: 'Lätt',
    created_at: '2026-12-04T10:00:00Z', chore_assignments: users.map(user_id => ({ user_id, scheduled_for: kind === 'weekly' ? '2026-12-06' : null })), quest_submissions: []
  });
  const put = (c, user_id, status, submitted_at = '2026-12-04T11:00:00Z') => {
    c.quest_submissions.push({ id: c.id + user_id, chore_id: c.id, user_id, status, submitted_at, decided_at: status === 'approved' ? '2026-12-05T13:00:00Z' : null, xp_reward: 25, token_reward: 10, chores: { title: c.title, kind: c.kind, difficulty:c.difficulty } });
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
    put(late, 'a', 'rejected', '2026-12-05T12:15:00Z');
    late.quest_submissions[1].rejection_reason='Glöm inte bestickkorgen.';
    late.quest_submissions[0].decided_at = null;
    const resolved = entry('resolved', ['p'], 'curse', null);
    resolved.resolved_at = '2026-12-03T22:00:00Z';
    chores.push(unassigned, rejected, late, resolved);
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
  put(expired, 'a', 'rejected', '2026-12-05T10:00:00Z');
  expired.quest_submissions[0].rejection_reason='Vik filtarna en gång till.';
  chores.push(flexible,expired,urgent);
  const oldMine=entry('oldMine',['a'],'weekly','old');
  put(oldMine,'a','pending_approval','2026-11-29T21:40:00Z');
  const oldOther=entry('oldOther',['p'],'weekly','old');
  put(oldOther,'p','pending_approval','2026-11-29T20:30:00Z');
  const oldDone=entry('oldDone',['a'],'weekly','old');
  put(oldDone,'a','approved','2026-11-28T15:00:00Z');
  oldDone.quest_submissions[0].decided_at='2026-11-28T15:30:00Z';
  // A decision on an old submission should surface ahead of today's earlier approvals.
  const activityExample = entry('activityExample', ['alex'], 'weekly', 'old');
  activityExample.title='Plocka undan vinterjackorna';
  put(activityExample, 'alex', 'rejected', '2026-11-25T13:00:00Z');
  activityExample.quest_submissions[0].decided_at='2026-12-05T16:20:00Z';
  put(activityExample, 'alex', 'rejected', '2026-11-24T13:00:00Z');
  activityExample.quest_submissions[1].id+='previous';
  activityExample.quest_submissions[1].decided_at='2026-12-05T16:15:00Z';
  chores.push(oldMine,oldOther,oldDone,activityExample);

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
          const {name,args}=route.request().postDataJSON();
          rpc.push(name);
          if(name==='add_current_weekly_chores'){
            assert.equal(args.p_title,'Utkast för veckan');
            assert.equal(args.p_schedule[0].user_id,'p');
            return route.fulfill({json:{data:['created'],error:null}});
          }
          if(name==='submit_chore') assert.equal(args.p_chore_id,'late');
          if(name==='admin_create_chore_bank_listing') return route.fulfill({json:{data:null,error:{message:'Test: tillfälligt fel'}}});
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
              rpc:(name,args)=>fetch('/mock-rpc',{method:'POST',body:JSON.stringify({name,args})}).then(r=>r.json()).then(result=>{
                if(name==='submit_chore'&&!result.error){
                  const old=rows.quest_submissions.find(row=>row.chore_id===args.p_chore_id&&row.user_id==='a');
                  rows.quest_submissions.push({...old,id:'retried',status:'pending_approval',submitted_at:'2026-12-05T16:30:00Z',decided_at:null,rejection_reason:null});
                }
                return result;
              }),
              channel(){return {on(_,filter,callback){if(filter.table==='chores')window.testRefreshFamily=callback;return this},subscribe(){return this}}},removeChannel(){}
            };
          }};` });
      });
      await page.goto(origin);
      await page.locator('body.supabase-active').waitFor();
      const navigate = view => page.locator(`${width <= 760 ? '.mobile-nav' : '.main-nav'} [data-view="${view}"]`).click();
      assert.equal(await page.locator('.player-foot b').innerText(),'#1 av 3');
      const feed=page.locator('.activity-card');
      const feedToggle=feed.locator('summary');
      assert.equal(await feed.locator('details').evaluate(el=>el.open),false);
      await feedToggle.click();
      const latestDecision=feed.locator('.activity-line').filter({hasText:'Plocka undan vinterjackorna'});
      assert.equal(await latestDecision.count(),1);
      assert.match(await latestDecision.innerText(),/Skickat tillbaka.*17:20/s);
      assert.equal(await latestDecision.locator('time').getAttribute('datetime'),'2026-12-05T16:20:00.000Z');
      const feedOrder=await feed.locator('.activity-line').allInnerTexts();
      assert.ok(feedOrder.findIndex(row=>row.includes('vinterjackorna'))<feedOrder.findIndex(row=>row.includes('Duka bordet')));
      assert.match(await page.locator('.welcome-row h1').innerText(),/^God kväll/);
      await feedToggle.evaluate(toggle=>{
        toggle.closest('details').open=false;
        window.renderGame();
      });
      assert.equal(await feed.locator('details').evaluate(el=>el.open),false);
      await feedToggle.evaluate(toggle=>{
        toggle.click();
        window.renderGame();
      });
      assert.equal(await feed.locator('details').evaluate(el=>el.open),true);
      if(width===390 && process.env.SCREENSHOT_PREFIX){
        await feed.screenshot({path:process.env.SCREENSHOT_PREFIX+'-aktivitet.png'});
      }
      assert.match(await page.locator('.player-foot').innerText(),/Säsongsrank/);
      await navigate('ranking');
      await page.getByRole('button',{name:'Dag',exact:true}).click();
      await navigate('hem');
      await page.getByRole('button',{name:/Visa ranking/}).click();
      assert.equal(await page.getByRole('button',{name:'Säsong',exact:true}).getAttribute('aria-pressed'),'true');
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
      assert.equal(await page.locator('.chest-shop-note').count(),0);
      assert.equal(await page.getByText('Byt dina äventyrsmynt mot en magisk kista.').count(),0);
      assert.match(await gold.locator('..').innerText(),/risk för förbannelse/);
      // A fixed navigation bar must not leave the next view partway down the page.
      await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
      assert.ok(await page.evaluate(()=>window.scrollY)>0);
      const rankingTab=page.locator(`${width<=760?'.mobile-nav':'.main-nav'} [data-view="ranking"]`);
      await rankingTab.focus();
      await rankingTab.press('Enter');
      assert.equal(await page.evaluate(()=>window.scrollY),0);
      assert.equal(await page.getByRole('heading',{name:'Familjeranking',exact:true}).evaluate(el=>el===document.activeElement),true);
      await navigate('varelser');
      if(width===390 && process.env.SCREENSHOT_PREFIX){
        await page.locator('.shop-card').scrollIntoViewIfNeeded();
        await page.locator('.shop-card').screenshot({path:process.env.SCREENSHOT_PREFIX+'-kistor.png'});
      }
      await navigate('ranking');
      const day=page.getByRole('button',{name:'Dag',exact:true});
      await day.click();
      assert.equal(await day.getAttribute('aria-pressed'),'true');
      assert.equal(await day.evaluate(el=>el===document.activeElement),true);
      const week=page.getByRole('button',{name:'Vecka',exact:true});
      await week.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await week.evaluate(el=>el===document.activeElement),true);
      assert.equal(await day.getAttribute('aria-pressed'),'true');
      assert.match(await page.locator('.ranking-period-note').innerText(),/Delad ledning/);
      assert.equal(await page.getByText('Heja på varandra hela vägen till målet!').count(),0);
      assert.equal(await page.locator('.ranking-row .rank-info small:not(.ranking-self)').count(),1);
      assert.deepEqual(await page.locator('.ranking-row .rank-number').allInnerTexts(), ['1','1','–']);
      assert.equal(await page.locator('.ranking-row').filter({hasText:'Alex'}).getByText('Du',{exact:true}).count(),0);
      assert.equal(await page.locator('.ranking-row').filter({hasText:'Testadmin'}).getByText('Du',{exact:true}).count(),1);
      assert.match(await page.locator('.ranking-row').filter({hasText:'Alex'}).innerText(),/Inga poäng än/);
      await page.getByRole('button',{name:'Säsong',exact:true}).click();
      assert.match(await page.locator('.ranking-card h2').innerText(),/Säsongens/);
      await navigate('uppdrag');
      const open=page.locator('.quest-results');
      const statusFilter=page.locator('.quest-status-filters [aria-pressed="false"]').first();
      await statusFilter.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await statusFilter.evaluate(el=>el===document.activeElement),true);
      const difficulty=page.locator('.quest-difficulty-filters [aria-pressed="false"]').first();
      await difficulty.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await difficulty.evaluate(el=>el===document.activeElement),true);
      assert.equal(await page.locator('.quests-intro p').count(),0);
      assert.equal(await open.getByText('Inte påbörjad',{exact:true}).count(),0);
      assert.deepEqual(await open.locator('.quest-info b').allInnerTexts(), ['Torka bordet','Sortera tvätten','tömma diskmaskinen · lördag']);
      assert.match(await open.locator('.quest-due-label').first().innerText(),/Senast idag kl. 19:00/);
      assert.equal(await open.locator('[data-quest-status]').first().locator('.schedule-hint').count(),0);
      assert.match(await open.locator('.quest-due-label').nth(1).innerText(),/sön 6 dec.*10:00/);
      assert.match(await page.locator('.quest-expired-list').textContent(),/Vika filtar/);
      const returned=open.locator('[data-quest-status="rejected"]');
      assert.equal(await returned.count(),1);
      assert.match(await returned.locator('.quest-revision').innerText(),/Skickad tillbaka.*Glöm inte bestickkorgen/s);
      assert.equal(await returned.getByRole('button',{name:'Skicka in igen'}).isEnabled(),true);
      const closed=page.locator('.quest-expired-list');
      const expiredToggle=closed.locator('summary');
      assert.equal(await closed.evaluate(el=>el.open),false);
      await expiredToggle.press('Enter');
      await page.evaluate(()=>window.renderGame());
      assert.equal(await closed.evaluate(el=>el.open),true);
      assert.equal(await expiredToggle.evaluate(el=>el===document.activeElement),true);
      assert.match(await closed.locator('.quest-revision').innerText(),/Vik filtarna en gång till.*tiden för att skicka in igen har gått ut/is);
      assert.equal(await closed.getByRole('button',{name:'Skicka in igen'}).count(),0);
      if(process.env.REVISION_SCREENSHOTS&&width===1280){
        await open.screenshot({path:process.env.REVISION_SCREENSHOTS+'/Familjeaventyret-Uppdrag-dator.png'});
      }
      if(process.env.UI_CLEAN_SCREENSHOTS&&width===390){
        await page.evaluate(()=>window.scrollTo(0,0));
        await page.screenshot({path:process.env.UI_CLEAN_SCREENSHOTS+'/Familjeaventyret-Uppdrag-renare.png'});
      }
      await navigate('hem');
      assert.equal(await page.locator('.home-schedule-date').count(),0);
      assert.match(await page.locator('#current-date').innerText(),/5 december/i);
      if(process.env.UI_CLEAN_SCREENSHOTS&&width===390){
        await page.screenshot({path:process.env.UI_CLEAN_SCREENSHOTS+'/Familjeaventyret-Hem-renare.png'});
      }
      const homeHistory=page.locator('.home-schedule-history');
      assert.equal(await homeHistory.evaluate(el=>el.open),false);
      await homeHistory.locator('summary').click();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await homeHistory.evaluate(el=>el.open),true);
      const homeReturned=page.locator('.home-schedule-group [data-quest-status="rejected"]');
      assert.match(await homeReturned.locator('.quest-revision').innerText(),/Glöm inte bestickkorgen/);
      assert.equal(await homeReturned.getByRole('button',{name:'Skicka in igen'}).isEnabled(),true);
      if(process.env.REVISION_SCREENSHOTS&&width===390){
        await homeReturned.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.REVISION_SCREENSHOTS+'/Familjeaventyret-Hem-mobil.png'});
      }
      const bell=page.getByRole('button',{name:/^Aviseringar/});
      assert.match(await bell.getAttribute('aria-label'),/2 behöver svar/);
      await bell.press('Enter');
      const notices=page.getByRole('dialog',{name:'Aviseringar'});
      const closeNotices=notices.getByRole('button',{name:'Stäng aviseringar'});
      assert.equal(await closeNotices.evaluate(el=>el===document.activeElement),true);
      await page.keyboard.press('Escape');
      await notices.waitFor({state:'hidden'});
      await page.waitForFunction(()=>document.activeElement?.classList.contains('notification-button'),null,{timeout:3000});
      await page.waitForFunction(()=>!document.querySelector('.notifications-dialog'),null,{timeout:3000});
      await bell.press('Enter');
      // Close and reopen before Chromium delivers the first dialog's close event.
      await page.evaluate(async ()=>{
        document.querySelector('.notifications-dialog').close();
        document.querySelector('.notification-button').click();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      });
      assert.equal(await notices.isVisible(),true);
      const oldNotice=notices.getByRole('button',{name:/Plocka in skorna/});
      await oldNotice.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await oldNotice.evaluate(el=>el===document.activeElement),true);
      await oldNotice.press('Enter');
      await notices.waitFor({state:'hidden'});
      await page.waitForFunction(()=>document.activeElement?.closest('[data-approval-key="quest:oldOtherp"]'),null,{timeout:3000});
      await page.getByRole('button',{name:'Veckoplan',exact:true}).click();
      const planner=page.locator('#admin-create-quest');
      await page.locator('.admin-add-quest > summary').filter({hasText:'Lägg till syssla'}).filter({visible:true}).first().click();
      const title=planner.locator('[name="title"]');
      await title.fill('Utkast för veckan');
      await planner.locator('.admin-form-options > summary').click();
      await planner.locator('[name="scheduleMode"][value="days"]').check();
      const sunday=planner.locator('[data-weekday-row]').last();
      await sunday.locator('[name="weekdays"]').check();
      await sunday.locator('select').selectOption('p');
      await planner.locator('[name="difficulty"]').selectOption('Svår');
      await title.focus();
      await title.evaluate(el=>el.setSelectionRange(3,3));
      await page.evaluate(()=>window.testRefreshFamily());
      assert.equal(await title.inputValue(),'Utkast för veckan');
      assert.equal(await sunday.locator('select').inputValue(),'p');
      assert.equal(await sunday.locator('[name="weekdays"]').isChecked(),true);
      assert.equal(await planner.locator('[name="xp"]').inputValue(),'70');
      assert.equal(await title.evaluate(el=>el===document.activeElement&&el.selectionStart===3),true);
      assert.match(await planner.locator('[data-schedule-summary]').textContent(),/1 dag · Testspelare 1/);
      await planner.getByRole('button',{name:'Spara syssla'}).click();
      await page.getByText('1 dagar har fördelats', {exact:false}).waitFor();
      assert.equal(await title.inputValue(),'');
      await page.getByRole('button',{name:'Sysselbanken',exact:true}).click();
      const bank=page.locator('#admin-create-bank-chore');
      const bankTitle=bank.locator('[name="title"]');
      await bankTitle.fill('Spara ett bankutkast');
      await bank.locator('[name="manualRepublish"]').uncheck();
      await bank.locator('[name="cooldownDays"]').fill('0');
      await bank.getByRole('button',{name:/Lägg i Sysselbanken/}).click();
      await page.getByText('Test: tillfälligt fel',{exact:true}).waitFor();
      await navigate('hem');
      await page.locator(width <= 760 ? '.admin-mobile-item' : '.admin-nav-item').click();
      await page.getByRole('button',{name:'Sysselbanken',exact:true}).click();
      assert.equal(await bankTitle.inputValue(),'Spara ett bankutkast');
      assert.equal(await bank.locator('[name="cooldownDays"]').inputValue(),'0');
      assert.equal(await bank.locator('[name="cooldownDays"]').isVisible(),true);
      await navigate('hem');
      await page.getByRole('link',{name:/Visa väntande inskick/}).click();
      const results=page.locator('.quest-results');
      const past=results.getByRole('region',{name:'Tidigare inskick'});
      assert.equal(await page.locator('[data-quest-group="pending"]').getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('#quest-results-title').evaluate(el=>el===document.activeElement),true);
      assert.match(await past.innerText(),/Skura trappan.*Inskickad.*22:40/s);
      assert.equal(await past.locator('[data-quest],button').count(),0);
      assert.equal(await past.getByText('Plocka in skorna').count(),0);
      assert.equal(await past.getByText('Bädda gästsängen').count(),0);
      assert.doesNotMatch(await results.innerText(),/Inga uppdrag väntar/);
      if(width===390 && process.env.SCREENSHOT_PREFIX){
        await past.screenshot({path:process.env.SCREENSHOT_PREFIX+'-tidigare-inskick.png'});
      }
      await page.locator('.quest-difficulty-filters [data-filter="Svår"]').click();
      assert.equal(await past.count(),0);
      assert.match(await results.innerText(),/Inga uppdrag matchar/);
      await page.locator('.quest-difficulty-filters [data-filter="Alla"]').click();
      await page.locator('[data-quest-group="planned"]').click();
      assert.equal(await results.getByText('Skura trappan').count(),0);
      await page.locator('[data-quest-group="pending"]').click();
      await page.evaluate(()=>{
        window.gameState.questSubmissions.find(row=>row.questId==='oldMine').status='approved';
        window.renderGame();
      });
      assert.equal(await past.count(),0);
      assert.equal(await page.locator('[data-quest-group="pending"] b').innerText(),'0');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
      await page.locator('[data-quest-group="open"]').click();
      await page.getByRole('button',{name:'Skicka in igen',exact:true}).click();
      await page.getByText('Uppgiften väntar nu på en vuxens klartecken.',{exact:true}).waitFor();
      assert.equal(rpc.filter(name=>name==='submit_chore').length,1);
      await page.locator('[data-quest-group="pending"]').click();
      assert.match(await results.innerText(),/tömma diskmaskinen · lördag/i);
      await navigate('ranking');
      await page.getByRole('button',{name:'Dag',exact:true}).click();
      assert.match(await page.locator('.ranking-card .level-chip').innerText(),/5 december/);
      // Cross Swedish midnight while New York is still on December 5.
      await page.clock.setFixedTime(new Date('2026-12-05T23:00:00Z'));
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
      assert.match(await page.locator('.ranking-card .level-chip').innerText(),/6 december/);
      assert.deepEqual(errors,[]);
      assert.ok(rpc.every(name => ['expire_chore_bank_rounds','admin_list_family_creatures','list_unseen_weekly_chests','submit_chore','admin_create_chore_bank_listing','add_current_weekly_chores'].includes(name)),rpc.join(', '));
      await page.close();
    }
    console.log('Passed: usability flows at 320, 390 and 1280px.');
  } finally { await browser?.close(); server.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
