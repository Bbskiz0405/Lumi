import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import KeyboardSheet from '../ui/KeyboardSheet';
import { Debt, DebtDirection, DebtDraft } from '../../types/debt';
import { ExpenseCategoryMeta } from '../../types/finance';
import { formatAmount } from '../../utils/money';
import { describeDebt } from '../../utils/debtParse';
import { personKey, settlementItem } from '../../services/debtService';

export const OWED_TO_ME_COLOR = '#55DDAA';
export const I_OWE_COLOR = '#FF6655';

const DIRECTIONS: { value: DebtDirection; label: string }[] = [
  { value: 'owed_to_me', label: '別人欠我' },
  { value: 'i_owe', label: '我欠別人' },
];

function directionColor(direction: DebtDirection): string {
  return direction === 'owed_to_me' ? OWED_TO_ME_COLOR : I_OWE_COLOR;
}

/** 新增或編輯一筆欠款。editing 為 undefined 時關閉，null 為新增。 */
export function DebtFormSheet({ editing, people, initialPerson, onClose, onSubmit, onDelete }: {
  editing: Debt | null | undefined;
  people: string[];
  initialPerson?: string;
  onClose: () => void;
  onSubmit: (draft: DebtDraft, id: string | null) => Promise<void>;
  onDelete: (debt: Debt) => void;
}) {
  const [direction, setDirection] = useState<DebtDirection>('owed_to_me');
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (editing === undefined) return;
    setDirection(editing?.direction ?? 'owed_to_me');
    setPerson(editing?.person ?? initialPerson ?? '');
    setAmount(editing ? String(editing.amount) : '');
    setNote(editing?.note ?? '');
    setError('');
  }, [editing, initialPerson]);

  async function handleSubmit() {
    const value = parseFloat(amount);
    if (!person.trim()) return setError('請輸入對象');
    if (!Number.isFinite(value) || value <= 0) return setError('金額必須大於 0');
    setSubmitting(true);
    try {
      await onSubmit({ direction, person: person.trim(), amount: value, note: note.trim() }, editing?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存失敗，請稍後再試');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={editing !== undefined} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardSheet onBackdropPress={onClose}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{editing ? '編輯欠款' : '新增欠款'}</Text>
          <View style={styles.divider} />
          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.row}>
              {DIRECTIONS.map(option => {
                const active = option.value === direction;
                const color = directionColor(option.value);
                return (
                  <TouchableOpacity
                    key={option.value}
                    style={[styles.chip, active && { borderColor: color, backgroundColor: `${color}15` }]}
                    onPress={() => setDirection(option.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.chipText, active && { color }]}>{option.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>對象</Text>
            <TextInput
              style={styles.input}
              value={person}
              onChangeText={setPerson}
              placeholder="朋友名字"
              placeholderTextColor="#444"
              autoFocus={!editing && !initialPerson}
            />
            {people.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.peopleRow} keyboardShouldPersistTaps="handled">
                {people.map(name => (
                  <TouchableOpacity key={name} style={[styles.smallChip, personKey(name) === personKey(person) && styles.smallChipActive]} onPress={() => setPerson(name)}>
                    <Text style={[styles.smallChipText, personKey(name) === personKey(person) && styles.smallChipTextActive]}>{name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            <Text style={styles.label}>金額</Text>
            <TextInput
              style={styles.input}
              value={amount}
              onChangeText={value => setAmount(value.replace(/[^\d.]/g, ''))}
              placeholder="500"
              placeholderTextColor="#444"
              keyboardType="decimal-pad"
            />

            <Text style={styles.label}>說明（選填）</Text>
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={setNote}
              placeholder="例如：晚餐、電影票"
              placeholderTextColor="#444"
            />
            {!!error && <Text style={styles.error}>{error}</Text>}

            <View style={styles.actions}>
              {editing && (
                <TouchableOpacity style={styles.deleteBtn} onPress={() => onDelete(editing)}>
                  <Text style={styles.deleteText}>刪除</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
                <Text style={styles.cancelText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} disabled={submitting}>
                <Text style={styles.submitText}>{submitting ? '儲存中...' : '儲存'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardSheet>
    </Modal>
  );
}

/** 打勾還清：預設同時記一筆帳，還別人錢是支出（可選分類），別人還錢是額外收入。 */
export function SettleSheet({ debt, categories, defaultCategory, onClose, onConfirm }: {
  debt: Debt | null;
  categories: ExpenseCategoryMeta[];
  defaultCategory: string;
  onClose: () => void;
  onConfirm: (debt: Debt, record: boolean, category: string | null) => Promise<void>;
}) {
  const [record, setRecord] = useState(true);
  const [category, setCategory] = useState(defaultCategory);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!debt) return;
    setRecord(true);
    setCategory(defaultCategory);
    setError('');
  }, [debt, defaultCategory]);

  if (!debt) return null;
  const expense = debt.direction === 'i_owe';
  const color = directionColor(debt.direction);

  async function handleConfirm() {
    if (!debt) return;
    setSubmitting(true);
    try {
      await onConfirm(debt, record, expense ? category : null);
    } catch {
      setError('儲存失敗，請稍後再試');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardSheet onBackdropPress={onClose}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>標記為已還清</Text>
          <View style={styles.divider} />
          <View style={styles.body}>
            <Text style={styles.settleLine}>
              {describeDebt(debt)} <Text style={{ color }}>${formatAmount(debt.amount)}</Text>
              {debt.note ? <Text style={styles.settleNote}>　{debt.note}</Text> : null}
            </Text>

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>同時記到記帳</Text>
                <Text style={styles.switchHint}>
                  {record
                    ? `記一筆${expense ? '支出' : '額外收入'}「${settlementItem(debt)}」$${formatAmount(debt.amount)}`
                    : '只標記還清，不動記帳'}
                </Text>
              </View>
              <Switch value={record} onValueChange={setRecord} trackColor={{ true: `${color}88`, false: '#2A2A2A' }} thumbColor={record ? color : '#666'} />
            </View>

            {record && expense && (
              <>
                <Text style={styles.label}>支出分類</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.peopleRow}>
                  {categories.map(meta => {
                    const active = meta.value === category;
                    return (
                      <TouchableOpacity
                        key={meta.value}
                        style={[styles.smallChip, active && { borderColor: meta.color, backgroundColor: `${meta.color}20` }]}
                        onPress={() => setCategory(meta.value)}
                      >
                        <Text style={[styles.smallChipText, active && { color: meta.color }]}>{meta.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}
            {!!error && <Text style={styles.error}>{error}</Text>}

            <View style={styles.actions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
                <Text style={styles.cancelText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleConfirm} disabled={submitting}>
                <Text style={styles.submitText}>{submitting ? '處理中...' : '已還清'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardSheet>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: '#111111',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderColor: '#3A3A3A',
    maxHeight: '85%',
  },
  sheetTitle: { padding: 20, paddingBottom: 12, color: '#FFFFFF', fontSize: 16, fontWeight: '300', letterSpacing: 1 },
  divider: { height: 1, backgroundColor: '#3A3A3A' },
  body: { padding: 16 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: {
    flex: 1, minHeight: 40, justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 8, backgroundColor: '#161616',
  },
  chipText: { color: '#666', fontSize: 14 },
  label: { color: '#555', fontSize: 12, letterSpacing: 1, marginBottom: 8, marginTop: 4 },
  input: {
    borderWidth: 1, borderColor: '#3A3A3A', borderRadius: 8, padding: 12,
    color: '#FFFFFF', fontSize: 15, marginBottom: 8, backgroundColor: '#161616',
  },
  peopleRow: { gap: 8, paddingBottom: 10 },
  smallChip: {
    minHeight: 32, justifyContent: 'center', paddingHorizontal: 12,
    borderWidth: 1, borderColor: '#2A2A2A', borderRadius: 16, backgroundColor: '#161616',
  },
  smallChipActive: { borderColor: '#AAAAAA' },
  smallChipText: { color: '#777', fontSize: 13 },
  smallChipTextActive: { color: '#FFFFFF' },
  error: { color: '#FF4444', fontSize: 12, marginBottom: 8, marginLeft: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: 8, marginBottom: 24, gap: 12 },
  deleteBtn: { borderWidth: 1, borderColor: '#3A1010', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 10, marginRight: 'auto' },
  deleteText: { color: '#FF6666', fontSize: 14 },
  cancelBtn: { borderWidth: 1, borderColor: '#3A3A3A', borderRadius: 8, paddingHorizontal: 20, paddingVertical: 10 },
  cancelText: { color: '#888', fontSize: 14 },
  submitBtn: { backgroundColor: '#FFFFFF', borderRadius: 8, paddingHorizontal: 20, paddingVertical: 10 },
  submitText: { color: '#0F0F0F', fontSize: 14, fontWeight: '500' },
  settleLine: { color: '#E8EAED', fontSize: 16, fontWeight: '300', marginBottom: 16 },
  settleNote: { color: '#666', fontSize: 13 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  switchTitle: { color: '#E8EAED', fontSize: 14 },
  switchHint: { color: '#555', fontSize: 12, marginTop: 2 },
});
