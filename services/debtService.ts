import * as Crypto from 'expo-crypto';
import { getDb } from './db';
import { Debt, DebtDraft, DebtSummary } from '../types/debt';

// Same local-time format as transactions, so a settlement lands on the day it was settled.
function nowLocalISO(): string {
  const d = new Date();
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** Names match ignoring case: 「CC」 and 「cc」 are the same friend. */
export function personKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Reuse the spelling already on file, so typing 「cc」 after 「CC」 lands on the same person. */
async function canonicalPerson(person: string, excludeId: string | null = null): Promise<string> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ person: string }>(
    'SELECT person FROM debts WHERE LOWER(person) = LOWER(?) AND id IS NOT ? ORDER BY created_at ASC LIMIT 1',
    [person, excludeId]
  );
  return row?.person ?? person;
}

function validate(draft: DebtDraft): DebtDraft {
  const person = draft.person.trim();
  if (!person) throw new Error('請輸入對象');
  if (!Number.isFinite(draft.amount) || draft.amount <= 0) throw new Error('金額必須大於 0');
  if (draft.direction !== 'owed_to_me' && draft.direction !== 'i_owe') throw new Error('欠款方向無效');
  return { ...draft, person, note: draft.note.trim() };
}

export async function createDebt(draft: DebtDraft, entryId: string | null = null): Promise<Debt> {
  const clean = validate(draft);
  clean.person = await canonicalPerson(clean.person);
  const debt: Debt = {
    id: Crypto.randomUUID(),
    entry_id: entryId,
    ...clean,
    created_at: nowLocalISO(),
    settled_at: null,
    transaction_id: null,
  };
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO debts (id, entry_id, direction, person, amount, note, created_at, settled_at, transaction_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)`,
    [debt.id, debt.entry_id, debt.direction, debt.person, debt.amount, debt.note, debt.created_at]
  );
  return debt;
}

export async function updateDebt(id: string, draft: DebtDraft): Promise<void> {
  const clean = validate(draft);
  clean.person = await canonicalPerson(clean.person, id);
  const db = await getDb();
  await db.runAsync(
    'UPDATE debts SET direction = ?, person = ?, amount = ?, note = ? WHERE id = ?',
    [clean.direction, clean.person, clean.amount, clean.note, id]
  );
}

/** Settled bookkeeping stays: that money really moved. Only the IOU disappears. */
export async function deleteDebt(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM debts WHERE id = ?', [id]);
}

export async function getDebts(settled: boolean): Promise<Debt[]> {
  const db = await getDb();
  return db.getAllAsync<Debt>(
    settled
      ? 'SELECT * FROM debts WHERE settled_at IS NOT NULL ORDER BY settled_at DESC'
      : 'SELECT * FROM debts WHERE settled_at IS NULL ORDER BY created_at DESC'
  );
}

/** Names used before, most recent first, for one-tap picking. */
export async function getRecentDebtPeople(limit = 8): Promise<string[]> {
  const db = await getDb();
  // With a single MAX(), SQLite returns the person spelling from that latest row.
  const rows = await db.getAllAsync<{ person: string }>(
    'SELECT person, MAX(created_at) AS last_used FROM debts GROUP BY LOWER(person) ORDER BY last_used DESC LIMIT ?',
    [limit]
  );
  return rows.map(row => row.person);
}

/** Per-person nets, so A owing me 300 and me owing A 100 shows as one line: A 欠我 200. */
export function summarizeDebts(debts: Debt[]): DebtSummary {
  const byPerson = new Map<string, { person: string; net: number; count: number }>();
  for (const debt of debts) {
    if (debt.settled_at) continue;
    const key = personKey(debt.person);
    const entry = byPerson.get(key) ?? { person: debt.person, net: 0, count: 0 };
    entry.net += debt.direction === 'owed_to_me' ? debt.amount : -debt.amount;
    entry.count += 1;
    byPerson.set(key, entry);
  }
  const people = [...byPerson.values()]
    .map(({ person, net, count }) => ({ person, net: Math.round(net * 100) / 100, count }))
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.person.localeCompare(b.person, 'zh-Hant'));
  return {
    owedToMe: people.reduce((sum, p) => sum + Math.max(0, p.net), 0),
    iOwe: people.reduce((sum, p) => sum + Math.max(0, -p.net), 0),
    people,
  };
}

export async function getDebtSummary(): Promise<DebtSummary> {
  return summarizeDebts(await getDebts(false));
}

/** The bookkeeping line a settlement writes: paying back is an expense, being paid back is income. */
export function settlementItem(debt: Pick<Debt, 'direction' | 'person' | 'note'>): string {
  if (debt.direction === 'i_owe') return debt.note || `還${debt.person}`;
  return `${debt.person}還款${debt.note ? `（${debt.note}）` : ''}`;
}

export interface SettleOptions {
  /** Also write a transaction into bookkeeping. */
  record: boolean;
  /** Expense category when paying back (i_owe). */
  category?: string | null;
}

export async function settleDebt(id: string, options: SettleOptions): Promise<void> {
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async tx => {
    const debt = await tx.getFirstAsync<Debt>('SELECT * FROM debts WHERE id = ?', [id]);
    if (!debt) throw new Error('找不到這筆欠款');
    if (debt.settled_at) return;
    const now = nowLocalISO();
    let transactionId: string | null = null;
    if (options.record) {
      transactionId = Crypto.randomUUID();
      const expense = debt.direction === 'i_owe';
      await tx.runAsync(
        `INSERT INTO transactions (id, entry_id, type, item, amount, category, income_kind, is_adjustment, created_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, 0, ?)`,
        [
          transactionId,
          expense ? 'expense' : 'income',
          settlementItem(debt),
          debt.amount,
          expense ? options.category || 'other' : null,
          expense ? null : 'extra',
          now,
        ]
      );
    }
    await tx.runAsync('UPDATE debts SET settled_at = ?, transaction_id = ? WHERE id = ?', [now, transactionId, id]);
  });
}

/** Undo a settlement, removing the bookkeeping line it wrote. */
export async function unsettleDebt(id: string): Promise<void> {
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async tx => {
    const debt = await tx.getFirstAsync<Debt>('SELECT * FROM debts WHERE id = ?', [id]);
    if (!debt?.settled_at) return;
    if (debt.transaction_id) await tx.runAsync('DELETE FROM transactions WHERE id = ?', [debt.transaction_id]);
    await tx.runAsync('UPDATE debts SET settled_at = NULL, transaction_id = NULL WHERE id = ?', [id]);
  });
}
