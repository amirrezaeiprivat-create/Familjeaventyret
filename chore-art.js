const ChoreArt = (() => {
const data=[
  ["Matlagning","M4 10H20V17Q20 21 16 21H8Q4 21 4 17Z","M2 12H4M20 12H22M3 8H21M10 6Q12 2 14 6"],
  ["Tvätt","M8 3L2 7 5 12 7 11V21H17V11L19 12 22 7 16 3Q12 9 8 3Z","M12 11H15V14Q12 16 12 13Z"],
  ["Disk","M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3Z","M3 8H21M7 5.5H9M7 12A5 5 0 0 0 17 12Z"],
  ["Bädda","M2 12H22V18H2ZM4 12V6Q4 4 6 4H18Q20 4 20 6V12","M4 18V20M20 18V20M7 12V9H17V12M12 9V12"],
  ["Duka","M7 12A6 6 0 1 0 19 12A6 6 0 1 0 7 12Z","M1 4V9Q3 12 5 9V4M3 4V20M22 20V4Q20 6 21 12H22M10 12A3 3 0 0 1 13 9"],
  ["Sopor","M5 7H19L18 19Q18 21 16 21H8Q6 21 6 19Z","M3 7H21M9 7V4H15V7M10 11V17M14 11V17"],
  ["Växter","M12 12Q3 13 3 5Q12 5 12 12M12 10Q12 2 21 2Q21 11 12 10M6 14H18L16 21H8Z","M12 10V14"],
  ["Handla","M5 6H22L19 15H7Z","M2 3H4L7 15M9 19a1 1 0 1 0 .1 0M18 19a1 1 0 1 0 .1 0M10 9V12M15 9V12"],
  ["Husdjur","M5 17Q12 4 19 17Q21 23 12 20Q3 23 5 17Z","M4 9l.5 1M9 5v1M15 5v1M20 9l-.5 1"],
  ["Städa","M3 20Q7 17 7 11L13 9Q18 15 16 20Z","M11 10L17 2M8 20L10 16M13 20V17M19 9H23M21 7V11"],
  ["Återvinning","M3 10H21L19 21H5Z","M6 10V5H12V10M15 10V4H19V10M9 15H15"],
  ["Övrigt","M12 2L15 8 22 9 17 14 18 21 12 18 6 21 7 14 2 9 9 8Z","M9 12L11 14 15 10"]
];
const names=data.map(x=>x[0]);
function icon(i){
  const [bg,ink,fill]=['fff1d9 974300 ffa637','ede9ff 5531ae b198ff','d9f6f7 086273 63d5dc','e3eeff 2057a7 85baff','dcf7ed 056753 60d6ab','ffe6ed ad2f55 ff93ad'][[0,1,2,3,4,5,4,3,0,1,2,5][i]].split(' ');
  return '<span style="display:grid;place-items:center;width:39px;height:39px;border-radius:13px;background:#'+bg+';box-shadow:inset 0 -2px #'+ink+'18"><svg width="25" height="25" viewBox="0 0 24 24" stroke="#'+ink+'" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path fill="#'+fill+'" d="'+data[i][1]+'"/><path fill="white" stroke-width="'+(i===8?3.5:1.7)+'" d="'+data[i][2]+'"/></svg></span>';
}
const symbols=Array.from('🍳👕🍽🛏🥄🗑🌱🛒🐾🧹♻⭐');
const matches=[/matlag|laga mat|middag|frukost|baka/i,/tvätt|kläder|vik /i,/disk/i,/bädd|säng/i,/duka|bord/i,/soporna|sopor|skräp/i,/vattna|växt|blomm/i,/handla|inköp/i,/hund|katt|husdjur/i,/städa|dammsug|sopa|torka|skura/i,/återvinn|panta|sortera/i];
function guess(title){
  const i=matches.findIndex(re=>re.test(title));
  return i<0?11:i;
}
// Preserve explicit icons across existing RPCs, bank bookings and weekly copies.
// Only the transport representation has a prefix. Never insert description HTML.
function decode(item){
  const text=item.description||'';
  const i=symbols.findIndex(s=>text===s+' ·'||text.startsWith(s+' · '));
  if(i>=0){item.art=i;item.description=text.slice(symbols[i].length+2).trimStart()}
  return item;
}
function encode(text,i){
  return symbols[i]?symbols[i]+' ·'+(text?' '+text:''):text;
}
function render(item){
  return '<span class="task-art" aria-hidden="true">'+icon(item.art??guess(item.title))+'</span>';
}
function attach(form){
  const title=form.elements.title;
  const panel=document.createElement('div');
  panel.className='art-panel';
  panel.innerHTML='<input name="choreArt" type="hidden"><div class="art-caption">Välj ikon <output></output></div><div class="art-options" role="group" aria-label="Välj ikon"></div><div class="art-example"><span></span><strong></strong></div>';
  (form.querySelector('.composer-reuse')||title.closest('label')).after(panel);
  const input=form.elements.choreArt;
  const options=panel.querySelector('.art-options');
  const example=panel.querySelector('.art-example');
  function refresh(){
    const i=input.value===''?guess(title.value):Number(input.value);
    const description=form.elements.description;
    if(description) description.maxLength=input.value===''?300:296;
    panel.querySelector('output').textContent=names[i];
    [...options.children].forEach((el,j)=>el.setAttribute('aria-pressed',String(i===j)));
    example.hidden=!title.value.trim();
    example.firstChild.innerHTML=icon(i);
    example.lastChild.textContent=title.value;
  }
  names.forEach((name,i)=>{
    const button=document.createElement('button');
    button.type='button';
    button.title=name;
    button.setAttribute('aria-label',name);
    button.innerHTML=icon(i);
    button.onclick=()=>{
      input.value=input.value===String(i)?'':String(i);
      input.dispatchEvent(new Event('input',{bubbles:true}));
      refresh();
    };
    options.append(button);
  });
  form.addEventListener('reset',()=>queueMicrotask(refresh));
  title.addEventListener('input',refresh);
  form.refreshArt=refresh;
  refresh();
}
return {render,attach,encode,decode};
})();
