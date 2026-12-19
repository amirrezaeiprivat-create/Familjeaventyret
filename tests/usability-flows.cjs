// Run from any directory: CHROMIUM_EXECUTABLE=/path/to/chromium node tests/usability-flows.cjs
// Requires Playwright; serves this checkout locally and mocks Supabase.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const origin = 'http://127.0.0.1:8794';

const fixture = (mode,width) => {
  const members = ['a', 'p', 'alex'].map((user_id) => ({
    user_id, family_id: 'family', role: user_id === 'a' ? 'admin' : 'player', display_name: user_id === 'a' ? 'Testadmin' : user_id === 'alex' ? 'Alex' : 'Testspelare', is_active: true, streak: user_id === 'a' ? 1 : 0, xp: 0, tokens: user_id === 'a' ? 70 : 0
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
  const bankApproval=entry('bankApproval',['p'],'weekly','old');
  bankApproval.title='Vattna blommorna'; bankApproval.bank_round_id='round-test';
  put(bankApproval,'p','pending_approval','2026-11-16T13:00:00Z');
  const curseApproval=entry('curseApproval',['p'],'curse',null);
  curseApproval.title='Sopa trappan'; curseApproval.description='Sopa bort gruset vid dörren.';
  put(curseApproval,'p','pending_approval','2026-11-15T13:00:00Z');
  chores.push(oldMine,oldOther,oldDone,activityExample,bankApproval,...(width<=760?[curseApproval]:[]));

  return {
    families: {name: 'Testfamilj'}, family_members: members, chores,
    ...(process.env.SOFT_CARDS_ONLY?{chore_bank_items:[{
      id:'style-test-offer', title:'Vattna testväxterna', is_active:true,
      required_people:1, xp_reward:20, token_reward:10, difficulty:'Lätt'
    }]}:{}),
    family_ranking_prizes:[{season_prize:'Välj nästa familjeutflykt',day_prize:'Välj kvällens musik',week_prize:'Bestäm lördagens film'}],
    weekly_plans: [current, { id: 'next', week_start: '2026-12-07', status: 'open' }],
    creature_ability_requests:[{id:'ability-waiting',requester_id:'p',chore_id:'urgent',status:'pending',request_type:'transfer',created_at:'2026-12-05T13:00:00Z'}],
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
      const page = await browser.newPage({ viewport: {width,height:844}, hasTouch:width<=760, timezoneId: 'America/New_York' });
      const errors = [];
      const rpc = [];
      let savedAvatar='explorer';
      const chestRequests = [];
      let releaseAvatarFailure;
      const avatarFailureGate=new Promise(resolve=>{releaseAvatarFailure=resolve;});
      let releaseDecision;
      const decisionGate=new Promise(resolve=>{releaseDecision=resolve;});
      let releaseBankFailure;
      const bankFailureGate=new Promise(resolve=>{releaseBankFailure=resolve;});
      const testRows=()=>{const rows=fixture(mode,width);rows.family_members.find(member=>member.user_id==='a').avatar_key=savedAvatar;return rows;};
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.clock.setFixedTime(new Date(time));
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url === origin + '/mock-rpc') {
          const {name,args}=route.request().postDataJSON();
          rpc.push(name);
          if(name==='open_creature_chest'){
            chestRequests.push(args);
            const message = chestRequests.length === 1 ? 'Unexpected database response' : 'Not enough coins';
            return route.fulfill({json:{data:null,error:{message}}});
          }
          if(name==='set_my_player_avatar'){
            assert.deepEqual(args,{p_family_id:'family',p_avatar_key:'fox'});
            if(rpc.filter(n=>n===name).length===1)return avatarFailureGate.then(()=>route.fulfill({json:{data:null,error:{message:'Test failure'}}}));
            savedAvatar=args.p_avatar_key;
            return route.fulfill({json:{data:savedAvatar,error:null}});
          }
          if(name==='add_current_weekly_chores'){
            if(args.p_title==='Torka av köksbordet'){
              assert.deepEqual(args,{p_plan_id:'current',p_title:'Torka av köksbordet',p_description:'',p_xp:50,p_tokens:30,p_difficulty:'Mellan',p_mode:'count',p_assignees:['p'],p_frequency:1,p_schedule:null});
              return route.fulfill({json:{data:['created-fast'],error:null}});
            }
            assert.equal(args.p_title,'Utkast för veckan');
            assert.equal(args.p_schedule[0].user_id,'p');
            return route.fulfill({json:{data:['created'],error:null}});
          }
          if(name==='add_assigned_weekly_chores'){
            assert.equal(args.p_plan_id,'next');
            assert.equal(args.p_title,'Planerat via snabbmenyn');
            assert.deepEqual(args.p_schedule,[{day:2,user_id:'p'}]);
            return route.fulfill({json:{data:1,error:null}});
          }
          if(name==='decide_quest_submission'){
            if(args.p_submission_id==='oldOtherp'){
              assert.deepEqual(args,{p_submission_id:'oldOtherp',p_decision:'rejected',p_reason:'Ställ skorna på hyllan.'});
              return route.fulfill({json:{data:null,error:{message:'Unexpected network failure'}}});
            }
            assert.ok(['bankApprovalp','curseApprovalp'].includes(args.p_submission_id));assert.equal(args.p_decision,'approved');
            if(args.p_submission_id==='bankApprovalp'){
              return decisionGate.then(()=>route.fulfill({json:width>760?{data:null,error:{message:'Unexpected network failure'}}:{data:[],error:null}}));
            }
          }
          if(name==='decide_creature_ability_request'){
            assert.deepEqual(args,{p_request_id:'ability-waiting',p_decision:'rejected',p_reason:'Vi behåller uppgiften.'});
          }
          if(name==='submit_chore') assert.equal(args.p_chore_id,'late');
          if(name==='admin_create_chore_bank_listing'){
            if(args.p_title==='Laga mat tillsammans'){
              assert.equal(args.p_required_people,2);
              assert.equal(args.p_scheduled_for,'2026-12-06');
              assert.equal(args.p_estimated_minutes,25);
              assert.equal(args.p_description,'Laga kvällens middag.');
              assert.equal(args.p_manual,true);
              assert.equal(args.p_difficulty,'Svår');
              assert.equal(args.p_xp,70);
              assert.equal(args.p_tokens,50);
              if(rpc.filter(name=>name==='admin_create_chore_bank_listing').length===1){
                return bankFailureGate.then(()=>route.fulfill({json:{data:null,error:{message:'Test: försök spara igen'}}}));
              }
              return route.fulfill({json:{data:'test-bank-chore',error:null}});
            }
            return route.fulfill({json:{data:null,error:{message:'Test: tillfälligt fel'}}});
          }
          return route.fulfill({ json: { data: [], error: null } });
        }
        if (url.startsWith(origin + '/')) return route.continue();
        if (!url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js')) return route.abort();
        return route.fulfill({ contentType: 'text/javascript', body: `
          window.supabase = {createClient() {
            const rows = ${JSON.stringify(testRows())};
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
                if(name==='decide_quest_submission'&&!result.error){
                  rows.quest_submissions.find(row=>row.id===args.p_submission_id).status='approved';
                  if(args.p_submission_id==='curseApprovalp')rows.chores.find(row=>row.id==='curseApproval').resolved_at='2026-12-05T13:00:00Z';
                }
                if(name==='decide_creature_ability_request'&&!result.error)rows.creature_ability_requests.find(row=>row.id===args.p_request_id).status='rejected';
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
      const assertShape=async(selector,minRadius)=>{
        const el=page.locator(selector).first();
        await el.waitFor({state:'visible'});
        const style=await el.evaluate(node=>{
          const rect=node.getBoundingClientRect();
          return { radius:parseFloat(getComputedStyle(node).borderTopLeftRadius),
            left:rect.left, right:rect.right, viewport:document.documentElement.clientWidth,
            doc:document.documentElement.scrollWidth };
        });
        assert.ok(style.radius>=minRadius,`${selector}: wanted at least ${minRadius}px, got ${style.radius}px at ${width}px`);
        assert.ok(style.left>=-1&&style.right<=style.viewport+1&&style.doc<=style.viewport+1,`${selector}: horizontal overflow at ${width}px`);
      };
      const assertRankingCards=async()=>{
        await navigate('ranking');
        for(const period of ['Dag','Vecka','Säsong']){
          await page.getByRole('button',{name:period,exact:true}).click();
          const rows=page.locator('.ranking-row');
          await rows.first().waitFor({state:'visible'});
          assert.equal(await rows.count(),3);
          await assertShape('.ranking-row',16);
          for(const row of await rows.all()){
            const style=await row.evaluate(el=>{
              const css=getComputedStyle(el);
              return [css.borderTopWidth,css.borderRightWidth,css.borderBottomWidth,css.borderLeftWidth,css.boxShadow];
            });
            assert.deepEqual(style,['0px','0px','0px','0px','none'],`${period}: visible border or shadow at ${width}px`);
          }
        }
        if(process.env.RANKING_SCREENSHOT_PREFIX){
          await page.screenshot({path:`${process.env.RANKING_SCREENSHOT_PREFIX}-${width}.png`,fullPage:true});
        }
      };
      const assertSoftCards=async(selector,minRadius=16)=>{
        const rows=page.locator(selector).filter({visible:true});
        await rows.first().waitFor({state:'visible', timeout:4000});
        for(const row of await rows.all()){
          const style=await row.evaluate(el=>{
            const css=getComputedStyle(el);
            return [parseFloat(css.borderTopLeftRadius),css.borderTopWidth,css.borderRightWidth,css.borderBottomWidth,css.borderLeftWidth,css.boxShadow];
          });
          assert.ok(style[0]>=minRadius,`${selector}: radius ${style[0]} at ${width}px`);
          assert.deepEqual(style.slice(1),['0px','0px','0px','0px','none'],`${selector}: decorative frame at ${width}px`);
        }
        await assertShape(selector,minRadius);
      };
      if(process.env.SOFT_CARDS_ONLY){
        await navigate('hem');
        // Fixture starts with a blocking curse on mobile. Let the example show the next chore.
        await page.evaluate(()=>{window.gameState.curses=[];window.renderGame()});
        await assertSoftCards('.home-schedule .is-next .quest-row',20);
        await assertSoftCards('.home-today-more .quest-row',20);
        await assertSoftCards('.daily-tools .new-task');
        await assertSoftCards('.home-status-links',20);
        const done=page.locator('.home-schedule .is-next .quest-action');
        const inset=await done.evaluate(el=>el.closest('.quest-row').getBoundingClientRect().right-el.getBoundingClientRect().right);
        assert.ok(inset>=8,`Klar should sit inside the card at ${width}px, got ${inset}px`);
        await done.press('Tab');
        await page.keyboard.press('Shift+Tab');
        const outline=await done.evaluate(el=>[document.activeElement===el,el.matches(':focus-visible'),getComputedStyle(el).outlineStyle]);
        assert.deepEqual(outline,[true,true,'solid'],`Klar keyboard focus at ${width}px`);
        if(process.env.SOFT_CARDS_SCREENSHOT_PREFIX){
          await done.blur();
          await page.evaluate(()=>window.scrollTo(0,0));
          await page.screenshot({path:`${process.env.SOFT_CARDS_SCREENSHOT_PREFIX}-hem-${width}.png`,fullPage:true});
        }
        await page.locator('.home-extras > summary').click();
        await assertSoftCards('.home-extras .member-line');
        await page.locator('.activity-card summary').click();
        await assertSoftCards('.activity-card .activity-line');
        await navigate('uppdrag');
        await assertSoftCards('.quest-results .quest-row',20);
        await page.locator('[data-quest-workspace="bank"]').click();
        await assertSoftCards('.chore-bank-offer',20);
        await navigate('varelser');
        await assertSoftCards('.chest',20);
        await page.locator(width<=760?'.top-avatar':'.sidebar-player').click();
        await assertSoftCards('.profile-layout .profile-card');
        await page.locator('.notification-button').click();
        await assertSoftCards('.notice-inbox .notice-row');
        await page.locator('[data-notifications-close]').click();
        if(width<=760){
          await page.locator('.admin-quick-trigger').click();
          await page.locator('[data-admin-shortcut="approvals"]').click();
        }else await page.locator('[data-open-admin-approvals]').click();
        const approval=page.locator('.admin-inbox [data-approval-key]').filter({visible:true}).first();
        await approval.waitFor({state:'visible', timeout:4000});
        const approvalStyle=await approval.evaluate(el=>{
          const css=getComputedStyle(el);
          return [css.borderTopWidth,css.borderLeftWidth,css.borderRightWidth,css.boxShadow];
        });
        assert.deepEqual(approvalStyle,['0px','0px','0px','none'],`Approval frame at ${width}px`);
        await assertRankingCards();
        assert.deepEqual(errors,[]);
        await page.close();
        continue;
      }
      await assertRankingCards();
      await navigate('hem');
      if(process.env.RANKING_ONLY){
        assert.deepEqual(errors,[]);
        await page.close();
        continue;
      }
      const panelRadius=width<=370?22:24;
      if(width<=760){
        await navigate('hem');
        assert.equal(await page.locator('.home-schedule .home-next-tag').count(),0,'a locked chore is never promoted as the next action');
        assert.equal(await page.locator('.home-schedule .quest-action').count(),0,'locked Home chores do not expose a submit button');
        assert.match(await page.locator('.curse-note').innerText(),/Inskickat.*admin behöver godkänna.*sysslor låses upp/);
        const review=page.locator('[data-home-admin-review]');
        assert.ok((await review.boundingBox()).height>=44);
        await review.press('Enter');
        await page.locator('.admin-inbox').waitFor();
        await page.locator('[data-admin-quick-back]').click();
        assert.equal(await review.evaluate(el=>el===document.activeElement),true);
      }
      const verifyPendingApproval=async row=>{
        const unrelated=page.locator('.admin-inbox [data-approval-key="quest:oldOtherp"] [data-quest-decision="approved"]');
        const started=page.waitForRequest(request=>request.url()===origin+'/mock-rpc'&&request.postDataJSON().name==='decide_quest_submission');
        const approval=row.locator('[data-quest-decision="approved"]');
        if(width>760) await approval.press('Enter');
        else await approval.click();
        await started;
        try{
          await page.evaluate(()=>window.renderGame());
          assert.equal(await row.getAttribute('aria-busy'),'true','an in-flight admin decision must survive re-rendering');
          assert.equal(await row.locator('[data-quest-decision="approved"]').isDisabled(),true);
          assert.equal(await row.locator('[data-open-rejection]').isDisabled(),true);
          assert.equal(await row.locator('[data-quest-decision="approved"]').innerText(),'Sparar…');
          assert.equal(await unrelated.isEnabled(),true);
          assert.equal(rpc.filter(name=>name==='decide_quest_submission').length,1);
          if(width<=760){
            const navigation=page.locator('.mobile-nav [data-view="hem"]');
            await navigation.focus();
            assert.equal(await navigation.evaluate(button=>button===document.activeElement),true);
          }
        }finally{releaseDecision();}
        if(width<=760){
          await row.waitFor({state:'detached'});
          await page.getByText('Sysslan godkändes.',{exact:true}).waitFor();
          assert.equal(await page.locator('.mobile-nav [data-view="hem"]').evaluate(button=>button===document.activeElement),true,'an approval finishing in the background must not steal focus from navigation');
        }else{
          await page.locator('#toast').filter({hasText:'Beslutet kunde inte sparas. Försök igen.'}).waitFor();
          await row.locator('[data-quest-decision="approved"]:enabled').waitFor();
          assert.equal(await row.getAttribute('aria-busy'),null);
          assert.equal(await approval.innerText(),'Godkänn');
          assert.equal(await approval.evaluate(button=>button===document.activeElement),true,'keyboard focus returns to the failed decision for retry');
        }
      };
      const verifyRejectionDraft=async()=>{
        const row=page.locator('.admin-inbox [data-approval-key="quest:oldOtherp"]');
        const toggle=row.getByRole('button',{name:'Skicka tillbaka',exact:true});
        await toggle.click();
        const reason=row.locator('[data-reason]');
        await reason.fill('Ställ skorna på hyllan.');
        await reason.evaluate(el=>el.setSelectionRange(5,10));
        await page.evaluate(()=>window.renderGame());
        assert.equal(await reason.evaluate(el=>el===document.activeElement&&el.selectionStart===5&&el.selectionEnd===10),true);
        await row.getByRole('button',{name:'Bekräfta',exact:true}).click();
        await page.locator('#toast').filter({hasText:'Beslutet kunde inte sparas. Försök igen.'}).waitFor();
        await row.getByRole('button',{name:'Bekräfta',exact:true}).and(row.locator('button:enabled')).waitFor();
        await page.evaluate(()=>window.renderGame());
        assert.equal(await toggle.getAttribute('aria-expanded'),'true');
        assert.equal(await reason.inputValue(),'Ställ skorna på hyllan.');
        await row.getByRole('button',{name:'Avbryt',exact:true}).click();
        assert.equal(await reason.isVisible(),false);
        assert.equal(await reason.inputValue(),'');
      };
      if(width<=760){
        const trigger=page.locator('.admin-quick-trigger');
        const shortcuts=page.locator('#admin-quick-actions');
        const shot=async(name)=>{if(width===390&&process.env.ADMIN_QUICK_SCREENSHOTS)await page.screenshot({path:process.env.ADMIN_QUICK_SCREENSHOTS+'/'+name+'.png'});};
        const openShortcut=async(choice)=>{
          await trigger.click();
          await shortcuts.locator(`[data-admin-shortcut="${choice}"]`).click();
          assert.equal(await shortcuts.isVisible(),false);
        };
        assert.deepEqual(await page.locator('.mobile-nav > button:visible small').allInnerTexts(),['Hem','Uppdrag','Lägg till syssla','Varelser','Ranking']);
        await trigger.press('Enter');
        assert.equal(await trigger.getAttribute('aria-expanded'),'true');
        assert.equal(await shortcuts.locator('[data-admin-shortcut="create"]').evaluate(el=>el===document.activeElement),true);
        const notificationButton=page.locator('.topbar .notification-button');
        assert.equal(await page.locator('#view-root').evaluate(el=>el.inert),true);
        assert.equal(await notificationButton.evaluate(el=>{el.focus();return document.activeElement===el;}),false);
        const motion=await shortcuts.locator('button').evaluateAll(nodes=>nodes.map(el=>{
          const style=getComputedStyle(el);
          return {name:style.animationName,ms:1000*(parseFloat(style.animationDelay)+parseFloat(style.animationDuration))};
        }));
        assert.ok(motion.every(item=>item.name==='admin-shortcut-open'&&item.ms>=360&&item.ms<450&&item.ms>0));
        assert.ok(new Set(motion.map(item=>item.ms)).size>=3,'The icons unfold in sequence');
        const animatedTransforms=await shortcuts.locator('button').evaluateAll(nodes=>nodes.map(el=>
          el.getAnimations().find(a=>a.animationName==='admin-shortcut-open')?.effect.getKeyframes().filter(k=>k.transform).map(k=>k.transform)
        ));
        assert.ok(animatedTransforms.every(list=>list?.length>=3&&list[0]!==list.at(-1)));
        await shortcuts.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
        const box=await page.locator('.mobile-nav').boundingBox();
        assert.equal(await shortcuts.locator('button:visible').count(),4);
        const choices=await shortcuts.locator('button').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,bottom:r.bottom};}));
        assert.ok(choices.every(r=>r.left>=0 && r.right<=width && r.bottom<=box.y));
        const points=await shortcuts.locator('button').evaluateAll(nodes=>Object.fromEntries(nodes.map(el=>{
          const r=el.getBoundingClientRect();
          return [el.dataset.adminShortcut,{x:(r.left+r.right)/2,y:(r.top+r.bottom)/2,w:r.width,h:r.height}];
        })));
        const anchor=await trigger.boundingBox();
        const cx=anchor.x+anchor.width/2,cy=anchor.y+anchor.height/2;
        assert.ok(Object.values(points).every(p=>p.w>=44&&p.h>=44&&p.y<cy));
        const {create:top,approvals:bottom,next:left,panel:right}=points;
        const centerX=(top.x+bottom.x)/2,centerY=(top.y+bottom.y)/2;
        assert.ok(Math.abs(top.x-bottom.x)<1&&Math.abs(centerX-cx)<3);
        assert.ok(left.x<centerX&&centerX<right.x&&top.y<centerY&&centerY<bottom.y);
        assert.ok(Math.abs(left.y-centerY)<1&&Math.abs(right.y-centerY)<1);
        assert.ok(Math.abs((left.x+right.x)/2-centerX)<1);
        assert.ok(right.x-left.x>bottom.y-top.y,'The diamond is wider than it is tall');
        assert.ok(right.x-left.x<=128&&bottom.y-top.y<=82,'The diamonds stays compact');
        assert.ok(Object.values(points).every(p=>p.w===46&&p.h===46),'The original icon-only buttons retain their 46px tap targets');
        const pointList=Object.values(points);
        for(let i=0;i<pointList.length;i++)for(let j=i+1;j<pointList.length;j++){
          const a=pointList[i],b=pointList[j];
          assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2||Math.abs(a.y-b.y)>=(a.h+b.h)/2,'Tap targets do not overlap');
        }
        assert.equal(await shortcuts.getByRole('button',{name:'Planera nästa veckas sysslor',exact:true}).count(),1);
        assert.equal(await shortcuts.locator('button b').count(),0);
        assert.equal(await shortcuts.locator('.admin-quick-label').count(),0);
        const icons=await shortcuts.locator('button').evaluateAll(nodes=>nodes.map(el=>{
          const rect=el.querySelector('svg').getBoundingClientRect();
          return {hasName:!!el.getAttribute('aria-label'), hit:document.elementFromPoint((rect.left+rect.right)/2,(rect.top+rect.bottom)/2)?.closest('button')===el};
        }));
        assert.ok(icons.every(icon=>icon.hasName&&icon.hit),'Icon-only buttons stay accessible and clickable');

        // Sample the brief closing phase in the real key event, after the
        // document handler, so slow test runners can't miss the animation.
        await shortcuts.evaluate(overlay=>{
          window.addEventListener('keydown',event=>{
            window.testAdminEscapeClose=event.key==='Escape'
              && overlay.inert && overlay.hasAttribute('data-closing') && !overlay.hidden
              && [...overlay.querySelectorAll('button')].every(button=>
                getComputedStyle(button).animationName==='admin-shortcut-close');
          },{once:true});
        });
        await page.keyboard.press('Escape');
        assert.equal(await trigger.getAttribute('aria-expanded'),'false');
        assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
        assert.equal(await page.evaluate(()=>window.testAdminEscapeClose),true);
        await shortcuts.waitFor({state:'hidden',timeout:1500});
        assert.equal(await page.locator('#view-root').evaluate(el=>el.inert),false);
        assert.equal(await notificationButton.evaluate(el=>!el.closest('[inert]')),true);
        const focusStyle=()=>trigger.evaluate(el=>({
          frame:getComputedStyle(el).outlineStyle,
          icon:getComputedStyle(el.querySelector('.mobile-nav-icon')).outlineStyle
        }));
        assert.deepEqual(await focusStyle(),{frame:'none',icon:'solid'});
        await trigger.tap();
        assert.equal(await trigger.getAttribute('aria-expanded'),'true');
        assert.deepEqual(await focusStyle(),{frame:'none',icon:'none'});
        if(width===390&&process.env.ADMIN_QUICK_SCREENSHOTS){
          await shortcuts.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
          await shot('Familjeaventyret-snabbval-tajt-diamant');
        }
        await trigger.tap();
        assert.equal(await trigger.getAttribute('aria-expanded'),'false');
        assert.deepEqual(await focusStyle(),{frame:'none',icon:'none'});
        await page.evaluate(()=>{
          const control=document.querySelector('.admin-quick-trigger');
          // Reopen while closing; a previous end event must not hide the reopened menu.
          control.click();
          document.getElementById('admin-quick-actions').dispatchEvent(new AnimationEvent('animationend',{animationName:'admin-shortcut-backdrop-out',bubbles:true}));
        });
        assert.equal(await shortcuts.evaluate(el=>!el.hasAttribute('data-closing')&&!el.inert),true);
        await page.waitForTimeout(425);
        assert.equal(await trigger.getAttribute('aria-expanded'),'true');
        assert.equal(await shortcuts.isVisible(),true);
        await trigger.tap();
        await shortcuts.waitFor({state:'hidden',timeout:1500});
        await page.emulateMedia({reducedMotion:'reduce'});
        await trigger.tap();
        assert.equal(await shortcuts.isVisible(),true);
        assert.ok(await shortcuts.locator('button').evaluateAll(nodes=>nodes.every(el=>{
          const style=getComputedStyle(el);
          const animation=el.getAnimations().find(a=>a.animationName==='admin-shortcut-fade');
          return style.animationName==='admin-shortcut-fade'&&animation?.effect.getKeyframes().every(k=>!k.transform);
        })));
        // Sample in the same frame as the close: this fade only lasts 150 ms.
        const reducedClose=await shortcuts.evaluate(overlay=>{
          document.querySelector('.admin-quick-trigger').click();
          const buttons=[...overlay.querySelectorAll('button')];
          return overlay.hasAttribute('data-closing')&&buttons.length===4&&buttons.every(el=>{
            const animation=el.getAnimations().find(a=>a.animationName==='admin-shortcut-fade-out');
            return animation?.effect.getKeyframes().every(k=>!k.transform);
          });
        });
        assert.ok(reducedClose,'reduced-motion close fades without moving icons');
        await shortcuts.waitFor({state:'hidden',timeout:1500});
        await page.emulateMedia({reducedMotion:'no-preference'});
        await trigger.press('Enter');
        assert.equal(await trigger.getAttribute('aria-expanded'),'true');
        assert.equal(await shortcuts.locator('[data-admin-shortcut="create"]').evaluate(el=>el===document.activeElement),true);
        // Some browsers blur the hidden mobile button before reporting the breakpoint change.
        await page.evaluate(()=>document.activeElement.blur());
        assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
        await page.setViewportSize({width:1280,height:844});
        await page.waitForFunction(()=>document.querySelector('#admin-quick-actions').hidden);
        assert.equal(await page.locator('#view-root').evaluate(el=>el.inert),false);
        assert.equal(await notificationButton.evaluate(el=>!el.closest('[inert]')),true);
        assert.equal(await page.locator('.main-nav [data-view="hem"]').evaluate(el=>el===document.activeElement),true);
        await page.setViewportSize({width,height:844});
        assert.equal(await trigger.getAttribute('aria-expanded'),'false');
        const priorHomeSection=page.locator('.home-extras');
        await priorHomeSection.locator('summary').click();
        await page.evaluate(()=>window.scrollTo({top:Math.min(360,(document.scrollingElement.scrollHeight-innerHeight)*.75),behavior:'instant'}));
        const startScroll=await page.evaluate(()=>window.scrollY);
        assert.ok(startScroll>150,'Home is scrolled before the shortcut opens');
        await openShortcut('create');
        assert.equal(await page.evaluate(()=>window.scrollY),0);
        const create=page.locator('#admin-create-quest');
        await create.waitFor({state:'visible'});
        assert.equal(await page.locator('.admin-quick-heading h1').innerText(),'Lägg till en syssla');
        assert.equal(await page.locator('.admin-workspace').isVisible(),false);
        assert.equal(await page.locator('#weekly-plan-card').isVisible(),false);
        assert.equal(await create.locator('[name="difficulty"]').isVisible(),true);
        assert.equal(await create.locator('[name="repeatWeekly"]').isVisible(),false);
        assert.equal(await create.locator('[name="quickAssignee"]').evaluate(el=>el.required),true);
        assert.equal(await create.locator('[data-composer-reward]').innerText(),'30 XP · 15 mynt');
        await create.locator('[name="difficulty"]').selectOption('Mellan');
        assert.equal(await create.locator('[data-composer-reward]').innerText(),'50 XP · 30 mynt');
        assert.equal(await create.locator('[name="xp"]').isVisible(),false);
        await shot('Familjeaventyret-admin-skapa');
        const titleInput=create.locator('[name="title"]');
        const picker=create.locator('.art-options');
        assert.equal(await picker.getByRole('button').count(),12);
        await titleInput.fill('Duka bordet');
        assert.equal(await picker.locator('[aria-pressed=true]').getAttribute('title'),'Duka');
        const plant=picker.getByRole('button',{name:'Växter'});
        await plant.click();
        await titleInput.fill('Sköt om rabatten');
        assert.equal(await plant.getAttribute('aria-pressed'),'true');
        assert.equal(await create.locator('.art-example strong').innerText(),'Sköt om rabatten');
        await plant.click();
        assert.equal(await create.locator('[name=choreArt]').inputValue(),'');
        assert.equal(await create.locator('.task-suggestions').count(),0);
        await titleInput.fill('Duka bordet');
        assert.equal(await titleInput.inputValue(),'Duka bordet');
        await titleInput.fill('');
        const submitChore=create.getByRole('button',{name:'Spara syssla',exact:true});
        await submitChore.click();
        await create.getByText('Skriv ett namn på sysslan.',{exact:true}).waitFor();
        assert.equal(await titleInput.getAttribute('aria-invalid'),'true');
        await page.waitForFunction(()=>document.querySelector('#admin-create-quest [name=title]')===document.activeElement);
        assert.equal(rpc.filter(name=>name==='add_current_weekly_chores').length,0);
        const reuse=create.locator('.composer-reuse');
        await reuse.locator('summary').press('Enter');
        const pastName=reuse.getByRole('button').first();
        const previousTitle=await pastName.innerText();
        await pastName.press('Enter');
        assert.equal(await titleInput.inputValue(),previousTitle);
        assert.equal(await titleInput.getAttribute('aria-invalid'),null);
        assert.equal(await titleInput.evaluate(el=>document.activeElement===el),true);
        assert.equal(await create.locator('[name="quickAssignee"]').inputValue(),'');
        assert.equal(await create.locator('[name="difficulty"]').inputValue(),'Mellan');

        await create.locator('[name="title"]').fill('Torka av köksbordet');
        await create.locator('[name="quickAssignee"]').selectOption('p');
        await create.getByRole('button',{name:'Spara syssla',exact:true}).click();
        await page.getByText('Sysslan lades till.',{exact:true}).waitFor();
        assert.equal(await create.locator('[name="title"]').inputValue(),'');
        assert.equal(await create.locator('[data-composer-reward]').innerText(),'30 XP · 15 mynt');
        await create.locator('[name="title"]').fill('Utkast från snabbmenyn');
        await page.getByRole('button',{name:'Tillbaka',exact:true}).click();
        assert.equal(await page.locator('.welcome-row h1').isVisible(),true);
        assert.ok(Math.abs((await page.evaluate(()=>window.scrollY))-startScroll)<=4,`Back restores scroll (expected ${startScroll}, actual ${await page.evaluate(()=>window.scrollY)})`);
        assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
        assert.equal(await priorHomeSection.evaluate(el=>el.open),true);
        await priorHomeSection.locator('summary').click();
        await openShortcut('next');
        const next=page.locator('#admin-next-week-quest');
        await next.waitFor({state:'visible'});
        assert.equal(await page.locator('.admin-quick-heading h1').innerText(),'Planera nästa vecka');
        assert.equal(await create.isVisible(),false);
        assert.equal(await page.locator('.admin-next-week-list').isVisible(),true);
        await shot('Familjeaventyret-admin-planera');
        await next.locator('[name="title"]').fill('Planerat via snabbmenyn');
        await next.locator('.admin-form-options > summary').click();
        await next.locator('[name="scheduleMode"][value="days"]').check();
        const mon=next.locator('[data-weekday-row]').first();
        const wed=next.locator('[data-weekday-row]').nth(2);
        await mon.locator('[name="weekdays"]').check();
        await mon.locator('select').selectOption('p');
        await wed.locator('[name="weekdays"]').check();
        await wed.locator('select').selectOption('alex');
        const preview=next.locator('[data-week-preview]');
        assert.deepEqual(await preview.locator('li').allTextContents(),['Mån: Testspelare','Ons: Alex']);
        if(width===390&&process.env.ADMIN_QUICK_SCREENSHOTS){
          await preview.scrollIntoViewIfNeeded();
          await page.waitForFunction(()=>!document.getElementById('toast').classList.contains('show'));
          await shot('Familjeaventyret-planering-forhandsvisning');
        }
        await next.locator('[name="scheduleMode"][value="quick"]').check();
        await next.locator('[name="quickAssignee"]').selectOption('p');
        await next.locator('[name="quickDay"]').selectOption('2');
        await next.getByRole('button',{name:'Spara för nästa vecka',exact:true}).click();
        await page.getByText('Sysslan är planerad till nästa vecka.',{exact:true}).waitFor();
        assert.equal(await next.locator('[name="title"]').inputValue(),'');
        assert.equal(rpc.filter(name=>name==='add_assigned_weekly_chores').length,1);
        await openShortcut('create');
        assert.equal(await create.locator('[name="title"]').inputValue(),'Utkast från snabbmenyn');
        const assignee=create.locator('[name="quickAssignee"]');
        assert.equal(await assignee.getByRole('option',{name:'Sysselbanken',exact:true}).count(),1);
        await assignee.selectOption({label:'Sysselbanken'});
        const quickBank=page.locator('#admin-create-bank-chore');
        await quickBank.waitFor({state:'visible'});
        assert.equal(await create.isVisible(),false);
        assert.equal(await page.locator('#admin-chore-bank .bank-admin-list').isVisible(),false);
        assert.equal(await quickBank.locator('[name="title"]').inputValue(),'Utkast från snabbmenyn');
        assert.equal(await quickBank.locator('[name="description"]').isVisible(),false);
        assert.equal(await quickBank.locator('[name="scheduledFor"]').evaluate(el=>el.required),false);
        if(width===390){
          const submitRect=await quickBank.getByRole('button',{name:'Lägg i Sysselbanken',exact:true}).boundingBox();
          const navRect=await page.locator('.mobile-nav').boundingBox();
          assert.ok(submitRect.y+submitRect.height<=navRect.y, 'Basic bank action stays above bottom navigation at common phone size');
          if(process.env.ADMIN_QUICK_SCREENSHOTS) await page.waitForFunction(()=>Number(getComputedStyle(document.getElementById('toast')).opacity)===0);
        }
        await shot('Familjeaventyret-admin-bank-enkel');
        await quickBank.locator('.admin-form-options > summary').click();
        await quickBank.locator('[name="title"]').fill('Laga mat tillsammans');
        await quickBank.locator('[name="description"]').fill('Laga kvällens middag.');
        await quickBank.locator('[name="requiredPeople"]').fill('2');
        await quickBank.getByRole('button',{name:'Lägg i Sysselbanken',exact:true}).click();
        const bankDate=quickBank.locator('[name="scheduledFor"]');
        assert.equal(await bankDate.getAttribute('aria-invalid'),'true');
        await page.waitForFunction(()=>document.querySelector('#admin-create-bank-chore [name=scheduledFor]')===document.activeElement);
        assert.equal(rpc.filter(name=>name==='admin_create_chore_bank_listing').length,0);
        await bankDate.fill('2026-12-06');
        assert.equal(await bankDate.getAttribute('aria-invalid'),null);
        await quickBank.locator('[name="estimatedMinutes"]').fill('25');
        assert.equal(await quickBank.locator('[name="scheduledFor"]').evaluate(el=>el.required),true);
        assert.match(await quickBank.locator('[data-composer-date-hint]').innerText(),/Välj dag/);
        await quickBank.locator('[name="difficulty"]').selectOption('Svår');
        assert.equal(await quickBank.locator('[data-composer-reward]').innerText(),'70 XP · 50 mynt');
        assert.equal(await quickBank.locator('[name="cooldownDays"]').isVisible(),false);
        const assignment=quickBank.locator('[data-quick-bank-assignee]');
        await assignment.selectOption('p');
        assert.equal(await quickBank.isVisible(),false);
        assert.equal(await assignee.inputValue(),'p');
        assert.equal(await create.locator('[name="title"]').inputValue(),'Laga mat tillsammans');
        await assignee.selectOption({label:'Sysselbanken'});
        assert.equal(await quickBank.locator('[name="estimatedMinutes"]').inputValue(),'25');
        await page.evaluate(()=>window.renderGame());
        assert.equal(await quickBank.isVisible(),true);
        assert.equal(await quickBank.locator('[name="requiredPeople"]').inputValue(),'2');
        assert.equal(await assignment.inputValue(),'__sysselbanken__');
        if(width===390&&process.env.ADMIN_QUICK_SCREENSHOTS){
          await page.waitForFunction(()=>!document.getElementById('toast').classList.contains('show'));
          await shot('Familjeaventyret-admin-tilldela-sysselbanken');
          await quickBank.locator('[name="requiredPeople"]').scrollIntoViewIfNeeded();
          await shot('Familjeaventyret-admin-sysselbanken-falt');
        }
        const saveBank=quickBank.getByRole('button',{name:/Lägg i Sysselbanken/});
        const startedBank=page.waitForRequest(request=>request.url()===origin+'/mock-rpc'&&request.postDataJSON().name==='admin_create_chore_bank_listing');
        await saveBank.click();
        await startedBank;
        await quickBank.getByText('Sparar i Sysselbanken…',{exact:true}).waitFor();
        await page.evaluate(()=>window.renderGame());
        assert.equal(await saveBank.isDisabled(),true);
        assert.equal(await saveBank.getAttribute('aria-busy'),'true');
        await quickBank.evaluate(form=>form.requestSubmit());
        assert.equal(rpc.filter(name=>name==='admin_create_chore_bank_listing').length,1);
        releaseBankFailure();
        await quickBank.getByText('Test: försök spara igen',{exact:true}).waitFor();
        await page.evaluate(()=>window.renderGame());
        await quickBank.getByText('Test: försök spara igen',{exact:true}).waitFor();
        assert.equal(await saveBank.isEnabled(),true);
        assert.equal(await quickBank.locator('[name="title"]').inputValue(),'Laga mat tillsammans');
        assert.equal(await quickBank.locator('[name="description"]').inputValue(),'Laga kvällens middag.');
        assert.equal(await quickBank.locator('[name="requiredPeople"]').inputValue(),'2');
        assert.equal(await quickBank.locator('[name="scheduledFor"]').inputValue(),'2026-12-06');
        assert.equal(await quickBank.locator('[name="estimatedMinutes"]').inputValue(),'25');
        await saveBank.click();
        await page.getByText('Extrasysslan lades i Sysselbanken.',{exact:true}).waitFor();
        assert.equal(rpc.filter(name=>name==='admin_create_chore_bank_listing').length,2);
        assert.equal(await quickBank.locator('[name="title"]').inputValue(),'');
        assert.equal(await quickBank.locator('[data-composer-reward]').innerText(),'30 XP · 15 mynt');
        assert.equal(await quickBank.locator('[name="description"]').isVisible(),false);
        assert.equal(await create.locator('[name="title"]').inputValue(),'');
        await openShortcut('panel');
        assert.equal(await page.locator('.admin-inbox').isVisible(),false);
        assert.equal(await page.locator('.creature-ability-requests').isVisible(),false);
        assert.equal(await page.locator('.admin-workspace').isVisible(),true);
        if(width===390&&process.env.ADMIN_QUICK_SCREENSHOTS) await page.waitForFunction(()=>!document.getElementById('toast').classList.contains('show'));
        await shot('Familjeaventyret-admin-panel');
        await openShortcut('approvals');
        const inbox=page.locator('.admin-inbox');
        assert.equal(await page.locator('.admin-quick-heading h1').innerText(),'Godkännanden');
        assert.equal(await page.locator('.admin-workspace').isVisible(),false);
        const bankApproval=inbox.locator('[data-approval-key="quest:bankApprovalp"]');
        assert.equal(await bankApproval.isVisible(),true);
        assert.equal(await inbox.getByText('Sopa trappan',{exact:true}).isVisible(),true);
        const abilities=page.locator('#creature-ability-requests');
        assert.equal(await abilities.getByText('Överföring av uppgift',{exact:true}).isVisible(),true);
        if(width===390&&process.env.ADMIN_QUICK_SCREENSHOTS){
          await page.waitForFunction(()=>!document.getElementById('toast').classList.contains('show'));
          await shot('Familjeaventyret-godkannanden');
          await abilities.scrollIntoViewIfNeeded();
          await shot('Familjeaventyret-godkannanden-varelser');
        }
        const rejection=abilities.locator('.approval-ability-reject');
        assert.equal(await rejection.locator('[data-ability-reason]').isVisible(),false);
        await rejection.locator('summary').click();
        await rejection.locator('[data-ability-reason]').fill('Vi behåller uppgiften.');
        await rejection.getByRole('button',{name:'Bekräfta',exact:true}).click();
        await abilities.getByText('Inga varelseförfrågningar väntar.',{exact:true}).waitFor();
        await verifyPendingApproval(bankApproval);
        const curseApproval=inbox.locator('[data-approval-key="curse:curseApproval"]');
        assert.equal(await inbox.locator('[data-approval-key]').first().getAttribute('data-approval-key'),'curse:curseApproval');
        const nextReview=inbox.locator('[data-approval-key]').nth(1);
        const nextKey=await nextReview.getAttribute('data-approval-key');
        await curseApproval.getByRole('button',{name:'Godkänn',exact:true}).press('Enter');
        await curseApproval.waitFor({state:'detached'});
        await page.waitForFunction(key=>document.activeElement.dataset.approvalKey===key,nextKey);
        assert.equal(rpc.filter(name=>name==='decide_quest_submission').length,2);
        assert.equal(rpc.filter(name=>name==='decide_creature_ability_request').length,1);
        await verifyRejectionDraft();
        await navigate('hem');
        // A regular member keeps the four gameplay destinations and sees Profile, never admin actions.
        await page.evaluate(()=>{window.remoteFamily.member.role='player';window.gameState.role='player';window.renderGame();});
        assert.deepEqual(await page.locator('.mobile-nav > button:visible small').allInnerTexts(),['Hem','Uppdrag','Varelser','Ranking','Profil']);
        assert.equal(await trigger.isVisible(),false);
        assert.equal(await page.locator('[data-home-admin-review]').count(),0,'players never get an admin approval shortcut');
        assert.equal(await page.locator('[data-new-task]').count(),0);
        await trigger.evaluate(el=>el.click());
        assert.equal(await shortcuts.isVisible(),false);
        await navigate('profil');
        assert.equal(await page.getByRole('heading',{name:'Min profil',exact:true}).isVisible(),true);
        await page.evaluate(()=>{window.remoteFamily.member.role='admin';window.gameState.role='admin';window.renderGame();});
        await navigate('hem');
      }else{
        await page.locator('[data-open-admin-approvals]').click();
        await verifyPendingApproval(page.locator('.admin-inbox [data-approval-key="quest:bankApprovalp"]'));
        await verifyRejectionDraft();
        await navigate('hem');
      }
      const homeExtras=page.locator('.home-extras');
      const newTask=page.locator('[data-new-task]');
      await newTask.click();
      await page.locator('#admin-create-quest [name="title"]').waitFor({state:'visible'});
      await page.locator('[data-admin-quick-back]').click();
      assert.ok(await newTask.evaluate(el=>document.activeElement===el),'creation returns focus to Home');
      const homeExtrasToggle=homeExtras.locator(':scope > summary');
      const arrow=locator=>locator.evaluate(el=>{
        const indicator=getComputedStyle(el,'::after');
        return [indicator.content,indicator.transform,indicator.maskImage.includes('<svg')||indicator.maskImage.includes('%3Csvg')];
      });
      const down=['""','matrix(1, 0, 0, 1, 0, 0)',true];
      const up=['""','matrix(-1, 0, 0, -1, 0, 0)',true];
      assert.deepEqual(await arrow(homeExtrasToggle),down);
      assert.equal(await homeExtras.evaluate(el=>el.open),false);
      assert.equal(await page.locator('.player-card').isVisible(),false);
      assert.equal(await page.locator('.companion-card').isVisible(),false);
      assert.equal(await page.locator('.hero-card').count(),0);
      assert.equal(await page.getByRole('heading',{name:'Dina sysslor',exact:true}).isVisible(),true);
      await assertShape('.home-schedule',panelRadius);
      if(width<=760) await assertShape('.admin-quick-trigger .mobile-nav-icon',16);
      if(process.env.CALM_HOME_SHOTS&&width!==320){
        await page.waitForFunction(()=>!document.getElementById('toast').classList.contains('show'));
        await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
        await page.screenshot({path:process.env.CALM_HOME_SHOTS+'/Hem-'+width+'.png'});
      }
      await homeExtrasToggle.press('Enter');
      await page.evaluate(()=>window.renderGame());
      assert.equal(await homeExtras.evaluate(el=>el.open),true);
      assert.deepEqual(await arrow(homeExtrasToggle),up);
      assert.equal(await homeExtrasToggle.evaluate(el=>el===document.activeElement),true);
      assert.equal(await page.locator('.player-foot b').innerText(),'#1 av 3');
      const feed=page.locator('.activity-card');
      const feedToggle=feed.locator('summary');
      assert.equal(await feedToggle.innerText(),'Familjens aktivitet');
      const familySummary=page.locator('.family-week-total');
      const familyType=await familySummary.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)); assert.ok(familyType>=14,`Family summary text is ${familyType}px`);

      assert.equal(await feed.locator('details').evaluate(el=>el.open),false);
      assert.deepEqual(await arrow(feedToggle),down);
      await feedToggle.click();
      assert.equal(await feed.locator('details').evaluate(el=>el.open),true);
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.activity-card summary'),'::after').transform === 'matrix(-1, 0, 0, -1, 0, 0)');
      assert.deepEqual(await arrow(feedToggle),up);
      const latestDecision=feed.locator('.activity-line').filter({hasText:'Plocka undan vinterjackorna'});
      assert.equal(await latestDecision.count(),1);
      assert.match(await latestDecision.innerText(),/Skickat tillbaka.*17:20/s);
      assert.equal(await latestDecision.locator('time').getAttribute('datetime'),'2026-12-05T16:20:00.000Z');
      const feedOrder=await feed.locator('.activity-line').allInnerTexts();
      assert.ok(feedOrder.findIndex(row=>row.includes('vinterjackorna'))<feedOrder.findIndex(row=>row.includes('Duka bordet')));
      assert.match(await page.locator('.welcome-row h1').innerText(),/^Dagens äventyr$/);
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
      assert.equal(await homeExtras.evaluate(el=>el.open),false);
      await homeExtrasToggle.click();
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
      const categoryCount=key=>page.locator(`[data-library-category="${key}"] small`).innerText();
      const shellyCategory=await shelly.evaluate(el=>el.closest('[data-library-group]').dataset.libraryGroup);
      assert.equal(await categoryCount('all'),'1');
      assert.equal(await categoryCount(shellyCategory),'1');
      assert.equal(await categoryCount('Legendary'),'0');
      const legendary=page.getByRole('button',{name:/Legendariska/});
      const allCategories=page.getByRole('button',{name:/^Alla/});
      await legendary.focus();
      await legendary.press('Enter');
      await allCategories.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await allCategories.evaluate(el=>el===document.activeElement),true);
      assert.equal(await legendary.getAttribute('aria-pressed'),'true');
      assert.equal(await categoryCount('all'),'1','Other categories still show potential matches');
      assert.equal(await page.locator('.library-card:visible').count(),0);
      assert.equal(await page.locator('[data-library-empty]').isVisible(),true);
      await page.getByRole('button',{name:/^Alla/}).click();
      await search.focus();
      await search.evaluate(el=>el.setSelectionRange(1,3,'backward'));
      await page.evaluate(()=>window.renderGame());
      assert.equal(await search.inputValue(),'SHÉLLY');
      assert.equal(await search.evaluate(el=>el===document.activeElement),true);
      assert.deepEqual(await search.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[1,3,'backward']);
      await page.keyboard.insertText('he');
      assert.equal(await search.inputValue(),'SheLLY');
      assert.equal(await page.locator('.library-card:visible').count(),1);
      if(width===390 && process.env.SCREENSHOT_PREFIX){
        await page.locator('.library-search-label').evaluate(el=>el.scrollIntoView({block:'start'}));
        await page.screenshot({path:process.env.SCREENSHOT_PREFIX+'-sok.png'});
      }
      await shelly.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await shelly.evaluate(el=>el===document.activeElement),true,'Refreshing the library must keep keyboard focus on the same creature');
      const clearSearch=page.getByRole('button',{name:'Rensa',exact:true});
      await clearSearch.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await clearSearch.evaluate(el=>el===document.activeElement),true,'Refreshing the library must keep focus on Clear');
      await page.keyboard.press('Enter');
      assert.equal(await search.evaluate(el=>el===document.activeElement),true);
      assert.equal(await search.inputValue(),'');
      assert.equal(await categoryCount('all'),String(await page.locator('.library-card:visible').count()));
      assert.ok(await page.locator('.library-card:visible').count()>50);
      const librarySummary=page.locator('.creature-library > summary');
      await librarySummary.focus();
      await librarySummary.press('Enter');
      await page.evaluate(()=>window.renderGame());
      assert.equal(await librarySummary.evaluate(el=>el===document.activeElement && !el.parentElement.open),true);
      await librarySummary.press('Enter');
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
      const chestToast = page.locator('#toast');
      await silver.click();
      await chestToast.filter({hasText:'Kistan kunde inte öppnas just nu. Försök igen.'}).waitFor();
      assert.equal(await silver.isEnabled(),true);
      await silver.click();
      await chestToast.filter({hasText:'Du behöver fler mynt för den kistan.'}).waitFor();
      assert.equal(await silver.isEnabled(),true);
      assert.equal(chestRequests.length,2);
      assert.ok(chestRequests[0].p_request_key);
      assert.deepEqual(chestRequests[0],chestRequests[1]);
      assert.match(await page.locator('[data-chest-shop-balance]').innerText(),/70 mynt/);
      // A fixed navigation bar must not leave the next view partway down the page.
      await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
      assert.ok(await page.evaluate(()=>window.scrollY)>0);
      const rankingTab=page.locator(`${width<=760?'.mobile-nav':'.main-nav'} [data-view="ranking"]`);
      await rankingTab.focus();
      await rankingTab.press('Enter');
      assert.equal(await page.evaluate(()=>window.scrollY),0);
      assert.equal(await page.getByRole('heading',{name:'Familjeranking',exact:true}).evaluate(el=>el===document.activeElement),true);
      await navigate('varelser');
      const creatureShortcuts=page.getByRole('navigation',{name:'Genvägar i Varelser'});
      const chestsJump=creatureShortcuts.getByRole('button',{name:'Kistor',exact:true});
      await chestsJump.focus();
      await chestsJump.press('Enter');
      assert.equal(await page.locator('#chest-shop-title').evaluate(el=>el===document.activeElement),true);
      await creatureShortcuts.getByRole('button',{name:'Varelsebibliotek',exact:true}).click();
      assert.equal(await page.locator('.creature-library').evaluate(el=>el.open),true);
      assert.equal(await page.locator('.creature-library > summary').evaluate(el=>el===document.activeElement),true);
      await page.locator('.creature-library > summary').click();
      await assertShape('.adventure-banner-creatures',panelRadius);
      assert.equal(await page.locator('.adventure-banner-creatures .adventure-kicker').count(),0);
      await assertShape('.shop-card .buy-button',16);
      if(width!==320 && process.env.POLISH_SHOTS){
        await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
        await page.screenshot({path:process.env.POLISH_SHOTS+'/Varelser-'+width+'.png'});
      }
      if(width===390 && process.env.SCREENSHOT_PREFIX){
        await page.locator('.shop-card').scrollIntoViewIfNeeded();
        await page.locator('.shop-card').screenshot({path:process.env.SCREENSHOT_PREFIX+'-kistor.png'});
      }
      await navigate('ranking');
      await assertShape('.ranking-layout .ranking-card',panelRadius);
      await assertShape('.ranking-period-tabs',20);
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
      const winners=page.getByRole('region',{name:'Vinnare',exact:true});
      assert.equal(await winners.getByText('Dagens vinnare',{exact:true}).count(),0);
      assert.equal(await winners.getByText('Gårdagens vinnare',{exact:true}).count(),0);
      const rankingRule='XP räknas när sysslan godkänns.';
      assert.match(await page.locator('.ranking-period-note').innerText(),/midnatt svensk tid/);
      assert.equal(await page.getByText(rankingRule,{exact:true}).count(),1);
      const testWinnerIds=['yesterday-a','yesterday-p','today-jump','today-curse','still-pending'];
      await page.evaluate(ids=>{
        const times=['2026-12-04T22:59:59Z','2026-12-04T22:50:00Z','2026-12-04T23:00:00Z','2026-12-04T23:05:00Z',null];
        const names=['Testadmin','Testspelare','Alex','Alex','Alex'];
        for(const [index,id] of ids.entries())window.gameState.questSubmissions.push({
          id,status:index===4?'pending_approval':'approved',kind:index===3?'curse':'weekly',
          userId:['a','p','alex','alex','alex'][index],submittedBy:names[index],
          submittedAt:Date.parse('2026-12-04T21:00:00Z'),
          xp:index<2?25:index===2?500:900,decidedAt:times[index]?Date.parse(times[index]):null
        });
        window.renderGame();
      },testWinnerIds);
      const yesterday=winners.locator('article').filter({hasText:'Gårdagens vinnare'});
      assert.equal(await yesterday.isVisible(),false);
      const historyToggle=winners.locator('summary');
      await historyToggle.click();
      assert.equal(await yesterday.isVisible(),true);
      await page.evaluate(()=>window.renderGame());
      assert.equal(await yesterday.isVisible(),true);
      assert.match(await yesterday.innerText(),/Testadmin & Testspelare/);
      assert.doesNotMatch(await yesterday.innerText(),/Alex/);
      assert.match(await page.locator('.ranking-row').filter({hasText:'Alex'}).locator('.rank-score').innerText(),/^500\s+XP$/);

      await page.evaluate(ids=>{
        window.gameState.questSubmissions=window.gameState.questSubmissions.filter(item=>!ids.includes(item.id));
        window.renderGame();
      },testWinnerIds);
      assert.equal(await page.getByText('Heja på varandra hela vägen till målet!').count(),0);
      assert.equal(await page.locator('.ranking-row .rank-info small:not(.ranking-self)').count(),1);
      assert.deepEqual(await page.locator('.ranking-row .rank-number').allInnerTexts(), ['1','1','–']);
      assert.equal(await page.locator('.ranking-row').filter({hasText:'Alex'}).getByText('Du',{exact:true}).count(),0);
      assert.equal(await page.locator('.ranking-row').filter({hasText:'Testadmin'}).getByText('Du',{exact:true}).count(),1);
      assert.match(await page.locator('.ranking-row').filter({hasText:'Alex'}).innerText(),/Inga poäng än/);
      await page.getByRole('button',{name:'Säsong',exact:true}).click();
      assert.match(await page.locator('.ranking-card h2').innerText(),/Säsongens/);
      assert.equal(await page.getByText(rankingRule,{exact:true}).count(),1);
      const seasonPrize=page.getByRole('region',{name:'Säsongspriset'});
      const chosenPrize='Välj nästa familjeutflykt';
      assert.equal(await seasonPrize.getByRole('heading',{level:2}).innerText(),chosenPrize);
      const finalDay=seasonPrize.locator('time');
      assert.equal(await finalDay.getAttribute('datetime'),'2027-02-28');
      assert.match(await finalDay.innerText(),/28 februari 2027/);
      assert.equal(await page.getByText('Lika många XP ger delad placering.',{exact:true}).count(),1);
      const tabs=page.getByRole('group',{name:'Välj rankingperiod'});
      assert.ok((await seasonPrize.boundingBox()).y > (await tabs.boundingBox()).y);
      assert.ok((await seasonPrize.boundingBox()).y < (await page.locator('.ranking-card').boundingBox()).y);
      assert.equal(await page.locator('.ranking-prize-spotlight').count(),1);
      if(process.env.RANKING_SCREENSHOTS&&width!==320){
        await page.evaluate(()=>{
          window.scrollTo(0,0);
          document.querySelector('.ranking-history')?.removeAttribute('open');
          document.getElementById('toast').style.visibility='hidden';
          document.activeElement?.blur();
        });
        await page.screenshot({path:process.env.RANKING_SCREENSHOTS+'/Ranking-'+width+'.png',animations:'disabled'});
        await page.locator('#toast').evaluate(el=>el.style.removeProperty('visibility'));
      }
      const periodPrizes=[['Dag','Dagens pris','Välj kvällens musik','day_prize'],['Vecka','Veckans pris','Bestäm lördagens film','week_prize'],['Säsong','Säsongspriset',chosenPrize,'season_prize']];
      for(const [period,label,value,key] of periodPrizes){
        await tabs.getByRole('button',{name:period,exact:true}).click();
        const activePrize=page.getByRole('region',{name:label,exact:true});
        assert.equal(await activePrize.getByRole('heading',{level:2}).innerText(),value);
        assert.equal(await page.locator('.ranking-prize-spotlight').count(),1);
        assert.equal(await page.getByText(rankingRule,{exact:true}).count(),1);
        for(const [otherPeriod,otherLabel,otherValue] of periodPrizes){
          if(otherPeriod===period)continue;
          assert.equal(await page.getByRole('region',{name:otherLabel,exact:true}).count(),0);
          assert.equal(await page.getByText(otherValue,{exact:true}).count(),0);
        }
        await page.evaluate(([field,value])=>{window.remoteFamily.prizes[field]=value;window.renderGame();},[key,key==='week_prize'?'':' Inget pris. ']);
        assert.equal(await activePrize.getByRole('heading',{level:2}).innerText(),'Inget pris valt för den här perioden');
        assert.equal(await tabs.getByRole('button',{name:period,exact:true}).evaluate(el=>el===document.activeElement),true);
        await page.evaluate(([field,value])=>{window.remoteFamily.prizes[field]=value;window.renderGame();},[key,value]);
      }
      const special='Familjens <sommarpris> & '+('Långttävlingspris'.repeat(7));
      await page.evaluate(value=>{window.remoteFamily.prizes.season_prize=value;window.renderGame();},special);
      assert.equal(await seasonPrize.getByRole('heading',{level:2}).innerText(),special);
      assert.equal(await seasonPrize.locator('sommarpris').count(),0);
      assert.ok(await seasonPrize.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await page.evaluate(()=>{window.remoteFamily.prizes.season_prize='';window.renderGame();});
      const choosePrize=seasonPrize.getByRole('button',{name:'Välj pris'});
      assert.ok((await choosePrize.boundingBox()).height>=44);
      await choosePrize.press('Enter');
      const signupPrize=page.locator('#admin-prizes-form [name="season_prize"]');
      await signupPrize.waitFor();
      await page.waitForFunction(()=>document.activeElement===document.querySelector('#admin-prizes-form [name="season_prize"]'),null,{timeout:3000});
      assert.equal(await page.locator('.admin-workspace').getAttribute('data-section'),'prizes');
      await page.evaluate(value=>{window.remoteFamily.prizes.season_prize=value;window.renderGame();},chosenPrize);
      await navigate('uppdrag');
      const open=page.locator('.quest-results');
      await assertShape('.quest-results',panelRadius);
      await assertShape('.quest-workspace-tabs',panelRadius);
      if(width!==320 && process.env.POLISH_SHOTS){
        await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
        await page.screenshot({path:process.env.POLISH_SHOTS+'/Uppdrag-'+width+'.png'});
      }
      const statusFilter=page.locator('.quest-status-filters [aria-pressed="false"]').first();
      await statusFilter.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await statusFilter.evaluate(el=>el===document.activeElement),true);
      const difficultyPanel=page.locator('.quest-difficulty-tools');
      assert.equal(await difficultyPanel.evaluate(el=>el.open),false);
      const difficultySummary=difficultyPanel.locator('summary');
      await difficultySummary.focus();
      await difficultySummary.press('Enter');
      const difficulty=page.locator('.quest-difficulty-filters [aria-pressed="false"]').first();
      assert.equal(await difficulty.isVisible(),true);
      await difficulty.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await difficulty.evaluate(el=>el===document.activeElement),true);
      assert.equal(await page.locator('.quests-intro p').count(),0);
      assert.equal(await open.getByText('Inte påbörjad',{exact:true}).count(),0);
      assert.deepEqual(await open.locator('.quest-info b').allInnerTexts(), ['Torka bordet','Sortera tvätten']);
      assert.match(await open.locator('.quest-due-label').first().innerText(),/Senast idag kl. 19:00/);
      assert.equal(await open.locator('[data-quest-status]').first().locator('.schedule-hint').count(),0);
      assert.match(await open.locator('.quest-due-label').nth(1).innerText(),/sön 6 dec.*10:00/);
      assert.match(await page.locator('.quest-expired-list').textContent(),/Vika filtar/);
      const returned=page.locator('.quest-results [data-quest-status="rejected"]');
      await page.locator('[data-quest-group="returned"]').click();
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
      const hero=page.locator('.adventure-banner-home');
      assert.equal(await hero.getByRole('heading',{level:1}).count(),1);
      assert.match(await hero.evaluate(el=>getComputedStyle(el).backgroundImage),/fjall\.svg/,'decorative landscape is a noninteractive CSS background');
      assert.equal(await hero.getByRole('progressbar',{name:'XP på den här nivån'}).count(),1);
      assert.ok(await page.locator('.trail-friend').isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'the redesigned Home does not overflow');
      const nextChore=page.locator('.home-schedule .is-next');
      assert.equal(await page.locator('.action-home-intro h1').innerText(),'Dagens äventyr');
      assert.equal(await page.locator('.home-folds > .home-extras, .home-folds > .activity-card').count(),2);
      const seasonalContrast=await page.locator('.home-schedule .is-next .quest-action').evaluate(button=>{
        const root=document.documentElement;
        const season=root.dataset.season;
        const luminance=rgb=>rgb.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number)
          .map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
          .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
        const ratios=['winter','spring','summer','autumn','christmas'].map(theme=>{
          root.dataset.season=theme;
          const style=getComputedStyle(button);
          const light=luminance(style.color);
          const dark=luminance(style.backgroundColor);
          return (Math.max(light,dark)+.05)/(Math.min(light,dark)+.05);
        });
        if(season)root.dataset.season=season;else delete root.dataset.season;
        return ratios;
      });
      assert.ok(seasonalContrast.every(ratio=>ratio>=4.5),JSON.stringify(seasonalContrast));
      assert.equal(await nextChore.getByText('Nästa syssla',{exact:true}).isVisible(),true);
      const target=await nextChore.locator('.quest-action').boundingBox();
      assert.ok(target.width>=44 && target.height>=44,'the primary action has a full touch target');
      assert.equal(await page.locator('.home-schedule .home-next-tag').count(),1,'only one chore is promoted after the lock clears');
      await page.emulateMedia({reducedMotion:'reduce'});
      const arrowDuration=await page.locator('.home-extras > summary').evaluate(el=>parseFloat(getComputedStyle(el,'::after').transitionDuration));
      assert.ok(arrowDuration<.01,'disclosure arrows do not animate when reduced motion is requested');
      await page.emulateMedia({reducedMotion:'no-preference'});
      if(process.env.UI_CLEAN_SCREENSHOTS&&width===390){
        await page.screenshot({path:process.env.UI_CLEAN_SCREENSHOTS+'/Familjeaventyret-Hem-renare.png'});
      }
      // Add more same-day rows to verify they stay reachable without filling the whole screen.
      await page.evaluate(()=>{
        const example=window.gameState.customQuests.find(q=>q.id==='urgent');
        const extras=Array.from({length:5},(_,i)=>({...example,id:'home-overflow-'+i,title:'Extra syssla '+(i+1),deadlineAt:null}));
        window.gameState.customQuests.push(...extras);
        window.renderGame();
      });
      const moreToday=page.locator('.home-today-more');
      assert.equal(await page.locator('.home-schedule-group > .quest-path > li').count(),1);
      assert.equal(await moreToday.evaluate(el=>el.open),false);
      assert.equal(await page.getByText('Extra syssla 5',{exact:true}).isVisible(),false);
      await moreToday.locator('summary').press('Enter');
      await page.evaluate(()=>window.renderGame());
      assert.equal(await page.getByText('Extra syssla 5',{exact:true}).isVisible(),true);
      await page.evaluate(()=>{
        window.gameState.customQuests=window.gameState.customQuests.filter(q=>!String(q.id).startsWith('home-overflow-'));
        window.renderGame();
      });
      assert.equal(await page.locator('.home-schedule-history').count(),0,'expired items only belong under Uppdrag');
      assert.equal(await moreToday.evaluate(el=>el.open),true,'other chores remain reachable without crowding the default Home');
      assert.equal(await page.locator('.home-schedule-group .quest-info > span').filter({hasText:/^Lätt$/}).count(),0);
      const homeReturned=page.locator('.home-schedule-group [data-quest-status="rejected"]');
      assert.match(await homeReturned.locator('.quest-revision').innerText(),/Glöm inte bestickkorgen/);
      assert.equal(await homeReturned.getByRole('button',{name:'Skicka in igen'}).isEnabled(),true);
      if(process.env.REVISION_SCREENSHOTS&&width===390){
        await homeReturned.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.REVISION_SCREENSHOTS+'/Familjeaventyret-Hem-mobil.png'});
      }
      const bell=page.getByRole('button',{name:/^Aviseringar/});
      assert.match(await bell.getAttribute('aria-label'),width<=760?/2 behöver svar/:/4 behöver svar/);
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
      await assertShape('.notifications-dialog',28);
      const oldNotice=notices.getByRole('button',{name:/Plocka in skorna/});
      const meta=oldNotice.locator('.notice-meta');
      assert.equal(await meta.locator('.notice-sender').innerText(),'Testspelare');
      assert.equal(await meta.locator('time').getAttribute('datetime'),'2026-11-29T20:30:00.000Z');
      assert.ok(await meta.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=14));
      assert.ok(await meta.evaluate(el=>Math.abs(el.getBoundingClientRect().left-el.previousElementSibling.getBoundingClientRect().left)<1));
      if(width===390&&process.env.RANKING_SCREENSHOTS){
        await page.evaluate(()=>document.querySelector('.toast')?.classList.remove('show'));
        await page.screenshot({path:process.env.RANKING_SCREENSHOTS+'/Aviseringar-390.png',animations:'disabled'});
      }
      await oldNotice.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await oldNotice.evaluate(el=>el===document.activeElement),true);
      await oldNotice.press('Enter');
      await notices.waitFor({state:'hidden'});
      await page.waitForFunction(()=>document.activeElement?.closest('[data-approval-key="quest:oldOtherp"]'),null,{timeout:3000});
      await page.getByRole('button',{name:'Tillbaka',exact:true}).click();
      if(width<=760){
        await page.locator('.admin-quick-trigger').click();
        await page.locator('[data-admin-shortcut="panel"]').click();
      }else await page.locator('.admin-nav-item[data-view="admin"]').click();
      await page.getByRole('button',{name:'Veckoplan',exact:true}).click();
      await page.getByRole('button',{name:'Denna vecka',exact:true}).click();
      const planner=page.locator('#admin-create-quest');
      const addWeekly=page.locator('[data-admin-add-weekly]');
      assert.equal(await addWeekly.getAttribute('aria-controls'),'admin-create-quest');
      assert.equal(await page.locator('#view-root').getByText(/^(denna vecka)$/i).filter({visible:true}).count(),1);
      const addBounds=await addWeekly.boundingBox();
      const thisWeekBounds=await page.locator('[data-admin-section="week"]').boundingBox();
      assert.ok(addBounds.width>=44&&addBounds.height>=44);
      assert.ok(Math.abs(addBounds.y-thisWeekBounds.y)<=1 && addBounds.x>thisWeekBounds.x, 'Add action aligns beside the week selector');
      if(await addWeekly.getAttribute('aria-expanded')==='true') await addWeekly.click();
      assert.equal(await planner.isVisible(),false);
      await page.getByRole('button',{name:'Nästa vecka',exact:true}).click();
      assert.equal(await addWeekly.getAttribute('aria-controls'),'admin-next-week-quest');
      const nextPlanner=page.locator('#admin-next-week-quest');
      if(await addWeekly.getAttribute('aria-expanded')==='true') await addWeekly.click();
      await addWeekly.click();
      assert.equal(await nextPlanner.isVisible(),true);
      assert.equal(await nextPlanner.locator('[name="title"]').evaluate(el=>el===document.activeElement),true);
      assert.equal(await planner.isVisible(),false);
      await addWeekly.click();
      assert.equal(await nextPlanner.isVisible(),false);
      await page.getByRole('button',{name:'Denna vecka',exact:true}).click();
      assert.equal(await addWeekly.getAttribute('aria-expanded'),'false');
      await addWeekly.click();
      const title=planner.locator('[name="title"]');
      assert.equal(await title.evaluate(el=>el===document.activeElement),true);
      await title.fill('Utkast för veckan');
      const composerDetails=planner.locator('.admin-form-options > summary');
      assert.ok((await composerDetails.boundingBox()).height>=44);
      const basicSave=planner.getByRole('button',{name:'Spara syssla',exact:true});
      assert.ok((await basicSave.boundingBox()).height>=44);
      const saveContrast=await basicSave.evaluate(el=>{
        const ctx=document.createElement('canvas').getContext('2d');
        const rgb=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3);};
        const lum=values=>values.reduce((sum,value,i)=>sum+[.2126,.7152,.0722][i]*(value<=10?value/3294.6:((value/255+.055)/1.055)**2.4),0);
        const {color,backgroundColor,backgroundImage}=getComputedStyle(el);
        const l=[lum(rgb(color)),lum(rgb(backgroundColor))].sort((a,b)=>a-b);
        return backgroundImage==='none' ? (l[1]+.05)/(l[0]+.05) : 0;
      });
      assert.ok(saveContrast>=4.5,`Save label contrast ${saveContrast}`);
      assert.equal(await planner.locator('[name="detail"]').isVisible(),false);
      assert.equal(await planner.locator('[name="quickAssignee"]').evaluate(el=>el.validity.valueMissing),true);
      if(width===1280&&process.env.ADMIN_QUICK_SCREENSHOTS){
        await page.screenshot({path:process.env.ADMIN_QUICK_SCREENSHOTS+'/Familjeaventyret-admin-desktop.png'});
      }
      await composerDetails.click();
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
      assert.equal(await planner.locator('[data-schedule-summary]').textContent(),'1 dag vald');
      assert.deepEqual(await planner.locator('[data-week-preview] li').allTextContents(),['Sön: Testspelare']);
      await planner.getByRole('button',{name:'Spara syssla'}).click();
      await page.getByText('1 dag har tilldelats en ansvarig.', {exact:true}).waitFor();
      assert.equal(await title.inputValue(),'');
      await page.getByRole('button',{name:'Sysselbanken',exact:true}).click();
      const bank=page.locator('#admin-create-bank-chore');
      const bankTitle=bank.locator('[name="title"]');
      await bankTitle.fill('Spara ett bankutkast');
      await bank.locator('.admin-form-options > summary').click();
      await bank.locator('[name="manualRepublish"]').uncheck();
      await bank.locator('[name="cooldownDays"]').fill('0');
      await bank.getByRole('button',{name:/Lägg i Sysselbanken/}).click();
      await page.getByText('Test: tillfälligt fel',{exact:true}).waitFor();
      await navigate('hem');
      if(width<=760){
        await page.locator('.admin-quick-trigger').click();
        await page.locator('[data-admin-shortcut="panel"]').click();
      }else await page.locator('.admin-nav-item[data-view="admin"]').click();
      await page.getByRole('button',{name:'Sysselbanken',exact:true}).click();
      assert.equal(await bankTitle.inputValue(),'Spara ett bankutkast');
      assert.equal(await bank.locator('[name="cooldownDays"]').inputValue(),'0');
      assert.equal(await bank.locator('[name="cooldownDays"]').isVisible(),true);
      await navigate('hem');
      const homeAll=page.getByRole('link',{name:'Alla uppdrag'});
      await homeAll.focus();
      await page.evaluate(()=>{
        document.querySelector('.home-extras').open=true;
        window.scrollTo({top:document.scrollingElement.scrollHeight,behavior:'instant'});
      });
      assert.ok(await page.evaluate(()=>window.scrollY)>0,'Home was scrolled before navigating');
      await homeAll.press('Enter');
      const questsHeading=page.locator('#view-root h1');
      assert.equal(await questsHeading.evaluate(el=>el===document.activeElement),true,'Home all link focuses the new view heading');
      assert.equal(await page.evaluate(()=>window.scrollY),0,'The new view starts at the top');
      assert.equal(await page.locator('[data-quest-group="open"]').getAttribute('aria-pressed'),'true');
      await navigate('hem');
      const pendingFromHome=page.getByRole('link',{name:/Visa väntande inskick/});
      assert.match(await pendingFromHome.innerText(),/Väntar på godkännande\s*1/);
      assert.equal(await page.locator('.home-schedule').getByText('Skura trappan',{exact:true}).count(),0);
      await pendingFromHome.click();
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
      if(!await difficultyPanel.evaluate(el=>el.open))await difficultySummary.click();
      await page.locator('.quest-difficulty-filters [data-filter="Svår"]').click();
      assert.match(await difficultySummary.innerText(),/Svår/);
      assert.equal(await past.count(),0);
      assert.match(await results.innerText(),/Inga uppdrag matchar/);
      assert.equal(await page.locator('[data-quest-group="pending"] b').innerText(),'0');
      assert.equal(await page.locator('[data-quest-group="returned"] b').innerText(),'0');
      await page.getByRole('button',{name:'Visa alla svårighetsgrader'}).press('Enter');
      assert.equal(await page.locator('#quest-results-title').evaluate(el=>el===document.activeElement),true);
      assert.equal(await past.count(),1);
      assert.equal(await page.locator('[data-quest-group="pending"] b').innerText(),'1');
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
      assert.equal(await results.locator('[data-quest-status="rejected"]').count(),0);
      const bankShortcut=page.locator('[data-quest-workspace="bank"]');
      const mineTab=page.locator('[data-quest-workspace="mine"]');
      assert.ok((await bankShortcut.boundingBox()).height>=44);
      assert.match(await page.locator('.quest-redo-preview').innerText(),/Glöm inte bestickkorgen/);
      const returnedFilter=page.locator('[data-quest-group="returned"]');
      assert.equal(await returnedFilter.isVisible(),true);
      assert.ok(await returnedFilter.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('.quest-toolbar'))&Node.DOCUMENT_POSITION_FOLLOWING)));
      assert.equal(await page.locator('#sysselbanken').count(),0);
      await bankShortcut.press('Enter');
      await page.locator('#sysselbanken').waitFor();
      await assertShape('#sysselbanken',panelRadius);
      assert.equal(await bankShortcut.evaluate(e=>e===document.activeElement),true);
      assert.equal(await bankShortcut.getAttribute('aria-pressed'),'true');
      assert.equal(await results.count(),0);
      await page.evaluate(()=>window.renderGame());
      assert.equal(await bankShortcut.getAttribute('aria-pressed'),'true');
      assert.equal(await bankShortcut.evaluate(e=>e===document.activeElement),true,
        'A background render must not drop keyboard focus from the selected bank tab');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await mineTab.evaluate(e=>e===document.activeElement),true);
      await page.evaluate(()=>window.renderGame());
      assert.equal(await mineTab.evaluate(e=>e===document.activeElement),true,
        'A background render preserves focus on the inactive tab without switching views');
      assert.equal(await bankShortcut.getAttribute('aria-pressed'),'true');
      await page.keyboard.press('Enter');
      assert.equal(await mineTab.evaluate(e=>e===document.activeElement),true);
      assert.equal(await page.locator('[data-quest-group="open"]').getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('#sysselbanken').count(),0);
      await returnedFilter.click();
      assert.equal(await returnedFilter.getAttribute('aria-pressed'),'true');
      assert.equal(await results.locator('[data-quest-status="rejected"]').count(),1);
      assert.match(await results.locator('.quest-revision').innerText(),/Glöm inte bestickkorgen/);
      await page.getByRole('button',{name:/^Skicka in igen: tömma +diskmaskinen · lördag$/i}).click();
      await page.getByText('Sysslan är skickad och väntar på godkännande.',{exact:true}).waitFor();
      assert.equal(await returnedFilter.locator('b').innerText(),'0');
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
      await page.locator(width<=760?'.top-avatar':'.sidebar-player').click();
      const picker=page.locator('.profile-avatar-picker');
      await assertShape('.profile-card',panelRadius);
      assert.equal(await page.locator('[data-profile-storage]').innerText(),'Sysslor, mynt och varelser synkas mellan familjens enheter.');
      assert.equal(await page.locator('#family-settings-card .section-head p').count(),0);

      const awards=page.locator('.profile-awards');
      const awardToggle=awards.locator('summary');
      assert.equal(await awards.locator('.achievement-grid').isVisible(),false);
      assert.ok((await awardToggle.boundingBox()).height>=44);
      await awardToggle.press('Enter');
      assert.equal(await awards.locator('.achievement-grid').isVisible(),true);
      await page.evaluate(()=>window.renderGame());
      assert.equal(await awards.locator('.achievement-grid').isVisible(),true);
      await awardToggle.press('Enter');
      const avatarSummary=picker.locator('summary');
      assert.ok(await avatarSummary.evaluate(summary=>{
        const avatar=summary.closest('.profile-card').querySelector('.profile-big-avatar');
        const label=summary.getBoundingClientRect();
        const image=avatar.getBoundingClientRect();
        return label.height>=44&&label.top-image.bottom<85;
      }));
      assert.ok(await avatarSummary.evaluate(el=>el.closest('.profile-card').querySelector('.xp-label').getBoundingClientRect().top>el.getBoundingClientRect().bottom));
      await avatarSummary.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await avatarSummary.evaluate(el=>el===document.activeElement),true);
      if(width!==320&&process.env.RANKING_SCREENSHOTS){
        await page.evaluate(()=>{
          window.scrollTo(0,0);
          document.getElementById('toast').style.visibility='hidden';
          document.activeElement?.blur();
        });
        await page.screenshot({path:process.env.RANKING_SCREENSHOTS+'/Profil-'+width+'.png',animations:'disabled'});
        await page.locator('#toast').evaluate(el=>el.style.removeProperty('visibility'));
      }
      await picker.getByText('Byt avatar',{exact:true}).click();
      const categories=picker.getByRole('group',{name:'Karaktärskategori'});
      assert.equal(await picker.locator('.profile-avatar-option').count(),24);
      assert.equal(await picker.getByRole('radio').count(),6);
      await categories.getByRole('button',{name:'Djur',exact:true}).click();
      const fox=picker.getByRole('radio',{name:'Räven',exact:true});
      assert.equal(await picker.getByRole('radio').count(),6);
      await fox.check();
      const preview=page.locator('.profile-big-avatar');
      assert.equal(await preview.locator('[data-player-avatar]').getAttribute('data-player-avatar'),'fox');
      assert.equal(await preview.getAttribute('data-avatar-preview'),'');
      assert.equal(await page.locator('.top-avatar [data-player-avatar]').getAttribute('data-player-avatar'),'explorer');
      await fox.focus();
      await page.evaluate(()=>window.renderGame());
      assert.equal(await categories.getByRole('button',{name:'Djur',exact:true}).getAttribute('aria-pressed'),'true');
      assert.equal(await fox.isChecked(),true);
      assert.equal(await fox.evaluate(el=>el===document.activeElement),true);
      assert.equal(await preview.getAttribute('data-avatar-preview'),'');
      await picker.getByText('Byt avatar',{exact:true}).click();
      await page.waitForFunction(()=>!document.querySelector('.profile-big-avatar').hasAttribute('data-avatar-preview'));
      assert.equal(await preview.locator('[data-player-avatar]').getAttribute('data-player-avatar'),'explorer');
      await picker.getByText('Byt avatar',{exact:true}).click();
      await categories.getByRole('button',{name:'Djur',exact:true}).click();
      await fox.check();
      const saveAvatar=picker.getByRole('button',{name:'Spara avatar',exact:true});
      await saveAvatar.press('Enter');
      await picker.getByText('Sparar…',{exact:true}).waitFor();
      await page.evaluate(()=>window.renderGame());
      try{
        assert.equal(await picker.locator('[data-avatar-result]').textContent(),'Sparar…');
        assert.equal(await picker.locator('[data-avatar-result]').evaluate(el=>el===document.activeElement),true);
        if(width===320){
          await page.keyboard.press('Shift+Tab');
          assert.equal(await avatarSummary.evaluate(el=>el===document.activeElement),true);
        }
        assert.equal(await saveAvatar.isDisabled(),true);
        assert.equal(await fox.isDisabled(),true);
        assert.equal(await fox.isChecked(),true);
      }finally{releaseAvatarFailure();}
      const avatarError=picker.getByText('Avatarvalet kunde inte sparas. Försök igen.',{exact:true});
      await avatarError.waitFor();
      const expectedAvatarFocus=width===320?avatarSummary:saveAvatar;
      assert.equal(await expectedAvatarFocus.evaluate(el=>el===document.activeElement),true);
      await page.evaluate(()=>window.renderGame());
      assert.equal(await avatarError.isVisible(),true);
      assert.equal(await preview.locator('[data-player-avatar]').getAttribute('data-player-avatar'),'fox');
      assert.equal(await preview.getAttribute('data-avatar-preview'),'');
      assert.equal(await page.locator('.top-avatar [data-player-avatar]').getAttribute('data-player-avatar'),'explorer');
      assert.equal(await fox.isChecked(),true);
      await saveAvatar.press('Enter');
      await picker.getByText('Sparad.',{exact:true}).waitFor();
      assert.equal(await saveAvatar.evaluate(el=>el===document.activeElement),true);
      assert.equal(await preview.getAttribute('data-avatar-preview'),null);
      await avatarSummary.press('Enter');
      await page.waitForFunction(()=>document.querySelector('[data-avatar-result]').textContent==='');
      await avatarSummary.press('Enter');
      assert.equal(await picker.locator('[data-avatar-result]').textContent(),'');
      assert.equal(await page.locator('.profile-big-avatar [data-player-avatar]').getAttribute('data-player-avatar'),'fox');
      await page.reload();
      await page.locator('body.supabase-active').waitFor();
      await page.locator(width<=760?'.top-avatar':'.sidebar-player').click();
      assert.equal(await page.locator('.profile-big-avatar [data-player-avatar]').getAttribute('data-player-avatar'),'fox');
      await page.clock.setFixedTime(new Date(time));
      await navigate('ranking');
      for(const period of ['Dag','Vecka','Säsong']){
        await page.getByRole('button',{name:period,exact:true}).click();
        const myRank=page.locator('.ranking-row').filter({hasText:'Testadmin'});
        assert.equal(await myRank.locator('.rank-avatar [data-player-avatar]').getAttribute('data-player-avatar'),'fox');
        assert.equal(await page.locator('.podium-person').count(),0);
      }
      // The demo should preview the live one-tap completion without writing to the family.
      if(width<=760){
        await page.locator('.admin-quick-trigger').click();
        await page.locator('[data-admin-shortcut="panel"]').click();
      }else await page.locator('.admin-nav-item[data-view="admin"]').click();
      await page.locator('[data-admin-group="more"]').click();
      await page.locator('[data-admin-section="tools"]').click();
      await page.locator('[data-demo-start]').click();
      await page.locator('body.demo-mode').waitFor();
      // A reload restores the mock's original pending curse on mobile.
      // Keep that fixture intact; isolate this check in the demo copy.
      await page.evaluate(()=>{
        if(window.gameState===window.demoSandbox.snapshot)throw Error('Demo must hold a separate state');
        window.gameState.curses=[];
        window.renderGame();
      });
      const submissionsBeforeDemo=rpc.filter(name=>name==='submit_chore').length;
      await navigate('uppdrag');
      await page.locator('[data-quest-workspace="bank"]').click();
      const offer=page.locator('.demo-chore-bank [data-demo-bank-reserve]').first();
      const offerId=await offer.getAttribute('data-demo-bank-reserve');
      const slots=page.locator('.demo-chore-bank [data-demo-bank-reserve]').and(page.locator(`[data-demo-bank-reserve="${offerId}"]`));
      await slots.filter({hasText:'Testadmin'}).click();
      // The fixture uses either a one-person demo listing or an existing shared listing.
      while(await slots.filter({hasText:/^Anslut:/}).count() &&
        !await page.evaluate(()=>window.gameState.customQuests.some(q=>String(q.id).startsWith('demo-bank-task-')))){
        await slots.filter({hasText:/^Anslut:/}).first().click();
      }
      await page.locator('[data-quest-workspace="mine"]').click();
      await page.locator('[data-quest-group="open"]').click();
      const demoQuest=page.locator('[data-quest^="demo-bank-task-"]').first();
      const demoId=await demoQuest.getAttribute('data-quest');
      assert.match(await demoQuest.getAttribute('aria-label'),/^Markera som klar:/);
      await demoQuest.click();
      assert.equal(await page.evaluate(id=>window.gameState.questSubmissions.find(row=>row.questId===id)?.status,demoId),
        'pending_approval','The labeled demo action must submit the chore on the first tap');
      await page.locator('[data-quest-group="pending"]').click();
      const submittedDemoRow=page.locator(`[data-quest="${demoId}"]`).locator('..');
      assert.equal(await submittedDemoRow.getAttribute('data-quest-status'),'pending');
      assert.match(await submittedDemoRow.innerText(),/Inskickad/);
      assert.equal(rpc.filter(name=>name==='submit_chore').length,submissionsBeforeDemo);
      await page.locator('[data-demo-exit]').click();
      await page.locator('body:not(.demo-mode)').waitFor();
      assert.equal(await page.evaluate(id=>window.gameState.questSubmissions.some(row=>row.questId===id),demoId),false);

      assert.equal(rpc.filter(name=>name==='set_my_player_avatar').length,2);
      assert.deepEqual(errors,[]);
      assert.ok(rpc.every(name => ['expire_chore_bank_rounds','admin_list_family_creatures','list_unseen_weekly_chests','submit_chore','admin_create_chore_bank_listing','add_current_weekly_chores','add_assigned_weekly_chores','decide_quest_submission','decide_creature_ability_request','set_my_player_avatar','open_creature_chest'].includes(name)),rpc.join(', '));
      await page.close();
    }
    console.log(process.env.SOFT_CARDS_ONLY
    ? 'Passed: soft-card and keyboard-focus checks at 320, 390 and 1280px.'
    : 'Passed: usability flows at 320, 390 and 1280px.');
  } finally { await browser?.close(); server.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
