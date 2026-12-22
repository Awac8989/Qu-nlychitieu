import {useCallback} from 'react';
import {BALANCE_INPUT_TABLES} from '../../../data/services/balanceService';
import {formatDate} from '../../../domain/dates';
import type {IsoDay} from '../../../domain/types';
import {balanceIncludeDebtsPreference, balanceReserveRecurringPreference} from '../../../platform/balancePrefs';
import {weekStartPreference} from '../../../platform/weekStart';
import {useAppDispatch, useAppSelector} from '../../../store/hooks';
import {fetchBalanceSummary, selectBalanceStatus, selectBalanceSummary} from '../../../store/slices/balanceSlice';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {usePreference} from '../../../ui/hooks/usePreference';

export const useCurrentBalance = () => {
  const dispatch = useAppDispatch();
  const userId = useAppSelector(selectUserId);
  const summary = useAppSelector(selectBalanceSummary);
  const status = useAppSelector(selectBalanceStatus);
  const weekStart = usePreference(weekStartPreference);
  const includeDebts = usePreference(balanceIncludeDebtsPreference);
  const reserveRecurring = usePreference(balanceReserveRecurringPreference);

  const refresh = useCallback(() => {
    if (!userId) {
      return;
    }
    const today = formatDate(new Date(), 'YYYY-MM-DD') as IsoDay;
    void dispatch(fetchBalanceSummary({today, weekStart, includeDebts, reserveRecurring}));
  }, [dispatch, includeDebts, reserveRecurring, userId, weekStart]);

  useFreshWhileFocused(refresh, BALANCE_INPUT_TABLES);

  const setIncludeDebts = useCallback(
    (next: boolean) => {
      balanceIncludeDebtsPreference.set(next);
      if (userId) {
        const today = formatDate(new Date(), 'YYYY-MM-DD') as IsoDay;
        void dispatch(fetchBalanceSummary({today, weekStart, includeDebts: next, reserveRecurring}));
      }
    },
    [dispatch, reserveRecurring, userId, weekStart],
  );

  const setReserveRecurring = useCallback(
    (next: boolean) => {
      balanceReserveRecurringPreference.set(next);
      if (userId) {
        const today = formatDate(new Date(), 'YYYY-MM-DD') as IsoDay;
        void dispatch(fetchBalanceSummary({today, weekStart, includeDebts, reserveRecurring: next}));
      }
    },
    [dispatch, includeDebts, userId, weekStart],
  );

  return {
    summary,
    status,
    refresh,
    includeDebts,
    setIncludeDebts,
    reserveRecurring,
    setReserveRecurring,
  };
};
