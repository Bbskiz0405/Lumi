// Offline checks for Ask Lumi's context selection: period parsing, keywords, recall and size.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const exportsObject = {};
const filename = path.resolve(__dirname, '../services/askContextService.ts');
vm.runInNewContext(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: exportsObject, Date, Math, Number, RegExp, Map, Set, require: name => {
  if (name === './eventStreamService') return { getEventStream: async () => [] };
  throw Error('Unexpected import ' + name);
} });
const ask = exportsObject;
const clone = value => JSON.parse(JSON.stringify(value));
const now = new Date(2026, 10, 23, 21, 0); // Mon 2026-11-23
const day = date => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
const span = text => { const w = ask.questionWindow(text, now); return w && [day(w.start), day(w.end), w.label]; };

assert.deepEqual(span('我這個月花多少'), ['2026-11-1', '2026-11-30', '本月']);
assert.deepEqual(span('上個月交通呢'), ['2026-10-1', '2026-10-31', '上個月']);
assert.deepEqual(span('上週吃了什麼'), ['2026-11-16', '2026-11-22', '上週']);
assert.deepEqual(span('本週'), ['2026-11-23', '2026-11-23', '本週']);
assert.deepEqual(span('昨天買了什麼'), ['2026-11-22', '2026-11-22', '昨天']);
assert.deepEqual(span('最近七天'), ['2026-11-17', '2026-11-23', '最近 7 天']);
assert.deepEqual(span('3月房租多少'), ['2026-3-1', '2026-3-31', '2026/3月']);
assert.deepEqual(span('12月的聚餐'), ['2025-12-1', '2025-12-31', '2025/12月']); // a future month means last year
assert.equal(span('上次看牙醫'), null);
assert.equal(span('5/12 花了什麼'), null); // dates are not months

const words = text => clone(ask.questionKeywords(text));
assert.deepEqual(words('上次看牙醫是什麼時候'), ['看牙醫', '看牙', '牙醫']);
assert.deepEqual(words('我這個月交通花多少'), ['交通']);
assert.ok(words('媽媽生日是哪天').includes('生日')); // single characters inside real words survive
assert.ok(words('記帳最多的是哪一類').includes('記帳'));
assert.deepEqual(words('Netflix 一個月多少'), ['netflix']);
assert.deepEqual(words('這個月花了多少'), []);

const categories = [{ value: 'food', label: '餐飲', color: '' }, { value: 'transport', label: '交通', color: '' }];
const event = (id, daysAgo, type, extra) => {
  const t = new Date(now); t.setDate(t.getDate() - daysAgo);
  return { id, type, timestamp: t.toISOString(), title: extra.title, raw: extra.raw ?? extra.title, ...extra };
};
const all = [];
for (let i = 0; i < 600; i++) {
  all.push(event(`f${i}`, Math.floor(i / 3), 'finance', { title: i % 2 ? '午餐' : '捷運', amount: i % 2 ? 120 : 30, financeType: 'expense', category: i % 2 ? 'food' : 'transport' }));
}
all.push(event('dentist', 400, 'finance', { title: '看牙醫', amount: 800, financeType: 'expense', category: 'medical' }));
all.push(event('salary', 3, 'finance', { title: '薪水', amount: 42000, financeType: 'income' }));
all.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

const dentist = ask.selectAskContext(all, '上次看牙醫是什麼時候', undefined, categories, now);
assert.ok(dentist.events.some(e => e.id === 'dentist')); // 400 days old, far beyond the old newest-250 cut
assert.ok(dentist.events.length <= 120);
assert.equal(dentist.totalRecords, 602);

const month = ask.selectAskContext(all, '這個月交通花多少', undefined, categories, now);
const novemberTransport = all.filter(e => e.category === 'transport' && new Date(e.timestamp).getMonth() === 10).reduce((s, e) => s + e.amount, 0);
const novemberFood = all.filter(e => e.category === 'food' && new Date(e.timestamp).getMonth() === 10).reduce((s, e) => s + e.amount, 0);
assert.deepEqual(clone(month.windowFinance), { expense: novemberTransport + novemberFood, income: 42000,
  byCategory: [['餐飲', novemberFood], ['交通', novemberTransport]] });
assert.ok(month.events.length <= 320);
const text = ask.formatAskContext(month, categories);
assert.match(text, /從全部 602 筆中挑出/);
assert.match(text, /期間統計（App 已計算，本月）/);
assert.match(text, /（交通）/); // labels, not internal codes like (transport)
assert.doesNotMatch(text, /\(transport\)/);

const followUp = ask.selectAskContext(all, '那上個月呢', '這個月交通花多少', categories, now);
assert.equal(followUp.window.label, '上個月');
assert.deepEqual(clone(followUp.keywords), ['交通']);

const vague = ask.selectAskContext(all, '你好', undefined, categories, now);
assert.equal(vague.events.length, 40); // just recent context
assert.equal(ask.formatAskContext(ask.selectAskContext([], '你好', undefined, categories, now), categories), '=== 記憶資料 ===\n（目前沒有任何紀錄）');
console.log('PASS Ask Lumi sends period, keyword and recent records (old ones reachable), labelled, with app-computed totals');
