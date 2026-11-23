import React from 'react';
import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { getWidgetOpacity, getWidgetSnapshot } from './widgetData';
import { LumiOverviewWidget, LUMI_WIDGET_NAME } from '../widgets/LumiOverviewWidget';

/** Redraw every Lumi widget on the home screen. Best-effort: never throws, no-op off Android. */
export async function updateLumiWidget(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const [snapshot, opacity] = await Promise.all([getWidgetSnapshot(), getWidgetOpacity().catch(() => 100)]);
    await requestWidgetUpdate({
      widgetName: LUMI_WIDGET_NAME,
      renderWidget: () => React.createElement(LumiOverviewWidget, { snapshot, opacity }),
    });
  } catch (error) {
    console.error('[widget] update failed:', error);
  }
}
