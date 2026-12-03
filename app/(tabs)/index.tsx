import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Text,
  ScrollView,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { createTask } from '../../services/taskService';
import { createNote } from '../../services/noteService';
import { Anniversary, ANNIVERSARY_CATEGORY, formatAnniversary, parseAnniversaryInput } from '../../services/anniversaryService';
import {
  createCategoryMeta,
  createTransaction,
  DEFAULT_EXPENSE_CATEGORIES,
  getExpenseCategories,
  saveExpenseCategories,
} from '../../services/financeService';
import {
  classifyWithHabits,
  classifyByKeywords,
  saveEntry,
  rollbackEntry,
  ClassificationResult,
  parseMultipleTransactions,
  extractItemName,
  getLearnedCategory,
  parseFinanceDate,
  canSkipAI,
  explicitTransactionType,
} from '../../services/classificationService';
import { classifyTextWithAI } from '../../services/geminiService';
import { ClassifiedType } from '../../types/entry';
import { getRecentActivity, RecentItem } from '../../services/recentService';
import { useCalendar } from '../../contexts/CalendarContext';
import SidebarDrawer from '../../components/SidebarDrawer';
import TasksModule from '../../components/modules/TasksModule';
import CalendarModule from '../../components/modules/CalendarModule';
import FinanceModule from '../../components/modules/FinanceModule';
import NotesModule from '../../components/modules/NotesModule';
import IconButton from '../../components/ui/IconButton';
import TechIcon, { TechIconName } from '../../components/ui/TechIcon';
import { getTrackerHighlights, getTrackerModules, matchingTrackerModules } from '../../services/trackerModuleService';
import { TrackerHighlight } from '../../services/trackerInsightService';
import { onFinanceChanged } from '../../services/financeEvents';
import { dateForTimeOnly, parseTaskRelativeDate, parseTaskTime } from '../../utils/taskTime';
import { NotificationPermissionError } from '../../services/notificationService';
import { getUpcoming } from '../../services/upcomingService';
import { openDeviceCalendarEvent } from '../../services/calendarIntegrationService';
import { UpcomingItem, UpcomingKind, upcomingDayLabel } from '../../utils/upcoming';
import { describeDebt, parseDebtInput } from '../../utils/debtParse';
import { createDebt } from '../../services/debtService';
import { DebtDraft } from '../../types/debt';
import { formatAmount } from '../../utils/money';

function formatDate(): string {
  const now = new Date();
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return `${now.getMonth() + 1}月${now.getDate()}日  星期${weekdays[now.getDay()]}`;
}

const TYPE_CONFIG: Record<string, { label: string; icon: TechIconName; color: string }> = {
  TASK: { label: '任務', icon: 'check-square', color: '#FF9944' },
  FINANCE: { label: '記帳', icon: 'wallet', color: '#55DDAA' },
  IDEA: { label: '筆記', icon: 'file-text', color: '#88AAFF' },
  GOAL: { label: '目標', icon: 'activity', color: '#FF88BB' },
  UNCERTAIN: { label: '未分類', icon: 'info', color: '#666666' },
};

const RECENT_TYPE_CONFIG: Record<string, { icon: TechIconName; color: string }> = {
  task: { icon: 'check-square', color: '#FF9944' },
  finance: { icon: 'wallet', color: '#55DDAA' },
  note: { icon: 'file-text', color: '#88AAFF' },
};

const SELECTABLE_TYPES: ClassifiedType[] = ['TASK', 'FINANCE', 'IDEA'];
function canSaveClassification(text: string, result: ClassificationResult): boolean {
  if (result.type !== 'FINANCE') return true;
  if (parseMultipleTransactions(text).length >= 2) return true;
  const amount = result.parsed?.amount;
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0;
}

const DEFAULT_TASK_REMINDER_MINUTES = 30;

const UPCOMING_PREVIEW = 5;
const UPCOMING_CONFIG: Record<UpcomingKind, { icon: TechIconName; color: string; label: string }> = {
  task: { icon: 'check-square', color: '#FF9944', label: '待辦' },
  event: { icon: 'calendar', color: '#88AAFF', label: '行程' },
  device: { icon: 'calendar', color: '#88AAFF', label: '手機行事曆' },
  anniversary: { icon: 'target', color: '#FF88BB', label: '紀念日' },
  tracker: { icon: 'activity', color: '#C9A0FF', label: '推算' },
};

const INCOME_KIND_OPTIONS: { value: 'fixed' | 'extra'; label: string }[] = [
  { value: 'extra', label: '額外收入' },
  { value: 'fixed', label: '固定收入' },
];

function timeAgo(isoStr: string): string {
  const diff = Date.now() - new Date(isoStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return '剛剛';
  if (mins < 60) return `${mins} 分鐘前`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} 小時前`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} 天前`;
  return `${Math.floor(days / 7)} 週前`;
}

export default function HomeScreen() {
  const router = useRouter();
  const { bumpRefresh, refreshKey: globalRefreshKey } = useCalendar();
  const [text, setText] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [classification, setClassification] = useState<ClassificationResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [classifying, setClassifying] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackOpacity] = useState(new Animated.Value(0));
  const [recentItems, setRecentItems] = useState<RecentItem[]>([]);
  const [highlights, setHighlights] = useState<TrackerHighlight[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [classifySource, setClassifySource] = useState<'ai' | 'local'>('local');
  const [expenseCategories, setExpenseCategories] = useState<Awaited<ReturnType<typeof getExpenseCategories>>>([]);
  const sourceRef = useRef<'ai' | 'local'>('local');
  const [lastSaved, setLastSaved] = useState<{ entryId: string; message: string } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [amountText, setAmountText] = useState('');
  const [upcoming, setUpcoming] = useState<UpcomingItem[]>([]);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  // 金額欄跟著判斷結果走，但使用者打到一半（如「12.」）不被覆蓋。
  const parsedAmount = classification?.parsed?.amount;
  useEffect(() => {
    setAmountText(prev => (prev !== '' && Number(prev) === parsedAmount) ? prev : parsedAmount ? String(parsedAmount) : '');
  }, [parsedAmount, classification?.type]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setRefreshKey(k => k + 1);
      getRecentActivity(5)
        .then(items => {
          if (active) setRecentItems(items);
        })
        .catch(err => console.error('[HomeScreen] recent activity failed:', err));
      getTrackerHighlights()
        .then(items => {
          if (active) setHighlights(items);
        })
        .catch(() => {
          if (active) setHighlights([]);
        });
      getUpcoming()
        .then(items => {
          if (active) setUpcoming(items);
        })
        .catch(() => {
          if (active) setUpcoming([]);
        });
      return () => {
        active = false;
      };
    }, [globalRefreshKey])
  );

  async function handleClassify() {
    const trimmed = text.trim();
    if (!trimmed) return;

    setClassifying(true);
    let result: ClassificationResult | null = null;

    try {
      let anniversary: Anniversary | null;
      try { anniversary = parseAnniversaryInput(trimmed); }
      catch (error) {
        showFeedback(error instanceof Error ? error.message : '紀念日日期無效', false);
        return;
      }
      if (anniversary) {
        sourceRef.current = 'local';
        setClassifySource('local');
        await doSave(trimmed, { type: 'IDEA', confidence: 'high' }, anniversary);
        return;
      }
      // 「小明欠我200」「我欠小華150 晚餐」是欠款，不是收支：另記一本，還清時才記帳。
      const debt = parseDebtInput(trimmed);
      if (debt) {
        sourceRef.current = 'local';
        setClassifySource('local');
        await doSave(trimmed, { type: 'FINANCE', confidence: 'high', parsed: { amount: debt.amount } }, undefined, debt);
        return;
      }
      const matchingModules = matchingTrackerModules(trimmed, await getTrackerModules());
      const tracker = matchingModules.length === 1 ? matchingModules[0] : null;
      if (tracker) {
        setClassification(null);
        router.push({ pathname: '/module/[id]', params: { id: tracker.id, draft: trimmed } });
        return;
      }
      if (matchingModules.length > 1) {
        router.push({ pathname: '/modules', params: { draft: trimmed } });
        return;
      }
      const expenseCategories = await getExpenseCategories();
      setExpenseCategories(expenseCategories);
      // 本機先判斷：有金額、分類明確（或你記過同一品項）的記帳直接存，不等 AI —— 更快、不耗額度、離線也能記。
      const local = classifyByKeywords(trimmed);
      const learnedCategory = local.type === 'FINANCE' && local.parsed?.transactionType !== 'income'
        ? await getLearnedCategory(trimmed).catch(() => null)
        : null;
      const hasCustomCategories = expenseCategories.some(
        category => !DEFAULT_EXPENSE_CATEGORIES.some(builtIn => builtIn.value === category.value)
      );
      const skipAI = canSkipAI(local, trimmed, { learnedCategory, hasCustomCategories });
      if (skipAI) result = { ...local, confidence: 'high' };
      const ai = skipAI ? null : await classifyTextWithAI(trimmed, expenseCategories);
      if (ai) {
        if (ai.type === 'FINANCE') {
          const localFinance = classifyByKeywords(trimmed);
          const localCategory = localFinance.type === 'FINANCE'
            ? localFinance.parsed?.category
            : undefined;
          const aiCategory = ai.category && expenseCategories.some(category => category.value === ai.category)
            ? ai.category
            : undefined;
          const resolvedCategory = !aiCategory || (aiCategory === 'other' && localCategory !== 'other')
            ? localCategory
            : aiCategory;
          const newCategoryLabel = !aiCategory && localCategory === 'other'
            ? ai.newCategoryLabel
            : undefined;
          const localParsed = localFinance.type === 'FINANCE' ? localFinance.parsed : undefined;
          const date = ai.date ?? localParsed?.date;
          // 使用者寫了正負號（「刮刮樂 +800」）就照寫的，不讓 AI 猜反。
          const transactionType = explicitTransactionType(trimmed) ?? ai.transactionType;
          result = {
            type: 'FINANCE',
            confidence: 'high',
            parsed: {
              amount: ai.amount,
              // AI 漏掉分類或只給 other 時，保留本機能辨識出的更具體分類。
              category: transactionType === 'income' ? undefined : resolvedCategory ?? 'other',
              newCategoryLabel: transactionType === 'income' ? undefined : newCategoryLabel,
              transactionType,
              ...(transactionType === 'income' ? { incomeKind: ai.incomeKind ?? localParsed?.incomeKind ?? 'extra' } : {}),
              ...(date ? { date } : {}),
            },
          };
        } else if (ai.type === 'TASK') {
          result = {
            type: 'TASK',
            confidence: 'high',
            parsed: ai.dueDate ? { dueDate: ai.dueDate } : undefined,
          };
        } else {
          result = { type: 'IDEA', confidence: 'high' };
        }
      }

      if (!result) {
        result = await classifyWithHabits(trimmed);
      }

      // 使用者自己用過（或改過）的分類優先：同一個品項記過就沿用，AI 與關鍵字都只是猜。
      if (result.type === 'FINANCE' && result.parsed?.transactionType !== 'income') {
        const learned = await getLearnedCategory(trimmed).catch(() => null);
        if (learned && expenseCategories.some(category => category.value === learned)) {
          result = { ...result, parsed: { ...result.parsed, category: learned, newCategoryLabel: undefined } };
        }
      }

      const source: 'ai' | 'local' = ai ? 'ai' : 'local';
      sourceRef.current = source;
      setClassifySource(source);
    } catch {
      showFeedback('分類失敗，請再試一次', false);
      return;
    } finally {
      setClassifying(false);
    }

    if (!result) {
      showFeedback('無法判斷內容類型，請再試一次', false);
      return;
    }

    const multiCount = result.type === 'FINANCE' ? parseMultipleTransactions(trimmed).length : 0;
    if (
      result.confidence === 'high' &&
      canSaveClassification(trimmed, result) &&
      multiCount < 2
    ) {
      await doSave(trimmed, result);
    } else {
      setClassification(result);
    }
  }

  function updateParsed(patch: Partial<NonNullable<ClassificationResult['parsed']>>) {
    setClassification(current => current && { ...current, parsed: { ...current.parsed, ...patch } });
  }

  function setTransactionType(kind: 'income' | 'expense') {
    const parsed = classification?.parsed;
    if ((parsed?.transactionType ?? 'expense') === kind) return;
    updateParsed(kind === 'income'
      ? { transactionType: 'income', category: undefined, newCategoryLabel: undefined, incomeKind: parsed?.incomeKind ?? 'extra' }
      : { transactionType: 'expense', category: 'other', incomeKind: undefined });
  }

  function handleAmountChange(value: string) {
    const clean = value.replace(/[^\d.]/g, '');
    setAmountText(clean);
    const amount = parseFloat(clean);
    updateParsed({ amount: amount > 0 && amount < 10_000_000 ? amount : undefined });
  }

  function handleChangeType(newType: ClassifiedType) {
    if (!classification) return;
    let parsed = newType === classification.type ? classification.parsed : undefined;
    if (newType === 'FINANCE') {
      const localResult = classifyByKeywords(text.trim());
      parsed = localResult.type === 'FINANCE' ? localResult.parsed : undefined;
    }
    setClassification({ type: newType, confidence: 'high', parsed });
  }

  async function doSave(trimmed: string, result: ClassificationResult, anniversary?: Anniversary, debt?: DebtDraft) {
    if (!canSaveClassification(trimmed, result)) {
      showFeedback('請在輸入內容中補上有效金額', false);
      return;
    }

    setSubmitting(true);
    let entryId: string | null = null;
    let feedback = '已儲存';
    let succeeded = false;

    try {
      entryId = await saveEntry(trimmed, result.type);
      if (debt) {
        await createDebt(debt, entryId);
        feedback = `已記欠款：${describeDebt(debt)} $${formatAmount(debt.amount)}${debt.note ? `（${debt.note}）` : ''}`;
      } else switch (result.type) {
        case 'TASK': {
          // A spoken time ("明天下午3點開會") becomes a due time with a reminder; a time alone means its next occurrence.
          const dueTime = parseTaskTime(trimmed);
          const dueDate = result.parsed?.dueDate ?? parseTaskRelativeDate(trimmed) ?? (dueTime ? dateForTimeOnly(dueTime) : undefined);
          const base = {
            title: trimmed,
            due_date: dueDate ?? null,
            due_time: dueDate ? dueTime ?? null : null,
            priority: 'medium' as const,
            tag: null,
            source: 'manual' as const,
            entry_id: entryId,
          };
          let reminded = false;
          if (base.due_time) {
            try {
              await createTask({ ...base, reminder_minutes: DEFAULT_TASK_REMINDER_MINUTES });
              reminded = true;
            } catch (error) {
              // Without notification permission the task still matters more than its reminder.
              if (!(error instanceof NotificationPermissionError)) throw error;
              await createTask(base);
            }
          } else {
            await createTask(base);
          }
          const when = [dueDate?.slice(5).replace('-', '/'), base.due_time].filter(Boolean).join(' ');
          feedback = when
            ? `已新增任務（${when}${reminded ? `，${DEFAULT_TASK_REMINDER_MINUTES} 分鐘前提醒` : base.due_time ? '，未開通知所以沒設提醒' : ''}）`
            : '已新增任務';
          break;
        }

        case 'FINANCE': {
          const multi = parseMultipleTransactions(trimmed);
          if (multi.length >= 2) {
            const multiDate = parseFinanceDate(trimmed);
            for (const tx of multi) {
              const learned = tx.transactionType === 'income' ? null : await getLearnedCategory(tx.item).catch(() => null);
              await createTransaction({
                type: tx.transactionType,
                item: tx.item,
                amount: tx.amount,
                category: tx.transactionType === 'income' ? null : learned ?? (tx.category || 'other'),
                income_kind: tx.transactionType === 'income' ? tx.incomeKind ?? 'extra' : null,
                entry_id: entryId,
                ...(multiDate ? { created_at: `${multiDate}T12:00:00.000` } : {}),
              });
            }
            feedback = `已記 ${multi.length} 筆${multiDate ? `（${multiDate.slice(5).replace('-', '/')}）` : ''}`;
          } else {
            const p = result.parsed;
            const amount = p?.amount;
            if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
              throw new Error('記帳金額無效');
            }
            let category = p?.transactionType === 'income' ? null : p?.category ?? 'other';
            let updatedCategories: Awaited<ReturnType<typeof getExpenseCategories>> | null = null;
            if (p?.transactionType !== 'income' && p?.newCategoryLabel) {
              const categories = await getExpenseCategories();
              const existing = categories.find(
                item => item.label.localeCompare(p.newCategoryLabel!, 'zh-Hant', { sensitivity: 'base' }) === 0
              );
              if (existing) {
                category = existing.value;
              } else {
                const created = createCategoryMeta(p.newCategoryLabel, categories);
                if (created) {
                  category = created.value;
                  updatedCategories = [...categories, created];
                }
              }
            }
            await createTransaction({
              type: p?.transactionType ?? 'expense',
              item: extractItemName(trimmed),
              amount,
              category,
              income_kind: p?.transactionType === 'income' ? p.incomeKind ?? 'extra' : null,
              entry_id: entryId,
              ...(p?.date ? { created_at: `${p.date}T12:00:00.000` } : {}),
            });
            if (updatedCategories) await saveExpenseCategories(updatedCategories);
            const onDate = p?.date ? `（記在 ${p.date.slice(5).replace('-', '/')}）` : '';
            feedback = updatedCategories
              ? `已記帳並建立「${p?.newCategoryLabel}」分類${onDate}`
              : `已記帳${onDate}`;
          }
          onFinanceChanged();
          break;
        }

        case 'IDEA':
          await createNote({ content: anniversary ? formatAnniversary(anniversary) : trimmed,
            category: anniversary ? ANNIVERSARY_CATEGORY : null, entry_id: entryId });
          feedback = anniversary ? `已加入日曆「${anniversary.name}」：${anniversary.date}（每年紀念）` : '已儲存筆記';
          break;

        default:
          await createNote({ content: trimmed, entry_id: entryId });
          break;
      }
      succeeded = true;
      showFeedback(feedback);
      if (entryId) {
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
        setLastSaved({ entryId, message: feedback });
        undoTimerRef.current = setTimeout(() => {
          setLastSaved(null);
          undoTimerRef.current = null;
        }, 8000);
      }
    } catch {
      if (entryId) {
        await rollbackEntry(entryId).catch(() => undefined);
      }
      showFeedback('儲存失敗，內容已保留，請再試一次', false);
    } finally {
      if (succeeded) {
        setText('');
        setClassification(null);
        setRefreshKey(k => k + 1);
        bumpRefresh();
      }
      setSubmitting(false);
    }
  }

  async function handleConfirm() {
    if (!classification) return;
    await doSave(text.trim(), classification);
  }

  function handleCancel() {
    setClassification(null);
  }

  async function handleUndo() {
    if (!lastSaved || undoing) return;
    const saved = lastSaved;
    setUndoing(true);
    try {
      await rollbackEntry(saved.entryId);
      onFinanceChanged();
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
      setLastSaved(null);
      setRefreshKey(k => k + 1);
      bumpRefresh();
      showFeedback('已復原上一筆儲存', false);
    } catch {
      showFeedback('復原失敗，請到對應頁面確認', false);
    } finally {
      setUndoing(false);
    }
  }

  function showFeedback(msg: string, includeSource = true) {
    const tag = sourceRef.current === 'ai' ? 'AI' : '本地';
    setFeedbackText(includeSource ? `${msg} · ${tag}判斷` : msg);
    feedbackOpacity.setValue(1);
    Animated.timing(feedbackOpacity, {
      toValue: 0,
      duration: 1500,
      delay: 800,
      useNativeDriver: true,
    }).start();
  }

  const hasText = text.trim().length > 0;
  const showClassification = classification !== null;
  const canConfirm = classification !== null && canSaveClassification(text.trim(), classification);

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* 日期 + 問 Lumi + 側邊選單 */}
        <View style={styles.topRow}>
          <Text style={styles.dateText}>{formatDate()}</Text>
          <View style={styles.topActions}>
            <IconButton
              icon="activity"
              label="開啟時間軸"
              onPress={() => router.push('/timeline')}
            />
            <IconButton
              icon="command"
              label="開啟問 Lumi"
              onPress={() => router.push('/ask')}
            />
            <IconButton
              icon="menu"
              label="開啟設定選單"
              onPress={() => setDrawerOpen(true)}
            />
          </View>
        </View>

        {/* 輸入框 */}
        <View style={styles.inputCard}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={(t) => {
              setText(t);
              if (classification) handleCancel();
            }}
            placeholder="想到什麼就寫..."
            placeholderTextColor="#3A3A3A"
            multiline
            blurOnSubmit={false}
            returnKeyType="default"
            editable={!submitting}
          />
          {hasText && !showClassification && (
            <TouchableOpacity
              onPress={handleClassify}
              style={[styles.submitBtn, classifying && { opacity: 0.7 }]}
              disabled={classifying}
              accessibilityRole="button"
              accessibilityLabel="分類並儲存輸入內容"
              accessibilityState={{ busy: classifying, disabled: classifying }}
            >
              {classifying ? (
                <ActivityIndicator size="small" color="#0F0F0F" />
              ) : (
                <TechIcon name="send" size={19} color="#0F0F0F" strokeWidth={2} />
              )}
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity disabled={classifying || submitting} onPress={() => router.push({ pathname: '/modules', params: { draft: text.trim() } })} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 4 }}>
          <Text style={{ color: '#55DDAA', fontSize: 12 }}>{hasText ? '選擇自訂模組記錄這句話' : '自訂模組'}</Text>
        </TouchableOpacity>

        {/* 自訂模組推算提醒（本機計算） */}
        {!showClassification && highlights.map(item => (
          <TouchableOpacity
            key={item.moduleId + item.text}
            style={styles.highlight}
            onPress={() => router.push({ pathname: '/module/[id]', params: { id: item.moduleId } })}
            accessibilityRole="button"
            accessibilityLabel={`${item.moduleName}：${item.text}，開啟模組`}
          >
            <View style={styles.highlightDot} />
            <Text style={styles.highlightText}>{item.text}</Text>
            <Text style={styles.highlightModule} numberOfLines={1}>{item.moduleName}</Text>
          </TouchableOpacity>
        ))}

        {/* 分類結果 */}
        {showClassification && classification && (
          <View style={styles.classificationCard}>
            <View style={styles.classRow}>
              <View style={styles.classHeadRow}>
                <Text style={styles.classLabel}>分類為</Text>
                <Text
                  style={[
                    styles.sourceBadge,
                    classifySource === 'ai' ? styles.sourceAi : styles.sourceLocal,
                  ]}
                >
                  {classifySource === 'ai' ? 'AI 判斷' : '本地判斷'}
                </Text>
              </View>
              <View style={styles.typePills}>
                {SELECTABLE_TYPES.map(t => {
                  const config = TYPE_CONFIG[t];
                  const isActive = classification.type === t;
                  return (
                    <TouchableOpacity
                      key={t}
                      style={[
                        styles.typePill,
                        isActive && { borderColor: config.color, backgroundColor: config.color + '15' },
                      ]}
                      onPress={() => handleChangeType(t)}
                      accessibilityRole="button"
                      accessibilityLabel={`改為${config.label}`}
                      accessibilityState={{ selected: isActive }}
                    >
                      <TechIcon
                        name={config.icon}
                        size={13}
                        color={isActive ? config.color : '#555B62'}
                        strokeWidth={1.8}
                      />
                      <Text style={[styles.typePillText, isActive && { color: config.color }]}>
                        {config.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {classification.type === 'FINANCE' && parseMultipleTransactions(text.trim()).length >= 2 && (
              <View style={styles.parsePreview}>
                <Text style={styles.parseText}>
                  {`將建立 ${parseMultipleTransactions(text.trim()).length} 筆記帳，確認後一次儲存`}
                </Text>
              </View>
            )}

            {/* 單筆記帳：判斷錯了直接在這裡改收支、金額、分類 */}
            {classification.type === 'FINANCE' && parseMultipleTransactions(text.trim()).length < 2 && (() => {
              const parsed = classification.parsed ?? {};
              const isIncome = parsed.transactionType === 'income';
              return (
                <View style={styles.parsePreview}>
                  <View style={styles.editRow}>
                    {(['expense', 'income'] as const).map(kind => {
                      const active = (kind === 'income') === isIncome;
                      return (
                        <TouchableOpacity
                          key={kind}
                          style={[styles.editChip, active && styles.editChipActive]}
                          onPress={() => setTransactionType(kind)}
                          accessibilityRole="button"
                          accessibilityLabel={kind === 'income' ? '改為收入' : '改為支出'}
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.editChipText, active && styles.editChipTextActive]}>
                            {kind === 'income' ? '收入' : '支出'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    <View style={styles.amountBox}>
                      <Text style={styles.amountPrefix}>$</Text>
                      <TextInput
                        style={styles.amountInput}
                        value={amountText}
                        onChangeText={handleAmountChange}
                        keyboardType="decimal-pad"
                        placeholder="金額"
                        placeholderTextColor="#3A3A3A"
                        accessibilityLabel="金額"
                      />
                    </View>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.editCategories}>
                    {isIncome
                      ? INCOME_KIND_OPTIONS.map(kind => {
                          const active = (parsed.incomeKind ?? 'extra') === kind.value;
                          return (
                            <TouchableOpacity
                              key={kind.value}
                              style={[styles.editChip, active && styles.editChipActive]}
                              onPress={() => updateParsed({ incomeKind: kind.value })}
                              accessibilityRole="button"
                              accessibilityState={{ selected: active }}
                            >
                              <Text style={[styles.editChipText, active && styles.editChipTextActive]}>{kind.label}</Text>
                            </TouchableOpacity>
                          );
                        })
                      : [
                          ...(parsed.newCategoryLabel ? [{ value: '__new__', label: `＋${parsed.newCategoryLabel}` }] : []),
                          ...expenseCategories,
                        ].map(category => {
                          const active = category.value === '__new__'
                            ? true
                            : !parsed.newCategoryLabel && (parsed.category ?? 'other') === category.value;
                          return (
                            <TouchableOpacity
                              key={category.value}
                              style={[styles.editChip, active && styles.editChipActive]}
                              onPress={() => category.value !== '__new__' &&
                                updateParsed({ category: category.value, newCategoryLabel: undefined })}
                              accessibilityRole="button"
                              accessibilityLabel={`分類：${category.label}`}
                              accessibilityState={{ selected: active }}
                            >
                              <Text style={[styles.editChipText, active && styles.editChipTextActive]}>{category.label}</Text>
                            </TouchableOpacity>
                          );
                        })}
                  </ScrollView>
                </View>
              );
            })()}

            <View style={styles.classActions}>
              <TouchableOpacity onPress={handleCancel} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirm}
                style={[styles.confirmBtn, (!canConfirm || submitting) && { opacity: 0.5 }]}
                disabled={!canConfirm || submitting}
                accessibilityRole="button"
                accessibilityLabel="確認儲存分類結果"
                accessibilityState={{ disabled: !canConfirm || submitting, busy: submitting }}
              >
                <Text style={styles.confirmText}>
                  {submitting ? '儲存中...' : canConfirm ? '確認' : '請補金額'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Feedback toast */}
        <Animated.View style={[styles.feedback, { opacity: feedbackOpacity }]} pointerEvents="none">
          <Text style={styles.feedbackText}>{feedbackText}</Text>
        </Animated.View>

        {lastSaved && (
          <View style={styles.undoBar}>
            <Text style={styles.undoText}>{lastSaved.message}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="復原上一筆儲存"
              onPress={() => void handleUndo()}
              disabled={undoing}
              style={styles.undoButton}
            >
              <Text style={styles.undoButtonText}>{undoing ? '復原中…' : '復原'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 模組格 */}
        <View style={styles.grid}>
          <View style={[styles.row, { marginBottom: 12 }]}>
            <TasksModule onPress={() => router.push('/(tabs)/tasks')} refreshKey={refreshKey} />
            <View style={styles.gap} />
            <CalendarModule onPress={() => router.push('/(tabs)/calendar')} refreshKey={refreshKey} />
          </View>
          <View style={styles.row}>
            <FinanceModule onPress={() => router.push('/finance')} refreshKey={refreshKey} />
            <View style={styles.gap} />
            <NotesModule onPress={() => router.push('/(tabs)/notes')} refreshKey={refreshKey} />
          </View>
        </View>

        {/* 即將到來：七天內到期的待辦（含逾期）、行程、紀念日、模組推算 */}
        {upcoming.length > 0 && (
          <View style={styles.recentSection}>
            <Text style={styles.recentTitle}>即將到來</Text>
            {(showAllUpcoming ? upcoming : upcoming.slice(0, UPCOMING_PREVIEW)).map((item, index, shown) => {
              const cfg = UPCOMING_CONFIG[item.kind];
              const newDay = index === 0 || shown[index - 1].date !== item.date;
              function handleUpcomingPress() {
                if (item.kind === 'task' && item.targetId) router.push(`/task/${item.targetId}`);
                else if (item.kind === 'tracker' && item.targetId) router.push({ pathname: '/module/[id]', params: { id: item.targetId } });
                else if (item.kind === 'device' && item.targetId) {
                  openDeviceCalendarEvent(item.targetId).catch(() => router.push('/(tabs)/calendar'));
                } else router.push('/(tabs)/calendar');
              }
              return (
                <TouchableOpacity
                  key={item.key}
                  style={styles.recentItem}
                  onPress={handleUpcomingPress}
                  activeOpacity={0.6}
                  accessibilityRole="button"
                  accessibilityLabel={`${upcomingDayLabel(item.date)} ${item.time ?? ''} ${cfg.label}：${item.title}${item.note ? `，${item.note}` : ''}`}
                >
                  <Text style={[styles.upcomingDay, item.overdue && { color: '#FF6B6B' }]} numberOfLines={1}>
                    {newDay ? upcomingDayLabel(item.date) : ''}
                  </Text>
                  <View style={styles.recentIcon}>
                    <TechIcon name={cfg.icon} size={15} color={cfg.color} />
                  </View>
                  <Text style={styles.recentText} numberOfLines={1}>{item.title}</Text>
                  {item.note && (
                    <Text style={[styles.recentSub, { color: item.overdue ? '#FF6B6B' : '#555' }]} numberOfLines={1}>{item.note}</Text>
                  )}
                  {item.time && <Text style={styles.upcomingTime}>{item.time}</Text>}
                </TouchableOpacity>
              );
            })}
            {upcoming.length > UPCOMING_PREVIEW && (
              <TouchableOpacity
                style={styles.upcomingMore}
                onPress={() => setShowAllUpcoming(value => !value)}
                accessibilityRole="button"
              >
                <Text style={styles.upcomingMoreText}>
                  {showAllUpcoming ? '收起' : `還有 ${upcoming.length - UPCOMING_PREVIEW} 項`}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* 最近動態 */}
        {recentItems.length > 0 && (
          <View style={styles.recentSection}>
            <Text style={styles.recentTitle}>最近動態</Text>
            {recentItems.map(item => {
              const cfg = RECENT_TYPE_CONFIG[item.type];
              function handleRecentPress() {
                if (item.type === 'task') router.push(`/task/${item.id}`);
                else if (item.type === 'finance') router.push('/(tabs)/(calendar)/bookkeeping');
                else if (item.type === 'note') router.push('/(tabs)/notes');
              }
              return (
                <TouchableOpacity key={item.id} style={styles.recentItem} onPress={handleRecentPress} activeOpacity={0.6}>
                  <View style={styles.recentIcon}>
                    <TechIcon name={cfg.icon} size={15} color={cfg.color} />
                  </View>
                  <Text style={styles.recentText} numberOfLines={1}>{item.title}</Text>
                  {item.subtitle && (
                    <Text style={[styles.recentSub, { color: cfg.color }]}>{item.subtitle}</Text>
                  )}
                  <Text style={styles.recentTime}>{timeAgo(item.created_at)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

      </ScrollView>

      <SidebarDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  highlight: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: '#1F1A28', backgroundColor: '#111111', borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8,
  },
  highlightDot: { width: 6, height: 6, borderRadius: 3, borderWidth: 1, borderColor: '#C9A0FF' },
  highlightText: { flex: 1, color: '#DDD6EA', fontSize: 13, lineHeight: 19 },
  highlightModule: { maxWidth: '35%', color: '#666666', fontSize: 11 },
  safe: {
    flex: 1,
    backgroundColor: '#0F0F0F',
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 40,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  dateText: {
    color: '#555555',
    fontSize: 12,
    letterSpacing: 2,
    fontWeight: '300',
  },
  topActions: {
    flexDirection: 'row',
    gap: 8,
  },
  inputCard: {
    borderWidth: 1,
    borderColor: '#3A3A3A',
    borderRadius: 12,
    padding: 16,
    backgroundColor: '#161616',
    marginBottom: 12,
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  input: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '300',
    lineHeight: 24,
    textAlignVertical: 'top',
    minHeight: 48,
  },
  submitBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  classificationCard: {
    backgroundColor: '#111111',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#252525',
    padding: 14,
    marginBottom: 12,
  },
  classRow: {
    marginBottom: 10,
  },
  classHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  classLabel: {
    color: '#444',
    fontSize: 11,
    letterSpacing: 1,
  },
  sourceBadge: {
    fontSize: 10,
    fontWeight: '400',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  sourceAi: {
    color: '#88AAFF',
    backgroundColor: '#88AAFF15',
  },
  sourceLocal: {
    color: '#666',
    backgroundColor: '#1A1A1A',
  },
  typePills: {
    flexDirection: 'row',
    gap: 8,
  },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3A3A3A',
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 5,
  },
  typePillText: {
    color: '#444',
    fontSize: 12,
  },
  parsePreview: {
    backgroundColor: '#0A0A0A',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  parseText: {
    color: '#55DDAA',
    fontSize: 13,
    fontWeight: '300',
  },
  editRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editChip: {
    minHeight: 36,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#2A2A2A',
    borderRadius: 7,
    paddingHorizontal: 12,
  },
  editChipActive: {
    borderColor: '#55DDAA',
    backgroundColor: '#55DDAA15',
  },
  editChipText: {
    color: '#666',
    fontSize: 13,
  },
  editChipTextActive: {
    color: '#55DDAA',
  },
  amountBox: {
    flex: 1,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2A2A2A',
    borderRadius: 7,
    paddingHorizontal: 10,
  },
  amountPrefix: {
    color: '#55DDAA',
    fontSize: 14,
    marginRight: 4,
  },
  amountInput: {
    flex: 1,
    color: '#E8E8E8',
    fontSize: 15,
    paddingVertical: 4,
  },
  editCategories: {
    gap: 8,
    paddingTop: 10,
  },
  classActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  cancelBtn: {
    borderWidth: 1,
    borderColor: '#3A3A3A',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  cancelText: {
    color: '#666',
    fontSize: 13,
  },
  confirmBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  confirmText: {
    color: '#0F0F0F',
    fontSize: 13,
    fontWeight: '500',
  },
  feedback: {
    alignItems: 'center',
    marginBottom: 8,
  },
  feedbackText: {
    color: '#55DDAA',
    fontSize: 12,
    fontWeight: '300',
    letterSpacing: 1,
  },
  undoBar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: '#333333',
    borderRadius: 10,
    paddingLeft: 14,
    marginBottom: 12,
  },
  undoText: { flex: 1, color: '#CCCCCC', fontSize: 12, fontWeight: '300' },
  undoButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  undoButtonText: { color: '#55DDAA', fontSize: 13, fontWeight: '500' },
  grid: {},
  row: {
    flexDirection: 'row',
  },
  gap: {
    width: 12,
  },
  recentSection: {
    marginTop: 20,
  },
  recentTitle: {
    color: '#333',
    fontSize: 11,
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#111111',
  },
  recentIcon: {
    width: 27,
    alignItems: 'flex-start',
  },
  recentText: {
    flex: 1,
    color: '#999',
    fontSize: 13,
    fontWeight: '300',
  },
  recentSub: {
    fontSize: 12,
    fontWeight: '400',
    marginRight: 8,
  },
  recentTime: {
    color: '#333',
    fontSize: 10,
  },
  upcomingDay: {
    width: 64,
    color: '#666',
    fontSize: 11,
  },
  upcomingTime: {
    color: '#777',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  upcomingMore: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  upcomingMoreText: {
    color: '#55DDAA',
    fontSize: 12,
  },
});
