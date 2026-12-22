import {useCallback, useMemo, useState} from 'react';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {getMonthSummary} from '../../../data/services/periodSummaryService';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {buildSixMonthSeries, computeMonthDelta, sixMonthWindow} from '../../../domain/trendMath';
import {logRejection} from '../../../platform/errorLog';

const TREND_TABLES = ['expenses', 'refunds', 'incomes'] as const;

export const useReportsTrend = (yearMonth: string) => {
  const userId = useAppSelector(selectUserId);
  const [totalsByMonth, setTotalsByMonth] = useState<Record<string, {spent: number; received: number}>>({});

  const load = useCallback(() => {
    if (!userId) {
      return;
    }
    const months = sixMonthWindow(yearMonth);
    logRejection(
      Promise.all(months.map(ym => getMonthSummary(userId, ym))).then(summaries => {
        const next: Record<string, {spent: number; received: number}> = {};
        months.forEach((ym, idx) => {
          const s = summaries[idx];
          next[ym] = {spent: s?.spent ?? 0, received: s?.received ?? 0};
        });
        setTotalsByMonth(next);
      }),
    );
  }, [userId, yearMonth]);

  useFreshWhileFocused(load, TREND_TABLES);

  const series = useMemo(() => buildSixMonthSeries(yearMonth, totalsByMonth), [yearMonth, totalsByMonth]);

  const delta = useMemo(() => {
    const current = series[series.length - 1]?.spent ?? 0;
    const previous = series[series.length - 2]?.spent ?? 0;
    return computeMonthDelta(current, previous);
  }, [series]);

  const hasAnySpend = useMemo(() => series.some(point => point.spent > 0), [series]);

  return {series, delta, hasAnySpend};
};
