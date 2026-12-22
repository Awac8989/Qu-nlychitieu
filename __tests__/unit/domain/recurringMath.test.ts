import {computeInitialDueDate, computeNextDueDate} from '../../../src/domain/recurringMath';
import type {IsoDay} from '../../../src/domain/types';

describe('recurringMath', () => {
  it('advances weekly due dates by 7 days', () => {
    expect(computeNextDueDate('2026-12-01' as IsoDay, 'weekly', 2)).toBe('2026-12-08');
  });

  it('clamps monthly due dates at short month ends and restores target day next month', () => {
    expect(computeNextDueDate('2026-01-31' as IsoDay, 'monthly', 31)).toBe('2026-02-28');
    expect(computeNextDueDate('2026-02-28' as IsoDay, 'monthly', 31)).toBe('2026-03-31');
    expect(computeNextDueDate('2024-01-31' as IsoDay, 'monthly', 31)).toBe('2024-02-29');
  });

  it('computes initial monthly due date on or after today', () => {
    expect(computeInitialDueDate('2026-12-10' as IsoDay, 'monthly', 15)).toBe('2026-12-15');
    expect(computeInitialDueDate('2026-12-10' as IsoDay, 'monthly', 10)).toBe('2026-12-10');
    expect(computeInitialDueDate('2026-12-10' as IsoDay, 'monthly', 5)).toBe('2027-01-05');
  });

  it('computes initial weekly due date using Vietnamese weekday numbering (2=Mon .. 8=Sun)', () => {
    // 2026-12-22 is Tuesday (Thứ 3 = 3)
    expect(computeInitialDueDate('2026-12-22' as IsoDay, 'weekly', 3)).toBe('2026-12-22');
    expect(computeInitialDueDate('2026-12-22' as IsoDay, 'weekly', 8)).toBe('2026-12-27');
    expect(computeInitialDueDate('2026-12-22' as IsoDay, 'weekly', 2)).toBe('2026-12-28');
  });
});
