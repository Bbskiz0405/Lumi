import { getDb } from './db';

/** What the home-screen widget shows. Read straight from SQLite so the headless widget task works with the app closed. */
export interface WidgetSnapshot {
  dateLabel: string;
  todayExpense: number;
  monthExpense: number;
  monthBalance: number;
  dueTasks: number;
  /** Up to two due-or-overdue tasks, earliest first. */
  nextTasks: string[];
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const pad = (n: number) => String(n).padStart(2, '0');

export async function getWidgetSnapshot(now = new Date()): Promise<WidgetSnapshot> {
  const db = await getDb();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const month = today.slice(0, 7);
  const [todayRow, monthRows, taskRow, nextTasks] = await Promise.all([
    db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(amount) AS total FROM transactions WHERE is_adjustment = 0 AND type = 'expense' AND substr(created_at, 1, 10) = ?`,
      [today]),
    db.getAllAsync<{ type: string; total: number }>(
      `SELECT type, SUM(amount) AS total FROM transactions WHERE is_adjustment = 0 AND substr(created_at, 1, 7) = ? GROUP BY type`,
      [month]),
    // Due today or overdue; undated tasks are left out so the count means "needs doing now".
    db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM tasks WHERE completed = 0 AND due_date IS NOT NULL AND due_date <= ?`, [today]),
    db.getAllAsync<{ title: string }>(
      `SELECT title FROM tasks WHERE completed = 0 AND due_date IS NOT NULL AND due_date <= ?
       ORDER BY due_date ASC, CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END ASC LIMIT 2`, [today]),
  ]);
  const income = monthRows.find(row => row.type === 'income')?.total ?? 0;
  const expense = monthRows.find(row => row.type === 'expense')?.total ?? 0;
  return {
    dateLabel: `${now.getMonth() + 1}/${now.getDate()} 週${WEEKDAYS[now.getDay()]}`,
    todayExpense: todayRow?.total ?? 0,
    monthExpense: expense,
    monthBalance: income - expense,
    dueTasks: taskRow?.count ?? 0,
    nextTasks: nextTasks.map(task => task.title),
  };
}

/** Widget background opacity in percent (0 = fully transparent, 100 = solid). Stored with other settings, so it moves with backups. */
export const WIDGET_OPACITY_LEVELS = [100, 80, 60, 40, 20, 0] as const;
const APPEARANCE_KEY = 'widget_appearance';

export async function getWidgetOpacity(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [APPEARANCE_KEY]);
  try {
    const opacity = Number(JSON.parse(row?.value ?? '{}').opacity);
    return Number.isInteger(opacity) && opacity >= 0 && opacity <= 100 ? opacity : 100;
  } catch {
    return 100;
  }
}

export async function saveWidgetOpacity(opacity: number): Promise<void> {
  if (!Number.isInteger(opacity) || opacity < 0 || opacity > 100) throw new Error('透明度需為 0–100');
  const db = await getDb();
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [APPEARANCE_KEY, JSON.stringify({ opacity })]);
}
