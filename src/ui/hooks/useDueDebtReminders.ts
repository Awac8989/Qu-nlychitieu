import dayjs from 'dayjs';
import {useCallback, useEffect, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../store/hooks';
import {selectUserId} from '../../store/slices/userIdSlice';
import {
  dismissDebtReminder,
  getDueDebtReminders,
  getPendingDebtReminders,
  settleDebtReminder,
  snoozeDebtReminder,
} from '../../data/services/debtReminderService';
import {getAllDebtorsByUserId} from '../../data/services/debtorService';
import {formatDate, isIsoDay} from '../../domain/dates';
import type {DebtReminderData, DebtReminderDirection} from '../../domain/types';
import {logRejection} from '../../platform/errorLog';
import {cancelOneShotReminder, scheduleOneShotReminder} from '../reminderBridge';
import {useFormatAmount} from './useFormatAmount';
import {useFreshWhileFocused} from './useFreshWhileFocused';

const WATCHED_TABLES = ['debt_reminders', 'debtors'] as const;

export interface DueDebtReminderItem extends DebtReminderData {
  debtorTitle: string;
}

interface UseDueDebtRemindersOptions {
  debtorId?: string;
}

/** Tracks which user has already recovered pending one-shot alarms this app session. */
let rescheduledForUserId: string | null = null;

/** @internal test */
export const resetDebtReminderRescheduleFlag = (): void => {
  rescheduledForUserId = null;
};

/**
 * Loads due pending debt reminders (optionally scoped to one debtor),
 * maps each `debtorId` to its debtor title, idempotently re-schedules future
 * pending alarms once per app session (reboot recovery without
 * RECEIVE_BOOT_COMPLETED), and exposes 1-tap settle / snooze / dismiss actions.
 */
export const useDueDebtReminders = (options?: UseDueDebtRemindersOptions) => {
  const debtorId = options?.debtorId;
  const userId = useAppSelector(selectUserId);
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();

  const [reminders, setReminders] = useState<DueDebtReminderItem[]>([]);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const buildNotificationCopy = useCallback(
    (direction: DebtReminderDirection, debtorTitle: string, amount: number): {title: string; body: string} => {
      const titleKey =
        direction === 'pay' ? 'debtReminder.payNotificationTitle' : 'debtReminder.collectNotificationTitle';
      const bodyKey = direction === 'pay' ? 'debtReminder.payNotificationBody' : 'debtReminder.collectNotificationBody';
      return {
        title: t(titleKey, {name: debtorTitle}),
        body: t(bodyKey, {amount: formatAmount(amount), name: debtorTitle}),
      };
    },
    [formatAmount, t],
  );

  const load = useCallback(() => {
    if (!userId) {
      setReminders([]);
      return;
    }
    const today = formatDate(undefined, 'YYYY-MM-DD');
    if (!isIsoDay(today)) {
      return;
    }
    const requestId = ++requestIdRef.current;
    logRejection(
      Promise.all([
        getDueDebtReminders(userId, today, debtorId ? {debtorId} : undefined),
        getAllDebtorsByUserId(userId),
      ]).then(([due, debtors]) => {
        if (!mountedRef.current || requestId !== requestIdRef.current) {
          return;
        }
        const debtorTitleById = new Map(debtors.map(d => [d.id, d.title]));
        const enriched: DueDebtReminderItem[] = due.map(item => ({
          ...item,
          debtorTitle: debtorTitleById.get(item.debtorId) ?? t('common.unknown'),
        }));
        setReminders(enriched);

        if (!debtorId && rescheduledForUserId !== userId) {
          rescheduledForUserId = userId;
          logRejection(
            getPendingDebtReminders(userId).then(async pending => {
              const nowMs = Date.now();
              for (const item of pending) {
                if (item.dueAt > nowMs) {
                  const debtorTitle = debtorTitleById.get(item.debtorId) ?? t('common.unknown');
                  const {title, body} = buildNotificationCopy(item.direction, debtorTitle, item.amount);
                  await scheduleOneShotReminder(item.id, item.dueAt, title, body);
                }
              }
            }),
          );
        }
      }),
    );
  }, [buildNotificationCopy, debtorId, t, userId]);

  useFreshWhileFocused(load, WATCHED_TABLES);

  const settleReminder = useCallback((reminder: DueDebtReminderItem) => {
    logRejection(
      settleDebtReminder(reminder).then(() => {
        cancelOneShotReminder(reminder.id);
      }),
    );
  }, []);

  const snoozeReminder = useCallback(
    (reminder: DueDebtReminderItem) => {
      const tomorrow = dayjs().add(1, 'day').hour(9).minute(0).second(0).millisecond(0);
      const nextDay = tomorrow.format('YYYY-MM-DD');
      if (!isIsoDay(nextDay)) {
        return;
      }
      const nextAt = tomorrow.valueOf();
      const {title, body} = buildNotificationCopy(reminder.direction, reminder.debtorTitle, reminder.amount);
      logRejection(
        snoozeDebtReminder(reminder.id, nextDay, nextAt).then(async () => {
          await scheduleOneShotReminder(reminder.id, nextAt, title, body);
        }),
      );
    },
    [buildNotificationCopy],
  );

  const dismissReminder = useCallback((reminder: DueDebtReminderItem) => {
    logRejection(
      dismissDebtReminder(reminder.id).then(() => {
        cancelOneShotReminder(reminder.id);
      }),
    );
  }, []);

  return {reminders, settleReminder, snoozeReminder, dismissReminder};
};
