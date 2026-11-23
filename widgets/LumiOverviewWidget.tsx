import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../services/widgetData';

export const LUMI_WIDGET_NAME = 'LumiOverview';
/** Opens the home screen with the input focused (handled by the `quick` param on the home tab). */
export const QUICK_ADD_URI = 'lumi://?quick=1';

type Rgba = `rgba(${number}, ${number}, ${number}, ${number})`;
type Shadow = { textShadowColor?: `#${string}`; textShadowRadius?: number; textShadowOffset?: { width: number; height: number } };

const money = (value: number) => Math.round(value).toLocaleString('zh-TW');

/** Background and border at the chosen opacity (0–100). */
export function widgetBackground(opacity: number): { background: Rgba; border: Rgba } {
  const alpha = Math.max(0, Math.min(100, opacity)) / 100;
  return { background: `rgba(17, 17, 17, ${alpha})`, border: `rgba(37, 37, 37, ${alpha})` };
}

/**
 * Over a see-through background a light wallpaper can swallow the text, so add a soft shadow.
 * Returns no keys at all when solid: the library draws a default shadow if the keys merely exist.
 */
export function widgetTextShadow(opacity: number): Shadow {
  return opacity < 60 ? { textShadowColor: '#000000', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } } : {};
}

function Figure({ label, value, color, shadow }: { label: string; value: string; color: `#${string}`; shadow: Shadow }) {
  return (
    <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
      <TextWidget text={label} style={{ fontSize: 11, color: '#8C949C', ...shadow }} />
      <TextWidget text={value} style={{ fontSize: 15, color, marginTop: 2, ...shadow }} maxLines={1} truncate="END" />
    </FlexWidget>
  );
}

/** Home-screen summary: today's spending, this month, tasks due, and a one-tap "add" button. */
export function LumiOverviewWidget({ snapshot, opacity = 100 }: { snapshot: WidgetSnapshot | null; opacity?: number }) {
  const colors = widgetBackground(opacity);
  const shadow = widgetTextShadow(opacity);
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      accessibilityLabel="Lumi 總覽，點一下打開 Lumi"
      style={{
        height: 'match_parent', width: 'match_parent', flexDirection: 'column',
        backgroundColor: colors.background, borderRadius: 18, borderWidth: 1, borderColor: colors.border,
        paddingHorizontal: 16, paddingVertical: 12,
      }}
    >
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <TextWidget text={snapshot?.dateLabel ?? 'Lumi'} style={{ fontSize: 12, color: '#C9CED3', ...shadow }} />
        <TextWidget text="Lumi" style={{ fontSize: 12, color: '#55DDAA', ...shadow }} />
      </FlexWidget>

      {snapshot ? (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', marginTop: 6 }}>
          <TextWidget text={`今日支出 ${money(snapshot.todayExpense)}`} style={{ fontSize: 22, color: '#FFFFFF', ...shadow }} />
          <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', marginTop: 8 }}>
            <Figure label="本月支出" value={money(snapshot.monthExpense)} color="#FF6655" shadow={shadow} />
            <Figure label="本月結餘" value={money(snapshot.monthBalance)} color={snapshot.monthBalance >= 0 ? '#55DDAA' : '#FF6655'} shadow={shadow} />
            <Figure label="待辦" value={snapshot.dueTasks ? `${snapshot.dueTasks} 件` : '無'} color="#FF9944" shadow={shadow} />
          </FlexWidget>
          {snapshot.nextTask && (
            <TextWidget text={`下一件：${snapshot.nextTask}`} style={{ fontSize: 11, color: '#C9CED3', marginTop: 6, ...shadow }} maxLines={1} truncate="END" />
          )}
        </FlexWidget>
      ) : (
        <TextWidget text="打開 Lumi 載入資料" style={{ fontSize: 14, color: '#C9CED3', marginTop: 10, ...shadow }} />
      )}

      <FlexWidget style={{ flex: 1 }} />
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: QUICK_ADD_URI }}
        accessibilityLabel="記一筆"
        style={{
          width: 'match_parent', height: 36, marginTop: 8, borderRadius: 10, backgroundColor: '#55DDAA',
          flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
        }}
      >
        <TextWidget text="＋ 記一筆" style={{ fontSize: 14, color: '#0F0F0F' }} />
      </FlexWidget>
    </FlexWidget>
  );
}
