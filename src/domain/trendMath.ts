import {shiftYearMonth} from './dates';
import {fromMoneyUnits, toMoneyUnits} from './money';

export interface MonthDelta {
  diff: number;
  percent: number;
  direction: 'up' | 'down' | 'same' | 'noBaseline';
}

export interface MonthlyTrendPoint {
  yearMonth: string;
  /** Short Vietnamese month label, e.g. "T7", "T12". */
  shortLabel: string;
  spent: number;
  received: number;
}

/** Compares current month spending against previous month spending. */
export const computeMonthDelta = (currentSpent: number, previousSpent: number): MonthDelta => {
  const cur = toMoneyUnits(currentSpent);
  const prev = toMoneyUnits(previousSpent);
  if (prev <= 0) {
    return {diff: fromMoneyUnits(cur), percent: 0, direction: 'noBaseline'};
  }
  const diffUnits = cur - prev;
  if (diffUnits === 0) {
    return {diff: 0, percent: 0, direction: 'same'};
  }
  const percent = Math.round((Math.abs(diffUnits) / prev) * 100);
  return {
    diff: fromMoneyUnits(Math.abs(diffUnits)),
    percent,
    direction: diffUnits > 0 ? 'up' : 'down',
  };
};

/** Returns the ordered 6-month YYYY-MM keys ending at `targetYearMonth`. */
export const sixMonthWindow = (targetYearMonth: string): string[] =>
  [-5, -4, -3, -2, -1, 0].map(offset => shiftYearMonth(targetYearMonth, offset));

/** Builds the 6-month trend series with compact Vietnamese labels ("T7".."T12"). */
export const buildSixMonthSeries = (
  targetYearMonth: string,
  totalsByMonth: Readonly<Record<string, {spent: number; received: number}>>,
): MonthlyTrendPoint[] =>
  sixMonthWindow(targetYearMonth).map(ym => {
    const monthNum = Number.parseInt(ym.slice(5, 7), 10);
    const entry = totalsByMonth[ym];
    return {
      yearMonth: ym,
      shortLabel: `T${monthNum}`,
      spent: entry?.spent ?? 0,
      received: entry?.received ?? 0,
    };
  });
