const initialState={xp:720,xpNext:1000,tokens:125,streak:5,completed:[],started:[],chestsOpened:0,creatures:[],achievements:3};
window.choreDifficultyRewards=Object.freeze({Lätt:Object.freeze({xp:30,tokens:15}),Mellan:Object.freeze({xp:50,tokens:30}),Svår:Object.freeze({xp:70,tokens:50})});
document.addEventListener('change',event=>{const difficulty=event.target.closest('select[name="difficulty"]');const form=difficulty?.closest('form');if(!form||!['admin-create-quest','admin-next-week-quest','admin-create-bank-chore'].includes(form.id))return;const reward=window.choreDifficultyRewards[difficulty.value];if(!reward)return;form.elements.xp.value=reward.xp;form.elements.tokens.value=reward.tokens});
const quests=[{id:1,title:'Duka av efter middagen',detail:'Kök · cirka 10 min',icon:'dish',color:'green',xp:20,tokens:5,difficulty:'Lätt'},{id:2,title:'Vattna alla blommor',detail:'Trädgård · cirka 15 min',icon:'flower',color:'yellow',xp:25,tokens:6,difficulty:'Mellan'},{id:3,title:'Sortera återvinningen',detail:'Hemma · cirka 10 min',icon:'recycle',color:'blue',xp:15,tokens:4,difficulty:'Lätt'},{id:4,title:'Bädda sängen',detail:'Sovrum · cirka 5 min',icon:'bed',color:'purple',xp:10,tokens:3,difficulty:'Lätt'},{id:5,title:'Hjälp till med middagen',detail:'Kök · cirka 20 min',icon:'carrot',color:'green',xp:35,tokens:8,difficulty:'Mellan'}];
const defaultState=()=>JSON.parse(JSON.stringify(initialState));let state;try{state=JSON.parse(localStorage.getItem('familjeaventyr-state'))||defaultState()}catch{state=defaultState()}const legacyShards=Number(state.shards)||0;state.tokens=(Number(state.tokens)||0)+legacyShards;state.shards=0;if(legacyShards>0){try{localStorage.setItem('familjeaventyr-state',JSON.stringify(state))}catch{}}state.curses=Array.isArray(state.curses)?state.curses:[];state.curses.forEach(c=>{if(c.status==='pending'){c.submittedAt=c.submittedAt||Date.now();c.submittedBy=c.submittedBy||'Alex'}});state.curseHistory=Array.isArray(state.curseHistory)?state.curseHistory:[];state.customQuests=Array.isArray(state.customQuests)?state.customQuests:[];state.questSubmissions=Array.isArray(state.questSubmissions)?state.questSubmissions:[];state.awardedSubmissionIds=Array.isArray(state.awardedSubmissionIds)?state.awardedSubmissionIds:[];state.approvedQuestCount=Number(state.approvedQuestCount)||state.completed.length;state.lastStreakDate=state.lastStreakDate||'';state.notifications=Array.isArray(state.notifications)?state.notifications:[];const starterCreatureNames=new Set(['lumo','mossa','stella']);const previousCreatureCount=Array.isArray(state.creatures)?state.creatures.length:0;state.creatures=(Array.isArray(state.creatures)?state.creatures:[]).filter(c=>!starterCreatureNames.has(String(c.id||'').toLowerCase())&&!starterCreatureNames.has(String(c.name||'').toLowerCase()));const removedStarterCreatures=state.creatures.length!==previousCreatureCount;state.role='player';state.creatures.forEach(c=>{if(c.ready===false&&!c.cooldownUntil&&!c.isCursed)c.ready=true});window.gameState=state;if(removedStarterCreatures){try{localStorage.setItem('familjeaventyr-state',JSON.stringify(state))}catch{}}let currentView='hem',questFilter='Alla',questStatusFilter='open',currentRankingPeriod='season';function save(){if(window.demoSandbox?.active){state.tokens=Number.MAX_SAFE_INTEGER;window.demoSandbox.workingState=state;window.gameState=state;return}window.gameState=state;localStorage.setItem('familjeaventyr-state',JSON.stringify(state))}function beginLocalDemo(){const copy=JSON.parse(JSON.stringify(window.gameState||state));copy.role='admin';copy.tokens=Number.MAX_SAFE_INTEGER;copy.demoBankItems=JSON.parse(JSON.stringify(window.demoSandbox?.bankItems||[]));copy.demoWeeklyChores=JSON.parse(JSON.stringify(window.demoSandbox?.weeklyChores||[]));state=copy;window.gameState=state;render()}function restoreLocalDemo(snapshot){state=snapshot;window.gameState=state;render()}function demoCoinText(){return window.demoSandbox?.active?'∞':state.tokens}function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}function toast(msg){const t=document.getElementById('toast');t.textContent=msg;t.classList.add('show');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>t.classList.remove('show'),2600)}function xpPercent(){return Math.min(100,Math.round(state.xp/state.xpNext*100))}function allQuests(){return window.remoteFamily?.familyId?[...state.customQuests]:[...quests,...state.customQuests]}function latestQuestSubmission(id){return state.questSubmissions.filter(s=>String(s.questId)===String(id)&&(!window.remoteFamily?.familyId||s.userId===window.remoteFamily.member?.user_id)).sort((a,b)=>b.submittedAt-a.submittedAt)[0]}
// Keep the deadline and grace rules consistent wherever a chore is shown.
function questDeadlineState(quest, now=Date.now()) {
 const deadline=Date.parse(quest?.deadlineAt);
 const remote=window.remoteFamily;
 const graceEffects=remote?.familyId&&!window.demoSandbox?.active
  ? (remote.creatureEffects||[]).filter(effect=>effect.effect_key==='deadline_grace'
    && String(effect.payload?.chore_id)===String(quest?.id) && Number(effect.uses_remaining)>0
    && (!effect.expires_at||Date.parse(effect.expires_at)>now))
  : [];
 const past=Number.isFinite(deadline)&&deadline<now;
 const cutoff=Date.parse(quest?.weekClosesAt);
 const weekClosed=Number.isFinite(cutoff)&&now>=cutoff;
 return {deadline,cutoff,weekClosed,expired:weekClosed||(past&&!graceEffects.length),grace:!weekClosed&&past&&graceEffects.length>0,graceEffects};
}
let questDeadlineTimer,lastRenderedDay,nextDateSensitiveRender=Infinity;
const dateSensitiveViews = new Set(['hem','uppdrag','ranking','varelser']);
function refreshDateSensitiveView(){
 const now=Date.now();
 if(dateSensitiveViews.has(currentView)&&(now>=nextDateSensitiveRender||lastRenderedDay!==window.familyCalendar.dayKey(now))) render();
}
window.addEventListener('focus',refreshDateSensitiveView);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDateSensitiveView()});
function scheduleQuestDeadlineRender() {
 clearTimeout(questDeadlineTimer);
 if(!dateSensitiveViews.has(currentView)) return;
 const now=Date.now();
 lastRenderedDay=window.familyCalendar.dayKey(now);
 let next=window.familyCalendar.nextDayStart(now);
 // The family challenge can close even when this player has nothing left to submit.
 const familyCutoff=currentView==='uppdrag'&&!window.demoSandbox?.active&&window.remoteFamily?.familyId
   ? Date.parse(window.remoteFamily.plan?.auto_close_due_at) : NaN;
 if(familyCutoff>now) next=Math.min(next,familyCutoff);
 for(const quest of currentView==='ranking'?[]:allQuests()){
  const status=latestQuestSubmission(quest.id)?.status;
  if(state.completed.includes(quest.id)||status==='pending_approval'||status==='approved') continue;
  const {deadline,cutoff,graceEffects}=questDeadlineState(quest,now);
  if(deadline>=now) next=Math.min(next,deadline+1);
  if(cutoff>now) next=Math.min(next,cutoff);
  for(const effect of graceEffects){
   const expiry=Date.parse(effect.expires_at);
   if(expiry>now) next=Math.min(next,expiry);
  }
 }
 nextDateSensitiveRender=next;
 if(Number.isFinite(next)) questDeadlineTimer=setTimeout(render,Math.max(1,Math.min(next-now,2147483647)));
}
function homeQuestBadge(status){
 const waiting=status==='waiting';
 return `<span class="home-quest-badge home-quest-badge--${status}"><img width="24" height="24" src="assets/quest-icons/${waiting?'vantar':'godkand'}.svg" alt=""><span class="home-quest-badge-detail">${waiting?'Väntar på godkännande':'Godkänd'}</span></span>`;
}
function questRevisionNotice(submission, {canAct, expired, blocked, scheduledFuture, weekday}){
 const reason=String(submission?.reason||'').trim();
 const next=expired?'Tiden för att skicka in igen har gått ut.'
  :scheduledFuture?`Du kan skicka in igen på ${weekday}.`
  :blocked?'Du kan skicka in igen när förbannelsen är löst.'
  :canAct?'Skicka in igen när du gjort ändringen.':'';
 return `<div class="quest-revision"><strong>Skickad tillbaka</strong>${reason?`<span>${esc(reason)}</span>`:''}${next?`<small>${esc(next)}</small>`:''}</div>`;
}
function questSubmitIndicatorMarkup(){return '<svg class="quest-submit-indicator" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>'}
function questRow(q,variant){const compact=variant==='home';const submission=latestQuestSubmission(q.id),done=state.completed.includes(q.id)||submission?.status==='approved',started=state.started.some(id=>String(id)===String(q.id)),blocked=window.curseBlocksQuests(state),pending=submission?.status==='pending_approval',timing=questDeadlineState(q),expired=!done&&!pending&&timing.expired,rejected=submission?.status==='rejected',today=questDayKey(),scheduledFuture=Boolean(q.scheduledFor&&q.scheduledFor>today),weekday=q.scheduledFor?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',weekday:'long'}).format(new Date(`${q.scheduledFor}T12:00:00Z`)):'';const label=done?'Godkänd ✓':pending?'Väntar på godkännande':expired?'Förfallen':blocked?'Låst · Vänta':scheduledFuture?`Planerad ${weekday}`:rejected?'Skicka in igen':window.remoteFamily?.familyId?'Markera som klar':started?'Markera som klar':'Påbörja',statusText=done?'Godkänd':pending?'Väntar på godkännande':expired?'Tiden för inlämning har gått ut':timing.grace?'Extra tid för inlämning':scheduledFuture?`Tillgänglig ${weekday}`:blocked?'Låst av aktiv förbannelse':rejected?'Skickad tillbaka':started?'Påbörjad':'Inte påbörjad';const canAct=!done&&!pending&&!expired&&!blocked&&!scheduledFuture;const sending=canAct&&!window.demoSandbox?.active&&window.remoteFamily?.isQuestSubmitPending?.(q.id);const failure=canAct&&!sending&&!window.demoSandbox?.active&&window.remoteFamily?.questSubmitFailure?.(q.id);const actionLabel=sending?'Skickar…':failure?'Försök igen':label;const retry=Boolean(failure||rejected);const actionPath=retry?'M4 10a8 8 0 1 1 1 7M4 4v6h6':label==='Påbörja'?'m9 5 11 7-11 7Z':'m5.25 12.75 4.35 4.35 9.15-10';const primary=compact&&q.homeNext;return `<div class="quest-row ${compact?'quest-row-compact':''} ${scheduledFuture?'is-scheduled':''}" data-quest-status="${done?'approved':pending?'pending':expired?'expired':scheduledFuture?'planned':blocked?'locked':rejected?'rejected':started?'started':'ready'}"><div class="quest-icon ${q.color}">${choreIcon(q.icon,q.title)}</div><div class="quest-info">${compact&&q.homeNext?'<span class="home-next-tag">Nästa syssla</span>':''}<b>${esc(q.title)}</b>${compact?(q.detail?`<span>${esc(q.detail)}</span>`: ''):`<span>${[q.detail,q.difficulty].filter(Boolean).map(esc).join(' · ')}</span>`}${compact&&q.homeScheduleInfo?`<small class="home-schedule-meta">${esc(q.homeScheduleInfo)}</small>`:''}${!compact&&q.dueLabel?`<small class="quest-due-label">${esc(q.dueLabel)}</small>`:''}${q.scheduledFor&&!(q.scheduledFor===today&&(compact||q.dueLabel?.startsWith('Senast idag')))?`<small class="quest-status schedule-hint">${scheduledFuture?'Planerad':'Schemalagd'}: ${weekday}, ${new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',day:'numeric',month:'short'}).format(new Date(`${q.scheduledFor}T12:00:00Z`))}</small>`:''}${!done&&!pending&&!rejected&&!scheduledFuture&&(expired||(timing.grace&&!(compact&&q.homeScheduleInfo))||blocked||started)?`<small class="quest-status">${statusText}</small>`:''}${pending&&!compact?`<small class="quest-status pending-status">${esc(submittedQuestLabel(submission?.submittedAt))}</small>`:''}${rejected&&!done?questRevisionNotice(submission,{canAct,expired,blocked,scheduledFuture,weekday}):''}</div><div class="quest-reward${pending?' quest-reward-pending':''}">${pending?'Efter godkännande: ':''}<b>${pending?'':'+'}${done?(submission?.xp??q.xp):q.xp} XP</b> · ${done?(submission?.tokens??q.tokens):q.tokens} mynt</div>${compact&&(done||pending)?homeQuestBadge(done?'approved':'waiting'):''}${!compact||canAct?`<button type="button" class="quest-action ${done?'done':''}" data-quest="${q.id}" ${primary?'data-quest-primary':''} ${canAct&&!sending?'':'disabled'} ${sending?'aria-busy="true"':''} ${compact||canAct?`aria-label="${esc(`${actionLabel}: ${q.title}`)}"`:''} ${compact?`title="${esc(actionLabel)}"`:''}>${primary?`${sending?questSubmitIndicatorMarkup():''}<span>${actionLabel}</span>`:compact&&sending?questSubmitIndicatorMarkup():compact&&!retry&&label==='Markera som klar'?'<img width="24" height="24" src="assets/quest-icons/markera-klar.svg" alt="">':compact?`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${label==='Markera som klar'?2.9:2.25}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${retry?'data-quest-retry-icon':''}><path d="${actionPath}"/></svg>`:actionLabel}</button>`:''}${failure?`<p class="quest-submit-failure" role="status">${esc(failure)}</p>`:''}</div>`}function submitQuest(id){if(window.curseBlocksQuests(state)){toast('Slutför först alla förbannelseuppgifter! ☠');return}const q=allQuests().find(item=>String(item.id)===String(id));if(!q||state.completed.includes(q.id))return;const latest=latestQuestSubmission(q.id);if(latest?.status==='pending_approval')return;const now=Date.now();state.questSubmissions.push({id:`submission-${now}-${Math.random().toString(36).slice(2,6)}`,questId:q.id,questTitle:q.title,submittedBy:window.demoSandbox?.active?(window.remoteFamily?.member?.display_name||'Admin'):'Alex',userId:window.demoSandbox?.active?window.remoteFamily?.member?.user_id:undefined,submittedAt:now,status:'pending_approval',xp:q.xp,tokens:q.tokens});state.started=state.started.filter(x=>Number(x)!==Number(q.id));save();render();toast('Sysslan är skickad och väntar på godkännande.')}
function demoStreakProgress(){
 return window.familyCalendar.streakFromDates(state.questSubmissions
   .filter(entry=>entry.kind!=='curse'&&entry.status==='approved').map(entry=>entry.submittedAt));
}
function currentStreakView(){
 const remote=window.remoteFamily;
 if(remote?.familyId&&!window.demoSandbox?.active){
   return remote.streakInputs ? window.familyCalendar.streakPresentation(remote.streakInputs)
     : {count:state.streak,note:''};
 }
 const weekly=state.questSubmissions.filter(entry=>entry.kind!=='curse');
 const {count,last}=demoStreakProgress();
 if(!weekly.length) return {count:state.streak,note:''};
 return window.familyCalendar.streakPresentation({
   count,last,approved:weekly.filter(entry=>entry.status==='approved').map(entry=>entry.submittedAt),
   pending:weekly.filter(entry=>entry.status==='pending_approval').map(entry=>entry.submittedAt)
 });
}
let streakMidnightTimer;
function renderStreakIndicator(){
 // The header and profile can stay open outside the date-sensitive chore views.
 clearTimeout(streakMidnightTimer);
 if(!document.hidden){
   const now=Date.now();
   const midnight=window.familyCalendar.nextDayStart(now);
   if(midnight>now) streakMidnightTimer=setTimeout(renderStreakIndicator,midnight-now);
 }
 const {count,note}=currentStreakView();
 const label=count+' '+(count===1?'dags':'dagars')+' svit'+(note?' · '+note:'');
 const pill=document.querySelector('.streak-pill');
 pill?.setAttribute('aria-label',label);
 pill?.setAttribute('title',label);
 if(pill) pill.dataset.streakNote=note?'true':'false';
 document.getElementById('streak-value').textContent=count;
 const profileCount=document.querySelector('[data-profile-streak-count]');
 if(profileCount) profileCount.textContent=count;
 const profileNote=document.querySelector('[data-profile-streak-note]');
 if(profileNote){ profileNote.textContent=note; profileNote.hidden=!note; }
}
function decideQuestSubmission(id,approver,decision,reason=''){if(state.role!=='admin'){toast('Endast administratörer får fatta beslut.');return}const submission=state.questSubmissions.find(s=>s.id===id&&s.status==='pending_approval');if(!submission)return;if(!String(approver||'').trim()){toast('Välj en administratör som beslutsfattare.');return}submission.status=decision;submission.approver=approver;submission.decidedAt=Date.now();submission.reason=decision==='rejected'?String(reason).trim():'';if(decision==='approved'&&!state.awardedSubmissionIds.includes(submission.id)){state.xp+=submission.xp;state.tokens+=submission.tokens;state.awardedSubmissionIds.push(submission.id);state.completed.push(submission.questId);state.approvedQuestCount+=1;const run=demoStreakProgress();state.streak=run.count;state.lastStreakDate=run.last;state.bestDemoStreak=Math.max(state.bestDemoStreak||0,run.best);if([1,10,50].includes(state.approvedQuestCount))state.achievements+=1;const companion=state.creatures.find(c=>!c.isCursed);if(companion)companion.creatureXp=(companion.creatureXp||0)+10}state.notifications.push({message:decision==='approved'?`${submission.questTitle} godkändes av ${approver}.`:`${submission.questTitle} nekades${submission.reason?': '+submission.reason:''}`,createdAt:Date.now()});save();render();toast(decision==='approved'?'Uppgiften godkändes · belöningar utdelade!':'Uppgiften nekades. Spelaren kan försöka igen.')}
function submitCurseForApproval(id){const curse=state.curses.find(c=>c.id===id&&c.status==='active');if(!curse)return;curse.status='pending';curse.submittedBy='Alex';curse.submittedAt=Date.now();curse.reason='';save();render();toast('Förbannelseuppgiften väntar på en vuxens klartecken.')}
function decideCurse(id,approver,decision,reason=''){if(state.role!=='admin'){toast('Endast administratörer får fatta beslut.');return}const curse=state.curses.find(c=>c.id===id&&c.status==='pending');if(!curse)return;if(!String(approver||'').trim()){toast('Välj en administratör som beslutsfattare.');return}curse.approver=approver;curse.decidedAt=Date.now();curse.reason=String(reason).trim();if(decision==='approved'){curse.status='defeated';curse.completedAt=Date.now();state.creatures=state.creatures.filter(creature=>creature.id!==curse.id);state.curseHistory.push({name:curse.name,task:curse.task,completedAt:curse.completedAt,approvedBy:approver});state.notifications.push({message:'Förbannelsen godkändes av '+approver+'.',createdAt:Date.now()})}else{curse.status='active';state.notifications.push({message:`Förbannelseuppgiften ${curse.name} nekades${curse.reason?': '+curse.reason:''}. Du kan försöka igen.`,createdAt:Date.now()})}save();render();toast(decision==='approved'?'Förbannelsen är besegrad · inga belöningar utdelade.':'Förbannelseuppgiften nekades. Den måste skickas in igen.')}function homeCompanionMarkup(){const c=state.creatures[0];if(!c)return `<div class="companion-showcase companion-empty"><div class="companion-portrait">${uiIcon('sparkle')}</div><div class="companion-details"><b>Ingen följeslagare ännu</b><span>Hitta en ny vän i en av kistorna.</span></div><a class="link-button" href="#varelser" data-view="varelser">Till varelserna →</a></div>`;const d=creatureDefinition(c.name),id=esc(c.id),power=creaturePowerUi(c),status=c.isCursed?'Förbannelse aktiv':power.status,action=c.isCursed?`<a class="curse-creature-action home-curse-action" href="#uppdrag" data-view="uppdrag">Visa uppgift</a>`:`<button type="button" class="ability-button home-ability-button ${power.className}" data-ability="${id}" data-power-button="${id}" ${power.disabled?'disabled':''}>${power.button}</button>`;return `<div class="companion-showcase"><div class="companion-portrait" style="background:${c.background||d?.palette?.[0]||'#e8f3dc'}">${mascot(d?.icon||'fox',58,d?.palette)}</div><div class="companion-details"><b>${esc(c.name)}</b><span class="rarity">${esc(c.rarity||'VANLIG')} · NIVÅ ${c.level||1}</span><span>${esc(c.ability||'En ny vän')}</span><small class="creature-power-status ${c.isCursed?'is-locked':power.className}" data-power-status="${id}">${status}</small></div>${action}</div>`}function upcomingChores(today=questDayKey()){
 const remote=window.remoteFamily,live=remote?.familyId&&!window.demoSandbox?.active;
 const upcoming=new Map();
 const {dayNumber,keyOfDay,mondayOf}=window.familyCalendar;
 const sunday=keyOfDay(mondayOf(dayNumber(today+'T12:00:00Z'))+6);
 const isUpcoming=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&day>today&&day<=sunday;
 const available=q=>{
  const status=latestQuestSubmission(q.id)?.status;
  return status!=='pending_approval'&&status!=='approved'&&!state.completed.includes(q.id);
 };
 const add=q=>{
  if(isUpcoming(q.scheduledFor)&&available(q)&&!questDeadlineState(q).expired){
   upcoming.set(`chore:${q.id}`,{q,day:q.scheduledFor,deadline:Date.parse(q.deadlineAt)||Infinity});
  }
 };
 const own=allQuests();
 own.forEach(add);
 if(live){
  for(const item of remote.choreBankItems||[]){
   if(!isUpcoming(item.scheduled_for)||!item.is_active||item.round_closed_at||!item.active_cycle_id) continue;
   if((remote.allChores||[]).some(chore=>chore.bank_round_id===item.active_cycle_id)) continue;
   const held=(remote.choreBankReservations||[]).filter(row=>row.item_id===item.id&&row.cycle_id===item.active_cycle_id);
   if(!held.some(row=>row.user_id===remote.member?.user_id)) continue;
   upcoming.set(`reservation:${item.active_cycle_id}`,{title:item.title,day:item.scheduled_for,deadline:Infinity,
    itemId:item.id,difficulty:item.difficulty||'Lätt',reservation:true,
    info:`Reserverad · ${new Set(held.map(row=>row.user_id)).size} av ${Math.max(1,Number(item.required_people)||1)} platser tagna`});
  }
 }
 return [...upcoming.values()].sort((a,b)=>a.day.localeCompare(b.day)||a.deadline-b.deadline);
}
function pendingOutsideCurrentTasks(known){
 const remote=window.remoteFamily;
 if(!remote?.familyId||!remote.member?.user_id||window.demoSandbox?.active) return [];
 const ids=new Set(known);
 const results=[];
 for(const item of state.questSubmissions){
  const id=String(item.questId);
  if(ids.has(id)||item.userId!==remote.member.user_id||item.kind!=='weekly'||item.status!=='pending_approval') continue;
  if(latestQuestSubmission(id)?.id!==item.id) continue;
  ids.add(id);
  results.push(item);
 }
 return results.sort((a,b)=>b.submittedAt-a.submittedAt);
}
function submittedQuestLabel(time){
 return Number.isFinite(time)?`Inskickad ${questDateTimeLabel.format(time)}`:'Inskickad för godkännande';
}
function createChoreShortcut(){
 if(state.role!=='admin'||!window.remoteFamily?.familyId||window.demoSandbox?.active)return '';
 const next=window.remoteFamily.plan?.status!=='open';
 if(next&&window.remoteFamily.nextPlan?.status!=='open')return '';
 return `<button class="new-task" type="button" data-new-task="${next?'next':'create'}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20"><path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>${next?'Planera nästa vecka':'Ny syssla'}</button>`;
}
function homeSchedule(){
 const calendar=window.familyCalendar,today=calendar.dayKey(),now=Date.now();
 const remote=window.remoteFamily,live=remote?.familyId&&!window.demoSandbox?.active;
 const own=allQuests(),groups={today:[],next:upcomingChores(today)};
 let pendingCount=0;
 const seen=new Set();
 const dateText=date=>new Intl.DateTimeFormat('sv-SE',{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
 const timeText=time=>new Intl.DateTimeFormat('sv-SE',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Stockholm'}).format(time);
 const blocked=window.curseBlocksQuests(state);
 for(const q of own){
  const submission=latestQuestSubmission(q.id);
  if(state.completed.includes(q.id)||submission?.status==='approved') continue;
  seen.add(String(q.id));
  if(submission?.status==='pending_approval'){pendingCount++;continue;}
  const timing=questDeadlineState(q,now);
  const {expired:late,grace}=timing;
  const deadline=actionableQuestDue(q,now,timing);
  const day=q.scheduledFor||'';
  const deadlineDay=Number.isFinite(deadline)?calendar.dayKey(deadline):'';
  const entry={q,day,deadline:Number.isFinite(deadline)?deadline:Infinity,
   info:grace?`Extra tid för inlämning${Number.isFinite(deadline)?' · '+displayQuestDue(deadline,today):''}`:deadlineDay===today?`Sista tid kl. ${timeText(deadline)}`:day&&day<today?'Planerad tidigare':Number.isFinite(timing.deadline)&&deadlineDay>today?`Sista dag: ${dateText(deadlineDay)}`:''};
  if(!late&&day<=today) groups.today.push(entry);
 }
 if(live){
  pendingCount+=pendingOutsideCurrentTasks(seen).length;
  for(const item of remote.choreBankItems||[]){
   const day=item.scheduled_for||'';
   if(!item.is_active||item.round_closed_at||!item.active_cycle_id||(day&&day!==today)) continue;
   const held=(remote.choreBankReservations||[]).filter(row=>row.item_id===item.id&&row.cycle_id===item.active_cycle_id);
   if(!held.some(row=>row.user_id===remote.member?.user_id)) continue;
   groups.today.push({title:item.title,day,reservation:true,itemId:item.id,
    deadline:Infinity,endOfDay:day===today,
    info:`Reserverad · ${held.length} av ${Math.max(1,Number(item.required_people)||1)} platser tagna`});
  }
 }
 const priority=entry=>entry.endOfDay?1:Number.isFinite(entry.deadline)?(calendar.dayKey(entry.deadline)<=today?0:2):3;
 groups.today.sort((a,b)=>priority(a)-priority(b)||a.deadline-b.deadline||Number(Boolean(a.reservation))-Number(Boolean(b.reservation)));
 const row=(entry,highlight=false)=>{
  const rawQuest=entry.q;
  const title=rawQuest?.title||entry.title;
  const info=entry.info;
  const regular=rawQuest&&!entry.reservation;
  return `<li class="quest-path-step ${highlight?'is-next':''} ${blocked?'is-locked':''}">${regular
   ? questRow({...rawQuest,homeScheduleInfo:info,homeNext:highlight},'home')
   : `<div class="home-schedule-summary"><div><b>${esc(title)}</b>${info?`<small>${esc(info)}</small>`:''}</div>${entry.reservation?`<a href="#uppdrag" data-view="uppdrag" data-home-bank data-home-bank-item="${esc(entry.itemId)}" class="home-bank-link" aria-label="Visa reservation för ${esc(title)}">Visa bokning <span aria-hidden="true">→</span></a>`:''}</div>`}</li>`;
 };
 // Prefer an assigned chore, but surface the booking when there is no chore to do.
 const highlight=blocked?undefined:(groups.today.find(entry=>entry.q&&!entry.reservation)||groups.today.find(entry=>entry.reservation));
 const list=items=>`<ol class="quest-path">${items.map(entry=>row(entry,entry===highlight)).join('')}</ol>`;
 const extra=blocked?[]:groups.today.filter(entry=>entry!==highlight);
 const extraChores=extra.filter(entry=>!entry.reservation).length;
 const bookings=extra.length-extraChores;
 const extraLabel=[extraChores?`${extraChores} till idag`:'',bookings?`${bookings} ${bookings===1?'bokning':'bokningar'}`:''].filter(Boolean).join(' · ');
 const empty=blocked?'Dina andra sysslor är låsta.':pendingCount?'Inget mer att göra idag.':'Klart för idag';
 const showBank=questWorkspaceAvailable()&&!blocked;
 const statusLinks=[
  ...(groups.next.length?[`<a href="#uppdrag" data-view="uppdrag" data-home-planned><span>Planerade</span><b>${groups.next.length}</b><span aria-hidden="true">›</span></a>`]:[]),
  ...(pendingCount?[`<a href="#uppdrag" data-view="uppdrag" data-home-pending aria-label="Visa väntande inskick (${pendingCount})"><span>Väntar på godkännande</span><b>${pendingCount}</b><span aria-hidden="true">›</span></a>`]:[])
 ];
 return `<section class="journey-section home-schedule" aria-labelledby="journey-title">
  <header class="journey-heading"><h2 id="journey-title">Dina sysslor</h2><a class="home-view-all" href="#uppdrag" data-view="uppdrag" data-home-all>Alla uppdrag <span aria-hidden="true">›</span></a></header>
  <div class="home-schedule-group">${highlight?list([highlight]):`<div class="home-next-empty"><p class="home-schedule-empty">${empty}</p>${showBank?`<a href="#uppdrag" data-view="uppdrag" data-home-bank>Se Sysselbanken <span aria-hidden="true">›</span></a>`:''}</div>`}
  ${extra.length?`<details class="home-today-more" data-player-disclosure="home-today-more"><summary><span>${extraLabel}<small class="upcoming-names" aria-hidden="true">${extra.slice(0,2).map(item=>esc(item.q?.title||item.title)).join(' · ')}</small></span></summary>${list(extra)}</details>`:''}</div>
  ${statusLinks.length?`<div class="home-status-links">${statusLinks.join('')}</div>`:''}
 </section>`;
}
function trailProgress(){
 const xp=Math.max(0,Number(state.xp)||0);
 const within=xp%1000;
 return `<div class="trail-progress">
   <div><strong>Nivå ${1+Math.floor(xp/1000)}</strong><span>${within} / 1 000 XP</span></div>
   <progress aria-label="XP på den här nivån" value="${within}" max="1000"></progress>
   <div class="trail-wallet"><span>${uiIcon('xp-bolt')}${xp} XP</span><span>${uiIcon('reward-coin')}${esc(demoCoinText())} mynt</span></div>
 </div>`;
}
function trailCompanion(){
 const friend=state.creatures.find(c=>!c.isCursed&&!c.consumedAt);
 const def=friend&&creatureDefinition(friend.name);
 return `<a class="trail-friend" href="#varelser" data-view="varelser">
    ${friend?mascot(def?.icon||'fox',80,def?.palette):chestIllustration('Träkista',60)}
    <span>${friend?'Din följeslagare':'Din första följeslagare'}<strong>${friend?esc(friend.name)+' · Nivå '+esc(friend.level):'Utforska kistor'}</strong></span>
    <span aria-hidden="true">›</span></a>`;
}
function trailWeek(){
 const week=window.demoSandbox?.active?null:window.remoteFamily?.weekProgress;
 if(!week?.assigned)return '';
 return `<div class="trail-week">${chestIllustration('Diamantkista',52)}
   <div><strong>Veckans familjeutmaning</strong>
   <progress aria-label="Godkända sysslor" value="${week.completed}" max="${week.assigned}"></progress>
   <span>${week.completed} av ${week.assigned} godkända</span></div></div>`;
}
function home(){
 const waitingForAdmin=notificationActions().length;
 return `<header class="welcome-row home-intro adventure-banner-home action-home-intro">
 <div class="trail-copy"><div class="home-date" id="current-date">Idag</div><h1>Dagens äventyr</h1>${trailProgress()}</div>
 <img class="guide-fox" src="assets/guide.svg" alt=""></header>
 <div class="daily-tools">${createChoreShortcut()}${waitingForAdmin?`<button type="button" class="home-admin-review" data-home-admin-review aria-label="Granska godkännanden, ${waitingForAdmin} behöver svar"><span>Granska</span><b>${waitingForAdmin}</b></button>`:''}</div>
 <div class="grid-main home-dashboard">
  <div class="left-col">${window.curseBanner(state)}${homeSchedule()}</div>
  <div class="right-col">
   ${trailCompanion()}
   <div class="home-folds">
   ${trailWeek()}
   <details class="card home-extras" data-player-disclosure="home-family-progress">
    <summary><span>Familj &amp; framsteg</span></summary>
    <div class="home-extras-content">
     <div class="home-season-strip"><span id="hero-season-label"></span><span><b id="hero-days-left"></b> dagar kvar</span></div>
     <section class="card family-card"><div class="section-head"><h2>Familjen idag</h2><span style="font-size:9px;color:#8c958d">3 av 8 klara</span></div><div class="member-line"><div class="member-avatar" style="background:#f4e7d8">🧔🏻</div><b>Robin</b><div class="tiny-progress"><span style="width:70%"></span></div><small>3/4</small></div><div class="member-line"><div class="member-avatar" style="background:#f8e5ea">👩🏼</div><b>Sam</b><div class="tiny-progress"><span style="width:50%;background:#ec92a9"></span></div><small>2/4</small></div><div class="member-line"><div class="member-avatar" style="background:#e7edfa">👧🏽</div><b>Ella</b><div class="tiny-progress"><span style="width:40%;background:#9baee8"></span></div><small>2/4</small></div></section>
     <button class="link-button home-rank-link" data-view="ranking" data-home-season-ranking>Visa ranking →</button>
     <section class="card player-card"><div class="player-top"><div class="player-portrait">${playerAvatar(currentPlayerAvatar())}</div><div class="player-meta"><b>Alex Lind</b></div><span class="level-chip">NIVÅ 8</span></div><div class="xp-label"><span>Äventyrs-XP</span><b>${state.xp} / ${state.xpNext}</b></div><div class="progress"><span style="width:${xpPercent()}%"></span></div><div class="player-foot"><span>${uiIcon('people')} Familjerank</span><b>#2 av 4</b></div></section>
     <section class="card companion-card"><div class="companion-top"><b>Din följeslagare</b><a href="#varelser" data-view="varelser">Samlingen →</a></div>${homeCompanionMarkup()}</section>
    </div>
   </details>
   <section class="card activity-card"><details class="home-activity" data-player-disclosure="home-demo-feed"><summary><span>Familjens aktivitet</span></summary><div class="activity-line"><div class="activity-face">👧🏽</div><div class="activity-text"><b>Ella</b> klarade uppdraget Bädda sängen<small>För 12 minuter sedan · +10 XP</small></div></div><div class="activity-line"><div class="activity-face">${uiIcon('sparkle')}</div><div class="activity-text"><b>Sam</b> hittade en ny varelse!<small>För 1 timme sedan · Glimra</small></div></div></details></section>
   </div>
  </div>
 </div>`;
}
function bankDisplayDate(date){
 return new Intl.DateTimeFormat('sv-SE',{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
}
function ownBankQuests(){
 const bank=window.remoteFamily,userId=bank?.member?.user_id;
 if(!bank?.familyId||!userId||window.demoSandbox?.active)return [];
 return (bank.allChores||[]).flatMap(chore=>{
  if(!chore.bank_round_id||!chore.is_active||chore.kind!=='weekly')return [];
  const assignment=(chore.chore_assignments||[]).find(row=>row.user_id===userId);
  if(!assignment)return [];
  return [{id:chore.id,title:chore.title,detail:chore.description,scheduledFor:assignment.scheduled_for,deadlineAt:assignment.deadline_at||chore.deadline_at,
   createdAt:chore.created_at,weekClosesAt:chore.weekly_plans?.auto_close_due_at||null,icon:'dish',color:'green',
   xp:chore.xp_reward,tokens:chore.token_reward,difficulty:chore.difficulty||'Lätt'}];
 });
}
function ownBankQuestGroup(quest,today=questDayKey()){
 const status=latestQuestSubmission(quest.id)?.status;
 return state.completed.includes(quest.id)||status==='approved'?'approved'
  :status==='pending_approval'?'pending'
  :questDeadlineState(quest).expired?'expired'
  :quest.scheduledFor&&quest.scheduledFor>today?'planned'
  :status==='rejected'?'returned':'open';
}
let bankQuestFocus='';
let questWorkspace='mine';
function questWorkspaceAvailable(){
 return Boolean(window.remoteFamily?.familyId||window.demoSandbox?.active);
}
function changeQuestWorkspace(section){
 questWorkspace=section==='bank'&&questWorkspaceAvailable()?'bank':'mine';
 bankQuestFocus='';
 render();
 document.querySelector('[data-quest-workspace][aria-pressed="true"]')?.focus({preventScroll:true});
 window.scrollTo({top:0,left:0,behavior:'instant'});
}
function focusBankQuest(id){
 const quest=ownBankQuests().find(entry=>String(entry.id)===id);
 if(!quest){toast('Sysslan är inte längre tilldelad till dig.');return}
 currentView='uppdrag';
 questWorkspace='mine';
 bankQuestFocus=id;
 const group=ownBankQuestGroup(quest);
 questStatusFilter=group==='expired'?'open':group;
 questFilter='Alla';
 render();
 const match=[...document.querySelectorAll('[data-bank-quest-target]')].find(row=>row.dataset.bankQuestTarget===id);
 if(match?.closest('details'))match.closest('details').open=true;
 match?.focus({preventScroll:true});
 match?.scrollIntoView({block:'center'});
}
function choreBankCard(){
 const bank=window.remoteFamily;
 const offers=(window.demoSandbox?.active?[]:bank?.choreBankItems||[]).filter(item=>item.is_active);
 const reservations=bank?.choreBankReservations||[],userId=bank?.member?.user_id;
 const today=questDayKey();
 const calendar=window.familyCalendar,weekStart=calendar.keyOfDay(calendar.mondayOf(calendar.dayNumber()));
 const assigned=ownBankQuests().filter(quest=>{
  const group=ownBankQuestGroup(quest,today),submission=latestQuestSubmission(quest.id);
  if(group==='open'||group==='planned'||group==='pending')return true;
  const lastChange=submission?.decidedAt||Date.parse(quest.deadlineAt||quest.createdAt);
  return quest.scheduledFor>=weekStart||(Number.isFinite(lastChange)&&calendar.dayKey(lastChange)>=weekStart);
 }).sort((a,b)=>(a.scheduledFor||today).localeCompare(b.scheduledFor||today));
 const available=[], upcoming=[], reserved=[], resting=[], fullOffers=[];
 for(const item of offers){
  if(item.round_closed_at || (item.scheduled_for&&item.scheduled_for<today)) continue;
  const held=new Set(item.active_cycle_id?reservations.filter(row=>row.item_id===item.id&&row.cycle_id===item.active_cycle_id).map(row=>row.user_id):[]);
  const mine=held.has(userId);
  const cooling=Date.parse(item.cooldown_until)>Date.now();
  const full=held.size>=Math.max(1,Number(item.required_people)||1);
  (mine&&!full?reserved:cooling?resting:full?fullOffers:item.scheduled_for>today?upcoming:available).push({item,held,mine,cooling});
 }
 upcoming.sort((a,b)=>a.item.scheduled_for.localeCompare(b.item.scheduled_for));
 reserved.sort((a,b)=>(a.item.scheduled_for||today).localeCompare(b.item.scheduled_for||today));
 const row=({item,held,mine,cooling})=>{
  const needed=Math.max(1,Number(item.required_people)||1);
  const remaining=Math.max(0,needed-held.size);
  const full=remaining===0;
  const facts=[item.estimated_minutes?`ca ${item.estimated_minutes} min`:'',item.difficulty||'Lätt',`${item.xp_reward} XP`,`${item.token_reward} mynt`].filter(Boolean).join(' · ');
  const datedBooking=item.scheduled_for&&!full&&!cooling&&(mine||needed>1);
  const day=item.scheduled_for?`${datedBooking?'Sista bokningsdag':'Bokningsdag'}: ${bankDisplayDate(item.scheduled_for)}`:'Ingen fast bokningsdag';
  const places=remaining===0?'Fullbokat':mine?(remaining===1?'1 person till behövs':`${remaining} personer till behövs`):remaining===1?'1 plats kvar':`${remaining} platser kvar`;
  const expires=datedBooking?'<small class="bank-booking-expiry">Bokningen löper ut om gruppen inte blir full den dagen.</small>':'';
  const busy=Boolean(bank?.isBankActionPending?.(item.id));
  const reservation=needed>1||item.scheduled_for>today;
  const bankButton=(cancel,label,pending)=>`<button class="${cancel?'filter-tab':'primary-button'}" type="button" ${cancel?'data-cancel-bank-reservation':'data-claim-bank-chore'}="${esc(item.id)}" data-bank-round="${esc(item.round_version||'')}" data-bank-idle-label="${label}" data-bank-pending-label="${pending}"${busy?' disabled aria-busy="true"':''}>${busy?pending:label}</button>`;
  const action=full?'':mine?bankButton(true,'Lämna platsen','Lämnar platsen…')
   :cooling?`<span class="level-chip">Tillbaka ${esc(new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Stockholm'}).format(new Date(item.cooldown_until)))}</span>`
   :bankButton(false,reservation?'Reservera plats':'Ta sysslan',reservation?'Bokar plats…':'Tar sysslan…');
  return `<article class="chore-bank-offer"${mine&&!full?` data-bank-reserved data-bank-reservation-id="${esc(item.id)}" aria-label="${esc(item.title)}"`:''}><div class="chore-bank-copy"><b>${esc(item.title)}</b>${item.description?`<small>${esc(item.description)}</small>`:''}<small>${esc(facts)}</small><p class="bank-v2-booking"><span>${esc(day)}</span>${cooling?'':`<strong>${mine&&!full?'Din plats är bokad':places}</strong>${mine&&!full?`<span>${places}</span>`:''}`}</p>${expires}</div>${action}</article>`;
 };
 const group=(title,rows,empty='')=>rows.length||empty?`<section class="bank-v2-group" aria-label="${title}"><h3>${title}</h3>${rows.length?`<div class="chore-bank-list">${rows.map(row).join('')}</div>`:`<p>${empty}</p>`}</section>`:'';
 return `<section id="sysselbanken" class="card chore-bank-card bank-v2" aria-label="Sysselbanken"><div class="chore-bank-heading"><div><h2 class="bank-title"><span aria-hidden="true">${uiIcon('basket')}</span>Sysselbanken</h2><p>En gruppsyssla delas ut när alla platser är fyllda.</p></div></div>
 ${assigned.length?`<section class="bank-v2-group"><h3>Mina tilldelade sysslor</h3><div class="chore-bank-list">${assigned.map(quest=>{
  const group=ownBankQuestGroup(quest,today);
  const label={open:'Att göra',planned:'Planerad',pending:'Väntar på godkännande',approved:'Godkänd',returned:'Gör om',expired:'Förfallen'}[group];
  const date=quest.scheduledFor?bankDisplayDate(quest.scheduledFor):'Ingen fast dag';
  return `<article class="chore-bank-offer"><div class="chore-bank-copy"><b>${esc(quest.title)}</b><p class="bank-v2-booking"><strong data-bank-assignment-status="${group}">${label}</strong><span>${esc(date)}</span></p></div><a class="filter-tab bank-v2-quest-link" href="#quest-${encodeURIComponent(quest.id)}" data-bank-quest-link="${esc(quest.id)}" aria-label="Visa sysslan: ${esc(quest.title)}">Visa sysslan</a></article>`;
 }).join('')}</div></section>`:''}
 ${group('Mina bokningar',reserved)}
 ${group('Hitta en syssla',available,'Inga lediga extrasysslor just nu.')}
 ${group('Kommande',upcoming)}
 ${fullOffers.length?`<details class="bank-v2-resting" data-player-disclosure="bank-full"><summary>Fullbokade (${fullOffers.length})</summary><div class="chore-bank-list">${fullOffers.map(row).join('')}</div></details>`:''}
 ${resting.length?`<details class="bank-v2-resting" data-player-disclosure="bank-resting"><summary>Sysslor som vilar (${resting.length})</summary>${group('Under vila',resting)}</details>`:''}</section>`;
}
const questStatusOptions = [
  { id: 'open', label: 'Att göra', empty: 'Inga uppdrag att göra just nu.' },
  { id: 'pending', label: 'Väntar', empty: 'Inga uppdrag väntar på godkännande.' },
  { id: 'planned', label: 'Planerade', empty: 'Inga fler sysslor planerade den här veckan.' },
  { id: 'approved', label: 'Klart', empty: 'Dina godkända sysslor visas här.' },
  { id: 'returned', label: 'Gör om', empty: 'Ingen syssla behöver göras om.' },
];
const questDifficulties = ['Alla', 'Lätt', 'Mellan', 'Svår'];
function questDayKey() { return window.familyCalendar.dayKey(); }
function weeklyFamilyChallenge() {
 const remote=window.remoteFamily;
 const live=remote?.familyId&&!window.demoSandbox?.active;
 const progress=live?remote.weekProgress:null;
 const localQuests=live?[]:allQuests();
 const assigned=live?(progress?.assigned||0):localQuests.length;
 const completed=Math.min(assigned,live?(progress?.completed||0):localQuests.filter(q=>state.completed.includes(q.id)).length);
 const pending=live?Math.min(assigned-completed,(remote.memberProgress||[]).reduce((sum,member)=>sum+(Number(member.pending)||0),0)):0;
 const closed=live&&(remote.plan?.status==='closed'||Date.parse(remote.plan?.auto_close_due_at)<=Date.now());
 const today=window.familyCalendar.dayNumber();
 const daysLeft=window.familyCalendar.mondayOf(today)+6-today;
 const timeLabel=closed?'Veckan stängd':daysLeft===0?'Sista dagen':daysLeft===1?'1 dag kvar':daysLeft+' dagar kvar';
 const percent=assigned?Math.round(completed/assigned*100):0;
 const status=pending?`${pending} väntar på godkännande.`:'';
 const description=!assigned?'Inga sysslor har tilldelats den här veckan.'
  :!live?'Följ framstegen i förhandsvisningen.'
  :completed===assigned?'Alla veckans sysslor är godkända!'
  :closed?'Ny inlämning är stängd. Sysslor som skickats in i tid kan fortfarande godkännas.'
  :'Skicka in veckans sysslor före söndag 23.59. Alla behöver godkännas för att familjen ska få diamantkistor.';
 const progressLabel=`${completed} av ${assigned} godkända`;
 return `<section class="card family-card quest-family-challenge" aria-labelledby="quest-challenge-title">
  <div class="section-head"><h2 id="quest-challenge-title">${uiIcon('sparkle')} Veckans familjeutmaning</h2><span class="level-chip">${timeLabel}</span></div>
  ${assigned?`<div class="quest-challenge-count"><strong>${progressLabel}</strong>${status?`<span>${status}</span>`:''}</div><div class="progress" role="progressbar" aria-labelledby="quest-challenge-title" aria-valuemin="0" aria-valuemax="${assigned}" aria-valuenow="${completed}" aria-valuetext="${progressLabel}"><span style="width:${percent}%"></span></div>`:''}
  <p>${description}</p>
 </section>`;
}
const questTimeLabel = new Intl.DateTimeFormat('sv-SE',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Stockholm'});
const questDateTimeLabel = new Intl.DateTimeFormat('sv-SE',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Stockholm'});
function actionableQuestDue(quest,now,timing=questDeadlineState(quest,now)){
 const {deadline,cutoff,grace,graceEffects}=timing;
 const graceEnd = grace ? Math.max(...graceEffects.map(effect=>effect.expires_at ? Date.parse(effect.expires_at) : Infinity)) : Infinity;
 return Math.min(Number.isFinite(cutoff)?cutoff:Infinity,
  grace ? graceEnd : Number.isFinite(deadline)?deadline:Infinity);
}
function displayQuestDue(due,today){
 if(!Number.isFinite(due)) return '';
 return window.familyCalendar.dayKey(due)===today
  ? `Senast idag kl. ${questTimeLabel.format(due)}`
  : `Senast ${questDateTimeLabel.format(due)}`;
}
function questsView() {
  const hasBank=questWorkspaceAvailable();
  const bankActive=hasBank&&questWorkspace==='bank';
  const pageHeader=`<header class="quests-page-head quests-intro"><h1>Uppdrag</h1>${createChoreShortcut()}</header>
   ${hasBank?`<div class="quest-workspace-tabs" role="group" aria-label="Välj uppdragsvy">
    <button type="button" class="quest-workspace-tab" data-quest-workspace="mine" aria-pressed="${!bankActive}"><svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="5" width="16" height="14" rx="3"/><path d="M8 9.5h.01M8 14.5h.01M11.5 9.5H16m-4.5 5H16"/></svg><span>Mina sysslor</span></button>
    <button type="button" class="quest-workspace-tab quest-bank-shortcut" data-quest-workspace="bank" aria-pressed="${bankActive}">${uiIcon('basket')}<span>Sysselbanken</span></button>
   </div>`:''}`;
  if(bankActive)return `${pageHeader}${window.curseBanner(state)}${choreBankCard()}`;
  const groups = { open: [], pending: [], planned: [], approved: [], returned: [], expired: [] };
  const today = questDayKey(), all=allQuests();
  for (const quest of all) {
    const status = latestQuestSubmission(quest.id)?.status;
    const group = state.completed.includes(quest.id) || status === 'approved' ? 'approved'
      : status === 'pending_approval' ? 'pending'
      : questDeadlineState(quest).expired ? 'expired'
      : quest.scheduledFor && quest.scheduledFor > today ? 'planned'
      : status === 'rejected' ? 'returned' : 'open';
    if(group!=='planned') groups[group].push(quest);
  }
  const now=Date.now();
  const dueByQuest = new Map([...groups.open,...groups.returned].map(quest=>[quest.id,actionableQuestDue(quest,now)]));
  for (const list of [groups.open,groups.returned]) list.sort((a,b)=>(dueByQuest.get(a.id)-dueByQuest.get(b.id))||a.title.localeCompare(b.title,'sv',{numeric:true}));
  groups.pending.sort((a,b)=>(latestQuestSubmission(b.id)?.submittedAt||0)-(latestQuestSubmission(a.id)?.submittedAt||0));
  groups.approved.sort((a,b)=>(latestQuestSubmission(b.id)?.decidedAt||0)-(latestQuestSubmission(a.id)?.decidedAt||0));
  groups.planned=upcomingChores(today).map(entry=>entry.q||entry);
  const plannedRow=entry=>entry.reservation?`<article class="home-schedule-summary"><div><b>${esc(entry.title)}</b><small>${esc(new Intl.DateTimeFormat('sv-SE',{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(entry.day+'T12:00:00Z')))} · ${esc(entry.info)}</small></div></article>`:questRow(entry);
  const selected = questStatusOptions.find(option => option.id === questStatusFilter);
  const statusIcons={
    open:'<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M8 9.5h.01M8 14.5h.01M11.5 9.5H16m-4.5 5H16"/>',
    pending:'<path d="M7 4h10M7 20h10M8 4v3.2c0 1.8 1.4 3.2 4 4.8 2.6-1.6 4-3 4-4.8V4m-8 16v-3.2c0-1.8 1.4-3.2 4-4.8 2.6 1.6 4 3 4 4.8V20"/>',
    planned:'<rect x="4" y="6" width="16" height="14" rx="3"/><path d="M8 4v4m8-4v4M4 10h16"/><rect x="10.5" y="13" width="3" height="3" rx=".7" fill="currentColor" stroke="none"/>',
    approved:'<circle cx="12" cy="12" r="8"/><path d="m8.6 12 2.3 2.4 4.7-5"/>',
    returned:'<path d="M5 10V5m0 5h5m-5 0 2.3-2.3A7 7 0 1 1 6 16"/>'
  };
  const matchesDifficulty=item=>questFilter==='Alla'||item.difficulty===questFilter;
  const items=groups[selected.id];
  const visible=items.filter(matchesDifficulty);
  const previous=pendingOutsideCurrentTasks(all.map(quest=>String(quest.id)));
  const filteredPrevious=previous.filter(matchesDifficulty);
  const previousVisible=selected.id==='pending'?filteredPrevious:[];
  const nextRedo=groups.returned.find(matchesDifficulty);
  const total = visible.length+previousVisible.length;
  const filteredOut = !total && (items.length > 0 || (selected.id==='pending' && previous.length>0));
  const empty = filteredOut ? 'Inga uppdrag matchar den här svårighetsgraden.' : selected.empty;

  const focus=bankQuestFocus&&ownBankQuests().find(quest=>String(quest.id)===bankQuestFocus);
  const focusInList=focus&&visible.some(quest=>String(quest.id)===bankQuestFocus);
  const focusInExpired=focus&&groups.expired.some(quest=>String(quest.id)===bankQuestFocus);
  const focusRow=(quest,content)=>focus&&String(quest.id)===bankQuestFocus
   ?`<div class="bank-v2-quest-target" tabindex="-1" data-bank-quest-target="${esc(quest.id)}">${content}</div>`:content;
  const statusButton=(option,attention=false)=>`<button type="button" class="quest-status-filter${attention?' quest-redo-filter':''}" data-quest-group="${option.id}" aria-pressed="${option.id===selected.id}">
    <span class="quest-filter-label"><svg class="quest-filter-icon" data-status-icon="${option.id}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${statusIcons[option.id]}</svg><span>${option.label}</span></span><b>${groups[option.id].filter(matchesDifficulty).length+(option.id==='pending'?filteredPrevious.length:0)}</b>
  </button>`;
  return `${pageHeader}
  ${window.curseBanner(state)}
  ${focus?`<div class="quest-bank-back"><button type="button" class="filter-tab" data-bank-quest-close>Tillbaka till Sysselbanken</button></div>`:''}
  ${groups.returned.length||selected.id==='returned'?`<div class="quest-redo-area">
    ${statusButton(questStatusOptions.at(-1),true)}
    ${selected.id==='open'&&nextRedo?`<section class="quest-redo-preview" aria-label="Syssla att göra om">${questRow({...nextRedo,dueLabel:displayQuestDue(dueByQuest.get(nextRedo.id),today)})}</section>`:''}
  </div>`:''}
  <div class="quest-toolbar">
    <div class="quest-status-filters" role="group" aria-label="Filtrera efter status">
      ${questStatusOptions.filter(option=>option.id!=='returned').map(option=>statusButton(option)).join('')}
    </div>
    <details class="quest-difficulty-tools" data-player-disclosure="quest-difficulty"${questFilter!=='Alla'?' open':''}>
      <summary><span>Svårighetsgrad</span>${questFilter!=='Alla'?`<strong>${esc(questFilter)}</strong>`:''}<span class="polish-chevron" aria-hidden="true">${uiIcon('chevron-down')}</span></summary>
      <div class="filter-tabs quest-difficulty-filters" role="group" aria-label="Filtrera efter svårighetsgrad">
        ${questDifficulties.map(option => `<button type="button" class="filter-tab ${questFilter === option ? 'active' : ''}" data-filter="${option}" aria-pressed="${questFilter === option}">${option}</button>`).join('')}
      </div>
    </details>
  </div>
  ${focus&&!focusInList&&!focusInExpired?`<section class="card all-quests bank-v2-quest-preview" aria-label="Tilldelat uppdrag"><header class="quest-results-head"><h2>Tilldelat uppdrag</h2></header>${focusRow(focus,questRow(focus))}</section>`:''}
  <section class="card all-quests quest-results" aria-labelledby="quest-results-title">
    <header class="quest-results-head"><h2 id="quest-results-title">${selected.label}</h2><span>${total} uppdrag</span></header>
    ${visible.length ? visible.map(item=>focusRow(item,selected.id==='planned'?plannedRow(item):questRow(['open','returned'].includes(selected.id)?{...item,dueLabel:displayQuestDue(dueByQuest.get(item.id),today)}:item))).join('') : total?'':`<div class="quest-empty">
      <span aria-hidden="true">${uiIcon('sparkle')}</span><p>${empty}</p>
      ${filteredOut ? '<button type="button" class="filter-tab" data-filter="Alla" data-clear-quest-filter>Visa alla svårighetsgrader</button>' : ''}
    </div>`}
    ${previousVisible.length?`<section class="quest-past-pending" aria-label="Tidigare inskick">
      <h3>Tidigare inskick</h3><p>Redan inskickade. Du behöver inte göra om dem.</p>
      <ul>${previousVisible.map(item=>`<li><div><b>${esc(item.questTitle)}</b><small>${esc(submittedQuestLabel(item.submittedAt))}</small></div>${homeQuestBadge('waiting')}</li>`).join('')}</ul>
    </section>`:''}
  </section>
  ${groups.expired.length?`<details class="card quest-expired-list home-schedule-history" data-player-disclosure="quest-expired"><summary>Förfallna sysslor (${groups.expired.length})</summary><div>${groups.expired.map(quest=>focusRow(quest,`<div class="home-schedule-summary"><div><b>${esc(quest.title)}</b><small>Tiden för inlämning har gått ut</small>${latestQuestSubmission(quest.id)?.status==='rejected'?questRevisionNotice(latestQuestSubmission(quest.id),{expired:true}):''}</div></div>`)).join('')}</div></details>`:''}
  ${weeklyFamilyChallenge()}`}

const creatureCatalog=creatureDefinitions;
function companionCardMarkup(c){
 const definition=creatureDefinition(c.name);
 const power=c.isCursed?null:creaturePowerUi(c);
 return `<article class="card creature-card ${c.isCursed?'is-cursed':''}">
  <div class="creature-art" style="--coat:${c.background||definition?.palette?.[0]||'#e8f3dc'}">${mascot(definition?.icon||'fox',116,definition?.palette)}</div>
  <span class="creature-tag">${esc(definition?.label||c.rarity)}</span>
  <h3>${esc(c.name)} <span class="companion-level">· Nivå ${c.level}</span></h3>
  <p>${esc(c.ability)}</p>
  <small class="creature-xp-line">Varelse-XP ${c.creatureXp||0} · nivå ${c.level} av 5</small>
  <div class="creature-bottom"><span class="level-dots">${'★'.repeat(c.level)}${'☆'.repeat(5-c.level)}</span>
   ${c.isCursed?`<small class="curse-creature-status">Förbannelse aktiv</small><a class="curse-creature-action" href="#uppdrag" data-view="uppdrag">Visa uppgift</a>`:
    `<span class="creature-power-status ${power.className}" data-power-status="${esc(c.id)}">${power.status}</span>
     <button type="button" class="ability-button ${power.className}" data-ability="${esc(c.id)}" data-power-button="${esc(c.id)}" ${power.disabled?'disabled':''}>${power.button}</button>`}
  </div>
 </article>`;
}
function creaturesView(){
 const first=!state.creatures.length;
 const hasFreeChest=!window.demoSandbox?.active&&window.remoteFamily?.familyId
   && window.remoteFamily.chestCredits?.some(credit=>!credit.redeemed_at);
 const library=window.creatureLibraryMarkup();
 const shop=chestShopMarkup({first,hasFreeChest});
 return `<header class="app-section-heading adventure-banner adventure-banner-creatures${first?' creatures-first-hero':''}"><div class="adventure-banner-copy"><h1 class="page-title">Varelser</h1></div></header>
  <nav class="creature-quick-links${first?' creatures-first-links':''}" aria-label="Genvägar i Varelser"><button type="button" data-creature-section="kistor">${uiIcon('chest')} <span>Kistor</span><span class="shortcut-arrow" aria-hidden="true">›</span></button><button type="button" data-creature-section="bibliotek" aria-label="Varelsebibliotek">${uiIcon('search')} <span>Bibliotek</span><span class="shortcut-arrow" aria-hidden="true">›</span></button></nav>
  ${first?`${shop}${library}`:`<div class="section-head section-block creature-section-title"><h2>Dina följeslagare</h2><span class="creature-collection-count" aria-label="${state.creatures.length} följeslagare">${state.creatures.length}</span></div>
  <div class="full-grid companions-grid">${state.creatures.map(companionCardMarkup).join('')}</div>
  ${library}${shop}`}`;
}
const shopChests = [
 ['Träkista',35,10], ['Silverkista',70,5], ['Guldkista',110,2], ['Diamantkista',160,1],
];
function chestShopMarkup({first=false,hasFreeChest=false}={}){
 const demo=Boolean(window.demoSandbox?.active);
 const balance=demo?Infinity:Math.max(0,Number(state.tokens)||0);
 const coinText=value=>`${value.toLocaleString('sv-SE')} mynt`;
 const live=Boolean(window.remoteFamily?.familyId&&!window.demoSandbox?.active);
 const recommend=first&&!hasFreeChest;
 function chestMarkup([name,price,risk],index,featured=false){
  const missing=Math.max(0,price-balance),id=`chest-risk-${index+1}`;
  const button=`<button type="button" class="buy-button" data-chest="${name}" data-price="${price}" aria-label="Öppna ${name.toLocaleLowerCase('sv-SE')} för ${coinText(price)}" aria-describedby="${featured?`${id}-outcome `:''}${id}${missing?` ${id}-shortfall`:''}" ${missing?'disabled':''}>${featured&&!missing?'Öppna · ':'<span aria-hidden="true">◉</span> '}${coinText(price)}</button>`;
  const shortfall=missing?`<small class="chest-shortfall" id="${id}-shortfall">${coinText(missing)} saknas</small>`:'';
  const warning=`<small class="chest-risk" id="${id}">${risk} % risk för förbannelse</small>`;
  const art=`<div class="chest-art" aria-hidden="true">${chestIllustration(name,featured?68:48)}</div>`;
  if(featured) return `<article class="chest chest-first-choice" data-first-chest aria-labelledby="first-chest-title">
   ${art}<div class="chest-first-copy">
    <h3 id="first-chest-title">Din första följeslagare</h3>
    <p id="${id}-outcome">Träkistan kostar minst och kan ge dig en följeslagare.</p>
    ${warning}
   </div>
   <div class="chest-first-action">${button}${shortfall}</div>
  </article>`;
  return `<div class="chest">${art}<b>${name}</b>${warning}${button}${shortfall}</div>`;
 }
 return `<section class="card shop-card${first?' shop-card--first':''}" aria-labelledby="chest-shop-title">
 <div class="section-head"><h2 id="chest-shop-title">Kistor</h2><span class="level-chip chest-shop-balance" data-chest-shop-balance>${uiIcon('reward-coin')} ${demo?'Obegränsat i demo':`Ditt saldo: ${coinText(balance)}`}</span></div>
 <div class="chest-row">${recommend?`${chestMarkup(shopChests[0],0,true)}<h3 class="other-chests-title">Andra kistor</h3>`:''}${shopChests.slice(recommend?1:0).map((definition,index)=>chestMarkup(definition,index+(recommend?1:0))).join('')}</div>
 ${!live&&!demo?'<p class="chest-shop-note">Saldot gäller i förhandsvisningen.</p>':''}
 </section>`;
}
function rankingSeasonBounds(day=window.familyCalendar.dayNumber()) {
 const {atDay,monthDay}=window.familyCalendar;
 const date=atDay(day),month=date.getUTCMonth(),year=date.getUTCFullYear();
 const startMonth=month<2?-1:month<5?2:month<8?5:month<11?8:11;
 return {from:monthDay(year,startMonth),to:monthDay(year,startMonth+3),previous:monthDay(year,startMonth-3)};
}
function currentPlayerAvatar(){
 const remote=window.remoteFamily;
 return normalizePlayerAvatar(remote?.familyId&&!window.demoSandbox?.active?remote.member?.avatar_key:state.avatarKey||'astronaut');
}
let playerAvatarSaving=false;
function profileAvatarPicker(){
 const remote=window.remoteFamily;
 if(remote?.familyId&&!window.demoSandbox?.active&&!remote.avatarAvailable)return '';
 const selected=currentPlayerAvatar();
 const selectedCategory=playerAvatars[selected][1];
 return `<details class="profile-avatar-picker" data-player-disclosure="profile-avatar-picker">
  <summary>Byt avatar</summary>
  <form id="player-avatar-form">
   <fieldset ${playerAvatarSaving?'disabled':''}><legend class="avatar-legend">Välj din karaktär</legend>
    <div class="avatar-category-tabs" role="group" aria-label="Karaktärskategori">${Object.entries(avatarCategories).map(([key,label])=>`<button type="button" class="filter-tab" data-avatar-category="${key}" aria-pressed="${key===selectedCategory}">${label}</button>`).join('')}</div>
    <div class="profile-avatar-options">${Object.entries(playerAvatars).map(([key,[label,category]])=>`<label class="profile-avatar-option" data-avatar-option-category="${category}" ${category===selectedCategory?'':'hidden'}><input type="radio" name="avatar" value="${key}" aria-label="${label}" ${key===selected?'checked':''} required><span class="profile-avatar-tile">${playerAvatar(key)}</span><span class="profile-avatar-name" aria-hidden="true">${label}</span></label>`).join('')}</div>
   </fieldset>
   <div class="profile-avatar-actions"><button class="primary-button" type="submit" ${playerAvatarSaving?'disabled':''}>Spara avatar</button><span data-avatar-result role="status" tabindex="-1">${playerAvatarSaving?'Sparar…':''}</span></div>
  </form>
 </details>`;
}
function filterPlayerAvatarCategory(picker,category){
 for(const button of picker.querySelectorAll('[data-avatar-category]'))button.setAttribute('aria-pressed',String(button.dataset.avatarCategory===category));
 for(const label of picker.querySelectorAll('[data-avatar-option-category]'))label.hidden=label.dataset.avatarOptionCategory!==category;
}
document.addEventListener('click',event=>{
 const tab=event.target.closest('#player-avatar-form [data-avatar-category]');
 if(tab)filterPlayerAvatarCategory(tab.closest('fieldset'),tab.dataset.avatarCategory);
});
function previewPlayerAvatar(choice){
 const form=choice.form;
 const card=form.closest('.profile-card');
 const preview=card.querySelector('.profile-big-avatar');
 preview.innerHTML=playerAvatar(choice.value);
 preview.toggleAttribute('data-avatar-preview',choice.value!==currentPlayerAvatar());
 if(!playerAvatarSaving)form.querySelector('[data-avatar-result]').textContent=choice.value===currentPlayerAvatar()?'':`Förhandsvisar: ${playerAvatars[choice.value][0]}`;
}
document.addEventListener('change',event=>{
 const choice=event.target.closest('#player-avatar-form input[name="avatar"]');
 if(choice?.checked&&Object.hasOwn(playerAvatars,choice.value))previewPlayerAvatar(choice);
});
function captureAvatarPicker(root){
 const form=root.querySelector('.profile-avatar-picker[open] form');
 if(!form)return null;
 const active=document.activeElement;
 const inside=form.contains(active);
 return {category:form.querySelector('[data-avatar-category][aria-pressed="true"]')?.dataset.avatarCategory,
         key:form.querySelector('input[name="avatar"]:checked')?.value,
         status:form.querySelector('[data-avatar-result]').textContent,
         focus:inside?(active.dataset.avatarCategory?['category',active.dataset.avatarCategory]:active.name==='avatar'?['avatar',active.value]:active.type==='submit'?['save']:active.hasAttribute('data-avatar-result')?['status']:null):null};
}
function restoreAvatarPicker(root,snapshot){
 const form=root.querySelector('.profile-avatar-picker[open] form');
 if(!form||!snapshot)return;
 if(Object.hasOwn(avatarCategories,snapshot.category))filterPlayerAvatarCategory(form,snapshot.category);
 if(Object.hasOwn(playerAvatars,snapshot.key)){
  const input=form.querySelector(`input[name="avatar"][value="${snapshot.key}"]`);
  if(input&&!input.checked){input.checked=true;previewPlayerAvatar(input);}
 }
 if(!playerAvatarSaving&&snapshot.status!=='Sparar…')form.querySelector('[data-avatar-result]').textContent=snapshot.status;
 if(!snapshot.focus||document.querySelector('dialog[open]'))return;
 const [type,key]=snapshot.focus;
 const target=type==='category'?form.querySelector(`[data-avatar-category="${key}"]`):type==='avatar'?form.querySelector(`input[name="avatar"][value="${key}"]`):form.querySelector(type==='status'?'[data-avatar-result]':'button[type="submit"]');
 target?.focus({preventScroll:true});
}
document.addEventListener('toggle',event=>{
 const picker=event.target;
 if(!picker.matches?.('.profile-avatar-picker')||picker.open)return;
 const key=currentPlayerAvatar();
 const card=picker.closest('.profile-card');
 const preview=card.querySelector('.profile-big-avatar');
 if(!playerAvatarSaving)picker.querySelector('[data-avatar-result]').textContent='';
 if(!preview.hasAttribute('data-avatar-preview'))return;
 preview.innerHTML=playerAvatar(key);
 preview.removeAttribute('data-avatar-preview');
 const saved=picker.querySelector(`input[name="avatar"][value="${key}"]`);
 if(saved)saved.checked=true;
 filterPlayerAvatarCategory(picker,playerAvatars[key][1]);
},true);
function setAvatarFormBusy(form,busy){
 if(!form)return;
 form.querySelector('fieldset').disabled=busy;
 form.querySelector('button[type="submit"]').disabled=busy;
}
document.addEventListener('submit',async event=>{
 if(event.target.id!=='player-avatar-form')return;
 event.preventDefault();
 if(playerAvatarSaving)return;
 const key=new FormData(event.target).get('avatar');
 if(!Object.hasOwn(playerAvatars,key))return;
 const status=event.target.querySelector('[data-avatar-result]');
 if(key===currentPlayerAvatar()){status.textContent='Redan vald.';return;}
 playerAvatarSaving=true;
 status.textContent='Sparar…';
 if(event.target.contains(document.activeElement))status.focus({preventScroll:true});
 setAvatarFormBusy(event.target,true);
 try{
  if(window.remoteFamily?.familyId&&!window.demoSandbox?.active){
   await window.saveFamilyPlayerAvatar(key);
  }else{
   state.avatarKey=key;
   save();
  }
  const restoreFocus=document.activeElement.matches('#player-avatar-form [data-avatar-result]');
  playerAvatarSaving=false;
  render();
  const updated=document.querySelector('.profile-avatar-picker[open] #player-avatar-form');
  updated?.querySelector('[data-avatar-result]').replaceChildren('Sparad.');
  if(restoreFocus)updated?.querySelector('button[type="submit"]').focus({preventScroll:true});
 }catch(error){
  const picker=document.querySelector('.profile-avatar-picker');
  picker?.querySelector('[data-avatar-result]').replaceChildren(picker.open?'Avatarvalet kunde inte sparas. Försök igen.':'');
 }finally{
  playerAvatarSaving=false;
  const form=document.getElementById('player-avatar-form');
  setAvatarFormBusy(form,false);
  if(form?.querySelector('[data-avatar-result]')===document.activeElement)form.querySelector('button[type="submit"]').focus({preventScroll:true});
 }
});
function rankingContext(period) {
 const remote=window.remoteFamily?.familyId;
 const members=remote?window.remoteFamily.members.map(m=>({name:m.display_name,avatar:playerAvatar(window.demoSandbox?.active&&m.user_id===window.remoteFamily.member?.user_id?currentPlayerAvatar():m.avatar_key),userId:m.user_id})):[{name:'Robin',avatar:playerAvatar('fox'),userId:'Robin'},{name:'Sam',avatar:playerAvatar('owl'),userId:'Sam'},{name:'Alex',avatar:playerAvatar(currentPlayerAvatar()),userId:'Alex'},{name:'Ella',avatar:playerAvatar('cat'),userId:'Ella'}];
 const selfId=remote?window.remoteFamily.member?.user_id:'Alex';
 const {dayNumber,mondayOf,atDay}=window.familyCalendar, today=dayNumber();
 const {from,to}=period==='season'?rankingSeasonBounds(today):period==='week'?{from:mondayOf(today),to:mondayOf(today)+7}:{from:today,to:today+1};
 const scores=new Map(members.map(member=>[member.userId,0]));
 for(const sub of state.questSubmissions){
  if(sub.status!=='approved'||sub.kind==='curse'||!Number.isFinite(sub.decidedAt)) continue;
  const day=dayNumber(sub.decidedAt),key=sub.userId||sub.submittedBy;
  if(day>=from&&day<to&&scores.has(key)) scores.set(key,scores.get(key)+Math.max(0,Number(sub.xp)||0));
 }
 const ranked=members.map(member=>({...member,score:scores.get(member.userId)||0})).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'sv'));
 ranked.forEach((member,index)=>{member.rank=member.score===0?null:index>0&&member.score===ranked[index-1].score?ranked[index-1].rank:index+1;});
 const format=(day,options)=>new Intl.DateTimeFormat('sv-SE',{...options,timeZone:'UTC'}).format(atDay(day));
 const dates={day:'numeric',month:'short'};
 const label=period==='day'?format(from,{weekday:'long',day:'numeric',month:'long'}):period==='season'?(window.activeSeason?.name||'Aktuell säsong'):`${format(from,dates)}–${format(to-1,{...dates,year:'numeric'})}`;
 return {members:ranked,selfId,title:period==='season'?'Säsongens äventyrare':period==='day'?'Dagens äventyrare':'Veckans äventyrare',label,reset:period==='day'?'Poängen börjar om vid midnatt svensk tid.':period==='week'?'Poängen börjar om på måndag svensk tid.':'',empty:ranked.every(member=>member.score===0)};
}
function rankingWinners(){
 const {dayNumber,mondayOf}=window.familyCalendar,today=dayNumber(),weekStart=mondayOf(today);
 const {from:seasonStart,previous:previousSeasonStart}=rankingSeasonBounds(today);
 const members=window.remoteFamily?.members||[],approved=state.questSubmissions.filter(item=>item.status==='approved'&&item.kind!=='curse'&&Number.isFinite(item.decidedAt));
 const winner=(from,to)=>{
  const scores=new Map();
  for(const item of approved){
   const day=dayNumber(item.decidedAt);
   if(day<from||day>=to) continue;
   const key=item.userId||item.submittedBy;
   scores.set(key,(scores.get(key)||0)+Math.max(0,Number(item.xp)||0));
  }
  const sorted=[...scores].sort((a,b)=>b[1]-a[1]);
  if(!sorted.length||sorted[0][1]===0) return '';
  return sorted.filter(x=>x[1]===sorted[0][1]).map(([id])=>members.find(m=>m.user_id===id)?.display_name||approved.find(x=>(x.userId||x.submittedBy)===id)?.submittedBy||'Familjemedlem').sort((a,b)=>a.localeCompare(b,'sv')).join(' & ');
 };
 return [{icon:'sun',label:'Gårdagens vinnare',name:winner(today-1,today)},{icon:'calendar',label:'Förra veckans vinnare',name:winner(weekStart-7,weekStart)},{icon:'trophy',label:'Förra säsongens vinnare',name:winner(previousSeasonStart,seasonStart)}];
}
function winnersMarkup(winners){return `<section class="ranking-winners" aria-label="Vinnare"><details class="card ranking-history" data-player-disclosure="ranking-history"><summary>Tidigare vinnare</summary><div>${winners.map(w=>`<article><span class="icon-tile" data-tone="${w.icon}">${uiIcon(w.icon)}</span><small>${esc(w.label)}</small><b>${esc(w.name)}</b></article>`).join('')}</div></details></section>`}
const rankingPrizePeriods={
 day:{field:'day_prize',label:'Dagens pris',icon:'sun'},
 week:{field:'week_prize',label:'Veckans pris',icon:'calendar'},
 season:{field:'season_prize',label:'Säsongspriset',icon:'trophy'}
};
function rankingPrizeSpotlight(prizes,period){
 const {field,label,icon}=rankingPrizePeriods[period]||rankingPrizePeriods.season;
 const text=String(prizes[field]??'').trim();
 const prize=/^inget pris[.]?$/i.test(text)?'':text;
 const canSet=Boolean(state.role==='admin'&&window.remoteFamily?.familyId&&!window.demoSandbox?.active);
 const season=period==='season';
 const {atDay,keyOfDay}=window.familyCalendar;
 const finalDay=season?rankingSeasonBounds().to-1:null;
 const formattedDay=season?new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(atDay(finalDay)):'';
 return `<section class="ranking-prize-spotlight ${prize?'':'is-unset'}" data-prize-period="${period}" aria-labelledby="ranking-active-prize">
   <span class="ranking-spotlight-icon" aria-hidden="true">${uiIcon(icon)}</span>
   <div class="ranking-prize-copy"><span id="ranking-active-prize">${label}</span>
    <h2>${prize?esc(prize):'Inget pris valt för den här perioden'}</h2>
    ${season?`<p class="ranking-prize-deadline">Sista dagen: <time datetime="${keyOfDay(finalDay)}">${esc(formattedDay)}</time></p>`:''}
    ${!prize&&canSet?`<button type="button" class="filter-tab ranking-edit-prize" data-view="admin" data-ranking-prize-field="${field}">Välj pris</button>`:''}
   </div>
 </section>`;
}
function rankingView(){
 const ctx=rankingContext(currentRankingPeriod);
 const top=ctx.members.filter(member=>member.rank===1);
 const names=new Intl.ListFormat('sv-SE').format(top.map(member=>member.name));
 const prizes=window.remoteFamily?.prizes||state.rankingPrizes||{};
 const winners=rankingWinners().filter(w=>w.name);
 const periods=[['day','Dag'],['week','Vecka'],['season','Säsong']];
 const leader=top.length>1?`<span class="ranking-leader"><span aria-hidden="true">${uiIcon('medal')}</span><b>Delad ledning: ${esc(names)}</b></span>`:'';
 return `<div class="ranking-page">
   <header class="app-section-heading ranking-page-head"><h1 class="page-title">Familjeranking</h1></header>
   <div class="ranking-period-tabs" role="group" aria-label="Välj rankingperiod">${periods.map(([key,label])=>`<button type="button" class="filter-tab ${currentRankingPeriod===key?'active':''}" aria-pressed="${currentRankingPeriod===key}" data-ranking-period="${key}">${label}</button>`).join('')}</div>
   ${rankingPrizeSpotlight(prizes,currentRankingPeriod)}
   <div class="ranking-layout ranking-layout-compact">
     <section class="card ranking-card">
       <div class="section-head"><h2>${ctx.title}</h2><span class="level-chip">${esc(ctx.label)}</span></div>
       ${ctx.empty?`<div class="ranking-empty-panel"><span class="icon-tile">${uiIcon('medal')}</span><div><h3>Ingen leder ännu</h3></div></div>`:`<div role="list" aria-label="Placeringar">${ctx.members.map(m=>`<div class="ranking-row" role="listitem"><span class="rank-number">${m.rank??'–'}</span><span class="rank-avatar">${m.avatar}</span><div class="rank-info"><b>${esc(m.name)} ${m.userId===ctx.selfId?'<small class="ranking-self">Du</small>':''}</b>${m.rank===null?'<small>Inga poäng än</small>':''}</div><div class="rank-score">${m.score.toLocaleString('sv-SE')} <small>XP</small></div></div>`).join('')}</div>`}
       <div class="ranking-period-note">${leader}<span>XP räknas när sysslan godkänns.</span>${ctx.reset?`<span>${esc(ctx.reset)}</span>`:''}<span>Lika många XP ger delad placering.</span></div>
     </section>
   </div>
   ${winners.length?winnersMarkup(winners):''}
 </div>`;
}
function profileAwardsCard() {
  const done = state.completed.length;
  const awards = state.profileAwards || [
    ['sprout', 'Första steget', 'Ett godkänt uppdrag', done >= 1],
    ['flame', 'På gång!', 'Fem dagars svit', (state.bestDemoStreak ?? state.streak) >= 5],
    ['paw', 'Ny vän', 'Hitta en varelse', state.creatures.length > 0],
    ['star', 'Guldstjärna', 'Tio godkända uppdrag', done >= 10]
  ];
  return `<details class="card achievement-card profile-awards" data-player-disclosure="profile-awards">
    <summary><span>Utmärkelser</span><small>${awards.filter(award => award[3]).length} av ${awards.length} upplåsta</small></summary>
    <div class="achievement-grid">${awards.map(([icon, title, condition, unlocked]) =>
      `<div class="achievement"><span class="icon-tile" data-tone="${icon}" data-locked="${!unlocked}">${uiIcon(icon)}</span>
        <b>${esc(title)}</b><small>${esc(condition)}</small><small class="award-state" data-unlocked="${unlocked}">${unlocked ? 'Upplåst' : 'Låst'}</small></div>`
    ).join('')}</div></details>`;
}
const noticeDate = new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Stockholm'});
const dateForNotice = (time) => Number.isFinite(time) ? noticeDate.format(time) : '';
function noticeMetadata(time,tag='',unread=false){
 const visibleTime=dateForNotice(time);
 const datetime=visibleTime?new Date(time).toISOString():'';
 const sender=tag?`<span class="notice-sender">${esc(tag)}</span>`:'';
 const status=unread?'<span class="notice-unread-label">Oläst</span>':'';
 const date=datetime?`<time datetime="${datetime}">${esc(visibleTime)}</time>`:'';
 const pieces=[sender,status,date].filter(Boolean);
 return pieces.length?`<small class="notice-meta">${pieces.join(' <span aria-hidden="true">·</span> ')}</small>`:'';
}
function notificationActions(){
 if(state.role!=='admin') return [];
 const live=window.remoteFamily?.familyId&&!window.demoSandbox?.active;
 const sort=(a,b)=>(a.at||0)-(b.at||0);
 const tasks=state.questSubmissions.filter(s=>s.status==='pending_approval'&&s.kind!=='curse').map(s=>({id:s.id,kind:'quest',title:s.questTitle,by:s.submittedBy,at:s.submittedAt}));
 const curses=state.curses.filter(c=>c.status==='pending').map(c=>({id:c.id,kind:'curse',title:c.name||c.task,by:c.submittedBy,at:c.submittedAt}));
 return [...curses,...tasks,...(live?window.familyAbilityNoticeActions?.()||[]:[])].sort(sort);
}
const recentNotifications=()=>[...state.notifications].sort((a,b)=>b.createdAt-a.createdAt).slice(0,20);
function updateNotificationBell(){
 const bell=document.querySelector('.notification-button');
 if(!bell) return;
 const pending=notificationActions().length;
 for(const badge of document.querySelectorAll('[data-approval-count]')){
  badge.textContent=pending>99?'99+':pending||'';
  badge.hidden=!pending;
  const shortcut=badge.closest('[data-admin-shortcut="approvals"]');
  if(shortcut)shortcut.setAttribute('aria-label',pending ? `Godkännanden, ${pending} väntar` : 'Godkännanden');
 }
 const unread=recentNotifications().some(n=>!n.readAt);
 bell.querySelector('i')?.toggleAttribute('hidden',!(pending||unread));
 bell.setAttribute('aria-label', ['Aviseringar',pending?`${pending} behöver svar`:'',unread?'olästa nyheter':''].filter(Boolean).join(', '));
}
function showNotifications({ existingOnly=false }={}){
 const root=document.getElementById('modal-root');
 const notices=recentNotifications();
 const actions=notificationActions();
 let dialog=root.querySelector('.notifications-dialog');
 if(!dialog){
  if(existingOnly||root.firstElementChild||document.querySelector('dialog[open]')) return;
  const item=document.createElement('dialog');
  item.className='modal notifications-dialog notice-inbox';
  item.setAttribute('aria-labelledby','notifications-title');
  item.innerHTML=`<header class="notice-inbox-header"><h2 id="notifications-title">Aviseringar</h2><button type="button" class="modal-close" data-notifications-close aria-label="Stäng aviseringar" autofocus>${uiIcon('close')}</button></header><div class="notice-view-switch" role="group" aria-label="Typ av avisering"></div><p class="notice-read-error" data-notice-read-error role="alert"></p><div class="notice-inbox-body"></div>`;
  root.append(item);
  dialog=item;
  dialog.addEventListener('close',()=>{
   // The native close event is queued; a quick reopen can precede it.
   if(dialog.open)return;
   dialog.remove();
   if(!dialog.dataset.navigating&&!root.firstElementChild&&!document.querySelector('dialog[open]')) document.querySelector('.notification-button')?.focus({preventScroll:true});
  });
  dialog.addEventListener('click',event=>{
   if(event.target.closest('[data-notifications-close]')) dialog.close();
   if(event.target===dialog){
    const bounds=dialog.getBoundingClientRect();
    if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom) dialog.close();
   }
   const view=event.target.closest('[data-notice-view]');
   if(view&&dialog.dataset.noticeView!==view.dataset.noticeView){
    dialog.dataset.noticeView=view.dataset.noticeView;
    showNotifications({existingOnly:true});
   }
   const action=event.target.closest('[data-notification-action]');
   if(action) navigateFromNotice(action,dialog);
  });
 }
 const isAdmin=state.role==='admin';
 const unread=notices.filter(n=>!n.readAt).length;
 if(!dialog.open&&!existingOnly){
  dialog.dataset.noticeView=isAdmin&&actions.length?'actions':'news';
  dialog.querySelector('[data-notice-read-error]').textContent='';
 }
 const view=isAdmin&&dialog.dataset.noticeView==='actions'?'actions':'news';
 dialog.querySelector('[data-notice-read-error]').hidden=view!=='news';
 const switcher=dialog.querySelector('.notice-view-switch');
 switcher.hidden=!isAdmin;
 const labels=[['actions','Behöver svar',actions.length],['news','Senaste nytt',unread]];
 if(!switcher.childElementCount) switcher.innerHTML=labels.map(([key,label])=>`<button type="button" data-notice-view="${key}"><span>${label}</span><small hidden aria-hidden="true"></small></button>`).join('');
 for(const [key,label,count] of labels){
  const button=switcher.querySelector(`[data-notice-view="${key}"]`);
  button.setAttribute('aria-pressed',String(key===view));
  button.setAttribute('aria-label',count?`${label}, ${count} ${key==='actions'?'väntar':count===1?'oläst':'olästa'}`:label);
  const badge=button.querySelector('small');
  badge.hidden=!count;
  badge.textContent=String(count);
 }
 const body=dialog.querySelector('.notice-inbox-body');
 const empty=(icon,title)=>`<div class="notice-empty"><span aria-hidden="true">${uiIcon(icon)}</span><b>${title}</b></div>`;
 const markup=view==='actions'
  ? `<section class="notice-inbox-section" aria-label="Behöver svar">${actions.length?actions.map(a=>`<button class="notice-row notice-action" type="button" data-notification-action="${esc(a.kind)}" data-action-id="${esc(a.id)}"><span aria-hidden="true">${uiIcon(a.kind==='ability'?'sparkle':'check')}</span><span class="notice-action-text"><b>${esc(a.title||'Uppdrag')}</b>${noticeMetadata(a.at,a.by)}</span><span class="notice-action-link" aria-hidden="true">›</span></button>`).join(''):empty('check','Inget behöver svar just nu.')}</section>`
  : `<section class="notice-inbox-section" aria-labelledby="latest-news-title"><div class="notice-news-heading"><h3 id="latest-news-title" tabindex="-1">Senaste nytt</h3>${unread?`<button type="button" class="notice-mark-read" data-mark-notifications-read>${unread===1?'Markera som läst':'Markera alla som lästa'}</button>`:''}</div>${notices.length?notices.map(n=>`<div class="notice-row"${n.readAt?'':' data-unread'}><span aria-hidden="true">${uiIcon('sparkle')}</span><div><b>${esc(n.message)}</b>${noticeMetadata(n.createdAt,'',!n.readAt)}</div></div>`).join(''):empty('sparkle','Inga nyheter ännu.')}</section>`;
 // Keep the open view and keyboard position when live data updates.
 if(body._noticeMarkup!==markup){
  const active=body.contains(document.activeElement)?document.activeElement:null;
  const scroll=body.dataset.noticeView===view?body.scrollTop:0;
  body.innerHTML=markup;
  body._noticeMarkup=markup;
  body.dataset.noticeView=view;
  body.scrollTop=scroll;
  if(active){
   const heading=body.querySelector('#latest-news-title');
   const next=active.id==='latest-news-title'?heading
    :active.hasAttribute('data-mark-notifications-read')?(body.querySelector('[data-mark-notifications-read]')||heading)
    :Array.from(body.querySelectorAll('[data-notification-action]')).find(el=>el.dataset.actionId===active.dataset.actionId&&el.dataset.notificationAction===active.dataset.notificationAction);
   (next||(isAdmin?switcher.querySelector('[aria-pressed="true"]'):null)||dialog.querySelector('[data-notifications-close]')).focus({preventScroll:true});
  }
 }
 const mark=body.querySelector('[data-mark-notifications-read]');
 if(mark) mark.setAttribute('aria-disabled',String(dialog.dataset.noticeReadPending==='1'));
 if(!dialog.open&&!existingOnly){dialog.showModal();dialog.querySelector('[data-notifications-close]').focus({preventScroll:true});}
}
function navigateFromNotice(button,dialog){
 const action=notificationActions().find(a=>a.kind===button.dataset.notificationAction&&a.id===button.dataset.actionId);
 if(action) dialog.dataset.navigating='1';
 dialog.close();
 if(!action) return;
 openAdminApprovals({focus:false,returnFocus:'.notification-button'});
 // The live ability rows are injected after render; wait for its mutation hooks.
 requestAnimationFrame(()=>{
  const ability=action.kind==='ability';
  const selector=ability?'[data-ability-request]':'[data-approval-key]';
  const target=[...document.querySelectorAll(selector)].find(el=>ability?el.dataset.abilityRequest===action.id:el.dataset.approvalKey===`${action.kind}:${action.id}`);
  const heading=document.getElementById(ability?'admin-ability-requests-title':'admin-inbox-title');
  const focus=(ability?target:target?.querySelector('button'))||heading;
  focus?.scrollIntoView?.({block:'center'});
  focus?.focus({preventScroll:true});
 });
}
document.addEventListener('click',event=>{
 if(window.remoteFamily?.familyId&&!window.demoSandbox?.active) return;
 const mark=event.target.closest('[data-mark-notifications-read]');
 if(mark){
  const now=Date.now();
  state.notifications=state.notifications.map(n=>n.readAt?n:{...n,readAt:now});
  save();updateNotificationBell();showNotifications({existingOnly:true});
 }
});
window.updateNotificationBell=updateNotificationBell;
window.showNotifications=showNotifications;
function profileView(){
 const remote=window.remoteFamily;
 const best=remote?.familyId&&!window.demoSandbox?.active ? remote.streakInputs?.best : state.bestDemoStreak;
 const streakRecord=Number.isInteger(best)&&best>0
   ? `<small class="profile-streak-note" data-profile-streak-record>Rekord: ${best} ${best===1?'dag':'dagar'}</small>` : '';
 return `<header class="app-section-heading"><h1 class="page-title">Min profil</h1></header>
 <div class="profile-layout">
  <section class="card profile-card" aria-label="Din karaktär">
   <div class="profile-big-avatar">${playerAvatar(currentPlayerAvatar())}</div>
   <h2>Alex Lind</h2><p>Nyfiken upptäckare</p>
   <div class="level-chip">Nivå 8</div>
   ${profileAvatarPicker()}
   <div class="profile-level-progress"><div class="xp-label"><span>Nästa nivå</span><b>${state.xp} / ${state.xpNext} XP</b></div><div class="progress"><span style="width:${xpPercent()}%"></span></div></div>
   <div class="profile-stats"><div><b>${state.completed.length}</b><small>Klara sysslor</small></div><div><b data-profile-streak-count>${currentStreakView().count}</b><small>Dagars svit</small><small class="profile-streak-note" data-profile-streak-note hidden></small>${streakRecord}</div><div><b>${state.creatures.length}</b><small>Vänner</small></div></div>
  </section>
  ${profileAwardsCard()}
 </div>
 <section class="card family-card admin-profile-link profile-secondary"><div class="section-head"><h2>Administration</h2><span class="admin-role-chip">ADMINISTRATÖR</span></div><p>Du är admin i demoläget.</p><button class="primary-button" data-view="admin">Öppna adminpanelen</button></section>
 <section class="card family-card profile-secondary"><div class="section-head"><h2>Om den här appen</h2></div><p class="profile-storage-note" data-profile-storage>Det här läget sparar sysslor och belöningar i webbläsaren.</p><button class="filter-tab" id="reset-game">Börja om äventyret</button></section>`}

function localApproverOptions(){return ['Robin','Sam'].map(name=>`<option value="${esc(name)}">${esc(name)} · admin</option>`).join('')}
let adminQuickReturn=null, adminQuickMode='', adminQuickBank=false;
window.setAdminQuickBank=on=>{
 if(state.role!=='admin'||currentView!=='admin'||adminQuickMode!=='create'||!window.remoteFamily?.familyId||window.demoSandbox?.active)return false;
 adminQuickBank=Boolean(on);
 const heading=document.querySelector('[data-admin-quick-mode="create"]');
 if(heading)heading.dataset.quickAssignment=adminQuickBank?'bank':'person';
 return true;
};
let selectedAdminSection='week', selectedPlanningWeek='week', selectedAdminMore='family';
const adminSectionGroups={inbox:'inbox',week:'planner',next:'planner',bank:'bank',family:'more',creatures:'more',prizes:'more',tools:'more'};
const adminRejectionDrafts=new Map();
function adminSectionPicker(){
 const live=Boolean(window.remoteFamily?.familyId&&!window.demoSandbox?.active);
 if(!live&&['next','family','prizes'].includes(selectedAdminSection)) selectedAdminSection='week';
 const group=adminSectionGroups[selectedAdminSection];
 const button=(key,label,attr,pressed)=>`<button type="button" ${attr}="${key}" aria-pressed="${pressed}">${label}</button>`;
 const tabs=[['planner','Veckoplan'],['bank','Sysselbanken'],['more','Mer']];
 const weeks=[['week','Denna vecka'],...(live?[['next','Nästa vecka']]:[])];
 const more=[...(live?[['family','Familjen'],['prizes','Rankingpriser']]:[]),['creatures','Varelser'],['tools','Verktyg']];
 return `<nav class="admin-picker admin-workspace" aria-label="Adminpanelens delar" data-section="${selectedAdminSection}" data-group="${group}">
  <div class="admin-main-nav" role="group" aria-label="Huvuddel">${tabs.map(([key,label])=>button(key,label,'data-admin-group',key===group)).join('')}</div>
  <div class="admin-week-toolbar">
   <div class="admin-week-nav" role="group" aria-label="Välj vecka">${weeks.map(([key,label])=>button(key,label,'data-admin-section',key===selectedAdminSection)).join('')}</div>
   <button type="button" class="admin-week-add" data-admin-add-weekly aria-expanded="false" hidden><span class="admin-week-add-icon" aria-hidden="true"></span><span data-admin-add-label>Lägg till syssla</span></button>
  </div>
  <div class="admin-subnav admin-more-nav" role="group" aria-label="Fler adminverktyg">${more.map(([key,label])=>button(key,label,'data-admin-section',key===selectedAdminSection)).join('')}</div>
 </nav>`;
}
function adminApprovalRow({kind,id,title,person,at,rewards,submissionId,blocking}){
 const live=Boolean(window.remoteFamily?.familyId&&!window.demoSandbox?.active),key=`${kind}:${id}`;
 const draft=adminRejectionDrafts.get(key);
 const pending=live?window.remoteFamily.adminDecisionPending?.(submissionId||id):null;
 const disabled=pending?' disabled':'';
 const when=Number.isFinite(at)?new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Stockholm'}).format(at):'';
 const action=(value)=>kind==='curse'?`data-curse-decision="${value}" data-curse-id="${esc(id)}"${submissionId?` data-submission="${esc(submissionId)}"`:''}`:`data-quest-decision="${value}" data-submission="${esc(id)}"`;
 return `<article class="approval-row admin-approval-task ${blocking?'admin-approval-blocking':''}" tabindex="-1" aria-label="${esc([title,person].filter(Boolean).join(' · '))}" data-approval-key="${esc(key)}"${pending?' aria-busy="true"':''}>
  <div class="admin-list-copy">${blocking?'<span class="admin-blocking-label">Blockerar andra uppdrag</span>':''}<b>${esc(title)}</b>
   <small>${esc([person,when].filter(Boolean).join(' · '))}</small><small>${esc(rewards)}</small></div>
  ${live?'':`<label class="admin-demo-decider">Beslut av<select class="approval-admin" data-approver>${localApproverOptions()}</select></label>`}
  <div class="admin-approval-actions"><button type="button" class="primary-button" ${action('approved')}${disabled}>${pending==='approved'?'Sparar…':'Godkänn'}</button>
   <button type="button" class="filter-tab" data-open-rejection aria-expanded="${Boolean(draft)}"${disabled}>Skicka tillbaka</button></div>
  <div class="admin-rejection" ${draft?'':'hidden'}><label>Anledning <small>(valfritt)</small><textarea data-reason${disabled} rows="2" maxlength="500" placeholder="Vad behöver göras om?">${esc(draft?.reason||'')}</textarea></label>
   <div class="admin-rejection-actions"><button type="button" class="filter-tab" data-cancel-rejection${disabled}>Avbryt</button><button type="button" class="filter-tab admin-remove" ${action('rejected')}${disabled}>${pending==='rejected'?'Sparar…':'Bekräfta'}</button></div></div>
 </article>`;
}
window.clearAdminRejection=key=>adminRejectionDrafts.delete(key);
document.addEventListener('click',event=>{
 const area=event.target.closest('.admin-workspace [data-admin-group], .admin-workspace [data-admin-section]');
 if(area){
  const nav=area.closest('.admin-workspace');
  const group=area.dataset.adminGroup;
  let section=area.dataset.adminSection||(group==='planner'?selectedPlanningWeek:group==='more'?selectedAdminMore:group);
  if(!['inbox','bank'].includes(section)&&!nav.querySelector(`[data-admin-section="${section}"]`)) section=group==='planner'?'week':'creatures';
  selectedAdminSection=section;
  if(adminSectionGroups[section]==='planner') selectedPlanningWeek=section;
  if(adminSectionGroups[section]==='more') selectedAdminMore=section;
  nav.dataset.section=section;nav.dataset.group=adminSectionGroups[section];
  nav.querySelectorAll('[data-admin-group]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.adminGroup===nav.dataset.group)));
  nav.querySelectorAll('[data-admin-section]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.adminSection===section)));
  window.syncAdminWeeklyToolbar?.(nav);
  return;
 }
 const button=event.target.closest('[data-open-rejection],[data-cancel-rejection]');
 if(!button) return;
 const row=button.closest('[data-approval-key]');
 const panel=row?.querySelector('.admin-rejection'),toggle=row?.querySelector('[data-open-rejection]'),field=row?.querySelector('[data-reason]');
 if(!row||!panel||!toggle||!field) return;
 const opening=panel.hidden&&button.hasAttribute('data-open-rejection');
 panel.hidden=!opening; toggle.setAttribute('aria-expanded',String(opening));
 if(opening){adminRejectionDrafts.set(row.dataset.approvalKey,{reason:field.value});field.focus();}
 else{adminRejectionDrafts.delete(row.dataset.approvalKey);field.value='';toggle.focus();}
});
document.addEventListener('input',event=>{
 if(event.target.matches('.admin-rejection [data-reason]')){
  const row=event.target.closest('[data-approval-key]');
  if(row) adminRejectionDrafts.set(row.dataset.approvalKey,{reason:event.target.value});
 }
});
function adminView(){
 if(state.role!=='admin')return `<div class="card empty-note">Du saknar administratörsbehörighet.</div>`;
 const pendingQuests=state.questSubmissions.filter(s=>s.status==='pending_approval'&&s.kind!=='curse');
 const pendingCurses=state.curses.filter(c=>c.status==='pending');
 const active=state.curses.filter(c=>c.status==='active'||c.status==='paused');
 const custom=state.customQuests||[];
 const count=pendingQuests.length+pendingCurses.length;
 const oldest=(a,b)=>(a.submittedAt||0)-(b.submittedAt||0)||String(a.id).localeCompare(String(b.id));
 const queue=[...pendingCurses.sort(oldest).map(c=>adminApprovalRow({kind:'curse',id:c.id,submissionId:c.submissionId,title:c.name||c.task,person:c.submittedBy||'Familjemedlem',at:c.submittedAt,rewards:'Ingen belöning',blocking:true})),
  ...pendingQuests.sort(oldest).map(s=>adminApprovalRow({kind:'quest',id:s.id,title:s.questTitle,person:s.submittedBy,at:s.submittedAt,rewards:`+${s.xp} XP · ${s.tokens} mynt`}))].join('');
 const keepKeys=new Set([...pendingCurses.map(c=>`curse:${c.id}`),...pendingQuests.map(s=>`quest:${s.id}`)]);
 for(const key of adminRejectionDrafts.keys()) if(!keepKeys.has(key)) adminRejectionDrafts.delete(key);
 const heading=adminQuickMode==='create'?'Lägg till en syssla':adminQuickMode==='next'?'Planera nästa vecka':adminQuickMode==='approvals'?'Godkännanden':'Adminpanel';
 const returnButton=adminQuickMode?`<button class="admin-quick-back" type="button" data-admin-quick-back><span aria-hidden="true">‹</span> Tillbaka</button>`:'';
 return `<div class="admin-heading admin-compact-heading${adminQuickMode?' admin-quick-heading':''}" data-admin-quick-mode="${adminQuickMode}" data-quick-assignment="${adminQuickBank&&adminQuickMode==='create'?'bank':'person'}">${returnButton}<h1 class="page-title" tabindex="-1">${heading}</h1></div>
  ${adminSectionPicker()}
  <section class="card admin-section admin-inbox" aria-labelledby="admin-inbox-title">
   <div class="section-head"><h2 id="admin-inbox-title" tabindex="-1">Att granska</h2>${count?`<span class="level-chip">${count} väntar</span>`:''}</div>
   ${queue||'<p class="admin-muted">Du har inga sysslor att granska.</p>'}
  </section><section class="card admin-section admin-self-coins"><div class="section-head"><div><h2>Ge mig mynt</h2></div><span class="level-chip">EGET KONTO</span></div><form id="admin-self-token-form" class="admin-token-form"><label>Antal mynt<input name="amount" type="number" min="1" max="1000" value="10" required></label><button class="primary-button" type="submit">Lägg till mynt</button></form></section><section class="card admin-section"><div class="section-head"><h2>Skapa ett familjeuppdrag</h2>${window.remoteFamily?.familyId&&!window.demoSandbox?.active?'':'<span class="level-chip">LOKALT</span>'}</div><form id="admin-create-quest" class="admin-quest-form"><label>Uppdragets namn<input name="title" required maxlength="70" placeholder="Till exempel: Torka av köksbordet"></label><label>Beskrivning<input name="detail" maxlength="90" placeholder="Kök · cirka 10 min"></label><label>XP-belöning<input name="xp" type="number" min="0" max="500" value="30" readonly required></label><label>Myntbelöning<input name="tokens" type="number" min="0" max="100" value="15" readonly required></label><label>Svårighetsgrad<select name="difficulty"><option value="Lätt" selected>Lätt</option><option value="Mellan">Mellan</option><option value="Svår">Svår</option></select></label><button class="primary-button" type="submit">+ Skapa uppdrag</button></form><div class="admin-quest-list">${custom.length?custom.map(q=>`<div class="admin-list-row"><span class="quest-icon green">${choreIcon(q.icon)}</span><b>${esc(q.title)}</b><span>+${q.xp} XP · ${q.tokens} mynt</span></div>`).join(''):'<p class="admin-muted">Egna uppdrag som skapas här visas i uppdragslistan.</p>'}</div></section><section class="card admin-section admin-creature-section"><div class="section-head"><h2>Förbannelser att hantera</h2><span class="level-chip">${active.length} AKTIVA / PAUSADE</span></div>${active.length?active.map(c=>`<div class="admin-list-row"><div class="admin-curse-orb">${uiIcon('curse')}</div><div class="admin-list-copy"><b>${esc(c.name)} · ${esc(c.task)}</b><small>${c.status==='paused'?'Pausad':'Aktiv'} · deadline ${new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(c.deadlineAt))}</small></div><button class="filter-tab" data-curse-pause="${c.id}">${c.status==='paused'?'Återuppta':'Pausa'}</button><button class="filter-tab admin-remove" data-curse-remove="${c.id}">Ta bort</button></div>`).join(''):'<p class="admin-muted">Inga aktiva förbannelser.</p>'}<p class="admin-muted">Pausade förbannelser blockerar inte sysslor. Borttagna förbannelser finns kvar i historiken.</p></section><section class="card admin-section admin-creature-section"><div class="section-head"><h2>Varelsebibliotek</h2><span class="level-chip">50 VANLIGA · 6 FÖRBANNADE</span></div><p class="admin-muted">Se familjens samling och bibliotekets tillgängliga varelser.</p><button class="filter-tab" data-view="varelser">Öppna varelsebiblioteket →</button></section>`}function creatureLibrarySnapshot(root){
 const details=root.querySelector('.creature-library');
 if(!details) return null;
 const input=details.querySelector('[data-library-search]');
 const active=document.activeElement;
 const searchFocused=input===active;
 return {open:details.open,query:input.value,category:details.querySelector('[data-library-category][aria-pressed="true"]')?.dataset.libraryCategory,
  tabsScroll:details.querySelector('.library-tabs').scrollLeft,searchFocused,
  focusedCategory:details.contains(active)?active.dataset.libraryCategory:undefined,
  focusedCreature:details.contains(active)?active.dataset.libraryCreature:undefined,
  clearFocused:details.querySelector('[data-library-search-clear]')===active,
  summaryFocused:details.querySelector(':scope > summary')===active,
  selection:searchFocused?[input.selectionStart,input.selectionEnd,input.selectionDirection]:null};
}
function restoreCreatureLibrary(root,snapshot){
 if(!snapshot) return;
 const details=root.querySelector('.creature-library');
 if(!details) return;
 const input=details.querySelector('[data-library-search]');
 details.open=snapshot.open;
 input.value=snapshot.query;
 if(snapshot.category!=='all'||snapshot.query) window.filterCreatureLibrary(details.querySelector('.library-browser'),snapshot.category);
 details.querySelector('.library-tabs').scrollLeft=snapshot.tabsScroll;
 if(document.querySelector('dialog[open]')) return;
 if(snapshot.summaryFocused){
  details.querySelector(':scope > summary')?.focus({preventScroll:true});
 }else if(snapshot.searchFocused && snapshot.open){
  input.focus({preventScroll:true});
  if(snapshot.selection)input.setSelectionRange(...snapshot.selection);
 }else if(snapshot.focusedCategory && snapshot.open){
  [...details.querySelectorAll('[data-library-category]')].find(button=>button.dataset.libraryCategory===snapshot.focusedCategory)?.focus({preventScroll:true});
 }else if(snapshot.open && (snapshot.focusedCreature || snapshot.clearFocused)){
  const target=snapshot.clearFocused?details.querySelector('[data-library-search-clear]'):
   [...details.querySelectorAll('[data-library-creature]')].find(button=>button.dataset.libraryCreature===snapshot.focusedCreature);
  (target?.getClientRects().length?target:input).focus({preventScroll:true});
 }
}
function capturePlayerDisclosures(root){
 window.captureLiveHomeFeedDisclosure?.();
 const active=document.activeElement;
 return new Map([...root.querySelectorAll('details[data-player-disclosure]')].map(details=>[
  details.dataset.playerDisclosure,
  {open:details.open,focus:details.querySelector(':scope > summary')===active}
 ]));
}
function restorePlayerDisclosures(root,snapshot){
 for(const details of root.querySelectorAll('details[data-player-disclosure]')){
  const saved=snapshot.get(details.dataset.playerDisclosure);
  if(!saved)continue;
  details.open=saved.open;
  if(saved.focus)details.querySelector(':scope > summary')?.focus({preventScroll:true});
 }
}
const bankJumpFocusKeys=['data-bank-reservation-id','data-bank-quest-target'];
const playerFocusKeys=['data-ranking-period','data-quest-group','data-filter','data-quest-workspace',...bankJumpFocusKeys];
function capturePlayerViewFocus(root){
 const active=document.activeElement;
 if(!root.contains(active)||!active.matches('.ranking-period-tabs button,.quest-status-filter,.quest-difficulty-filters button,.quest-workspace-tab,[data-bank-reservation-id],[data-bank-quest-target]'))return null;
 const key=playerFocusKeys.find(attribute=>active.hasAttribute(attribute));
 return key?[key,active.getAttribute(key)]:null;
}
function restorePlayerViewFocus(root,snapshot){
 if(!snapshot||document.querySelector('dialog[open]'))return;
 const [key,value]=snapshot;
 const target=[...root.querySelectorAll(`[${key}]`)].find(element=>element.getAttribute(key)===value);
 if(bankJumpFocusKeys.includes(key)){
  if(currentView!=='uppdrag')return;
  if(target?.getClientRects().length){
   target.setAttribute('tabindex','-1');
   target.focus({preventScroll:true});
  }else root.querySelector('[data-quest-workspace][aria-pressed="true"]')?.focus({preventScroll:true});
 }else target?.focus({preventScroll:true});
}
const adminQuickTrigger=document.querySelector('.admin-quick-trigger');
const adminQuickActions=document.getElementById('admin-quick-actions');
const adminQuickBackground=[...document.querySelectorAll('#view-root,.topbar')];
const adminQuickMobile=window.matchMedia('(max-width:760px)');
const adminQuickIsOpen=()=>adminQuickTrigger?.getAttribute('aria-expanded')==='true';
let adminQuickCloseTimer=0;
function finishAdminQuickClose(){
 if(!adminQuickActions||adminQuickIsOpen())return;
 clearTimeout(adminQuickCloseTimer);
 adminQuickActions.hidden=true;
 adminQuickActions.removeAttribute('data-closing');
}
function setAdminQuickExpanded(open,{focus=false,animate=false}={}){
 if(!adminQuickTrigger||!adminQuickActions) return;
 if(open&&(!adminQuickMobile.matches||state.role!=='admin'||document.querySelector('dialog[open]')))return;
 if(!open&&animate&&!adminQuickIsOpen())return;
 const closing=!open&&animate&&!adminQuickActions.hidden;
 const resuming=open&&adminQuickActions.hasAttribute('data-closing');
 clearTimeout(adminQuickCloseTimer);
 // Start an interrupted animation from its current pose instead of jumping to an endpoint.
 const elements=[adminQuickActions,...adminQuickActions.querySelectorAll('[data-admin-shortcut]')];
 const snapshot=closing||resuming?elements.map(el=>{
  const style=getComputedStyle(el);
  return [style.opacity,style.transform];
 }):null;
 for(const [index,el] of elements.entries()){
  el.style.removeProperty('--quick-start-opacity');
  el.style.removeProperty('--quick-start-transform');
  if(snapshot){
   el.style.setProperty('--quick-start-opacity',snapshot[index][0]);
   el.style.setProperty('--quick-start-transform',snapshot[index][1]);
  }
 }
 if(!open&&(focus||adminQuickActions.contains(document.activeElement)))adminQuickTrigger.focus({preventScroll:true});
 adminQuickActions.inert=!open;
 for(const background of adminQuickBackground)background.inert=open;
 adminQuickActions.toggleAttribute('data-closing',closing);
 adminQuickActions.hidden=!open&&!closing;
 adminQuickTrigger.setAttribute('aria-expanded',String(open));
 if(open&&focus)adminQuickActions.querySelector('button:not([hidden])')?.focus({preventScroll:true});
 if(closing)adminQuickCloseTimer=window.setTimeout(finishAdminQuickClose,390);
}
adminQuickMobile.addEventListener('change',event=>{
 if(event.matches||!adminQuickActions||adminQuickActions.hidden)return;
 const active=document.activeElement;
 // The media rule can hide the mobile controls before the browser delivers this event.
 const lostFocus=active===document.body||active===document.documentElement;
 const restoreFocus=adminQuickActions.contains(active)||active===adminQuickTrigger||(adminQuickIsOpen()&&lostFocus);
 setAdminQuickExpanded(false);
 if(restoreFocus)document.querySelector('.sidebar [aria-current="page"],.sidebar .nav-item.active')?.focus({preventScroll:true});
});
adminQuickActions?.addEventListener('animationend',event=>{
 if(event.target!==adminQuickActions||event.animationName!=='admin-shortcut-backdrop-out')return;
 if(adminQuickActions.getAnimations?.().some(a=>a.animationName===event.animationName&&a.playState==='running'))return;
 finishAdminQuickClose();
});
function syncAdminQuickNav(){
 const admin=state.role==='admin';
 if(adminQuickTrigger)adminQuickTrigger.hidden=!admin;
 const approvalsNav=document.querySelector('[data-open-admin-approvals]');
 if(approvalsNav){
  approvalsNav.hidden=!admin;
  const active=admin&&currentView==='admin'&&adminQuickMode==='approvals';
  approvalsNav.classList.toggle('active',active);
  if(active)approvalsNav.setAttribute('aria-current','page');
  else approvalsNav.removeAttribute('aria-current');
 }
 const member=document.querySelector('.member-mobile-item');
 if(member)member.hidden=admin;
 const next=adminQuickActions?.querySelector('[data-admin-shortcut="next"]');
 if(next)next.hidden=!window.remoteFamily?.familyId||Boolean(window.demoSandbox?.active);
 if(!admin){setAdminQuickExpanded(false);adminQuickMode='';adminQuickReturn=null;}
}
function captureAdminQuickOrigin(returnFocus){
 if(!adminQuickMode)adminQuickReturn={view:currentView,section:selectedAdminSection,scrollY:window.scrollY,returnFocus,disclosures:capturePlayerDisclosures(document.getElementById('view-root'))};
}
function openAdminApprovals({focus=true,returnFocus}={}){
 if(state.role!=='admin')return;
 captureAdminQuickOrigin(returnFocus);
 adminQuickMode='approvals';selectedAdminSection='inbox';currentView='admin';
 setAdminQuickExpanded(false);render();
 if(focus)focusAdminDestination();
}
window.openAdminApprovals=openAdminApprovals;
document.querySelector('[data-open-admin-approvals]')?.addEventListener('click',()=>openAdminApprovals({returnFocus:'.admin-approvals-nav'}));
function focusAdminDestination(){
 window.scrollTo({top:0,left:0,behavior:'instant'});
 const target=document.querySelector('#view-root h1');
 target?.setAttribute('tabindex','-1');
 target?.focus({preventScroll:true});
}
// A pointer tap on an already keyboard-focused control should not keep its ring.
adminQuickTrigger?.addEventListener('pointerdown',()=>adminQuickTrigger.setAttribute('data-pointer-focus',''));
for(const event of ['blur','keydown'])adminQuickTrigger?.addEventListener(event,()=>adminQuickTrigger.removeAttribute('data-pointer-focus'));
adminQuickTrigger?.addEventListener('click',event=>{
 const open=!adminQuickIsOpen();
 setAdminQuickExpanded(open,{focus:event.detail===0,animate:true});
});
function openAdminPlanning(choice,{focus=true,returnFocus='.admin-quick-trigger'}={}){
 if(state.role!=='admin'||!['create','next'].includes(choice))return false;
 if(choice==='next'&&(!window.remoteFamily?.familyId||window.demoSandbox?.active))return false;
 captureAdminQuickOrigin(returnFocus);
 adminQuickMode=choice;
 adminQuickBank=false;
 selectedAdminSection=choice==='create'?'week':'next';
 selectedPlanningWeek=selectedAdminSection;
 currentView='admin';
 setAdminQuickExpanded(false);
 render();
 if(focus)focusAdminDestination();
 return true;
}
window.openAdminCreateChore=options=>openAdminPlanning('create',options);
adminQuickActions?.addEventListener('click',event=>{
 const shortcut=event.target.closest('[data-admin-shortcut]');
 if(!adminQuickIsOpen())return;
 if(!shortcut){setAdminQuickExpanded(false,{focus:event.detail===0,animate:true});return;}
 if(state.role!=='admin'||shortcut.hidden)return;
 const choice=shortcut.dataset.adminShortcut;
 if(choice==='approvals'){openAdminApprovals({returnFocus:'.admin-quick-trigger'});return;}
 if(choice==='create'||choice==='next'){openAdminPlanning(choice);return;}
 adminQuickMode='';adminQuickBank=false;adminQuickReturn=null;
 selectedAdminSection='week';currentView='admin';
 setAdminQuickExpanded(false);
 render();focusAdminDestination();
});
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||!adminQuickIsOpen()||document.querySelector('dialog[open]'))return;
 event.preventDefault();
 setAdminQuickExpanded(false,{focus:true,animate:true});
});
window.matchMedia('(max-width:760px)').addEventListener('change',()=>setAdminQuickExpanded(false));
function render(){syncAdminQuickNav();window.beforeAdminComposerRender?.();state.creatures.forEach(c=>{if(c.cooldownUntil&&Date.now()>=c.cooldownUntil)c.ready=true});const root=document.getElementById('view-root');const library=currentView==='varelser'?creatureLibrarySnapshot(root):null;const disclosures=capturePlayerDisclosures(root);const avatarPicker=currentView==='profil'?captureAvatarPicker(root):null;const viewFocus=capturePlayerViewFocus(root);const views={hem:home,uppdrag:questsView,varelser:creaturesView,ranking:rankingView,profil:profileView,admin:adminView};root.innerHTML=views[currentView]();restoreCreatureLibrary(root,library);restorePlayerDisclosures(root,disclosures);restoreAvatarPicker(root,avatarPicker);restorePlayerViewFocus(root,viewFocus);scheduleQuestDeadlineRender();const labels={hem:'Översikt',uppdrag:'Uppdrag',varelser:'Varelser',ranking:'Familjeranking',profil:'Min profil',admin:'Adminpanel'};document.getElementById('crumb-label').textContent=labels[currentView];document.querySelectorAll('[data-view]').forEach(b=>{const selected=b.dataset.view===currentView&&!(currentView==='admin'&&adminQuickMode==='approvals');b.classList.toggle('active',selected);if(b.matches('.main-nav button,.mobile-nav button,.admin-nav-item')){if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}});renderStreakIndicator();updateNotificationBell();showNotifications({existingOnly:true});if(window.applySeasonLabels)window.applySeasonLabels();}
const modalRoot = document.getElementById('modal-root');
let appModalReturn = null;
const modalReturnKeys = [
 'data-library-creature','data-ability','data-chest','data-edit-current-weekly-chore',
 'data-edit-planned-chore','data-edit-weekly-group','data-edit-bank-chore',
];
new MutationObserver(() => {
 if(!appModalReturn || modalRoot.querySelector('.app-modal-surface[open]')) return;
 const {element,key,value,view}=appModalReturn;
 appModalReturn=null;
 if(document.querySelector('dialog[open]') || modalRoot.children.length || document.querySelector('.app-shell')?.hidden) return;
 if(document.activeElement!==document.body && document.activeElement!==document.documentElement) return;
 const replacement=key && [...document.querySelectorAll(`[${key}]`)].find(node=>node.getAttribute(key)===value && !node.disabled && node.getClientRects().length);
 const fallback=[...document.querySelectorAll(`[data-view="${view}"]`)].find(node=>node.getClientRects().length);
 const target=element?.isConnected && !element.disabled && element.getClientRects().length ? element : replacement || fallback;
 target?.focus({preventScroll:true});
}).observe(modalRoot,{childList:true});
function closeAppModal(){
 modalRoot.querySelector('.app-modal-surface[open]')?.close();
 modalRoot.replaceChildren();
}
function openModal(html){
 const current=modalRoot.querySelector('.app-modal-surface[open]');
 if(!current){
  const element=document.activeElement, key=modalReturnKeys.find(attr=>element?.hasAttribute(attr));
  appModalReturn={element,key,value:key?element.getAttribute(key):null,view:currentView};
 }
 const dialog=document.createElement('dialog');
 dialog.className='modal-backdrop app-modal-surface';
 dialog.innerHTML=`<div class="modal">${html}</div>`;
 const heading=dialog.querySelector('h2,h1');
 if(heading){
  heading.id ||= 'app-modal-title';
  dialog.setAttribute('aria-labelledby',heading.id);
 }else dialog.setAttribute('aria-label','Information');
 dialog.querySelectorAll('.modal-close').forEach(button=>{
  button.type='button';
  if(!button.hasAttribute('aria-label')) button.setAttribute('aria-label','Stäng');
 });
 const initial=dialog.querySelector('.modal-close,button[data-close]');
 initial?.setAttribute('autofocus','');
 dialog.addEventListener('keydown',event=>{
  if(event.key!=='Tab') return;
  const items=[...dialog.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')]
   .filter(el=>!el.matches(':disabled') && el.tabIndex>=0 && el.getClientRects().length);
  const first=items[0],last=items.at(-1),active=document.activeElement;
  if(event.shiftKey && active===first && last){event.preventDefault();last.focus();}
  else if(!event.shiftKey && active===last && first){event.preventDefault();first.focus();}
 });
 dialog.addEventListener('cancel',event=>{
  event.preventDefault();
  if(dialog.isConnected) closeAppModal();
 });
 modalRoot.replaceChildren(dialog);
 dialog.showModal();
}
function showCreatureDetails(id){const c=[...creatureDefinitions,...cursedCreatureDefinitions].find(item=>item.id===id);if(!c)return;const found=c.isCursed?(state.curses.some(x=>x.name===c.name)||state.curseHistory.some(x=>x.name===c.name)):state.creatures.some(x=>x.name===c.name&&!x.isCursed);const drop=c.isCursed?`Träkista ${c.drops.wooden}% · Silverkista ${c.drops.silver}% · Guldkista ${c.drops.gold}% · Diamantkista ${c.drops.diamond}%`:`Träkista ${c.dropChanceWooden.toFixed(c.dropChanceWooden===1.875?3:2)}% per kista`;const cooldown=c.isCursed?`Deadline: ${c.deadlineHours} timmar · Ger inga belöningar`:(c.cooldownHours?`Kraften vilar i ${c.cooldownHours} timmar efter användning.`:'Kraften kan användas en gång.');openModal(`<button class="modal-close" data-close aria-label="Stäng">${uiIcon('close')}</button><div class="creature-detail ${found?'':'is-locked'}"><div class="creature-detail-art">${mascot(c.icon,142,c.palette)}${found?'':`<span>${uiIcon('lock')} Låst</span>`}</div><div class="eyebrow">${c.isCursed?'FÖRBANNELSE':esc(c.label+' · '+c.rarity)}</div><h2>${esc(c.name)}</h2><p>${esc(c.description)}</p>${c.isCursed?`<div class="creature-detail-stat"><b>Förbannelseuppgift</b><span>${esc(c.task||c.ability)}</span></div>`:`<div class="creature-detail-stat"><b>Förmåga</b><span>${esc(c.abilityDescription)}</span></div>`}<div class="creature-detail-stat"><b>${found?'Status':'Upplåsning'}</b><span>${found?'Upplåst i din samling':'Hittas i en av familjens kistor'}</span></div><div class="creature-detail-stat"><b>Chans</b><span>${drop}</span></div><div class="creature-detail-stat"><b>${c.isCursed?'Regel':'Kraft'}</b><span>${cooldown}</span></div><button class="primary-button" data-close>Klart</button></div>`)}function chestOpen(name,price){if(state.tokens<price){toast('Du behöver fler mynt för den kistan 🌱');return}if(!window.demoSandbox?.active)state.tokens-=price;state.chestsOpened++;const creature=drawCreature(name);const duplicate=!creature.isCursed&&state.creatures.some(c=>c.name===creature.name);if(creature.isCursed){const curseId=`curse-${Date.now()}-${Math.random().toString(36).slice(2,6)}`;const now=Date.now();state.curses.push({id:curseId,name:creature.name,task:creature.task,status:'active',activatedAt:now,deadlineAt:now+creature.deadlineHours*3600000,chest:name,isCursed:true});if(creature.stealsTokens)state.tokens=Math.max(0,state.tokens-Math.min(creature.stealsTokens,state.tokens));state.creatures.push({id:curseId,name:creature.name,rarity:creature.label,level:1,ability:creature.task,ready:false,isCursed:true,visualTheme:creature.visualTheme})}else if(duplicate){state.tokens+=creature.rarity==="Common"?5:creature.rarity==="Uncommon"?10:creature.rarity==="Rare"?20:creature.rarity==="Epic"?35:50}else{state.creatures.push({id:`${creature.id}-${Date.now()}`,name:creature.name,rarity:creature.label,rarityKey:creature.rarity,level:1,ability:creature.ability,ready:true,isCursed:false,visualTheme:creature.visualTheme})}save();render();if(creature.isCursed){openModal(`<div class="curse-reveal"><button class="modal-close" data-close>×</button><span class="curse-reveal-word">FÖRBANNELSE!</span><div class="modal-creature">${mascot(creature.icon,126,creature.palette)}</div><span class="rarity cursed-rarity">${creature.label}</span><h2>${creature.name} har vaknat…</h2><p>${creature.description} Uppgift tillagd: <b>${creature.task}</b></p><p class="curse-modal-note">Deadline ${creature.deadlineHours} timmar · Vanliga uppdrag låses tills förbannelsen godkänts.</p><button class="primary-button" data-close>Jag tar mig an det</button></div>`)}else{openModal(`<button class="modal-close" data-close>×</button><span class="modal-chest">${chestIllustration(name,110)}</span><div class="eyebrow">KISTAN ÄR ÖPPNAD!</div><span class="modal-creature">${mascot(creature.icon,122,creature.palette)}</span><span class="rarity">${creature.label}</span><h2>${duplicate?'En vän skickar en hälsning!':`Möt ${creature.name}!`}</h2><p>${duplicate?`Du har redan ${creature.name}, du fick ${creature.rarity==="Common"?5:creature.rarity==="Uncommon"?10:creature.rarity==="Rare"?20:creature.rarity==="Epic"?35:50} mynt i stället.`:`${creature.description} Nedkylning: ${creature.cooldownHours?`${creature.cooldownHours} timmar`:'engångsbruk'}.`}</p><button class="primary-button" data-close>Härligt!</button>`)}}
document.addEventListener('click',e=>{
 const bankLink=e.target.closest('[data-bank-quest-link]');
 if(bankLink){e.preventDefault();focusBankQuest(bankLink.dataset.bankQuestLink);return}
 if(e.target.closest('[data-bank-quest-close]')){
  const id=bankQuestFocus;
  changeQuestWorkspace('bank');
  const link=[...document.querySelectorAll('[data-bank-quest-link]')].find(row=>row.dataset.bankQuestLink===id);
  link?.focus();
  return;
 }
 if(e.target.closest('[data-view],[data-quest-group],[data-filter]'))bankQuestFocus='';
 const newTask=e.target.closest('[data-new-task]');
 if(newTask){
  openAdminPlanning(newTask.dataset.newTask,{returnFocus:'[data-new-task]'});
  return;
 }
 if(e.target.closest('[data-home-admin-review]')){
  openAdminApprovals({returnFocus:'[data-home-admin-review]'});
  return;
 }
 const questViewTab=e.target.closest('[data-quest-workspace]');
 if(questViewTab){
  if(questViewTab.dataset.questWorkspace!==questWorkspace)changeQuestWorkspace(questViewTab.dataset.questWorkspace);
  return;
 }
 const creatureJump=e.target.closest('[data-creature-section]');
 if(creatureJump&&currentView==='varelser'){
  const library=creatureJump.dataset.creatureSection==='bibliotek'?document.querySelector('.creature-library'):null;
  if(library)library.open=true;
  const target=library?.querySelector('summary')||document.getElementById('chest-shop-title');
  if(target){
   if(target.tagName!=='SUMMARY')target.setAttribute('tabindex','-1');
   target.focus({preventScroll:true});
   target.scrollIntoView({block:'start',behavior:'instant'});
  }
  return;
 }
 const quickBack=e.target.closest('[data-admin-quick-back]');
 if(quickBack){
  const origin=adminQuickReturn;
  adminQuickMode='';adminQuickReturn=null;
  currentView=origin?.view||'hem';selectedAdminSection=origin?.section||'week';
  render();
  if(!origin){focusAdminDestination();return;}
  restorePlayerDisclosures(document.getElementById('view-root'),origin.disclosures);
  const returnTarget=(origin.returnFocus&&document.querySelector(origin.returnFocus))||null;
  const target=returnTarget?.getClientRects().length?returnTarget:document.querySelector('#view-root h1');
  if(target?.tagName==='H1')target.setAttribute('tabindex','-1');
  target?.focus({preventScroll:true});
  window.scrollTo({top:origin.scrollY,left:0,behavior:'instant'});
  return;
 }
 const view=e.target.closest('[data-view]');
 if(view){
  e.preventDefault();
  const nextView=view.dataset.view, changed=currentView!==nextView;
  const primaryNav=view.matches('.main-nav button,.mobile-nav button,.admin-nav-item');
  const enteringAdmin=(changed||Boolean(adminQuickMode))&&nextView==='admin';
  adminQuickMode='';adminQuickReturn=null;
  setAdminQuickExpanded(false);
  currentView=nextView;
  if(nextView==='uppdrag')questWorkspace=view.hasAttribute('data-home-bank')?'bank':'mine';
  if(view.hasAttribute('data-home-season-ranking'))currentRankingPeriod='season';
  const prizeField=enteringAdmin&&state.role==='admin'&&Object.values(rankingPrizePeriods).some(period=>period.field===view.dataset.rankingPrizeField)?view.dataset.rankingPrizeField:'';
  if(enteringAdmin)selectedAdminSection=prizeField?'prizes':'week';
  if(prizeField)selectedAdminMore='prizes';
  if(view.hasAttribute('data-home-all')||view.hasAttribute('data-home-planned')||view.hasAttribute('data-home-pending')){
   questStatusFilter=view.hasAttribute('data-home-planned')?'planned':view.hasAttribute('data-home-pending')?'pending':'open';
   questFilter='Alla';
  }
  render();
  const openingAllQuests=view.hasAttribute('data-home-all');
  if(openingAllQuests||enteringAdmin||changed&&primaryNav){
   window.scrollTo({top:0,left:0,behavior:'instant'});
   if(openingAllQuests||enteringAdmin||e.detail===0){
    const heading=document.querySelector('#view-root h1');
    heading?.setAttribute('tabindex','-1');
    heading?.focus({preventScroll:true});
   }
  }
  if(prizeField)requestAnimationFrame(()=>{
    if(currentView!=='admin'||selectedAdminSection!=='prizes')return;
    const prizeForm=document.getElementById('admin-prizes-form');
    const target=e.detail===0?prizeForm?.elements[prizeField]:prizeForm?.closest('section')?.querySelector('h2');
    if(target?.tagName==='H2')target.setAttribute('tabindex','-1');
    target?.focus({preventScroll:true});
  });
  if(view.hasAttribute('data-home-planned')||view.hasAttribute('data-home-pending')){
   const heading=document.querySelector('#quest-results-title');
   heading?.setAttribute('tabindex','-1');
   heading?.focus();
  }
  if(view.hasAttribute('data-home-bank')){
   const bank=document.querySelector('.chore-bank-card');
   const itemId=view.dataset.homeBankItem;
   const reservation=itemId&&bank&&[...bank.querySelectorAll('[data-bank-reservation-id]')].find(card=>card.dataset.bankReservationId===itemId);
   const target=reservation||bank;
   target?.setAttribute('tabindex','-1');
   target?.focus({preventScroll:true});
   if(reservation)reservation.scrollIntoView({block:'center',behavior:'instant'});
   else window.scrollTo({top:0,left:0,behavior:'instant'});
  }
  return;
 }
 const libraryTab=e.target.closest('[data-library-category]');if(libraryTab){window.filterCreatureLibrary(libraryTab.closest('.library-browser'),libraryTab.dataset.libraryCategory);return}const libraryCreature=e.target.closest('[data-library-creature]');if(libraryCreature){showCreatureDetails(libraryCreature.dataset.libraryCreature);return}const period=e.target.closest('[data-ranking-period]');if(period){currentRankingPeriod=period.dataset.rankingPeriod;render();document.querySelector('.ranking-period-tabs [aria-pressed="true"]')?.focus({preventScroll:true});return}const group=e.target.closest('[data-quest-group]');if(group){questStatusFilter=group.dataset.questGroup;render();document.querySelector('#view-root [data-quest-group][aria-pressed="true"]')?.focus({preventScroll:true});return}const f=e.target.closest('[data-filter]');if(f){const fromEmpty=f.hasAttribute('data-clear-quest-filter');questFilter=f.dataset.filter;render();const focus=fromEmpty?document.getElementById('quest-results-title'):document.querySelector('.quest-difficulty-filters [aria-pressed="true"]');if(fromEmpty)focus?.setAttribute('tabindex','-1');focus?.focus({preventScroll:true});return}const q=e.target.closest('[data-quest]');if(q){if(window.curseBlocksQuests(state)){toast('Slutför först alla förbannelseuppgifter! ☠');return}const id=q.dataset.quest,latest=latestQuestSubmission(id);if(latest?.status==='pending_approval'){toast('Uppgiften väntar på klartecken.');return}if(window.demoSandbox?.active||state.started.some(startedId=>String(startedId)===id)||latest?.status==='rejected'){submitQuest(id)}else{state.started.push(id);save();render();toast('Uppdraget är påbörjat. När du är klar trycker du på Markera som klar.')}return}const chest=e.target.closest('[data-chest]');if(chest){chestOpen(chest.dataset.chest,Number(chest.dataset.price));return}const ability=e.target.closest('[data-ability]');if(ability){if(window.remoteFamily?.familyId)return;const c=state.creatures.find(x=>x.id===ability.dataset.ability);if(!c||c.ready===false||c.isCursed)return;const definition=creatureDefinition(c.name);const cooldown=definition?.cooldownHours??24;c.ready=false;if(cooldown===0){state.creatures=state.creatures.filter(x=>x.id!==c.id);toast(`${c.name} har använt sin engångskraft!`)}else{c.cooldownUntil=Date.now()+cooldown*3600000;toast(`${c.name}: ${definition?.abilityDescription||c.ability} · vilar i ${cooldown} timmar.`)}save();render();return}const curseSubmit=e.target.closest('[data-curse-submit]');if(curseSubmit){submitCurseForApproval(curseSubmit.dataset.curseSubmit);return}const questDecision=e.target.closest('[data-quest-decision]');if(questDecision){const row=questDecision.closest('.approval-row'),approver=row.querySelector('[data-approver]')?.value,reason=row.querySelector('[data-reason]')?.value||'';window.clearAdminRejection?.(row.dataset.approvalKey);decideQuestSubmission(questDecision.dataset.submission,approver,questDecision.dataset.questDecision,questDecision.dataset.questDecision==='rejected'?reason:'');return}const curseDecision=e.target.closest('[data-curse-decision]');if(curseDecision){const row=curseDecision.closest('.approval-row'),approver=row.querySelector('[data-approver]')?.value,reason=row.querySelector('[data-reason]')?.value||'';window.clearAdminRejection?.(row.dataset.approvalKey);decideCurse(curseDecision.dataset.curseId,approver,curseDecision.dataset.curseDecision,curseDecision.dataset.curseDecision==='rejected'?reason:'');return}const pause=e.target.closest('[data-curse-pause]');if(pause&&state.role==='admin'){const curse=state.curses.find(c=>c.id===pause.dataset.cursePause&&(c.status==='active'||c.status==='paused'));if(curse){curse.status=curse.status==='paused'?'active':'paused';save();render();toast(curse.status==='paused'?'Förbannelsen är pausad.':'Förbannelsen är återupptagen.')}return}const remove=e.target.closest('[data-curse-remove]');if(remove&&state.role==='admin'){const curse=state.curses.find(c=>c.id===remove.dataset.curseRemove&&(c.status==='active'||c.status==='paused'));if(curse){curse.status='removed';curse.removedAt=Date.now();state.creatures=state.creatures.filter(c=>c.id!==curse.id);state.curseHistory.push({name:curse.name,task:curse.task,action:'removed',at:curse.removedAt});save();render();toast('Förbannelsen har tagits bort av administratör.')}return}if(e.target.closest('.notification-button')){showNotifications();return}const modalClose=e.target.closest('.modal [data-close]');if(modalClose||e.target.classList.contains('modal-backdrop')){closeAppModal();return}if(e.target.closest('#reset-game')){state=defaultState();save();currentView='hem';render();toast('Äventyret har börjat om!') }});
document.addEventListener('submit',e=>{const coinForm=e.target.closest('#admin-self-token-form');if(coinForm){e.preventDefault();if(state.role!=='admin')return;const amount=Math.floor(Number(new FormData(coinForm).get('amount')));if(!Number.isInteger(amount)||amount<1||amount>1000){toast('Ange mellan 1 och 1 000 mynt.');return}state.tokens+=amount;save();render();toast(`${amount} mynt lades till på ditt konto.`);return}const form=e.target.closest('#admin-create-quest');if(!form)return;e.preventDefault();if(state.role!=='admin')return;const data=new FormData(form);const title=String(data.get('title')||'').trim();if(!title)return;const difficulty=String(data.get('difficulty')||'Lätt');const reward=window.choreDifficultyRewards[difficulty]||window.choreDifficultyRewards.Lätt;state.customQuests.push({id:Date.now(),title,detail:String(data.get('detail')||'Familjeuppdrag').trim(),icon:'dish',color:'green',difficulty,xp:reward.xp,tokens:reward.tokens});save();render();toast('Nytt familjeuppdrag skapat!')});

render();






























window.renderGame=render;window.showToast=toast;
function formatAbilityCountdown(milliseconds){const totalSeconds=Math.max(0,Math.ceil(milliseconds/1000));const days=Math.floor(totalSeconds/86400),hours=Math.floor((totalSeconds%86400)/3600),minutes=Math.floor((totalSeconds%3600)/60),seconds=totalSeconds%60;if(days)return `${days} d ${hours} tim`;if(hours)return `${hours} tim ${minutes} min`;if(minutes)return `${minutes} min ${seconds} sek`;return `${seconds} sek`}
function creaturePowerUi(creature){const definition=creatureDefinition(creature.name)||{},minimum=definition.minLevel||1,now=Date.now(),active=window.remoteFamily?.creatureEffects?.some(effect=>effect.creature_id===creature.id&&effect.uses_remaining>0&&(!effect.expires_at||new Date(effect.expires_at).getTime()>now)),cooldown=creature.cooldownUntil?Number(creature.cooldownUntil)-now:0;const remote=window.remoteFamily;if(!window.demoSandbox?.active&&remote?.abilityRequests?.some(request=>request.creature_instance_id===creature.id&&request.requester_id===remote.member?.user_id&&request.status==='pending'))return{status:'Väntar på admin',button:'Väntar på admin',className:'is-active',disabled:true};if(creature.consumedAt)return{status:'Förbrukad',button:'Förbrukad',className:'is-consumed',disabled:true};if(Number(creature.level||1)<minimum)return{status:`Låses upp på nivå ${minimum}`,button:`Nivå ${minimum}`,className:'is-locked',disabled:true};if(active)return{status:'Aktivt',button:'Aktivt',className:'is-active',disabled:true};if(cooldown>0)return{status:`Vilar · ${formatAbilityCountdown(cooldown)}`,button:`Vilar · ${formatAbilityCountdown(cooldown)}`,className:'is-cooldown',disabled:true};return{status:'Kraften är redo',button:'Använd kraft',className:'is-ready',disabled:false}}
function updateCreaturePowerCountdowns(){document.querySelectorAll('[data-power-button]').forEach(button=>{const creature=window.gameState?.creatures?.find(item=>String(item.id)===button.dataset.powerButton);if(!creature)return;const power=creaturePowerUi(creature),status=document.querySelector(`[data-power-status="${CSS.escape(button.dataset.powerButton)}"]`);button.textContent=power.button;button.disabled=power.disabled;button.classList.remove('is-ready','is-active','is-cooldown','is-consumed','is-locked');button.classList.add(power.className);if(status){status.textContent=power.status;status.classList.remove('is-ready','is-active','is-cooldown','is-consumed','is-locked');status.classList.add(power.className)}})}
setInterval(updateCreaturePowerCountdowns,1000);

// The visual count can expire at local midnight without a new approval.
window.addEventListener('focus',renderStreakIndicator);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderStreakIndicator();});
setInterval(()=>{if(!document.hidden)renderStreakIndicator();},60000);
