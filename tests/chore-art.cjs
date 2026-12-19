const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const art = vm.runInNewContext(fs.readFileSync(require.resolve('../chore-art.js'),'utf8')+'\nChoreArt');
const icons = new Set();
for(let i=0;i<12;i++){
  for(const description of ['', 'Vik tröjorna.', 'å'.repeat(296)]){
    const stored=art.encode(description,String(i));
    assert.ok(Array.from(stored).length<=300);
    const row=art.decode({description:stored.trim(),title:'Duka bordet'});
    assert.equal(row.description,description);
    assert.equal(row.art,i);
    icons.add(art.render(row));
  }
}
assert.equal(icons.size,12);
assert.equal(art.encode('Vanlig text',''),'Vanlig text');
assert.equal(art.decode({description:'🌱 Vattna försiktigt'}).description,'🌱 Vattna försiktigt');
assert.equal(art.render({title:'Duka bordet'}),art.render({art:4}));
