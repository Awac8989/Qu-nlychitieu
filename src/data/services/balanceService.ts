import {Q} from '@nozbe/watermelondb';
import {database} from '../database/database';
import {assertUserId} from './assertUserId';
import {ensureDefaultWallets} from './accountService';
import type {WatchedTable} from './tableChanges';
import {
  computeSpendableBreakdown,
  type RecurringCommitRule,
  type SpendableBreakdown,
  type WalletFlowInput,
} from '../../domain/balanceMath';
import {parseBudgetMonth, resolveBudget} from '../../domain/budgetMath';
import {isIsoDay, toDayKey} from '../../domain/dates';
import {normalizeDebtType} from '../../domain/debtType';
import {fromMoneyUnits, toMoneyUnits} from '../../domain/money';
import type {IsoDay, WeekStartDay} from '../../domain/types';

export const BALANCE_INPUT_TABLES: readonly WatchedTable[] = [
  'accounts',
  'expenses',
  'refunds',
  'incomes',
  'debts',
  'budgets',
  'recurring_rules',
  'account_transfers',
] as const;

interface RawExpenseFlowRow {
  account_id?: string | null;
  amount: number;
  date: string;
}

interface RawRefundFlowRow {
  account_id?: string | null;
  amount: number;
  date: string;
}

interface RawIncomeFlowRow {
  account_id?: string | null;
  amount: number;
}

interface RawDebtFlowRow {
  account_id?: string | null;
  amount: number;
  type: string;
}

interface RawBudgetFlowRow {
  budget_type: string;
  month: string;
  amount: number;
}

interface RawRecurringFlowRow {
  kind: string;
  amount: number;
  frequency: string;
  day_of_period: number;
  next_due_date: string;
  is_active: boolean | number;
}

interface RawTransferFlowRow {
  from_account_id: string;
  to_account_id: string;
  amount: number;
}

interface WalletAccumulator {
  incomes: number;
  expenses: number;
  refunds: number;
  netDebts: number;
  transfersIn: number;
  transfersOut: number;
}

const emptyAccumulator = (): WalletAccumulator => ({
  incomes: 0,
  expenses: 0,
  refunds: 0,
  netDebts: 0,
  transfersIn: 0,
  transfersOut: 0,
});

/**
 * Computes the live balance and spendable Day/Week/Month breakdown across all
 * active wallets for `userId`, reading raw rows via `unsafeFetchRaw()` so the
 * exact same implementation runs on both device SQLite and Jest's LokiJS harness.
 */
export const getBalanceSummary = async (
  userId: string,
  today: IsoDay,
  weekStart: WeekStartDay,
  options: {includeDebts: boolean; reserveRecurring: boolean},
): Promise<SpendableBreakdown> => {
  assertUserId(userId, 'balance');
  const {cash, wallets} = await ensureDefaultWallets(userId);

  const [expenses, refunds, incomes, debts, budgets, recurringRows, transfers] = await Promise.all([
    database.get('expenses').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<RawExpenseFlowRow[]>,
    database.get('refunds').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<RawRefundFlowRow[]>,
    database.get('incomes').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<RawIncomeFlowRow[]>,
    database.get('debts').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<RawDebtFlowRow[]>,
    database
      .get('budgets')
      .query(Q.where('user_id', userId), Q.where('budget_type', 'monthly'))
      .unsafeFetchRaw() as Promise<RawBudgetFlowRow[]>,
    database
      .get('recurring_rules')
      .query(Q.where('user_id', userId), Q.where('is_active', true))
      .unsafeFetchRaw() as Promise<RawRecurringFlowRow[]>,
    database.get('account_transfers').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<
      RawTransferFlowRow[]
    >,
  ]);

  const byAccount = new Map<string, WalletAccumulator>();
  for (const wallet of wallets) {
    byAccount.set(wallet.id, emptyAccumulator());
  }

  const bucketFor = (rawAccountId: string | null | undefined): WalletAccumulator => {
    const id = rawAccountId && byAccount.has(rawAccountId) ? rawAccountId : cash.id;
    let bucket = byAccount.get(id);
    if (!bucket) {
      bucket = emptyAccumulator();
      byAccount.set(id, bucket);
    }
    return bucket;
  };

  const yearMonth = today.slice(0, 7);
  let monthNetSpentUnits = 0;
  let todayNetSpentUnits = 0;

  for (const row of expenses) {
    const units = toMoneyUnits(Number(row.amount));
    bucketFor(row.account_id).expenses += units;
    const day = toDayKey(row.date);
    if (day.startsWith(yearMonth)) {
      monthNetSpentUnits += units;
    }
    if (day === today) {
      todayNetSpentUnits += units;
    }
  }

  for (const row of refunds) {
    const units = toMoneyUnits(Number(row.amount));
    bucketFor(row.account_id).refunds += units;
    const day = toDayKey(row.date);
    if (day.startsWith(yearMonth)) {
      monthNetSpentUnits -= units;
    }
    if (day === today) {
      todayNetSpentUnits -= units;
    }
  }

  for (const row of incomes) {
    bucketFor(row.account_id).incomes += toMoneyUnits(Number(row.amount));
  }

  for (const row of debts) {
    const units = toMoneyUnits(Number(row.amount));
    const delta = normalizeDebtType(row.type) === 'Borrow' ? units : -units;
    bucketFor(row.account_id).netDebts += delta;
  }

  for (const row of transfers) {
    const units = toMoneyUnits(Number(row.amount));
    const fromBucket = byAccount.get(row.from_account_id);
    const toBucket = byAccount.get(row.to_account_id);
    if (fromBucket) {
      fromBucket.transfersOut += units;
    }
    if (toBucket) {
      toBucket.transfersIn += units;
    }
  }

  const walletInputs: WalletFlowInput[] = wallets.map(wallet => {
    const acc = byAccount.get(wallet.id) ?? emptyAccumulator();
    return {
      accountId: wallet.id,
      type: wallet.type,
      name: wallet.name,
      openingBalance: wallet.openingBalance,
      openingDate: wallet.openingDate,
      totalIncomes: fromMoneyUnits(acc.incomes),
      totalExpenses: fromMoneyUnits(acc.expenses),
      totalRefunds: fromMoneyUnits(acc.refunds),
      netDebts: fromMoneyUnits(acc.netDebts),
      transfersIn: fromMoneyUnits(acc.transfersIn),
      transfersOut: fromMoneyUnits(acc.transfersOut),
    };
  });

  const activeBudget = resolveBudget(
    budgets.map(b => ({amount: Number(b.amount), monthKey: parseBudgetMonth(b.month)})),
    yearMonth,
  );

  const recurringRules: RecurringCommitRule[] = recurringRows.flatMap(row => {
    if (!isIsoDay(row.next_due_date)) {
      return [];
    }
    return [
      {
        kind: row.kind === 'income' ? 'income' : 'expense',
        amount: Number(row.amount),
        frequency: row.frequency === 'weekly' ? 'weekly' : 'monthly',
        dayOfPeriod: Number(row.day_of_period),
        nextDueDate: row.next_due_date,
        isActive: Boolean(row.is_active),
      },
    ];
  });

  return computeSpendableBreakdown({
    wallets: walletInputs,
    today,
    weekStart,
    monthNetSpent: fromMoneyUnits(monthNetSpentUnits),
    todayNetSpent: fromMoneyUnits(todayNetSpentUnits),
    monthlyBudget: activeBudget?.amount ?? 0,
    recurringRules,
    includeDebts: options.includeDebts,
    reserveRecurring: options.reserveRecurring,
  });
};
