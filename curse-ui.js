(() => {
  const active = state => (state.curses || []).filter(c => c.status === 'active' || c.status === 'pending');
  window.curseBlocksQuests = state => active(state).length > 0;
  const deadlineLabel = new Intl.DateTimeFormat('sv-SE', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit', timeZone:'Europe/Stockholm'});
  window.curseBanner = state => {
    const curses = active(state);
    if (!curses.length) return '';
    const allPending=curses.every(c=>c.status==='pending');
    const unlock=allPending?'Inskickat. En admin behöver godkänna innan dina andra sysslor låses upp.'
      :'Skicka in förbannelsesysslan. Dina andra sysslor låses upp när en admin godkänt.';
    return `<section class="curse-banner"><div class="curse-heading"><span class="curse-mark">${uiIcon('curse')}</span><div><small>FÖRBANNELSE AKTIV</small><b>${curses.length} förbannelse${curses.length===1?'':'r'} återstår</b></div><span class="curse-lock">${uiIcon('lock')} Uppdrag låsta</span></div><div class="curse-items">${curses.map(c=>{const d=creatureDefinition(c.name);return `<article class="curse-item"><div class="curse-creature-icon">${mascot(d?.icon||'goblin',62,d?.palette)}</div><div class="curse-task"><b>${esc(c.name)} har lagt till en uppgift</b><span>${esc(c.task)}</span><small>Deadline: ${deadlineLabel.format(c.deadlineAt)} · 0 XP · 0 mynt</small></div>${c.status==='pending'?`<span class="curse-submit curse-waiting">Väntar på godkännande</span>`:c.canSubmit===false?'<span class="curse-submit curse-waiting">Tilldelad annan spelare</span>':`<button class="curse-submit" data-curse-submit="${c.id}">Markera som klar</button>`}</article>`}).join('')}</div><p class="curse-note">${unlock} Ingen belöning för förbannelsesysslor.</p></section>`;
  };
  const searchKey = value => String(value||'').normalize('NFD').replace(/\p{M}+/gu,'').toLocaleLowerCase('sv-SE');
  window.filterCreatureLibrary = (browser, nextCategory) => {
    const input=browser.querySelector('[data-library-search]');
    const chosen=nextCategory||browser.querySelector('[data-library-category][aria-pressed="true"]')?.dataset.libraryCategory||'all';
    const words=searchKey(input.value).trim().split(/\s+/).filter(Boolean);
    const matchesByCategory=new Map();
    let shown=0,totalMatches=0;
    for(const group of browser.querySelectorAll('[data-library-group]')){
      const key=group.dataset.libraryGroup;
      const categoryMatches=chosen==='all'||key===chosen;
      let matching=0;
      for(const entry of group.querySelectorAll('[data-library-creature]')){
        const textMatches=words.every(word=>entry.dataset.librarySearchKey.includes(word));
        entry.hidden=!(categoryMatches && textMatches);
        if(textMatches) matching++;
      }
      group.hidden=!categoryMatches||!matching;
      matchesByCategory.set(key,matching);
      totalMatches+=matching;
      if(categoryMatches) shown+=matching;
    }
    for(const button of browser.querySelectorAll('[data-library-category]')){
      const key=button.dataset.libraryCategory;
      const selected=key===chosen;
      button.classList.toggle('active',selected);
      button.setAttribute('aria-pressed',String(selected));
      const badge=button.querySelector('small');
      const count=String(key==='all'?totalMatches:matchesByCategory.get(key)||0);
      if(badge.textContent!==count) badge.textContent=count;
    }
    browser.querySelector('[data-library-search-clear]').hidden=!input.value;
    browser.querySelector('[data-library-results-count]').textContent=words.length?`${shown} ${shown===1?'träff':'träffar'}`:'';
    browser.querySelector('[data-library-empty]').hidden=shown>0;
  };
  document.addEventListener('input',event=>{
    if(event.target.matches('[data-library-search]')) window.filterCreatureLibrary(event.target.closest('.library-browser'));
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-library-search-clear]');
    if(!button) return;
    const browser=button.closest('.library-browser');
    const input=browser.querySelector('[data-library-search]');
    input.value='';
    input.focus({preventScroll:true});
    window.filterCreatureLibrary(browser);
  });
  window.creatureLibraryMarkup = () => {
    const groups = [
      ['Common', 'Vanliga', creatureDefinitions.filter(c => c.rarity === 'Common')],
      ['Uncommon', 'Ovanliga', creatureDefinitions.filter(c => c.rarity === 'Uncommon')],
      ['Rare', 'Sällsynta', creatureDefinitions.filter(c => c.rarity === 'Rare')],
      ['Epic', 'Episka', creatureDefinitions.filter(c => c.rarity === 'Epic')],
      ['Legendary', 'Legendariska', creatureDefinitions.filter(c => c.rarity === 'Legendary')],
      ['Cursed', 'Förbannelser', cursedCreatureDefinitions]
    ];
    const all = groups.flatMap(([, , list]) => list);
    const unlocked = c => c.isCursed
      ? state.curses.some(x => x.name === c.name) || state.curseHistory.some(x => x.name === c.name)
      : state.creatures.some(x => x.name === c.name && !x.isCursed);
    const tabs = [['all','Alla',all.length],...groups.map(([key,title,list])=>[key,title,list.length])];
    return `<details class="creature-library"><summary><span>Varelsebibliotek</span><small>${all.length} varelser · ${all.filter(unlocked).length} upplåsta</small></summary><div class="library-browser"><label class="library-search-label" for="library-search">Sök i varelsebiblioteket</label><div class="library-search-bar"><input id="library-search" type="search" data-library-search placeholder="Namn eller förmåga" autocomplete="off" maxlength="80"><button type="button" class="filter-tab" data-library-search-clear hidden>Rensa</button></div><div class="library-tabs" role="group" aria-label="Välj varelsekategori">${tabs.map(([key,title,count],i)=>`<button type="button" class="library-tab ${i===0?'active':''}" data-library-category="${key}" aria-pressed="${i===0}">${title}<small>${count}</small></button>`).join('')}</div><p class="library-results-count" data-library-results-count role="status"></p><p class="library-search-empty" data-library-empty hidden>Inga varelser matchar. Ändra sökningen eller välj en annan kategori.</p><div class="library-groups">${groups.map(([key,title,list])=>`<section class="library-category" data-library-group="${key}"><div class="library-category-heading"><h3>${title}</h3><span>${list.filter(unlocked).length} / ${list.length} upplåsta</span></div><div class="library-card-grid">${list.map(c=>{const found=unlocked(c);return `<button type="button" class="library-card ${found?'is-unlocked':'is-locked'} ${c.isCursed?'is-cursed':''}" data-library-creature="${esc(c.id)}" data-library-search-key="${esc(searchKey([c.name,c.ability,c.abilityDescription,c.task].join(' ')))}" data-rarity="${esc(c.rarity)}" aria-label="${found?'Visa':'Visa låst varelse'}: ${esc(c.name)}"><span class="library-card-art">${mascot(c.icon,112,c.palette)}${found?'':`<i aria-hidden="true">${uiIcon('lock')}</i>`}</span><span class="library-card-name">${esc(c.name)}</span><span class="library-card-rarity">${c.isCursed?'FÖRBANNELSE':esc(c.label)}</span><span class="library-card-state">${found?'UPPLÅST':'EJ UPPLÅST'}</span></button>`}).join('')}</div></section>`).join('')}</div></div></details>`;
  };
})();


