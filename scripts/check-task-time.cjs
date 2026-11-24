// Offline checks for task time parsing and task grouping.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(relative) {
  const exportsObject = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '..', relative), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports: exportsObject, Date, Math, Number, RegExp, Map, require: () => ({}) });
  return exportsObject;
}
const time = load('utils/taskTime.ts');
const groups = load('utils/taskGroups.ts');

const cases = [
  ['明天下午3點開會', '15:00'], ['晚上8點半打給媽', '20:30'], ['15:30 交報告', '15:30'], ['早上9點看牙醫', '09:00'],
  ['中午12點聚餐', '12:00'], ['中午1點吃飯', '13:00'], ['凌晨12點收包裹', '00:00'], ['3點開會', '15:00'], ['10點交件', '10:00'],
  ['下午三點半', '15:30'], ['晚上十點十五分', '22:15'], ['下午2點20分', '14:20'], ['早一點出門', undefined], ['快一點完成報告', undefined],
  ['5/30 要出去', undefined], ['買牛奶', undefined], ['晚上12點前交', '23:59'], ['9:5 開會', undefined],
];
for (const [input, want] of cases) assert.equal(time.parseTaskTime(input), want, input);

const now = new Date(2026, 10, 24, 14, 0); // Tue 2026-11-24 14:00
assert.equal(time.parseTaskRelativeDate('明天下午3點開會', now), '2026-11-25');
assert.equal(time.parseTaskRelativeDate('後天交報告', now), '2026-11-26');
assert.equal(time.parseTaskRelativeDate('大後天', now), '2026-11-27');
assert.equal(time.parseTaskRelativeDate('今晚吃火鍋', now), '2026-11-24');
assert.equal(time.parseTaskRelativeDate('下週三開會', now), undefined); // left to the AI
assert.equal(time.dateForTimeOnly('15:00', now), '2026-11-24'); // still ahead today
assert.equal(time.dateForTimeOnly('09:00', now), '2026-11-25'); // already passed → tomorrow
assert.equal(time.dateForTimeOnly('23:30', new Date(2026, 11, 31, 23, 45)), '2027-01-01');

const task = (title, due_date, extra = {}) => ({ id: title, entry_id: null, title, due_date, due_time: null, reminder_minutes: null,
  priority: 'medium', tag: null, source: 'manual', completed: 0, created_at: '2026-11-01T00:00:00.000Z', ...extra });
const tasks = [
  task('沒日期', null), task('下個月', '2026-12-20'), task('週日', '2026-11-29'), task('週四', '2026-11-26'),
  task('明天', '2026-11-25'), task('今天晚上', '2026-11-24', { due_time: '20:00' }), task('今天早上', '2026-11-24', { due_time: '09:00' }),
  task('今天不定時', '2026-11-24', { priority: 'high' }), task('逾期', '2026-11-20'), task('下週一', '2026-11-30'),
];
const grouped = JSON.parse(JSON.stringify(groups.groupTasks(tasks, now)));
assert.deepEqual(grouped.map(g => [g.title, g.data.map(t => t.title)]), [
  ['逾期', ['逾期']],
  ['今天', ['今天早上', '今天晚上', '今天不定時']], // timed first in time order, untimed last
  ['明天', ['明天']],
  ['本週稍後', ['週四', '週日']], // through Sunday
  ['之後', ['下週一', '下個月']],
  ['沒有日期', ['沒日期']],
]);
const sunday = JSON.parse(JSON.stringify(groups.groupTasks([task('週日', '2026-11-29'), task('週一', '2026-11-30')], new Date(2026, 10, 28, 10))));
assert.deepEqual(sunday.map(g => [g.key, g.data.map(t => t.title)]), [['tomorrow', ['週日']], ['later', ['週一']]]);
assert.deepEqual(JSON.parse(JSON.stringify(groups.groupTasks([], now))), []);
console.log('PASS task times (incl. 早一點 not a time), relative days, and grouping by when tasks are due');
