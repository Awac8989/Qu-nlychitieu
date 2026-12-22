import * as services from '../../../harness/services';
import {
  confirmDueRecurringRule,
  createRecurringRule,
  deleteRecurringRule,
  getDueRecurringRules,
  getRecurringRules,
  skipDueRecurringRule,
  toggleRecurringRule,
} from '../../../../src/data/services/recurringService';
import type {IsoDay} from '../../../../src/domain/types';

beforeEach(async () => {
  await services.deleteAllData();
});

describe('recurringService', () => {
  it('creates, lists due rules, confirms into expenses, skips, toggles, and deletes', async () => {
    const userId = await services.createUser('An', '');
    const foodId = await services.createCategory('Food', userId, 'utensils', '#E07A5F', 'expense');

    const ruleId = await createRecurringRule(userId, {
      kind: 'expense',
      title: 'Tiền nhà',
      amount: 3500000,
      categoryId: foodId,
      frequency: 'monthly',
      dayOfPeriod: 10,
      today: '2026-12-10' as IsoDay,
    });

    const all = await getRecurringRules(userId);
    expect(all).toHaveLength(1);
    expect(all[0]?.nextDueDate).toBe('2026-12-10');

    const due = await getDueRecurringRules(userId, '2026-12-10' as IsoDay);
    expect(due).toHaveLength(1);

    await confirmDueRecurringRule(due[0]!);
    const expenses = await services.getAllExpensesByMonth(userId, '2026-12');
    expect(expenses.map(e => e.title)).toEqual(['Tiền nhà']);

    const afterConfirm = await getRecurringRules(userId);
    expect(afterConfirm[0]?.nextDueDate).toBe('2027-01-10');

    await skipDueRecurringRule(afterConfirm[0]!);
    expect((await getRecurringRules(userId))[0]?.nextDueDate).toBe('2027-02-10');

    await toggleRecurringRule(ruleId, false);
    expect((await getRecurringRules(userId))[0]?.isActive).toBe(false);

    await deleteRecurringRule(ruleId);
    expect(await getRecurringRules(userId)).toEqual([]);
  });
});
