import React, { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import TechIcon from '../components/ui/TechIcon';
import { DebtFormSheet, I_OWE_COLOR, OWED_TO_ME_COLOR, SettleSheet } from '../components/finance/DebtSheets';
import {
  createDebt,
  deleteDebt,
  getDebts,
  getRecentDebtPeople,
  personKey,
  settleDebt,
  summarizeDebts,
  unsettleDebt,
  updateDebt,
} from '../services/debtService';
import { getExpenseCategories } from '../services/financeService';
import { guessExpenseCategory } from '../services/classificationService';
import { onFinanceChanged } from '../services/financeEvents';
import { useCalendar } from '../contexts/CalendarContext';
import { Debt, DebtDraft } from '../types/debt';
import { ExpenseCategoryMeta } from '../types/finance';
import { formatAmount } from '../utils/money';

function shortDate(iso: string): string {
  return iso.slice(5, 10).replace('-', '/');
}

function netText(net: number): { text: string; color: string } {
  if (net > 0) return { text: `欠你 $${formatAmount(net)}`, color: OWED_TO_ME_COLOR };
  if (net < 0) return { text: `你欠 $${formatAmount(-net)}`, color: I_OWE_COLOR };
  return { text: '互不相欠', color: '#666' };
}

/** 欠款明細：未還的依人分組，打勾還清；已還的可以取消還清或刪除。 */
export default function DebtsScreen() {
  const params = useLocalSearchParams<{ add?: string }>();
  const { bumpRefresh } = useCalendar();
  const [tab, setTab] = useState<'open' | 'settled'>('open');
  const [open, setOpen] = useState<Debt[]>([]);
  const [settled, setSettled] = useState<Debt[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [categories, setCategories] = useState<ExpenseCategoryMeta[]>([]);
  const [editing, setEditing] = useState<Debt | null | undefined>(params.add ? null : undefined);
  const [newPerson, setNewPerson] = useState<string | undefined>(undefined);
  const [settling, setSettling] = useState<Debt | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    setLoadError(false);
    const [nextOpen, nextSettled, nextPeople, nextCategories] = await Promise.all([
      getDebts(false), getDebts(true), getRecentDebtPeople(), getExpenseCategories(),
    ]);
    setOpen(nextOpen);
    setSettled(nextSettled);
    setPeople(nextPeople);
    setCategories(nextCategories);
  }, []);

  useFocusEffect(useCallback(() => {
    load().catch(error => {
      console.error('[Debts] load failed:', error);
      setLoadError(true);
    });
  }, [load]));

  const summary = useMemo(() => summarizeDebts(open), [open]);
  const groups = useMemo(() => summary.people.map(balance => ({
    ...balance,
    debts: open.filter(debt => personKey(debt.person) === personKey(balance.person)),
  })), [summary, open]);

  async function refreshAfter(changeFinance: boolean) {
    if (changeFinance) onFinanceChanged();
    bumpRefresh();
    await load().catch(() => setLoadError(true));
  }

  async function handleSubmit(draft: DebtDraft, id: string | null) {
    if (id) await updateDebt(id, draft);
    else await createDebt(draft);
    setEditing(undefined);
    setNewPerson(undefined);
    await refreshAfter(false);
  }

  function confirmDelete(debt: Debt) {
    Alert.alert('刪除欠款', `刪除「${debt.person} $${formatAmount(debt.amount)}」？${debt.transaction_id ? '已記的帳會保留。' : ''}`, [
      { text: '取消', style: 'cancel' },
      {
        text: '刪除', style: 'destructive', onPress: async () => {
          try { await deleteDebt(debt.id); }
          catch { Alert.alert('刪除失敗', '請稍後再試。'); return; }
          setEditing(undefined);
          await refreshAfter(false);
        },
      },
    ]);
  }

  async function handleSettle(debt: Debt, record: boolean, category: string | null) {
    await settleDebt(debt.id, { record, category });
    setSettling(null);
    await refreshAfter(record);
  }

  function openSettled(debt: Debt) {
    Alert.alert(`${debt.person} $${formatAmount(debt.amount)}`, debt.transaction_id ? '取消還清會一併刪掉當時記的那筆帳。' : undefined, [
      { text: '關閉', style: 'cancel' },
      {
        text: '取消還清', onPress: async () => {
          try { await unsettleDebt(debt.id); }
          catch { Alert.alert('操作失敗', '請稍後再試。'); return; }
          await refreshAfter(!!debt.transaction_id);
        },
      },
      { text: '刪除', style: 'destructive', onPress: () => confirmDelete(debt) },
    ]);
  }

  const settleCategory = settling?.note ? guessExpenseCategory(settling.note) : 'other';
  const defaultCategory = categories.some(meta => meta.value === settleCategory) ? settleCategory : 'other';

  return (
    <View style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {loadError && <Text style={styles.error}>讀取失敗，請稍後再試。</Text>}

        <View style={styles.summary}>
          <View style={styles.summaryCell}>
            <Text style={styles.summaryLabel}>別人欠我</Text>
            <Text style={[styles.summaryValue, { color: OWED_TO_ME_COLOR }]}>${formatAmount(summary.owedToMe)}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCell}>
            <Text style={styles.summaryLabel}>我欠別人</Text>
            <Text style={[styles.summaryValue, { color: I_OWE_COLOR }]}>${formatAmount(summary.iOwe)}</Text>
          </View>
        </View>

        <View style={styles.tabs}>
          {([['open', `未還 ${open.length}`], ['settled', `已還 ${settled.length}`]] as const).map(([value, label]) => (
            <TouchableOpacity key={value} style={[styles.tab, tab === value && styles.tabActive]} onPress={() => setTab(value)}>
              <Text style={[styles.tabText, tab === value && styles.tabTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.addBtn} onPress={() => { setNewPerson(undefined); setEditing(null); }} accessibilityLabel="新增欠款">
            <TechIcon name="plus" size={16} color="#FFFFFF" />
            <Text style={styles.addText}>新增</Text>
          </TouchableOpacity>
        </View>

        {tab === 'open' && (groups.length === 0 ? (
          <Text style={styles.empty}>目前沒有未還的欠款{'\n'}首頁可以直接打「小明欠我200」或「我欠小華150 晚餐」</Text>
        ) : groups.map(group => {
          const net = netText(group.net);
          return (
            <View key={group.person} style={styles.card}>
              <TouchableOpacity
                style={styles.personRow}
                onPress={() => { setNewPerson(group.person); setEditing(null); }}
                accessibilityLabel={`新增 ${group.person} 的欠款`}
              >
                <Text style={styles.person}>{group.person}</Text>
                <Text style={[styles.net, { color: net.color }]}>{net.text}</Text>
              </TouchableOpacity>
              {group.debts.map(debt => {
                const color = debt.direction === 'owed_to_me' ? OWED_TO_ME_COLOR : I_OWE_COLOR;
                return (
                  <View key={debt.id} style={styles.debtRow}>
                    <TouchableOpacity
                      style={[styles.check, { borderColor: color }]}
                      onPress={() => setSettling(debt)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="checkbox"
                      accessibilityLabel="標記已還清"
                    />
                    <TouchableOpacity style={styles.debtMain} onPress={() => setEditing(debt)} accessibilityLabel="編輯欠款">
                      <Text style={styles.debtNote} numberOfLines={1}>{debt.note || (debt.direction === 'owed_to_me' ? '借出／代墊' : '借入／對方代墊')}</Text>
                      <Text style={styles.debtDate}>{shortDate(debt.created_at)}</Text>
                    </TouchableOpacity>
                    <Text style={[styles.debtAmount, { color }]}>
                      {debt.direction === 'owed_to_me' ? '欠你' : '你欠'} ${formatAmount(debt.amount)}
                    </Text>
                  </View>
                );
              })}
            </View>
          );
        }))}

        {tab === 'settled' && (settled.length === 0 ? (
          <Text style={styles.empty}>還沒有已還清的紀錄</Text>
        ) : (
          <View style={styles.card}>
            {settled.map(debt => (
              <TouchableOpacity key={debt.id} style={styles.debtRow} onPress={() => openSettled(debt)}>
                <View style={[styles.check, styles.checkDone]}><Text style={styles.checkMark}>✓</Text></View>
                <View style={styles.debtMain}>
                  <Text style={styles.debtNote} numberOfLines={1}>
                    {debt.direction === 'owed_to_me' ? `${debt.person}還你` : `你還${debt.person}`}{debt.note ? `・${debt.note}` : ''}
                  </Text>
                  <Text style={styles.debtDate}>
                    {shortDate(debt.settled_at ?? debt.created_at)} 還清{debt.transaction_id ? '・已記帳' : ''}
                  </Text>
                </View>
                <Text style={styles.settledAmount}>${formatAmount(debt.amount)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </ScrollView>

      <DebtFormSheet
        editing={editing}
        people={people}
        initialPerson={newPerson}
        onClose={() => { setEditing(undefined); setNewPerson(undefined); }}
        onSubmit={handleSubmit}
        onDelete={confirmDelete}
      />
      <SettleSheet
        debt={settling}
        categories={categories}
        defaultCategory={defaultCategory}
        onClose={() => setSettling(null)}
        onConfirm={handleSettle}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0F0F0F' },
  scroll: { padding: 16, paddingBottom: 48 },
  error: { color: '#CC7777', fontSize: 12, marginBottom: 12 },
  summary: {
    flexDirection: 'row', backgroundColor: '#111111', borderRadius: 12,
    borderWidth: 1, borderColor: '#252525', paddingVertical: 16, marginBottom: 16,
  },
  summaryCell: { flex: 1, alignItems: 'center', gap: 4 },
  summaryDivider: { width: 1, backgroundColor: '#252525' },
  summaryLabel: { color: '#5B6169', fontSize: 11, letterSpacing: 1 },
  summaryValue: { fontSize: 22, fontWeight: '300' },
  tabs: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  tab: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: '#2A2A2A' },
  tabActive: { borderColor: '#AAAAAA', backgroundColor: '#1A1A1A' },
  tabText: { color: '#666', fontSize: 13 },
  tabTextActive: { color: '#FFFFFF' },
  addBtn: {
    marginLeft: 'auto', minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: '#3A3A3A',
  },
  addText: { color: '#FFFFFF', fontSize: 13 },
  empty: { color: '#555', fontSize: 13, textAlign: 'center', lineHeight: 22, marginTop: 32 },
  card: {
    backgroundColor: '#111111', borderRadius: 12, borderWidth: 1, borderColor: '#252525',
    paddingHorizontal: 16, paddingVertical: 4, marginBottom: 12,
  },
  personRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderBottomWidth: 1, borderBottomColor: '#1E1E1E' },
  person: { color: '#FFFFFF', fontSize: 15, fontWeight: '400', flex: 1 },
  net: { fontSize: 13 },
  debtRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5 },
  checkDone: { borderColor: '#444', backgroundColor: '#1E1E1E', alignItems: 'center', justifyContent: 'center' },
  checkMark: { color: '#888', fontSize: 12 },
  debtMain: { flex: 1, paddingVertical: 8 },
  debtNote: { color: '#CCCCCC', fontSize: 14, fontWeight: '300' },
  debtDate: { color: '#4A4F55', fontSize: 11, marginTop: 2 },
  debtAmount: { fontSize: 13 },
  settledAmount: { color: '#666', fontSize: 13 },
});
