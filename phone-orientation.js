(() => {
  // The actual app runs once. Only the phone's top-level page hosts the
  // portrait viewport; the same-origin frame loads the regular app document.
  if (window.self !== window.top) return;
  const isPhone = matchMedia('(any-pointer: coarse)').matches
    && Math.min(screen.width, screen.height) <= 600
    && (navigator.userAgentData?.mobile || /iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent));
  const frame = document.querySelector('#phone-app');
  if (!frame) {
    if (isPhone) {
      const host = new URL('./mobile.html', location.href);
      host.search = location.search;
      host.hash = location.hash;
      location.replace(host);
    }
    return;
  }
  const game = new URL('./index.html', location.href);
  game.search = location.search;
  game.hash = location.hash;
  game.searchParams.set("_layout","centered-nav-1");
  if (!isPhone) {
    location.replace(game);
    return;
  }
  // Auth callback parameters belong in the app, not the outer shell's URL.
  const hashParams = new URLSearchParams(location.hash.slice(1));
  if (game.searchParams.has('code') || ['access_token', 'refresh_token', 'error'].some(key => hashParams.has(key))) {
    history.replaceState(history.state, '', location.pathname);
  }
  const root = document.documentElement;
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow ||
        event.data?.type !== 'familje-startup' || !['ready','error'].includes(event.data.phase)) return;
    root.dataset.phonePhase = event.data.phase;
    if (event.data.phase === 'ready') {
      syncNavInset();
      document.querySelector('meta[name="theme-color"]').content = '#ffffff';
    }
    document.getElementById('startup-screen').hidden = true;
  });
  const stage = frame.parentElement;
  let navInset = 0;
  let insetDocument;
  let appliedInset;
  const syncNavInset = () => {
    const doc = frame.contentDocument?.documentElement;
    if (!doc || (doc === insetDocument && navInset === appliedInset)) return;
    doc.style.setProperty('--phone-nav-inset', navInset + 'px');
    insetDocument = doc;
    appliedInset = navInset;
  };
  frame.addEventListener('load', syncNavInset);
  frame.src = game.href;
  let portrait;
  let pendingUpdate = 0;
  const update = () => {
    pendingUpdate = 0;
    const availableWidth = stage.clientWidth;
    const availableHeight = stage.clientHeight;
    if (!availableWidth || !availableHeight) return;
    const isLandscape = matchMedia('(orientation: landscape)').matches;
    const screenAngle = typeof window.orientation === 'number' ? window.orientation : screen.orientation?.angle;
    const sideways = (screenAngle == null || Math.abs(screenAngle % 180) === 90) && isLandscape;
    if (!sideways) {
      navInset = parseFloat(getComputedStyle(stage).bottom) || 0;
      syncNavInset();
      // A keyboard or other transient UI can shorten the portrait viewport.
      // Keep the largest known height at this width for the next turn.
      if (!isLandscape && availableHeight > availableWidth) {
        const height = portrait?.width === availableWidth ? Math.max(portrait.height, availableHeight + navInset) : availableHeight + navInset;
        portrait = { width: availableWidth, height };
      }
      root.removeAttribute('data-phone-turn');
      return;
    }
    const angle = ((Number(screenAngle ?? 90) % 360) + 360) % 360;
    // Keep the same reading/scroll layout even if bars or safe areas leave
    // less room while sideways. Scale the frame without resizing its document.
    const size = portrait ?? { width: Math.min(screen.width, screen.height), height: availableWidth };
    const scale = Math.min(1, availableWidth / size.height, availableHeight / size.width);
    frame.style.setProperty('--portrait-width', size.width + 'px');
    frame.style.setProperty('--portrait-height', size.height + 'px');
    frame.style.setProperty('--portrait-scale', String(scale));
    root.dataset.phoneTurn = angle === 270 ? 'right' : 'left';
  };
  const scheduleUpdate = () => {
    if (!pendingUpdate) pendingUpdate = requestAnimationFrame(update);
  };
  window.addEventListener('orientationchange', scheduleUpdate);
  window.addEventListener('resize', scheduleUpdate);
  window.addEventListener('pageshow', scheduleUpdate);
  screen.orientation?.addEventListener?.('change', scheduleUpdate);
  if (typeof ResizeObserver === 'function') new ResizeObserver(scheduleUpdate).observe(stage);
  update();
})();
