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

const upcoming = load('utils/upcoming.ts');
const t = (id, due_date, due_time = null, completed = 0) => ({ id, title: id, due_date, due_time, completed });
const ev = (id, start_date, end_date, start_time = null, extra = {}) => ({ id, title: id, start_date, end_date, all_day: start_time ? 0 : 1, start_time, location: null, ...extra });
const list = JSON.parse(JSON.stringify(upcoming.buildUpcoming({
  tasks: [t('逾期報告', '2026-11-21'), t('今天下午', '2026-11-24', '15:00'), t('週日', '2026-11-29'), t('太遠', '2026-12-01'),
    t('做完了', '2026-11-24', null, 1), t('沒日期', null), t('最後一天', '2026-11-30')],
  events: [ev('跨日旅行', '2026-11-22', '2026-11-25'), ev('早會', '2026-11-24', '2026-11-24', '09:30', { location: '會議室' }),
    ev('結束了', '2026-11-20', '2026-11-23'), ev('下個月', '2026-12-05', '2026-12-05')],
  deviceEvents: [{ id: 'g1', title: '牙醫', startDate: new Date(2026, 10, 26, 10, 0).toISOString(), allDay: false, location: '診所', isLinkedToLumi: false },
    { id: 'g2', title: '已連結', startDate: new Date(2026, 10, 26, 11, 0).toISOString(), allDay: false, isLinkedToLumi: true },
    { id: 'g3', title: '國定假日', startDate: '2026-11-27T00:00:00.000Z', allDay: true, isLinkedToLumi: false }],
  anniversaries: [{ id: 'a1', name: '交往紀念', date: '2024-11-28' }, { id: 'a2', name: '生日', date: '2000-03-01' },
    { id: 'a3', name: '未來的', date: '2026-11-29' }],
  projections: [{ date: '2026-11-26', moduleId: 'm', moduleName: '經期', label: '下次（預測）', kind: 'next' },
    { date: '2026-11-27', moduleId: 'm', moduleName: '經期', label: '下次（預測）', kind: 'next' },
    { date: '2026-11-26', moduleId: 'm', moduleName: '經期', label: '經期', kind: 'range' }],
}, now)));
assert.deepEqual(list.map(item => [item.date, item.title, item.time ?? '', item.note ?? '']), [
  ['2026-11-24', '逾期報告', '', '逾期 3 天'], // overdue first, shown today
  ['2026-11-24', '跨日旅行', '', '進行中，到 11/25'], // all-day before timed
  ['2026-11-24', '早會', '09:30', '會議室'],
  ['2026-11-24', '今天下午', '15:00', ''],
  ['2026-11-26', '下次（預測）', '', '經期'], // spread days listed once; ranges skipped
  ['2026-11-26', '牙醫', '10:00', '診所'], // linked device events skipped
  ['2026-11-27', '國定假日', '', ''], // all-day device date read from UTC
  ['2026-11-28', '交往紀念', '', '第 2 年'],
  ['2026-11-29', '未來的', '', '紀念日'],
  ['2026-11-29', '週日', '', ''],
  ['2026-11-30', '最後一天', '', ''], // through day 7
]);
assert.ok(list[0].overdue);
assert.equal(upcoming.upcomingDayLabel('2026-11-24', now), '今天');
assert.equal(upcoming.upcomingDayLabel('2026-11-25', now), '明天');
assert.equal(upcoming.upcomingDayLabel('2026-11-28', now), '週六 11/28');
const leap = JSON.parse(JSON.stringify(upcoming.buildUpcoming({ tasks: [], events: [], deviceEvents: [], projections: [],
  anniversaries: [{ id: 'l', name: '閏日', date: '2024-02-29' }] }, new Date(2027, 1, 25))));
assert.deepEqual(leap, []); // 2/29 skipped in a non-leap year, not moved to 3/1
console.log('PASS upcoming lists overdue and next-7-day tasks, events, device events, anniversaries and predictions in day order');
