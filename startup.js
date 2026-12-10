(() => {
  const screen = document.getElementById('startup-screen');
  const label = screen.querySelector('[data-startup-status]');
  const retry = screen.querySelector('[data-startup-retry]');
  const slowTimer = window.setTimeout(() => {
    if (screen.hidden) return;
    label.textContent = 'Det tar lite längre tid än vanligt.';
    retry.hidden = false;
  }, 10000);
  retry.addEventListener('click', () => window.location.reload());
  window.familyStartup = {
    hide() {
      window.clearTimeout(slowTimer);
      screen.hidden = true;
    },
    fail(message = 'Kunde inte öppna äventyret. Kontrollera anslutningen.') {
      if (screen.hidden) return;
      window.clearTimeout(slowTimer);
      screen.dataset.failed = '';
      label.textContent = message;
      retry.hidden = false;
    },
  };
})();
