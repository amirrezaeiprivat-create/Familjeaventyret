(() => {
  const {dayNumber,atDay,monthDay} = window.familyCalendar;
  const themes = {
    spring: { key: 'spring', name: 'Vårsagan', icon: 'flower', label: 'VÅRENS SAGA', hue: '#f4cf5e' },
    summer: { key: 'summer', name: 'Sommarsagan', icon: 'sun', label: 'SOMMARENS SAGA', hue: '#69bde9' },
    autumn: { key: 'autumn', name: 'Höstsagan', icon: 'leaf', label: 'HÖSTENS SAGA', hue: '#9a6741' },
    winter: { key: 'winter', name: 'Vintersagan', icon: 'snow', label: 'VINTERNS SAGA', hue: '#6687a0' },
    christmas: { key: 'christmas', name: 'Juläventyret', icon: 'tree', label: 'JULÄVENTYRET', hue: '#a83639' }
  };
  // Use the same Stockholm day as chores, including after an overnight tab resume.
  function seasonToday() {
    const today = dayNumber();
    const date = atDay(today);
    const month = date.getUTCMonth();
    const day = date.getUTCDate();
    const year = date.getUTCFullYear();
    const christmas = month === 11 && day >= 18 && day <= 26;
    const quarter = Math.floor((month + 1) / 3);
    const active = christmas ? themes.christmas :
      [themes.winter, themes.spring, themes.summer, themes.autumn, themes.winter][quarter];
    const end = christmas ? monthDay(year,11,27) : monthDay(year,quarter * 3 + 2);
    return {active, date, remaining:end - today};
  }
  Object.defineProperty(window,'activeSeason',{get:()=>seasonToday().active});
  window.applySeasonLabels = () => {
    const {active,date,remaining} = seasonToday();
    document.documentElement.dataset.season = active.key;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = active.hue;
    const miniTitle = document.getElementById('season-mini-title');
    const miniIcon = document.getElementById('season-mini-icon');
    const days = document.getElementById('season-days-left');
    const heroDays = document.getElementById('hero-days-left');
    const hero = document.getElementById('hero-season-label');
    const dateLabel = document.getElementById('current-date');
    if (miniTitle) miniTitle.textContent = active.name;
    if (miniIcon) miniIcon.innerHTML = uiIcon(active.icon);
    const miniArrow = document.querySelector('.season-mini-arrow');
    if (miniArrow) miniArrow.innerHTML = uiIcon('arrow');
    if (days) days.textContent = `${remaining} ${remaining===1?'dag':'dagar'} kvar`;
    if (heroDays) heroDays.textContent = remaining;
    if (hero) hero.innerHTML = `${uiIcon(active.icon)} ${active.label}`;
    if (dateLabel) dateLabel.textContent = new Intl.DateTimeFormat('sv-SE', { timeZone:'UTC', weekday:'long', day:'numeric', month:'long' }).format(date);
  };
})();
