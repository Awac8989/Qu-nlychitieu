import * as services from '../../../harness/services';
import {ensureDefaultWallets} from '../../../../src/data/services/accountService';
import {createTransfer, deleteTransfer, listRecentTransfers} from '../../../../src/data/services/transferService';

describe('transferService', () => {
  let userId = '';

  beforeEach(async () => {
    await services.deleteAllData();
    userId = await services.createUser('Ada', '');
    await ensureDefaultWallets(userId);
  });

  it('creates, lists, and deletes a wallet-to-wallet transfer', async () => {
    const wallets = await ensureDefaultWallets(userId);
    const id = await createTransfer(userId, {
      fromAccountId: wallets.bank.id,
      toAccountId: wallets.cash.id,
      amount: 500_000,
      date: '2026-12-22',
      note: 'Rút ATM',
    });

    const listed = await listRecentTransfers(userId);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      id,
      fromAccountId: wallets.bank.id,
      toAccountId: wallets.cash.id,
      amount: 500_000,
      note: 'Rút ATM',
    });

    expect(await deleteTransfer(userId, id)).toBe(true);
    expect(await listRecentTransfers(userId)).toHaveLength(0);
  });

  it('rejects same-account or non-positive transfers', async () => {
    const wallets = await ensureDefaultWallets(userId);
    await expect(
      createTransfer(userId, {
        fromAccountId: wallets.cash.id,
        toAccountId: wallets.cash.id,
        amount: 100,
        date: '2026-12-22',
        note: '',
      }),
    ).rejects.toThrow('sameAccount');
    await expect(
      createTransfer(userId, {
        fromAccountId: wallets.bank.id,
        toAccountId: wallets.cash.id,
        amount: 0,
        date: '2026-12-22',
        note: '',
      }),
    ).rejects.toThrow('amountNotPositive');
  });
});
