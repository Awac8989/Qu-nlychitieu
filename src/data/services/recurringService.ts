import {Q} from '@nozbe/watermelondb';
import {database} from '../database/database';
import {RecurringRule} from '../database/models/RecurringRule';
import {assertUserId} from './assertUserId';
import {createExpense} from './expenseService';
import {createIncome} from './incomeService';
import {computeInitialDueDate, computeNextDueDate, type RecurringFrequency} from '../../domain/recurringMath';
import {formatDate, isIsoDay} from '../../domain/dates';
import {toMoneyUnits} from '../../domain/money';
import type {IsoDay} from '../../domain/types';

export type RecurringKind = 'expense' | 'income';

export interface RecurringRuleData {
  id: string;
  userId: string;
  kind: RecurringKind;
  title: string;
  amount: number;
  categoryId: string;
  frequency: RecurringFrequency;
  dayOfPeriod: number;
  nextDueDate: IsoDay;
  isActive: boolean;
  accountId: string | null;
}

interface RawRecurringRow {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  amount: number;
  category_id: string;
  frequency: string;
  day_of_period: number;
  next_due_date: string;
  is_active: boolean | number;
  account_id?: string | null;
}

const mapRow = (row: RawRecurringRow): RecurringRuleData | null => {
  if (!isIsoDay(row.next_due_date)) {
    return null;
  }
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind === 'income' ? 'income' : 'expense',
    title: row.title,
    amount: Number(row.amount),
    categoryId: row.category_id,
    frequency: row.frequency === 'weekly' ? 'weekly' : 'monthly',
    dayOfPeriod: Number(row.day_of_period),
    nextDueDate: row.next_due_date,
    isActive: Boolean(row.is_active),
    accountId: row.account_id ?? null,
  };
};

export const getRecurringRules = async (userId: string): Promise<RecurringRuleData[]> => {
  assertUserId(userId, 'recurring');
  const rows = (await database
    .get<RecurringRule>('recurring_rules')
    .query(Q.where('user_id', userId))
    .unsafeFetchRaw()) as RawRecurringRow[];
  return rows
    .map(mapRow)
    .filter((r): r is RecurringRuleData => r !== null)
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
};

export const getDueRecurringRules = async (
  userId: string,
  today: IsoDay = formatDate(new Date()) as IsoDay,
): Promise<RecurringRuleData[]> => {
  assertUserId(userId, 'recurring');
  const rows = (await database
    .get<RecurringRule>('recurring_rules')
    .query(Q.where('user_id', userId), Q.where('is_active', true), Q.where('next_due_date', Q.lte(today)))
    .unsafeFetchRaw()) as RawRecurringRow[];
  return rows
    .map(mapRow)
    .filter((r): r is RecurringRuleData => r !== null)
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
};

export const createRecurringRule = async (
  userId: string,
  input: {
    kind: RecurringKind;
    title: string;
    amount: number;
    categoryId: string;
    frequency: RecurringFrequency;
    dayOfPeriod: number;
    today?: IsoDay;
    accountId?: string | null;
  },
): Promise<string> => {
  assertUserId(userId, 'recurring');
  if (!Number.isFinite(input.amount) || toMoneyUnits(input.amount) <= 0) {
    throw new Error('Recurring rule amount must be positive');
  }
  const today = input.today ?? (formatDate(new Date()) as IsoDay);
  const nextDue = computeInitialDueDate(today, input.frequency, input.dayOfPeriod);
  let id = '';
  await database.write(async () => {
    const created = await database.get<RecurringRule>('recurring_rules').create(rule => {
      rule.userId = userId;
      rule.kind = input.kind;
      rule.title = input.title.trim();
      rule.amount = input.amount;
      rule.categoryId = input.categoryId;
      rule.frequency = input.frequency;
      rule.dayOfPeriod = input.dayOfPeriod;
      rule.nextDueDate = nextDue;
      rule.isActive = true;
      rule.accountId = input.accountId ?? null;
    });
    id = created.id;
  });
  return id;
};

export const updateRecurringRule = async (
  ruleId: string,
  patch: {
    title?: string;
    amount?: number;
    categoryId?: string;
    frequency?: RecurringFrequency;
    dayOfPeriod?: number;
    isActive?: boolean;
    accountId?: string | null;
  },
): Promise<void> => {
  if (patch.amount !== undefined && (!Number.isFinite(patch.amount) || toMoneyUnits(patch.amount) <= 0)) {
    throw new Error('Recurring rule amount must be positive');
  }
  await database.write(async () => {
    const rule = await database.get<RecurringRule>('recurring_rules').find(ruleId);
    await rule.update(r => {
      if (patch.title !== undefined) {
        r.title = patch.title.trim();
      }
      if (patch.amount !== undefined) {
        r.amount = patch.amount;
      }
      if (patch.categoryId !== undefined) {
        r.categoryId = patch.categoryId;
      }
      if (patch.frequency !== undefined) {
        r.frequency = patch.frequency;
      }
      if (patch.dayOfPeriod !== undefined) {
        r.dayOfPeriod = patch.dayOfPeriod;
      }
      if (patch.isActive !== undefined) {
        r.isActive = patch.isActive;
      }
      if (patch.accountId !== undefined) {
        r.accountId = patch.accountId;
      }
    });
  });
};

export const toggleRecurringRule = async (ruleId: string, isActive: boolean): Promise<void> => {
  await database.write(async () => {
    const rule = await database.get<RecurringRule>('recurring_rules').find(ruleId);
    await rule.update(r => {
      r.isActive = isActive;
    });
  });
};

export const deleteRecurringRule = async (ruleId: string): Promise<void> => {
  await database.write(async () => {
    const rule = await database.get<RecurringRule>('recurring_rules').find(ruleId);
    await rule.destroyPermanently();
  });
};

const advanceRuleDueDate = async (rule: RecurringRuleData): Promise<void> => {
  const next = computeNextDueDate(rule.nextDueDate, rule.frequency, rule.dayOfPeriod);
  await database.write(async () => {
    const record = await database.get<RecurringRule>('recurring_rules').find(rule.id);
    await record.update(r => {
      r.nextDueDate = next;
    });
  });
};

/** Records the due recurring rule into expenses or incomes, then advances next_due_date. */
export const confirmDueRecurringRule = async (rule: RecurringRuleData): Promise<void> => {
  if (rule.kind === 'income') {
    await createIncome(rule.userId, {
      categoryId: rule.categoryId,
      amount: rule.amount,
      date: rule.nextDueDate,
      note: rule.title,
      accountId: rule.accountId ?? undefined,
    });
  } else {
    await createExpense(rule.userId, rule.title, rule.amount, '', rule.categoryId, `${rule.nextDueDate}T09:00:00`, {
      accountId: rule.accountId ?? undefined,
    });
  }
  await advanceRuleDueDate(rule);
};

/** Skips this occurrence and advances next_due_date without creating a transaction. */
export const skipDueRecurringRule = async (rule: RecurringRuleData): Promise<void> => {
  await advanceRuleDueDate(rule);
};
