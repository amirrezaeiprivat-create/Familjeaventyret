/* Projektets egna, skalbara 3D-inspirerade spelillustrationer. */
const petPalette={fox:['#ffd68e','#f28a48','#fff3dc'],frog:['#c9f58e','#67c65d','#f4ffd9'],owl:['#e1c9ff','#9872ca','#fff5db'],octopus:['#ffb5c5','#e66d91','#fff0f5']};
function mascot(kind='fox',size=108,customPalette=null){
  const aliases={mouse:'fox',bird:'owl',turtle:'frog',boar:'fox',squirrel:'fox',ghost:'octopus',cloud:'octopus',butterfly:'owl',plant:'frog',crab:'frog',armadillo:'frog',raccoon:'fox',bee:'owl',wolf:'fox',otter:'frog',moth:'owl',unicorn:'owl',stone:'frog',seal:'octopus',snake:'frog',deer:'fox',lion:'fox',dragon:'fox',phoenix:'owl',golem:'frog',cosmic:'octopus',goblin:'fox',thorn:'frog'};
  const species=kind;
  kind=aliases[kind]||kind;
  const [light,base,cream]=customPalette||petPalette[kind]||petPalette.fox;
  const uid=`pet-${Math.random().toString(36).slice(2,9)}`;
  const ears=species==='mouse'?`
    <g fill="url(#${uid}-coat)" stroke="${base}" stroke-width="2">
      <circle cx="42" cy="49" r="24"/><circle cx="112" cy="49" r="24"/>
    </g><g fill="#ffa8aa"><circle cx="42" cy="49" r="15"/><circle cx="112" cy="49" r="15"/></g>`
    :species==='dragon'?`
    <path d="M47 87Q41 58 8 61Q23 70 15 95Q30 84 44 108M107 87Q113 58 146 61Q131 70 139 95Q124 84 110 108" fill="${light}" stroke="#ad3933" stroke-width="3"/>
    <path d="M44 62Q30 42 39 15Q48 37 67 43L77 22L87 43Q106 37 115 15Q124 42 110 62Z" fill="#ffcc58" stroke="#dc7d28" stroke-width="3"/>`
    :kind==='fox'?`<path d="m42 67 4-39q1-10 9-2l19 23m17 18 22-39q6-10 11 0l2 39" fill="url(#${uid}-coat)" stroke="#b85c36" stroke-width="3"/><path d="m49 43 14 12-14 5zm55 1L91 59l14 1z" fill="${cream}"/>`:kind==='owl'?`<path d="m43 65 1-30q0-12 10-5l19 17m17 18-1-30q0-12-10-5L60 47" fill="url(#${uid}-coat)" stroke="${base}" stroke-width="3"/>`:kind==='frog'?`<ellipse cx="51" cy="53" rx="16" ry="19" fill="url(#${uid}-coat)"/><ellipse cx="101" cy="53" rx="16" ry="19" fill="url(#${uid}-coat)"/>`:'';
  const body=kind==='owl'?`<ellipse cx="77" cy="83" rx="39" ry="38" fill="url(#${uid}-coat)"/><ellipse cx="77" cy="91" rx="25" ry="25" fill="${cream}"/>`:kind==='frog'?`<ellipse cx="76" cy="91" rx="39" ry="32" fill="url(#${uid}-coat)"/><ellipse cx="76" cy="99" rx="20" ry="12" fill="${cream}"/>`:kind==='octopus'?`<path d="M43 83c0-24 14-39 33-39s33 15 33 39c0 20-14 30-33 30S43 103 43 83" fill="url(#${uid}-coat)"/>`:`<path d="M39 83c0-26 16-41 38-41s38 15 38 41c0 21-14 33-38 33S39 104 39 83" fill="url(#${uid}-coat)"/><path d="M51 91q26 20 52 0-3 20-26 21T51 91" fill="${cream}"/>`;
  const tentacles=kind==='octopus'?`<path d="M49 104q-18 7-14 22t18 4m11-18q-8 19 3 27t17-7m10-22q7 20 19 17t6-16m-43-6q-16 15-8 26" fill="none" stroke="url(#${uid}-coat)" stroke-width="12" stroke-linecap="round"/>`:'';
  return `<svg class="mascot-svg" viewBox="0 0 154 154" width="${size}" height="${size}" aria-hidden="true"><defs><linearGradient id="${uid}-coat" x1=".12" y1="0" x2=".82" y2="1"><stop stop-color="${cream}"/><stop offset=".38" stop-color="${light}"/><stop offset="1" stop-color="${base}"/></linearGradient><radialGradient id="${uid}-gloss"><stop stop-color="white" stop-opacity=".78"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient><filter id="${uid}-shadow" x="-40%" y="-35%" width="180%" height="190%"><feDropShadow dx="0" dy="7" stdDeviation="5" flood-color="#364b37" flood-opacity=".24"/></filter></defs><ellipse cx="77" cy="140" rx="40" ry="6" fill="#374937" opacity=".13"/>${tentacles}<g filter="url(#${uid}-shadow)">${ears}${body}<ellipse cx="62" cy="80" rx="5" ry="7" fill="#29352e"/><ellipse cx="91" cy="80" rx="5" ry="7" fill="#29352e"/><circle cx="63.5" cy="78" r="1.8" fill="white"/><circle cx="92.5" cy="78" r="1.8" fill="white"/><ellipse cx="77" cy="91" rx="4" ry="3" fill="#d97872"/><ellipse cx="55" cy="94" rx="9" ry="5" fill="#ff7990" opacity=".25"/><ellipse cx="99" cy="94" rx="9" ry="5" fill="#ff7990" opacity=".25"/><ellipse cx="60" cy="63" rx="17" ry="11" fill="url(#${uid}-gloss)"/></g><path d="m124 33 4 8 8 3-8 4-4 8-4-8-8-4 8-3z" fill="#ffdb67" stroke="#fff2b0" stroke-width="2"/></svg>`;
}
function chestIllustration(kind,size=44){
  const colors=kind==='Träkista'?['#f2bd6c','#9f542f','#ffe2a1']:kind==='Silverkista'?['#e8f2ff','#8298b2','#fff']:kind==='Diamantkista'?['#a6e9ed','#397b98','#efffff']:['#ffe77d','#bf7b25','#fff3b3'];
  const [top,side,shine]=colors;
  return `<svg class="chest-svg" width="${size}" height="${Math.round(size*.82)}" viewBox="0 0 100 82" aria-hidden="true"><defs><linearGradient id="box-${kind}" x1=".15" y1="0" x2=".86" y2="1"><stop stop-color="${shine}"/><stop offset=".4" stop-color="${top}"/><stop offset="1" stop-color="${side}"/></linearGradient><filter id="box-shadow-${kind}" x="-25%" y="-30%" width="150%" height="175%"><feDropShadow dx="0" dy="5" stdDeviation="3" flood-color="#543819" flood-opacity=".25"/></filter></defs><g filter="url(#box-shadow-${kind})"><path d="M18 39Q20 13 50 13t32 26v8H18z" fill="url(#box-${kind})" stroke="${side}" stroke-width="3"/><path d="M18 38q32 10 64 0v10q-32 9-64 0z" fill="${side}" opacity=".67"/><path d="M14 46h72v26H14z" rx="5" fill="url(#box-${kind})" stroke="${side}" stroke-width="3"/><path d="M22 50v18m56-18v18M14 54h72" stroke="${shine}" stroke-width="3" opacity=".8"/><path d="M45 45h10v27H45z" fill="${side}"/><rect x="46" y="53" width="8" height="10" rx="2" fill="${shine}" stroke="${side}" stroke-width="2"/><circle cx="50" cy="57" r="1.5" fill="${side}"/></g></svg>`;
}
function choreIcon(kind,title=''){
  if(kind==='dish'){
    if(/vattna|blomm|växt/i.test(title))return uiIcon('flower');
    if(/sopor|återvinn|pantflask/i.test(title))return uiIcon('recycle');
    if(/bädda|säng/i.test(title))return uiIcon('bed');
    if(/laga mat|grönsak/i.test(title))return uiIcon('carrot');
  }
  return uiIcon(['dish','flower','recycle','bed','carrot'].includes(kind)?kind:'dish');
}
