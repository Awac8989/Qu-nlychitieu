import {database} from '../../src/data/database/database';
import {Account} from '../../src/data/database/models/Account';
import {Expense} from '../../src/data/database/models/Expense';
import * as services from '../harness/services';
import * as debtService from '../../src/data/services/debtService';
import * as accountService from '../../src/data/services/accountService';
import * as transferService from '../../src/data/services/transferService';
import * as balanceService from '../../src/data/services/balanceService';
import * as refunds from '../../src/data/services/refundService';
import * as incomes from '../../src/data/services/incomeService';
import * as recurring from '../../src/data/services/recurringService';
import * as budgets from '../../src/data/services/budgetService';
import {getAllData} from '../../src/data/services/getService';
import {importAllData} from '../../src/data/services/importService';
import {validateExportEnvelope} from '../../src/data/backup/export/validate';
import {upgradeExportData} from '../../src/data/backup/export/upgrader';
import {buildImportPlan} from '../../src/data/backup/import/planner';
import {CURRENT_EXPORT_VERSION} from '../../src/data/backup/export/format';
import {store} from '../../src/store/store';
import {resetSession} from '../../src/store/rootReducer';
import {bootstrapSession} from '../../src/store/bootstrapSession';
import {
  fetchBalanceSummary,
  resetBalance,
  selectBalanceStatus,
  selectBalanceSummary,
  selectWalletSnapshots,
} from '../../src/store/slices/balanceSlice';
import {fetchUserData} from '../../src/store/slices/userIdSlice';

const setUp = async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  const userId = await services.createUser('An', 'an@example.com');
  await services.createCurrency('VND', '₫', 'Vietnamese Dong', userId);
  const food = await services.createCategory('Food', userId, 'utensils', '#111111', 'expense');
  const income = `inc_${userId}`;
  const friend = await services.createDebtor('Binh', 'Friend', userId, 'user', '#222222');
  return {userId, food, income, friend};
};

describe('dual wallets & accountService (v8)', () => {
  it('ensureDefaultWallets seeds Bank alongside Cash and resolves by type even with custom ids', async () => {
    const {userId} = await setUp();
    const first = await accountService.ensureDefaultWallets(userId);
    expect(first.cash.type).toBe('cash');
    expect(first.bank.type).toBe('bank');
    expect(first.bank.currency).toBe('VND');
    expect(first.wallets.map(w => w.type)).toEqual(['cash', 'bank']);

    // Idempotent second call
    const second = await accountService.getWallets(userId);
    expect(second.map(w => w.id)).toEqual(first.wallets.map(w => w.id));

    // Restored bank wallet with a nanoid-like id (not acct_bank_*) is resolved by type
    await database.write(async () => {
      const bankModel = await database.get<Account>('accounts').find(first.bank.id);
      await bankModel.destroyPermanently();
      await database.get<Account>('accounts').create(a => {
        a._raw.id = 'custom_bank_nanoid_123';
        a.userId = userId;
        a.name = 'Bank';
        a.type = 'bank';
        a.currency = 'VND';
        a.openingBalance = 500;
        a.openingDate = '2026-11-01';
        a.isDefault = false;
        a.accountStatus = true;
        a.sortOrder = 1;
        a.icon = 'bank';
        a.color = '#2563EB';
      });
    });

    const restored = await accountService.ensureDefaultWallets(userId);
    expect(restored.bank.id).toBe('custom_bank_nanoid_123');
    expect(restored.wallets).toHaveLength(2);
  });

  it('resolveWalletId returns owned wallet, falls back to default, and recreates missing default', async () => {
    const {userId} = await setUp();
    const {cash, bank} = await accountService.ensureDefaultWallets(userId);
    expect(await accountService.resolveWalletId(userId, bank.id)).toBe(bank.id);
    expect(await accountService.resolveWalletId(userId, 'non_existent')).toBe(cash.id);
    expect(await accountService.resolveWalletId(userId)).toBe(cash.id);

    await database.write(async () => {
      const all = await database.get<Account>('accounts').query().fetch();
      await database.batch(all.map(a => a.prepareDestroyPermanently()));
    });
    expect(await accountService.resolveWalletId(userId)).toBe(`acct_${userId}`);
  });

  it('setWalletOpeningBalance and reconcileWalletBalance compute exact per-wallet opening balances', async () => {
    const {userId, food, income, friend} = await setUp();
    const {cash, bank} = await accountService.ensureDefaultWallets(userId);

    await accountService.setWalletOpeningBalance(userId, cash.id, 1000, '2026-11-01');
    await expect(accountService.setWalletOpeningBalance(userId, cash.id, Number.NaN, '2026-11-01')).rejects.toThrow();
    await expect(accountService.setWalletOpeningBalance('other_user', cash.id, 500, '2026-11-01')).rejects.toThrow();

    // Cash flows: +500 income, -200 expense, +50 refund, +100 legacy borrow (null accountId -> Cash), -300 transfer out -> net = +150
    await incomes.createIncome(userId, {
      categoryId: income,
      amount: 500,
      date: '2026-11-02',
      note: 'Cash in',
      accountId: cash.id,
    });
    const lunch = await services.createExpense(userId, 'Lunch', 200, '', food, '2026-11-03T12:00:00', {
      accountId: cash.id,
    });
    await refunds.createRefund(lunch, {amount: 50, date: '2026-11-03T14:00:00', note: 'overcharge'});
    await services.createDebt(userId, 100, 'Borrowed cash', friend, '2026-11-04', 'Borrow'); // null accountId -> Cash
    await transferService.createTransfer(userId, {
      fromAccountId: cash.id,
      toAccountId: bank.id,
      amount: 300,
      date: '2026-11-05',
      note: 'Deposit',
    });

    // Bank flows: +300 transfer in, -50 bank lend -> net = +250 (with debts) or +300 (without debts)
    await services.createDebt(userId, 50, 'Bank lend', friend, '2026-11-06', 'Lend', bank.id);

    const cashReconciled = await accountService.reconcileWalletBalance(userId, cash.id, 2000, '2026-11-10', true);
    expect(cashReconciled).toEqual({openingBalance: 1850, currentBalance: 2000});

    const bankReconciledWithDebts = await accountService.reconcileWalletBalance(
      userId,
      bank.id,
      1000,
      '2026-11-10',
      true,
    );
    expect(bankReconciledWithDebts).toEqual({openingBalance: 750, currentBalance: 1000});

    const bankReconciledNoDebts = await accountService.reconcileWalletBalance(
      userId,
      bank.id,
      1000,
      '2026-11-10',
      false,
    );
    expect(bankReconciledNoDebts).toEqual({openingBalance: 700, currentBalance: 1000});

    await expect(
      accountService.reconcileWalletBalance(userId, bank.id, Number.POSITIVE_INFINITY, '2026-11-10', true),
    ).rejects.toThrow();
    await expect(
      accountService.reconcileWalletBalance('wrong_user', bank.id, 1000, '2026-11-10', true),
    ).rejects.toThrow();
  });
});

describe('transferService (v8)', () => {
  it('creates, lists newest-first with limit, validates rules, and deletes owned transfers', async () => {
    const {userId} = await setUp();
    const {cash, bank} = await accountService.ensureDefaultWallets(userId);

    await expect(
      transferService.createTransfer(userId, {
        fromAccountId: cash.id,
        toAccountId: cash.id,
        amount: 100,
        date: '2026-11-05',
        note: '',
      }),
    ).rejects.toMatchObject({name: 'TransferRuleError', rule: 'sameAccount'});

    await expect(
      transferService.createTransfer(userId, {
        fromAccountId: cash.id,
        toAccountId: bank.id,
        amount: 0,
        date: '2026-11-05',
        note: '',
      }),
    ).rejects.toMatchObject({name: 'TransferRuleError', rule: 'amountNotPositive'});

    await expect(
      transferService.createTransfer(userId, {
        fromAccountId: cash.id,
        toAccountId: 'missing_acct',
        amount: 100,
        date: '2026-11-05',
        note: '',
      }),
    ).rejects.toMatchObject({name: 'TransferRuleError', rule: 'accountNotFound'});

    const t1 = await transferService.createTransfer(userId, {
      fromAccountId: bank.id,
      toAccountId: cash.id,
      amount: 500,
      date: '2026-11-01',
      note: ' ATM ',
    });
    const t2 = await transferService.createTransfer(userId, {
      fromAccountId: cash.id,
      toAccountId: bank.id,
      amount: 200,
      date: '2026-11-08',
      note: 'Deposit',
    });

    const listed = await transferService.listRecentTransfers(userId, 1);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({id: t2, amount: 200, note: 'Deposit'});

    expect(await transferService.deleteTransfer('other_user', t1)).toBe(false);
    expect(await transferService.deleteTransfer(userId, t1)).toBe(true);
    expect((await transferService.listRecentTransfers(userId)).map(t => t.id)).toEqual([t2]);
  });
});

describe('wallet propagation across expenses, refunds, incomes, debts, recurring', () => {
  it('cascades expense wallet changes to child refunds atomically and forwards recurring accountId', async () => {
    const {userId, food, income, friend} = await setUp();
    const {cash, bank} = await accountService.ensureDefaultWallets(userId);

    const expId = await services.createExpense(userId, 'Dinner', 400, '', food, '2026-11-05T19:00:00', {
      accountId: cash.id,
    });
    await refunds.createRefund(expId, {amount: 100, date: '2026-11-06T10:00:00', note: 'split'});

    // Change expense wallet Cash -> Bank: refund must follow!
    await services.updateExpenseById(expId, undefined, undefined, undefined, undefined, undefined, bank.id);
    const updatedExp = await services.getExpenseById(expId);
    expect(updatedExp?.accountId).toBe(bank.id);
    const expRefunds = await refunds.getRefundsByExpense(expId);
    expect(expRefunds[0]?.accountId).toBe(bank.id);

    // Income wallet create & update
    const incId = await incomes.createIncome(userId, {
      categoryId: income,
      amount: 5000,
      date: '2026-11-01',
      note: 'Pay',
      accountId: bank.id,
    });
    expect((await incomes.getIncomeById(incId))?.accountId).toBe(bank.id);
    await incomes.updateIncome(incId, {accountId: cash.id});
    expect((await incomes.getIncomeById(incId))?.accountId).toBe(cash.id);

    // Debt wallet create & update
    const debtId = await debtService.createDebt(userId, 300, 'Loan', friend, '2026-11-02', 'Borrow', bank.id);
    expect((await debtService.getDebtById(debtId))?.accountId).toBe(bank.id);
    await debtService.updateDebtById(debtId, undefined, undefined, undefined, undefined, cash.id);
    expect((await debtService.getDebtById(debtId))?.accountId).toBe(cash.id);
    await debtService.updateDebtById(debtId, undefined, undefined, undefined, undefined, null);
    expect((await debtService.getDebtById(debtId))?.accountId).toBeNull();

    // Recurring rule create, update, confirm -> forwards accountId to expense & income
    const ruleExpId = await recurring.createRecurringRule(userId, {
      kind: 'expense',
      title: 'Internet',
      amount: 250,
      categoryId: food,
      frequency: 'monthly',
      dayOfPeriod: 10,
      today: '2026-11-10',
      accountId: bank.id,
    });
    await recurring.updateRecurringRule(ruleExpId, {
      title: 'Fiber',
      amount: 300,
      categoryId: food,
      frequency: 'monthly',
      dayOfPeriod: 10,
      isActive: true,
      accountId: bank.id,
    });
    await expect(recurring.updateRecurringRule(ruleExpId, {amount: 0})).rejects.toThrow();
    const [expRule] = await recurring.getDueRecurringRules(userId, '2026-11-10');
    expect(expRule?.accountId).toBe(bank.id);
    await recurring.confirmDueRecurringRule(expRule!);

    const allExps = await database.get<Expense>('expenses').query().fetch();
    const fiber = allExps.find(e => e.title === 'Fiber');
    expect(fiber?.accountId).toBe(bank.id);

    const ruleIncId = await recurring.createRecurringRule(userId, {
      kind: 'income',
      title: 'Salary',
      amount: 10000,
      categoryId: income,
      frequency: 'monthly',
      dayOfPeriod: 10,
      today: '2026-11-10',
      accountId: bank.id,
    });
    const dueRules = await recurring.getDueRecurringRules(userId, '2026-11-10');
    const incRule = dueRules.find(r => r.id === ruleIncId);
    await recurring.confirmDueRecurringRule(incRule!);
    const novIncomes = await incomes.getIncomesByMonth(userId, '2026-11');
    expect(novIncomes.find(i => i.note === 'Salary')?.accountId).toBe(bank.id);
  });
});

describe('balanceService & balanceSlice', () => {
  it('computes dual-wallet spendable breakdown with budget ceiling, recurring reserve, and Redux thunk', async () => {
    const {userId, food, income, friend} = await setUp();
    const {cash, bank} = await accountService.ensureDefaultWallets(userId);

    await accountService.setWalletOpeningBalance(userId, cash.id, 1000, '2026-11-01');
    await accountService.setWalletOpeningBalance(userId, bank.id, 5000, '2026-11-01');
    await incomes.createIncome(userId, {
      categoryId: income,
      amount: 2000,
      date: '2026-11-05',
      note: 'Bonus',
      accountId: bank.id,
    });
    const groceries = await services.createExpense(userId, 'Groceries', 500, '', food, '2026-11-10T10:00:00', {
      accountId: cash.id,
    });
    await refunds.createRefund(groceries, {amount: 100, date: '2026-11-10T12:00:00', note: 'damaged item'});
    await transferService.createTransfer(userId, {
      fromAccountId: bank.id,
      toAccountId: cash.id,
      amount: 500,
      date: '2026-11-06',
      note: 'ATM',
    });
    await services.createDebt(userId, 200, 'Lend', friend, '2026-11-07', 'Lend', bank.id);
    await budgets.upsertBudget(userId, 3000, {kind: 'month', yearMonth: '2026-11'});
    await recurring.createRecurringRule(userId, {
      kind: 'expense',
      title: 'Rent',
      amount: 1000,
      categoryId: food,
      frequency: 'monthly',
      dayOfPeriod: 20,
      today: '2026-11-10',
      accountId: bank.id,
    });

    const summary = await balanceService.getBalanceSummary(userId, '2026-11-10', 'monday', {
      includeDebts: true,
      reserveRecurring: true,
    });
    // Cash: 1000 - 400 + 500 = 1100
    // Bank: 5000 + 2000 - 500 - 200 = 6300
    expect(summary.cashBalance).toBe(1100);
    expect(summary.bankBalance).toBe(6300);
    expect(summary.currentBalance).toBe(7400);
    expect(summary.committedRecurringThisMonth).toBe(1000);
    expect(summary.freeCash).toBe(6400);
    // Monthly budget remaining: 3000 - 400 = 2600 < freeCash (6400) -> budget binds
    expect(summary.limitSource).toBe('budget');
    expect(summary.effectiveMonthRemaining).toBe(2600);
    expect(summary.spendableToday).toBeLessThanOrEqual(summary.spendableWeek);
    expect(summary.spendableWeek).toBeLessThanOrEqual(summary.spendableMonth);

    // Redux integration via bootstrapSession & fetchBalanceSummary
    await store.dispatch(bootstrapSession());
    expect(selectBalanceStatus(store.getState())).toBe('ready');
    expect(selectWalletSnapshots(store.getState())).toHaveLength(2);

    await store.dispatch(
      fetchBalanceSummary({today: '2026-11-10', weekStart: 'monday', includeDebts: true, reserveRecurring: true}),
    );
    expect(selectBalanceSummary(store.getState())?.currentBalance).toBe(7400);

    // Reset clears slice
    store.dispatch(resetBalance());
    expect(selectBalanceSummary(store.getState())).toBeNull();
    expect(selectBalanceStatus(store.getState())).toBe('idle');

    // No-userId returns null and stays idle
    store.dispatch(resetSession());
    await store.dispatch(fetchBalanceSummary({today: '2026-11-10'}));
    expect(selectBalanceSummary(store.getState())).toBeNull();
    expect(selectBalanceStatus(store.getState())).toBe('idle');

    // Reload userId and verify error handling + stale request guard
    await store.dispatch(fetchUserData());
    const spy = jest.spyOn(balanceService, 'getBalanceSummary').mockRejectedValueOnce(new Error('boom'));
    await store.dispatch(fetchBalanceSummary({today: '2026-11-10'}));
    expect(selectBalanceStatus(store.getState())).toBe('error');
    spy.mockRestore();

    // Stale fulfilled & rejected responses are ignored when a newer fetch starts
    let resolveSlow!: (v: Awaited<ReturnType<typeof balanceService.getBalanceSummary>>) => void;
    let rejectSlow!: (err: Error) => void;
    const slowOk = new Promise<Awaited<ReturnType<typeof balanceService.getBalanceSummary>>>(r => {
      resolveSlow = r;
    });
    const slowErr = new Promise<Awaited<ReturnType<typeof balanceService.getBalanceSummary>>>((_, rej) => {
      rejectSlow = rej;
    });
    const staleSpy = jest
      .spyOn(balanceService, 'getBalanceSummary')
      .mockReturnValueOnce(slowOk)
      .mockReturnValueOnce(slowErr)
      .mockResolvedValueOnce(summary);
    const p1 = store.dispatch(fetchBalanceSummary({today: '2026-11-10'}));
    const p2 = store.dispatch(fetchBalanceSummary({today: '2026-11-10'}));
    const p3 = store.dispatch(fetchBalanceSummary({today: '2026-11-10'}));
    await p3;
    resolveSlow({...summary, currentBalance: 999999});
    rejectSlow(new Error('stale'));
    await Promise.all([p1, p2]);
    expect(selectBalanceSummary(store.getState())?.currentBalance).toBe(7400);
    expect(selectBalanceStatus(store.getState())).toBe('ready');
    staleSpy.mockRestore();
  });
});

describe('Backup / Export / Import v6', () => {
  it('round-trips transfers and debt account references losslessly and rejects invalid transfers in planner', async () => {
    const {userId, food, friend} = await setUp();
    const {cash, bank} = await accountService.ensureDefaultWallets(userId);

    await services.createExpense(userId, 'Coffee', 50, '', food, '2026-11-05T08:00:00', {accountId: bank.id});
    await services.createDebt(userId, 500, 'Bank loan', friend, '2026-11-06', 'Borrow', bank.id);
    await services.createDebt(userId, 200, 'Cash loan', friend, '2026-11-07', 'Lend', cash.id);
    await transferService.createTransfer(userId, {
      fromAccountId: bank.id,
      toAccountId: cash.id,
      amount: 1000,
      date: '2026-11-08',
      note: 'ATM withdrawal',
    });

    const exported = await getAllData();
    expect(exported).not.toBeNull();
    expect(exported!.transfers).toHaveLength(1);
    expect(exported!.transfers[0]).toMatchObject({
      fromAccount: 'Bank',
      toAccount: 'Cash',
      amount: 1000,
      note: 'ATM withdrawal',
    });
    expect(exported!.debts.find(d => d.description === 'Bank loan')?.account).toBe('Bank');
    expect(exported!.debts.find(d => d.description === 'Cash loan')?.account).toBeUndefined();

    const envelope = {key: 'zero-backup', version: CURRENT_EXPORT_VERSION, data: exported!};
    const validation = validateExportEnvelope(envelope);
    expect(validation.success).toBe(true);
    const upgraded = upgradeExportData(validation.data!);

    // Import into clean DB and verify transfer + debt account restored
    const result = await importAllData(upgraded);
    expect(result.stats.transfers).toBe(1);
    expect(result.stats.rejectedTransfers).toBe(0);

    const restoredTransfers = await transferService.listRecentTransfers(result.userId);
    expect(restoredTransfers).toHaveLength(1);
    expect(restoredTransfers[0]?.amount).toBe(1000);

    const restoredDebts = await debtService.getAllDebtsByUserId(result.userId);
    const restoredWallets = await accountService.getWallets(result.userId);
    const restoredBank = restoredWallets.find(w => w.type === 'bank')!;
    expect(restoredDebts.find(d => d.description === 'Bank loan')?.accountId).toBe(restoredBank.id);

    // Planner rejects self-transfers and unknown-account transfers
    const planWithBadTransfers = buildImportPlan({
      ...upgraded,
      transfers: [
        ...upgraded.transfers,
        {fromAccount: 'Bank', toAccount: 'Bank', amount: 100, date: '2026-11-09', note: 'self'},
        {fromAccount: 'Ghost', toAccount: 'Cash', amount: 100, date: '2026-11-09', note: 'unknown'},
      ],
    });
    expect(planWithBadTransfers.stats.transfers).toBe(1);
    expect(planWithBadTransfers.stats.rejectedTransfers).toBe(2);
  });
});
