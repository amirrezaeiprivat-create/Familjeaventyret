/* Small interface symbols. The approved mobile nav, header and quest
   controls keep their existing artwork; avatars and creature art are separate. */
const uiIconShapes = Object.freeze({
  'xp-bolt': '<path d="M13.7 2.7 5.2 13h5.3l-1 8.3 9.3-11h-5.7l.6-7.6Z" fill="currentColor" stroke-width="1.4"/>',
  'reward-coin': '<circle cx="12" cy="12" r="9" fill="#e9b65b" fill-opacity=".35"/><circle cx="12" cy="12" r="6.3" stroke-width="1.2"/><path d="m12 8.9 2.5 3.1-2.5 3.1-2.5-3.1Z" fill="currentColor" stroke="none"/>',
  sparkle: '<path d="M12 2.8c.65 5.55 3.65 8.55 9.2 9.2-5.55.65-8.55 3.65-9.2 9.2C11.35 15.65 8.35 12.65 2.8 12c5.55-.65 8.55-3.65 9.2-9.2Z"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  search: '<circle cx="10.6" cy="10.6" r="5.6"/><path d="m15 15 4.3 4.3"/>',
  chest: '<path d="M4.5 11V8.5a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v2.5m-15 0h15v6.2a1.8 1.8 0 0 1-1.8 1.8H6.3a1.8 1.8 0 0 1-1.8-1.8V11Z"/><path d="M10 10v3.5h4V10"/>',
  basket: '<path d="m3.7 10 2.1 8.4A2 2 0 0 0 7.7 20h8.6a2 2 0 0 0 1.9-1.6l2.1-8.4M2.8 10h18.4M7.1 10l3-6m6.8 6-3-6M9 13.5v3m6-3v3"/>',
  sprout: '<path d="M12 20v-6m0 1c-5.4 0-7.5-2.7-7.5-6 4.7 0 7.5 2.3 7.5 6Zm0-2c0-4.9 3.4-7.5 7.5-7.5 0 4.7-2.4 7.5-7.5 7.5ZM8.5 20h7"/>',
  flame: '<path d="M12.5 3c.4 3.3-2.8 4.8-3 7.1-1-.3-1.6-1-2-2.1a7.1 7.1 0 0 0-2 5 6.5 6.5 0 0 0 13 0c0-3.4-2.3-6.7-6-10Z"/><path d="M12 19.5a2.1 2.1 0 0 0 2.1-2.1c0-1-.7-2.1-2.1-3.2-1.4 1.1-2.1 2.2-2.1 3.2 0 1.2.9 2.1 2.1 2.1Z"/>',
  paw: '<path d="M12 11.6c-2.7 0-6 3.5-6 6 0 1.5 1 2.4 2.6 2.4 1.2 0 2-.8 3.4-.8s2.2.8 3.4.8c1.6 0 2.6-.9 2.6-2.4 0-2.5-3.3-6-6-6Z"/><ellipse cx="9.3" cy="6.8" rx="1.6" ry="2.1"/><ellipse cx="14.7" cy="6.8" rx="1.6" ry="2.1"/><ellipse cx="4.8" cy="10" rx="1.4" ry="1.9" transform="rotate(-26 4.8 10)"/><ellipse cx="19.2" cy="10" rx="1.4" ry="1.9" transform="rotate(26 19.2 10)"/>',
  star: '<path d="m12 3 2.65 5.65 6.2.8-4.55 4.3 1.2 6.15-5.5-3-5.5 3 1.2-6.15-4.55-4.3 6.2-.8Z"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.3 19v-1.2a4.8 4.8 0 0 1 4.8-4.8h1.8a4.8 4.8 0 0 1 4.8 4.8V19m1.1-13.6a2.9 2.9 0 0 1 0 5.5m.9 2.5a4.3 4.3 0 0 1 4 4.3V19"/>',
  trophy: '<path d="M8 4.5h8v6.8a4 4 0 0 1-8 0V4.5Zm0 2H4v2.2a3.7 3.7 0 0 0 4 3.8m8-6h4v2.2a3.7 3.7 0 0 1-4 3.8M12 15.3v4.2m-4 0h8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2m0 15v2M2.5 12h2m15 0h2M5.3 5.3l1.5 1.5m10.4 10.4 1.5 1.5m0-13.4-1.5 1.5M6.8 17.2l-1.5 1.5"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8 4v3m8-3v3m-7 7h1m4 0h1m-6 3h1m4 0h1"/>',
  medal: '<circle cx="12" cy="14.5" r="5.5"/><path d="M9 9.8 6 4h4l2 5m3 .8L18 4h-4l-2 5m-1.4 5.7 1 1 1.9-2"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="10" rx="2.4"/><path d="M8.2 10.5V8a3.8 3.8 0 1 1 7.6 0v2.5m-3.8 4v2.1"/>',
  curse: '<path d="M5 11.7a7 7 0 0 1 14 0c0 3-1.6 5-4 5.8V20H9v-2.5c-2.4-.8-4-2.8-4-5.8Zm4.7 0h.1m4.4 0h.1M12 20v-2.2"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5v5l3 2"/>',
  refresh: '<path d="M19.5 11a7.6 7.6 0 1 0-1.8 6.2m1.8-10v4h-4"/>',
  check: '<path d="m5 12.3 4.3 4.3L19 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrow: '<path d="M5 19 19 5m-9 0h9v9"/>',
  flower: '<path d="M12 13v7m0-7C6.5 13 5 9.7 6.4 6l3.3 1.6L12 4l2.3 3.6L17.6 6c1.4 3.7-.1 7-5.6 7Zm0 5c-1.6-2-3.4-2.7-5.9-2.4m5.9 2.4c1.6-2 3.4-2.7 5.9-2.4"/>',
  leaf: '<path d="M19.5 4.5C10 3.8 5 7.3 5 13c0 3.2 2.2 5.4 5.4 5.4 6 0 9.6-5.4 9.1-13.9ZM4 20l10-10"/>',
  snow: '<path d="M12 3v18m-2.4-2.5L12 16l2.4 2.5M9.6 5.5 12 8l2.4-2.5M4.2 7.5l15.6 9m-3.6.7.9-3.3 3.3-.9M3.6 11l3.3-.9.9-3.3m-3.6 9.7 15.6-9m-3.6-.7.9 3.3 3.3.9m-16.8 2 3.3.9.9 3.3"/>',
  tree: '<path d="m12 3 4.2 5H14l4.3 5h-2.7l4 4.2H4.4l4-4.2H5.7L10 8H7.8L12 3ZM12 17.2V21"/>',
  dish: '<circle cx="11" cy="12" r="7"/><path d="M7.5 12a3.5 3.5 0 0 1 3.5-3.5m8-2.5v6.5l1 .7V19"/>',
  recycle: '<path d="M8.1 7.1 10 4a2.3 2.3 0 0 1 4 0l2.5 4.3m-3.4-.9 3.4.9.9-3.4m.3 6.7 2 3.3a2.5 2.5 0 0 1-2.2 3.7H13m2.5-2.5L13 18.6l2.5 2.4M8.7 18.6H6.5a2.5 2.5 0 0 1-2.1-3.8l2.5-4.2m-3.4.9 3.4-.9.9 3.4"/>',
  bed: '<path d="M3.5 20V7m17 13v-6a2 2 0 0 0-2-2H3.5m0 5.5h17M6 12V9.5h4.5A2.5 2.5 0 0 1 13 12"/>',
  carrot: '<path d="M15.5 8.4c-2.2-2.2-4.5-2.1-6 .1C7.2 11.8 4.3 19.4 4 20c.7-.3 8.2-3.2 11.5-5.5 2.2-1.5 2.1-3.8 0-6.1Zm.2-.3L17 4m.4 5 3.2-2.4M9 11l2 1.8"/>'
});
function uiIcon(name) {
  const shape = Object.hasOwn(uiIconShapes, name) ? uiIconShapes[name] : uiIconShapes.sparkle;
  const key = Object.hasOwn(uiIconShapes, name) ? name : 'sparkle';
  return `<svg class="ui-icon" data-icon="${key}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shape}</svg>`;
}
for (const slot of document.querySelectorAll('[data-ui-nav]')) {
  const target = Array.from(document.querySelectorAll('.mobile-nav [data-view]'))
    .find(button => button.dataset.view === slot.dataset.uiNav);
  const icon = target?.querySelector('svg');
  if (icon) slot.replaceChildren(icon.cloneNode(true));
}
