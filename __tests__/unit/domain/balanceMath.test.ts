import {
  computeCommittedRecurringInMonth,
  computeReconciledOpeningBalance,
  computeRemainingDaysInPeriod,
  computeSpendableBreakdown,
  computeWalletNetFlow,
  type RecurringCommitRule,
  type SpendableInput,
  type WalletFlowInput,
} from '../../../src/domain/balanceMath';
import {toAccountType} from '../../../src/domain/types';

const makeWallet = (overrides: Partial<WalletFlowInput> = {}): WalletFlowInput => ({
  accountId: 'acct_cash_1',
  type: 'cash',
  name: 'Cash',
  openingBalance: 0,
  openingDate: null,
  totalIncomes: 0,
  totalExpenses: 0,
  totalRefunds: 0,
  netDebts: 0,
  transfersIn: 0,
  transfersOut: 0,
  ...overrides,
});

const makeInput = (overrides: Partial<SpendableInput> = {}): SpendableInput => ({
  wallets: [
    makeWallet({accountId: 'cash', type: 'cash', name: 'Cash'}),
    makeWallet({accountId: 'bank', type: 'bank', name: 'Bank'}),
  ],
  today: '2026-12-22',
  weekStart: 'monday',
  monthNetSpent: 0,
  todayNetSpent: 0,
  monthlyBudget: 0,
  recurringRules: [],
  includeDebts: true,
  reserveRecurring: true,
  ...overrides,
});

describe('toAccountType', () => {
  it('normalises bank spellings and defaults everything else to cash', () => {
    expect(toAccountType('bank')).toBe('bank');
    expect(toAccountType('  BANK  ')).toBe('bank');
    expect(toAccountType('cash')).toBe('cash');
    expect(toAccountType('wallet')).toBe('cash');
    expect(toAccountType('')).toBe('cash');
    expect(toAccountType(null)).toBe('cash');
    expect(toAccountType(undefined)).toBe('cash');
  });
});

describe('computeWalletNetFlow & computeReconciledOpeningBalance', () => {
  it('computes net flow with and without debts at exact 10^4 precision', () => {
    const flow = {
      totalIncomes: 100.1,
      totalExpenses: 40.2,
      totalRefunds: 5.3,
      netDebts: -10.1,
      transfersIn: 20,
      transfersOut: 5,
    };
    expect(computeWalletNetFlow(flow, true)).toBe(70.1);
    expect(computeWalletNetFlow(flow, false)).toBe(80.2);
  });

  it('reconciles opening balance so openingBalance + walletNetFlow === targetBalance', () => {
    expect(computeReconciledOpeningBalance(5_000_000, 1_250_000)).toBe(3_750_000);
    expect(computeReconciledOpeningBalance(100.3, 0.1)).toBe(100.2);
    expect(computeReconciledOpeningBalance(0, 500_000)).toBe(-500_000);
  });
});

describe('computeCommittedRecurringInMonth', () => {
  it('sums active expense occurrences due through end of month and ignores income/inactive/non-positive rules', () => {
    const rules: RecurringCommitRule[] = [
      // Monthly expense due later this month (1 occurrence: Dec 25)
      {
        kind: 'expense',
        amount: 1_500_000,
        frequency: 'monthly',
        dayOfPeriod: 25,
        nextDueDate: '2026-12-25',
        isActive: true,
      },
      // Monthly expense due next month (0 occurrences)
      {
        kind: 'expense',
        amount: 2_000_000,
        frequency: 'monthly',
        dayOfPeriod: 5,
        nextDueDate: '2027-01-05',
        isActive: true,
      },
      // Weekly expense due Dec 22 -> Dec 22 & Dec 29 (2 occurrences)
      {
        kind: 'expense',
        amount: 200_000,
        frequency: 'weekly',
        dayOfPeriod: 3,
        nextDueDate: '2026-12-22',
        isActive: true,
      },
      // Inactive expense (ignored)
      {
        kind: 'expense',
        amount: 999_000,
        frequency: 'monthly',
        dayOfPeriod: 23,
        nextDueDate: '2026-12-23',
        isActive: false,
      },
      // Active income (ignored)
      {
        kind: 'income',
        amount: 15_000_000,
        frequency: 'monthly',
        dayOfPeriod: 28,
        nextDueDate: '2026-12-28',
        isActive: true,
      },
      // Zero amount (ignored)
      {kind: 'expense', amount: 0, frequency: 'monthly', dayOfPeriod: 24, nextDueDate: '2026-12-24', isActive: true},
    ];
    expect(computeCommittedRecurringInMonth(rules, '2026-12-22')).toBe(1_900_000);
  });

  it('includes past-due occurrences and enforces the 6-iteration safety cap per rule', () => {
    const pastDueMonthly: RecurringCommitRule = {
      kind: 'expense',
      amount: 100,
      frequency: 'monthly',
      dayOfPeriod: 15,
      nextDueDate: '2026-11-15',
      isActive: true,
    };
    // Nov 15 + Dec 15 = 2 occurrences
    expect(computeCommittedRecurringInMonth([pastDueMonthly], '2026-12-22')).toBe(200);

    const veryOldWeekly: RecurringCommitRule = {
      kind: 'expense',
      amount: 50,
      frequency: 'weekly',
      dayOfPeriod: 2,
      nextDueDate: '2026-01-05',
      isActive: true,
    };
    // Capped at 6 iterations
    expect(computeCommittedRecurringInMonth([veryOldWeekly], '2026-12-22')).toBe(300);
  });
});

describe('computeRemainingDaysInPeriod', () => {
  it('computes days left for Monday and Sunday week starts', () => {
    // 2026-12-22 is Tuesday, 31 days in Dec -> 10 days left in month
    expect(computeRemainingDaysInPeriod('2026-12-22', 'monday')).toEqual({daysLeftInMonth: 10, daysLeftInWeek: 6});
    expect(computeRemainingDaysInPeriod('2026-12-22', 'sunday')).toEqual({daysLeftInMonth: 10, daysLeftInWeek: 5});

    // 2026-12-20 is Sunday -> 1 day left under Monday start, 7 days left under Sunday start
    expect(computeRemainingDaysInPeriod('2026-12-20', 'monday')).toEqual({daysLeftInMonth: 12, daysLeftInWeek: 1});
    expect(computeRemainingDaysInPeriod('2026-12-20', 'sunday')).toEqual({daysLeftInMonth: 12, daysLeftInWeek: 7});
  });

  it('clamps daysLeftInWeek to daysLeftInMonth at month end', () => {
    // 2026-12-30 is Wednesday (5 days left in Mon-Sun week), but only 2 days left in Dec
    expect(computeRemainingDaysInPeriod('2026-12-30', 'monday')).toEqual({daysLeftInMonth: 2, daysLeftInWeek: 2});
    // Last day of leap February
    expect(computeRemainingDaysInPeriod('2028-02-29', 'monday')).toEqual({daysLeftInMonth: 1, daysLeftInWeek: 1});
  });
});

describe('computeSpendableBreakdown', () => {
  it('keeps total balance neutral across wallet transfers while updating per-wallet balances', () => {
    const res = computeSpendableBreakdown(
      makeInput({
        wallets: [
          makeWallet({
            accountId: 'cash',
            type: 'cash',
            name: 'Cash',
            openingBalance: 1_000_000,
            openingDate: '2026-12-01',
            transfersIn: 2_000_000,
          }),
          makeWallet({
            accountId: 'bank',
            type: 'bank',
            name: 'Bank',
            openingBalance: 10_000_000,
            openingDate: '2026-12-01',
            transfersOut: 2_000_000,
          }),
        ],
      }),
    );

    expect(res.cashBalance).toBe(3_000_000);
    expect(res.bankBalance).toBe(8_000_000);
    expect(res.currentBalance).toBe(11_000_000);
    expect(res.openingBalance).toBe(11_000_000);
    expect(res.allTimeNetFlow).toBe(0);
    expect(res.isCalibrated).toBe(true);
    expect(res.isNegativeBalance).toBe(false);
  });

  it('detects uncalibrated vs calibrated wallets accurately', () => {
    const uncalibrated = computeSpendableBreakdown(makeInput());
    expect(uncalibrated.isCalibrated).toBe(false);
    expect(uncalibrated.wallets.every(w => !w.isCalibrated)).toBe(true);

    const calibratedByBalance = computeSpendableBreakdown(
      makeInput({
        wallets: [
          makeWallet({accountId: 'cash', type: 'cash', openingBalance: 0, openingDate: null}),
          makeWallet({accountId: 'bank', type: 'bank', openingBalance: 500_000, openingDate: null}),
        ],
      }),
    );
    expect(calibratedByBalance.isCalibrated).toBe(true);
    expect(calibratedByBalance.wallets[0]?.isCalibrated).toBe(false);
    expect(calibratedByBalance.wallets[1]?.isCalibrated).toBe(true);
  });

  it('anchors dailyAllowance to start-of-day so spending today reduces spendableToday without dropping dailyAllowance', () => {
    // 2026-12-22: 10 days left in month, 6 days left in Mon-Sun week.
    // Start of day balance = 10_000_000 -> dailyAllowance = 1_000_000.
    // After spending 300_000 today: currentBalance = 9_700_000, todayNetSpent = 300_000.
    const res = computeSpendableBreakdown(
      makeInput({
        wallets: [makeWallet({accountId: 'cash', type: 'cash', openingBalance: 10_000_000, totalExpenses: 300_000})],
        today: '2026-12-22',
        weekStart: 'monday',
        todayNetSpent: 300_000,
        monthNetSpent: 300_000,
      }),
    );

    expect(res.currentBalance).toBe(9_700_000);
    expect(res.dailyAllowance).toBe(1_000_000);
    expect(res.spendableToday).toBe(700_000);
    expect(res.todayOver).toBe(0);
    expect(res.spendableWeek).toBe(5_700_000); // 1M * 6 - 300k
    expect(res.spendableMonth).toBe(9_700_000);
    expect(res.limitSource).toBe('cash');
    expect(res.deficit).toBe(0);
  });

  it('tracks todayOver when today spending exceeds dailyAllowance', () => {
    // Start of day balance = 10_000_000 (10 days left) -> dailyAllowance = 1_000_000.
    // Spent 1_400_000 today -> currentBalance = 8_600_000.
    const res = computeSpendableBreakdown(
      makeInput({
        wallets: [makeWallet({accountId: 'cash', type: 'cash', openingBalance: 10_000_000, totalExpenses: 1_400_000})],
        today: '2026-12-22',
        weekStart: 'monday',
        todayNetSpent: 1_400_000,
      }),
    );

    expect(res.dailyAllowance).toBe(1_000_000);
    expect(res.spendableToday).toBe(0);
    expect(res.todayOver).toBe(400_000);
    expect(res.spendableWeek).toBe(4_600_000); // 6M - 1.4M
    expect(res.spendableMonth).toBe(8_600_000);
  });

  it('clamps to monthlyBudget when budget remaining is tighter than free cash, and vice versa', () => {
    const budgetTighter = computeSpendableBreakdown(
      makeInput({
        wallets: [makeWallet({openingBalance: 20_000_000})],
        monthlyBudget: 8_000_000,
        monthNetSpent: 3_000_000,
      }),
    );
    expect(budgetTighter.limitSource).toBe('budget');
    expect(budgetTighter.effectiveMonthRemaining).toBe(5_000_000);
    expect(budgetTighter.spendableMonth).toBe(5_000_000);
    expect(budgetTighter.dailyAllowance).toBe(500_000);

    const cashTighter = computeSpendableBreakdown(
      makeInput({
        wallets: [makeWallet({openingBalance: 4_000_000})],
        monthlyBudget: 8_000_000,
        monthNetSpent: 1_000_000,
      }),
    );
    expect(cashTighter.limitSource).toBe('cash');
    expect(cashTighter.effectiveMonthRemaining).toBe(4_000_000);
    expect(cashTighter.spendableMonth).toBe(4_000_000);
  });

  it('respects includeDebts and reserveRecurring toggles', () => {
    const rules: RecurringCommitRule[] = [
      {
        kind: 'expense',
        amount: 1_000_000,
        frequency: 'monthly',
        dayOfPeriod: 28,
        nextDueDate: '2026-12-28',
        isActive: true,
      },
    ];
    const withBoth = computeSpendableBreakdown(
      makeInput({
        wallets: [makeWallet({openingBalance: 5_000_000, netDebts: -500_000})],
        recurringRules: rules,
        includeDebts: true,
        reserveRecurring: true,
      }),
    );
    expect(withBoth.currentBalance).toBe(4_500_000);
    expect(withBoth.committedRecurringThisMonth).toBe(1_000_000);
    expect(withBoth.freeCash).toBe(3_500_000);

    const withNeither = computeSpendableBreakdown(
      makeInput({
        wallets: [makeWallet({openingBalance: 5_000_000, netDebts: -500_000})],
        recurringRules: rules,
        includeDebts: false,
        reserveRecurring: false,
      }),
    );
    expect(withNeither.currentBalance).toBe(5_000_000);
    expect(withNeither.committedRecurringThisMonth).toBe(1_000_000);
    expect(withNeither.freeCash).toBe(5_000_000);
  });

  it('handles deficit / negative balance and negative todayNetSpent (net refund day) cleanly', () => {
    const negative = computeSpendableBreakdown(
      makeInput({
        wallets: [makeWallet({openingBalance: 0, totalExpenses: 500_000})],
        todayNetSpent: 200_000,
      }),
    );
    expect(negative.isNegativeBalance).toBe(true);
    expect(negative.effectiveMonthRemaining).toBe(-500_000);
    expect(negative.deficit).toBe(500_000);
    expect(negative.dailyAllowance).toBe(0);
    expect(negative.spendableToday).toBe(0);
    expect(negative.todayOver).toBe(0);
    expect(negative.spendableWeek).toBe(0);
    expect(negative.spendableMonth).toBe(0);

    const netRefundDay = computeSpendableBreakdown(
      makeInput({
        wallets: [makeWallet({openingBalance: 1_000_000, totalRefunds: 200_000})],
        todayNetSpent: -200_000,
      }),
    );
    // Negative todayNetSpent is clamped to 0 for todayPositiveSpend
    expect(netRefundDay.dailyAllowance).toBe(120_000);
    expect(netRefundDay.spendableToday).toBe(120_000);
    expect(netRefundDay.todayOver).toBe(0);
  });

  it('always preserves 0 <= spendableToday <= spendableWeek <= spendableMonth <= freeCash under non-divisible rounding', () => {
    const res = computeSpendableBreakdown(
      makeInput({
        wallets: [makeWallet({openingBalance: 100.0001})],
        today: '2026-12-25', // 7 days left in month, 3 days left in Mon-Sun week
        weekStart: 'monday',
        todayNetSpent: 0.0001,
      }),
    );
    expect(res.spendableToday).toBeGreaterThanOrEqual(0);
    expect(res.spendableToday).toBeLessThanOrEqual(res.spendableWeek);
    expect(res.spendableWeek).toBeLessThanOrEqual(res.spendableMonth);
    expect(res.spendableMonth).toBeLessThanOrEqual(Math.max(res.freeCash, 0));
  });
});
