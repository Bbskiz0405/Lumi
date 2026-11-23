import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import {
  BookkeepingReminderSettings,
  DEFAULT_BOOKKEEPING_REMINDER,
  getBookkeepingReminderSettings,
  saveBookkeepingReminderSettings,
} from '../services/bookkeepingReminderService';
import { ensureBookkeepingReminderPermission, syncBookkeepingReminders } from '../services/notificationService';

const TIMES = [19, 20, 21, 22, 23];

/** Sidebar section for the "haven't logged today" reminder. */
export default function ReminderSettings() {
  const [settings, setSettings] = useState<BookkeepingReminderSettings>(DEFAULT_BOOKKEEPING_REMINDER);
  const [loaded, setLoaded] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    getBookkeepingReminderSettings()
      .then(setSettings)
      .catch(() => setSettings(DEFAULT_BOOKKEEPING_REMINDER))
      .finally(() => setLoaded(true));
  }, []);

  async function apply(next: BookkeepingReminderSettings) {
    if (busy.current) return;
    busy.current = true;
    try {
      if (next.enabled && !settings.enabled && !(await ensureBookkeepingReminderPermission())) {
        Alert.alert('需要通知權限', '請到系統設定允許 Lumi 傳送通知，才能收到記帳提醒。');
        return;
      }
      await saveBookkeepingReminderSettings(next);
      setSettings(next);
      await syncBookkeepingReminders();
    } catch {
      Alert.alert('儲存失敗', '請稍後再試。');
    } finally {
      busy.current = false;
    }
  }

  const time = `${settings.hour}:${String(settings.minute).padStart(2, '0')}`;
  return <ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.title}>記帳提醒</Text>
    <Text style={styles.hint}>當天還沒記任何一筆帳時，在你選的時間提醒一次；已經記過就不會吵你。</Text>
    <View style={styles.row}>
      <Text style={styles.label}>每天提醒</Text>
      <Switch
        disabled={!loaded}
        value={settings.enabled}
        onValueChange={enabled => void apply({ ...settings, enabled })}
        trackColor={{ true: '#55DDAA55', false: '#2A2A2A' }}
        thumbColor={settings.enabled ? '#55DDAA' : '#777'}
        accessibilityLabel="每天記帳提醒"
      />
    </View>
    <Text style={[styles.label, { marginTop: 18 }]}>提醒時間</Text>
    <View style={styles.chips}>
      {TIMES.map(hour => {
        const active = settings.hour === hour && settings.minute === 0;
        return <TouchableOpacity key={hour} disabled={!loaded} style={[styles.chip, active && styles.chipActive]}
          onPress={() => void apply({ ...settings, hour, minute: 0 })}
          accessibilityRole="button" accessibilityState={{ selected: active }}>
          <Text style={[styles.chipText, active && styles.chipTextActive]}>{hour}:00</Text>
        </TouchableOpacity>;
      })}
    </View>
    <Text style={styles.note}>
      {settings.enabled ? `已開啟：每天 ${time}。` : '目前關閉。'}提醒會先排好未來 7 天，每次開 App 或記帳時自動更新；超過一週沒開 App 就會暫停，直到下次打開。
    </Text>
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  title: { color: '#FFF', fontSize: 18, fontWeight: '300' },
  hint: { color: '#888', fontSize: 13, lineHeight: 20, marginTop: 8, marginBottom: 18 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  label: { color: '#DDD', fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { minHeight: 40, minWidth: 64, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#303030', borderRadius: 8, paddingHorizontal: 12 },
  chipActive: { borderColor: '#55DDAA', backgroundColor: '#14221E' },
  chipText: { color: '#888', fontSize: 13 },
  chipTextActive: { color: '#55DDAA' },
  note: { color: '#666', fontSize: 12, lineHeight: 18, marginTop: 18 },
});
