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
  if (!isPhone) {
    location.replace(game);
    return;
  }
  // Auth callback parameters belong in the app, not the outer shell's URL.
  const hashParams = new URLSearchParams(location.hash.slice(1));
  if (game.searchParams.has('code') || ['access_token', 'refresh_token', 'error'].some(key => hashParams.has(key))) {
    history.replaceState(history.state, '', location.pathname);
  }
  frame.src = game.href;
  const update = () => {
    const isLandscape = matchMedia('(orientation: landscape)').matches;
    const screenAngle = typeof window.orientation === 'number' ? window.orientation : screen.orientation?.angle;
    const sideways = (screenAngle == null || Math.abs(screenAngle % 180) === 90) && isLandscape;
    if (!sideways) {
      document.documentElement.removeAttribute('data-phone-turn');
    } else {
      const angle = ((Number(screenAngle ?? 90) % 360) + 360) % 360;
      document.documentElement.dataset.phoneTurn = angle === 270 ? 'left' : 'right';
    }
  };
  window.addEventListener('orientationchange', update);
  window.addEventListener('resize', update);
  window.addEventListener('pageshow', update);
  screen.orientation?.addEventListener?.('change', update);
  update();
})();
