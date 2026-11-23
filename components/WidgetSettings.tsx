import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getWidgetOpacity, saveWidgetOpacity, WIDGET_OPACITY_LEVELS } from '../services/widgetData';
import { updateLumiWidget } from '../services/widgetService';
import { widgetBackground } from '../widgets/LumiOverviewWidget';

/** Sidebar section for the home-screen widget: background opacity with a live preview. */
export default function WidgetSettings() {
  const [opacity, setOpacity] = useState(100);
  const busy = useRef(false);

  useEffect(() => { getWidgetOpacity().then(setOpacity).catch(() => setOpacity(100)); }, []);

  async function choose(next: number) {
    if (busy.current || next === opacity) return;
    busy.current = true;
    const previous = opacity;
    setOpacity(next);
    try {
      await saveWidgetOpacity(next);
      await updateLumiWidget();
    } catch {
      setOpacity(previous);
      Alert.alert('儲存失敗', '請稍後再試。');
    } finally {
      busy.current = false;
    }
  }

  const colors = widgetBackground(opacity);
  const shadow = opacity < 60 ? styles.shadow : null;
  return <ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.title}>背景透明度</Text>
    <Text style={styles.hint}>選完會馬上套用到桌面上的「Lumi 總覽」。背景較透明時，文字會加上淡淡陰影，避免被桌布吃掉。</Text>

    {/* Preview over a striped "wallpaper" so transparency is visible. */}
    <View style={styles.wallpaper}>
      <View style={[styles.stripe, { backgroundColor: '#3A5A7A' }]} />
      <View style={[styles.stripe, { backgroundColor: '#C9B37A' }]} />
      <View style={[styles.stripe, { backgroundColor: '#6A8F6A' }]} />
      <View style={[styles.preview, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <Text style={[styles.previewSmall, shadow]}>11/23 週一</Text>
        <Text style={[styles.previewBig, shadow]}>今日支出 340</Text>
        <Text style={[styles.previewSmall, shadow]}>本月支出 13,468 · 結餘 6,142</Text>
        <View style={styles.previewButton}><Text style={styles.previewButtonText}>＋ 記一筆</Text></View>
      </View>
    </View>

    <View style={styles.chips}>
      {WIDGET_OPACITY_LEVELS.map(level => {
        const active = level === opacity;
        return <TouchableOpacity key={level} style={[styles.chip, active && styles.chipActive]} onPress={() => void choose(level)}
          accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`背景不透明度 ${level}%`}>
          <Text style={[styles.chipText, active && styles.chipTextActive]}>{level === 0 ? '全透明' : `${level}%`}</Text>
        </TouchableOpacity>;
      })}
    </View>

    <Text style={[styles.title, { marginTop: 28 }]}>加到桌面</Text>
    <Text style={styles.hint}>長按桌面空白處 →「小工具」→ 找到 Lumi →「Lumi 總覽」→ 拖到桌面。點「＋ 記一筆」會直接打開輸入框。</Text>
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  title: { color: '#FFF', fontSize: 16, fontWeight: '300' },
  hint: { color: '#888', fontSize: 13, lineHeight: 20, marginTop: 8 },
  wallpaper: { marginTop: 16, borderRadius: 16, overflow: 'hidden', padding: 14, flexDirection: 'row', position: 'relative' },
  stripe: { flex: 1, height: 150 },
  preview: { position: 'absolute', left: 14, right: 14, top: 14, bottom: 14, borderRadius: 18, borderWidth: 1, padding: 12, justifyContent: 'space-between' },
  previewSmall: { color: '#C9CED3', fontSize: 11 },
  previewBig: { color: '#FFF', fontSize: 18, fontWeight: '300' },
  previewButton: { height: 26, borderRadius: 8, backgroundColor: '#55DDAA', alignItems: 'center', justifyContent: 'center' },
  previewButtonText: { color: '#0F0F0F', fontSize: 12 },
  shadow: { textShadowColor: '#000', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  chip: { minHeight: 40, minWidth: 64, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#303030', borderRadius: 8, paddingHorizontal: 12 },
  chipActive: { borderColor: '#55DDAA', backgroundColor: '#14221E' },
  chipText: { color: '#888', fontSize: 13 },
  chipTextActive: { color: '#55DDAA' },
});
