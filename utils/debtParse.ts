import { DebtDraft } from '../types/debt';

// 人名：不含數字、空白、標點與「我」，避免「我欠小華」被讀成「我」欠人。
const PERSON = '([^\\s\\d$＄,，。、:：!！?？我]{1,8}?)';
const AMOUNT = '\\$?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:元|塊)?';
const PAY = '(?:先)?(?:付|墊|代墊|出|買單)(?:了)?(?:錢)?';

/** [pattern, direction]；pattern 第 1 組是人名，第 2 組是金額。 */
const PATTERNS: [RegExp, DebtDraft['direction']][] = [
  [new RegExp(`^${PERSON}欠我(?:了)?\\s*${AMOUNT}$`), 'owed_to_me'],
  [new RegExp(`^(?:我)?借(?:給)?${PERSON}(?:了)?\\s*${AMOUNT}$`), 'owed_to_me'],
  [new RegExp(`^(?:我)?(?:先)?(?:幫|替)${PERSON}${PAY}\\s*${AMOUNT}$`), 'owed_to_me'],
  [new RegExp(`^(?:我)?欠${PERSON}(?:了)?\\s*${AMOUNT}$`), 'i_owe'],
  [new RegExp(`^${PERSON}(?:先)?(?:幫|替)我${PAY}\\s*${AMOUNT}$`), 'i_owe'],
  [new RegExp(`^(?:我)?(?:跟|向)${PERSON}借(?:了)?\\s*${AMOUNT}$`), 'i_owe'],
  [new RegExp(`^${PERSON}借我(?:了)?\\s*${AMOUNT}$`), 'i_owe'],
];

// 問句、提醒與「還錢」不是新欠款：還款要在欠款頁打勾，才會和原本那筆對上。
const NOT_A_DEBT = /[?？嗎]|提醒|記得|別忘|還我|還給|還錢|還款|多少|誰/;

function toHalfWidth(text: string): string {
  return text.replace(/[０-９＄]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

/**
 * 「小明欠我200」「我欠小華 150 晚餐」「晚餐 小明幫我付了300」這類輸入。
 * 說明可以放在前面（用空白或逗號隔開）或金額後面；認不出來就回 null，交給一般分類。
 */
export function parseDebtInput(text: string): DebtDraft | null {
  const input = toHalfWidth(text.trim()).replace(/\s+/g, ' ');
  if (!input || NOT_A_DEBT.test(input)) return null;

  // 拆成「前段說明 / 主句 / 後段說明」：主句裡不能有空白或逗號，所以逐段嘗試。
  const parts = input.split(/[\s,，、]+/).filter(Boolean);
  // 從後面的起點先試：「晚餐 小明欠我200」的人名是「小明」，不是跨過空白的「晚餐小明」。
  for (let start = parts.length - 1; start >= 0; start--) {
    for (let end = parts.length; end > start; end--) {
      const core = parts.slice(start, end).join('');
      for (const [pattern, direction] of PATTERNS) {
        const match = core.match(pattern);
        if (!match) continue;
        const amount = Number(match[2]);
        const person = match[1].trim();
        if (!person || !(amount > 0) || amount >= 10_000_000) continue;
        const note = [...parts.slice(0, start), ...parts.slice(end)].join(' ').trim();
        return { direction, person, amount, note };
      }
    }
  }
  return null;
}

export function describeDebt(draft: Pick<DebtDraft, 'direction' | 'person'>): string {
  return draft.direction === 'owed_to_me' ? `${draft.person}欠你` : `你欠${draft.person}`;
}
