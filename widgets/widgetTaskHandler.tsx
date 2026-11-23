import React from 'react';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { getWidgetSnapshot } from '../services/widgetData';
import { LumiOverviewWidget, LUMI_WIDGET_NAME } from './LumiOverviewWidget';

/** Runs in a headless JS task (the app may be closed): read SQLite and draw the widget. */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps): Promise<void> {
  if (props.widgetInfo.widgetName !== LUMI_WIDGET_NAME) return;
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED': {
      const snapshot = await getWidgetSnapshot().catch(() => null);
      props.renderWidget(<LumiOverviewWidget snapshot={snapshot} />);
      break;
    }
    default:
      // OPEN_APP / OPEN_URI clicks are handled natively; nothing to do on delete.
      break;
  }
}
