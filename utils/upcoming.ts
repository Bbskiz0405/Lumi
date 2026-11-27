// "即將到來" on the home screen: what is due or happening in the next few days, across modules.

export type UpcomingKind = 'task' | 'event' | 'device' | 'anniversary' | 'tracker';

export interface UpcomingItem {
  key: string;
  kind: UpcomingKind;
  /** Local YYYY-MM-DD the item is shown under (today for overdue tasks and events already running). */
  date: string;
  /** HH:mm, or undefined for all-day / untimed. */
  time?: string;
  title: string;
  /** Short context: "逾期 3 天", "第 2 年", module name, location. */
  note?: string;
  overdue?: boolean;
  /** Id used to open the item: task id, module id or device event id. */
  targetId?: string;
}

export interface UpcomingSources {
  tasks: { id: string; title: string; due_date: string | null; due_time: string | null; completed: number }[];
  events: { id: string; title: string; start_date: string; end_date: string; all_day: number; start_time: string | null; location: string | null }[];
  deviceEvents: { id: string; title: string; startDate: string; allDay: boolean; location?: string | null; isLinkedToLumi: boolean }[];
  anniversaries: { id: string; name: string; date: string }[];
  projections: { date: string; moduleId: string; moduleName: string; label: string; kind: 'next' | 'range' }[];
}

const pad = (value: number) => String(value).padStart(2, '0');
export const localDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + days));
}

function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** Next yearly occurrence of an anniversary on or after `today`, or undefined before it first happened. */
function nextAnniversary(date: string, today: string): { day: string; years: number } | undefined {
  const year = Number(today.slice(0, 4));
  for (const candidateYear of [year, year + 1]) {
    const [, m, d] = date.split('-').map(Number);
    const probe = new Date(candidateYear, m - 1, d);
    if (probe.getMonth() !== m - 1) continue; // 2/29 in a non-leap year
    const day = localDay(probe);
    if (day >= today && day >= date) return { day, years: candidateYear - Number(date.slice(0, 4)) };
  }
  return undefined;
}

/**
 * Everything due or happening from today through `days - 1` days ahead, plus overdue unfinished tasks.
 * Sorted by day; within a day overdue first, then all-day, then by time.
 */
export function buildUpcoming(sources: UpcomingSources, now = new Date(), days = 7): UpcomingItem[] {
  const today = localDay(now);
  const last = addDays(today, days - 1);
  const items: UpcomingItem[] = [];

  for (const task of sources.tasks) {
    if (task.completed || !task.due_date || task.due_date > last) continue;
    const overdueDays = daysBetween(task.due_date, today);
    items.push({
      key: `task:${task.id}`, kind: 'task', targetId: task.id, title: task.title,
      date: overdueDays > 0 ? today : task.due_date,
      time: overdueDays > 0 ? undefined : task.due_time ?? undefined,
      overdue: overdueDays > 0,
      note: overdueDays > 0 ? `逾期 ${overdueDays} 天` : undefined,
    });
  }

  for (const event of sources.events) {
    if (event.end_date < today || event.start_date > last) continue;
    const running = event.start_date < today;
    items.push({
      key: `event:${event.id}`, kind: 'event', title: event.title,
      date: running ? today : event.start_date,
      time: event.all_day || running ? undefined : event.start_time ?? undefined,
      note: running ? `進行中，到 ${event.end_date.slice(5).replace('-', '/')}` : event.location ?? undefined,
    });
  }

  for (const event of sources.deviceEvents) {
    if (event.isLinkedToLumi) continue; // already listed as a Lumi task or event
    const start = new Date(event.startDate);
    // All-day device events are stored at UTC midnight.
    const day = event.allDay ? event.startDate.slice(0, 10) : localDay(start);
    if (day < today || day > last) continue;
    items.push({
      key: `device:${event.id}:${event.startDate}`, kind: 'device', targetId: event.id, title: event.title, date: day,
      time: event.allDay ? undefined : `${pad(start.getHours())}:${pad(start.getMinutes())}`,
      note: event.location || undefined,
    });
  }

  for (const anniversary of sources.anniversaries) {
    const next = nextAnniversary(anniversary.date, today);
    if (!next || next.day > last) continue;
    items.push({
      key: `anniversary:${anniversary.id}`, kind: 'anniversary', title: anniversary.name, date: next.day,
      note: next.years > 0 ? `第 ${next.years} 年` : '紀念日',
    });
  }

  // A prediction with a ± spread covers several days; list it once, on its first day in range.
  const seenPredictions = new Set<string>();
  for (const projection of [...sources.projections].sort((a, b) => a.date.localeCompare(b.date))) {
    if (projection.kind !== 'next' || projection.date < today || projection.date > last) continue;
    const id = `${projection.moduleId}|${projection.label}`;
    if (seenPredictions.has(id)) continue;
    seenPredictions.add(id);
    items.push({
      key: `tracker:${id}`, kind: 'tracker', targetId: projection.moduleId,
      title: projection.label, date: projection.date, note: projection.moduleName,
    });
  }

  return items.sort((a, b) =>
    a.date.localeCompare(b.date)
    || Number(!!b.overdue) - Number(!!a.overdue)
    || Number(!!a.time) - Number(!!b.time)
    || (a.time ?? '').localeCompare(b.time ?? '')
    || a.title.localeCompare(b.title, 'zh-Hant'));
}

/** "今天" / "明天" / "週六 11/29". */
export function upcomingDayLabel(day: string, now = new Date()): string {
  const diff = daysBetween(localDay(now), day);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '後天';
  const [y, m, d] = day.split('-').map(Number);
  const weekday = '日一二三四五六'[new Date(y, m - 1, d).getDay()];
  return `週${weekday} ${m}/${d}`;
}
