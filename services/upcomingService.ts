import { getDb } from './db';
import { getAnniversaries } from './anniversaryService';
import { getCalendarEventsForRange } from './calendarIntegrationService';
import { getTrackerProjections } from './trackerModuleService';
import { buildUpcoming, localDay, UpcomingItem, UpcomingSources } from '../utils/upcoming';

export const UPCOMING_DAYS = 7;

/** Reads every module for the home "即將到來" list. A failing source is skipped, never fatal. */
export async function getUpcoming(now = new Date(), days = UPCOMING_DAYS): Promise<UpcomingItem[]> {
  const db = await getDb();
  const today = localDay(now);
  const endDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const end = localDay(endDay);
  const safe = <T,>(promise: Promise<T>, fallback: T) => promise.catch(error => {
    console.warn('[upcomingService] source skipped:', error);
    return fallback;
  });

  const [tasks, events, deviceEvents, anniversaries, projections] = await Promise.all([
    safe(db.getAllAsync<UpcomingSources['tasks'][number]>(
      'SELECT id, title, due_date, due_time, completed FROM tasks WHERE completed = 0 AND due_date IS NOT NULL AND due_date < ?',
      [end]
    ), []),
    safe(db.getAllAsync<UpcomingSources['events'][number]>(
      'SELECT id, title, start_date, end_date, all_day, start_time, location FROM lumi_events WHERE end_date >= ? AND start_date < ?',
      [today, end]
    ), []),
    safe(getCalendarEventsForRange(new Date(now.getFullYear(), now.getMonth(), now.getDate()), endDay), []),
    safe(getAnniversaries(), []),
    safe(getTrackerProjections(today, end, now), []),
  ]);

  return buildUpcoming({ tasks, events, deviceEvents, anniversaries, projections }, now, days);
}
