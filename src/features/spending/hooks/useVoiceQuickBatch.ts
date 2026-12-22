import dayjs from 'dayjs';
import {useCallback, useEffect, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {selectActiveCategories, selectActiveIncomeCategories} from '../../../store/slices/categoryDataSlice';
import {createExpense, findCategoryIdForTitle} from '../../../data/services/expenseService';
import {createIncome} from '../../../data/services/incomeService';
import {createDebt} from '../../../data/services/debtService';
import {ensureDefaultWallets, reconcileWalletBalance} from '../../../data/services/accountService';
import {createTransfer} from '../../../data/services/transferService';
import {findOrCreatePersonDebtor, getAllDebtorsByUserId, type DebtorData} from '../../../data/services/debtorService';
import {createDebtReminder} from '../../../data/services/debtReminderService';
import {ensureYearInCache} from '../../../data/services/availableYearsCache';
import {defaultIncomeCategoryId} from '../../../data/database/defaultIncomeCategory';
import {daysInMonth, formatDate, getISODateTime, isIsoDay, toDayKey} from '../../../domain/dates';
import {BORROW, LEND} from '../../../domain/debtType';
import {formatDebtorName, matchDebtorByName} from '../../../domain/debtorMatch';
import {stripVietnameseDiacritics} from '../../../domain/voice/normalizeText';
import {
  parseVoiceEntries,
  type ParsedVoiceEntry,
  type TransferDirection,
  type VoiceEntryKind,
} from '../../../domain/voice/parseVoiceEntries';
import type {AccountType, DebtReminderDirection, DebtType, IsoDay} from '../../../domain/types';
import {balanceIncludeDebtsPreference} from '../../../platform/balancePrefs';
import {getCurrencyDecimals} from '../../../platform/currencyLocale';
import {requestReminderPermission, scheduleOneShotReminder} from '../../../ui/reminderBridge';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {
  cancelVoiceListening,
  isOnDeviceVoiceAvailable,
  listenVoiceOnce,
  requestMicrophonePermission,
  stopVoiceListening,
} from '../../../ui/voiceBridge';
import type {VoiceStatusKind} from './useVoiceExpense';

const VOICE_LOCALE = 'vi-VN';
const MAX_DEBT_DESCRIPTION_LENGTH = 25;
const MAX_INCOME_NOTE_LENGTH = 50;

const VOICE_KIND_ORDER: readonly VoiceEntryKind[] = [
  'expense',
  'income',
  'debt_lend',
  'debt_borrow',
  'debt_collect',
  'debt_repay',
  'balance_set',
  'transfer',
];

type ReminderPreset = 'off' | 'custom' | 'tomorrow' | '3days' | '7days' | 'monthEnd';

export interface VoiceBatchItem extends ParsedVoiceEntry {
  key: string;
  walletType: AccountType;
  transferDirection: TransferDirection;
  matchedDebtorId: string | null;
  matchedDebtorTitle: string | null;
  reminderEnabled: boolean;
  reminderPreset: ReminderPreset;
  reminderOnly: boolean;
}

const isDebtKind = (kind: VoiceEntryKind): boolean =>
  kind === 'debt_lend' || kind === 'debt_borrow' || kind === 'debt_collect' || kind === 'debt_repay';

const isReminderDebtKind = (kind: VoiceEntryKind): boolean => kind === 'debt_lend' || kind === 'debt_borrow';

const debtTypeForKind = (kind: VoiceEntryKind): DebtType => {
  switch (kind) {
    case 'debt_lend':
    case 'debt_repay':
      return LEND;
    case 'debt_borrow':
    case 'debt_collect':
      return BORROW;
    default:
      return LEND;
  }
};

const defaultReminderDirection = (kind: VoiceEntryKind): DebtReminderDirection =>
  kind === 'debt_borrow' ? 'pay' : 'collect';

const computeReminderPreset = (
  preset: Exclude<ReminderPreset, 'off' | 'custom'>,
): {reminderDate: IsoDay; reminderAtMillis: number} => {
  const now = dayjs();
  let target = now;
  if (preset === 'tomorrow') {
    target = now.add(1, 'day').hour(9).minute(0).second(0).millisecond(0);
  } else if (preset === '3days') {
    target = now.add(3, 'day').hour(9).minute(0).second(0).millisecond(0);
  } else if (preset === '7days') {
    target = now.add(7, 'day').hour(9).minute(0).second(0).millisecond(0);
  } else {
    const endThis = now.date(daysInMonth(now.year(), now.month())).hour(9).minute(0).second(0).millisecond(0);
    if (endThis.valueOf() > now.valueOf()) {
      target = endThis;
    } else {
      const next = now.date(1).add(1, 'month');
      target = next.date(daysInMonth(next.year(), next.month())).hour(9).minute(0).second(0).millisecond(0);
    }
  }
  const formatted = target.format('YYYY-MM-DD');
  const reminderDate = isIsoDay(formatted) ? formatted : ('1970-01-01' as IsoDay);
  return {reminderDate, reminderAtMillis: target.valueOf()};
};

const nextReminderPreset = (current: ReminderPreset): ReminderPreset => {
  switch (current) {
    case 'custom':
      return 'off';
    case 'off':
      return 'tomorrow';
    case 'tomorrow':
      return '3days';
    case '3days':
      return '7days';
    case '7days':
      return 'monthEnd';
    case 'monthEnd':
      return 'off';
  }
};

const errorCodeOf = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as {code?: unknown}).code;
    if (typeof code === 'string') {
      return code;
    }
  }
  return 'ERROR';
};

const isItemValid = (item: VoiceBatchItem, userId: string): boolean => {
  if (!userId || item.amount === null || item.amount <= 0) {
    return false;
  }
  if (item.kind === 'balance_set' || item.kind === 'transfer') {
    return true;
  }
  if (isDebtKind(item.kind)) {
    if (!formatDebtorName(item.personName ?? '')) {
      return false;
    }
    if (item.reminderOnly) {
      return (
        isReminderDebtKind(item.kind) &&
        item.reminderEnabled &&
        Boolean(item.reminderDate) &&
        item.reminderAtMillis !== undefined
      );
    }
    return true;
  }
  return Boolean(item.categoryId);
};

/**
 * Multi-entry offline Vietnamese voice capture & batch save (expenses,
 * incomes/gifts, lending/borrowing/repayments, and offline debt reminders)
 * launched in 1 tap from the Home screen.
 */
export const useVoiceQuickBatch = (onSaved: (count: number, warningMessage?: string) => void) => {
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  const expenseCategories = useAppSelector(selectActiveCategories);
  const incomeCategories = useAppSelector(selectActiveIncomeCategories);

  const [transcript, setTranscript] = useState('');
  const [items, setItems] = useState<VoiceBatchItem[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [nativeAvailable, setNativeAvailable] = useState(false);
  const [statusKind, setStatusKind] = useState<VoiceStatusKind>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const mounted = useRef(true);
  const debtorsRef = useRef<DebtorData[]>([]);

  useEffect(() => {
    mounted.current = true;
    isOnDeviceVoiceAvailable()
      .then(available => {
        if (mounted.current) {
          setNativeAvailable(available);
        }
      })
      .catch(() => {
        if (mounted.current) {
          setNativeAvailable(false);
        }
      });
    return () => {
      mounted.current = false;
      cancelVoiceListening();
    };
  }, []);

  const parseTranscript = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed) {
        setItems([]);
        return;
      }

      // Always read fresh debtors from SQLite to avoid the cold-start empty Redux trap.
      let freshDebtors: DebtorData[] = debtorsRef.current;
      if (userId) {
        try {
          freshDebtors = await getAllDebtorsByUserId(userId);
          debtorsRef.current = freshDebtors;
        } catch {
          // Fall back to last cached debtors list.
        }
      }

      const maxDecimals = getCurrencyDecimals(currencyCode);
      const parsed = parseVoiceEntries(trimmed, {categories: expenseCategories, maxDecimals});
      const fallbackExpenseCategoryId = expenseCategories[0]?.id;
      const defaultIncomeCatId = incomeCategories[0]?.id ?? (userId ? defaultIncomeCategoryId(userId) : undefined);

      const resolved: VoiceBatchItem[] = await Promise.all(
        parsed.map(async (entry, idx) => {
          let categoryId = entry.categoryId;
          let matchedDebtorId: string | null = null;
          let matchedDebtorTitle: string | null = null;
          let personName = entry.personName;

          if (entry.kind === 'expense') {
            if (userId && entry.title) {
              try {
                const hist = await findCategoryIdForTitle(userId, entry.title);
                if (hist && expenseCategories.some(c => c.id === hist)) {
                  categoryId = hist;
                }
              } catch {
                // Keep offline keyword match.
              }
            }
            if (!categoryId) {
              categoryId = fallbackExpenseCategoryId;
            }
          } else if (entry.kind === 'income') {
            categoryId = defaultIncomeCatId;
          } else if (entry.kind === 'balance_set' || entry.kind === 'transfer') {
            categoryId = undefined;
          } else {
            categoryId = undefined;
            if (personName) {
              const matched = matchDebtorByName(personName, freshDebtors);
              if (matched) {
                matchedDebtorId = matched.id;
                matchedDebtorTitle = matched.title;
                personName = matched.title;
              } else {
                personName = formatDebtorName(personName);
              }
            }
          }

          let reminderEnabled = false;
          let reminderPreset: ReminderPreset = 'off';
          let reminderDate = entry.reminderDate;
          let reminderAtMillis = entry.reminderAtMillis;
          let reminderDirection = entry.reminderDirection;

          if (isReminderDebtKind(entry.kind)) {
            if (reminderDate && reminderAtMillis !== undefined) {
              reminderEnabled = true;
              reminderPreset = 'custom';
              reminderDirection = reminderDirection ?? defaultReminderDirection(entry.kind);
            } else if (entry.hasReminderCue) {
              const preset = computeReminderPreset('tomorrow');
              reminderEnabled = true;
              reminderPreset = 'tomorrow';
              reminderDate = preset.reminderDate;
              reminderAtMillis = preset.reminderAtMillis;
              reminderDirection = reminderDirection ?? defaultReminderDirection(entry.kind);
            } else {
              reminderDate = undefined;
              reminderAtMillis = undefined;
              reminderDirection = undefined;
            }
          } else {
            reminderDate = undefined;
            reminderAtMillis = undefined;
            reminderDirection = undefined;
          }

          return {
            ...entry,
            walletType: entry.walletHint ?? 'cash',
            transferDirection: entry.transferDirection ?? 'bank_to_cash',
            categoryId,
            personName,
            matchedDebtorId,
            matchedDebtorTitle,
            reminderEnabled,
            reminderPreset,
            reminderDate,
            reminderAtMillis,
            reminderDirection,
            reminderOnly: false,
            key: `${idx}-${entry.rawSegment}`,
          };
        }),
      );

      if (!mounted.current) {
        return;
      }
      setItems(resolved);
      const pricedCount = resolved.filter(i => i.amount !== null && i.amount > 0).length;
      if (pricedCount === 0) {
        setStatusKind('warning');
        setStatusMessage(t('voice.noValidEntries'));
      } else {
        setStatusKind('applied');
        setStatusMessage('');
      }
    },
    [currencyCode, expenseCategories, incomeCategories, t, userId],
  );

  const toggleListening = useCallback(async () => {
    if (isListening) {
      stopVoiceListening();
      return;
    }
    if (!nativeAvailable) {
      setStatusKind('warning');
      setStatusMessage(t('voice.unavailableFallback'));
      return;
    }
    const granted = await requestMicrophonePermission();
    if (!mounted.current) {
      return;
    }
    if (!granted) {
      setStatusKind('error');
      setStatusMessage(t('voice.permissionDenied'));
      return;
    }

    setIsListening(true);
    setStatusKind('listening');
    setStatusMessage(t('voice.listening'));

    try {
      const finalText = await listenVoiceOnce(VOICE_LOCALE, partial => {
        if (mounted.current) {
          setTranscript(partial);
        }
      });
      if (!mounted.current) {
        return;
      }
      setIsListening(false);
      setTranscript(finalText);
      await parseTranscript(finalText);
    } catch (error) {
      if (!mounted.current) {
        return;
      }
      setIsListening(false);
      const code = errorCodeOf(error);
      if (code === 'CANCELLED') {
        setStatusKind('idle');
        setStatusMessage('');
      } else if (code === 'PERMISSION_DENIED') {
        setStatusKind('error');
        setStatusMessage(t('voice.permissionDenied'));
      } else if (code === 'LANGUAGE_NOT_DOWNLOADED') {
        setStatusKind('warning');
        setStatusMessage(t('voice.offlinePackMissing'));
      } else if (code === 'OFFLINE_UNAVAILABLE') {
        setStatusKind('warning');
        setStatusMessage(t('voice.unavailableFallback'));
      } else if (code === 'NO_MATCH' || code === 'SPEECH_TIMEOUT') {
        setStatusKind('warning');
        setStatusMessage(t('voice.noSpeechHeard'));
      } else {
        setStatusKind('error');
        setStatusMessage(t('voice.errorGeneric'));
      }
    }
  }, [isListening, nativeAvailable, parseTranscript, t]);

  const removeItem = useCallback((key: string) => {
    setItems(prev => prev.filter(item => item.key !== key));
  }, []);

  const cycleCategory = useCallback(
    (key: string) => {
      if (expenseCategories.length <= 1) {
        return;
      }
      setItems(prev =>
        prev.map(item => {
          if (item.key !== key || item.kind !== 'expense') {
            return item;
          }
          const idx = expenseCategories.findIndex(c => c.id === item.categoryId);
          const next = expenseCategories[(idx + 1) % expenseCategories.length];
          return next ? {...item, categoryId: next.id} : item;
        }),
      );
    },
    [expenseCategories],
  );

  const cycleKind = useCallback(
    (key: string) => {
      const fallbackExpenseCatId = expenseCategories[0]?.id;
      const defaultIncomeCatId = incomeCategories[0]?.id ?? (userId ? defaultIncomeCategoryId(userId) : undefined);

      setItems(prev =>
        prev.map(item => {
          if (item.key !== key) {
            return item;
          }
          const currentIdx = VOICE_KIND_ORDER.indexOf(item.kind);
          const nextKind: VoiceEntryKind = VOICE_KIND_ORDER[(currentIdx + 1) % VOICE_KIND_ORDER.length] ?? 'expense';

          if (nextKind === 'expense') {
            const validExpenseCat =
              item.categoryId && expenseCategories.some(c => c.id === item.categoryId)
                ? item.categoryId
                : fallbackExpenseCatId;
            return {
              ...item,
              kind: nextKind,
              categoryId: validExpenseCat,
              reminderEnabled: false,
              reminderPreset: 'off',
              reminderDate: undefined,
              reminderAtMillis: undefined,
              reminderDirection: undefined,
              reminderOnly: false,
            };
          }

          if (nextKind === 'income') {
            return {
              ...item,
              kind: nextKind,
              categoryId: defaultIncomeCatId,
              reminderEnabled: false,
              reminderPreset: 'off',
              reminderDate: undefined,
              reminderAtMillis: undefined,
              reminderDirection: undefined,
              reminderOnly: false,
            };
          }

          if (nextKind === 'balance_set' || nextKind === 'transfer') {
            return {
              ...item,
              kind: nextKind,
              categoryId: undefined,
              matchedDebtorId: null,
              matchedDebtorTitle: null,
              reminderEnabled: false,
              reminderPreset: 'off',
              reminderDate: undefined,
              reminderAtMillis: undefined,
              reminderDirection: undefined,
              reminderOnly: false,
            };
          }

          const matched = item.personName ? matchDebtorByName(item.personName, debtorsRef.current) : null;
          const canRemind = isReminderDebtKind(nextKind);
          return {
            ...item,
            kind: nextKind,
            categoryId: undefined,
            matchedDebtorId: matched?.id ?? null,
            matchedDebtorTitle: matched?.title ?? null,
            reminderEnabled: canRemind ? item.reminderEnabled : false,
            reminderPreset: canRemind ? item.reminderPreset : 'off',
            reminderDate: canRemind ? item.reminderDate : undefined,
            reminderAtMillis: canRemind ? item.reminderAtMillis : undefined,
            reminderDirection: canRemind && item.reminderEnabled ? defaultReminderDirection(nextKind) : undefined,
            reminderOnly: canRemind && item.reminderEnabled ? item.reminderOnly : false,
          };
        }),
      );
    },
    [expenseCategories, incomeCategories, userId],
  );

  const setPersonName = useCallback((key: string, name: string) => {
    setItems(prev =>
      prev.map(item => {
        if (item.key !== key) {
          return item;
        }
        const matched = name.trim() ? matchDebtorByName(name, debtorsRef.current) : null;
        return {
          ...item,
          personName: name,
          matchedDebtorId: matched?.id ?? null,
          matchedDebtorTitle: matched?.title ?? null,
        };
      }),
    );
  }, []);

  const cycleReminderPreset = useCallback((key: string) => {
    setItems(prev =>
      prev.map(item => {
        if (item.key !== key || !isReminderDebtKind(item.kind)) {
          return item;
        }
        const next = nextReminderPreset(item.reminderPreset);
        if (next === 'off' || next === 'custom') {
          return {
            ...item,
            reminderEnabled: false,
            reminderPreset: 'off',
            reminderDate: undefined,
            reminderAtMillis: undefined,
            reminderDirection: undefined,
            reminderOnly: false,
          };
        }
        const {reminderDate, reminderAtMillis} = computeReminderPreset(next);
        return {
          ...item,
          reminderEnabled: true,
          reminderPreset: next,
          reminderDate,
          reminderAtMillis,
          reminderDirection: defaultReminderDirection(item.kind),
        };
      }),
    );
  }, []);

  const toggleReminderOnly = useCallback((key: string) => {
    setItems(prev =>
      prev.map(item => {
        if (item.key !== key || !isReminderDebtKind(item.kind) || !item.reminderEnabled) {
          return item;
        }
        return {...item, reminderOnly: !item.reminderOnly};
      }),
    );
  }, []);

  const toggleWallet = useCallback((key: string) => {
    setItems(prev =>
      prev.map(item => {
        if (item.key !== key || item.kind === 'transfer') {
          return item;
        }
        return {...item, walletType: item.walletType === 'bank' ? 'cash' : 'bank'};
      }),
    );
  }, []);

  const toggleTransferDirection = useCallback((key: string) => {
    setItems(prev =>
      prev.map(item => {
        if (item.key !== key || item.kind !== 'transfer') {
          return item;
        }
        return {
          ...item,
          transferDirection: item.transferDirection === 'bank_to_cash' ? 'cash_to_bank' : 'bank_to_cash',
        };
      }),
    );
  }, []);

  const validItems = items.filter(item => isItemValid(item, userId));

  const defaultDebtDescription = useCallback(
    (kind: VoiceEntryKind): string => {
      switch (kind) {
        case 'debt_lend':
          return t('voice.kindDebtLend');
        case 'debt_borrow':
          return t('voice.kindDebtBorrow');
        case 'debt_collect':
          return t('voice.kindDebtCollect');
        case 'debt_repay':
          return t('voice.kindDebtRepay');
        default:
          return t('defaultCategories.other');
      }
    },
    [t],
  );

  const saveAll = useCallback(async () => {
    if (isSaving || validItems.length === 0 || !userId) {
      return;
    }
    setIsSaving(true);
    let saved = 0;
    try {
      const nowIso = getISODateTime();
      const hasRemindersToSchedule = validItems.some(
        item =>
          isReminderDebtKind(item.kind) &&
          item.reminderEnabled &&
          Boolean(item.reminderDate) &&
          item.reminderAtMillis !== undefined,
      );

      let permissionGranted = true;
      if (hasRemindersToSchedule) {
        permissionGranted = await requestReminderPermission();
      }

      // Cache resolved debtors across items in this batch so repeated mentions
      // never create duplicate Person rows or repeat DB lookups.
      const batchDebtorCache = new Map<string, {id: string; title: string}>();
      const resolveDebtor = async (rawName: string): Promise<{id: string; title: string}> => {
        const formatted = formatDebtorName(rawName);
        const cacheKey = stripVietnameseDiacritics(formatted);
        const cached = batchDebtorCache.get(cacheKey);
        if (cached) {
          return cached;
        }
        const resolved = await findOrCreatePersonDebtor(userId, formatted);
        const entry = {id: resolved.id, title: resolved.title};
        batchDebtorCache.set(cacheKey, entry);
        return entry;
      };

      const wallets = await ensureDefaultWallets(userId);
      const walletIdOf = (walletType: AccountType): string =>
        walletType === 'bank' ? wallets.bank.id : wallets.cash.id;
      const includeDebts = balanceIncludeDebtsPreference.get();
      const todayFormatted = formatDate(undefined, 'YYYY-MM-DD');
      const todayIso: IsoDay = isIsoDay(todayFormatted) ? todayFormatted : ('1970-01-01' as IsoDay);

      const balanceSetItems = validItems.filter(item => item.kind === 'balance_set');
      const transferItems = validItems.filter(item => item.kind === 'transfer');
      const transactionItems = validItems.filter(item => item.kind !== 'balance_set' && item.kind !== 'transfer');

      // Phase 1: Reconcile balance_set FIRST so subsequent expenses/incomes/debts adjust from the stated baseline.
      for (const item of balanceSetItems) {
        const amount = item.amount ?? 0;
        await reconcileWalletBalance(userId, walletIdOf(item.walletType), amount, todayIso, includeDebts);
        saved += 1;
      }

      // Phase 2: Internal wallet transfers SECOND.
      for (const item of transferItems) {
        const entryIso = item.date ?? nowIso;
        const amount = item.amount ?? 0;
        const fromAccountId = item.transferDirection === 'bank_to_cash' ? wallets.bank.id : wallets.cash.id;
        const toAccountId = item.transferDirection === 'bank_to_cash' ? wallets.cash.id : wallets.bank.id;
        await createTransfer(userId, {
          fromAccountId,
          toAccountId,
          amount,
          date: entryIso,
          note: item.title || '',
        });
        saved += 1;
      }

      // Phase 3: Expenses, incomes, and debts routed to each item's selected wallet.
      for (const item of transactionItems) {
        const entryIso = item.date ?? nowIso;
        const amount = item.amount ?? 0;
        const accountId = walletIdOf(item.walletType);

        if (item.kind === 'expense') {
          const categoryId = item.categoryId ?? '';
          const title = (item.title || t('defaultCategories.other')).slice(0, MAX_DEBT_DESCRIPTION_LENGTH);
          await createExpense(userId, title, amount, '', categoryId, entryIso, {accountId});
          ensureYearInCache(userId, Number.parseInt(formatDate(entryIso, 'YYYY'), 10));
          saved += 1;
        } else if (item.kind === 'income') {
          const categoryId = item.categoryId ?? '';
          const day = toDayKey(entryIso);
          if (isIsoDay(day)) {
            const note = (item.title || (item.personName ? t('voice.giverLabel', {name: item.personName}) : '')).slice(
              0,
              MAX_INCOME_NOTE_LENGTH,
            );
            await createIncome(userId, {categoryId, amount, date: day, note, accountId});
            saved += 1;
          }
        } else {
          const debtor = await resolveDebtor(item.personName ?? '');
          const description = (item.title.trim() || defaultDebtDescription(item.kind))
            .slice(0, MAX_DEBT_DESCRIPTION_LENGTH)
            .trim();
          const shouldCreateReminder =
            isReminderDebtKind(item.kind) &&
            item.reminderEnabled &&
            Boolean(item.reminderDate) &&
            item.reminderAtMillis !== undefined;
          const skipDebtRow = shouldCreateReminder && item.reminderOnly;

          let createdDebtId: string | null = null;
          if (!skipDebtRow) {
            createdDebtId = await createDebt(
              userId,
              amount,
              description,
              debtor.id,
              entryIso,
              debtTypeForKind(item.kind),
              accountId,
            );
          }

          if (shouldCreateReminder && item.reminderDate && item.reminderAtMillis !== undefined) {
            const direction: DebtReminderDirection = item.reminderDirection ?? defaultReminderDirection(item.kind);
            const reminderId = await createDebtReminder(userId, {
              debtorId: debtor.id,
              debtId: createdDebtId,
              direction,
              amount,
              note: description,
              dueDate: item.reminderDate,
              dueAt: item.reminderAtMillis,
            });
            if (permissionGranted) {
              const titleKey =
                direction === 'pay' ? 'debtReminder.payNotificationTitle' : 'debtReminder.collectNotificationTitle';
              const bodyKey =
                direction === 'pay' ? 'debtReminder.payNotificationBody' : 'debtReminder.collectNotificationBody';
              const notifTitle = t(titleKey, {name: debtor.title});
              const notifBody = t(bodyKey, {amount: formatAmount(amount), name: debtor.title});
              await scheduleOneShotReminder(reminderId, item.reminderAtMillis, notifTitle, notifBody);
            }
          }
          saved += 1;
        }
      }

      if (mounted.current && saved > 0) {
        const warningMessage =
          hasRemindersToSchedule && !permissionGranted ? t('voice.reminderPermissionFallback') : undefined;
        if (warningMessage) {
          setStatusKind('warning');
          setStatusMessage(warningMessage);
        }
        onSaved(saved, warningMessage);
      }
    } catch {
      if (mounted.current) {
        setStatusKind('error');
        setStatusMessage(t('transaction.saveFailed'));
      }
    } finally {
      if (mounted.current) {
        setIsSaving(false);
      }
    }
  }, [defaultDebtDescription, formatAmount, isSaving, onSaved, t, userId, validItems]);

  return {
    transcript,
    setTranscript,
    items,
    validCount: validItems.length,
    expenseCategories,
    isListening,
    isSaving,
    statusKind,
    statusMessage,
    toggleListening,
    parseTranscript,
    removeItem,
    cycleCategory,
    cycleKind,
    setPersonName,
    cycleReminderPreset,
    toggleReminderOnly,
    toggleWallet,
    toggleTransferDirection,
    saveAll,
  };
};
