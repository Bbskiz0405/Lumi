import { getDb } from './db';

/**
 * "Haven't logged anything today" reminder. A scheduled notification can't check the database
 * when it fires, so the next few days are scheduled ahead and any day that already has a record
 * is left out; every bookkeeping change and app start re-plans the window.
 */

export const BOOKKEEPING_REMINDER_PREFIX = 'lumi-bookkeeping-';
export const BOOKKEEPING_REMINDER_DAYS = 7;
const SETTINGS_KEY = 'bookkeeping_reminder';

export interface BookkeepingReminderSettings { enabled: boolean; hour: number; minute: number }
export const DEFAULT_BOOKKEEPING_REMINDER: BookkeepingReminderSettings = { enabled: false, hour: 21, minute: 0 };

export interface BookkeepingReminderPlan { id: string; date: Date }

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function validSettings(value: unknown): BookkeepingReminderSettings {
  if (typeof value !== 'object' || value === null) return DEFAULT_BOOKKEEPING_REMINDER;
  const raw = value as Record<string, unknown>;
  const hour = Number(raw.hour), minute = Number(raw.minute);
  if (typeof raw.enabled !== 'boolean' || !Number.isInteger(hour) || hour < 0 || hour > 23 ||
    !Number.isInteger(minute) || minute < 0 || minute > 59) return DEFAULT_BOOKKEEPING_REMINDER;
  return { enabled: raw.enabled, hour, minute };
}

export async function getBookkeepingReminderSettings(): Promise<BookkeepingReminderSettings> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [SETTINGS_KEY]);
  if (!row) return DEFAULT_BOOKKEEPING_REMINDER;
  try { return validSettings(JSON.parse(row.value)); } catch { return DEFAULT_BOOKKEEPING_REMINDER; }
}

export async function saveBookkeepingReminderSettings(settings: BookkeepingReminderSettings): Promise<void> {
  const valid = validSettings(settings);
  const db = await getDb();
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [SETTINGS_KEY, JSON.stringify(valid)]);
}

/** Local days (YYYY-MM-DD) from `from` onward that already have a real (non-adjustment) record. */
export async function getRecordedDays(from: Date): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ day: string }>(
    `SELECT DISTINCT substr(created_at, 1, 10) AS day FROM transactions WHERE is_adjustment = 0 AND created_at >= ?`,
    [dayKey(from)]);
  return new Set(rows.map(row => row.day));
}

/** One reminder per upcoming day at the chosen time, skipping days already recorded or already past. */
export function planBookkeepingReminders(
  settings: BookkeepingReminderSettings, recordedDays: Set<string>, now = new Date(), days = BOOKKEEPING_REMINDER_DAYS,
): BookkeepingReminderPlan[] {
  if (!settings.enabled) return [];
  const plans: BookkeepingReminderPlan[] = [];
  for (let offset = 0; offset < days; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, settings.hour, settings.minute, 0, 0);
    if (date.getTime() <= now.getTime() || recordedDays.has(dayKey(date))) continue;
    plans.push({ id: `${BOOKKEEPING_REMINDER_PREFIX}${dayKey(date)}`, date });
  }
  return plans;
}

export async function getBookkeepingReminderPlans(now = new Date()): Promise<BookkeepingReminderPlan[]> {
  const settings = await getBookkeepingReminderSettings();
  if (!settings.enabled) return [];
  return planBookkeepingReminders(settings, await getRecordedDays(now), now);
}
