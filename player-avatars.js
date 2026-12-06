/* Original, fixed character artwork. Only known keys are rendered. */
const avatarCategories=Object.freeze({heroes:'Äventyrare',animals:'Djur',magic:'Magi',sci:'Sci-fi'});
const playerAvatars=Object.freeze({
  explorer:['Upptäckaren','heroes','#f1e0bb','#ab702d'],
  knight:['Riddaren','heroes','#dce9f5','#496b98'],
  scout:['Skogsvakten','heroes','#e0edd2','#507041'],
  captain:['Kaptenen','heroes','#cdebe7','#277a75'],
  ninja:['Ninjan','heroes','#e6e3f7','#5c497c'],
  rider:['Piloten','heroes','#f5e1d3','#a5523b'],
  fox:['Räven','animals','#ffead6','#db722e'],
  owl:['Ugglan','animals','#eadff4','#7e5a96'],
  cat:['Katten','animals','#fce0e7','#b55e7c'],
  panda:['Pandan','animals','#dff0ed','#4a686c'],
  frog:['Grodan','animals','#e6f0cf','#597d35'],
  wolf:['Vargen','animals','#dce8f4','#57738d'],
  dragon:['Draken','magic','#dbefda','#3b845f'],
  ghost:['Spöket','magic','#e8e4fa','#7e6ac0'],
  wizard:['Trollkarlen','magic','#e4e6fa','#5b55a5'],
  fairy:['Fen','magic','#f8e1ee','#ac5897'],
  golem:['Golemen','magic','#eeeadc','#8c784d'],
  slime:['Gelémonstret','magic','#ddf1e5','#32987a'],
  astronaut:['Astronauten','sci','#e5ebf7','#546aaf'],
  robot:['Roboten','sci','#d9ebf6','#3c7b9d'],
  alien:['Utomjordingen','sci','#e4f0d7','#669746'],
  drone:['Drönaren','sci','#f6e4d8','#a45a41'],
  cyber:['Cyberhjälten','sci','#e6dff6','#7053a8'],
  comet:['Kometen','sci','#ffead1','#d17735']
});
const avatarCircle=(cx,cy,r,fill)=>`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
const avatarEllipse=(cx,cy,rx,ry,fill)=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
const avatarRect=(x,y,w,h,r,fill)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const avatarPath=(d,fill)=>`<path d="${d}" fill="${fill}"/>`;
const avatarLine=(d,stroke='#293247',w=1.6)=>`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const avatarInk='#293247', avatarWhite='#fff6df', avatarDark='#3b455d';
function avatarEyes(y=26,ink=avatarInk){
  return [18.8,29.2].map(x=>avatarEllipse(x,y,1.95,2.55,ink)+
    (ink===avatarInk?avatarCircle(x-.48,y-.85,.62,'#fffdf5'):'')).join('');
}
function avatarSmile(y=30,ink=avatarInk){return avatarLine(`M21.5 ${y}q2.5 2.4 5 0`,ink,1.4);}
function avatarSpark(x,y,fill='#fff5c3'){return avatarPath(`M${x} ${y-4}l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2Z`,fill);}
function heroFace(coat,skin='#eeb48a',hair='#563d37'){
  return avatarPath('M8 45c1-8 7-11 16-11s15 3 16 11Z',coat)+avatarCircle(12,26,3.8,skin)+avatarCircle(36,26,3.8,skin)+
    avatarRect(13,13,22,25,10,skin)+avatarPath('M13 24V19c0-7 4-11 11-11 8 0 12 5 12 12v4l-4-5c-5 1-9 0-13-3l-6 8Z',hair)+
    '<path d="M14 24v4q0 8 10 10-7-4-7-10v-6Z" fill="#752f35" opacity=".14"/>'+
    avatarEyes(25)+avatarSmile(30)+avatarEllipse(16,30,1.8,1,'#e28d78')+avatarEllipse(32,30,1.8,1,'#e28d78');
}
function furryFace(fur,inner,ears='point'){
  const shape=ears==='round' ? avatarCircle(12,15,7,fur)+avatarCircle(36,15,7,fur)+avatarCircle(12,15,3.4,inner)+avatarCircle(36,15,3.4,inner)
    : avatarPath('M8 22 8 9q0-2 2-1l11 9m6 0L38 8q2-1 2 1v13Z',fur)+avatarPath('m12 13 7 6-7 1m24-7-7 6 7 1Z',inner);
  return shape+avatarEllipse(24,28,16,13,fur)+
    '<path d="M8 28c0-8 9-13 18-13-9 2-15 9-15 17 0 2 0 4 2 6-3-2-5-6-5-10Z" fill="#fffdf5" opacity=".19"/>';
}
function muzzle(fill=avatarWhite){return avatarPath('M9 29q8-2 15 3 7-5 15-3-3 10-15 12Q12 39 9 29Z',fill)+avatarCircle(24,32,1.75,avatarInk)+avatarSmile(35);}
function botFace(body,shade,glow){
  return avatarRect(7,20,6,12,2,shade)+avatarRect(35,20,6,12,2,shade)+avatarRect(11,14,26,25,8,body)+
    avatarRect(14,20,20,12,4,avatarDark)+avatarEyes(26,glow)+avatarLine('M20 35h8',shade,1.7);
}
function drawPlayerAvatar(key){
  switch(key){
    case 'explorer':return heroFace('#8c684e')+
      avatarPath('M8 19q5 1 7-5l2-7h14l3 7 6 5-7 3H14Z','#b97c41')+
      avatarPath('M9 19q15 3 30 0l-4 3H14Z','#754c33')+
      avatarLine('M17 11h12','#ebba72',2.4)+avatarPath('M33 35q4-1 6 5l1 5h-7Z','#719187');
    case 'knight':return avatarPath('M7 43v-7l10-6h14l10 6v7Z','#695caa')+
      avatarPath('M11 28v-9a13 13 0 0 1 26 0v9l-5 10H16Z','#7f99c2')+
      avatarPath('M11 22h26l-3 9-10 4-10-4Z','#344962')+
      avatarPath('M24 7V3h9l-2 5Z','#e47874')+
      avatarLine('M15 16q3-5 8-5','#d7ecf9',2.35)+avatarEyes(26,'#e1f4ff')+
      avatarPath('m24 37 4 3-4 4-4-4Z','#f3d37e');
    case 'scout':return heroFace('#628344','#a96b50','#47352c')+
      avatarPath('M9 25v-8Q9 8 24 4q15 4 15 13v8l-9-8H18Z','#6e985b')+
      avatarPath('M28 11q6-8 13-7-1 8-10 10Z','#acd389')+
      avatarPath('m14 37 10 4 10-4-4 8H18Z','#344e4c')+avatarCircle(24,41,2.4,'#e5bf74');
    case 'captain':return heroFace('#3f8e90','#c9896d','#462b3b')+
      avatarPath('M6 17 10 8l7 4h14l7-4 4 9-9 5H15Z','#28616d')+
      avatarPath('M11 11l8 3h10l8-3-3 5H14Z','#70a39d')+avatarSpark(24,15,'#f9d684')+
      avatarCircle(34,30,3.8,'#e5b55d')+avatarCircle(34,29,2.35,'#c9896d');
    case 'ninja':return avatarPath('M9 45q0-8 8-11h14q9 3 9 11Z','#67578f')+
      avatarEllipse(24,23,15,17,'#51446c')+avatarRect(12,21,24,8,4,'#db9d7e')+avatarEyes(25)+
      avatarPath('M9 16q13 3 30-1l1 5q-17 4-31 0Z','#d1707a')+
      avatarPath('m37 16 8-4-2 6 3 3-9 1Z','#d1707a')+
      avatarPath('M12 37q12 4 25-2l-3 10H14Z','#3c3657');
    case 'rider':return heroFace('#a7533e','#f4c49b','#815745')+
      avatarPath('M10 26v-9a14 14 0 0 1 28 0v9h-5v-8H15v8Z','#ae6448')+
      avatarPath('M10 18q3-5 14-5t14 5v5H10Z','#704656')+
      avatarCircle(17.5,19,4.2,'#bde6f1')+avatarCircle(30.5,19,4.2,'#bde6f1')+
      avatarLine('m16 18 2-1m11 1 2-1','#f4fbff',1.45)+avatarPath('M14 37q10 3 19 0l-2 5-13 3Z','#ecc282');
    case 'fox':return furryFace('#e98142','#a84e3f')+muzzle()+avatarEyes(25)+avatarPath('M18 18q6-5 12 0l-6-1Z','#fabe71')+
      avatarPath('m12 35 6 3-2 4-4-2Z','#986043')+avatarPath('M14 39q10 6 21-2l-1 5q-10 5-18 1Z','#52816e')+avatarPath('m31 41-1 5-4-1 1-3Z','#386250');
    case 'owl':return furryFace('#8166a0','#baa0d4')+avatarCircle(17.5,26,7.3,'#e2cbeb')+avatarCircle(30.5,26,7.3,'#e2cbeb')+avatarEyes(26)+avatarPath('m20 31 4 5 4-5Z','#f2bd66')+avatarLine('m11 20 7-1m12 0 7 1','#574573',1.8)+avatarPath('M19 39h10l-2 5h-6Z','#ceaa73');
    case 'cat':return furryFace('#d889a3','#f8becb')+avatarEyes(26)+avatarSmile(32)+avatarCircle(24,30,1.65,'#94475e')+avatarPath('m27 15-2 5 5-2 2-4Z','#a85a79')+avatarCircle(24,41,2.4,'#e9b86c')+avatarLine('M7 29l6 1m-6 3h7m27-4-6 1m6 3h-7','#94475e',1.25);
    case 'panda':return avatarCircle(12,15,6.3,avatarDark)+avatarCircle(36,15,6.3,avatarDark)+avatarEllipse(24,28,16,13,'#fff8e9')+avatarEllipse(18,26,4.4,5.3,avatarDark)+avatarEllipse(30,26,4.4,5.3,avatarDark)+avatarEyes(26,'#fff8e9')+avatarCircle(24,32,1.65,avatarInk)+avatarSmile(35);
    case 'frog':return avatarCircle(14,18,7,'#8ebd65')+avatarCircle(34,18,7,'#8ebd65')+avatarEllipse(24,28,17,12,'#8ebd65')+avatarCircle(14,17,3.7,avatarWhite)+avatarCircle(34,17,3.7,avatarWhite)+avatarCircle(14,17,1.6,avatarInk)+avatarCircle(34,17,1.6,avatarInk)+avatarLine('M15 29q9 7 18 0','#477749',1.8)+avatarEllipse(11,28,2.6,1.5,'#e4ad85')+avatarEllipse(37,28,2.6,1.5,'#e4ad85');
    case 'wolf':return avatarPath('M8 24 7 9l12 9h10L41 9l-1 15 4 5-6 2 2 5-9 4-7 4-7-4-9-4 2-5-6-2Z','#7288a7')+
      avatarPath('m10 13 7 6-7 2m28-8-7 6 7 2Z','#a0b7ce')+
      avatarPath('M9 28q8-2 15 4 7-6 15-4l-4 7-11 7-11-7Z','#e1e9f4')+
      avatarEyes(25)+avatarCircle(24,33,1.65,avatarInk)+avatarSmile(36)+avatarLine('m16 21 5 1m11-1-5 1','#526b8b',1.75);
    case 'dragon':return avatarPath('m11 20-5-8 9 1 4-7 5 6 5-6 4 7 9-1-5 8Z','#557d67')+avatarEllipse(24,28,16,13,'#67ac7d')+avatarEllipse(24,34,11,7,'#b4d291')+avatarEyes(24)+avatarCircle(20,32,1.05,'#568063')+avatarCircle(28,32,1.05,'#568063')+avatarSmile(35);
    case 'ghost':return avatarPath('M10 35V22a14 14 0 1 1 28 0v15q-3 5-7 0-4 5-8 0-4 5-8 0-4 4-5-2Z','#bcb0eb')+avatarPath('M10 30V22a14 14 0 0 1 17-13q-13 3-13 15v7Z','#e3daf9')+avatarEyes(24,'#56477f')+avatarCircle(24,30,1.75,'#56477f')+avatarSpark(38,13)+avatarPath('m28 37 2 5 4 2-5 1-4-3 1-5Z','#a48bcd');
    case 'wizard':return heroFace('#7768b1','#e9b08d','#777287')+avatarPath('M12 19 24 6l10-4-5 8 7 9Z','#7164b7')+avatarEllipse(24,19,17,3.2,'#554890')+avatarSpark(25,13,'#f8d888')+avatarPath('M14 30q10 9 20 0-1 9-10 14-9-5-10-14Z','#f1e5f3')+avatarSmile(35);
    case 'fairy':return avatarPath('M12 25Q0 22 6 12q8 0 10 11m20 2q12-3 6-13-8 0-10 11M13 30Q3 28 7 38q6 1 10-6m18-2q10-2 6 8-6 1-10-6Z','#ba9bd4')+heroFace('#bc7cab','#bf805c','#5d465f')+avatarSpark(14,16,'#ffe297')+avatarSpark(34,15,'#fff1c8');
    case 'golem':return avatarPath('m8 20 6-10 17-3 10 10-1 16-9 8-17-2-6-7Z','#a38d6e')+avatarPath('m9 20 7-9 15-2 6 6-14 3-3 13-9 2Z','#c6ac83')+avatarEyes(25,'#4e533d')+avatarLine('M20 33h8','#6a624d')+avatarPath('m19 12 5-7 3 5 7-1-4 5Z','#769656');
    case 'slime':return avatarPath('M7 30c0-9 6-10 10-16 7-11 18-2 20 7 6 3 7 10 3 15-4 4-27 4-31 0q-2-2-2-6Z','#74bf95')+avatarPath('M11 25q3-2 9-11 5-5 10 1-7-2-11 6-3 4-8 4Z','#b0e1aa')+avatarEyes(28)+avatarSmile(33);
    case 'astronaut':return avatarRect(9,31,30,12,5,'#8293c1')+avatarCircle(24,23,18,'#eff0f8')+avatarRect(11,15,26,18,8,'#5b6b9c')+avatarEyes(24,'#fef4bd')+avatarLine('M15 20q4-3 8-3','#aebbe2',2)+avatarRect(20,38,8,3,1.5,'#e5bf74');
    case 'robot':return avatarLine('M24 15V8','#416c8a',2)+avatarCircle(24,7,2.8,'#f8c369')+botFace('#8cb2c9','#567b9b','#d3ffed')+avatarPath('m14 15 13-1 3 3H14Z','#b9dbe1')+avatarCircle(33,34,1.7,'#f8c369');
    case 'alien':return avatarPath('M9 18C10 6 35 6 39 18c4 11-8 22-15 24-7-2-19-13-15-24Z','#9fc868')+avatarEllipse(18,25,4,5.3,avatarDark)+avatarEllipse(30,25,4,5.3,avatarDark)+avatarCircle(17,23,1.15,'#f1fee3')+avatarCircle(29,23,1.15,'#f1fee3')+avatarSmile(34);
    case 'drone':return avatarPath('M3 19h12v5H3zm30 0h12v5H33Z','#a36a62')+avatarRect(3,14,12,4,2,'#e8a77c')+avatarRect(33,14,12,4,2,'#e8a77c')+avatarPath('M7 26q2-10 17-10t17 10v5H7Z','#d08a6b')+avatarEllipse(24,28,15,8,'#a66664')+avatarCircle(24,27,6.2,'#5b4b73')+avatarCircle(24,27,3.5,'#c8dcfb');
    case 'cyber':return avatarPath('M7 25 12 13 24 6l12 7 5 12-6 13-11 5-11-5Z','#876ebc')+avatarPath('m9 23 8-5h14l8 5-5 10H14Z','#4a426d')+avatarLine('m15 26 6 2m12-2-6 2','#c9faf0',2)+avatarPath('m20 11 4-2 4 2-4 4Z','#edd081');
    case 'comet':return avatarPath('M6 7q7 2 13 5l8-6-1 10 12 1-5 8c5 8-1 15-10 15-9 0-14-6-13-13L5 22l8-3Z','#e79551')+avatarCircle(24,27,10,'#ffc779')+avatarEyes(26)+avatarSmile(31)+avatarSpark(37,11,'#e7a652');
    default:return '';
  }
}
function normalizePlayerAvatar(key){return Object.hasOwn(playerAvatars,key)?key:'explorer';}
function avatarPortraitBackdrop(category,accent){
  const motifs={
    heroes:avatarLine('M4 30 12 18l7 6m14-5 5 4 6 8',accent,1.6)+avatarCircle(37,13,3,accent),
    animals:avatarPath('M2 32q-1-8 8-11-1 8-8 11m44-11q2 8-5 11-2-8 5-11Z',accent),
    magic:avatarSpark(8,15,accent)+avatarSpark(40,12,accent)+avatarCircle(41,32,1.5,accent),
    sci:avatarLine('M3 19h4m-2-2v4m35 9h5m-2.5-2.5v5',accent,1.5)+avatarCircle(38,10,2,accent)
  };
  return `<g opacity=".23">${motifs[category]}</g>`;
}
function playerAvatar(key){
  const choice=normalizePlayerAvatar(key);
  const [,category,background,accent]=playerAvatars[choice];
  return `<span class="player-avatar-glyph" data-player-avatar="${choice}" aria-hidden="true">
   <svg viewBox="0 0 48 48" focusable="false">
    <rect x="1" y="1" width="46" height="46" rx="14" fill="${background}"/>
    <rect x="1.5" y="1.5" width="45" height="45" rx="13.5" fill="none" stroke="${accent}" opacity=".22"/>
    <circle cx="24" cy="21" r="16" fill="#fff" opacity=".29"/>
    ${avatarPortraitBackdrop(category,accent)}
    <ellipse cx="24" cy="41" rx="12" ry="3" fill="${accent}" opacity=".23"/>
    <g class="player-avatar-character">${drawPlayerAvatar(choice)}</g>
   </svg>
  </span>`;
}
window.playerAvatar=playerAvatar;
