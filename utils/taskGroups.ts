import { Task } from '../types/task';

export type TaskGroupKey = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'undated';

export interface TaskGroup { key: TaskGroupKey; title: string; data: Task[] }

const TITLES: Record<TaskGroupKey, string> = {
  overdue: '逾期', today: '今天', tomorrow: '明天', week: '本週稍後', later: '之後', undated: '沒有日期',
};
const ORDER: TaskGroupKey[] = ['overdue', 'today', 'tomorrow', 'week', 'later', 'undated'];
const PRIORITY: Record<string, number> = { high: 0, medium: 1, low: 2 };

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function groupOf(due: string | null, today: string, tomorrow: string, weekEnd: string): TaskGroupKey {
  if (!due) return 'undated';
  if (due < today) return 'overdue';
  if (due === today) return 'today';
  if (due === tomorrow) return 'tomorrow';
  if (due <= weekEnd) return 'week';
  return 'later';
}

/** Earliest date, then time (untimed last), then priority, then newest. */
function compareTasks(a: Task, b: Task): number {
  return (a.due_date ?? '').localeCompare(b.due_date ?? '')
    || (a.due_time ?? '99:99').localeCompare(b.due_time ?? '99:99')
    || (PRIORITY[a.priority] ?? 1) - (PRIORITY[b.priority] ?? 1)
    || b.created_at.localeCompare(a.created_at);
}

/**
 * Open tasks grouped by when they are due, empty groups omitted. "本週稍後" runs through Sunday
 * (weeks start Monday); on Saturday and Sunday that is just the remaining weekend day(s).
 */
export function groupTasks(tasks: Task[], now = new Date()): TaskGroup[] {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const today = dayKey(now);
  const tomorrow = dayKey(new Date(y, m, d + 1));
  const daysToSunday = (7 - now.getDay()) % 7;
  const weekEnd = dayKey(new Date(y, m, d + daysToSunday));
  const groups = new Map<TaskGroupKey, Task[]>();
  for (const task of tasks) {
    const key = groupOf(task.due_date, today, tomorrow, weekEnd);
    groups.set(key, [...(groups.get(key) ?? []), task]);
  }
  return ORDER.filter(key => groups.has(key))
    .map(key => ({ key, title: TITLES[key], data: groups.get(key)!.sort(compareTasks) }));
}
