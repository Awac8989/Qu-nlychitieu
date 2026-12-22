import {useCallback, useState} from 'react';
import {Alert} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectActiveCategories, selectActiveIncomeCategories} from '../../../store/slices/categoryDataSlice';
import {
  createRecurringRule,
  deleteRecurringRule,
  getRecurringRules,
  toggleRecurringRule,
  updateRecurringRule,
  type RecurringKind,
  type RecurringRuleData,
} from '../../../data/services/recurringService';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {useWallets} from '../../../ui/hooks/useWallets';
import type {RecurringFrequency} from '../../../domain/recurringMath';
import {logRejection} from '../../../platform/errorLog';

const RECURRING_TABLES = ['recurring_rules'] as const;

export const useRecurring = () => {
  const {t} = useTranslation();
  const userId = useAppSelector(selectUserId);
  const expenseCategories = useAppSelector(selectActiveCategories);
  const incomeCategories = useAppSelector(selectActiveIncomeCategories);
  const {wallets, defaultWalletId, resolveName: resolveWalletName} = useWallets();

  const [rules, setRules] = useState<RecurringRuleData[]>([]);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [kind, setKind] = useState<RecurringKind>('expense');
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [dayText, setDayText] = useState('1');
  const [categoryId, setCategoryId] = useState<string>('');
  const [accountId, setAccountId] = useState<string | undefined>(undefined);
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(() => {
    if (!userId) {
      return;
    }
    logRejection(getRecurringRules(userId).then(setRules));
  }, [userId]);

  useFreshWhileFocused(load, RECURRING_TABLES);

  const availableCategories = kind === 'income' ? incomeCategories : expenseCategories;
  const effectiveCategoryId = availableCategories.some(c => c.id === categoryId)
    ? categoryId
    : (availableCategories[0]?.id ?? '');
  const effectiveAccountId = accountId ?? defaultWalletId;

  const handleSetFormOpen = useCallback(
    (open: boolean) => {
      setFormOpen(open);
      if (!open) {
        setEditingRuleId(null);
        setTitle('');
        setAmountText('');
        setAccountId(defaultWalletId);
      }
    },
    [defaultWalletId],
  );

  const startEdit = useCallback(
    (rule: RecurringRuleData) => {
      setEditingRuleId(rule.id);
      setKind(rule.kind);
      setTitle(rule.title);
      setAmountText(String(rule.amount));
      setFrequency(rule.frequency);
      setDayText(String(rule.dayOfPeriod));
      setCategoryId(rule.categoryId);
      setAccountId(rule.accountId ?? defaultWalletId);
      setFormOpen(true);
    },
    [defaultWalletId],
  );

  const handleKindChange = useCallback(
    (nextKind: RecurringKind) => {
      setKind(nextKind);
      const list = nextKind === 'income' ? incomeCategories : expenseCategories;
      setCategoryId(list[0]?.id ?? '');
    },
    [expenseCategories, incomeCategories],
  );

  const handleFrequencyChange = useCallback((nextFreq: RecurringFrequency) => {
    setFrequency(nextFreq);
    setDayText(nextFreq === 'weekly' ? '2' : '1');
  }, []);

  const addRule = useCallback(async () => {
    if (!userId) {
      return;
    }
    const cleanTitle = title.trim();
    const numericAmount = Number.parseFloat(amountText.replace(/,/g, '.'));
    const rawDay = Number.parseInt(dayText, 10);
    const clampedDay =
      frequency === 'weekly'
        ? Math.min(Math.max(Number.isFinite(rawDay) ? rawDay : 2, 2), 8)
        : Math.min(Math.max(Number.isFinite(rawDay) ? rawDay : 1, 1), 31);

    if (!cleanTitle || !Number.isFinite(numericAmount) || numericAmount <= 0 || !effectiveCategoryId) {
      return;
    }
    if (editingRuleId) {
      await updateRecurringRule(editingRuleId, {
        title: cleanTitle,
        amount: numericAmount,
        categoryId: effectiveCategoryId,
        frequency,
        dayOfPeriod: clampedDay,
        accountId: effectiveAccountId ?? null,
      });
    } else {
      await createRecurringRule(userId, {
        kind,
        title: cleanTitle,
        amount: numericAmount,
        categoryId: effectiveCategoryId,
        frequency,
        dayOfPeriod: clampedDay,
        accountId: effectiveAccountId ?? null,
      });
    }
    setEditingRuleId(null);
    setTitle('');
    setAmountText('');
    setAccountId(defaultWalletId);
    setFormOpen(false);
  }, [
    userId,
    title,
    amountText,
    dayText,
    frequency,
    effectiveCategoryId,
    editingRuleId,
    effectiveAccountId,
    kind,
    defaultWalletId,
  ]);

  const toggleRule = useCallback((rule: RecurringRuleData) => {
    logRejection(toggleRecurringRule(rule.id, !rule.isActive));
  }, []);

  const confirmDelete = useCallback(
    (rule: RecurringRuleData) => {
      Alert.alert(t('common.delete'), t('recurring.deleteConfirm', {title: rule.title}), [
        {text: t('common.cancel'), style: 'cancel'},
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => logRejection(deleteRecurringRule(rule.id)),
        },
      ]);
    },
    [t],
  );

  return {
    rules,
    kind,
    setKind: handleKindChange,
    title,
    setTitle,
    amountText,
    setAmountText,
    frequency,
    setFrequency: handleFrequencyChange,
    dayText,
    setDayText,
    categoryId: effectiveCategoryId,
    setCategoryId,
    wallets,
    accountId: effectiveAccountId,
    setAccountId,
    resolveWalletName,
    availableCategories,
    editingRuleId,
    startEdit,
    formOpen,
    setFormOpen: handleSetFormOpen,
    addRule,
    toggleRule,
    confirmDelete,
    canSubmit:
      title.trim().length > 0 && Number.parseFloat(amountText.replace(/,/g, '.')) > 0 && effectiveCategoryId.length > 0,
  };
};
