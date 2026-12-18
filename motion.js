(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const find = selector => document.querySelector(selector);
  const ease = 'cubic-bezier(.23,1,.32,1)';
  function play(el, frames, duration = 210) {
    if (el?.isConnected && !reduced.matches && el.animate)
      el.animate(frames, {duration, easing:ease});
  }

  // Keep short taps visible without delaying the native click or moving focus.
  let pressed, started;
  function release() {
    const el = pressed;
    pressed = null;
    if (el) setTimeout(() => {
      if (pressed !== el) el.removeAttribute('data-down');
    }, Math.max(0, 95 - (performance.now() - started)));
  }
  function press(event) {
    release();
    pressed = event.target.closest('button:enabled,summary,a[href],.profile-avatar-option');
    started = performance.now();
    pressed?.setAttribute('data-down','');
  }
  document.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) press(event);
  }, true);
  for (const type of ['pointerup','pointercancel','blur','keyup']) window.addEventListener(type, release);
  document.addEventListener('keydown', event => {
    if (!event.repeat && ['Enter',' '].includes(event.key)) press(event);
  }, true);

  const tabs = ['data-ranking-period','data-quest-group','data-quest-workspace','data-notice-view','data-filter'];
  const controls = tabs.concat(['data-view','data-new-task','data-admin-quick-back','data-home-admin-review','data-family-mode','data-auth-mode']);
  const selector = controls.map(key => '['+key+']').join(',');
  const enter = [{opacity:.72,translate:'0 6px'},{opacity:1,translate:'0 0'}];
  let navigationFrame;
  document.addEventListener('click', event => {
    const target = event.target.closest(selector);
    if (event.target.closest('.task-suggestions,.composer-reuse-list')) {
      const field = event.target.closest('form')?.elements.title;
      requestAnimationFrame(() => play(field,[{backgroundColor:'#c6f4df'},{backgroundColor:'#f4f6fc'}],440));
    }
    if (!target || reduced.matches || target.disabled) return;
    const key = tabs.find(k => target.hasAttribute(k));
    const previous = key && find('['+key+'][aria-pressed=true],['+key+'].active')?.getBoundingClientRect();
    cancelAnimationFrame(navigationFrame);
    navigationFrame = requestAnimationFrame(() => {
      if (key) {
        const tab = find('['+key+'="'+CSS.escape(target.getAttribute(key))+'"]');
        if (!tab) return;
        const rect = tab.getBoundingClientRect();
        if (previous && rect.width && Math.abs(previous.x-rect.x)>1) {
          const marker = document.createElement('span');
          marker.setAttribute('aria-hidden','true');
          Object.assign(marker.style,{position:'fixed',pointerEvents:'none',zIndex:500,
            left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px',
            borderRadius:'20px',background:'#6456ed38'});
          (tab.closest('dialog') || document.body).append(marker);
          play(marker,[{translate:previous.x-rect.x+'px 0',opacity:1},{translate:'0 0',opacity:0}],225);
          setTimeout(() => marker.remove(),230);
        }
        play(find('.quest-results,.ranking-layout,.chore-bank-card,.notice-inbox-body'),enter);
      } else {
        play(find('#view-root'),[{opacity:.76},{opacity:1}],165);
        play(find('.mobile-nav-item.active .mobile-nav-icon'),[{scale:'.84'},{scale:'1.1',offset:.65},{scale:'1'}],250);
      }
    });
  },true);
  document.addEventListener('toggle',event => {
    if (!event.target.open) return;
    if (event.target.matches('details')) {
      for (const child of event.target.children) if (child.tagName!=='SUMMARY') play(child,enter);
    }
  },true);
  document.addEventListener('change',event => {
    const field = event.target;
    if (field.name==='difficulty') play(field.form?.querySelector('[data-composer-reward]'),
      [{scale:'.96',opacity:.6},{scale:'1.02'},{scale:'1',opacity:1}],250);
    if (field.name==='avatar') play(field.closest('label'),[{scale:'.9'},{scale:'1.05'},{scale:'1'}]);
  });
  const modalRoot = find('#modal-root');
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      const modal = node.matches?.('.modal,.auth-card') ? node : node.querySelector?.('.modal,.auth-card');
      play(modal,[{scale:'.96',translate:'0 12px',opacity:0},{scale:'1',translate:'0 0',opacity:1}],215);
      if (modal) play(modal.querySelector('.modal-creature,.modal-chest'),[{scale:'.85'},{scale:'1.04'},{scale:'1'}],330);
    }
  }).observe(modalRoot,{childList:true});

  // Reuse the app's live region and timeout. A saved chore stays inside its own form.
  function feedback(kind,title,detail='') {
    const result = document.createElement('div');
    result.className='action-result';
    result.dataset.kind=kind;
    const path = kind==='error'?'M12 5v9m0 4v1':kind==='sent'?'M12 6v6l4 2 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0':'M4 13l5 5L20 6';
    result.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg><div><b></b> <span></span></div>';
    result.querySelector('b').textContent=title;
    result.querySelector('span').textContent=detail;
    const suggestions = kind==='saved' && find('#admin-create-quest .task-suggestions');
    if (suggestions && suggestions.getClientRects().length) {
      result.setAttribute('role','status');
      suggestions.before(result);
      const form = suggestions.closest('form');
      const clear = () => {
        form.removeEventListener('input',clear);
        result.remove();
      };
      setTimeout(clear,2600);
      form.addEventListener('input',clear);
    } else {
      window.showToast('');
      find('#toast').replaceChildren(result);
    }
    play(result,[{opacity:0,translate:'0 12px',scale:'.97'},{opacity:1,translate:'0 0',scale:'1'}],220);
    if (kind!=='error') play(find('.guide-fox'),[{rotate:'0deg'},{rotate:'-7deg',translate:'0 -7px'},{rotate:'0deg',translate:'0 0'}],440);
  }
  // Only animate a balance that was visible before the refresh.
  function countBalance(node, previous) {
    const text = node?.lastChild;
    if (reduced.matches || text?.nodeType!==Node.TEXT_NODE) return;
    const final = text.data;
    const from = parseInt(previous,10), to = parseInt(final,10);
    if (!(to>from)) return;
    const start = performance.now();
    function tick(time) {
      if (!node.isConnected) return;
      const elapsed = Math.min(1, Math.max(0,(time-start)/340));
      if (elapsed===1 || reduced.matches) {text.data=final;return}
      const value = Math.round(from+(to-from)*(1-(1-elapsed)**3));
      text.data=final.replace(/^\d+/,String(value));
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  let scope, pending = new Set();
  function trackApprovals(family,user,rows) {
    const identity = family+'/'+user;
    const mine=rows.filter(row=>row.user_id===user);
    const approved=mine.filter(row=>row.status==='approved' && pending.has(row.id));
    pending=new Set(mine.filter(row=>row.status==='pending_approval').map(row=>row.id));
    const sameMember=scope===identity;
    scope=identity;
    if (!sameMember || !approved.length) return;
    const balances=[...document.querySelectorAll('.trail-wallet span')].map(el=>el.lastChild?.textContent);
    const xp=approved.reduce((sum,row)=>sum+Number(row.xp_reward||0),0);
    const coins=approved.reduce((sum,row)=>sum+Number(row.token_reward||0),0);
    const oldProgress = [...document.querySelectorAll('.trail-progress progress,.trail-week progress')].map(el=>el.position);
    requestAnimationFrame(()=>{
      if (scope!==identity || window.remoteFamily?.member?.user_id!==user || window.demoSandbox?.active) return;
      feedback('approved',approved.length===1?'Godkänd!':approved.length+' godkända sysslor',
        [xp?'+'+xp+' XP':'',coins?'+'+coins+' mynt':''].filter(Boolean).join(' · '));
      play(find('.trail-wallet'),[{scale:'1'},{scale:'1.07',color:'#ffe272'},{scale:'1'}],430);
      document.querySelectorAll('.trail-wallet span').forEach((el,i)=>countBalance(el,balances[i]));
      play(find('.trail-friend svg'),[{translate:'0 0'},{translate:'0 -8px'},{translate:'0 0'}],380);
      document.querySelectorAll('.trail-progress progress,.trail-week progress').forEach((el,i)=>{
        if (el.position>oldProgress[i]) play(el,[{clipPath:'inset(0 '+(100-oldProgress[i]*100)+'% 0 0)'},{clipPath:'inset(0 0 0 0)'}],370);
      });
    });
  }
  window.familyMotion={feedback,trackApprovals,showNext:el=>play(el,enter)};
})();
