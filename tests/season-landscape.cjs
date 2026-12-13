const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

let now;
const window = {};
const dataset = {};
const days = {};
const document = {
  documentElement:{dataset},
  querySelector:()=>null,
  getElementById:id=>id==='season-days-left'?days:null
};
const context = vm.createContext({window,document,Date:class extends Date {static now(){return now}}});
for(const file of ['calendar.js','season.js']){
  vm.runInContext(fs.readFileSync(require.resolve('../'+file),'utf8'),context);
}

// Keep one page alive across season boundaries in Stockholm.
for(const [utc,theme,count] of [
  ['2026-02-28T22:59Z','winter',1],
  ['2026-02-28T23:00Z','spring',92],
  ['2026-05-31T22:00Z','summer',92],
  ['2026-08-31T22:00Z','autumn',91],
  ['2026-11-30T23:00Z','winter',90],
  ['2026-12-17T23:00Z','christmas',9],
  ['2026-12-26T23:00Z','winter',64],
  ['2028-02-28T23:00Z','winter',1]
]){
  now = Date.parse(utc);
  assert.equal(window.activeSeason.key,theme,utc);
  window.applySeasonLabels();
  assert.equal(dataset.season,theme,utc);
  assert.equal(days.textContent,count+(count===1?' dag kvar':' dagar kvar'),utc);
}
console.log('Stockholm seasons, Christmas, leap day and remaining days passed');
