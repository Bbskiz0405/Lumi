import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../services/widgetData';

export const LUMI_WIDGET_NAME = 'LumiOverview';
/** Opens the home screen with the input focused (handled by the `quick` param on the home tab). */
export const QUICK_ADD_URI = 'lumi://?quick=1';

const money = (value: number) => Math.round(value).toLocaleString('zh-TW');

function Figure({ label, value, color }: { label: string; value: string; color: `#${string}` }) {
  return (
    <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
      <TextWidget text={label} style={{ fontSize: 11, color: '#6D737A' }} />
      <TextWidget text={value} style={{ fontSize: 15, color, marginTop: 2 }} maxLines={1} truncate="END" />
    </FlexWidget>
  );
}

/** Home-screen summary: today's spending, this month, tasks due, and a one-tap "add" button. */
export function LumiOverviewWidget({ snapshot }: { snapshot: WidgetSnapshot | null }) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      accessibilityLabel="Lumi 總覽，點一下打開 Lumi"
      style={{
        height: 'match_parent', width: 'match_parent', flexDirection: 'column',
        backgroundColor: '#111111', borderRadius: 18, borderWidth: 1, borderColor: '#252525',
        paddingHorizontal: 16, paddingVertical: 12,
      }}
    >
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <TextWidget text={snapshot?.dateLabel ?? 'Lumi'} style={{ fontSize: 12, color: '#8C949C' }} />
        <TextWidget text="Lumi" style={{ fontSize: 12, color: '#55DDAA' }} />
      </FlexWidget>

      {snapshot ? (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', marginTop: 6 }}>
          <TextWidget text={`今日支出 ${money(snapshot.todayExpense)}`} style={{ fontSize: 22, color: '#FFFFFF' }} />
          <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', marginTop: 8 }}>
            <Figure label="本月支出" value={money(snapshot.monthExpense)} color="#FF6655" />
            <Figure label="本月結餘" value={money(snapshot.monthBalance)} color={snapshot.monthBalance >= 0 ? '#55DDAA' : '#FF6655'} />
            <Figure label="待辦" value={snapshot.dueTasks ? `${snapshot.dueTasks} 件` : '無'} color="#FF9944" />
          </FlexWidget>
          {snapshot.nextTask && (
            <TextWidget text={`下一件：${snapshot.nextTask}`} style={{ fontSize: 11, color: '#8C949C', marginTop: 6 }} maxLines={1} truncate="END" />
          )}
        </FlexWidget>
      ) : (
        <TextWidget text="打開 Lumi 載入資料" style={{ fontSize: 14, color: '#8C949C', marginTop: 10 }} />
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
