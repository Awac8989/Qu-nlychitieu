import dayjs from 'dayjs';
import {daysInMonth} from './dates';
import {fromMoneyUnits, toMoneyUnits} from './money';
import {computeNextDueDate} from './recurringMath';
import type {AccountType, IsoDay, WeekStartDay} from './types';

export interface WalletFlowInput {
  accountId: string;
  type: AccountType;
  name: string;
  openingBalance: number;
  openingDate: IsoDay | null;
  totalIncomes: number;
  totalExpenses: number;
  totalRefunds: number;
  netDebts: number; // +Borrow -Lend for this wallet
  transfersIn: number; // transfers TO this wallet
  transfersOut: number; // transfers FROM this wallet
}

export interface WalletBalanceSnapshot {
  accountId: string;
  type: AccountType;
  name: string;
  openingBalance: number;
  openingDate: IsoDay | null;
  isCalibrated: boolean; // openingDate !== null || openingBalance !== 0
  totalIncomes: number;
  totalExpenses: number;
  totalRefunds: number;
  netDebts: number;
  transfersIn: number;
  transfersOut: number;
  allTimeNetFlow: number; // incomes - expenses + refunds + (includeDebts ? netDebts : 0) + transfersIn - transfersOut
  currentBalance: number; // openingBalance + allTimeNetFlow
}

export interface RecurringCommitRule {
  kind: 'expense' | 'income';
  amount: number;
  frequency: 'weekly' | 'monthly';
  dayOfPeriod: number;
  nextDueDate: IsoDay;
  isActive: boolean;
}

export interface SpendableInput {
  wallets: ReadonlyArray<WalletFlowInput>;
  today: IsoDay;
  weekStart: WeekStartDay;
  monthNetSpent: number;
  todayNetSpent: number;
  monthlyBudget: number; // 0 when no monthly budget set
  recurringRules: ReadonlyArray<RecurringCommitRule>;
  includeDebts: boolean;
  reserveRecurring: boolean;
}

export interface SpendableBreakdown {
  wallets: WalletBalanceSnapshot[];
  cashBalance: number;
  bankBalance: number;
  currentBalance: number; // sum of wallets (cash + bank)
  openingBalance: number; // sum of wallet openingBalances
  isCalibrated: boolean; // true if ANY wallet is calibrated
  totalIncomes: number;
  totalExpenses: number;
  totalRefunds: number;
  netDebts: number;
  allTimeNetFlow: number;
  committedRecurringThisMonth: number;
  freeCash: number;
  monthlyBudget: number;
  effectiveMonthRemaining: number;
  limitSource: 'cash' | 'budget';
  dailyAllowance: number;
  spendableToday: number;
  todayOver: number;
  spendableWeek: number;
  spendableMonth: number;
  daysLeftInMonth: number;
  daysLeftInWeek: number;
  deficit: number;
  isNegativeBalance: boolean;
}

const MAX_RECURRING_ITERATIONS = 6;

type WalletFlowNumbers = Pick<
  WalletFlowInput,
  'totalIncomes' | 'totalExpenses' | 'totalRefunds' | 'netDebts' | 'transfersIn' | 'transfersOut'
>;

const computeWalletNetFlowUnits = (wallet: WalletFlowNumbers, includeDebts: boolean): number =>
  toMoneyUnits(wallet.totalIncomes) -
  toMoneyUnits(wallet.totalExpenses) +
  toMoneyUnits(wallet.totalRefunds) +
  (includeDebts ? toMoneyUnits(wallet.netDebts) : 0) +
  toMoneyUnits(wallet.transfersIn) -
  toMoneyUnits(wallet.transfersOut);

/**
 * Computes all-time net cashflow for a single wallet at fixed 10⁴ integer precision.
 */
export const computeWalletNetFlow = (wallet: WalletFlowNumbers, includeDebts: boolean): number =>
  fromMoneyUnits(computeWalletNetFlowUnits(wallet, includeDebts));

/**
 * Computes the opening balance required so that `openingBalance + walletNetFlow === targetBalance`.
 */
export const computeReconciledOpeningBalance = (targetBalance: number, walletNetFlow: number): number =>
  fromMoneyUnits(toMoneyUnits(targetBalance) - toMoneyUnits(walletNetFlow));

/**
 * Sums all active recurring expense occurrences due on or before the end of `today`'s month.
 * Past-due occurrences whose `nextDueDate` is earlier than or within the current month are
 * included up to the end of the current month (capped at 6 occurrences per rule).
 * @internal
 */
export const computeCommittedRecurringInMonth = (rules: ReadonlyArray<RecurringCommitRule>, today: IsoDay): number => {
  const now = dayjs(today);
  const endOfMonth = now.date(daysInMonth(now.year(), now.month())).format('YYYY-MM-DD') as IsoDay;

  let totalUnits = 0;
  for (const rule of rules) {
    if (!rule.isActive || rule.kind !== 'expense' || rule.amount <= 0) {
      continue;
    }
    const amountUnits = toMoneyUnits(rule.amount);
    let dueDate = rule.nextDueDate;
    let iterations = 0;
    while (dueDate <= endOfMonth && iterations < MAX_RECURRING_ITERATIONS) {
      totalUnits += amountUnits;
      dueDate = computeNextDueDate(dueDate, rule.frequency, rule.dayOfPeriod);
      iterations += 1;
    }
  }
  return fromMoneyUnits(totalUnits);
};

/**
 * Computes inclusive remaining calendar days in the current month and current week
 * (clamped to the remaining days of the month).
 * @internal
 */
export const computeRemainingDaysInPeriod = (
  today: IsoDay,
  weekStart: WeekStartDay,
): {daysLeftInMonth: number; daysLeftInWeek: number} => {
  const now = dayjs(today);
  const monthDays = daysInMonth(now.year(), now.month());
  const daysLeftInMonth = Math.max(1, monthDays - now.date() + 1);
  const offset = weekStart === 'monday' ? 1 : 0;
  const daysLeftInWeekRaw = 7 - ((now.day() - offset + 7) % 7);
  const daysLeftInWeek = Math.min(daysLeftInWeekRaw, daysLeftInMonth);
  return {daysLeftInMonth, daysLeftInWeek};
};

/**
 * Computes the Start-of-Day Anchored spendable breakdown across all wallets,
 * applying optional debt inclusion, recurring commitment reservation, and
 * monthly budget ceiling without floating-point drift.
 */
export const computeSpendableBreakdown = (input: SpendableInput): SpendableBreakdown => {
  let cashBalanceUnits = 0;
  let bankBalanceUnits = 0;
  let openingBalanceUnits = 0;
  let totalIncomesUnits = 0;
  let totalExpensesUnits = 0;
  let totalRefundsUnits = 0;
  let netDebtsUnits = 0;
  let allTimeNetFlowUnits = 0;
  let isCalibrated = false;

  const wallets: WalletBalanceSnapshot[] = input.wallets.map(wallet => {
    const openingUnits = toMoneyUnits(wallet.openingBalance);
    const incomesUnits = toMoneyUnits(wallet.totalIncomes);
    const expensesUnits = toMoneyUnits(wallet.totalExpenses);
    const refundsUnits = toMoneyUnits(wallet.totalRefunds);
    const debtsUnits = toMoneyUnits(wallet.netDebts);
    const transfersInUnits = toMoneyUnits(wallet.transfersIn);
    const transfersOutUnits = toMoneyUnits(wallet.transfersOut);

    const netFlowUnits = computeWalletNetFlowUnits(wallet, input.includeDebts);
    const currentUnits = openingUnits + netFlowUnits;
    const walletCalibrated = wallet.openingDate !== null || openingUnits !== 0;

    if (wallet.type === 'bank') {
      bankBalanceUnits += currentUnits;
    } else {
      cashBalanceUnits += currentUnits;
    }
    openingBalanceUnits += openingUnits;
    totalIncomesUnits += incomesUnits;
    totalExpensesUnits += expensesUnits;
    totalRefundsUnits += refundsUnits;
    netDebtsUnits += debtsUnits;
    allTimeNetFlowUnits += netFlowUnits;
    if (walletCalibrated) {
      isCalibrated = true;
    }

    return {
      accountId: wallet.accountId,
      type: wallet.type,
      name: wallet.name,
      openingBalance: fromMoneyUnits(openingUnits),
      openingDate: wallet.openingDate,
      isCalibrated: walletCalibrated,
      totalIncomes: fromMoneyUnits(incomesUnits),
      totalExpenses: fromMoneyUnits(expensesUnits),
      totalRefunds: fromMoneyUnits(refundsUnits),
      netDebts: fromMoneyUnits(debtsUnits),
      transfersIn: fromMoneyUnits(transfersInUnits),
      transfersOut: fromMoneyUnits(transfersOutUnits),
      allTimeNetFlow: fromMoneyUnits(netFlowUnits),
      currentBalance: fromMoneyUnits(currentUnits),
    };
  });

  const currentBalanceUnits = cashBalanceUnits + bankBalanceUnits;
  const committedUnits = toMoneyUnits(computeCommittedRecurringInMonth(input.recurringRules, input.today));
  const freeCashUnits = input.reserveRecurring ? currentBalanceUnits - committedUnits : currentBalanceUnits;

  const monthlyBudgetUnits = toMoneyUnits(Math.max(0, input.monthlyBudget));
  const monthNetSpentUnits = toMoneyUnits(input.monthNetSpent);

  let effectiveMonthRemainingUnits: number;
  let limitSource: 'cash' | 'budget';
  if (monthlyBudgetUnits > 0) {
    const budgetRemainingUnits = monthlyBudgetUnits - monthNetSpentUnits;
    effectiveMonthRemainingUnits = Math.min(freeCashUnits, budgetRemainingUnits);
    limitSource = freeCashUnits <= budgetRemainingUnits ? 'cash' : 'budget';
  } else {
    effectiveMonthRemainingUnits = freeCashUnits;
    limitSource = 'cash';
  }

  const {daysLeftInMonth, daysLeftInWeek} = computeRemainingDaysInPeriod(input.today, input.weekStart);
  const todayPositiveSpendUnits = Math.max(0, toMoneyUnits(input.todayNetSpent));

  let dailyAllowanceUnits = 0;
  let spendableTodayUnits = 0;
  let todayOverUnits = 0;
  let spendableWeekUnits = 0;
  let spendableMonthUnits = 0;
  let deficitUnits = 0;

  if (effectiveMonthRemainingUnits <= 0) {
    deficitUnits = Math.abs(effectiveMonthRemainingUnits);
  } else {
    const poolBeforeTodayUnits = effectiveMonthRemainingUnits + todayPositiveSpendUnits;
    dailyAllowanceUnits = Math.round(poolBeforeTodayUnits / daysLeftInMonth);
    spendableTodayUnits = Math.min(
      effectiveMonthRemainingUnits,
      Math.max(0, dailyAllowanceUnits - todayPositiveSpendUnits),
    );
    todayOverUnits = Math.max(0, todayPositiveSpendUnits - dailyAllowanceUnits);
    spendableWeekUnits = Math.min(
      effectiveMonthRemainingUnits,
      Math.max(0, dailyAllowanceUnits * daysLeftInWeek - todayPositiveSpendUnits),
    );
    spendableMonthUnits = effectiveMonthRemainingUnits;
  }

  return {
    wallets,
    cashBalance: fromMoneyUnits(cashBalanceUnits),
    bankBalance: fromMoneyUnits(bankBalanceUnits),
    currentBalance: fromMoneyUnits(currentBalanceUnits),
    openingBalance: fromMoneyUnits(openingBalanceUnits),
    isCalibrated,
    totalIncomes: fromMoneyUnits(totalIncomesUnits),
    totalExpenses: fromMoneyUnits(totalExpensesUnits),
    totalRefunds: fromMoneyUnits(totalRefundsUnits),
    netDebts: fromMoneyUnits(netDebtsUnits),
    allTimeNetFlow: fromMoneyUnits(allTimeNetFlowUnits),
    committedRecurringThisMonth: fromMoneyUnits(committedUnits),
    freeCash: fromMoneyUnits(freeCashUnits),
    monthlyBudget: fromMoneyUnits(monthlyBudgetUnits),
    effectiveMonthRemaining: fromMoneyUnits(effectiveMonthRemainingUnits),
    limitSource,
    dailyAllowance: fromMoneyUnits(dailyAllowanceUnits),
    spendableToday: fromMoneyUnits(spendableTodayUnits),
    todayOver: fromMoneyUnits(todayOverUnits),
    spendableWeek: fromMoneyUnits(spendableWeekUnits),
    spendableMonth: fromMoneyUnits(spendableMonthUnits),
    daysLeftInMonth,
    daysLeftInWeek,
    deficit: fromMoneyUnits(deficitUnits),
    isNegativeBalance: currentBalanceUnits < 0,
  };
};
