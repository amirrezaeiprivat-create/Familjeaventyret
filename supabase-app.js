/* Supabase auth and family data adapter for the static app. */
(function () {
  const client = window.supabaseClient;
  if (!client) {
    document.querySelector('.app-shell').hidden = true;
    window.familyStartup?.fail();
    if (!window.familyStartup) {
      document.getElementById('modal-root').innerHTML = '<div class="auth-screen"><section class="auth-card"><h1>Kunde inte öppna äventyret</h1><p>Kontrollera internetanslutningen och ladda om sidan.</p></section></div>';
    }
    return;
  }

  const data = { familyId: null, member: null, members: [], chores: [], allChores: [], submissions: [], creatures: [], familyCreatures: [], creatureEffects: [], abilityRequests: [], chestCredits: [], familyChallenges: [], plan: null, nextPlan: null, nextWeekChores: [], choreBankItems: [], choreBankReservations: [] };
  const pendingBankActions = new Set();
  const bankActionScope = () => JSON.stringify([data.familyId, data.member?.user_id]);
  const bankActionKey = itemId => JSON.stringify([bankActionScope(), itemId]);
  data.isBankActionPending = itemId => pendingBankActions.has(bankActionKey(itemId));
  const bankActionSelector = '[data-cancel-bank-reservation], [data-claim-bank-chore]';
  const bankActionItemId = button => button.dataset.cancelBankReservation || button.dataset.claimBankChore;
  function setBankButtonBusy(button,busy){
    button.disabled=busy;
    if(busy)button.setAttribute('aria-busy','true');
    else button.removeAttribute('aria-busy');
    const label=busy?button.dataset.bankPendingLabel:button.dataset.bankIdleLabel;
    if(label)button.textContent=label;
  }
  function bankActionError(error, cancel) {
    const message = error?.message || '';
    if (/omgången har ändrats|omgången är stängd|hittades inte|finns inte längre|all slots|alla platser|already claimed|not available/i.test(message)) {
      return { refresh: true, text: 'Sysslan har ändrats. Kontrollera de aktuella platserna.' };
    }
    if (/no open weekly plan|ingen öppen veckoplan/i.test(message)) return { text: 'Det finns ingen öppen uppdragsvecka just nu.' };
    if (/already reserved|du har redan reserverat/i.test(message)) return { refresh: true, text: 'Du har redan reserverat en plats för sysslan.' };
    if (/cooldown|vilar fortfarande/i.test(message)) return { refresh: true, text: 'Sysslan vilar och blir snart tillgänglig igen.' };
    if (/resolve active curses first/i.test(message)) return { text: 'Lös först familjens aktiva förbannelseuppgifter.' };
    return { text: cancel ? 'Kunde inte lämna platsen. Försök igen.' : 'Kunde inte reservera platsen. Försök igen.' };
  }
  async function performBankAction(button) {
    const itemId = bankActionItemId(button), key = bankActionKey(itemId), scope = bankActionScope();
    const stillCurrent = () => scope === bankActionScope() && !window.demoSandbox.active;
    if (pendingBankActions.has(key) || !stillCurrent()) return;
    pendingBankActions.add(key);
    setBankButtonBusy(button,true);
    const cancel = Boolean(button.dataset.cancelBankReservation);
    const round = button.dataset.bankRound;
    try {
      const choreId = await call(cancel
        ? client.rpc('cancel_chore_bank_reservation', {p_item_id:itemId,p_expected_round:round})
        : round ? client.rpc('claim_chore_bank_round', {p_item_id:itemId,p_expected_round:round})
          : client.rpc('claim_chore_bank_item', {p_item_id:itemId}));
      if (!stillCurrent()) return;
      await refresh();
      if (stillCurrent()) window.showToast?.(cancel ? 'Du lämnade reservationen.' : choreId
        ? 'Sysslan har delats ut till alla reserverade deltagare.' : 'Din plats är bokad.');
    } catch (error) {
      if (!stillCurrent()) return;
      const feedback = bankActionError(error, cancel);
      if (feedback.refresh) await refresh();
      if (stillCurrent()) window.showToast?.(feedback.text);
    } finally {
      pendingBankActions.delete(key);
      if (stillCurrent()) document.querySelectorAll(bankActionSelector).forEach(entry => {
        if (bankActionItemId(entry) === itemId) setBankButtonBusy(entry,false);
      });
    }
  }
  let bankCooldownTimer = null;
  function scheduleBankCooldownRefresh() {
    clearTimeout(bankCooldownTimer);
    const nextAvailability = data.choreBankItems.map((item) => item.cooldown_until ? new Date(item.cooldown_until).getTime() : Infinity).filter((time) => Number.isFinite(time) && time > Date.now()).sort((a, b) => a - b)[0];
    if (nextAvailability) bankCooldownTimer = setTimeout(() => refresh().catch(errorMessage), Math.min(2147483647, Math.max(1000, nextAvailability - Date.now() + 250)));
  }
  window.remoteFamily = data;
  window.demoSandbox = { active: false, snapshot: null, workingState: null };
  const escHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  const weekdayNames = ['måndag','tisdag','onsdag','torsdag','fredag','lördag','söndag'];
  const baseWeeklyTitle = (title) => String(title || '').replace(/\s·\s(?:måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag|tillfälle\s+\d+(?:\/\d+)?)$/i, '').trim();
  const weeklyTitleKey = (title) => title.normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('sv-SE');
  const weeklyGroupKey = (chore) => `${chore.plan_id}:${chore.created_by || ''}:${chore.created_at}:${baseWeeklyTitle(chore.title).toLocaleLowerCase('sv-SE')}`;
  const weeklyManagerMarkup = new WeakMap();
  let weeklyInfo = null;
  let weeklyInfoDialog;
  let weeklyInfoGroups = new Map();
  const weeklyCount = (n) => `${n} ${n === 1 ? 'tillfälle' : 'tillfällen'}`;
  const weeklyInfoScope = () => `${data.familyId}:${data.member?.user_id}:${data.plan?.id || ''}`;
  function closeWeeklyInfo() {
    weeklyInfoDialog?.close();
  }
  function renderWeeklyInfo() {
    if (!weeklyInfo) return;
    if (weeklyInfo.scope !== weeklyInfoScope() || data.member?.role !== 'admin') {
      weeklyInfo = null;
      closeWeeklyInfo();
      return;
    }
    const group = weeklyInfoGroups.get(weeklyInfo.key);
    const title = weeklyInfoDialog.querySelector('#weekly-info-title');
    title.textContent = group?.title || weeklyInfo.title;
    const body = weeklyInfoDialog.querySelector('.admin-info-body');
    const markup = group?.markup || '<p class="admin-muted">Det finns inga tillfällen kvar för den här sysslan den här veckan.</p>';
    if (weeklyInfo.markup === markup) return;
    const scroll = body.scrollTop;
    const action = body.contains(document.activeElement) ? document.activeElement : null;
    const actionRow = action?.closest('[data-weekly-occurrence]')?.dataset.weeklyOccurrence;
    const actionIndex = actionRow ? [...action.closest('[data-weekly-occurrence]').querySelectorAll('input, button')].indexOf(action) : -1;
    const listWasOpen = Boolean(weeklyInfo.markup && body.querySelector('.admin-info-occurrences')?.open);
    const summaryWasFocused = action?.matches('.admin-info-occurrences > summary');
    body.innerHTML = markup;
    const list = body.querySelector('.admin-info-occurrences');
    if (list) list.open = listWasOpen;
    weeklyInfo.markup = markup;
    const row = [...body.querySelectorAll('[data-weekly-occurrence]')].find((item) => item.dataset.weeklyOccurrence === actionRow);
    if (action) (row?.querySelectorAll('input, button')[actionIndex] || (summaryWasFocused && list?.firstElementChild) || weeklyInfoDialog.querySelector('[data-close-weekly-info]')).focus({preventScroll:true});
    body.scrollTop = scroll;
  }
  function openWeeklyInfo(trigger) {
    const key = trigger.dataset.openWeeklyInfo;
    const group = weeklyInfoGroups.get(key);
    if (!group || data.member?.role !== 'admin') return;
    if (!weeklyInfoDialog) {
      weeklyInfoDialog = document.createElement('dialog');
      weeklyInfoDialog.className = 'admin-weekly-info';
      weeklyInfoDialog.setAttribute('aria-labelledby','weekly-info-title');
      weeklyInfoDialog.innerHTML = '<header class="admin-info-header"><div><h2 id="weekly-info-title"></h2></div><button type="button" class="admin-info-close" data-close-weekly-info aria-label="Stäng uppgiftsinfo" autofocus>×</button></header><div class="admin-info-body"></div><p class="admin-info-feedback" role="status" hidden></p>';
      weeklyInfoDialog.addEventListener('click', (event) => {
        if (event.target.closest('[data-close-weekly-info]')) closeWeeklyInfo();
      });
      weeklyInfoDialog.addEventListener('close', () => {
        if (!weeklyInfo || weeklyInfo.editing || weeklyInfoDialog.open) return;
        const key = weeklyInfo.key;
        weeklyInfo = null;
        const fallback = document.querySelector('#admin-weekly-chores h2');
        const trigger = [...document.querySelectorAll('[data-open-weekly-info]')].find((button) => button.dataset.openWeeklyInfo === key);
        (trigger || fallback)?.focus({preventScroll:true});
      });
      document.body.append(weeklyInfoDialog);
    }
    weeklyInfo = {key,title:group.title,scope:weeklyInfoScope()};
    weeklyInfoDialog.querySelector('.admin-info-body').scrollTop = 0;
    weeklyInfoDialog.querySelector('.admin-info-feedback').hidden = true;
    renderWeeklyInfo();
    weeklyInfoDialog.showModal();
  }
  const adminDisclosureIcon = '<svg class="admin-add-quest-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 8h10"/><path class="admin-add-quest-icon-vertical" d="M8 3v10"/></svg>';
  const root = document.getElementById('modal-root');
  new MutationObserver(() => {
    if (!weeklyInfo?.editing || root.querySelector('#admin-edit-current-weekly-chore')) return;
    weeklyInfo.editing = false;
    renderWeeklyInfo();
    if (weeklyInfo && !weeklyInfoDialog.open) {
      weeklyInfoDialog.showModal();
      const edit = [...weeklyInfoDialog.querySelectorAll('[data-edit-current-weekly-chore]')].find((button) => button.dataset.editCurrentWeeklyChore === weeklyInfo.editedChore);
      edit?.focus();
    }
  }).observe(root,{childList:true});
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && weeklyInfo?.editing && root.querySelector('#admin-edit-current-weekly-chore')) {
      event.preventDefault();
      root.innerHTML = '';
    }
  });
  const appToast = document.getElementById('toast');
  if (appToast) new MutationObserver(() => {
    if (!weeklyInfoDialog?.open) return;
    const feedback = weeklyInfoDialog.querySelector('.admin-info-feedback');
    feedback.textContent = appToast.textContent;
    feedback.hidden = !feedback.textContent;
  }).observe(appToast,{childList:true,characterData:true,subtree:true});

  let realtimeChannel = null;
  const call = async (promise) => {
    const { data: result, error } = await promise;
    if (error) throw error;
    return result;
  };
  const optionalRows = async (promise) => {
    try { return await call(promise); }
    catch (error) { if (['42P01','PGRST205'].includes(error.code)) return []; throw error; }
  };
  let weeklyChestDialog, weeklyChestCurrent, weeklyChestWorking = false, weeklyChestQueued = false;
  const weeklyChestSeen = new Set();
  const chestNoticeScope = () => data.familyId && data.member?.user_id
    ? `${data.familyId}:${data.member.user_id}` : null;
  const isUnreadWeeklyChest = (credit, scope) => {
    if (!credit.id || credit.chest_type !== 'diamond' || !credit.source?.startsWith('weekly_reward:') ||
        credit.popup_seen_at || credit.redeemed_at || (credit.user_id && credit.user_id !== data.member?.user_id)) return false;
    const key = `weekly-chest-seen:${scope}:${credit.id}`;
    return !weeklyChestSeen.has(key) && storageRead(localStorage, key) !== '1';
  };
  function storageRead(storage, key) { try { return storage.getItem(key); } catch { return null; } }
  function storageWrite(storage, key, value) { try { storage.setItem(key, value); } catch {} }
  function storageRemove(storage, key) { try { storage.removeItem(key); } catch {} }
  function closeWeeklyChestNotice() {
    weeklyChestCurrent = null;
    if (weeklyChestDialog?.open) weeklyChestDialog.close();
  }
  function queueWeeklyChestNotice() {
    if (weeklyChestQueued) return;
    weeklyChestQueued = true;
    setTimeout(() => {
      weeklyChestQueued = false;
      const scope = chestNoticeScope();
      if (!scope || document.querySelector('.app-shell')?.hidden || window.demoSandbox.active) {
        closeWeeklyChestNotice();
        return;
      }
      if (weeklyChestWorking || document.hidden) return;
      const credits = data.chestCredits.filter((credit) => isUnreadWeeklyChest(credit, scope));
      if (weeklyChestCurrent?.scope === scope && credits.some((credit) => credit.id === weeklyChestCurrent.id)) return;
      closeWeeklyChestNotice();
      const credit = credits.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
        String(a.id).localeCompare(String(b.id)))[0];
      if (!credit || root.querySelector('.auth-screen,.modal-backdrop') || document.querySelector('dialog[open]')) return;
      if (!weeklyChestDialog) {
        weeklyChestDialog = document.createElement('dialog');
        weeklyChestDialog.className = 'modal weekly-chest-notice';
        weeklyChestDialog.setAttribute('aria-labelledby', 'weekly-chest-heading');
        weeklyChestDialog.setAttribute('aria-describedby', 'weekly-chest-description');
        weeklyChestDialog.innerHTML = `<span class="weekly-chest-art" aria-hidden="true">${chestIllustration('Diamantkista', 134)}</span>
          <div class="eyebrow">VECKANS FAMILJEBELÖNING</div><h2 id="weekly-chest-heading">Du fick en diamantkista!</h2>
          <p id="weekly-chest-description">Familjen klarade veckans sysslor! Öppna kistan nu eller spara den till senare.</p>
          <p class="weekly-chest-error" role="status" hidden></p>
          <div class="weekly-chest-actions"><button type="button" class="primary-button" data-weekly-chest-open autofocus>Öppna gratis</button>
          <button type="button" class="secondary-button" data-weekly-chest-later>Senare</button></div>`;
        weeklyChestDialog.addEventListener('cancel', (event) => {
          event.preventDefault();
          void respondToWeeklyChest(false);
        });
        weeklyChestDialog.addEventListener('click', (event) => {
          if (event.target.closest('[data-weekly-chest-open]')) void respondToWeeklyChest(true);
          if (event.target.closest('[data-weekly-chest-later]')) void respondToWeeklyChest(false);
        });
        document.body.append(weeklyChestDialog);
      }
      weeklyChestCurrent = { id: credit.id, scope };
      weeklyChestDialog.querySelector('.weekly-chest-error').hidden = true;
      weeklyChestDialog.showModal();
    }, 0);
  }
  async function respondToWeeklyChest(open) {
    const current = weeklyChestCurrent;
    if (weeklyChestWorking || !current || current.scope !== chestNoticeScope() || window.demoSandbox.active) return;
    if (!data.chestCredits.some((credit) => credit.id === current.id && isUnreadWeeklyChest(credit, current.scope))) {
      queueWeeklyChestNotice();
      return;
    }
    const errorText = weeklyChestDialog.querySelector('.weekly-chest-error');
    errorText.hidden = true;
    weeklyChestWorking = true;
    weeklyChestDialog.querySelectorAll('button').forEach((button) => { button.disabled = true; });
    try {
      if (open) {
        // The popup never falls through to the regular coin-funded purchase handler.
        const button = document.createElement('button');
        button.dataset.chest = 'Diamantkista';
        button.dataset.chestCredit = current.id;
        const outcome = await openFamilyChest(button, { beforeReveal: closeWeeklyChestNotice, quiet: true });
        if (outcome === 'retry' && current.scope === chestNoticeScope()) {
          errorText.textContent = 'Kistan kunde inte öppnas just nu. Försök igen.';
          errorText.hidden = false;
        }
      } else {
        const key = `weekly-chest-seen:${current.scope}:${current.id}`;
        weeklyChestSeen.add(key);
        storageWrite(localStorage, key, '1');
        closeWeeklyChestNotice();
        // Keep the unredeemed credit on the shelf; record only the notice as seen.
        try { await call(client.rpc('ack_weekly_chest_notice', { p_credit_id: current.id })); }
        catch (error) { console.warn('Weekly chest notice could only be saved on this device', error?.code); }
      }
    } finally {
      weeklyChestWorking = false;
      weeklyChestDialog.querySelectorAll('button').forEach((button) => { button.disabled = false; });
      if (weeklyChestDialog.open) weeklyChestDialog.querySelector('[data-weekly-chest-open]').focus();
      queueWeeklyChestNotice();
    }
  }
  new MutationObserver(queueWeeklyChestNotice).observe(root, { childList: true });
  document.addEventListener('close', queueWeeklyChestNotice, true);
  document.addEventListener('visibilitychange', queueWeeklyChestNotice);

  async function openFamilyChest(button, { beforeReveal, quiet = false } = {}) {
    const chestType = ({ 'Träkista':'wooden', 'Silverkista':'silver', 'Guldkista':'gold', 'Diamantkista':'diamond' })[button.dataset.chest];
    if (!chestType) return;
    const scope = chestNoticeScope(), creditId = button.dataset.chestCredit;
    const keyName = `family-chest:${scope}:${chestType}:${creditId || 'paid'}`;
    let requestKey = storageRead(sessionStorage, keyName);
    if (!requestKey) { requestKey = crypto.randomUUID(); storageWrite(sessionStorage, keyName, requestKey); }
    button.disabled = true;
    try {
      const result = await call(client.rpc('open_creature_chest', { p_family_id: data.familyId, p_chest_type: chestType, p_request_key: requestKey, p_credit_id: creditId || null }));
      storageRemove(sessionStorage, keyName);
      if (creditId && scope === chestNoticeScope()) data.chestCredits = data.chestCredits.filter((credit) => credit.id !== creditId);
      await refresh();
      if (scope !== chestNoticeScope() || window.demoSandbox.active || document.querySelector('.app-shell')?.hidden) return 'opened';
      const creature = creatureDefinition(result.creature_name);
      const art = creature ? mascot(creature.icon, 122, creature.palette) : uiIcon('sparkle');
      const chestArt = chestIllustration(button.dataset.chest, 100);
      const body = result.is_cursed
        ? `<div class="curse-reveal"><span class="curse-reveal-word">FÖRBANNELSE!</span><div class="modal-creature">${art}</div><span class="rarity cursed-rarity">FÖRBANNELSE</span><h2>${escHtml(result.creature_name)} har vaknat…</h2><p>${escHtml(result.curse_task || '')}</p><p class="curse-modal-note">Deadline ${result.deadline_hours} timmar · Vanliga uppdrag låses tills förbannelsen godkänts.</p><button class="primary-button" data-close>Jag tar mig an det</button></div>`
        : `<span class="modal-chest">${chestArt}</span><div class="eyebrow">KISTAN ÄR ÖPPNAD!</div><span class="modal-creature">${art}</span><span class="rarity">${escHtml(creature?.label || result.rarity)}</span><h2>${result.is_duplicate ? 'En vän skickar en hälsning!' : `Möt ${escHtml(result.creature_name)}!`}</h2><p>${result.is_duplicate ? `Du har redan ${escHtml(result.creature_name)}. Du fick ${result.tokens_awarded} mynt.` : escHtml(creature?.description || 'En ny vän har hittat hem!')}</p><button class="primary-button" data-close>Härligt!</button>`;
      beforeReveal?.();
      window.openModal?.(`<button class="modal-close" data-close aria-label="Stäng">${uiIcon('close')}</button>${body}`);
      return 'opened';
    } catch (error) {
      if (/not enough coins|unknown chest|sign in|membership|required|chest credit is invalid/i.test(error.message || '')) storageRemove(sessionStorage, keyName);
      if (quiet && creditId && /chest credit is invalid/i.test(error.message || '')) {
        await refresh();
        if (scope !== chestNoticeScope() || !data.chestCredits.some((credit) => credit.id === creditId)) return 'gone';
      }
      const details = String(error?.message || '');
      const message = /not enough coins/i.test(details) ? 'Du behöver fler mynt för den kistan.'
        : /unknown chest/i.test(details) ? 'Den kistan finns inte.'
        : /chest credit is invalid/i.test(details) ? 'Den fria kistan finns inte längre. Uppdatera sidan.'
        : /sign in/i.test(details) ? 'Logga in igen för att öppna kistan.'
        : 'Kistan kunde inte öppnas just nu. Försök igen.';
      if (!quiet && scope === chestNoticeScope()) window.showToast?.(message);
      button.disabled = false;
      return 'retry';
    }
  }

  function showGate(content) {
    window.applySeasonLabels?.();
    window.familyStartup?.hide();
    root.innerHTML = `<div class="auth-screen"><section class="auth-card"><div class="brand auth-brand"><span class="brand-mark brand-mark--trail" aria-hidden="true"><img src="assets/adventure-mark.svg" width="21" height="21" alt=""></span><span>familje<span class="brand-light">äventyret</span></span></div>${content}<p class="auth-error" aria-live="polite"></p></section></div>`;
  }
  function abilityErrorText(error) {
    const message = String(error?.message || '').toLowerCase();
    const translations = [
      [/choose a task assigned to you/,'Välj en uppgift som är tilldelad dig.'],[/choose an easy task/,'Den här förmågan gäller bara lätta uppgifter.'],[/choose a medium task/,'Den här förmågan gäller bara mellansvåra uppgifter.'],[/choose an easy or medium task/,'Välj en lätt eller mellansvår uppgift.'],[/choose another active family member/,'Välj en annan aktiv familjemedlem.'],[/choose another creature/,'Välj en annan varelse i din samling.'],[/target creature is not active/,'Målvarelsen är inte längre aktiv i din samling.'],[/not already assigned/,'Den valda personen har redan uppgiften.'],[/already submitted/,'Uppgiften är redan inskickad eller godkänd.'],[/no upcoming task/,'Det finns ingen tillgänglig uppgift för den här förmågan.'],[/replacement task is not available/,'Ersättningsuppgiften är inte längre ledig.'],[/choose an easy replacement/,'Välj en ledig lätt ersättningsuppgift.'],[/deadline has not passed/,'Uppgiftens deadline har inte passerat ännu.'],[/deadline has passed/,'Deadlinen har passerat. Be om en extra möjlighet via förmågan.'],[/already consumed/,'Varelsen har redan förbrukats.'],[/cooldown/i,'Förmågan vilar fortfarande.'],[/unlocks at creature level/,'Varelsen behöver nå nästa nivå först.'],[/curse tasks/,'Förbannelseuppgifter kan inte påverkas av den här kraften.'],[/active family member/,'Du behöver vara aktiv familjemedlem för att göra detta.']
    ];
    return translations.find(([pattern]) => pattern.test(message))?.[1] || error?.message || 'Förmågan kunde inte aktiveras.';
  }
  function errorMessage(error) {
    const target = root.querySelector('.auth-error');
    if (target) target.textContent = error?.message || 'Något gick fel. Försök igen.';
  }
  function focusGateHeading() {
    const title = root.querySelector('.auth-card h1');
    title?.setAttribute('tabindex', '-1');
    title?.focus({ preventScroll: true });
  }
  function loginForm(mode = 'signin', { focus = false } = {}) {
    setFamilyNameLabels();
    const signup = mode === 'signup';
    showGate(`<h1>${signup ? 'Skapa ditt konto' : 'Logga in'}</h1>
      <form id="auth-form" class="auth-form" data-auth-flow="${signup ? 'signup' : 'signin'}">
        ${signup ? '<label>Ditt namn<input name="displayName" autocomplete="name" minlength="1" maxlength="60" required></label>' : ''}
        <label>E-post<input name="email" type="email" autocomplete="email" required></label>
        <div class="password-entry"><label for="account-password">Lösenord${signup?' · minst 8 tecken':''}</label>
          <input id="account-password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" ${signup ? 'minlength="8"' : ''} required>
          <button type="button" aria-controls="account-password" aria-label="Visa lösenord" aria-pressed="false" data-password-toggle>Visa</button>
        </div>
        <button class="primary-button" type="submit">${signup ? 'Skapa konto' : 'Logga in'}</button>
      </form><button type="button" class="auth-switch" data-auth-mode="${signup ? 'signin' : 'signup'}">${signup ? 'Har du redan ett konto? Logga in' : 'Nytt här? Skapa ett konto'}</button>`);
    const toggle=root.querySelector('[data-password-toggle]');
    toggle.addEventListener('click',()=>{
      const field=root.querySelector('#account-password');
      const reveal=field.type==='password';
      field.type=reveal?'text':'password';
      toggle.textContent=reveal?'Dölj':'Visa';
      toggle.setAttribute('aria-pressed',String(reveal));
    });
    if (focus) focusGateHeading();
  }
  function setFamilyNameLabels(name = 'Familjen') {
    for (const label of document.querySelectorAll('[data-family-name]')) {
      if (label.textContent !== name) label.textContent = name;
    }
  }
  function familyGate(displayName = '', { mode = '', focus = false } = {}) {
    setFamilyNameLabels();
    const join = mode === 'join', create = mode === 'create';
    const title = join ? 'Gå med i en familj' : create ? 'Skapa din familj' : 'Familjens äventyr';
    showGate(`<h1>${title}</h1>
      <form id="family-form" class="auth-form" data-family-flow="${create ? 'create' : join ? 'join' : ''}" data-display-name="${escHtml(displayName)}">
        ${join || create ? `
          <label>Ditt visningsnamn<input name="displayName" autocomplete="name" maxlength="60" value="${escHtml(displayName)}" required></label>
          ${join ? '<label>Inbjudningskod<input name="invite" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40" placeholder="t.ex. banan-klöver"></label>'
            : '<label>Familjenamn<input name="familyName" minlength="2" maxlength="80" placeholder="Välj ett familjenamn" required></label>'}
          <button type="submit" class="primary-button" name="action" value="${mode}">${join ? 'Gå med i familjen' : 'Skapa familj'}</button>
          <button class="auth-switch" type="button" data-family-mode="">Tillbaka till valen</button>` : `
          <div class="auth-family-choices">
            <button type="button" data-family-mode="join"><b>Använd inbjudningskod</b><span>Gå med i en befintlig familj.</span></button>
            <button type="button" data-family-mode="create"><b>Skapa familj</b><span>Starta ett äventyr och bjud in familjen.</span></button>
          </div>`}
      </form><button class="auth-switch" type="button" data-signout>Logga ut</button>`);
    if (focus) focusGateHeading();
  }
  const bankCooldownDays = (item) => item.cooldown_days == null ? 7 : Number(item.cooldown_days);
  async function bootFamily() {
    if (window.demoSandbox.active) return;
    const epoch = authEpoch;
    const { data: result, error } = await client.auth.getUser();
    if (epoch !== authEpoch) return;
    if (error && error.name !== 'AuthSessionMissingError' && error.code !== 'session_not_found') throw error;
    const user = error ? null : result?.user;
    if (!user) return loginForm();
    const memberships = await call(client.from('family_members').select('family_id,user_id,display_name,role,xp,tokens,streak,is_active').eq('user_id', user.id).eq('is_active', true));
    if (epoch !== authEpoch) return;
    if (!memberships.length) return familyGate(user.user_metadata?.display_name || '');
    data.member = memberships[0];
    data.familyId = data.member.family_id;
    await loadFamilyData();
    if (epoch !== authEpoch) return;
    document.querySelector('.app-shell').hidden = false;
    document.body.classList.add('supabase-active');
    root.innerHTML = '';
    document.querySelectorAll('.admin-nav-label,.admin-nav-item,.admin-mobile-item').forEach((el) => { el.hidden = data.member.role !== 'admin'; });
    document.querySelectorAll('.sidebar-player b').forEach((el) => { el.textContent = data.member.display_name; });
    document.querySelectorAll('.sidebar-player small').forEach((el) => { el.textContent = data.member.role === 'admin' ? 'Administratör' : 'Familjemedlem'; });
    document.querySelectorAll('.avatar.top-avatar').forEach((el) => { el.title = data.member.display_name; });
    window.gameState.role = data.member.role;
    window.gameState.xp = data.member.xp;
    window.gameState.tokens = data.member.tokens;
    window.gameState.shards = 0;
    window.gameState.streak = data.member.streak;
    window.renderGame?.();
    decorateAdminForm();
    window.familyStartup?.hide();
    queueWeeklyChestNotice();
    if (realtimeChannel) client.removeChannel(realtimeChannel);
    realtimeChannel = client.channel(`family-${data.familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'family_members', filter: `family_id=eq.${data.familyId}` }, () => bootstrapFamily().catch(errorMessage))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${data.member.user_id}` }, () => refreshFamilyNotices())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quest_submissions', filter: `family_id=eq.${data.familyId}` }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chores', filter: `family_id=eq.${data.familyId}` }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chore_bank_items', filter: `family_id=eq.${data.familyId}` }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chore_bank_reservations', filter: `family_id=eq.${data.familyId}` }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'creature_inventory', filter: `family_id=eq.${data.familyId}` }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'creature_effects', filter: `family_id=eq.${data.familyId}` }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'creature_ability_requests', filter: `family_id=eq.${data.familyId}` }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'creature_chest_credits', filter: `family_id=eq.${data.familyId}` }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'family_challenges', filter: `family_id=eq.${data.familyId}` }, () => refresh())
      .subscribe();
  }
  let bootstrapping = false;
  async function bootstrapFamily() {
    if (bootstrapping) return;
    bootstrapping = true;
    try { return await bootFamily(); }
    finally { bootstrapping = false; }
  }
  async function syncFamilyRole() {
    if (window.demoSandbox.active) return;
    if (!data.familyId || !data.member) return;
    try {
      const membership = await call(client.from('family_members').select('role,is_active').eq('family_id', data.familyId).eq('user_id', data.member.user_id).maybeSingle());
      if (!membership?.is_active || membership.role !== data.member.role) await bootstrapFamily();
    } catch (error) { errorMessage(error); }
  }
  let dayRefreshPending = false;
  async function refreshBankOnNewDay() {
    if (!data.familyId || !data.loadedDay || window.demoSandbox.active || dayRefreshPending ||
        data.loadedDay === window.familyCalendar.dayKey()) return;
    dayRefreshPending = true;
    try { await refresh(); } finally { dayRefreshPending = false; }
  }
  window.addEventListener('focus', refreshBankOnNewDay);
  setInterval(() => { if (!document.hidden) refreshBankOnNewDay(); }, 60000);
  window.addEventListener('focus', syncFamilyRole);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncFamilyRole(); });
  async function loadFamilyMembers(familyId) {
    const columns='family_id,user_id,display_name,role,xp,tokens,shards,streak,is_active';
    const load=select=>client.from('family_members').select(select).eq('family_id',familyId).eq('is_active',true);
    let avatars=true, streakDays=true;
    for (;;) {
      const result=await load(columns+(avatars?',avatar_key':'')+(streakDays?',last_streak_date,streak_v2_best':''));
      if (!result.error) {
        data.avatarAvailable=avatars;
        data.streakDaysAvailable=streakDays && result.data.some(member=>Number.isInteger(member.streak_v2_best));
        return result.data;
      }
      if (!['42703','PGRST204'].includes(result.error.code)) throw result.error;
      if (avatars && /avatar_key/i.test(result.error.message||'')) avatars=false;
      else if (streakDays && /last_streak_date|streak_v2_best/i.test(result.error.message||'')) streakDays=false;
      else throw result.error;
    }
  }
  window.saveFamilyPlayerAvatar=async key=>{
    if(!data.familyId||!data.member||!data.avatarAvailable||window.demoSandbox.active)throw new Error('Avatarvalet är inte tillgängligt.');
    const {familyId,member}=data;
    const saved=await call(client.rpc('set_my_player_avatar',{p_family_id:familyId,p_avatar_key:key}));
    if(saved!==key)throw new Error('Avatarvalet bekräftades inte.');
    if(data.familyId!==familyId||data.member?.user_id!==member.user_id)return;
    for(const entry of [data.member,...data.members,...(data.memberProgress||[])]){
      if(entry.user_id===member.user_id)entry.avatar_key=saved;
    }
  };
  async function loadFamilyData() {
    const state = window.gameState;
    if (!state) throw new Error('Spelstatusen kunde inte läsas in. Ladda om sidan.');
    const familyId = data.familyId;
    const {dayNumber,atDay,keyOfDay,mondayOf,monthDay,longestStreak}=window.familyCalendar;
    const day = dayNumber(), today = keyOfDay(day), monday = mondayOf(day);
    const currentWeek = keyOfDay(monday), nextWeek = keyOfDay(monday + 7);
    const { error: expiryError } = await client.rpc('expire_chore_bank_rounds', { p_family_id: familyId });
    if (expiryError && !['PGRST202','42883'].includes(expiryError.code)) throw expiryError;
    const [family, members, plans, chores, bankItems, bankReservations, submissions, creatures, creatureEffects, abilityRequests, chestCredits, familyChallenges, weeklyRewards, prizeRows] = await Promise.all([
      call(client.from('families').select('name').eq('id', familyId).single()),
      loadFamilyMembers(familyId),
      call(client.from('weekly_plans').select('*').eq('family_id', familyId).in('week_start', [currentWeek, nextWeek])),
      call(client.from('chores').select('*,weekly_plans(*),chore_assignments(user_id,deadline_at,scheduled_for),quest_submissions(*)').eq('family_id', familyId).eq('is_active', true)),
      optionalRows(client.from('chore_bank_items').select('*').eq('family_id', familyId).order('created_at', { ascending: false })),
      optionalRows(client.from('chore_bank_reservations').select('*').eq('family_id', familyId)),
      call(client.from('quest_submissions').select('*,chores(title,kind,difficulty,xp_reward,token_reward)').eq('family_id', familyId).order('submitted_at', { ascending: false })),
      optionalRows(client.from('creature_inventory').select('*').eq('family_id', familyId).eq('user_id', data.member.user_id).order('acquired_at')),
      optionalRows(client.from('creature_effects').select('*').eq('family_id', familyId).eq('user_id', data.member.user_id).gt('uses_remaining', 0).order('created_at')),
      optionalRows(client.from('creature_ability_requests').select('*').eq('family_id', familyId).order('created_at', { ascending: false })),
      optionalRows(client.from('creature_chest_credits').select('*').eq('family_id', familyId).eq('user_id', data.member.user_id).is('redeemed_at', null).order('created_at')),
      optionalRows(client.from('family_challenges').select('*').eq('family_id', familyId).in('status', ['active','complete']).order('starts_at', { ascending: false })),
      call(client.from('weekly_rewards').select('id').eq('family_id', familyId).eq('user_id', data.member.user_id).limit(1)),
      optionalRows(client.from('family_ranking_prizes').select('day_prize,week_prize,season_prize').eq('family_id', familyId).limit(1))
    ]);
    const approved = submissions.filter(row => row.user_id === data.member.user_id &&
      row.status === 'approved' && row.chores?.kind === 'weekly');
    const mine=members.find(member=>member.user_id===data.member.user_id)||data.member;
    const best=data.streakDaysAvailable
      ? mine.streak_v2_best || 0
      : Math.max(longestStreak(approved.map(row=>row.decided_at)),mine.streak||0);
    data.streakInputs=data.streakDaysAvailable ? {
      count:mine.streak || 0,
      last:mine.last_streak_date,
      best:mine.streak_v2_best,
      approved:approved.map(row=>row.submitted_at),
      pending:submissions.filter(row=>row.user_id===mine.user_id &&
        row.status==='pending_approval' && row.chores?.kind==='weekly').map(row=>row.submitted_at),
      effects:creatureEffects
    } : null;
    const localDate = atDay(day), month = localDate.getUTCMonth(), year = localDate.getUTCFullYear();
    const startMonth = month - (month + 1) % 3;
    const seasonStart = window.activeSeason?.key === 'christmas' ? monthDay(year,11,18) : monthDay(year,startMonth);
    state.profileAwards = [
      ['sprout', 'Första steget', 'Ett godkänt uppdrag', approved.length >= 1],
      ['flame', 'På gång!', 'Fem dagars svit', best >= 5],
      ['paw', 'Ny vän', 'Hitta en varelse', creatures.length > 0],
      ['star', 'Guldstjärna', 'Tio godkända uppdrag', approved.length >= 10],
      ['people', 'Laget först', 'Få veckans familjebelöning', weeklyRewards.length > 0],
      ['trophy', window.activeSeason?.name || 'Säsongsäventyret', 'Ett godkänt uppdrag denna säsong', approved.some(row => row.decided_at != null && dayNumber(row.decided_at) >= seasonStart)]
    ];
    data.familyName = family.name;
    data.prizes = prizeRows[0] || { day_prize: "", week_prize: "", season_prize: "" };
    data.members = members;
    data.member = members.find((member) => member.user_id === data.member.user_id) || data.member;
    data.familyCreatures = [];
    if (data.member.role === 'admin') {
      try { data.familyCreatures = await call(client.rpc('admin_list_family_creatures', { p_family_id: familyId })); }
      catch (error) { if (!['PGRST202','42883'].includes(error.code)) throw error; }
    }
    data.plan = plans.find((plan) => plan.week_start === currentWeek) || null;
    data.nextPlan = plans.find((plan) => plan.week_start === nextWeek) || null;
    data.creatures = creatures.filter((creature) => !creature.removed_at);
    data.creatureEffects = creatureEffects;
    data.abilityRequests = abilityRequests;
    data.chestCredits = chestCredits;
    data.familyChallenges = familyChallenges;
    state.creatures = data.creatures.map((creature) => { const definition = creatureDefinition(creature.creature_name); return { id: creature.id, catalogId: creature.creature_id, name: creature.creature_name, rarity: creature.rarity.toUpperCase(), rarityKey: creature.rarity, level: creature.level, creatureXp: creature.creature_xp, isCursed: creature.is_cursed, consumedAt: creature.consumed_at, cooldownUntil: creature.cooldown_until ? new Date(creature.cooldown_until).getTime() : null, ready: !creature.consumed_at && (!creature.cooldown_until || new Date(creature.cooldown_until).getTime() <= Date.now()), ability: definition?.ability || '', abilityKey: definition?.abilityKey || '', minLevel: definition?.minLevel || 1, visualTheme: definition?.visualTheme || '' }; });
    for(const row of [...chores,...bankItems]) if(row.kind!=='curse') ChoreArt.decode(row);
    const allChores = chores;
    data.allChores = allChores;
    data.choreBankItems = bankItems;
    data.choreBankReservations = bankReservations;
    scheduleBankCooldownRefresh();
    data.submissions = submissions;
    if (data.member.role === 'admin' && !data.plan) {
      const planId = await call(client.rpc('create_weekly_plan', { p_family_id: familyId, p_week_start: currentWeek }));
      data.plan = { id: planId, family_id: familyId, week_start: currentWeek, status: 'open' };
    }
    if (data.member.role === 'admin' && !data.nextPlan) {
      const planId = await call(client.rpc('create_weekly_plan', { p_family_id: familyId, p_week_start: nextWeek }));
      data.nextPlan = { id: planId, family_id: familyId, week_start: nextWeek, status: 'open' };
    }
    data.chores = allChores.filter((chore) => (chore.chore_assignments || []).some((a) => a.user_id === data.member.user_id) && (chore.kind === 'curse' || (data.plan && chore.plan_id === data.plan.id) ||
      (chore.bank_round_id && !submissions.some(submission => submission.chore_id === chore.id && submission.user_id === data.member.user_id && submission.status === 'approved'))));
    data.weeklyChores = allChores.filter((chore) => chore.kind === 'weekly' && chore.is_active && data.plan && chore.plan_id === data.plan.id);
    data.nextWeekChores = allChores.filter((chore) => chore.kind === 'weekly' && chore.is_active && data.nextPlan && chore.plan_id === data.nextPlan.id);
    data.memberProgress = members.map((member) => {
      const assigned = data.weeklyChores.flatMap((chore) => (chore.chore_assignments || []).filter((assignment) => assignment.user_id === member.user_id).map(() => chore));
      const completed = assigned.filter((chore) => (chore.quest_submissions || []).some((submission) => submission.user_id === member.user_id && submission.status === 'approved')).length;
      const pending = assigned.filter((chore) => (chore.quest_submissions || []).some((submission) => submission.user_id === member.user_id && submission.status === 'pending_approval')).length;
      return { ...member, assigned: assigned.length, completed, pending };
    });
    data.weekProgress = {
      assigned: data.memberProgress.reduce((sum, member) => sum + member.assigned, 0),
      completed: data.memberProgress.reduce((sum, member) => sum + member.completed, 0)
    };
    state.role = data.member.role;
    state.xp = data.member.xp;
    state.tokens = data.member.tokens;
    state.shards = 0;
    state.streak = data.member.streak;
    const mapped = submissions.map((s) => ({ id: s.id, questId: s.chore_id, questTitle: s.chores?.title || 'Uppdrag', submittedBy: members.find((m) => m.user_id === s.user_id)?.display_name || 'Familjemedlem', userId: s.user_id, kind: s.chores?.kind || 'weekly', difficulty: s.chores?.difficulty, submittedAt: new Date(s.submitted_at).getTime(), decidedAt: s.decided_at ? new Date(s.decided_at).getTime() : null, status: s.status, xp: s.xp_reward, tokens: s.token_reward, reason: s.rejection_reason }));
    state.questSubmissions = mapped;
    state.completed = submissions.filter((s) => s.status === 'approved' && s.chores?.kind === 'weekly' && s.user_id === data.member.user_id).map((s) => s.chore_id);
    state.customQuests = data.chores.filter((c) => c.kind === 'weekly' && (c.chore_assignments || []).some((item) => item.user_id === data.member.user_id)).map((c) => { const assignment = (c.chore_assignments || []).find((item) => item.user_id === data.member.user_id); return ({ id: c.id, art:c.art, title: c.title, detail: c.description, scheduledFor: assignment?.scheduled_for || null, deadlineAt: assignment?.deadline_at || c.deadline_at || null, weekClosesAt: c.weekly_plans?.auto_close_due_at || null, icon: 'dish', color: 'green', xp: c.xp_reward, tokens: c.token_reward, difficulty: c.difficulty || 'Lätt' }); });
    state.curses = allChores.filter((c) => c.kind === 'curse').map((c) => {
      const last = c.quest_submissions?.sort((a, b) => new Date(b.submitted_at) - new Date(a.submitted_at))[0];
      const mine = (c.chore_assignments || []).some((a) => a.user_id === data.member.user_id);
      const submitter = members.find((m) => m.user_id === last?.user_id)?.display_name || 'Familjemedlem';
      return { id: c.id, submissionId: last?.id, name: c.title, task: c.description, status: c.resolved_at ? 'defeated' : last?.status === 'pending_approval' ? 'pending' : 'active', submittedBy: submitter, canSubmit: mine && last?.status !== 'pending_approval', submittedAt: last ? new Date(last.submitted_at).getTime() : null, deadlineAt: c.deadline_at ? new Date(c.deadline_at).getTime() : Date.now() + 86400000, isCursed: true };
    });
    state.notifications = await loadNotifications(familyId, data.member.user_id);
    data.loadedDay = today;
    window.familyMotion?.trackApprovals(familyId, data.member.user_id, submissions);
  }
  const taskEffects = new Set(['remove_easy_once','remove_easy_repeat','remove_easy_or_request_medium','remove_easy_medium','request_remove_medium','request_remove_medium_streak','extend_easy_deadline','extend_medium_deadline','swap_easy','request_transfer_easy','request_transfer_easy_medium','deadline_grace']);
  const abilityDateLabel = new Intl.DateTimeFormat('sv-SE', {
    weekday: 'long', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm'
  });
  const pendingCreatureRequest = id => data.abilityRequests.some(request =>
    request.creature_instance_id === id && request.requester_id === data.member?.user_id && request.status === 'pending');
  function refreshAbilityPreview() {
    const panel = root.querySelector('[data-ability-preview]');
    if (!panel) return;
    const dialog = panel.closest('[data-ability-dialog]');
    const formFields = [...dialog.querySelectorAll('select[required]')];
    const creature = data.creatures.find(item => item.id === dialog.dataset.abilityDialog);
    const definition = creature && creatureDefinition(creature.creature_name);
    if (!definition) return;
    const key = definition.abilityKey;
    const chore = data.allChores.find(item => item.id === dialog.querySelector('[data-ability-task]')?.value);
    const replacement = data.allChores.find(item => item.id === dialog.querySelector('[data-ability-replacement]')?.value);
    const companion = data.creatures.find(item => item.id === dialog.querySelector('[data-ability-creature]')?.value);
    const member = data.members.find(item => item.user_id === dialog.querySelector('[data-ability-member]')?.value);
    const valid = formFields.every(field => field.value && field.selectedOptions[0] && !field.selectedOptions[0].disabled);
    const waits = ['request_remove_medium','request_remove_medium_streak','deadline_grace','request_transfer_easy','request_transfer_easy_medium'].includes(key)
      || (key === 'remove_easy_or_request_medium' && chore?.difficulty === 'Mellan');
    let copy;
    if (pendingCreatureRequest(creature.id)) copy = 'En tidigare förfrågan väntar på beslut från en administratör.';
    else if (!valid) copy = formFields.some(field=>field.options.length<2)
      ? 'Det finns inget tillgängligt mål för kraften just nu.'
      : 'Gör valen ovan för att se vad kraften gör.';
    else if (waits && chore) copy = member
      ? 'Ber admin granska en överföring av ”' + chore.title + '” till ' + member.display_name + '. Uppgiften byter inte ansvarig förrän admin godkänner.'
      : key === 'deadline_grace'
        ? 'Ber admin ge dig en ny chans att lämna in ”' + chore.title + '”. Uppgiften öppnas inte förrän admin godkänner.'
        : 'Ber admin ta bort ”' + chore.title + '” från din lista. Uppgiften ändras inte förrän admin godkänner.';
    else if (['extend_easy_deadline','extend_medium_deadline'].includes(key) && chore) {
      const current=Date.parse(chore.chore_assignments?.find(a=>a.user_id===data.member?.user_id)?.deadline_at || chore.deadline_at);
      const estimated=Math.max(Number.isFinite(current)?current:0,Date.now())+24*60*60*1000;
      const cutoff=Date.parse(chore.weekly_plans?.auto_close_due_at || data.plan?.auto_close_due_at);
      copy='Ny deadline, ungefär: '+abilityDateLabel.format(estimated)+'.'
        +(Number.isFinite(cutoff)&&cutoff<estimated?' Veckan stänger ändå '+abilityDateLabel.format(cutoff)+'.':'');
    } else if (key === 'swap_easy' && chore && replacement)
      copy = '”' + chore.title + '” ersätts med ”' + replacement.title + '”. Ingen belöning delas ut för uppgiften som tas bort.';
    else if (key.startsWith('remove_easy') && chore)
      copy = '”' + chore.title + '” tas bort från din lista utan att ge XP eller mynt.';
    else if (key === 'grant_creature_xp' && companion)
      copy = companion.creature_name + ' får 20 varelse-XP direkt.';
    else if (key === 'creature_xp_target_next' && companion)
      copy = companion.creature_name + ' får bonus-XP efter nästa godkända uppdrag.';
    else copy = definition.abilityDescription;
    panel.querySelector('p').textContent=copy;
    const button=dialog.querySelector('[data-use-creature]');
    const busy=dialog.getAttribute('aria-busy')==='true';
    const blocked=dialog.dataset.abilityBlocked==='true'||pendingCreatureRequest(creature.id);
    button.disabled=busy||blocked||!valid;
    if (!blocked) button.textContent=waits?'Skicka förfrågan':'Använd kraft';
  }
  root.addEventListener('change', event => {
    if (event.target.matches('[data-ability-dialog] select')) refreshAbilityPreview();
  });
  function openCreatureAbility(id) {
    const creature = data.creatures.find((item) => item.id === id);
    if (!creature) return;
    const definition = creatureDefinition(creature.creature_name);
    if (!definition) return;
    const effectKey = definition.abilityKey;
    const pendingRequest = pendingCreatureRequest(id);
    const activeEffect = data.creatureEffects.find((effect) => effect.creature_id === creature.id && effect.uses_remaining > 0 && (!effect.expires_at || new Date(effect.expires_at).getTime() > Date.now()));
    const levelXp = creature.creature_xp % 100;
    const cooldownEnd = creature.cooldown_until ? new Date(creature.cooldown_until).getTime() : 0;
    const cooldownRemaining = Math.max(0, cooldownEnd - Date.now());
    const cooldownText = cooldownRemaining ? (window.formatAbilityCountdown?.(cooldownRemaining) || new Intl.DateTimeFormat('sv-SE',{dateStyle:'medium',timeStyle:'short'}).format(new Date(cooldownEnd))) : '';
    const assignedTasks = data.allChores.filter((chore) => chore.kind === 'weekly' && chore.is_active && data.plan && chore.plan_id === data.plan.id && (chore.chore_assignments || []).some((assignment) => assignment.user_id === data.member.user_id) && !data.submissions.some((submission) => submission.chore_id === chore.id && submission.user_id === data.member.user_id && ['pending_approval','approved'].includes(submission.status)));
    const allowedDifficulty = ['extend_medium_deadline','request_remove_medium','request_remove_medium_streak'].includes(effectKey) ? ['Mellan'] : ['remove_easy_once','remove_easy_repeat','extend_easy_deadline','request_transfer_easy','swap_easy'].includes(effectKey) ? ['Lätt'] : ['Lätt','Mellan'];
    const targetTasks = assignedTasks.filter((chore) => (!taskEffects.has(effectKey) || allowedDifficulty.includes(chore.difficulty)) && (effectKey !== 'deadline_grace' || (() => { const assignment = chore.chore_assignments?.find((item) => item.user_id === data.member.user_id); const deadline = assignment?.deadline_at || chore.deadline_at; return deadline && new Date(deadline).getTime() < Date.now(); })()));
    const targets = data.creatures.filter((item) => !item.is_cursed && !item.consumed_at && item.id !== creature.id);
    const needsTask = taskEffects.has(effectKey);
    const needsCreature = ['grant_creature_xp','creature_xp_target_next'].includes(effectKey);
    const needsMember = ['request_transfer_easy','request_transfer_easy_medium'].includes(effectKey);
    const needsSwap = effectKey === 'swap_easy';
    const status = pendingRequest ? 'Väntar på admin' : creature.consumed_at ? 'Förbrukad' : creature.level < (definition.minLevel || 1) ? `Låses upp på nivå ${definition.minLevel}` : activeEffect ? 'Aktivt' : cooldownText ? `Vilar · ${cooldownText}` : 'Redo';
    const activationLabel = pendingRequest ? 'Väntar på admin' : creature.consumed_at ? 'Förbrukad' : creature.level < (definition.minLevel || 1) ? `Nivå ${definition.minLevel}` : activeEffect ? 'Aktivt' : cooldownText ? `Vilar · ${cooldownText}` : 'Använd kraft';
    const blocked = Boolean(pendingRequest || creature.is_cursed || creature.consumed_at || creature.level < (definition.minLevel || 1) || activeEffect || cooldownText);
    const taskOptions = targetTasks.map((chore) => `<option value="${escHtml(chore.id)}">${escHtml(chore.title)} · ${escHtml(chore.difficulty)}</option>`).join('');
    const targetOptions = targets.map((item) => `<option value="${escHtml(item.id)}">${escHtml(item.creature_name)} · nivå ${item.level}</option>`).join('');
    const memberOptions = data.members.filter((member) => member.user_id !== data.member.user_id).map((member) => `<option value="${escHtml(member.user_id)}">${escHtml(member.display_name)}</option>`).join('');
    const replacementOptions = data.allChores.filter((chore) => chore.kind === 'weekly' && chore.is_active && chore.difficulty === 'Lätt' && chore.plan_id === data.plan?.id && !(chore.chore_assignments || []).length).map((chore) => `<option value="${escHtml(chore.id)}">${escHtml(chore.title)}</option>`).join('');
    const selectors = `${needsTask ? `<label class="ability-field">Välj uppgift<select data-ability-task required><option value="" selected disabled>Välj här</option>${taskOptions}</select>${!taskOptions ? '<small>Du har inga tillgängliga uppgifter som passar den här kraften.</small>' : ''}</label>` : ''}${needsCreature ? `<label class="ability-field">Välj varelse<select data-ability-creature required><option value="" selected disabled>Välj här</option>${targetOptions}</select>${!targetOptions ? '<small>Du behöver en annan aktiv varelse.</small>' : ''}</label>` : ''}${needsMember ? `<label class="ability-field">Välj familjemedlem<select data-ability-member required><option value="" selected disabled>Välj här</option>${memberOptions}</select>${!memberOptions ? '<small>Det finns ingen annan aktiv familjemedlem.</small>' : ''}</label>` : ''}${needsSwap ? `<label class="ability-field">Välj ersättningsuppgift<select data-ability-replacement required><option value="" selected disabled>Välj här</option>${replacementOptions}</select>${!replacementOptions ? '<small>Det finns ingen ledig lätt uppgift i veckoplanen.</small>' : ''}</label>` : ''}`;
    const unavailableTarget = (needsTask && !targetOptions) || (needsCreature && !targetOptions) || (needsMember && !memberOptions) || (needsSwap && !replacementOptions);
    const art = mascot(definition.icon, 114, definition.palette);
    window.openModal?.(`<button class="modal-close" data-close aria-label="Stäng">${uiIcon('close')}</button><section class="creature-ability-detail" data-ability-dialog="${escHtml(creature.id)}" data-ability-blocked="${blocked || unavailableTarget}"><div class="creature-detail-art">${art}</div><div class="eyebrow">${escHtml(definition.label)} · NIVÅ ${creature.level}</div><h2>${escHtml(definition.name)}</h2><p>${escHtml(definition.abilityDescription)}</p><div class="ability-xp"><div><b>Varelse-XP</b><span>${creature.creature_xp} XP · ${levelXp}/100 till nästa nivå</span></div><div class="progress"><span style="width:${levelXp}%"></span></div></div><div class="ability-status ${blocked?'is-muted':'is-ready'}">${blocked && !creature.consumed_at && !cooldownText ? uiIcon('lock') : activeEffect ? uiIcon('sparkle') : uiIcon(cooldownText ? 'clock' : creature.consumed_at ? 'close' : 'check')} ${escHtml(status)}</div>${activeEffect ? `<p class="ability-active-effect">Effekten väntar på rätt uppgift${activeEffect.expires_at ? ` · går ut ${new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeStyle:'short'}).format(new Date(activeEffect.expires_at))}` : ''}.</p>` : ''}${selectors}<div class="ability-preview" data-ability-preview role="status"><b>Det här händer</b><p></p></div><button class="primary-button" type="button" data-use-creature="${escHtml(creature.id)}" ${blocked || unavailableTarget ? 'disabled' : ''}>${escHtml(activationLabel)}</button></section>`);
    refreshAbilityPreview();
  }
  async function useCreatureAbility(button) {
    const id = button.dataset.useCreature;
    const dialog=button.closest('[data-ability-dialog]');
    if (!dialog || button.disabled || dialog.getAttribute('aria-busy')==='true' ||
        [...dialog.querySelectorAll('select[required]')].some(field=>!field.value)) return;
    const keyName = `creature-ability:${data.familyId}:${id}`;
    let requestKey = sessionStorage.getItem(keyName);
    if (!requestKey) { requestKey = crypto.randomUUID(); sessionStorage.setItem(keyName, requestKey); }
    dialog.setAttribute('aria-busy','true');
    button.disabled = true;
    try {
      const result = await call(client.rpc('use_creature_ability', {
        p_family_id: data.familyId,
        p_creature_instance_id: id,
        p_request_key: requestKey,
        p_target_chore_id: root.querySelector('[data-ability-task]')?.value || null,
        p_secondary_chore_id: root.querySelector('[data-ability-replacement]')?.value || null,
        p_target_creature_id: root.querySelector('[data-ability-creature]')?.value || null,
        p_target_user_id: root.querySelector('[data-ability-member]')?.value || null
      }));
      if (!result?.ok) {
        sessionStorage.removeItem(keyName);
        button.disabled = false;
        window.showToast?.(abilityErrorText({ message: result?.message || 'Förmågan kunde inte aktiveras.' }));
        return;
      }
      sessionStorage.removeItem(keyName);
      await refresh();
      window.openModal?.(`<div class="ability-result"><div class="eyebrow">${result.status === 'pending_admin' ? 'VÄNTAR PÅ ADMIN' : 'FÖRMÅGAN ÄR AKTIVERAD'}</div><h2>${escHtml(result.creature_name || 'Varelsen')}</h2><p>${escHtml(result.message || 'Förmågan har aktiverats.')}</p><button class="primary-button" data-close>Klart</button></div>`);
    } catch (error) {
      if (/choose |already submitted|not available|not active|deadline|already consumed|cooldown|unlocks at|curse tasks|family member/i.test(error.message || '')) sessionStorage.removeItem(keyName);
      window.showToast?.(abilityErrorText(error));
      button.disabled = false;
    } finally {
      dialog.removeAttribute('aria-busy');
      if (dialog.isConnected) refreshAbilityPreview();
    }
  }
  function abilityRequestTitle(type) {
    return type === 'deadline_grace' ? 'Extra inlämningsmöjlighet' : type === 'transfer' ? 'Överföring av uppgift' : 'Borttagning av uppgift';
  }
  window.familyAbilityNoticeActions = () => {
    if (data.member?.role !== 'admin' || window.demoSandbox.active) return [];
    return data.abilityRequests.filter((r) => r.status === 'pending' && r.requester_id !== data.member.user_id).map((r) => ({
      id: r.id, kind: 'ability',
      title: abilityRequestTitle(r.request_type),
      by: [data.members.find((m) => m.user_id === r.requester_id)?.display_name || 'Familjemedlem',
        data.allChores.find((c) => c.id === r.chore_id)?.title].filter(Boolean).join(' · '),
      at: new Date(r.created_at).getTime(),
    }));
  };
  function renderAbilityRequests() {
    const section = document.getElementById('creature-ability-requests');
    const form = document.getElementById('admin-create-quest');
    if (!form || data.member.role !== 'admin') { section?.remove(); return; }
    const pending = data.abilityRequests.filter((request) => request.status === 'pending' && request.requester_id !== data.member.user_id);
    const members = new Map(data.members.map((member) => [member.user_id, member.display_name]));
    const rows = pending.map((request) => {
      const chore = data.allChores.find((item) => item.id === request.chore_id);
      const title = abilityRequestTitle(request.request_type);
      const detail = `${members.get(request.requester_id) || 'Medlem'} · ${chore?.title || 'uppgift'}${request.target_user_id ? ` → ${members.get(request.target_user_id) || 'familjemedlem'}` : ''}`;
      return `<div class="approval-row ability-request-row"><div class="admin-list-copy"><b>${title}</b><small>${escHtml(detail)}</small></div><div class="admin-approval-actions"><button type="button" class="primary-button" data-ability-decision="approved" data-ability-request="${escHtml(request.id)}">Godkänn</button><details class="approval-ability-reject"><summary class="filter-tab">Neka</summary><label>Anledning <small>(valfritt)</small><input class="rejection-reason" data-ability-reason maxlength="500" placeholder="Kort förklaring"></label><button type="button" class="filter-tab admin-remove" data-ability-decision="rejected" data-ability-request="${escHtml(request.id)}">Bekräfta</button></details></div></div>`;
    }).join('');
    const card = section || document.createElement('section');
    card.id = 'creature-ability-requests'; card.className = 'card admin-section creature-ability-requests';
    const markup = `<div class="section-head"><div><h2 id="admin-ability-requests-title" tabindex="-1">Varelseförfrågningar</h2></div><span class="level-chip">${pending.length} VÄNTAR</span></div>${rows || '<p class="admin-muted">Inga varelseförfrågningar väntar.</p>'}`;
    if (card.innerHTML !== markup) card.innerHTML = markup;
    if (!section) form.closest('.admin-section')?.before(card);
  }
  function decorateDemoAdmin(form) {
    if (!form || !window.demoSandbox.active || data.member?.role !== 'admin') return;
    const state = window.gameState;
    if (!state) return;
    let bankCard = document.getElementById('admin-chore-bank');
    if (!bankCard) {
      bankCard = document.createElement('section');
      bankCard.id = 'admin-chore-bank';
      bankCard.className = 'card admin-section admin-chore-bank';
      bankCard.innerHTML = '<div class="section-head"><div><div class="eyebrow">EXTRA ÄVENTYR · DEMO</div><h2>Sysselbanken</h2><p class="admin-muted">Prova att skapa och plocka extrasysslor. Alla ändringar stannar i demoläget.</p></div><span class="level-chip">ENDAST DEMO</span></div><form id="demo-admin-create-bank-item" class="admin-quest-form bank-chore-form"><label>Sysslans namn<input name="title" required maxlength="85" placeholder="Till exempel: Vattna blommorna"></label><label>Beskrivning<input name="description" maxlength="300" placeholder="Kort instruktion"></label><label>XP-belöning<input name="xp" type="number" min="0" max="500" value="15" required></label><label>Myntbelöning<input name="tokens" type="number" min="0" max="100" value="3" required></label><label>Svårighetsgrad<select name="difficulty"><option value="Lätt">Lätt</option><option value="Mellan">Mellan</option><option value="Svår">Svår</option></select></label><label>Personer som behövs<input name="requiredPeople" type="number" min="1" max="8" value="1" required></label><label>Vila efter utdelning (dagar)<input name="cooldownDays" type="number" min="0" max="365" value="7" required></label><button class="primary-button" type="submit">＋ Lägg i Sysselbanken</button></form><div class="bank-admin-list"></div>';
      form.closest('.admin-section')?.after(bankCard);
    }
    const items = state.demoBankItems || [];
    const bankList = bankCard.querySelector('.bank-admin-list');
    const bankMarkup = items.length ? items.map((item) => `<div class="admin-list-row"><div class="admin-list-copy"><b>${escHtml(item.title)}</b><small>${escHtml(item.difficulty || 'Lätt')} · ${item.xp_reward} XP · ${item.token_reward} mynt · ${Number(item.required_people)||1} person${Number(item.required_people)===1?'':'er'} · ${bankCooldownDays(item)} dagars vila${item.cooldown_until && new Date(item.cooldown_until).getTime()>Date.now() ? ' · Vilar' : ' · Tillgänglig'}</small>${item.description ? `<small>${escHtml(item.description)}</small>` : ''}</div><button type="button" class="filter-tab" data-demo-edit-bank="${escHtml(item.id)}">Redigera</button><button type="button" class="filter-tab admin-remove" data-demo-delete-bank="${escHtml(item.id)}">Ta bort</button></div>`).join('') : '<p class="admin-muted">Banken är tom. Lägg till en syssla för att prova den.</p>';
    if (bankList && bankList.dataset.signature !== bankMarkup) { bankList.innerHTML = bankMarkup; bankList.dataset.signature = bankMarkup; }

    let weekCard = document.getElementById('demo-weekly-chores');
    if (!weekCard) {
      weekCard = document.createElement('section');
      weekCard.id = 'demo-weekly-chores';
      weekCard.className = 'card admin-section admin-weekly-chores';
      document.getElementById('admin-chore-bank')?.before(weekCard);
    }
    const allWeekChores = [...(state.demoWeeklyChores || [])];
    for (const chore of state.customQuests || []) if (!allWeekChores.some((entry) => String(entry.id) === String(chore.id))) allWeekChores.push(chore);
    const chores = allWeekChores;
    const weekMarkup = `<div class="section-head"><div><h2>Veckans uppgifter</h2><p class="admin-muted">Redigera veckans uppgifter i en isolerad kopia. Inget sparas på familjekontot.</p></div><span class="level-chip">${chores.length} SYSSLOR</span></div>${chores.map((chore) => `<div class="admin-list-row"><div class="admin-list-copy"><b>${escHtml(chore.title)}</b><small>${escHtml(chore.assignedTo || 'Familjeuppgift')}</small><small>${escHtml(chore.difficulty || 'Lätt')} · ${Number(chore.xp) || 0} XP · ${Number(chore.tokens) || 0} mynt</small></div><button type="button" class="filter-tab" data-edit-demo-weekly="${escHtml(chore.id)}">Redigera</button></div>`).join('') || '<p class="admin-muted">Inga veckosysslor i demoläget än.</p>'}`;
    if (weekCard.innerHTML !== weekMarkup) weekCard.innerHTML = weekMarkup;
  }

  function decorateDemoQuests() {
    if (!window.demoSandbox.active) return;
    const current = document.querySelector('#view-root .chore-bank-card');
    const state = window.gameState;
    if (!current || !state) return;
    const members = data.members.length ? data.members : [{ user_id: data.member?.user_id || 'demo-admin', display_name: data.member?.display_name || 'Admin' }];
    const now = Date.now();
    const items = state.demoBankItems || [];
    const html = `<section class="card chore-bank-card demo-chore-bank"><div class="chore-bank-heading"><div><div class="eyebrow">EXTRA ÄVENTYR</div><h2>Sysselbanken</h2><p>Reservera en extrasyssla. När alla platser är fyllda får deltagarna uppgiften.</p></div><span class="chore-bank-mark">＋</span></div>${items.length ? `<div class="chore-bank-list">${items.filter((item) => item.is_active !== false).map((item) => { const reserved = Array.isArray(item.reserved_by) ? item.reserved_by : []; const needed = Math.max(1, Number(item.required_people) || 1); const until = item.cooldown_until ? new Date(item.cooldown_until).getTime() : 0; const cooling = until > now; const left = cooling ? Math.max(1, Math.ceil((until - now) / 86400000)) : 0; return `<article class="chore-bank-offer"><div class="chore-bank-icon">${uiIcon('basket')}</div><div class="chore-bank-copy"><b>${escHtml(item.title)}</b><small>${escHtml(item.description || 'Extra syssla')}</small><small>${cooling ? `Vilar i ${left} dagar` : `${reserved.length}/${needed} personer reserverade`} · ${bankCooldownDays(item)} dagars vila</small></div><div class="bank-claim-actions">${cooling ? '<span class="level-chip">VILAR</span>' : members.map((member) => { const already = reserved.includes(member.user_id); return `<button class="filter-tab bank-join-button" type="button" data-demo-bank-reserve="${escHtml(item.id)}" data-demo-bank-user="${escHtml(member.user_id)}" ${already ? 'disabled' : ''}>${already ? 'Reserverad: ' : 'Anslut: '}${escHtml(member.display_name)}</button>`; }).join('')}</div></article>`; }).join('')}</div>` : `<div class="chore-bank-empty"><span>${uiIcon('sprout')}</span><b>Inga extrasysslor just nu</b><small>Skapa en syssla i adminpanelen för att prova banken.</small></div>`}</section>`;
    const signature = JSON.stringify(items);
    if (current.dataset.demoBankSignature !== signature) { current.outerHTML = html; document.querySelector('#view-root .demo-chore-bank').dataset.demoBankSignature = signature; }
  }

  function syncBankListingForm(form) {
    if (!form) return;
    const {scheduledFor,requiredPeople,manualRepublish,cooldownDays}=form.elements;
    scheduledFor.min=window.familyCalendar.dayKey();
    scheduledFor.required=Number(requiredPeople.value)>1;
    const dateHint = form.querySelector('[data-composer-date-hint]');
    const dateCopy = scheduledFor.required ? 'Välj dag när flera ska hjälpa till.' : 'Valfritt för en person.';
    if (dateHint && dateHint.textContent !== dateCopy) dateHint.textContent = dateCopy;
    const dated=Boolean(scheduledFor.value);
    const auto=!manualRepublish.checked&&!dated;
    cooldownDays.required=auto;
    form.querySelector('[data-bank-cooldown]').hidden=!auto;
    const help=form.querySelector('#bank-v2-mode-help');
    const text=dated?'En daterad syssla gäller en omgång. Välj ”Lägg ut igen” för att öppna en ny dag.'
      :auto?'Sysslan kommer tillbaka automatiskt efter vilotiden.'
      :'Sysslan kommer inte tillbaka förrän en vuxen väljer ”Lägg ut igen”.';
    if(help.textContent!==text) help.textContent=text;
  }
  document.addEventListener('change',event=>{
    if(event.target.form?.id==='admin-create-bank-chore') syncBankListingForm(event.target.form);
  });
  function showComposerReward(form) {
    const reward = form.querySelector('[data-composer-reward]');
    if (!reward) return;
    const value = `${form.elements.xp.value} XP · ${form.elements.tokens.value} mynt`;
    if (reward.textContent !== value) reward.textContent = value;
  }
  function decorateComposerReward(form) {
    const existing = form.querySelector('[data-composer-difficulty]');
    if (existing) return existing;
    const label = form.elements.difficulty.closest('label');
    const group = document.createElement('div');
    group.dataset.composerDifficulty = '';
    label.before(group);
    const reward = document.createElement('output');
    reward.id = `${form.id}-reward`;
    reward.dataset.composerReward = '';
    reward.setAttribute('aria-label', 'Belöning');
    form.elements.difficulty.setAttribute('aria-describedby', reward.id);
    group.append(label, reward);
    for (const name of ['xp', 'tokens']) {
      const field = form.elements[name];
      field.closest('label').replaceWith(field);
      field.hidden = true;
    }
    showComposerReward(form);
    return group;
  }
  document.addEventListener('change', event => {
    if (event.target.name === 'difficulty' && event.target.form) showComposerReward(event.target.form);
  });
  const composerFeedback = new Map();
  const invalidFocusPending = new WeakSet();
  const composerForm = form => form?.matches('form[data-simple-planner],form[data-simple-bank-composer]');
  function paintComposerFeedback(form) {
    const feedback = form.querySelector('[data-composer-feedback]');
    const button = form.querySelector('button[type="submit"]');
    const state = composerFeedback.get(form.dataset.adminDraftScope);
    const pending = state?.kind === 'pending';
    if (pending) button.disabled = true;
    else if (button.hasAttribute('aria-busy')) button.disabled = false;
    if (pending) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
    if (!feedback) return;
    feedback.dataset.composerFeedback = state?.kind || '';
    const msg = state?.message || '';
    if (feedback.textContent !== msg) feedback.textContent = msg;
  }
  function setComposerFeedback(form, kind, message) {
    if (kind === 'error' && /failed to fetch|networkerror|load failed|network request failed|fetcherror/i.test(message)) {
      message = 'Kunde inte bekräfta att sysslan sparades. Kontrollera listan innan du försöker igen.';
    }
    const scope = form.dataset.adminDraftScope;
    if (!scope) {
      if (kind === 'error') window.showToast?.(message);
      return;
    }
    if (kind) composerFeedback.set(scope, {kind, message});
    else composerFeedback.delete(scope);
    const live = document.getElementById(form.id);
    // Keep an error with the exact draft it belongs to, not a different member or week.
    if (live?.dataset.adminDraftScope === scope) paintComposerFeedback(live);
  }
  function decorateComposerTools(form) {
    const title = form.elements.title;
    const past = [...data.allChores].filter(item => item.kind === 'weekly')
      .sort((a,b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const seen = new Set(), recent = [];
    for (const item of past) {
      const name = baseWeeklyTitle(item.title);
      const key = name.replace(/\s+/g,' ').toLocaleLowerCase('sv-SE');
      if (!name || name.length > title.maxLength || seen.has(key)) continue;
      seen.add(key);
      recent.push(name);
      if (recent.length === 4) break;
    }
    title.placeholder='Till exempel duka bordet';
    if (recent.length) {
      const list = document.createElement('details');
      list.className = 'composer-reuse';
      list.innerHTML = `<summary>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2"/>
        </svg>Tidigare namn
      </summary><div class="composer-reuse-list"></div>`;
      for (const name of recent) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = name;
        button.addEventListener('click', () => {
          title.value = name;
          title.dispatchEvent(new Event('input',{bubbles:true}));
          list.open = false;
          title.focus({preventScroll:true});
        });
        list.lastElementChild.append(button);
      }
      title.closest('label').after(list);
    }
    ChoreArt.attach(form);
    const feedback = document.createElement('div');
    feedback.dataset.composerFeedback = '';
    feedback.setAttribute('role','status');
    feedback.setAttribute('aria-atomic','true');
    form.append(feedback);
  }
  function composerFieldError(field, message) {
    const id = `${field.form.id}-error-${field.name}`;
    let error = document.getElementById(id);
    const ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(x=>x && x!==id);
    if (message) {
      if (!error) {
        error = document.createElement('small');
        error.id = id;
        error.className = 'composer-field-error';
        field.closest('label')?.append(error);
      }
      error.textContent = message;
      field.setAttribute('aria-invalid','true');
      ids.push(id);
    } else {
      error?.remove();
      field.removeAttribute('aria-invalid');
    }
    if (ids.length) field.setAttribute('aria-describedby',ids.join(' '));
    else field.removeAttribute('aria-describedby');
  }
  function composerInvalidMessage(field) {
    if (field.name === 'title') return 'Skriv ett namn på sysslan.';
    if (field.name === 'quickAssignee') return 'Välj vem som ska göra sysslan.';
    if (field.name === 'scheduledFor') return field.validity.valueMissing
      ? 'Välj en dag när flera ska hjälpa till.' : 'Välj i dag eller en senare dag.';
    if (field.name === 'requiredPeople') return `Ange mellan 1 och ${field.max} deltagare.`;
    if (field.name === 'estimatedMinutes') return 'Ange mellan 1 och 600 minuter.';
    if (field.name === 'cooldownDays') return 'Ange mellan 0 och 365 dagars vila.';
    return '';
  }
  document.addEventListener('invalid', event => {
    const field = event.target, form = field.form;
    if (!composerForm(form)) return;
    const message = composerInvalidMessage(field);
    if (!message) return;
    event.preventDefault();
    const details = field.closest('.admin-form-options');
    if (details) details.open = true;
    composerFieldError(field,message);
    if (!invalidFocusPending.has(form)) {
      invalidFocusPending.add(form);
      setTimeout(() => { invalidFocusPending.delete(form); if (field.isConnected) field.focus(); },0);
    }
  }, true);
  function refreshComposerValidation(event) {
    const field = event.target, form = field.form;
    if (!composerForm(form)) return;
    if (field.name === 'title') field.setCustomValidity(field.value && !field.value.trim() ? 'Skriv ett namn på sysslan.' : '');
    if (form.id === 'admin-create-bank-chore' && field.name === 'requiredPeople') {
      syncBankListingForm(form);
      if (form.elements.scheduledFor.validity.valid && form.elements.scheduledFor.hasAttribute('aria-invalid')) composerFieldError(form.elements.scheduledFor,'');
    }
    if (field.validity?.valid && field.hasAttribute('aria-invalid')) composerFieldError(field,'');
    if (composerFeedback.get(form.dataset.adminDraftScope)?.kind === 'error') setComposerFeedback(form,'','');
  }
  document.addEventListener('input',refreshComposerValidation);
  document.addEventListener('change',refreshComposerValidation);
  document.addEventListener('submit', event => {
    const form = event.target;
    if (!composerForm(form)) return;
    if (composerFeedback.get(form.dataset.adminDraftScope)?.kind === 'pending' || !form.elements.title.value.trim()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!form.elements.title.value.trim()) {
        composerFieldError(form.elements.title,'Skriv ett namn på sysslan.');
        form.elements.title.focus();
      }
    }
  }, true);
  function enhanceBankComposer(form) {
    if (form.dataset.simpleBankComposer !== undefined) return;
    form.dataset.simpleBankComposer = '';
    const button = form.querySelector('button[type="submit"]');
    const options = document.createElement('details');
    options.className = 'admin-form-options bank-composer-options';
    options.innerHTML = '<summary>Ikon, beskrivning och planering</summary>';
    form.insertBefore(options, button);
    options.append(form.elements.description.closest('label'), form.elements.estimatedMinutes.closest('label'), form.querySelector('.bank-v2-publish-options'));
    decorateComposerReward(form);
    form.elements.title.closest('label').classList.add('composer-name');
    form.elements.requiredPeople.closest('label').classList.add('composer-people');
    button.textContent = 'Lägg i Sysselbanken';
    decorateComposerTools(form);
    options.querySelector('summary').after(form.querySelector('.art-panel'));
  }
  function enhanceWeeklyComposer(form,plan) {
    if(!form||!plan||form.hasAttribute('data-simple-planner')) return;
    const schedule=form.querySelector('input[name="scheduleMode"]')?.closest('fieldset');
    const title=form.querySelector('[name="title"]')?.closest('label');
    const button=form.querySelector('button[type="submit"]');
    if(!schedule||!title||!button) return;
    const isCurrent=form.id==='admin-create-quest';
    const {dayNumber,mondayOf}=window.familyCalendar;
    const dayToday=dayNumber(), firstDay=isCurrent?dayToday-mondayOf(dayToday)+1:1;
    const quick=document.createElement('fieldset');
    quick.className='admin-quick-choice';
    quick.dataset.quickChoice='';
    quick.innerHTML=`<label>Ansvarig<select name="quickAssignee"><option value="">Välj person</option>${data.members.map(member=>`<option value="${escHtml(member.user_id)}">${escHtml(member.display_name)}</option>`).join('')}</select></label>
      <label>Dag<select name="quickDay"><option value="">Valfri dag</option>${weekdayNames.map((day,index)=>`<option value="${index+1}" ${index+1<firstDay?'disabled':''}>${escHtml(day[0].toUpperCase()+day.slice(1))}</option>`).join('')}</select></label>`;
    title.classList.add('composer-name');
    title.firstChild.textContent = 'Sysslans namn';
    title.after(quick);
    quick.after(decorateComposerReward(form));
    const mode=document.createElement('label');
    mode.innerHTML='<input type="radio" name="scheduleMode" value="quick"> En ansvarig';
    schedule.querySelector('legend')?.after(mode);
    mode.querySelector('input').checked=true;
    const options=document.createElement('details');
    options.className='admin-form-options';
    options.innerHTML='<summary>Beskrivning och planering</summary>';
    form.insertBefore(options,button);
    for(const inputName of ['detail','repeatWeekly']){
      const field=form.elements[inputName]?.closest('label');
      if(field) options.append(field);
    }
    options.append(schedule);
    const dayMode=schedule.querySelector('[name="scheduleMode"][value="days"]');
    if(dayMode?.nextSibling) dayMode.nextSibling.textContent=' Planera flera dagar';
    const preview=document.createElement('div');
    preview.className='admin-week-preview';
    preview.hidden=true;
    const caption=document.createElement('b');
    caption.textContent='Förhandsvisning';
    const dates=document.createElement('ul');
    dates.setAttribute('aria-label','Dag och ansvarig');
    preview.append(caption,dates);
    preview.dataset.weekPreview='';
    const daySummary=schedule.querySelector('[data-schedule-summary]');
    daySummary?.after(preview);
    const assignees=form.querySelector('[data-count-assignees]');
    if(assignees) options.append(assignees);
    form.dataset.simplePlanner='';
    syncWeeklyMode(form);
    const disclosure=document.createElement('details');
    disclosure.className='admin-add-quest';
    disclosure.innerHTML=`<summary>${adminDisclosureIcon}<span>Lägg till syssla</span></summary>`;
    form.before(disclosure);
    disclosure.append(form);
    button.textContent='Spara syssla';
    decorateComposerTools(form);
    if(plan.status!=='open') button.disabled=true;
  }
  // Keep the existing details and forms mounted while the selected week changes.
  function weeklyToolbarState(nav) {
    const next = nav?.dataset.section === 'next';
    const form = nav?.dataset.group === 'planner' ? document.getElementById(next ? 'admin-next-week-quest' : 'admin-create-quest') : null;
    return { form, disclosure: form?.closest('details.admin-add-quest'), plan: next ? data.nextPlan : data.plan };
  }
  window.syncAdminWeeklyToolbar = (nav = document.querySelector('#view-root .admin-workspace')) => {
    const button = nav?.querySelector('[data-admin-add-weekly]');
    if (!button) return;
    const { form, disclosure, plan } = weeklyToolbarState(nav);
    button.hidden = !disclosure;
    if (!disclosure) return;
    const expanded = disclosure.open;
    const unavailable = plan?.status !== 'open';
    button.disabled = unavailable;
    button.setAttribute('aria-controls', form.id);
    button.setAttribute('aria-expanded', String(expanded));
    const label = unavailable ? 'Veckan är stängd' : expanded ? 'Stäng formuläret' : 'Lägg till syssla';
    const caption = button.querySelector('[data-admin-add-label]');
    if (caption.textContent !== label) caption.textContent = label;
  };
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-admin-add-weekly]');
    if (!button || button.disabled) return;
    const nav = button.closest('.admin-workspace');
    const { form, disclosure, plan } = weeklyToolbarState(nav);
    if (!disclosure || plan?.status !== 'open') return;
    disclosure.open = !disclosure.open;
    window.syncAdminWeeklyToolbar(nav);
    if (disclosure.open) form.elements.title?.focus();
  });
  document.addEventListener('toggle', event => {
    if (event.target.matches?.('details.admin-add-quest')) window.syncAdminWeeklyToolbar();
  }, true);
  function syncWeeklyMode(form) {
    const mode=form.querySelector('[name="scheduleMode"]:checked')?.value;
    if(form.elements.quickAssignee) form.elements.quickAssignee.required=mode==='quick';
    for(const [selector,visible] of [['[data-quick-choice]',mode==='quick'],['[data-frequency-choice]',mode==='count'],['[data-weekday-choice]',mode==='days'],['[data-count-assignees]',mode==='count']]){
      const element=form.querySelector(selector);
      if(element) element.hidden=!visible;
    }
  }
  const adminDraftForms = ['admin-create-quest','admin-next-week-quest','admin-create-bank-chore'];
  const adminDrafts = new Map();
  let restoreDraftFocus;
  function adminDraftScope(id){
    if (!data.familyId || data.member?.role !== 'admin' || window.demoSandbox.active) return '';
    const plan=id==='admin-create-quest'?data.plan:id==='admin-next-week-quest'?data.nextPlan:null;
    if(id!=='admin-create-bank-chore' && plan?.status!=='open') return '';
    return JSON.stringify([data.familyId,data.member.user_id,plan?.id||'bank',id]);
  }
  function draftFields(form){
    const keys=new Map();
    const counts=new Map();
    for(const field of form.querySelectorAll('input[name],select[name],textarea[name]')){
      if(field.readOnly || (field.type==='hidden' && field.name!=='choreArt')) continue;
      const keyField=field.type==='checkbox'||field.type==='radio';
      const index=counts.get(field.name)||0;
      counts.set(field.name,index+1);
      const key=JSON.stringify([field.name,keyField?field.value:index]);
      keys.set(key,field);
    }
    return keys;
  }
  function saveAdminDraft(form){
    if(!adminDraftForms.includes(form?.id) || !form.isConnected) return;
    const scope=adminDraftScope(form.id);
    if(!scope || form.dataset.adminDraftScope!==scope) return;
    adminDrafts.set(form.id,{scope,values:new Map([...draftFields(form)].map(([key,field])=>[key,{value:field.value,checked:field.checked}])),
      more:Boolean(form.querySelector('.admin-form-options')?.open)});
  }
  document.addEventListener('input',event=>saveAdminDraft(event.target.form));
  document.addEventListener('change',event=>saveAdminDraft(event.target.form));
  document.addEventListener('toggle',event=>{
    if(event.target.matches?.('.admin-form-options')) {
      const form=event.target.closest('form');
      if(adminDrafts.has(form?.id)) saveAdminDraft(form);
    }
  },true);
  const approvalFocusSelector='[data-reason],[data-open-rejection],[data-cancel-rejection],[data-quest-decision],[data-curse-decision]';
  const approvalRows=()=>[...document.querySelectorAll('.admin-inbox [data-approval-key]')];
  function preserveReviewFocus(active){
    const row=active?.closest('.admin-inbox [data-approval-key]');
    if(!row||(!active.matches(approvalFocusSelector)&&active!==row)) return;
    if(document.querySelector('dialog[open]')) return;
    const selection=active.matches('textarea')?[active.selectionStart,active.selectionEnd,active.selectionDirection]:null;
    const key=row.dataset.approvalKey;
    // Rerender may replace every row. Restore only if the user has not moved elsewhere.
    queueMicrotask(()=>{
      if(active.isConnected||document.activeElement!==document.body||document.querySelector('dialog[open]')) return;
      const replacement=approvalRows().find(item=>item.dataset.approvalKey===key);
      if(!replacement?.getClientRects().length) return;
      const controls=[...row.querySelectorAll(approvalFocusSelector)];
      const target=active===row?replacement:replacement.querySelectorAll(approvalFocusSelector)[controls.indexOf(active)];
      if(!target||target.disabled||!target.getClientRects().length) return;
      target.focus({preventScroll:true});
      if(selection) target.setSelectionRange?.(...selection);
    });
  }
  window.beforeAdminComposerRender=()=>{
    restoreDraftFocus=null;
    const active=document.activeElement,form=active?.form;
    preserveReviewFocus(active);
    if(!form || !adminDraftForms.includes(form.id) || !adminDrafts.has(form.id)) return;
    const key=[...draftFields(form)].find(([,field])=>field===active)?.[0];
    if(key) restoreDraftFocus={key,scope:form.dataset.adminDraftScope,start:active.selectionStart,end:active.selectionEnd};
  };
  function restoreAdminDraft(form){
    if(!form || form.hasAttribute('data-admin-draft-scope')) return;
    const scope=adminDraftScope(form.id);
    form.dataset.adminDraftScope=scope;
    const draft=adminDrafts.get(form.id);
    if(!scope || draft?.scope!==scope){
      if(draft?.scope!==scope) adminDrafts.delete(form.id);
      return;
    }
    const fields=draftFields(form);
    for(const [key,field] of fields){
      const saved=draft.values.get(key);
      if(!saved) continue;
      if(field.type==='checkbox'||field.type==='radio') field.checked=saved.checked;
      else if(field.tagName!=='SELECT'||[...field.options].some(option=>option.value===saved.value&&!option.disabled)) field.value=saved.value;
    }
    const difficulty=form.elements.difficulty?.value;
    const rewards=window.choreDifficultyRewards[difficulty];
    if(rewards){form.elements.xp.value=rewards.xp;form.elements.tokens.value=rewards.tokens;}
    showComposerReward(form);
    if(form.id==='admin-create-bank-chore'){
      syncBankListingForm(form);
      const options=form.querySelector('.admin-form-options');
      if(options) options.open=draft.more;
    }
    else {
      form.closest('.admin-add-quest').open=true;
      form.querySelector('.admin-form-options').open=draft.more;
      syncWeeklyMode(form);
      form.querySelectorAll('[data-weekday-row]').forEach(row=>{
        const checkbox=row.querySelector('[name="weekdays"]');
        row.classList.toggle('is-selected',checkbox.checked);
        row.querySelector('select').disabled=!checkbox.checked;
      });
      updateWeekdaySummary(form);
    }
    if(restoreDraftFocus?.scope===scope){
      const target=fields.get(restoreDraftFocus.key);
      if(target?.getClientRects().length && !document.querySelector('dialog[open]')){
        target.focus({preventScroll:true});
        if(typeof restoreDraftFocus.start==='number') target.setSelectionRange?.(restoreDraftFocus.start,restoreDraftFocus.end);
      }
      restoreDraftFocus=null;
    }
  }
  function clearAdminDraft(form){
    if (adminDrafts.get(form.id)?.scope===form.dataset.adminDraftScope) adminDrafts.delete(form.id);
  }

  function readWeeklyChoice(element,values) {
    const mode=String(values.get('scheduleMode')||'count');
    if(mode==='quick'){
      const id=String(values.get('quickAssignee')||'');
      if(!data.members.some(member=>member.user_id===id)) throw new Error('Välj en ansvarig person.');
      const day=Number(values.get('quickDay'));
      if(day&&!Array.from(element.elements.quickDay.options).some(option=>Number(option.value)===day&&!option.disabled)) throw new Error('Välj en dag som inte har passerat.');
      return day?{mode:'days',schedule:[{day,user_id:id}],assignees:[],frequency:null}:{mode:'count',assignees:[id],frequency:1,schedule:[]};
    }
    const assignees=[...element.querySelectorAll('[name="assignees"]:checked')].map(input=>input.value);
    const schedule=[...element.querySelectorAll('[data-weekday-row]')].filter(row=>row.querySelector('[name="weekdays"]').checked)
      .map(row=>({day:Number(row.querySelector('[name="weekdays"]').value),user_id:row.querySelector('[name="weekdayAssignee"]').value}));
    if(mode==='count'&&!assignees.length) throw new Error('Välj minst en ansvarig person.');
    if(mode==='days'&&(!schedule.length||schedule.some(item=>!item.user_id))) throw new Error('Välj minst en dag och en ansvarig per dag.');
    return {mode,assignees,schedule,frequency:Number(values.get('frequency'))};
  }
  const readinessTaskLabels = { unassigned: 'Utan ansvarig', missing: 'Saknar inskick' };
  let readinessTaskDialog, readinessTaskView;
  const readinessDateFormatter = new Intl.DateTimeFormat('sv-SE', {weekday:'short', day:'numeric', month:'short', timeZone:'UTC'});
  function weekRewardReadiness() {
    const cutoff = Date.parse(data.plan?.auto_close_due_at);
    const closed = data.plan?.status === 'closed' || cutoff <= Date.now();
    const beforeCutoff = (date) => !Number.isFinite(cutoff) || !date || Date.parse(date) < cutoff;
    const weekChores = (data.weeklyChores || []).filter((chore) => beforeCutoff(chore.created_at));
    const curses = data.allChores.filter((chore) => chore.kind === 'curse' && chore.is_active && !chore.resolved_at && beforeCutoff(chore.created_at));
    const tasks = { unassigned: [], missing: [] };
    let pending = 0;
    if (!closed) {
      // The list and count use the same required rows as the checklist.
      for (const chore of [...weekChores, ...curses]) {
        const assignments = chore.chore_assignments || [];
        if (!assignments.length) tasks.unassigned.push({ chore });
        for (const assignment of assignments) {
          const latest = (chore.quest_submissions || []).filter((row) =>
            row.user_id === assignment.user_id && beforeCutoff(row.submitted_at) &&
            ['pending_approval', 'approved'].includes(row.status)
          ).sort((a,b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at) || String(a.id).localeCompare(String(b.id)))[0];
          if (!latest) tasks.missing.push({ chore, assignment });
          else if (latest.status === 'pending_approval') pending++;
        }
      }
    }
    return { closed, weekChores, curses, tasks, pending };
  }
  function updateReadinessTaskDialog(readiness) {
    if (!readinessTaskDialog?.open) return;
    if (data.member?.role !== 'admin' || window.demoSandbox.active || readinessTaskView.scope !== weeklyInfoScope() || readiness?.closed) {
      readinessTaskDialog.close();
      return;
    }
    if (!readiness) return;
    const rows = readiness.tasks[readinessTaskView.key];
    const count = readinessTaskDialog.querySelector('[data-readiness-task-total]');
    const total = readinessTaskView.key === 'missing'
      ? `${rows.length} inskick saknas`
      : `${rows.length} ${rows.length === 1 ? 'uppgift' : 'uppgifter'}`;
    if (count.textContent !== total) count.textContent = total;
    const list = readinessTaskDialog.querySelector('.admin-info-body');
    const names = new Map(data.members.map(member => [member.user_id, member.display_name]));
    const groups = new Map();
    for (const {chore, assignment} of rows) {
      const title = baseWeeklyTitle(chore.title.trim()) || chore.title;
      const key = weeklyTitleKey(title);
      if (!groups.has(key)) groups.set(key, {title, occurrences:new Map()});
      const occurrences = groups.get(key).occurrences;
      if (!occurrences.has(chore.id)) occurrences.set(chore.id, {chore, assignments:[]});
      if (assignment) occurrences.get(chore.id).assignments.push(assignment);
    }
    const formatDate = (day) => {
      const date = day && new Date(`${day}T12:00:00Z`);
      return date && Number.isFinite(date.getTime()) ? readinessDateFormatter.format(date) : '';
    };
    const byDate = ({assignments}) => assignments.map(row=>row.scheduled_for).filter(Boolean).sort()[0] || '9999';
    const markup = groups.size ? `<ul class="readiness-task-groups">${[...groups].sort(([,a],[,b])=>a.title.localeCompare(b.title,'sv')).map(([key,{title,occurrences}]) => {
      const items = [...occurrences.values()].sort((a,b)=>byDate(a).localeCompare(byDate(b)) || a.chore.title.localeCompare(b.chore.title,'sv',{numeric:true}));
      return `<li><details class="admin-info-occurrences" data-readiness-group="${escHtml(key)}">
        <summary>${adminDisclosureIcon}<span>${escHtml(title)}</span><small>${weeklyCount(items.length)}</small></summary>
        <ol class="readiness-task-list">${items.map(({chore,assignments},index) => {
          const day = byDate({assignments});
          const when = formatDate(day);
          const title = `Tillfälle ${index+1} · ${when || 'Ingen fast dag'}`;
          const people = assignments.map(({user_id,scheduled_for}) => {
            const name = names.get(user_id) || 'Medlem';
            const otherDay = scheduled_for !== day && formatDate(scheduled_for);
            return otherDay ? `${name} (${otherDay})` : name;
          });
          const meta = [people.length ? people.join(', ') : 'Ingen ansvarig', chore.kind === 'curse' ? 'Förbannelse' : ''].filter(Boolean).join(' · ');
          return `<li><b>${escHtml(title)}</b><small>${escHtml(meta)}</small></li>`;
        }).join('')}</ol>
      </details></li>`;
    }).join('')}</ul>` : '<p class="admin-muted" role="status">Inga uppgifter kvar i den här listan.</p>';
    if (readinessTaskView.markup !== markup) {
      const scroll = list.scrollTop;
      const expanded = new Set([...list.querySelectorAll('details[open]')].map(group=>group.dataset.readinessGroup));
      const focused = list.contains(document.activeElement);
      const focusKey = focused && document.activeElement.closest('details')?.dataset.readinessGroup;
      list.innerHTML = markup;
      let focusTarget;
      for (const group of list.querySelectorAll('details')) {
        group.open = expanded.has(group.dataset.readinessGroup);
        if (group.dataset.readinessGroup === focusKey) focusTarget = group.firstElementChild;
      }
      if (focused) (focusTarget || readinessTaskDialog.querySelector('.admin-info-close'))?.focus({preventScroll:true});
      list.scrollTop = scroll;
      readinessTaskView.markup = markup;
    }
  }
  function openReadinessTasks(trigger) {
    const key = trigger.dataset.weekReadinessTasks;
    if (!Object.hasOwn(readinessTaskLabels,key) || data.member?.role !== 'admin' || window.demoSandbox.active) return;
    const readiness = weekRewardReadiness();
    if (readiness.closed || !readiness.tasks[key].length || readinessTaskDialog?.open) return;
    if (!readinessTaskDialog) {
      readinessTaskDialog = document.createElement('dialog');
      readinessTaskDialog.className = 'admin-weekly-info readiness-task-dialog';
      readinessTaskDialog.setAttribute('aria-labelledby','readiness-task-title');
      readinessTaskDialog.innerHTML = '<header class="admin-info-header"><div><h2 id="readiness-task-title"></h2><p class="admin-muted" data-readiness-task-total></p></div><form method="dialog"><button class="admin-info-close" type="submit" aria-label="Stäng uppgiftslistan" autofocus>×</button></form></header><div class="admin-info-body"></div>';
      readinessTaskDialog.addEventListener('close', () => {
        if (readinessTaskDialog.open || !readinessTaskView) return;
        const {key, scope} = readinessTaskView;
        readinessTaskView = null;
        if (scope !== weeklyInfoScope() || data.member?.role !== 'admin') return;
        const source = document.querySelector(`[data-week-readiness-tasks="${key}"]`);
        const fallback = document.querySelector('#weekly-plan-card h2');
        if (!source && fallback) fallback.tabIndex = -1;
        (source || fallback)?.focus({preventScroll:true});
      });
      document.body.append(readinessTaskDialog);
    }
    readinessTaskView = {key, scope:weeklyInfoScope()};
    readinessTaskDialog.querySelector('h2').textContent = readinessTaskLabels[key];
    readinessTaskDialog.querySelector('.admin-info-body').replaceChildren();
    readinessTaskDialog.showModal();
    updateReadinessTaskDialog(readiness);
  }
  function renderWeekRewardReadiness(weekly) {
    const readiness = weekRewardReadiness();
    const { closed, weekChores, curses, tasks, pending } = readiness;
    const counts = { unassigned: tasks.unassigned.length, missing: tasks.missing.length, pending };
    const empty = !weekChores.length;
    const ready = !closed && !empty && !counts.unassigned && !counts.missing && !counts.pending && !curses.length;
    const status = closed ? 'STÄNGD' : empty ? 'INGA VECKOSYSSLOR' : ready ? 'REDO' : 'PÅGÅR';
    const intro = closed
      ? 'Veckan är stängd. Sysslor som skickades in i tid kan fortfarande godkännas.'
      : empty ? 'Det behövs minst en veckosyssla för att få diamantkistan.'
      : ready ? 'Allt är godkänt just nu. Om inget ändras delas diamantkistorna ut när veckan stängs.'
      : 'Alla ansvariga måste skicka in sina veckosysslor och familjens aktiva förbannelser i tid. Godkännanden kan göras efter stängningen.';
    const row = (key, value, label, action, target) => `<li data-week-readiness-count="${key}"><strong>${value}</strong><span>${label}</span>${value ? `<button class="filter-tab" type="button" ${target ? `data-week-readiness-jump="${target}"` : `data-week-readiness-tasks="${key}" aria-haspopup="dialog" aria-label="${action}: ${label}"`}>${action}</button>` : ''}</li>`;
    const markup = `<div class="section-head"><div><h2>Veckans diamantkista</h2><p class="admin-muted">${intro}</p></div><span class="level-chip">${status}</span></div>
      ${closed ? '<button class="filter-tab" type="button" data-week-readiness-jump="inbox">Öppna Godkännanden</button>' : `<p class="admin-muted">Veckan stängs på söndag kl. 23.59 svensk tid.</p>
      ${!empty || curses.length ? `<ul class="week-readiness-list" aria-label="Vad som återstår">
        ${row('unassigned', counts.unassigned, readinessTaskLabels.unassigned, 'Visa uppgifter')}
        ${row('missing', counts.missing, readinessTaskLabels.missing, 'Visa uppgifter')}
        ${row('pending', counts.pending, 'Väntar på godkännande', 'Öppna Godkännanden', 'inbox')}
        ${row('curses', curses.length, 'Aktiva förbannelser', 'Visa förbannelser', 'curses')}
      </ul><p class="admin-muted week-readiness-note">Varje ansvarig räknas för sig. Aktiva förbannelser kan också ingå.</p>` : ''}`}`;
    if (weekly.dataset.readinessMarkup !== markup) {
      weekly.innerHTML = markup;
      weekly.dataset.readinessMarkup = markup;
    }
    updateReadinessTaskDialog(readiness);
  }

  const bankAssigneeValue='__sysselbanken__';
  function decorateQuickBankAssignment(weekForm,bankForm){
    const quick=document.querySelector('#view-root [data-admin-quick-mode="create"]');
    const weekSelect=weekForm?.elements.quickAssignee;
    if(!quick||!weekSelect||!bankForm)return;
    const bankOption=weekSelect.querySelector('[data-bank-option]')||new Option('Sysselbanken',bankAssigneeValue);
    if(!bankOption.isConnected){bankOption.dataset.bankOption='';weekSelect.append(bankOption);}
    if(bankForm.querySelector('[data-quick-bank-assignee]'))return;
    const label=document.createElement('label');
    label.className='quick-bank-assignee';
    label.textContent='Ansvarig';
    const switcher=document.createElement('select');
    switcher.dataset.quickBankAssignee='';
    for(const option of weekSelect.options)switcher.append(option.cloneNode(true));
    switcher.value=bankAssigneeValue;
    label.append(switcher);
    (bankForm.querySelector('.composer-reuse') || bankForm.elements.title.closest('label')).after(label);
  }

  document.addEventListener('change',event=>{
    const field=event.target;
    const quick=document.querySelector('#view-root [data-admin-quick-mode="create"]');
    if(!quick||data.member?.role!=='admin'||window.demoSandbox.active)return;
    const week=document.getElementById('admin-create-quest'),bank=document.getElementById('admin-create-bank-chore');
    if(!week||!bank)return;
    const toBank=field===week.elements.quickAssignee&&field.value===bankAssigneeValue;
    const toPerson=field.matches('[data-quick-bank-assignee]')&&field.value!==bankAssigneeValue;
    if(!toBank&&!toPerson)return;
    // The title and icon follow the chore across assignment types.
    const source=toBank?week:bank,target=toBank?bank:week;
    if(source.elements.title.value||!target.elements.title.value)target.elements.title.value=source.elements.title.value;
    target.elements.choreArt.value=source.elements.choreArt.value;
    target.refreshArt();
    if(toBank){
      const last=adminDrafts.get(week.id)?.values.get(JSON.stringify(['quickAssignee',0]))?.value||'';
      field.value=last===bankAssigneeValue?'':last;
    }else{
      week.elements.quickAssignee.value=field.value;
      field.value=bankAssigneeValue;
    }
    if(!window.setAdminQuickBank?.(toBank))return;
    saveAdminDraft(week);
    saveAdminDraft(bank);
    const changed=toBank?bank.querySelector('[data-quick-bank-assignee]'):week.elements.quickAssignee;
    changed?.focus({preventScroll:true});
  },true);

  function decorateAdminForm() {
    const form = document.getElementById('admin-create-quest');
    if (!form) return;
    if (data.member.role === 'admin' && !document.getElementById('admin-chore-bank')) {
      const bankCard = document.createElement('section');
      bankCard.id = 'admin-chore-bank';
      bankCard.className = 'card admin-section admin-chore-bank';
      bankCard.innerHTML = '<div class="section-head"><div><h2>Sysselbanken</h2><p class="admin-muted">Familjemedlemmarna väljer vilka extrasysslor de tar.</p></div></div><form id="admin-create-bank-chore" class="admin-quest-form bank-chore-form"><label>Sysslans namn<input name="title" required maxlength="85" placeholder="Till exempel: Vattna blommorna"></label><label>Beskrivning<input name="description" maxlength="300" placeholder="Kort instruktion"></label><label>XP-belöning<input name="xp" type="number" min="0" max="500" value="30" readonly required></label><label>Myntbelöning<input name="tokens" type="number" min="0" max="100" value="15" readonly required></label><label>Svårighetsgrad<select name="difficulty"><option value="Lätt" selected>Lätt</option><option value="Mellan">Mellan</option><option value="Svår">Svår</option></select></label><label>Deltagare<input name="requiredPeople" type="number" min="1" max="${data.members.length}" value="1" required></label><label>Planerad dag<input name="scheduledFor" type="date" aria-describedby="composer-date-hint"><small id="composer-date-hint" data-composer-date-hint>Valfritt för en person.</small></label><label>Ungefärlig tid (min)<input name="estimatedMinutes" type="number" min="1" max="600" value="10" required></label><div class="bank-v2-publish-options"><label class="bank-v2-mode"><input name="manualRepublish" type="checkbox" aria-describedby="bank-v2-mode-help" checked><span>Lägg ut igen manuellt</span></label><small id="bank-v2-mode-help"></small><label data-bank-cooldown hidden>Vila efter utdelning (dagar)<input name="cooldownDays" type="number" min="0" max="365" value="7"><small>0 dagar betyder att sysslan kommer tillbaka direkt.</small></label></div><button class="primary-button" type="submit">＋ Lägg i Sysselbanken</button></form><div class="bank-admin-list"></div>';
      form.closest('.admin-section')?.after(bankCard);
    }
    const bankList = document.querySelector('#admin-chore-bank .bank-admin-list');
    if (bankList) {
      const memberNames = new Map(data.members.map((member) => [member.user_id, member.display_name]));
      const reservations = data.choreBankReservations || [];
      const items = data.choreBankItems || [];
      const bankMarkup = items.length ? items.map((item) => {
        const held = reservations.filter((row) => row.item_id === item.id);
        const required = Math.max(1, Number(item.required_people) || 1);
        const cooling = item.cooldown_until && new Date(item.cooldown_until).getTime() > Date.now();
        const today=window.familyCalendar.dayKey();
        const closed=Boolean(item.round_closed_at || (item.scheduled_for && item.scheduled_for<today));
        const reoffer=closed&&item.manual_republish?`<form data-republish-bank-chore="${escHtml(item.id)}" data-bank-round="${escHtml(item.round_version)}" class="bank-v2-republish"><label>Ny dag<input name="scheduledFor" type="date" min="${today}" ${required>1?'required':''}></label><button class="primary-button" type="submit">Lägg ut igen</button></form>`:'';
        const stateLabel = closed ? 'OMGÅNGEN STÄNGD' : cooling ? `VILAR TILL ${new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(item.cooldown_until))}` : held.length ? `${held.length}/${required} RESERVERADE` : 'LEDIG';
        const heldNames = held.map((row) => memberNames.get(row.user_id) || 'Medlem').join(', ');
        return `<div class="admin-list-row bank-admin-row"><div class="admin-list-copy"><b>${escHtml(item.title)}</b><small>${escHtml(item.difficulty)} · ${item.xp_reward} XP · ${item.token_reward} mynt · ${required} person${required === 1 ? '' : 'er'} · ${item.manual_republish?'Läggs ut igen manuellt':`${Number(item.cooldown_days) || 0} dagars vila`}</small>${item.description ? `<small>${escHtml(item.description)}</small>` : ''}${required > 1 ? `<small>Platser: ${held.length}/${required}${heldNames ? ` · ${escHtml(heldNames)}` : ''}</small>` : ''}</div><span class="level-chip">${stateLabel}</span><button type="button" class="filter-tab" data-edit-bank-chore="${escHtml(item.id)}">Redigera</button><button type="button" class="filter-tab admin-remove" data-delete-bank-chore="${escHtml(item.id)}">Ta bort</button>${reoffer}</div>`;
      }).join('') : '<p class="admin-muted">Inga extrasysslor än. Lägg till en ovan.</p>';
      if (bankList.dataset.signature !== bankMarkup) { bankList.innerHTML = bankMarkup; bankList.dataset.signature = bankMarkup; }
    }
    const bankComposer=document.getElementById('admin-create-bank-chore');
    if(bankComposer) enhanceBankComposer(bankComposer);
    syncBankListingForm(bankComposer);
    if (data.member.role === 'admin') {
      let sandboxCard = document.getElementById('admin-sandbox-entry');
      if (!sandboxCard) { sandboxCard = document.createElement('section'); sandboxCard.id = 'admin-sandbox-entry'; sandboxCard.className = 'card admin-section sandbox-entry-card'; sandboxCard.innerHTML = '<div><span class="eyebrow">RISKFRI TESTYTA</span><h2>Testa utan risk</h2><p class="admin-muted">Testa med obegränsade mynt. Familjekontot påverkas inte.</p></div><button type="button" class="primary-button" data-demo-start>Starta demoläge</button>'; form.closest('.admin-section')?.before(sandboxCard); }
    }
    let prizeCard = document.getElementById('admin-ranking-prizes');
    if (!prizeCard) {
      prizeCard = document.createElement('section');
      prizeCard.id = 'admin-ranking-prizes';
      prizeCard.className = 'card admin-section admin-ranking-prizes';
      prizeCard.innerHTML = '<div class="section-head"><div><h2>Rankingpriser</h2><p class="admin-muted">Lämna tomt om perioden inte har något pris.</p></div></div><form id="admin-prizes-form" class="ranking-prize-form"><label>Dagens pris<input name="day_prize" maxlength="160" placeholder="Inget pris"></label><label>Veckans pris<input name="week_prize" maxlength="160" placeholder="Inget pris"></label><label>Säsongens pris<input name="season_prize" maxlength="160" placeholder="Inget pris"></label><button class="primary-button" type="submit">Spara priser</button></form>';
      document.querySelector('.admin-picker')?.after(prizeCard);
    }
    const prizeForm = prizeCard.querySelector('#admin-prizes-form');
    if (prizeForm && document.activeElement?.form !== prizeForm) {
      for (const field of ['day_prize','week_prize','season_prize']) prizeForm.elements[field].value = data.prizes?.[field] || '';
    }
    renderAbilityRequests();
    const existingMemberCard = document.getElementById('family-member-management');
    const memberCard = existingMemberCard || document.createElement('section');
    const adminCount = data.members.filter((member) => member.role === 'admin').length;
    const memberSignature = data.members.map((member) => `${member.user_id}:${member.display_name}:${member.role}`).join('|');
    if (!existingMemberCard || memberCard.dataset.signature !== memberSignature) {
      memberCard.id = 'family-member-management';
      memberCard.className = 'card admin-section family-member-management';
      memberCard.innerHTML = `<div class="section-head"><div><h2>Hantera familjemedlemmar</h2></div><span class="level-chip">${data.members.length} MEDLEMMAR</span></div><div class="family-member-list">${data.members.map((member) => `<div class="family-member-admin-row" data-family-user="${escHtml(member.user_id)}"><div class="family-member-admin-name"><b>${escHtml(member.display_name)}</b>${member.user_id === data.member.user_id ? '<small>Du</small>' : ''}</div><select data-member-role aria-label="Roll för ${escHtml(member.display_name)}"><option value="player" ${member.role === 'player' ? 'selected' : ''} ${member.role === 'admin' && adminCount <= 1 ? 'disabled' : ''}>Spelare</option><option value="admin" ${member.role === 'admin' ? 'selected' : ''}>Administratör</option></select><button class="filter-tab" type="button" data-save-member-role>Spara roll</button><button class="filter-tab admin-remove" type="button" data-remove-family-member ${(member.user_id === data.member.user_id || (member.role === 'admin' && adminCount <= 1)) ? 'disabled' : ''}>Ta bort</button></div>`).join('')}</div>`;
      memberCard.dataset.signature = memberSignature;
      if (!existingMemberCard) form.closest('.admin-section')?.before(memberCard);
    }
    if (!document.getElementById('invite-family-card')) {
      const invite = document.createElement('section');
      invite.id = 'invite-family-card';
      invite.className = 'card admin-section invite-family-card';
      invite.innerHTML = '<h2>Bjud in familjen</h2><p>Välj roll och skapa en kod som kan användas en gång.</p><div class="invite-controls"><select id="invite-role" aria-label="Inbjuden roll"><option value="player">Spelare</option><option value="admin">Vuxen administratör</option></select><button class="primary-button" type="button" data-create-invite>Skapa inbjudningskod</button></div><output id="invite-code-output"></output>';
      form.closest('.admin-section')?.before(invite);
    }
    let weekly = document.getElementById('weekly-plan-card');
    if (!weekly) {
      weekly = document.createElement('section');
      weekly.id = 'weekly-plan-card';
      weekly.className = 'card admin-section weekly-plan-card';
      form.closest('.admin-section')?.before(weekly);
    }
    renderWeekRewardReadiness(weekly);
    let nextWeekCard = document.getElementById('admin-next-week-card');
    const memberNames = new Map(data.members.map((member) => [member.user_id, member.display_name]));
    const nextWeekGroups = [...data.nextWeekChores.reduce((groups, chore) => {
      const key = weeklyGroupKey(chore);
      if (!groups.has(key)) groups.set(key, { key, title: baseWeeklyTitle(chore.title), occurrences: [] });
      groups.get(key).occurrences.push(chore);
      return groups;
    }, new Map()).values()];
    const nextWeekSignature = `${data.members.map((member) => `${member.user_id}:${member.display_name}`).join('|')}|${data.nextPlan?.week_start || 'saknas'}:${data.nextPlan?.status || 'saknas'}|${data.nextWeekChores.map((chore) => `${chore.id}:${chore.title}:${chore.created_at}:${chore.created_by}:${chore.description}:${chore.xp_reward}:${chore.token_reward}:${chore.difficulty}:${chore.repeat_weekly}:${(chore.chore_assignments || []).map((assignment) => `${assignment.user_id}:${assignment.scheduled_for || ''}`).sort().join(',')}:${(chore.quest_submissions || []).map((submission) => `${submission.id}:${submission.status}`).sort().join(',')}`).join('|')}`;
    const nextPlanLabel = data.nextPlan?.week_start
      ? new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long' }).format(new Date(`${data.nextPlan.week_start}T12:00:00`))
      : 'nästa vecka';
    if (!nextWeekCard || nextWeekCard.dataset.memberSignature !== nextWeekSignature) {
      nextWeekCard = nextWeekCard || document.createElement('section');
      nextWeekCard.id = 'admin-next-week-card';
      nextWeekCard.className = 'card admin-section admin-next-week-card';
      const days = ['Måndag','Tisdag','Onsdag','Torsdag','Fredag','Lördag','Söndag'];
      const memberOptions = data.members.map((member) => `<option value="${escHtml(member.user_id)}">${escHtml(member.display_name)}</option>`).join('');
      const plannedGroupsHtml = nextWeekGroups.map((group) => {
        const occurrences = group.occurrences;
        const sample = occurrences[0];
        const isDaySchedule = occurrences.some((item) => (item.chore_assignments || []).some((assignment) => assignment.scheduled_for)
          || /\s·\s(?:måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag)$/i.test(item.title));
        const scheduleSummary = isDaySchedule
          ? occurrences.map((item) => {
            const assignment = (item.chore_assignments || [])[0];
            const dateDay = assignment?.scheduled_for ? (new Date(`${assignment.scheduled_for}T12:00:00Z`).getUTCDay() + 6) % 7 : weekdayNames.findIndex((day) => item.title.toLocaleLowerCase('sv-SE').endsWith(`· ${day}`));
            const dayLabel = dateDay >= 0 ? weekdayNames[dateDay].slice(0, 3) : 'dag';
            return `${dayLabel} · ${memberNames.get(assignment?.user_id) || 'Ingen ansvarig'}`;
          }).join('  ·  ')
          : `${occurrences.length} ${occurrences.length === 1 ? 'tillfälle' : 'tillfällen'} · ${[...new Set(occurrences.flatMap((item) => (item.chore_assignments || []).map((assignment) => memberNames.get(assignment.user_id)).filter(Boolean)))].join(', ') || 'Ingen tilldelad'}`;
        const hasSubmission = occurrences.some((item) => (item.quest_submissions || []).length > 0);
        const hasApproved = occurrences.some((item) => (item.quest_submissions || []).some((submission) => submission.status === 'approved'));
        return `<div class="admin-list-row planned-chore-group"><div class="admin-list-copy"><b>${escHtml(group.title)}</b><small class="planned-chore-schedule">${escHtml(scheduleSummary)}</small><small>${escHtml(sample.difficulty || 'Lätt')} · ${sample.xp_reward} XP · ${sample.token_reward} mynt${hasSubmission ? ' · Inskickad och låst för redigering' : ''}</small></div><div class="planned-chore-group-actions"><label class="repeat-weekly-control"><input type="checkbox" data-repeat-weekly-group="${escHtml(occurrences.map((item) => item.id).join(','))}" ${occurrences.every((item) => item.repeat_weekly) ? 'checked' : ''} ${hasSubmission || data.nextPlan?.status !== 'open' ? 'disabled' : ''}> Upprepa varje vecka</label><button class="filter-tab" type="button" data-edit-weekly-group="${escHtml(occurrences[0].id)}" ${hasSubmission || data.nextPlan?.status !== 'open' ? 'disabled title="En inskickad syssla kan inte redigeras."' : ''}>Redigera</button><button class="filter-tab admin-remove" type="button" data-delete-weekly-group="${escHtml(occurrences[0].id)}" ${hasApproved || data.nextPlan?.status !== 'open' ? 'disabled title="En godkänd syssla kan inte tas bort."' : ''}>Ta bort</button></div></div>`;
      }).join('');

      nextWeekCard.innerHTML = `<div class="section-head"><div><h2>Planerade sysslor</h2><p class="admin-muted">${data.nextPlan?.week_start ? `Veckan börjar ${escHtml(nextPlanLabel)}.` : 'Veckoplanen är inte tillgänglig.'}</p></div>${data.nextPlan?.status === 'closed' ? '<span class="level-chip">Stängd</span>' : ''}</div><form id="admin-next-week-quest" class="admin-quest-form next-week-quest-form"><label>Sysslans namn<input name="title" required maxlength="85" placeholder="Till exempel: Töm diskmaskinen"></label><label>Beskrivning<input name="detail" maxlength="90" placeholder="Påminnelse eller instruktion"></label><label>XP per tillfälle<input name="xp" type="number" min="0" max="500" value="30" readonly required></label><label>Mynt per tillfälle<input name="tokens" type="number" min="0" max="100" value="15" readonly required></label><label>Svårighetsgrad<select name="difficulty"><option value="Lätt" selected>Lätt</option><option value="Mellan">Mellan</option><option value="Svår">Svår</option></select></label><fieldset class="next-week-assignees" data-count-assignees><legend>Gör sysslan tillsammans</legend><p class="schedule-help">Alla valda personer får samma uppgift och kan samarbeta.</p>${data.members.map((member) => `<label><input type="checkbox" name="assignees" value="${escHtml(member.user_id)}" checked> ${escHtml(member.display_name)}</label>`).join('')}</fieldset><label class="repeat-weekly-control next-week-repeat"><input type="checkbox" name="repeatWeekly"> Upprepa varje vecka</label><fieldset class="next-week-schedule"><legend>Hur ska sysslan fördelas?</legend><label><input type="radio" name="scheduleMode" value="count" checked> Gemensam syssla · antal gånger</label><label><input type="radio" name="scheduleMode" value="days"> En ansvarig per veckodag</label><label class="frequency-choice" data-frequency-choice>Antal tillfällen<select name="frequency">${Array.from({length:7},(_,index)=>`<option value="${index+1}">${index+1} ${index===0?'gång':'gånger'} i veckan</option>`).join('')}</select></label><div class="weekday-assignment-list" data-weekday-choice hidden><p class="schedule-help">Välj dag och ansvarig. Du kan fördela till exempel sex dagar jämnt mellan tre personer.</p>${days.map((day,index)=>`<div class="weekday-assignment" data-weekday-row><label class="weekday-assignment-day"><input type="checkbox" name="weekdays" value="${index+1}"><b>${day}</b></label><select name="weekdayAssignee" aria-label="Ansvarig för ${day}" disabled>${memberOptions}</select></div>`).join('')}<output class="weekday-assignment-summary" data-schedule-summary>Välj vilka dagar sysslan ska göras.</output></div></fieldset><button class="primary-button" type="submit" ${data.nextPlan?.status === 'closed' ? 'disabled' : ''}>+ Lägg till nästa vecka</button></form><div class="admin-list-row next-week-list-heading"><span>${nextWeekGroups.length} ${nextWeekGroups.length===1 ? 'syssla' : 'sysslor'} · ${weeklyCount(data.nextWeekChores.length)}</span></div><div class="admin-next-week-list">${plannedGroupsHtml || '<p class="admin-muted">Inga sysslor planerade ännu.</p>'}</div>`;
      nextWeekCard.dataset.memberSignature = nextWeekSignature;
      document.getElementById('weekly-plan-card')?.after(nextWeekCard);
    }
    let choreManager = document.getElementById('admin-weekly-chores');
    if (!choreManager) { choreManager = document.createElement('section'); choreManager.id = 'admin-weekly-chores'; choreManager.className = 'card admin-section admin-weekly-chores'; }
    const weeklyGroups = new Map();
    const dateForChore = (chore) => (chore.chore_assignments || []).map((row) => row.scheduled_for).filter(Boolean).sort()[0] || '9999';
    for (const chore of [...data.weeklyChores].sort((a,b) => dateForChore(a).localeCompare(dateForChore(b)) || a.title.localeCompare(b.title,'sv',{numeric:true}))) {
      const title = baseWeeklyTitle(chore.title.trim()) || chore.title;
      const key = weeklyTitleKey(title);
      if (!weeklyGroups.has(key)) weeklyGroups.set(key,{title, occurrences:[]});
      weeklyGroups.get(key).occurrences.push(chore);
    }
    const formatter=new Intl.DateTimeFormat('sv-SE',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
    const occurrenceMarkup = (chore, index, sharedDescription) => {
      const date = dateForChore(chore);
      const assignees=(chore.chore_assignments||[]).map(assignment=>{
        const name=memberNames.get(assignment.user_id);
        return name&&assignment.scheduled_for&&assignment.scheduled_for!==date?`${formatter.format(new Date(assignment.scheduled_for+'T12:00:00Z'))}: ${name}`:name;
      }).filter(Boolean);
      const completed = (chore.quest_submissions || []).some((submission) => submission.status === 'approved');
      const label = date === '9999' ? `Tillfälle ${index+1} · Ingen fast dag` : formatter.format(new Date(date+'T12:00:00Z'));
      const status = (chore.quest_submissions || []).some((item) => item.status === 'pending_approval') ? 'Väntar på godkännande'
        : completed ? 'Har godkända inskick' : (chore.quest_submissions || []).some((item) => item.status === 'rejected') ? 'Tillbakaskickad' : '';
      const description = String(chore.description || '').trim();
      return `<div class="admin-list-row" data-weekly-occurrence="${escHtml(chore.id)}"><div class="admin-list-copy"><b>${escHtml(label)}</b><small>${escHtml(assignees.join(', ') || 'Ingen tilldelad')} · ${escHtml(chore.difficulty || 'Lätt')} · ${chore.xp_reward} XP · ${chore.token_reward} mynt</small>${description && description !== sharedDescription ? `<small class="admin-info-description">${escHtml(description)}</small>` : ''}${status ? `<small class="admin-info-occurrence-status">${escHtml(status)}</small>` : ''}</div><label class="repeat-weekly-control"><input type="checkbox" data-repeat-weekly-chore="${escHtml(chore.id)}" ${chore.repeat_weekly ? 'checked' : ''} ${chore.quest_submissions?.length || data.plan?.status !== 'open' ? 'disabled' : ''}> Upprepa varje vecka</label><button class="filter-tab" type="button" data-edit-current-weekly-chore="${escHtml(chore.id)}" ${chore.quest_submissions?.length || data.plan?.status !== 'open' ? 'disabled title="Uppgiften har redan skickats in eller veckan är stängd."' : ''}>Redigera</button><button class="filter-tab admin-remove" type="button" data-delete-weekly-chore="${escHtml(chore.id)}" ${completed ? 'disabled title="En redan godkänd uppgift kan inte tas bort."' : ''}>Ta bort</button></div>`;
    };
    weeklyInfoGroups = new Map([...weeklyGroups].sort(([,a],[,b]) => a.title.localeCompare(b.title,'sv')).map(([key,{title,occurrences}]) => {
      const firstDescription = String(occurrences[0].description || '').trim();
      const sharedDescription = occurrences.every((item) => String(item.description || '').trim() === firstDescription) ? firstDescription : '';
      const reward = (item) => `${item.difficulty || 'Lätt'} · ${item.xp_reward} XP · ${item.token_reward} mynt`;
      const firstReward = reward(occurrences[0]);
      const sharedReward = occurrences.every((item) => reward(item) === firstReward) ? firstReward : '';
      const markup = `<div class="admin-info-overview"><div><span class="level-chip">${weeklyCount(occurrences.length)}</span>${sharedReward ? `<span>${escHtml(sharedReward)} per tillfälle</span>` : ''}</div>${sharedDescription ? `<p class="admin-info-description">${escHtml(sharedDescription)}</p>` : ''}</div><details class="admin-info-occurrences"><summary>${adminDisclosureIcon}<span>Alla tillfällen</span></summary>${occurrences.map((item,index) => occurrenceMarkup(item,index,sharedDescription)).join('')}</details>`;
      return [key,{title,count:occurrences.length,markup}];
    }));
    const weeklyChoreMarkup = [...weeklyInfoGroups].map(([key,{title,count}]) => `<button type="button" class="admin-weekly-group" data-open-weekly-info="${escHtml(key)}" aria-haspopup="dialog"><b>${escHtml(title)}</b><span>${weeklyCount(count)}</span><svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg></button>`).join('');
    const managerMarkup = `<div class="section-head"><div><h2 tabindex="-1">Veckans uppgifter</h2></div><span class="level-chip">${data.weeklyChores.length} ${data.weeklyChores.length === 1 ? 'TILLFÄLLE' : 'TILLFÄLLEN'}</span></div>${weeklyChoreMarkup || '<p class="admin-muted">Inga veckosysslor än.</p>'}`;
    if (weeklyManagerMarkup.get(choreManager) !== managerMarkup) {
      choreManager.innerHTML = managerMarkup;
      weeklyManagerMarkup.set(choreManager,managerMarkup);
    }
    renderWeeklyInfo();
    if (!choreManager.isConnected) document.getElementById('weekly-plan-card')?.after(choreManager);
    let creatureManager = document.getElementById('admin-family-creatures');
    if (!creatureManager) { creatureManager = document.createElement('section'); creatureManager.id = 'admin-family-creatures'; creatureManager.className = 'card admin-section admin-family-creatures'; }
    const creatureMarkup = `<div class="section-head"><div><h2>Hantera familjens varelser</h2></div><span class="level-chip">${data.familyCreatures.length} VARELSER</span></div>${data.familyCreatures.map((creature) => `<div class="admin-list-row"><div class="admin-list-copy"><b>${escHtml(creature.creature_name)} · Nivå ${creature.level}</b><small>${escHtml(creature.display_name)} · ${escHtml(creature.rarity)}${creature.is_cursed ? ' · Förbannelsevarelse' : ''}</small></div><button class="filter-tab admin-remove" type="button" data-remove-family-creature="${escHtml(creature.id)}">Ta bort</button></div>`).join('') || '<p class="admin-muted">Inga varelser finns i familjens samlingar.</p>'}`;
    if (creatureManager.innerHTML !== creatureMarkup) creatureManager.innerHTML = creatureMarkup;
    if (!creatureManager.isConnected) choreManager.after(creatureManager);
    if (creatureManager.nextElementSibling !== nextWeekCard) creatureManager.after(nextWeekCard);
    // Keep creation at the top of the selected week; details and claim controls remain distinct.
    const currentComposer=form.closest('.admin-section');
    const weeklyCard=document.getElementById('weekly-plan-card');
    if(currentComposer.nextElementSibling!==choreManager) currentComposer.after(choreManager);
    if(choreManager.nextElementSibling!==weeklyCard) choreManager.after(weeklyCard);
    if (!form.querySelector('[data-repeat-weekly-field]')) { const repeat = document.createElement('label'); repeat.className = 'repeat-weekly-control'; repeat.dataset.repeatWeeklyField = 'true'; repeat.innerHTML = '<input type="checkbox" name="repeatWeekly"> Upprepa varje vecka'; form.insertBefore(repeat, form.querySelector('button[type="submit"]')); }
    let picker = form.querySelector('[data-assignee-picker]');
    if (!picker) {
      picker = document.createElement('fieldset');
      picker.className = 'assignee-picker';
      picker.dataset.assigneePicker = 'true';
      picker.innerHTML = `<legend>Gemensamma ansvariga</legend>${data.members.map((m) => `<label><input type="checkbox" name="assignees" value="${escHtml(m.user_id)}" checked> ${escHtml(m.display_name)}</label>`).join('')}`;
    }
    picker.dataset.countAssignees = 'true';
    if (!form.querySelector('[name="difficulty"]')) {
      const field = document.createElement('label');
      field.innerHTML = 'Svårighetsgrad<select name="difficulty"><option value="Lätt">Lätt</option><option value="Mellan">Mellan</option><option value="Svår">Svår</option></select>';
      form.insertBefore(field, form.querySelector('[data-assignee-picker]') || form.querySelector('button[type="submit"]'));
    }
    if (!picker.isConnected) form.insertBefore(picker, form.querySelector('button[type="submit"]'));
    if (!form.querySelector('[data-current-week-schedule]')) {
      const days = ['Måndag','Tisdag','Onsdag','Torsdag','Fredag','Lördag','Söndag'];
      const schedule = document.createElement('fieldset');
      schedule.className = 'next-week-schedule current-week-schedule';
      schedule.dataset.currentWeekSchedule = 'true';
      form.classList.add('current-week-quest-form');
      schedule.innerHTML = `<legend>Hur ska sysslan fördelas?</legend><label><input type="radio" name="scheduleMode" value="count" checked> Gemensam syssla · antal gånger</label><label><input type="radio" name="scheduleMode" value="days"> En ansvarig per veckodag</label><label class="frequency-choice" data-frequency-choice>Antal tillfällen<select name="frequency">${Array.from({length:7},(_,index)=>`<option value="${index+1}" ${index===0?'selected':''}>${index+1} ${index===0?'gång':'gånger'} i veckan</option>`).join('')}</select></label><div class="weekday-assignment-list" data-weekday-choice hidden><p class="schedule-help">Välj vilka dagar sysslan ska göras och vem som ansvarar för varje dag.</p>${days.map((day,index)=>`<div class="weekday-assignment" data-weekday-row><label class="weekday-assignment-day"><input type="checkbox" name="weekdays" value="${index+1}"><b>${day}</b></label><select name="weekdayAssignee" aria-label="Ansvarig för ${day}" disabled>${data.members.map((member)=>`<option value="${escHtml(member.user_id)}">${escHtml(member.display_name)}</option>`).join('')}</select></div>`).join('')}<output class="weekday-assignment-summary" data-schedule-summary>Välj vilka dagar sysslan ska göras.</output></div></fieldset>`;
      picker.after(schedule);
    }
    enhanceWeeklyComposer(form,data.plan);
    enhanceWeeklyComposer(nextWeekCard?.querySelector('#admin-next-week-quest'),data.nextPlan);
    const bankForm = document.getElementById('admin-create-bank-chore');
    decorateQuickBankAssignment(form,bankForm);
    adminDraftForms.forEach(id=>{
      const composer=document.getElementById(id);
      restoreAdminDraft(composer);
      composer?.refreshArt?.();
      if(composerForm(composer)) paintComposerFeedback(composer);
    });
    const shortcutMode = document.querySelector('#view-root .admin-quick-heading')?.dataset.adminQuickMode;
    currentComposer.classList.toggle('admin-week-current-composer', !shortcutMode && Boolean(form.closest('details.admin-add-quest')));
    nextWeekCard?.classList.toggle('admin-week-next-composer', !shortcutMode && Boolean(nextWeekCard.querySelector('details.admin-add-quest')));
    window.syncAdminWeeklyToolbar();
    if (shortcutMode==='create'||shortcutMode==='next') {
      const shortcutForm = shortcutMode==='create' ? form : nextWeekCard?.querySelector('#admin-next-week-quest');
      const disclosure = shortcutForm?.closest('details.admin-add-quest');
      if (disclosure && !disclosure.open) disclosure.open = true;
      const shortcutPlan = shortcutMode==='create' ? data.plan : data.nextPlan;
      const card = shortcutForm?.closest('.admin-section');
      const heading = card?.querySelector('.section-head h2');
      if (heading && shortcutMode==='next' && heading.textContent!=='Nästa veckas plan') heading.textContent='Nästa veckas plan';
      const submit = shortcutForm?.querySelector('button[type="submit"]');
      if (submit && shortcutMode==='next' && submit.textContent!=='Spara för nästa vecka') submit.textContent='Spara för nästa vecka';
      const notice = card?.querySelector('.admin-quick-unavailable');
      if (submit && shortcutPlan?.status!=='open') {
        submit.disabled = true;
        if(!notice) {
          const message=document.createElement('p');
          message.className='admin-quick-unavailable';
          message.textContent=shortcutPlan?'Veckan är stängd för nya sysslor.':'Veckoplanen är inte tillgänglig just nu.';
          card.querySelector('.section-head')?.after(message);
        }
      } else notice?.remove();
    }
  }
  let homeFeedDisclosure = null;
  window.captureLiveHomeFeedDisclosure = () => {
    const card = document.querySelector('#view-root .activity-card[data-feed-owner]');
    const details = card?.querySelector('details.home-activity');
    if (details) homeFeedDisclosure = {owner: card.dataset.feedOwner, open: details.open};
  };
  function decorateLiveUi() {
    if (!data.familyId || !data.member) return;
    const name = data.member.display_name;
    const familyName = String(data.familyName || '').trim() || 'Familjen';
    const shopCard = document.querySelector('#view-root .shop-card');
    if (shopCard) {
      const credits = data.chestCredits.filter((credit) => !credit.redeemed_at);
      let creditShelf = document.getElementById('creature-chest-credits');
      if (credits.length) {
        if (!creditShelf) { creditShelf = document.createElement('div'); creditShelf.id = 'creature-chest-credits'; creditShelf.className = 'creature-chest-credits'; shopCard.insertBefore(creditShelf, shopCard.querySelector('.chest-row')); }
        const markup = `<b>Dina fria kistor</b><div>${credits.map((credit) => { const chestName = ({ wooden: 'Träkista', silver: 'Silverkista', gold: 'Guldkista', diamond: 'Diamantkista' })[credit.chest_type] || 'Träkista'; return `<button type="button" class="buy-button" data-chest="${chestName}" data-chest-credit="${escHtml(credit.id)}">Öppna gratis ${chestName.toLowerCase()}</button>`; }).join('')}</div>`;
        if (creditShelf.innerHTML !== markup) creditShelf.innerHTML = markup;
      } else creditShelf?.remove();
      let challengeShelf = document.getElementById('family-challenges-live');
      if (data.familyChallenges.length) {
        if (!challengeShelf) { challengeShelf = document.createElement('section'); challengeShelf.id = 'family-challenges-live'; challengeShelf.className = 'family-challenges-live'; shopCard.after(challengeShelf); }
        const markup = `<div class="section-head"><h2>Familjens utmaningar</h2><span class="level-chip">${data.familyChallenges.filter((item) => item.status === 'active').length} AKTIVA</span></div>${data.familyChallenges.map((item) => `<div class="family-challenge-row"><div><b>${escHtml(item.title)}</b><small>${item.status === 'complete' ? 'Klar!' : `Avslutas ${new Intl.DateTimeFormat('sv-SE',{dateStyle:'medium'}).format(new Date(item.ends_at))}`}</small></div><span>${item.progress}/${item.goal}</span><div class="progress"><span style="width:${Math.min(100,Math.round(item.progress/item.goal*100))}%"></span></div></div>`).join('')}`;
        if (challengeShelf.innerHTML !== markup) challengeShelf.innerHTML = markup;
      } else challengeShelf?.remove();
    }
    setFamilyNameLabels(familyName);
    const avatarMarkup=window.playerAvatar(data.member.avatar_key);
    for(const avatar of document.querySelectorAll('.avatar.top-avatar,.sidebar-player .avatar')){
      if(avatar.innerHTML!==avatarMarkup)avatar.innerHTML=avatarMarkup;
    }
    document.querySelectorAll('.admin-nav-label,.admin-nav-item,.admin-mobile-item').forEach((el) => { el.hidden = data.member.role !== 'admin'; });
    const profileName = document.querySelector('.profile-card h2');
    if (profileName && profileName.textContent !== name) profileName.textContent = name;
    const profileDescription = document.querySelector('.profile-card>p');
    const profileText = `${data.member.role === 'admin' ? 'Administratör' : 'Medlem'} i ${familyName}`;
    if (profileDescription && profileDescription.textContent !== profileText) profileDescription.textContent = profileText;
    const xpPerLevel = 1000;
    const totalXp = Math.max(0, Number(data.member.xp) || 0);
    const level = Math.floor(totalXp / xpPerLevel) + 1;
    const levelXp = totalXp % xpPerLevel;
    for (const card of document.querySelectorAll('.profile-card, .right-col .player-card')) {
      const chip = card.querySelector('.level-chip');
      const label = card.querySelector('.xp-label b');
      const bar = card.querySelector('.progress span');
      const levelText = card.classList.contains('profile-card') ? `Nivå ${level}` : `NIVÅ ${level}`;
      const progressText = `${levelXp} / ${xpPerLevel} XP`;
      if (chip && chip.textContent !== levelText) chip.textContent = levelText;
      if (label && label.textContent !== progressText) label.textContent = progressText;
      if (bar) bar.style.width = `${levelXp / xpPerLevel * 100}%`;
    }
    const playerCard = document.querySelector('.right-col .player-card');
    if (playerCard) {
      const playerName = playerCard.querySelector('.player-meta b');
      if (playerName && playerName.textContent !== name) playerName.textContent = name;
      const seasonRanking = rankingContext('season');
      const rank = seasonRanking.members.find(member => member.userId === seasonRanking.selfId)?.rank;
      const rankText = playerCard.querySelector('.player-foot b');
      const position = rank == null ? 'Ingen plats än' : `#${rank} av ${seasonRanking.members.length}`;
      if (rankText && rankText.textContent !== position) rankText.textContent = position;
      const rankLabel = playerCard.querySelector('.player-foot span');
      if (rankLabel && !rankLabel.hasAttribute('data-season-rank')) {
        rankLabel.setAttribute('data-season-rank', '');
        rankLabel.innerHTML = `${uiIcon('people')} Säsongsrank`;
      }

    }
    const familyToday = document.querySelector('.right-col .family-card');
    if (familyToday) {
      const completed = data.weekProgress?.completed || 0;
      const assigned = data.weekProgress?.assigned || 0;
      const pending = data.memberProgress.reduce((sum, member) => sum + member.pending, 0);
      const familyMarkup = `<div class="section-head"><h2>Familjen den här veckan</h2><span class="family-week-total">${completed} av ${assigned} godkända${pending ? ` · ${pending} väntar` : ''}</span></div>${data.memberProgress.map((member, index) => {
        const colors = ['#f4e7d8','#f8e5ea','#e7edfa','#e8f2e2'];
        const percent = member.assigned ? Math.round(member.completed / member.assigned * 100) : 0;
        return `<div class="member-line"><div class="member-avatar" style="background:${colors[index % colors.length]}">${window.playerAvatar(member.avatar_key)}</div><b>${escHtml(member.display_name)}</b><div class="tiny-progress"><span style="width:${percent}%;background:${colors[index % colors.length]}"></span></div><small>${member.completed}/${member.assigned}${member.pending ? ` · ${member.pending} väntar` : ''}</small></div>`;
      }).join('') || '<p class="admin-muted">Inga familjemedlemmar har lagts till ännu.</p>'}`;
      if (familyToday.dataset.remoteMarkup !== familyMarkup) { familyToday.dataset.remoteMarkup = familyMarkup; familyToday.innerHTML = familyMarkup; }
    }
    const activityCard = document.querySelector('#view-root .activity-card');
    if (activityCard) {
      const feedOwner = JSON.stringify([data.familyId, data.member.user_id]);
      const seen = new Set();
      const recent = data.submissions.flatMap(submission => {
        const at = Date.parse(submission.status === 'pending_approval' ? submission.submitted_at : submission.decided_at || submission.submitted_at);
        return Number.isFinite(at) ? [{ submission, at }] : [];
      }).sort((a, b) => b.at - a.at).filter(({ submission }) => {
        const key = JSON.stringify([submission.chore_id || submission.id, submission.user_id]);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(0, 4);
      const activityMarkup = `<details class="home-activity"><summary><span>Familjens aktivitet</span></summary>${recent.map(({ submission, at }) => {
        const member = data.members.find((item) => item.user_id === submission.user_id);
        const person = member?.display_name || 'Familjemedlem';
        const title = submission.chores?.title || 'Uppdrag';
        const xp = Number(submission.xp_reward) || 0;
        const detail = submission.status === 'approved' ? (xp > 0 ? `Godkänt · +${xp} XP` : 'Godkänt') : submission.status === 'rejected' ? 'Skickat tillbaka' : 'Väntar på godkännande';
        const face = uiIcon(submission.status === 'approved' ? 'check' : submission.status === 'rejected' ? 'refresh' : 'clock');
        return `<div class="activity-line"><div class="activity-face" aria-hidden="true">${face}</div><div class="activity-text"><b>${escHtml(person)}</b> · ${escHtml(title)}<small>${detail} · <time datetime="${new Date(at).toISOString()}">${escHtml(dateForNotice(at))}</time></small></div></div>`;
      }).join('') || '<p class="empty-note">Inget nytt i familjen än.</p>'}</details>`;
      if (activityCard.dataset.remoteMarkup !== activityMarkup || activityCard.dataset.feedOwner !== feedOwner) {
        window.captureLiveHomeFeedDisclosure();
        const previous = activityCard.querySelector('summary');
        const restoreFocus = document.activeElement === previous;
        activityCard.dataset.remoteMarkup = activityMarkup;
        activityCard.dataset.feedOwner = feedOwner;
        activityCard.innerHTML = activityMarkup;
        const disclosure = activityCard.querySelector('details');
        disclosure.open = homeFeedDisclosure?.owner === feedOwner && homeFeedDisclosure.open;
        if (restoreFocus) disclosure.querySelector('summary').focus({preventScroll:true});
      }
    }
    const badge = document.querySelector('.nav-count');
    if (badge) {
      const now=Date.now(),today=window.familyCalendar.dayKey();
      const actionable=window.curseBlocksQuests(window.gameState)?0:window.gameState.customQuests.filter(quest=>{
        if (quest.scheduledFor>today || questDeadlineState(quest,now).expired) return false;
        const status=latestQuestSubmission(quest.id)?.status;
        return status!=='approved'&&status!=='pending_approval';
      }).length;
      badge.textContent=actionable?String(actionable):'';
      badge.hidden=!actionable;
    }
    const permissionCard = document.querySelector('.admin-profile-link');
    if (permissionCard) {
      permissionCard.hidden = data.member.role !== 'admin';
      const badge = permissionCard.querySelector('.admin-role-chip');
      if (badge && badge.textContent !== 'ADMINISTRATÖR') badge.textContent = 'ADMINISTRATÖR';
      permissionCard.querySelector('p')?.remove();
    }
    const aboutCard = [...document.querySelectorAll('#view-root .family-card')].find((card) => card.querySelector('h2')?.textContent.includes('Om den här appen'));
    const aboutText = aboutCard?.querySelector('[data-profile-storage]');
    const syncedText = 'Sysslor, mynt och varelser synkas mellan familjens enheter.';
    if (aboutText && aboutText.textContent !== syncedText) aboutText.textContent = syncedText;
    if (document.querySelector('#view-root .profile-layout') && !document.getElementById('family-settings-card')) {
      const adminCount = data.members.filter((member) => member.role === 'admin').length;
      const actions = document.createElement('section');
      actions.id = 'family-settings-card';
      actions.className = 'card family-card family-settings-card';
      actions.innerHTML = `<div class="section-head"><div><h2>Familjeinställningar</h2></div></div><div class="family-settings-actions"><button type="button" class="filter-tab family-leave-button" data-leave-family >Lämna familjen</button>${data.member.role === 'admin' ? '<button type="button" class="filter-tab family-delete-button" data-delete-family>Radera familjen</button>' : ''}</div>`;
      if (aboutCard) aboutCard.before(actions);
      else document.querySelector('#view-root .profile-layout')?.after(actions);
    }
    const adminTitle = document.querySelector('.admin-heading .eyebrow');
    const adminText = familyName.toLocaleUpperCase('sv-SE');
    if (adminTitle && adminTitle.textContent !== adminText) adminTitle.textContent = adminText;
    document.querySelectorAll('.admin-metric').forEach((metric, i) => {
      if (i === 0) { const value = metric.querySelector('b'); if (value && value.textContent !== String(data.members.length)) value.textContent = data.members.length; const caption = metric.querySelector('span'); if (caption && caption.textContent !== 'Aktiva medlemmar') caption.textContent = 'Aktiva medlemmar'; }
    });
    document.querySelectorAll('.approval-admin').forEach((select) => {
      const badge = document.createElement('span'); badge.className = 'approval-admin-name'; badge.textContent = `Beslut av ${name}`; select.replaceWith(badge);
    });
  }
  const viewObserver = new MutationObserver(() => { updateReadinessTaskDialog(); if (window.demoSandbox.active) { decorateDemoAdmin(document.getElementById('admin-create-quest')); decorateDemoQuests(); return; } decorateLiveUi(); decorateAdminForm(); });
  viewObserver.observe(document.getElementById('view-root'), { childList: true });
  async function refresh() {
    if (window.demoSandbox.active) return;
    try { await loadFamilyData(); window.renderGame?.(); decorateAdminForm(); queueWeeklyChestNotice(); }
    catch (error) { errorMessage(error); }
  }
  function startDemoMode() {
    if (data.member?.role !== 'admin') return;
    window.demoSandbox.snapshot = window.gameState;
    window.demoSandbox.active = true;
    closeWeeklyChestNotice();
    const liveOffers = (data.choreBankItems || []).filter((item) => item.is_active && !item.claimed_at).map((item) => ({ ...item, required_people: Math.max(1, Number(item.required_people) || 1), cooldown_days: bankCooldownDays(item), reserved_by: [] }));
    window.demoSandbox.bankItems = liveOffers.length ? JSON.parse(JSON.stringify(liveOffers)) : [
      { id: 'demo-bank-dish', title: 'Plocka ur diskmaskinen', description: 'Ställ tillbaka den rena disken.', difficulty: 'Lätt', xp_reward: 20, token_reward: 8, is_active: true },
      { id: 'demo-bank-plants', title: 'Vattna växterna', description: 'Ge familjens växter lite omsorg.', difficulty: 'Mellan', xp_reward: 35, token_reward: 15, is_active: true },
      { id: 'demo-bank-room', title: 'Gör fint i hallen', description: 'Ställ skor på plats och häng upp jackor.', difficulty: 'Svår', xp_reward: 50, token_reward: 25, is_active: true }
    ];
    window.demoSandbox.weeklyChores = (data.weeklyChores || []).map((chore) => ({ id: chore.id, art:chore.art, title: chore.title, detail: chore.description || '', xp: Number(chore.xp_reward)||0, tokens: Number(chore.token_reward)||0, difficulty: chore.difficulty || 'Lätt', assignedTo: (chore.chore_assignments || []).map((assignment) => data.members.find((member) => member.user_id === assignment.user_id)?.display_name).filter(Boolean).join(', ') }));
    data.choreBankItems = JSON.parse(JSON.stringify(window.demoSandbox.bankItems));
    window.beginLocalDemo?.();
    decorateDemoAdmin(document.getElementById('admin-create-quest'));
    decorateDemoQuests();
    document.body.classList.add('demo-mode');
    const banner = document.createElement('div');
    banner.id = 'demo-mode-banner'; banner.className = 'demo-mode-banner';
    banner.innerHTML = '<span><b>DEMOLÄGE</b><small>Isolerad kopia · obegränsat med mynt · ändringar sparas inte på familjekontot</small></span><button type="button" data-demo-exit>Avsluta demo</button>';
    document.querySelector('#view-root')?.before(banner);
    window.showToast?.('Demoläget är igång. Familjekontot påverkas inte.');
  }
  async function stopDemoMode() {
    if (!window.demoSandbox.active) return;
    const snapshot = window.demoSandbox.snapshot;
    window.demoSandbox.active = false;
    window.demoSandbox.snapshot = null;
    window.demoSandbox.workingState = null;
    document.body.classList.remove('demo-mode');
    document.getElementById('demo-mode-banner')?.remove();
    window.restoreLocalDemo?.(snapshot);
    await refresh();
    window.showToast?.('Demoläget avslutades. Familjens riktiga data är återställd.');
  }
  async function onAuthSubmit(event) {
    if (event.target.id !== 'auth-form') return;
    event.preventDefault();
    const form = new FormData(event.target);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    const displayName = String(form.get('displayName') || '').trim();
    try {
      if (event.target.dataset.authFlow === 'signup') {
        const { data: result, error } = await client.auth.signUp({ email, password, options: { data: { display_name: displayName } } });
        if (error) throw error;
        if (!result.session) { showGate(`<h1>Kontrollera din e-post</h1><p>Vi har skickat en bekräftelselänk till ${escHtml(email)}. Bekräfta kontot och logga sedan in.</p><button class="primary-button" data-auth-mode="signin">Till inloggningen</button>`); return; }
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      await bootstrapFamily();
    } catch (error) { errorMessage(error); }
  }
  async function onFamilySubmit(event) {
    if (event.target.id !== 'family-form') return;
    event.preventDefault();
    const element = event.target;
    const form = new FormData(element);
    const action = element.dataset.familyFlow;
    if (action !== 'join' && action !== 'create') return;
    const displayName = String(form.get('displayName') || '').trim();
    const familyName = String(form.get('familyName') || '').trim();
    const inviteCode = String(form.get('invite') || '').trim();
    function invalid(field, message) {
      errorMessage(new Error(message));
      element.elements.namedItem(field)?.focus();
    }
    if (!displayName || displayName.length > 60) return invalid('displayName', 'Skriv ett visningsnamn på 1–60 tecken.');
    if (action === 'create' && (familyName.length < 2 || familyName.length > 80)) return invalid('familyName', 'Välj ett familjenamn på 2–80 tecken.');
    if (action === 'join' && (!inviteCode || inviteCode.length > 40)) return invalid('invite', 'Skriv din inbjudningskod.');
    const buttons = [...element.querySelectorAll('button[type="submit"]')];
    if (buttons.some(button => button.disabled)) return;
    buttons.forEach(button => { button.disabled = true; });
    element.closest('.auth-card')?.querySelector('.auth-error')?.replaceChildren();
    try {
      if (action === 'join') await call(client.rpc('join_family', { p_invite_code: inviteCode, p_display_name: displayName }));
      else await call(client.rpc('create_family', { p_name: familyName, p_display_name: displayName }));
      await bootstrapFamily();
      if (action === 'create' && data.member?.role === 'admin') window.openAdminCreateChore?.();
    } catch (error) { errorMessage(error); }
    finally { buttons.forEach(button => { button.disabled = false; }); }
  }
  const notificationsLocalRead = new Set();
  const noticeStorageKey = (familyId, userId, id) => `family-notice-read:${familyId}:${userId}:${id}`;
  async function loadNotifications(familyId, userId) {
    const rows = await call(client.from('notifications').select('*').eq('family_id', familyId).eq('user_id', userId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(20));
    return rows.map((n) => {
      const key = noticeStorageKey(familyId,userId,n.id);
      return {id:n.id,message:n.message,createdAt:new Date(n.created_at).getTime(),readAt:n.read_at ||
        (n.id && (notificationsLocalRead.has(key) || storageRead(localStorage,key))) || null};
    });
  }
  async function refreshFamilyNotices({open=false}={}) {
    const familyId = data.familyId, userId = data.member?.user_id;
    if (!familyId || !userId || window.demoSandbox.active) return;
    try {
      const notices = await loadNotifications(familyId,userId);
      if (data.familyId !== familyId || data.member?.user_id !== userId || window.demoSandbox.active) return;
      window.gameState.notifications = notices;
      window.updateNotificationBell?.();
      window.showNotifications?.({existingOnly:!open});
    } catch (error) {
      if (open) window.showToast?.('Aviseringarna kunde inte hämtas. Försök igen.');
      else console.warn('Notifications could not be refreshed:', error?.code);
    }
  }
  window.addEventListener('focus', () => refreshFamilyNotices());
  document.addEventListener('submit', (event) => { onAuthSubmit(event); onFamilySubmit(event); }, true);
  const pendingAdminDecisions=new Map();
  const pendingQuestSubmissions=new Set(), failedQuestSubmissions=new Map();
  const questSubmitKey = id => JSON.stringify([data.familyId, data.member?.user_id, id]);
  data.isQuestSubmitPending = id => pendingQuestSubmissions.has(questSubmitKey(String(id)));
  data.questSubmitFailure = id => failedQuestSubmissions.get(questSubmitKey(String(id)));
  data.adminDecisionPending = id => pendingAdminDecisions.get(questSubmitKey(String(id)));
  document.addEventListener('click', async (event) => {
    const demoStart = event.target.closest('[data-demo-start]');
    if (demoStart) { event.preventDefault(); event.stopImmediatePropagation(); startDemoMode(); return; }
    const demoExit = event.target.closest('[data-demo-exit]');
    if (demoExit && window.demoSandbox.active) { event.preventDefault(); event.stopImmediatePropagation(); await stopDemoMode(); return; }
    if (window.demoSandbox.active) {
      const demoState = window.gameState;
      const reserveButton = event.target.closest('[data-demo-bank-reserve]');
      if (reserveButton && demoState) {
        event.preventDefault(); event.stopImmediatePropagation();
        const item = (demoState.demoBankItems || []).find((entry) => String(entry.id) === reserveButton.dataset.demoBankReserve);
        const userId = reserveButton.dataset.demoBankUser;
        if (!item || !userId || (item.cooldown_until && new Date(item.cooldown_until).getTime() > Date.now())) return;
        item.reserved_by = Array.isArray(item.reserved_by) ? item.reserved_by : [];
        if (item.reserved_by.includes(userId)) return;
        item.reserved_by.push(userId);
        const required = Math.max(1, Number(item.required_people) || 1);
        if (item.reserved_by.length >= required) {
          const participants = item.reserved_by.slice(0, required);
          participants.forEach((participantId) => {
            const member = data.members.find((entry) => entry.user_id === participantId);
            demoState.customQuests.push({ id: `demo-bank-task-${item.id}-${participantId}-${Date.now()}`, art:item.art, title: item.title, detail: item.description || 'Extra syssla', icon: 'dish', color: 'green', difficulty: item.difficulty || 'Lätt', xp: Number(item.xp_reward) || 0, tokens: Number(item.token_reward) || 0, demoBankId: item.id, assignedTo: member?.display_name || 'Familjemedlem' });
          });
          const days = bankCooldownDays(item);
          item.cooldown_until = days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null;
          item.reserved_by = [];
          window.showToast?.(days > 0 ? 'Alla platser fylldes. Sysslan delades ut och banken vilar nu.' : 'Alla platser fylldes. Sysslan delades ut.');
        } else window.showToast?.(`${item.reserved_by.length}/${required} personer har reserverat sysslan.`);
        window.demoSandbox.workingState = demoState; window.renderGame?.(); return;
      }
      const editDemoWeekly = event.target.closest('[data-edit-demo-weekly]');
      if (editDemoWeekly && demoState) {
        event.preventDefault(); event.stopImmediatePropagation();
        const chore = [...(demoState.demoWeeklyChores || []), ...(demoState.customQuests || [])].find((entry) => String(entry.id) === editDemoWeekly.dataset.editDemoWeekly);
        if (!chore) return;
        window.openModal?.(`<div class="planned-chore-edit"><button class="modal-close" data-close aria-label="Stäng">${uiIcon('close')}</button><div class="eyebrow">DEMOLÄGE · DENNA VECKA</div><h2>Redigera uppgift</h2><p>Ändringarna påverkar bara den tillfälliga demoläget.</p><form id="demo-edit-weekly"><input type="hidden" name="id" value="${escHtml(chore.id)}"><label>Uppgiftens namn<input name="title" maxlength="85" required value="${escHtml(chore.title)}"></label><label>Beskrivning<textarea name="description" maxlength="300" rows="3">${escHtml(chore.detail || '')}</textarea></label><div class="planned-chore-rewards"><label>XP<input name="xp" type="number" min="0" max="500" required value="${Number(chore.xp)||0}"></label><label>Mynt<input name="tokens" type="number" min="0" max="100" required value="${Number(chore.tokens)||0}"></label></div><label>Svårighetsgrad<select name="difficulty"><option ${chore.difficulty==='Lätt'?'selected':''}>Lätt</option><option ${chore.difficulty==='Mellan'?'selected':''}>Mellan</option><option ${chore.difficulty==='Svår'?'selected':''}>Svår</option></select></label><button class="primary-button" type="submit">Spara ändringar</button></form></div>`);
        return;
      }
      const editDemoBank = event.target.closest('[data-demo-edit-bank]');
      if (editDemoBank && demoState) {
        event.preventDefault(); event.stopImmediatePropagation();
        const item = (demoState.demoBankItems || []).find((entry) => String(entry.id) === editDemoBank.dataset.demoEditBank);
        if (!item) return;
        window.openModal?.(`<div class="planned-chore-edit"><button class="modal-close" data-close aria-label="Stäng">${uiIcon('close')}</button><div class="eyebrow">DEMOLÄGE · SYSSELBANKEN</div><h2>Redigera banksyssla</h2><form id="demo-edit-bank-item"><input type="hidden" name="id" value="${escHtml(item.id)}"><label>Sysslans namn<input name="title" maxlength="85" required value="${escHtml(item.title)}"></label><label>Beskrivning<textarea name="description" maxlength="300" rows="3">${escHtml(item.description||'')}</textarea></label><div class="planned-chore-rewards"><label>XP<input name="xp" type="number" min="0" max="500" required value="${Number(item.xp_reward)||0}"></label><label>Mynt<input name="tokens" type="number" min="0" max="100" required value="${Number(item.token_reward)||0}"></label></div><label>Svårighetsgrad<select name="difficulty"><option ${item.difficulty==='Lätt'?'selected':''}>Lätt</option><option ${item.difficulty==='Mellan'?'selected':''}>Mellan</option><option ${item.difficulty==='Svår'?'selected':''}>Svår</option></select></label><label>Personer som behövs<input name="requiredPeople" type="number" min="1" max="8" required value="${Number(item.required_people)||1}"></label><label>Vila efter utdelning (dagar)<input name="cooldownDays" type="number" min="0" max="365" required value="${bankCooldownDays(item)}"></label><button class="primary-button" type="submit">Spara ändringar</button></form></div>`);
        return;
      }
      const deleteDemoBank = event.target.closest('[data-demo-delete-bank]');
      if (deleteDemoBank && demoState) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (!window.confirm('Ta bort sysslan från demolägets Sysselbank?')) return;
        demoState.demoBankItems = (demoState.demoBankItems || []).filter((entry) => String(entry.id) !== deleteDemoBank.dataset.demoDeleteBank);
        window.demoSandbox.workingState = demoState; window.renderGame?.(); return;
      }
      return;
    }
    const editBankChore = event.target.closest('[data-edit-bank-chore]');
    if (editBankChore && data.member?.role === 'admin') {
      const item = data.choreBankItems.find((row) => row.id === editBankChore.dataset.editBankChore);
      if (!item) return;
      event.preventDefault(); event.stopImmediatePropagation();
      window.openModal?.(`<div class="planned-chore-edit bank-chore-edit"><button class="modal-close" data-close aria-label="Stäng">${uiIcon('close')}</button><div class="eyebrow">SYSSELBANKEN</div><h2>Redigera syssla</h2><p>Ändringarna gäller nästa gång sysslan delas ut.</p><form id="admin-edit-bank-chore"><input type="hidden" name="itemId" value="${escHtml(item.id)}"><label>Sysslans namn<input name="title" maxlength="85" required value="${escHtml(item.title)}"></label><label>Beskrivning<textarea name="description" maxlength="300" rows="3">${escHtml(item.description || '')}</textarea></label><div class="planned-chore-rewards"><label>XP<input name="xp" type="number" min="0" max="500" required value="${item.xp_reward}"></label><label>Mynt<input name="tokens" type="number" min="0" max="100" required value="${item.token_reward}"></label></div><label>Svårighetsgrad<select name="difficulty"><option value="Lätt" ${item.difficulty === 'Lätt' ? 'selected' : ''}>Lätt</option><option value="Mellan" ${item.difficulty === 'Mellan' ? 'selected' : ''}>Mellan</option><option value="Svår" ${item.difficulty === 'Svår' ? 'selected' : ''}>Svår</option></select></label><label>Deltagare<input name="requiredPeople" type="number" min="1" max="${data.members.length}" required value="${item.required_people || 1}"></label><label>Vila efter utdelning (dagar)<input name="cooldownDays" type="number" min="0" max="365" required value="${item.cooldown_days ?? 7}"><small>0 dagar betyder direkt tillgänglig igen.</small></label><button class="primary-button" type="submit">Spara ändringar</button></form></div>`);
      return;
    }
    const deleteBankChore = event.target.closest('[data-delete-bank-chore]');
    if (deleteBankChore && data.member?.role === 'admin') {
      event.preventDefault(); event.stopImmediatePropagation();
      const item = data.choreBankItems.find((row) => row.id === deleteBankChore.dataset.deleteBankChore);
      if (!item || !window.confirm(`Ta bort ”${item.title}” från Sysselbanken? Eventuella reservationer tas bort. Uppgifter som redan delats ut påverkas inte.`)) return;
      deleteBankChore.disabled = true;
      try { await call(client.rpc('admin_delete_chore_bank_item', { p_item_id: item.id })); await refresh(); window.showToast?.('Sysslan togs bort från Sysselbanken.'); }
      catch (error) { window.showToast?.(error.message || 'Sysslan kunde inte tas bort.'); deleteBankChore.disabled = false; }
      return;
    }
    const bankAction = event.target.closest(bankActionSelector);
    if (bankAction && data.familyId && data.member) {
      event.preventDefault(); event.stopImmediatePropagation();
      await performBankAction(bankAction);
      return;
    }
    const bell = event.target.closest('.notification-button');
    if (bell && data.member && data.familyId) {
      event.stopImmediatePropagation();
      bell.disabled = true;
      try { await refreshFamilyNotices({open:true}); }
      finally { bell.disabled = false; }
      return;
    }
    const markNotifications = event.target.closest('[data-mark-notifications-read]');
    if (markNotifications && data.member && data.familyId && !window.demoSandbox.active) {
      event.preventDefault(); event.stopImmediatePropagation();
      const dialog=markNotifications.closest('dialog');
      if(!dialog?.open||dialog.dataset.noticeReadPending==='1') return;
      const feedback=dialog.querySelector('[data-notice-read-error]');
      const familyId=data.familyId,userId=data.member.user_id;
      const ids=window.gameState.notifications.filter((n)=>!n.readAt&&n.id).map((n)=>n.id);
      if(!ids.length) return;
      dialog.dataset.noticeReadPending='1';
      feedback.textContent='';
      markNotifications.setAttribute('aria-disabled','true');
      try {
        try { await call(client.rpc('mark_family_notifications_read',{p_family_id:familyId,p_notification_ids:ids})); }
        catch (error) {
          if (!['PGRST202','42883'].includes(error?.code)) throw error;
          ids.forEach((id)=>{
            const key=noticeStorageKey(familyId,userId,id);
            notificationsLocalRead.add(key);storageWrite(localStorage,key,'1');
          });
        }
        if(data.familyId!==familyId || data.member?.user_id!==userId || window.demoSandbox.active) return;
        ids.forEach(id=>notificationsLocalRead.add(noticeStorageKey(familyId,userId,id)));
        const readIds=new Set(ids),now=Date.now();
        window.gameState.notifications=window.gameState.notifications.map(n=>readIds.has(n.id)?{...n,readAt:now}:n);
        window.updateNotificationBell?.();
        window.showNotifications?.({existingOnly:true});
      } catch {
        if(dialog.open&&data.familyId===familyId&&data.member?.user_id===userId&&!window.demoSandbox.active)
          feedback.textContent='Nyheterna kunde inte markeras som lästa. Försök igen.';
      } finally {
        delete dialog.dataset.noticeReadPending;
        dialog.querySelector('[data-mark-notifications-read]')?.removeAttribute('aria-disabled');
      }
      return;
    }
    const readinessTasks = event.target.closest('[data-week-readiness-tasks]');
    if (readinessTasks) { openReadinessTasks(readinessTasks); return; }
    const readinessJump = event.target.closest('[data-week-readiness-jump]');
    if (readinessJump && data.member?.role === 'admin') {
      const target = readinessJump.dataset.weekReadinessJump;
      let heading;
      if (target === 'inbox') {
        window.openAdminApprovals?.();
        return;
      } else if (target === 'curses') {
        const curseTarget = document.querySelector('.admin-creature-section h2');
        if (curseTarget?.closest('.admin-creature-section').querySelector('[data-curse-remove]')) {
          document.querySelector('.admin-workspace [data-admin-section="creatures"]')?.click();
          heading = curseTarget;
        } else {
          window.openAdminApprovals?.();
          return;
        }
      }
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({preventScroll:true});
        heading.scrollIntoView({block:'start'});
      }
      return;
    }
    const infoTrigger = event.target.closest('[data-open-weekly-info]');
    if (infoTrigger) { openWeeklyInfo(infoTrigger); return; }
    const editCurrentChore = event.target.closest('[data-edit-current-weekly-chore]');
    if (editCurrentChore && data.familyId && data.member?.role === 'admin') {
      event.preventDefault(); event.stopImmediatePropagation();
      const chore = data.weeklyChores.find((item) => item.id === editCurrentChore.dataset.editCurrentWeeklyChore);
      if (!chore || !data.plan || data.plan.status !== 'open') return;
      if ((chore.quest_submissions || []).length) { window.showToast?.('Uppgiften har skickats in och kan därför inte redigeras.'); return; }
      const assignments = chore.chore_assignments || [];
      const scheduledFor = assignments.find((item) => item.scheduled_for)?.scheduled_for || '';
      const baseTitle = chore.title.replace(/\s·\s(?:måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag)$/i, '').trim();
      const selectedUsers = new Set(assignments.map((item) => item.user_id));
      const memberFields = data.members.map((member) => `<label><input type="checkbox" name="assignees" value="${escHtml(member.user_id)}" ${selectedUsers.has(member.user_id) ? 'checked' : ''}> ${escHtml(member.display_name)}</label>`).join('');
      const weekdays = ['Måndag','Tisdag','Onsdag','Torsdag','Fredag','Lördag','Söndag'];
      const dayOptions = weekdays.map((day,index) => { const date = new Date(`${data.plan.week_start}T12:00:00Z`); date.setUTCDate(date.getUTCDate()+index); const value = new Intl.DateTimeFormat('sv-SE',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).format(date); return `<option value="${value}" ${value===scheduledFor?'selected':''}>${day} · ${new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',timeZone:'UTC'}).format(date)}</option>`; }).join('');
      if (weeklyInfoDialog?.open && weeklyInfoDialog.contains(editCurrentChore)) {
        weeklyInfo.editing = true;
        weeklyInfo.editedChore = chore.id;
        closeWeeklyInfo();
      }
      window.openModal?.(`<div class="planned-chore-edit"><button class="modal-close" data-close aria-label="Stäng">${uiIcon('close')}</button><div class="eyebrow">DENNA VECKA</div><h2>Redigera veckouppgift</h2><form id="admin-edit-current-weekly-chore"><input type="hidden" name="choreId" value="${escHtml(chore.id)}"><label>Uppgiftens namn<input name="title" maxlength="85" required value="${escHtml(baseTitle)}"></label><label>Beskrivning<textarea name="description" maxlength="300" rows="3">${escHtml(chore.description||'')}</textarea></label><div class="planned-chore-rewards"><label>XP-belöning<input name="xp" type="number" min="0" max="500" required value="${chore.xp_reward}"></label><label>Myntbelöning<input name="tokens" type="number" min="0" max="100" required value="${chore.token_reward}"></label></div><label>Svårighetsgrad<select name="difficulty"><option ${chore.difficulty==='Lätt'?'selected':''}>Lätt</option><option ${chore.difficulty==='Mellan'?'selected':''}>Mellan</option><option ${chore.difficulty==='Svår'?'selected':''}>Svår</option></select></label><label>Planerad dag<select name="scheduledFor"><option value="" ${!scheduledFor?'selected':''}>Ingen särskild dag</option>${dayOptions}</select></label><fieldset class="planned-chore-assignees"><legend>Ansvariga personer</legend>${memberFields}</fieldset><label class="repeat-weekly-control"><input type="checkbox" name="repeatWeekly" ${chore.repeat_weekly ? 'checked' : ''}> Upprepa varje vecka</label><p class="planned-chore-note">Om en viss dag väljs ska exakt en person vara ansvarig. Redigering låses när uppgiften skickats in.</p><button class="primary-button" type="submit">Spara ändringar</button></form></div>`);
      if (weeklyInfo?.editing) root.querySelector('#admin-edit-current-weekly-chore input[name="title"]')?.focus();
      return;
    }
    const editWeeklyGroup = event.target.closest('[data-edit-weekly-group]');
    if (editWeeklyGroup && data.familyId && data.member.role === 'admin') {
      event.preventDefault(); event.stopImmediatePropagation();
      const selectedOccurrence = data.nextWeekChores.find((item) => item.id === editWeeklyGroup.dataset.editWeeklyGroup);
      if (!selectedOccurrence || !data.nextPlan || data.nextPlan.status !== 'open') return;
      const groupKey = weeklyGroupKey(selectedOccurrence);
      const occurrences = data.nextWeekChores.filter((item) => weeklyGroupKey(item) === groupKey);
      if (occurrences.some((item) => (item.quest_submissions || []).length)) { window.showToast?.('Sysslan har redan skickats in och kan därför inte redigeras.'); return; }
      const sample = occurrences[0];
      const byDay = new Map();
      for (const item of occurrences) {
        const assignment = (item.chore_assignments || [])[0];
        let day = assignment?.scheduled_for ? (new Date(`${assignment.scheduled_for}T12:00:00Z`).getUTCDay() + 6) % 7 + 1 : 0;
        if (!day) day = weekdayNames.findIndex((name) => item.title.toLocaleLowerCase('sv-SE').endsWith(`· ${name}`)) + 1;
        if (day > 0) byDay.set(day, assignment?.user_id || data.members[0]?.user_id || '');
      }
      const isDaySchedule = byDay.size > 0;
      const userIds = [...new Set(occurrences.flatMap((item) => (item.chore_assignments || []).map((assignment) => assignment.user_id)))];
      const membersHtml = data.members.map((member) => `<label><input type="checkbox" name="assignees" value="${escHtml(member.user_id)}" ${userIds.includes(member.user_id) ? 'checked' : ''}> ${escHtml(member.display_name)}</label>`).join('');
      const weekdays = ['Måndag','Tisdag','Onsdag','Torsdag','Fredag','Lördag','Söndag'];
      const dayRowsHtml = weekdays.map((day, index) => {
        const number = index + 1;
        const date = new Date(`${data.nextPlan.week_start}T12:00:00Z`);
        date.setUTCDate(date.getUTCDate() + index);
        const dateLabel = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
        const options = data.members.map((member) => `<option value="${escHtml(member.user_id)}" ${byDay.get(number) === member.user_id ? 'selected' : ''}>${escHtml(member.display_name)}</option>`).join('');
        return `<div class="weekday-assignment ${byDay.has(number) ? 'is-selected' : ''}" data-edit-weekday-row><label class="weekday-assignment-day"><input type="checkbox" name="weekdays" value="${number}" ${byDay.has(number) ? 'checked' : ''}><b>${day} · ${dateLabel}</b></label><select name="weekdayAssignee" aria-label="Ansvarig för ${day}" ${byDay.has(number) ? '' : 'disabled'}>${options}</select></div>`;
      }).join('');
      const count = occurrences.length;
      window.openModal?.(`<div class="planned-chore-edit planned-chore-group-edit"><button class="modal-close" data-close aria-label="Stäng">${uiIcon('close')}</button><h2>Redigera planerad syssla</h2><p>Ändringarna gäller hela sysslan och dess ${count} tillfällen.</p><form id="admin-edit-planned-group"><input type="hidden" name="occurrenceIds" value="${escHtml(JSON.stringify(occurrences.map((item) => item.id)))}"><label>Sysslans namn<input name="title" maxlength="85" required value="${escHtml(selectedOccurrence.title.replace(/\s·\s(?:måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag|tillfälle\s+\d+(?:\/\d+)?)$/i, '').trim())}"></label><label>Beskrivning<textarea name="description" maxlength="300" rows="3">${escHtml(sample.description || '')}</textarea></label><div class="planned-chore-rewards"><label>XP per tillfälle<input name="xp" type="number" min="0" max="500" required value="${sample.xp_reward}"></label><label>Mynt per tillfälle<input name="tokens" type="number" min="0" max="100" required value="${sample.token_reward}"></label></div><label>Svårighetsgrad<select name="difficulty"><option value="Lätt" ${sample.difficulty === 'Lätt' ? 'selected' : ''}>Lätt</option><option value="Mellan" ${sample.difficulty === 'Mellan' ? 'selected' : ''}>Mellan</option><option value="Svår" ${sample.difficulty === 'Svår' ? 'selected' : ''}>Svår</option></select></label><fieldset class="planned-group-mode"><legend>Fördelning</legend><label><input type="radio" name="mode" value="count" ${isDaySchedule ? '' : 'checked'}> Samma ansvariga vid varje tillfälle</label><label><input type="radio" name="mode" value="days" ${isDaySchedule ? 'checked' : ''}> En ansvarig per vald veckodag</label></fieldset><div data-edit-count-controls ${isDaySchedule ? 'hidden' : ''}><label>Antal tillfällen<select name="frequency">${Array.from({length:7}, (_, index) => `<option value="${index + 1}" ${count === index + 1 ? 'selected' : ''}>${index + 1} ${index === 0 ? 'gång' : 'gånger'} i veckan</option>`).join('')}</select></label><fieldset class="planned-chore-assignees"><legend>Ansvariga vid varje tillfälle</legend>${membersHtml}</fieldset></div><div class="weekday-assignment-list planned-group-days" data-edit-day-controls ${isDaySchedule ? '' : 'hidden'}><p class="schedule-help">Välj vilka dagar sysslan ska göras och vem som ansvarar för var och en.</p>${dayRowsHtml}<output class="weekday-assignment-summary">${byDay.size} dagar valda</output></div><label class="repeat-weekly-control"><input type="checkbox" name="repeatWeekly" ${occurrences.every((item) => item.repeat_weekly) ? 'checked' : ''}> Upprepa varje vecka</label><button class="primary-button" type="submit">Spara hela sysslan</button></form></div>`);
      return;
    }
    const deleteWeeklyGroup = event.target.closest('[data-delete-weekly-group]');
    if (deleteWeeklyGroup && data.familyId && data.member.role === 'admin') {
      event.preventDefault(); event.stopImmediatePropagation();
      const selectedOccurrence = data.nextWeekChores.find((item) => item.id === deleteWeeklyGroup.dataset.deleteWeeklyGroup);
      if (!selectedOccurrence) return;
      const occurrences = data.nextWeekChores.filter((item) => weeklyGroupKey(item) === weeklyGroupKey(selectedOccurrence));
      if (!window.confirm(`Ta bort hela sysslan ”${baseWeeklyTitle(selectedOccurrence.title)}” med ${occurrences.length} tillfällen?`)) return;
      deleteWeeklyGroup.disabled = true;
      try {
        await call(client.rpc('admin_delete_planned_weekly_chore_group', { p_occurrence_ids: occurrences.map((item) => item.id) }));
        await refresh(); window.showToast?.('Hela den planerade sysslan har tagits bort.');
      } catch (error) { deleteWeeklyGroup.disabled = false; window.showToast?.(error.message); }
      return;
    }
    const editPlannedChore = event.target.closest('[data-edit-weekly-chore]');
    if (editPlannedChore && data.familyId && data.member.role === 'admin') {
      event.preventDefault(); event.stopImmediatePropagation();
      const chore = data.nextWeekChores.find((item) => item.id === editPlannedChore.dataset.editWeeklyChore);
      if (!chore || !data.nextPlan || data.nextPlan.status !== 'open') return;
      const assignments = chore.chore_assignments || [];
      const scheduledFor = assignments.find((item) => item.scheduled_for)?.scheduled_for || '';
      const baseTitle = chore.title.replace(/\s·\s(?:måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag)$/i, '');
      const selectedUsers = new Set(assignments.map((item) => item.user_id));
      const memberFields = data.members.map((member) => `<label><input type="checkbox" name="assignees" value="${escHtml(member.user_id)}" ${selectedUsers.has(member.user_id) ? 'checked' : ''}> ${escHtml(member.display_name)}</label>`).join('');
      const weekdays = ['Måndag','Tisdag','Onsdag','Torsdag','Fredag','Lördag','Söndag'];
      const dayOptions = weekdays.map((day,index) => { const date = new Date(`${data.nextPlan.week_start}T12:00:00`); date.setDate(date.getDate()+index); const value = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm'}).format(date); return `<option value="${value}" ${value===scheduledFor?'selected':''}>${day} · ${new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short'}).format(date)}</option>`; }).join('');
      window.openModal?.(`<div class="planned-chore-edit"><button class="modal-close" data-close aria-label="Stäng">${uiIcon('close')}</button><div class="eyebrow">NÄSTA VECKA</div><h2>Redigera syssla</h2><form id="admin-edit-planned-chore"><input type="hidden" name="choreId" value="${escHtml(chore.id)}"><label>Sysslans namn<input name="title" maxlength="85" required value="${escHtml(baseTitle)}"></label><label>Beskrivning<textarea name="description" maxlength="300" rows="3">${escHtml(chore.description||'')}</textarea></label><div class="planned-chore-rewards"><label>XP-belöning<input name="xp" type="number" min="0" max="500" required value="${chore.xp_reward}"></label><label>Myntbelöning<input name="tokens" type="number" min="0" max="100" required value="${chore.token_reward}"></label></div><label>Svårighetsgrad<select name="difficulty"><option value="Lätt" ${chore.difficulty==='Lätt'?'selected':''}>Lätt</option><option value="Mellan" ${chore.difficulty==='Mellan'?'selected':''}>Mellan</option><option value="Svår" ${chore.difficulty==='Svår'?'selected':''}>Svår</option></select></label><label>Planerad dag<select name="scheduledFor"><option value="" ${!scheduledFor?'selected':''}>Ingen särskild dag · gemensam syssla</option>${dayOptions}</select></label><fieldset class="planned-chore-assignees"><legend>Ansvariga personer</legend>${memberFields}</fieldset><p class="planned-chore-note">Väljer du en dag behöver exakt en person vara ansvarig. Utan dag kan flera göra sysslan tillsammans.</p><button class="primary-button" type="submit">Spara ändringar</button></form></div>`);
      return;
    }
    const deleteWeeklyChore = event.target.closest('[data-delete-weekly-chore]');
    if (deleteWeeklyChore && data.familyId && data.member.role === 'admin') {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!window.confirm('Ta bort sysslan från veckans uppgifter? Om den väntar på godkännande skickas den tillbaka som nekad.')) return;
      deleteWeeklyChore.disabled = true;
      try { await call(client.rpc('admin_delete_weekly_chore', { p_chore_id: deleteWeeklyChore.dataset.deleteWeeklyChore })); await refresh(); window.showToast?.('Sysslan har tagits bort från veckans uppgifter.'); }
      catch (error) { deleteWeeklyChore.disabled = false; window.showToast?.(error.message); }
      return;
    }
    const removeFamilyCreature = event.target.closest('[data-remove-family-creature]');
    if (removeFamilyCreature && data.familyId && data.member.role === 'admin') {
      event.preventDefault(); event.stopImmediatePropagation();
      const creature = data.familyCreatures.find((item) => item.id === removeFamilyCreature.dataset.removeFamilyCreature);
      if (!creature || !window.confirm(`Ta bort ${creature.creature_name} från ${creature.display_name}s samling?`)) return;
      removeFamilyCreature.disabled = true;
      try {
        await call(client.rpc('admin_remove_family_creature', { p_family_id: data.familyId, p_creature_instance_id: creature.id }));
        await refresh();
        window.showToast?.(`${creature.creature_name} har tagits bort från samlingen.`);
      } catch (error) { removeFamilyCreature.disabled = false; window.showToast?.(error.message); }
      return;
    }
    const abilityButton = event.target.closest('[data-ability]');
    if (abilityButton && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      openCreatureAbility(abilityButton.dataset.ability);
      return;
    }
    const activateAbility = event.target.closest('[data-use-creature]');
    if (activateAbility && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      await useCreatureAbility(activateAbility);
      return;
    }
    const abilityDecision = event.target.closest('[data-ability-decision]');
    if (abilityDecision && data.familyId && data.member.role === 'admin') {
      event.preventDefault(); event.stopImmediatePropagation(); abilityDecision.disabled = true;
      try {
        await call(client.rpc('decide_creature_ability_request', { p_request_id: abilityDecision.dataset.abilityRequest, p_decision: abilityDecision.dataset.abilityDecision, p_reason: abilityDecision.closest('.ability-request-row')?.querySelector('[data-ability-reason]')?.value || '' }));
        await refresh(); window.showToast?.('Varelseförfrågan hanterad.');
      } catch (error) { abilityDecision.disabled = false; window.showToast?.(error.message); }
      return;
    }
    const mode = event.target.closest('[data-auth-mode]');
    if (mode) { loginForm(mode.dataset.authMode, { focus: true }); return; }
    const familyMode = event.target.closest('[data-family-mode]');
    if (familyMode && root.contains(familyMode)) {
      const current = familyMode.closest('#family-form');
      if (!current || current.querySelector('button[type="submit"]:disabled')) return;
      const name = current.elements.namedItem('displayName')?.value ?? current.dataset.displayName ?? '';
      familyGate(name, { mode: familyMode.dataset.familyMode, focus: true });
      return;
    }
    if (event.target.closest('[data-signout]')) { closeWeeklyChestNotice(); await client.auth.signOut(); loginForm(); }
    if (event.target.closest('[data-create-invite]')) {
      try {
        const role = document.getElementById('invite-role')?.value || 'player';
        const code = await call(client.rpc('create_family_invite', { p_family_id: data.familyId, p_role: role }));
        const output = document.getElementById('invite-code-output');
        output.value = code;
        output.textContent = `Inbjudningskod: ${code}`;
      } catch (error) { window.showToast?.(error.message); }
    }
    const chestCredit = event.target.closest('[data-chest-credit]');
    if (chestCredit && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      await openFamilyChest(chestCredit);
      return;
    }
    const roleSave = event.target.closest('[data-save-member-role]');
    if (roleSave && data.familyId && data.member.role === 'admin') {
      const row = roleSave.closest('[data-family-user]');
      try {
        await call(client.rpc('admin_set_member_role', { p_family_id: data.familyId, p_user_id: row.dataset.familyUser, p_role: row.querySelector('[data-member-role]').value }));
        await refresh();
        window.showToast?.('Familjemedlemmens roll uppdaterades.');
      } catch (error) {
        const message = /admin_set_member_role|schema cache|could not find the function/i.test(error.message || '')
          ? 'Rollhanteringen saknas i databasen. Kör migrationen 20261118_family_management.sql i Supabase.'
          : /only a family admin/i.test(error.message || '')
            ? 'Bara en familjeadmin kan ändra roller.'
            : error.message;
        window.showToast?.(message);
      }
    }
    const removeMember = event.target.closest('[data-remove-family-member]');
    if (removeMember && data.familyId && data.member.role === 'admin') {
      const row = removeMember.closest('[data-family-user]');
      const member = data.members.find((item) => item.user_id === row?.dataset.familyUser);
      if (member && window.confirm(`Ta bort ${member.display_name} från familjen? Deras tilldelade sysslor tas också bort.`)) {
        try {
          await call(client.rpc('admin_remove_family_member', { p_family_id: data.familyId, p_user_id: member.user_id }));
          await refresh();
          window.showToast?.(`${member.display_name} togs bort från familjen.`);
        } catch (error) { window.showToast?.(error.message); }
      }
    }
    if (event.target.closest('[data-leave-family]') && data.familyId) {
      if (window.confirm(`Lämna ${data.familyName}? Du tas bort från familjens medlemslista och tilldelningar.`)) {
        try {
          await call(client.rpc('leave_family', { p_family_id: data.familyId }));
          data.familyId = null; data.member = null;
          document.querySelector('.app-shell').hidden = true;
          await bootstrapFamily();
        } catch (error) { window.showToast?.(error.message); }
      }
    }
    if (event.target.closest('[data-delete-family]') && data.familyId && data.member.role === 'admin') {
      const typedName = window.prompt(`Detta raderar familjen och dess uppgifter, medlemskap och historik permanent. Skriv familjenamnet exakt för att fortsätta: ${data.familyName}`);
      if (typedName === data.familyName) {
        const confirmed = window.confirm(`Bekräfta permanent radering av ${data.familyName}. Åtgärden kan inte ångras.`);
        if (confirmed) {
          try {
            await call(client.rpc('admin_delete_family', { p_family_id: data.familyId }));
            data.familyId = null; data.member = null;
            document.querySelector('.app-shell').hidden = true;
            await bootstrapFamily();
          } catch (error) { window.showToast?.(error.message); }
        }
      } else if (typedName !== null) window.showToast?.('Familjenamnet stämde inte. Ingen data raderades.');
    }
  }, true);
  document.addEventListener('click', async (event) => {
    if (window.demoSandbox.active) return;
    const questButton = event.target.closest('[data-quest]');
    if (questButton && data.familyId) {
      event.stopImmediatePropagation();
      const choreId = questButton.dataset.quest;
      const quest = window.gameState.customQuests.find(item=>String(item.id)===choreId);
      const submission = latestQuestSubmission(choreId);
      const key = questSubmitKey(choreId);
      const stillCurrent = () => key === questSubmitKey(choreId) && !window.demoSandbox.active;
      if (!quest || pendingQuestSubmissions.has(key) || ['pending_approval','approved'].includes(submission?.status)) return;
      const timing = questDeadlineState(quest);
      const closedText = 'Veckan är stängd för nya inlämningar.';
      const expiredText = 'Tiden för inlämning har gått ut.';
      if (timing.expired) {
        window.renderGame?.(); window.showToast?.(timing.weekClosed ? closedText : expiredText); return;
      }
      pendingQuestSubmissions.add(key);
      failedQuestSubmissions.delete(key);
      questButton.closest('.quest-row')?.querySelector('.quest-submit-failure')?.remove();
      questButton.disabled = true;
      questButton.setAttribute('aria-busy','true');
      questButton.setAttribute('aria-label',`Skickar…: ${quest.title}`);
      if (questButton.closest('.quest-row-compact')) {
        questButton.title = 'Skickar…';
        questButton.innerHTML = (window.questSubmitIndicatorMarkup?.() || '')+(questButton.hasAttribute('data-quest-primary')?'<span>Skickar…</span>':'');
      } else questButton.textContent = 'Skickar…';
      try {
        await call(client.rpc('submit_chore', { p_chore_id: choreId }));
        if (!stillCurrent()) return;
        await refresh();
        if (stillCurrent()) {
          if (window.familyMotion) window.familyMotion.feedback('sent','Sysslan är skickad','och väntar på godkännande.');
          else window.showToast?.('Sysslan är skickad och väntar på godkännande.');
        }
      } catch (error) {
        if (!stillCurrent()) return;
        const message = error?.message || '';
        const closed = /week.*closed|veckan är stängd/i.test(message);
        const expired = /deadline has passed|tiden för inlämning har gått ut/i.test(message);
        if (closed || expired) await refresh();
        const blocked=/resolve active curses first/i.test(message);
        const feedback=closed ? closedText : expired ? expiredText
          : blocked ? 'Lös först familjens aktiva förbannelseuppgifter.'
          : 'Kunde inte bekräfta inskicket.';
        if (stillCurrent()) {
          if (!closed&&!expired&&!blocked) {
            failedQuestSubmissions.delete(key);
            failedQuestSubmissions.set(key,feedback);
            if(failedQuestSubmissions.size>20) failedQuestSubmissions.delete(failedQuestSubmissions.keys().next().value);
          }
          if (window.familyMotion) window.familyMotion.feedback('error',feedback);
          else window.showToast?.(feedback);
        }
      } finally {
        pendingQuestSubmissions.delete(key);
        if (stillCurrent() && Array.from(document.querySelectorAll('[data-quest][aria-busy="true"]'))
          .some(button => button.dataset.quest === choreId)) window.renderGame?.();
      }
      return;
    }
    if (event.target.closest('[data-chest]') && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      await openFamilyChest(event.target.closest('[data-chest]'));
      return;
    }
    if (event.target.closest('#reset-game') && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      window.showToast?.('Familjens Supabase-data återställs inte från den här knappen.');
      return;
    }
    const curseSubmit = event.target.closest('[data-curse-submit]');
    if (curseSubmit && data.familyId) {
      event.stopImmediatePropagation();
      try { await call(client.rpc('submit_chore', { p_chore_id: curseSubmit.dataset.curseSubmit })); await refresh(); window.showToast?.('Förbannelseuppgiften väntar på klartecken.'); }
      catch (error) { window.showToast?.(error.message); }
      return;
    }
    const decision = event.target.closest('[data-quest-decision],[data-curse-decision]');
    if (decision && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      if(data.member?.role!=='admin') return;
      const row=decision.closest('.approval-row'), key=row?.dataset.approvalKey;
      const verdict=decision.dataset.questDecision||decision.dataset.curseDecision;
      const submissionId=decision.dataset.submission||data.submissions.find(s=>s.chore_id===decision.dataset.curseId&&s.status==='pending_approval')?.id;
      if(!submissionId) return;
      const decisionKey=questSubmitKey(String(submissionId));
      if(pendingAdminDecisions.has(decisionKey)) return;
      if(verdict==='rejected'&&row?.querySelector('.admin-rejection')?.hidden) return;
      const reason=verdict==='rejected'?(row?.querySelector('[data-reason]')?.value||''):'';
      pendingAdminDecisions.set(decisionKey,verdict);
      const label=decision.textContent;
      const usedKeyboard=event.detail===0&&document.activeElement===decision;
      let retryableFailure=false;
      row?.setAttribute('aria-busy','true');
      row?.querySelectorAll('button,textarea').forEach(control=>control.disabled=true);
      decision.textContent='Sparar…';
      const queueKeys=approvalRows().map(item=>item.dataset.approvalKey);
      const queueIndex=queueKeys.indexOf(key);
      const decisionOwnsFocus=()=>!document.querySelector('dialog[open]')&&
        (document.activeElement===decision||document.activeElement===document.body);
      const refreshDecisionQueue=async()=>{
        const mayMoveFocus=decisionOwnsFocus();
        const previousRow=approvalRows().find(item=>item.dataset.approvalKey===key);
        const previousTop=previousRow?.getBoundingClientRect().top;
        const previousScroll=window.scrollY;
        await refresh();
        if(!mayMoveFocus||!decisionOwnsFocus()) return;
        const heading=document.querySelector('.admin-inbox:not([hidden]) #admin-inbox-title');
        if(!heading?.getClientRects().length) return;
        const visibleRows=approvalRows().filter(item=>item.getClientRects().length);
        const nextKeys=[...queueKeys.slice(queueIndex+1),...queueKeys.slice(0,queueIndex).reverse()];
        const next=nextKeys.map(nextKey=>visibleRows.find(item=>item.dataset.approvalKey===nextKey)).find(Boolean)
          || visibleRows[0] || heading;
        // Don't jump if the user scrolled during the request. Otherwise keep the next row at the review position.
        if(previousTop>=0&&previousTop<window.innerHeight&&Math.abs(window.scrollY-previousScroll)<2){
          const top=next.getBoundingClientRect().top;
          if(top>window.innerHeight-64||top<72) window.scrollBy({top:top-previousTop,behavior:'instant'});
        }
        // Focus the row, not its approval control, so a held Enter cannot approve two items.
        window.familyMotion?.showNext(next);
        if(usedKeyboard) next.focus({preventScroll:true});
      };
      try{
        await call(client.rpc('decide_quest_submission',{p_submission_id:submissionId,p_decision:verdict,p_reason:reason}));
        if(questSubmitKey(String(submissionId))!==decisionKey)return;
        window.clearAdminRejection?.(key);
        await refreshDecisionQueue();
        if (verdict==='approved' && window.familyMotion) window.familyMotion.feedback('approved','Sysslan godkändes.');
        else window.showToast?.(verdict==='approved'?'Sysslan godkändes.':'Sysslan skickades tillbaka.');
      }catch(error){
        if(questSubmitKey(String(submissionId))!==decisionKey)return;
        if(/no longer pending/i.test(error.message||'')){
          window.clearAdminRejection?.(key);
          await refreshDecisionQueue();
          window.showToast?.('Den här sysslan har redan fått ett beslut.');
        }else{
          retryableFailure=true;
          window.showToast?.('Beslutet kunde inte sparas. Försök igen.');
        }
      }finally{
        pendingAdminDecisions.delete(decisionKey);
        if(questSubmitKey(String(submissionId))===decisionKey){
          const currentRow=[...document.querySelectorAll('.approval-row[data-approval-key]')].find(item=>item.dataset.approvalKey===key);
          currentRow?.removeAttribute('aria-busy');
          currentRow?.querySelectorAll('button,textarea').forEach(control=>control.disabled=false);
          const currentButton=currentRow?.querySelector(`[data-quest-decision="${verdict}"],[data-curse-decision="${verdict}"]`);
          if(currentButton){
            currentButton.textContent=label;
            if(usedKeyboard&&retryableFailure&&document.activeElement===document.body&&currentButton.getClientRects().length&&!document.querySelector('dialog[open]')){
              currentButton.focus({preventScroll:true});
            }
          }
        }
      }
    }
  }, true);
  document.addEventListener('change', async (event) => {
    const choreToggle = event.target.closest('[data-repeat-weekly-chore]');
    const groupToggle = event.target.closest('[data-repeat-weekly-group]');
    const toggle = choreToggle || groupToggle;
    if (!toggle || !data.familyId || data.member?.role !== 'admin') return;
    event.stopImmediatePropagation();
    const ids = choreToggle ? [choreToggle.dataset.repeatWeeklyChore] : groupToggle.dataset.repeatWeeklyGroup.split(',').filter(Boolean);
    toggle.disabled = true;
    try {
      await call(client.rpc('admin_set_weekly_chore_recurrence', { p_chore_ids: ids, p_repeat: toggle.checked }));
      await refresh();
      window.showToast?.(toggle.checked ? 'Sysslan upprepas varje vecka.' : 'Sysslan upprepas inte längre automatiskt.');
    } catch (error) {
      toggle.checked = !toggle.checked;
      toggle.disabled = false;
      const message = /admin_set_weekly_chore_recurrence|schema cache|could not find the function/i.test(error.message || '')
        ? 'Installera SQL-uppdateringen för återkommande sysslor i Supabase.' : error.message;
      window.showToast?.(message);
    }
  }, true);
  document.addEventListener('change', (event) => {
    const groupForm = event.target.closest('#admin-edit-planned-group');
    if (groupForm) {
      const mode = groupForm.querySelector('[name="mode"]:checked')?.value || 'count';
      groupForm.querySelector('[data-edit-count-controls]').hidden = mode !== 'count';
      groupForm.querySelector('[data-edit-day-controls]').hidden = mode !== 'days';
      const row = event.target.closest('[data-edit-weekday-row]');
      if (row && event.target.name === 'weekdays') {
        row.classList.toggle('is-selected', event.target.checked);
        row.querySelector('select').disabled = !event.target.checked;
      }
      const selectedDays = [...groupForm.querySelectorAll('[name="weekdays"]:checked')].length;
      const summary = groupForm.querySelector('.weekday-assignment-summary');
      if (summary) summary.textContent = `${selectedDays} ${selectedDays === 1 ? 'dag' : 'dagar'} valda`;
      return;
    }
    const scheduleForm = event.target.closest('#admin-next-week-quest, #admin-create-quest');
    if (!scheduleForm) return;
    const mode = scheduleForm.querySelector('[name="scheduleMode"]:checked')?.value;
    if (event.target.name === 'scheduleMode') syncWeeklyMode(scheduleForm);
    if (event.target.name === 'weekdays') {
      const row = event.target.closest('[data-weekday-row]');
      const person = row?.querySelector('[name="weekdayAssignee"]');
      if (person) person.disabled = !event.target.checked;
      row?.classList.toggle('is-selected', event.target.checked);
    }
    if (event.target.name === 'weekdays' || event.target.name === 'weekdayAssignee') updateWeekdaySummary(scheduleForm);
  });
  function updateWeekdaySummary(form) {
    const rows = [...form.querySelectorAll('[data-weekday-row]')].filter(row=>row.querySelector('[name="weekdays"]').checked);
    const summary = form.querySelector('[data-schedule-summary]');
    if(!summary) return;
    const preview=form.querySelector('[data-week-preview]');
    if(preview) preview.hidden=!rows.length;
    if(!rows.length){summary.textContent='Välj vilka dagar sysslan ska göras.';preview?.lastElementChild.replaceChildren();return;}
    const entries=rows.map(row=>{
      const day=Number(row.querySelector('[name="weekdays"]').value);
      const name=row.querySelector('[name="weekdayAssignee"]').selectedOptions[0]?.textContent||'Familjemedlem';
      const weekday=weekdayNames[day-1];
      return `${weekday.slice(0,3).replace(/^./, char=>char.toLocaleUpperCase('sv-SE'))}: ${name}`;
    });
    summary.textContent=`${rows.length} ${rows.length===1?'dag vald':'dagar valda'}`;
    const chips=entries.map(label=>{
      const chip=document.createElement('li');
      chip.textContent=label;
      return chip;
    });
    preview?.lastElementChild.replaceChildren(...chips);
  }
  document.addEventListener('submit', async (event) => {
    if (window.demoSandbox.active) {
      const demoState = window.gameState;
      const formElement = event.target;
      const values = new FormData(formElement);
      if (formElement.id === 'demo-admin-create-bank-item' && demoState) {
        event.preventDefault(); event.stopImmediatePropagation();
        const title = String(values.get('title') || '').trim();
        if (!title) return;
        demoState.demoBankItems = demoState.demoBankItems || [];
        demoState.demoBankItems.unshift({ id: `demo-bank-${Date.now()}`, title, art:values.get("choreArt")||undefined, description: String(values.get('description')||'').trim(), difficulty: String(values.get('difficulty')||'Lätt'), xp_reward: Number(values.get('xp'))||0, token_reward: Number(values.get('tokens'))||0, required_people: Math.max(1, Number(values.get('requiredPeople'))||1), cooldown_days: Number(values.get('cooldownDays') ?? 7), reserved_by: [], is_active: true });
        window.demoSandbox.workingState = demoState; formElement.reset(); formElement.elements.xp.value = '15'; formElement.elements.tokens.value = '3'; formElement.elements.requiredPeople.value = '1'; formElement.elements.cooldownDays.value = '7'; window.renderGame?.(); window.showToast?.('Sysslan lades till i demolägets Sysselbank.'); return;
      }
      if (formElement.id === 'demo-edit-bank-item' && demoState) {
        event.preventDefault(); event.stopImmediatePropagation();
        const item = (demoState.demoBankItems||[]).find((entry) => String(entry.id) === String(values.get('id')));
        if (!item) return;
        Object.assign(item, { title: String(values.get('title')||'').trim(), description: String(values.get('description')||'').trim(), difficulty: String(values.get('difficulty')||'Lätt'), xp_reward: Number(values.get('xp'))||0, token_reward: Number(values.get('tokens'))||0, required_people: Math.max(1,Number(values.get('requiredPeople'))||1), cooldown_days: Number(values.get('cooldownDays') ?? 7) });
        document.getElementById('modal-root').innerHTML = ''; window.demoSandbox.workingState = demoState; window.renderGame?.(); window.showToast?.('Banksysslan uppdaterades i demoläget.'); return;
      }
      if (formElement.id === 'demo-edit-weekly' && demoState) {
        event.preventDefault(); event.stopImmediatePropagation();
        const chore = [...(demoState.demoWeeklyChores||[]), ...(demoState.customQuests||[])].find((entry) => String(entry.id) === String(values.get('id')));
        if (!chore) return;
        Object.assign(chore, { title: String(values.get('title')||'').trim(), detail: String(values.get('description')||'').trim(), xp: Number(values.get('xp'))||0, tokens: Number(values.get('tokens'))||0, difficulty: String(values.get('difficulty')||'Lätt') });
        const localQuest = (demoState.customQuests||[]).find((entry) => String(entry.id) === String(values.get('id')));
        if (localQuest && localQuest !== chore) Object.assign(localQuest, { title: chore.title, detail: chore.detail, xp: chore.xp, tokens: chore.tokens, difficulty: chore.difficulty });
        document.getElementById('modal-root').innerHTML = ''; window.demoSandbox.workingState = demoState; window.renderGame?.(); window.showToast?.('Uppgiften uppdaterades i demoläget.'); return;
      }
      return;
    }
  }, true);
  document.addEventListener('submit', async (event) => {
    if (window.demoSandbox.active) return;
    if (event.target.matches('[data-republish-bank-chore]') && data.familyId && data.member?.role==='admin') {
      event.preventDefault(); event.stopImmediatePropagation();
      const form = event.target, button = event.submitter;
      if (button) button.disabled=true;
      try{
        await call(client.rpc('admin_republish_chore_bank_item',{p_item_id:form.dataset.republishBankChore,p_date:new FormData(form).get('scheduledFor')||null,p_expected_round:form.dataset.bankRound}));
        await refresh(); window.showToast?.('En ny omgång är ute i Sysselbanken.');
      } catch(error){window.showToast?.(error.message);}
      finally{if(button)button.disabled=false;}
      return;
    }
    if (event.target.id === 'admin-edit-bank-chore' && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (data.member.role !== 'admin') return;
      const values = new FormData(event.target);
      const button = event.submitter; if (button) button.disabled = true;
      try {
        await call(client.rpc('admin_update_chore_bank_item', {
          p_item_id: String(values.get('itemId')),
          p_title: String(values.get('title') || '').trim(),
          p_description: ChoreArt.encode(String(values.get('description')||'').trim(),data.choreBankItems.find(x=>x.id===values.get('itemId'))?.art),
          p_xp: Number(values.get('xp')),
          p_tokens: Number(values.get('tokens')),
          p_difficulty: String(values.get('difficulty') || 'Lätt'),
          p_required_people: Number(values.get('requiredPeople')),
          p_cooldown_days: Number(values.get('cooldownDays'))
        }));
        document.getElementById('modal-root').innerHTML = '';
        await refresh(); window.showToast?.('Sysselbanksuppgiften har uppdaterats.');
      } catch (error) { window.showToast?.(error.message || 'Ändringarna kunde inte sparas.'); }
      finally { if (button) button.disabled = false; }
      return;
    }
    if (event.target.id === 'admin-create-bank-chore' && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (data.member.role !== 'admin') return;
      const values = new FormData(event.target);
      const title = String(values.get('title') || '').trim();
      const description = ChoreArt.encode(String(values.get('description')||'').trim(),values.get('choreArt'));
      if(Array.from(description).length>300){
        setComposerFeedback(event.target,'error','Korta beskrivningen till 296 tecken eller välj automatisk ikon.');
        return;
      }
      const xp = Number(values.get('xp'));
      const tokens = Number(values.get('tokens'));
      const difficulty = String(values.get('difficulty') || 'Lätt');
      const requiredPeople = Number(values.get('requiredPeople'));
      const cooldownDays = Number(values.get('cooldownDays'));
      setComposerFeedback(event.target,'pending','Sparar i Sysselbanken…');
      try {
        await call(client.rpc('admin_create_chore_bank_listing', { p_family_id: data.familyId, p_title: title, p_description: description, p_xp: xp, p_tokens: tokens, p_difficulty: difficulty, p_required_people: requiredPeople, p_cooldown_days: cooldownDays, p_scheduled_for:values.get('scheduledFor')||null, p_estimated_minutes:Number(values.get('estimatedMinutes')), p_manual:values.get('manualRepublish')==='on' }));
        clearAdminDraft(event.target);
        const shortcut=document.querySelector('#view-root [data-admin-quick-mode="create"][data-quick-assignment="bank"]');
        const other=document.getElementById('admin-create-quest');
        if(shortcut&&other?.elements.title.value.trim()===title){
          other.elements.title.value='';
          saveAdminDraft(other);
        }
        event.target.reset();
        event.target.querySelector('.admin-form-options').open = false;
        showComposerReward(event.target);
        syncBankListingForm(event.target);
        await refresh();
        setComposerFeedback(event.target,'','');
        window.showToast?.('Extrasysslan lades i Sysselbanken.');
      } catch (error) { setComposerFeedback(event.target,'error',error.message || 'Kunde inte spara. Försök igen.'); }
      return;
    }
    if (event.target.id === 'admin-prizes-form' && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (data.member.role !== 'admin') return;
      const values = new FormData(event.target);
      const prizes = Object.fromEntries(['day_prize','week_prize','season_prize'].map(key => [key, String(values.get(key) || '').trim()]));
      const button = event.submitter; if (button) button.disabled = true;
      try {
        await call(client.from('family_ranking_prizes').upsert({ family_id: data.familyId, ...prizes }, { onConflict: 'family_id' }));
        data.prizes = prizes; window.remoteFamily.prizes = prizes;
        window.showToast?.('Rankingpriserna har sparats.');
      } catch (error) { window.showToast?.(error.message || 'Priserna kunde inte sparas.'); }
      finally { if (button) button.disabled = false; }
      return;
    }
    if (event.target.id === 'admin-self-token-form' && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (data.member.role !== 'admin') return;
      const amount = Math.floor(Number(new FormData(event.target).get('amount')));
      if (!Number.isInteger(amount) || amount < 1 || amount > 1000) { window.showToast?.('Ange mellan 1 och 1 000 mynt.'); return; }
      const button = event.submitter; if (button) button.disabled = true;
      try { await call(client.rpc('admin_grant_self_tokens', { p_family_id: data.familyId, p_amount: amount })); await refresh(); window.showToast?.(`${amount} mynt lades till på ditt konto.`); }
      catch (error) { window.showToast?.(error.message); }
      finally { if (button) button.disabled = false; }
      return;
    }
    if (event.target.id === 'admin-edit-current-weekly-chore' && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (data.member.role !== 'admin' || !data.plan || data.plan.status !== 'open') return;
      const form = new FormData(event.target);
      const selected = [...event.target.querySelectorAll('[name="assignees"]:checked')].map((input) => input.value);
      const scheduledFor = String(form.get('scheduledFor') || '') || null;
      if (!selected.length) { window.showToast?.('Välj minst en ansvarig person.'); return; }
      if (scheduledFor && selected.length !== 1) { window.showToast?.('En uppgift med bestämd dag ska ha exakt en ansvarig.'); return; }
      const button = event.submitter; if (button) button.disabled = true;
      try {
        await call(client.rpc('admin_update_current_weekly_chore', {
          p_chore_id: String(form.get('choreId')),
          p_title: String(form.get('title') || '').trim(),
          p_description: ChoreArt.encode(String(form.get('description')||'').trim(),data.allChores.find(x=>x.id===form.get('choreId'))?.art),
          p_xp: Number(form.get('xp')),
          p_tokens: Number(form.get('tokens')),
          p_difficulty: String(form.get('difficulty') || 'Lätt'),
          p_assignees: selected,
          p_scheduled_for: scheduledFor
        }));
        await call(client.rpc('admin_set_weekly_chore_recurrence', { p_chore_ids: [String(form.get('choreId'))], p_repeat: form.get('repeatWeekly') === 'on' }));
        document.getElementById('modal-root').innerHTML = '';
        await refresh(); window.showToast?.('Veckans uppgift har uppdaterats.');
      } catch (error) {
        const message = /admin_update_current_weekly_chore|schema cache|could not find the function/i.test(error.message || '')
          ? 'Databasuppdateringen för redigering av veckans uppgifter saknas.'
          : error.message;
        window.showToast?.(message);
      } finally { if (button) button.disabled = false; }
      return;
    }
    if (event.target.id === 'admin-edit-planned-group' && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (data.member.role !== 'admin' || !data.nextPlan || data.nextPlan.status !== 'open') return;
      const formElement = event.target;
      const form = new FormData(formElement);
      const mode = String(form.get('mode') || 'count');
      const occurrenceIds = JSON.parse(String(form.get('occurrenceIds') || '[]'));
      const recurrenceAnchor = data.nextWeekChores.find((item) => item.id === occurrenceIds[0]);
      const repeatWeekly = form.get('repeatWeekly') === 'on';
      const assignees = [...formElement.querySelectorAll('[data-edit-count-controls] [name="assignees"]:checked')].map((input) => input.value);
      const schedule = [...formElement.querySelectorAll('[name="weekdays"]:checked')].map((checkbox) => ({
        day: Number(checkbox.value),
        user_id: checkbox.closest('[data-edit-weekday-row]')?.querySelector('[name="weekdayAssignee"]')?.value
      }));
      if (!occurrenceIds.length) { window.showToast?.('Sysslan kunde inte hittas. Ladda om sidan och försök igen.'); return; }
      if (mode === 'count' && !assignees.length) { window.showToast?.('Välj minst en ansvarig person.'); return; }
      if (mode === 'days' && (!schedule.length || schedule.some((item) => !item.user_id))) { window.showToast?.('Välj minst en dag och en ansvarig person för varje dag.'); return; }
      const button = event.submitter; if (button) button.disabled = true;
      try {
        const result = await call(client.rpc('admin_update_planned_weekly_chore_group', {
          p_occurrence_ids: occurrenceIds,
          p_title: String(form.get('title') || '').trim(),
          p_description: ChoreArt.encode(String(form.get('description')||'').trim(),recurrenceAnchor?.art),
          p_xp: Number(form.get('xp')),
          p_tokens: Number(form.get('tokens')),
          p_difficulty: String(form.get('difficulty') || 'Lätt'),
          p_mode: mode,
          p_frequency: mode === 'count' ? frequency : null,
          p_assignees: mode === 'count' ? assignees : [],
          p_schedule: mode === 'days' ? schedule : null
        }));
        document.getElementById('modal-root').innerHTML = '';
        await refresh();
        const updatedOccurrences = recurrenceAnchor ? data.nextWeekChores.filter((item) => item.created_at === recurrenceAnchor.created_at && item.created_by === recurrenceAnchor.created_by && baseWeeklyTitle(item.title).toLocaleLowerCase('sv-SE') === String(form.get('title') || '').trim().toLocaleLowerCase('sv-SE')) : [];
        if (updatedOccurrences.length) await call(client.rpc('admin_set_weekly_chore_recurrence', { p_chore_ids: updatedOccurrences.map((item) => item.id), p_repeat: repeatWeekly }));
        if (updatedOccurrences.length) await refresh();
        window.showToast?.(`Sysslan har uppdaterats med ${result} tillfällen.`);
      } catch (error) {
        const message = /admin_update_planned_weekly_chore_group|schema cache|could not find the function/i.test(error.message || '')
          ? 'Databasuppdateringen för samlad redigering av planerade sysslor saknas.'
          : error.message;
        window.showToast?.(message);
      } finally { if (button) button.disabled = false; }
      return;
    }
    if (event.target.id === 'admin-edit-planned-chore' && data.familyId) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (data.member.role !== 'admin' || !data.nextPlan || data.nextPlan.status !== 'open') return;
      const form = new FormData(event.target);
      const selected = [...event.target.querySelectorAll('[name="assignees"]:checked')].map((input) => input.value);
      const scheduledFor = String(form.get('scheduledFor') || '') || null;
      if (!selected.length) { window.showToast?.('Välj minst en ansvarig person.'); return; }
      if (scheduledFor && selected.length !== 1) { window.showToast?.('En syssla med en bestämd dag ska ha exakt en ansvarig.'); return; }
      const button = event.submitter; if (button) button.disabled = true;
      try {
        await call(client.rpc('admin_update_planned_weekly_chore', {
          p_chore_id: String(form.get('choreId')),
          p_title: String(form.get('title') || '').trim(),
          p_description: ChoreArt.encode(String(form.get('description')||'').trim(),data.allChores.find(x=>x.id===form.get('choreId'))?.art),
          p_xp: Number(form.get('xp')),
          p_tokens: Number(form.get('tokens')),
          p_difficulty: String(form.get('difficulty') || 'Lätt'),
          p_assignees: selected,
          p_scheduled_for: scheduledFor
        }));
        document.getElementById('modal-root').innerHTML = '';
        await refresh(); window.showToast?.('Den planerade sysslan har uppdaterats.');
      } catch (error) {
        const message = /admin_update_planned_weekly_chore|schema cache|could not find the function/i.test(error.message || '')
          ? 'Kör databasuppdateringen 20261122171418_edit_planned_weekly_chores.sql för att redigera planerade sysslor.'
          : error.message;
        window.showToast?.(message);
      } finally { if (button) button.disabled = false; }
      return;
    }
    if (event.target.id === 'admin-next-week-quest' && data.familyId) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (data.member.role !== 'admin' || !data.nextPlan || data.nextPlan.status !== 'open') return;
      const form = new FormData(event.target);
      let selection;
      try{selection=readWeeklyChoice(event.target,form);}catch(error){setComposerFeedback(event.target,'error',error.message);return;}
      const {mode,assignees,schedule,frequency}=selection;
      const title = String(form.get('title') || '').trim();
      const common = {
        p_plan_id: data.nextPlan.id,
        p_title: title,
        p_description: ChoreArt.encode(String(form.get('detail')||'').trim(),form.get('choreArt')),
        p_xp: Number(form.get('xp')),
        p_tokens: Number(form.get('tokens')),
        p_difficulty: String(form.get('difficulty') || 'Lätt')
      };
      setComposerFeedback(event.target,'pending','Sparar sysslan…');
      try {
        const existingNextChoreIds = new Set(data.nextWeekChores.map((chore) => chore.id));
        const count = mode === 'days'
          ? await call(client.rpc('add_assigned_weekly_chores', { ...common, p_schedule: schedule }))
          : await call(client.rpc('add_scheduled_weekly_chores', { ...common, p_assignees: assignees, p_frequency: frequency }));
        clearAdminDraft(event.target);
        await refresh();
        if (form.get('repeatWeekly') === 'on') {
          const newGroup = data.nextWeekChores.filter((chore) => !existingNextChoreIds.has(chore.id) && chore.created_by === data.member.user_id && baseWeeklyTitle(chore.title).toLocaleLowerCase('sv-SE') === title.toLocaleLowerCase('sv-SE'));
          if (newGroup.length) await call(client.rpc('admin_set_weekly_chore_recurrence', { p_chore_ids: newGroup.map((chore) => chore.id), p_repeat: true }));
          await refresh();
        }
        setComposerFeedback(event.target,'','');
        window.showToast?.(form.get('scheduleMode')==='quick' ? 'Sysslan är planerad till nästa vecka.' : mode === 'days'
          ? `${count} dag${count === 1 ? '' : 'ar'} fördelad${count === 1 ? '' : 'e'} på familjen.`
          : `${count} syssla${count === 1 ? '' : 'or'} planerad${count === 1 ? '' : 'e'} för nästa vecka.`);
      } catch (error) {
        const message = /add_assigned_weekly_chores|add_scheduled_weekly_chores|schema cache|could not find the function/i.test(error.message || '')
          ? 'Kör databasuppdateringen 20261122162917_assign_weekly_chore_days.sql för att använda dagsfördelning.'
          : error.message;
        setComposerFeedback(event.target,'error',message || 'Kunde inte spara. Försök igen.');
      }
      return;
    }
    if (event.target.id !== 'admin-create-quest' || !data.familyId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (data.member.role !== 'admin' || !data.plan) return;
    const form = new FormData(event.target);
    let selection;
    try{selection=readWeeklyChoice(event.target,form);}catch(error){setComposerFeedback(event.target,'error',error.message);return;}
    const {mode,assignees,schedule,frequency}=selection;
    setComposerFeedback(event.target,'pending','Sparar sysslan…');
    try {
      const choreIds = await call(client.rpc('add_current_weekly_chores', {
        p_plan_id: data.plan.id,
        p_title: String(form.get('title')).trim(),
        p_description: ChoreArt.encode(String(form.get('detail')||'').trim(),form.get('choreArt')),
        p_xp: Number(form.get('xp')),
        p_tokens: Number(form.get('tokens')),
        p_difficulty: String(form.get('difficulty') || 'Lätt'),
        p_mode: mode,
        p_assignees: mode === 'count' ? assignees : [],
        p_frequency: mode === 'count' ? Number(form.get('frequency')) : null,
        p_schedule: mode === 'days' ? schedule : null
      }));
      clearAdminDraft(event.target);
      if (form.get('repeatWeekly') === 'on') await call(client.rpc('admin_set_weekly_chore_recurrence', { p_chore_ids: choreIds, p_repeat: true }));
      await refresh();
      setComposerFeedback(event.target,'','');
      if (form.get('scheduleMode') === 'quick' && window.familyMotion) {
        window.familyMotion.feedback('saved','Sysslan lades till.','Sparad i veckoplanen');
      } else window.showToast?.(form.get('scheduleMode') === 'quick' ? 'Sysslan lades till.'
        : mode === 'days' ? `${choreIds.length} ${choreIds.length===1?'dag har tilldelats en ansvarig':'dagar har tilldelats ansvariga'}.`
          : `${weeklyCount(choreIds.length)} har lagts till den här veckan.`);
    } catch (error) {
      const message = /add_current_weekly_chores|schema cache|could not find the function/i.test(error.message || '')
        ? 'Kör SQL-uppdateringen för fördelning av veckans sysslor i Supabase.'
        : error.message;
      setComposerFeedback(event.target,'error',message || 'Kunde inte spara. Försök igen.');
    }
  }, true);
  let authEpoch = 0;
  let checkingInitialSession = true;
  client.auth.onAuthStateChange((event, session) => {
    if (window.demoSandbox.active) return;
    if (!session && event === 'INITIAL_SESSION' && checkingInitialSession) return;
    if (!session) { authEpoch += 1; adminDrafts.clear(); composerFeedback.clear(); restoreDraftFocus=null; data.familyId = null; data.member = null; updateReadinessTaskDialog(); if (realtimeChannel) client.removeChannel(realtimeChannel); document.querySelector('.app-shell').hidden = true; loginForm(); }
    else if (event === 'SIGNED_IN' && !data.familyId) setTimeout(() => { if (!data.familyId) bootstrapFamily().catch(errorMessage); }, 0);
  });
  document.querySelector('.app-shell').hidden = true;
  bootstrapFamily().catch(() => {
    if (!document.getElementById('startup-screen')?.hidden) window.familyStartup?.fail();
  }).finally(() => { checkingInitialSession = false; });
})();
