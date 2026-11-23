import { syncBookkeepingReminders } from './notificationService';
import { updateLumiWidget } from './widgetService';

/**
 * Call after any bookkeeping change (add, edit, delete, import). Side effects are best-effort and
 * never block or fail the change itself.
 */
export function onFinanceChanged(): void {
  void syncBookkeepingReminders().catch(error => console.error('[financeEvents] reminder sync failed:', error));
  void updateLumiWidget();
}
