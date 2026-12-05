const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const window = {};
vm.runInNewContext(fs.readFileSync(require.resolve('../calendar.js'), 'utf8'), {window});
const {dayKey, hour, nextDayStart} = window.familyCalendar;
const iso = (value) => new Date(value).toISOString();
for (const [from, to] of [
  ['2026-03-28T23:00:00Z', '2026-03-29T22:00:00.000Z'], // 23 hours
  ['2026-10-24T22:00:00Z', '2026-10-25T23:00:00.000Z'], // 25 hours
  ['2026-12-06T22:59:00Z', '2026-12-06T23:00:00.000Z'], // Sunday cutoff != Monday
  ['2026-12-06T22:59:59.999Z', '2026-12-06T23:00:00.000Z'],
]) {
  const end = nextDayStart(Date.parse(from));
  assert.equal(iso(end), to);
  assert.equal(dayKey(end - 1), dayKey(from));
  assert.notEqual(dayKey(end), dayKey(from));
  assert.equal(hour(end), 0);
}
assert.equal(hour(Date.parse('2026-12-05T16:30:00Z')), 17);
console.log('Stockholm midnight, weekday cutoff and both DST shifts passed');
