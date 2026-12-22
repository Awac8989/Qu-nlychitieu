import dayjs from 'dayjs';
import {daysInMonth} from './dates';
import type {IsoDay} from './types';

export type RecurringFrequency = 'weekly' | 'monthly';

/**
 * Advances a recurring rule's `next_due_date` by one period while clamping
 * month-end days safely (e.g. day 31 in January advances to Feb 28/29, then Mar 31).
 */
export const computeNextDueDate = (currentDue: IsoDay, frequency: RecurringFrequency, dayOfPeriod: number): IsoDay => {
  const base = dayjs(currentDue);
  if (frequency === 'weekly') {
    return base.add(7, 'day').format('YYYY-MM-DD') as IsoDay;
  }
  const nextMonth = base.date(1).add(1, 'month');
  const clampedDay = Math.min(Math.max(Math.round(dayOfPeriod), 1), daysInMonth(nextMonth.year(), nextMonth.month()));
  return nextMonth.date(clampedDay).format('YYYY-MM-DD') as IsoDay;
};

/** Computes the initial due date (>= today) for a brand-new recurring rule. */
export const computeInitialDueDate = (today: IsoDay, frequency: RecurringFrequency, dayOfPeriod: number): IsoDay => {
  const now = dayjs(today);
  if (frequency === 'weekly') {
    // dayOfPeriod: 2..8 where 2=Mon .. 7=Sat, 8=Sun (Vietnamese weekday convention).
    const targetJsDay = dayOfPeriod === 8 ? 0 : Math.min(Math.max(dayOfPeriod - 1, 1), 6);
    const delta = (targetJsDay - now.day() + 7) % 7;
    return now.add(delta, 'day').format('YYYY-MM-DD') as IsoDay;
  }
  const targetDay = Math.min(Math.max(Math.round(dayOfPeriod), 1), daysInMonth(now.year(), now.month()));
  const thisMonthCandidate = now.date(targetDay);
  if (!thisMonthCandidate.isBefore(now, 'day')) {
    return thisMonthCandidate.format('YYYY-MM-DD') as IsoDay;
  }
  const nextMonth = now.date(1).add(1, 'month');
  const clamped = Math.min(Math.max(Math.round(dayOfPeriod), 1), daysInMonth(nextMonth.year(), nextMonth.month()));
  return nextMonth.date(clamped).format('YYYY-MM-DD') as IsoDay;
};
