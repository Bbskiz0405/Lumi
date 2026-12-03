import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { DebtSummary } from '../../../types/debt';
import { formatAmount } from '../../../utils/money';
import { I_OWE_COLOR, OWED_TO_ME_COLOR } from '../DebtSheets';

const PREVIEW = 3;

/** 財務頁的欠款摘要：兩個總數加前幾位，點了進欠款頁。 */
export default function DebtOverview({ summary, onOpen, onAdd }: {
  summary: DebtSummary;
  onOpen: () => void;
  onAdd: () => void;
}) {
  if (summary.people.length === 0) {
    return (
      <TouchableOpacity style={styles.empty} onPress={onAdd} accessibilityRole="button">
        <Text style={styles.emptyText}>沒有未還的欠款，點此新增</Text>
      </TouchableOpacity>
    );
  }
  const rest = summary.people.length - PREVIEW;
  return (
    <TouchableOpacity onPress={onOpen} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="查看欠款明細">
      <View style={styles.totals}>
        <View style={styles.cell}>
          <Text style={styles.label}>別人欠我</Text>
          <Text style={[styles.value, { color: OWED_TO_ME_COLOR }]}>${formatAmount(summary.owedToMe)}</Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.label}>我欠別人</Text>
          <Text style={[styles.value, { color: I_OWE_COLOR }]}>${formatAmount(summary.iOwe)}</Text>
        </View>
      </View>
      {summary.people.slice(0, PREVIEW).map(person => (
        <View key={person.person} style={styles.row}>
          <Text style={styles.person} numberOfLines={1}>{person.person}</Text>
          <Text style={[styles.net, { color: person.net >= 0 ? OWED_TO_ME_COLOR : I_OWE_COLOR }]}>
            {person.net === 0 ? '互不相欠' : person.net > 0 ? `欠你 $${formatAmount(person.net)}` : `你欠 $${formatAmount(-person.net)}`}
          </Text>
        </View>
      ))}
      {rest > 0 && <Text style={styles.more}>還有 {rest} 人 ›</Text>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  empty: { paddingVertical: 8, alignItems: 'center' },
  emptyText: { color: '#5B6169', fontSize: 12 },
  totals: { flexDirection: 'row', marginBottom: 8 },
  cell: { flex: 1, gap: 2 },
  label: { color: '#5B6169', fontSize: 11 },
  value: { fontSize: 20, fontWeight: '300' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 32, borderTopWidth: 1, borderTopColor: '#1A1A1A' },
  person: { color: '#CCCCCC', fontSize: 13, flex: 1 },
  net: { fontSize: 12 },
  more: { color: '#666', fontSize: 12, marginTop: 6, textAlign: 'right' },
});
