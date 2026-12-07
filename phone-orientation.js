(() => {
  const smallestPhoneEdge = 600;
  const touchInput = matchMedia('(any-pointer: coarse)');
  const landscapeViewport = matchMedia('(orientation: landscape)');
  const update = () => {
    const phone = touchInput.matches && Math.min(screen.width, screen.height) <= smallestPhoneEdge;
    // Prefer screen orientation, so a mobile keyboard cannot trigger the hint.
    const screenType = screen.orientation?.type;
    const landscape = typeof window.orientation === 'number'
      ? Math.abs(window.orientation % 180) === 90
      : screenType ? screenType.startsWith('landscape') : landscapeViewport.matches;
    document.documentElement.classList.toggle('phone-in-landscape', phone && landscape && landscapeViewport.matches);
  };
  window.addEventListener('orientationchange', update);
  window.addEventListener('resize', update);
  window.addEventListener('pageshow', update);
  screen.orientation?.addEventListener?.('change', update);
  update();
})();
