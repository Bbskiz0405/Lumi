import { EventType, getEventStream, UnifiedEvent } from './eventStreamService';
import { ExpenseCategoryMeta } from '../types/finance';

/**
 * Picks the records Ask Lumi actually needs instead of always sending the newest 250:
 * a few recent ones for context, everything inside a time window the question names
 * ("這個月", "上週", "3月"), and keyword matches across the whole history (so "上次看牙醫"
 * still finds a record from last year). Fewer tokens, faster answers, better recall.
 */

const TYPES: EventType[] = ['task', 'finance', 'note', 'tracker'];
const RECENT_LIMIT = 40;
const WINDOW_LIMIT = 300;
const KEYWORD_LIMIT = 80;
const TOTAL_LIMIT = 320;

export interface QuestionWindow { start: Date; end: Date; label: string }

const dayStart = (y: number, m: number, d: number) => new Date(y, m, d, 0, 0, 0, 0);
const dayEnd = (y: number, m: number, d: number) => new Date(y, m, d, 23, 59, 59, 999);
const CN_DIGITS: Record<string, number> = { 一: 1, 兩: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

/** The period a question is about, in local time; null when it names none. */
export function questionWindow(text: string, now = new Date()): QuestionWindow | null {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const weekday = (now.getDay() + 6) % 7; // Monday = 0
  if (/今天|今日/.test(text)) return { start: dayStart(y, m, d), end: dayEnd(y, m, d), label: '今天' };
  if (/前天/.test(text)) return { start: dayStart(y, m, d - 2), end: dayEnd(y, m, d - 2), label: '前天' };
  if (/昨天|昨日/.test(text)) return { start: dayStart(y, m, d - 1), end: dayEnd(y, m, d - 1), label: '昨天' };
  if (/上(?:個)?(?:週|禮拜|星期)/.test(text)) {
    return { start: dayStart(y, m, d - weekday - 7), end: dayEnd(y, m, d - weekday - 1), label: '上週' };
  }
  if (/(?:這|本)(?:個)?(?:週|禮拜|星期)/.test(text)) return { start: dayStart(y, m, d - weekday), end: dayEnd(y, m, d), label: '本週' };
  if (/上(?:個)?月/.test(text)) return { start: dayStart(y, m - 1, 1), end: dayEnd(y, m, 0), label: '上個月' };
  if (/(?:這|本)(?:個)?月/.test(text)) return { start: dayStart(y, m, 1), end: dayEnd(y, m + 1, 0), label: '本月' };
  if (/去年/.test(text)) return { start: dayStart(y - 1, 0, 1), end: dayEnd(y - 1, 11, 31), label: '去年' };
  if (/今年|本年/.test(text)) return { start: dayStart(y, 0, 1), end: dayEnd(y, 11, 31), label: '今年' };
  const recent = text.match(/最近\s*(\d+|[一兩二三四五六七八九十])\s*(天|週|個月|禮拜)/);
  if (recent) {
    const n = Number(recent[1]) || CN_DIGITS[recent[1]] || 1;
    const days = recent[2] === '天' ? n : recent[2] === '個月' ? n * 30 : n * 7;
    return { start: dayStart(y, m, d - days + 1), end: dayEnd(y, m, d), label: `最近 ${n} ${recent[2]}` };
  }
  const month = text.match(/(?<![\d/])(1[0-2]|[1-9])\s*月(?!\s*\d)/);
  if (month) {
    const target = Number(month[1]) - 1;
    const year = target > m ? y - 1 : y; // "11月" asked in March means last November
    return { start: dayStart(year, target, 1), end: dayEnd(year, target + 1, 0), label: `${year}/${target + 1}月` };
  }
  return null;
}

// Whole question/time phrases are removed first, so single characters inside real words
// ("生日", "記帳", "花蓮") survive; only true function words split what is left.
const QUESTION_PHRASES = [
  '什麼時候', '最後一次', '為什麼', '怎麼樣', '告訴我', '幫我查', '花了多少', '花多少', '多少錢', '一共', '總共',
  '上個月', '這個月', '上禮拜', '這禮拜', '上星期', '這星期', '上週', '這週', '本週', '本月', '今年', '去年',
  '今天', '昨天', '前天', '最近', '上次', '幾次', '幾號', '幾天', '哪一天', '哪天', '什麼', '哪些', '哪個', '多少',
  '怎麼', '如何', '這個', '那個', '有沒有', '是不是', '請問', '幫我', '記得', '花了', '買了',
  '每個月', '一個月', '個月', '每月', '一週', '一天', '一年', '平均', '大概', '左右', '比較',
];
const PHRASE_PATTERN = new RegExp(
  [...QUESTION_PHRASES].sort((a, b) => b.length - a.length).join('|') + '|\\d+\\s*(?:月|天|週|號|日)', 'g');
const SPLIT = /[\s\d,，.。、!！?？:：;；「」『』()（）\-~～/]+|[我你他她它的了嗎呢吧啊呀是有在和跟與或及都也還就要會能想給把被從到對於]/;

/** Content words from the question (runs of 2+ characters, plus their 2-character pieces). */
export function questionKeywords(text: string): string[] {
  const tokens = new Set<string>();
  for (const run of text.toLowerCase().replace(PHRASE_PATTERN, ' ').split(SPLIT)) {
    const word = run.trim();
    if (word.length < 2) continue;
    tokens.add(word);
    if (/[一-鿿]/.test(word) && word.length > 2) {
      for (let i = 0; i < word.length - 1; i++) tokens.add(word.slice(i, i + 2));
    }
  }
  return [...tokens];
}

const categoryLabel = (value: string | undefined, categories: ExpenseCategoryMeta[]) =>
  value ? categories.find(category => category.value === value)?.label ?? value : '';

const searchText = (event: UnifiedEvent, categories: ExpenseCategoryMeta[]) =>
  `${event.title} ${event.raw} ${event.type === 'finance' ? categoryLabel(event.category, categories) : event.category ?? ''}`.toLowerCase();

export interface AskContextSelection {
  events: UnifiedEvent[];
  window: QuestionWindow | null;
  keywords: string[];
  totalRecords: number;
  windowFinance: { expense: number; income: number; byCategory: [string, number][] } | null;
}

/** Pure selection over an already-loaded, newest-first event list. */
export function selectAskContext(
  all: UnifiedEvent[], question: string, previousQuestion: string | undefined,
  categories: ExpenseCategoryMeta[], now = new Date(),
): AskContextSelection {
  let window = questionWindow(question, now);
  let keywords = questionKeywords(question);
  // A short follow-up ("那交通呢", "上個月呢") borrows what the previous question was about.
  if (previousQuestion && (!window || !keywords.length)) {
    window = window ?? questionWindow(previousQuestion, now);
    if (!keywords.length) keywords = questionKeywords(previousQuestion);
  }

  const picked = new Map<string, UnifiedEvent>();
  const add = (events: UnifiedEvent[], limit: number) => {
    for (const event of events.slice(0, limit)) {
      if (picked.size >= TOTAL_LIMIT) return;
      picked.set(event.id, event);
    }
  };

  // Keyword hits first (they are what the question is about), longest-token matches ranked higher.
  if (keywords.length) {
    const scored = all.map(event => {
      const haystack = searchText(event, categories);
      const score = keywords.reduce((sum, word) => sum + (haystack.includes(word) ? word.length : 0), 0);
      return { event, score };
    }).filter(item => item.score > 0).sort((a, b) => b.score - a.score);
    add(scored.map(item => item.event), KEYWORD_LIMIT);
  }
  let windowEvents: UnifiedEvent[] = [];
  if (window) {
    const from = window.start.getTime(), to = window.end.getTime();
    windowEvents = all.filter(event => {
      const time = new Date(event.timestamp).getTime();
      return time >= from && time <= to;
    });
    add(windowEvents, WINDOW_LIMIT);
  }
  add(all, RECENT_LIMIT);

  // Totals for the named period are computed here so the model never has to add up long lists.
  let windowFinance: AskContextSelection['windowFinance'] = null;
  const money = windowEvents.filter(event => event.type === 'finance');
  if (window && money.length) {
    const byCategory = new Map<string, number>();
    let expense = 0, income = 0;
    for (const event of money) {
      const amount = event.amount ?? 0;
      if (event.financeType === 'income') { income += amount; continue; }
      expense += amount;
      const label = categoryLabel(event.category, categories) || '未分類';
      byCategory.set(label, (byCategory.get(label) ?? 0) + amount);
    }
    windowFinance = { expense, income, byCategory: [...byCategory.entries()].sort((a, b) => b[1] - a[1]) };
  }

  const events = [...picked.values()].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return { events, window, keywords, totalRecords: all.length, windowFinance };
}

export async function loadAskContext(
  question: string, previousQuestion: string | undefined, categories: ExpenseCategoryMeta[], now = new Date(),
): Promise<AskContextSelection> {
  return selectAskContext(await getEventStream({ types: TYPES }), question, previousQuestion, categories, now);
}

export function formatAskEvent(event: UnifiedEvent, categories: ExpenseCategoryMeta[]): string {
  const d = new Date(event.timestamp);
  const date = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  switch (event.type) {
    case 'task':
      return `[${date}] 任務：${event.title}${event.completed ? '（已完成）' : '（未完成）'}${event.dueDate ? ` 到期 ${event.dueDate}` : ''}`;
    case 'finance': {
      const label = categoryLabel(event.category, categories);
      return `[${date}] ${event.financeType === 'income' ? '收入' : '支出'}：${event.title} ${event.amount ?? 0}${label ? `（${label}）` : ''}`;
    }
    case 'note':
      return `[${date}] 筆記：${event.raw}`;
    case 'entry':
      return `[${date}] 紀錄：${event.raw}`;
    case 'tracker':
      return `[${date}] 自訂模組紀錄：${event.raw}`;
  }
}

export function formatAskContext(selection: AskContextSelection, categories: ExpenseCategoryMeta[]): string {
  if (!selection.totalRecords) return '=== 記憶資料 ===\n（目前沒有任何紀錄）';
  const scope = [
    selection.window ? `期間「${selection.window.label}」內的紀錄` : '',
    selection.keywords.length ? `與「${selection.keywords.slice(0, 6).join('、')}」相關的紀錄（搜尋全部歷史）` : '',
    '最近的紀錄',
  ].filter(Boolean).join('、');
  const lines = [
    `=== 記憶資料（從全部 ${selection.totalRecords} 筆中挑出 ${selection.events.length} 筆：${scope}；由新到舊）===`,
    ...selection.events.map(event => formatAskEvent(event, categories)),
  ];
  if (selection.windowFinance && selection.window) {
    const f = selection.windowFinance;
    lines.push('', `=== 期間統計（App 已計算，${selection.window.label}）===`,
      `支出合計 ${f.expense}；收入合計 ${f.income}`,
      ...f.byCategory.map(([label, amount]) => `${label} ${amount}`));
  }
  return lines.join('\n');
}
