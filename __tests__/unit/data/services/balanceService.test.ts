import * as services from '../../../harness/services';
import {ensureDefaultWallets, setWalletOpeningBalance} from '../../../../src/data/services/accountService';
import {getBalanceSummary} from '../../../../src/data/services/balanceService';
import type {IsoDay} from '../../../../src/domain/types';

describe('balanceService', () => {
  let userId = '';

  beforeEach(async () => {
    await services.deleteAllData();
    userId = await services.createUser('Ada', '');
    await ensureDefaultWallets(userId);
  });

  it('aggregates opening balances across cash and bank wallets', async () => {
    const today = '2026-12-22' as IsoDay;
    const wallets = await ensureDefaultWallets(userId);
    await setWalletOpeningBalance(userId, wallets.cash.id, 1_000_000, today);
    await setWalletOpeningBalance(userId, wallets.bank.id, 4_000_000, today);

    const summary = await getBalanceSummary(userId, today, 'monday', {
      includeDebts: false,
      reserveRecurring: false,
    });
    expect(summary.currentBalance).toBe(5_000_000);
    expect(summary.cashBalance).toBe(1_000_000);
    expect(summary.bankBalance).toBe(4_000_000);
  });
});
