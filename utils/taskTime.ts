/**
 * Reads a time of day and a relative day out of a task sentence ("明天下午3點開會", "晚上8點半打給媽",
 * "15:30 交報告"), so tasks typed on the home screen get a due time and a reminder.
 */

const CN: Record<string, number> = { 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function cnNumber(text: string): number {
  if (/^\d+$/.test(text)) return Number(text);
  if (text === '十') return 10;
  if (text.startsWith('十')) return 10 + (CN[text[1]] ?? 0);
  if (text.endsWith('十')) return (CN[text[0]] ?? 0) * 10;
  if (text.includes('十')) return (CN[text[0]] ?? 0) * 10 + (CN[text[2]] ?? 0);
  return CN[text] ?? NaN;
}

const PERIOD = '(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上)';
const HOUR = '(\\d{1,2}|[零一二兩三四五六七八九十]{1,3})';
const CLOCK = new RegExp(`${PERIOD}?\\s*${HOUR}\\s*(?:點|時)\\s*(半|\\d{1,2}\\s*分?|[一二三四五六七八九十]{1,3}\\s*分)?`);
const COLON = /(?<![\d/])([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)(?!\d)/;

/** "HH:mm", or undefined when the sentence names no time of day. */
export function parseTaskTime(text: string): string | undefined {
  const colon = text.match(COLON);
  if (colon) return `${pad(Number(colon[1]))}:${colon[2]}`;
  const match = text.match(CLOCK);
  if (!match) return undefined;
  const [, period, hourText, minuteText] = match;
  // "早一點出門" / "快一點" are not times: a Chinese-numeral hour needs a period word or minutes.
  if (!/^\d+$/.test(hourText) && !period && !minuteText) return undefined;
  let hour = cnNumber(hourText);
  let minute = 0;
  if (minuteText) minute = minuteText === '半' ? 30 : cnNumber(minuteText.replace(/\s*分$/, '').trim());
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 24 || minute > 59) return undefined;
  if (period === '晚上' && hour === 12) {
    // "晚上12點(前)" means the end of that day, not noon and not a 00:00 that has already passed.
    return '23:59';
  }
  if (period === '下午' || period === '傍晚' || period === '晚上') {
    if (hour < 12) hour += 12;
  } else if (period === '中午') {
    if (hour < 6) hour += 12; // 中午1點 = 13:00
  } else if (period === '凌晨' || period === '清晨') {
    if (hour === 12) hour = 0;
  } else if (!period && hour >= 1 && hour <= 6) {
    hour += 12; // "3點開會" almost always means the afternoon
  }
  if (hour === 24) hour = 0;
  return hour <= 23 ? `${pad(hour)}:${pad(minute)}` : undefined;
}

const RELATIVE_DAYS: [RegExp, number][] = [[/大後天/, 3], [/後天/, 2], [/明天|明早|明晚/, 1], [/今天|今晚|今早/, 0]];

/** YYYY-MM-DD for 今天/明天/後天/大後天; anything more complex is left to the AI. */
export function parseTaskRelativeDate(text: string, now = new Date()): string | undefined {
  for (const [pattern, offset] of RELATIVE_DAYS) {
    if (pattern.test(text)) return dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
  }
  return undefined;
}

/** A time with no date means the next time it comes round: today if still ahead, else tomorrow. */
export function dateForTimeOnly(time: string, now = new Date()): string {
  const [hour, minute] = time.split(':').map(Number);
  const todayAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  return dayKey(todayAt.getTime() > now.getTime() ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
}
