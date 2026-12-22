import {Q, type Model} from '@nozbe/watermelondb';
import {database} from '../database/database';
import {Account} from '../database/models/Account';
import {Currency} from '../database/models/Currency';
import {
  BANK_ACCOUNT_COLOR,
  BANK_ACCOUNT_ICON,
  BANK_ACCOUNT_NAME,
  bankAccountId,
  DEFAULT_ACCOUNT_COLOR,
  DEFAULT_ACCOUNT_ICON,
  DEFAULT_ACCOUNT_NAME,
  defaultAccountId,
} from '../database/defaultAccount';
import {assertUserId} from './assertUserId';
import {computeReconciledOpeningBalance, computeWalletNetFlow} from '../../domain/balanceMath';
import {isIsoDay} from '../../domain/dates';
import {normalizeDebtType} from '../../domain/debtType';
import {fromMoneyUnits, toMoneyUnits} from '../../domain/money';
import {toAccountType, type AccountType, type IsoDay} from '../../domain/types';

export interface WalletInfo {
  id: string;
  userId: string;
  name: string;
  type: AccountType;
  currency: string;
  openingBalance: number;
  openingDate: IsoDay | null;
  isDefault: boolean;
  sortOrder: number;
  icon: string;
  color: string;
}

const toWalletInfo = (account: Account): WalletInfo => ({
  id: account.id,
  userId: account.userId,
  name: account.name,
  type: toAccountType(account.type),
  currency: account.currency,
  openingBalance: account.openingBalance,
  openingDate: account.openingDate && isIsoDay(account.openingDate) ? account.openingDate : null,
  isDefault: account.isDefault,
  sortOrder: account.sortOrder,
  icon: account.icon,
  color: account.color,
});

const sortWallets = (wallets: WalletInfo[]): WalletInfo[] =>
  [...wallets].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

/**
 * The user's default account as a prepared create, for a caller's own batch
 * (createUser, import). Must run inside a writer.
 */
export const prepareDefaultAccount = (userId: string, currency: string): Account =>
  database.get<Account>('accounts').prepareCreate(account => {
    account._raw.id = defaultAccountId(userId);
    account.userId = userId;
    account.name = DEFAULT_ACCOUNT_NAME;
    account.type = 'cash';
    account.currency = currency;
    account.openingBalance = 0;
    account.openingDate = null;
    account.isDefault = true;
    account.accountStatus = true;
    account.sortOrder = 0;
    account.icon = DEFAULT_ACCOUNT_ICON;
    account.color = DEFAULT_ACCOUNT_COLOR;
  });

/**
 * Secondary default wallet ('Bank') as a prepared create. Must run inside a writer.
 */
const prepareBankAccount = (userId: string, currency: string): Account =>
  database.get<Account>('accounts').prepareCreate(account => {
    account._raw.id = bankAccountId(userId);
    account.userId = userId;
    account.name = BANK_ACCOUNT_NAME;
    account.type = 'bank';
    account.currency = currency;
    account.openingBalance = 0;
    account.openingDate = null;
    account.isDefault = false;
    account.accountStatus = true;
    account.sortOrder = 1;
    account.icon = BANK_ACCOUNT_ICON;
    account.color = BANK_ACCOUNT_COLOR;
  });

/**
 * The id new entries are recorded against, from inside a writer. Every user
 * has a default account from schema v5 (migration, createUser, import); if
 * one is ever missing, it is created in the caller's batch rather than
 * failing the entry the user is saving.
 */
const resolveDefaultAccount = async (userId: string): Promise<{accountId: string; prepared: Account[]}> => {
  const [existing] = await database
    .get<Account>('accounts')
    .query(Q.where('user_id', userId), Q.where('is_default', true), Q.take(1))
    .fetch();
  if (existing) {
    return {accountId: existing.id, prepared: []};
  }
  return {accountId: defaultAccountId(userId), prepared: [prepareDefaultAccount(userId, '')]};
};

/**
 * Resolves an optional wallet id inside a writer: if `accountId` belongs to
 * `userId`, returns it; otherwise falls back to the user's default account.
 */
export const resolveWalletForWrite = async (
  userId: string,
  accountId?: string | null,
): Promise<{accountId: string; prepared: Account[]}> => {
  if (accountId) {
    const [matched] = await database
      .get<Account>('accounts')
      .query(Q.where('id', accountId), Q.where('user_id', userId), Q.take(1))
      .fetch();
    if (matched) {
      return {accountId: matched.id, prepared: []};
    }
  }
  return resolveDefaultAccount(userId);
};

/**
 * Resolves an optional wallet id to a valid account id owned by `userId`.
 * Falls back to the user's default account (creating it if missing).
 * @internal
 */
export const resolveWalletId = async (userId: string, accountId?: string | null): Promise<string> => {
  assertUserId(userId, 'account');
  if (accountId) {
    const [matched] = await database
      .get<Account>('accounts')
      .query(Q.where('id', accountId), Q.where('user_id', userId), Q.take(1))
      .fetch();
    if (matched) {
      return matched.id;
    }
  }
  const [existing] = await database
    .get<Account>('accounts')
    .query(Q.where('user_id', userId), Q.where('is_default', true), Q.take(1))
    .fetch();
  if (existing) {
    return existing.id;
  }
  let createdId = defaultAccountId(userId);
  await database.write(async () => {
    const resolved = await resolveDefaultAccount(userId);
    if (resolved.prepared.length > 0) {
      await database.batch(resolved.prepared);
    }
    createdId = resolved.accountId;
  });
  return createdId;
};

const findCashAndBank = (accounts: readonly Account[]): {cash?: Account; bank?: Account} => {
  const cash =
    accounts.find(a => a.isDefault && toAccountType(a.type) === 'cash') ??
    accounts.find(a => toAccountType(a.type) === 'cash') ??
    accounts.find(a => a.isDefault);
  const bank = accounts.find(a => toAccountType(a.type) === 'bank');
  return {cash, bank};
};

/**
 * Ensures the user has both a Cash wallet (`type: 'cash'`) and a Bank wallet
 * (`type: 'bank'`), resolving by type (never hardcoding `acct_bank_`) so
 * restored accounts with nanoid IDs work seamlessly.
 */
export const ensureDefaultWallets = async (
  userId: string,
): Promise<{cash: WalletInfo; bank: WalletInfo; wallets: WalletInfo[]}> => {
  assertUserId(userId, 'account');
  const fetchActive = (): Promise<Account[]> =>
    database.get<Account>('accounts').query(Q.where('user_id', userId), Q.where('account_status', true)).fetch();

  let accounts = await fetchActive();
  let {cash, bank} = findCashAndBank(accounts);

  if (!cash || !bank) {
    await database.write(async () => {
      accounts = await fetchActive();
      ({cash, bank} = findCashAndBank(accounts));
      if (cash && bank) {
        return;
      }
      const [currencyRow] = await database
        .get<Currency>('currencies')
        .query(Q.where('user_id', userId), Q.take(1))
        .fetch();
      const currency = cash?.currency || bank?.currency || currencyRow?.code || '';
      const prepared: Account[] = [];
      if (!cash) {
        const createdCash = prepareDefaultAccount(userId, currency);
        prepared.push(createdCash);
        cash = createdCash;
      }
      if (!bank) {
        const createdBank = prepareBankAccount(userId, currency);
        prepared.push(createdBank);
        bank = createdBank;
      }
      if (prepared.length > 0) {
        await database.batch(prepared);
      }
      accounts = await fetchActive();
      ({cash, bank} = findCashAndBank(accounts));
    });
  }

  const wallets = sortWallets(accounts.map(toWalletInfo));
  const cashWallet = wallets.find(w => w.id === cash?.id) ?? wallets[0]!;
  const bankWallet = wallets.find(w => w.id === bank?.id) ?? wallets[wallets.length - 1]!;
  return {cash: cashWallet, bank: bankWallet, wallets};
};

/**
 * Returns the user's active wallets sorted by `sortOrder`, ensuring Cash & Bank exist.
 * @internal
 */
export const getWallets = async (userId: string): Promise<WalletInfo[]> => (await ensureDefaultWallets(userId)).wallets;

/** Sets a wallet's opening balance and opening date atomically. */
export const setWalletOpeningBalance = async (
  userId: string,
  accountId: string,
  openingBalance: number,
  today: IsoDay,
): Promise<void> => {
  assertUserId(userId, 'account');
  if (!Number.isFinite(openingBalance)) {
    throw new Error('Opening balance must be a finite number');
  }
  await database.write(async () => {
    const account = await database.get<Account>('accounts').find(accountId);
    if (account.userId !== userId) {
      throw new Error('Account does not belong to user');
    }
    await account.update(a => {
      a.openingBalance = openingBalance;
      a.openingDate = today;
    });
  });
};

interface RawFlowAmountRow {
  account_id?: string | null;
  amount: number;
}

interface RawDebtFlowRow {
  account_id?: string | null;
  amount: number;
  type: string;
}

interface RawTransferFlowRow {
  from_account_id: string;
  to_account_id: string;
  amount: number;
}

/**
 * Reconciles a specific wallet's balance to `targetBalance` in ONE atomic write:
 * computes all-time net flow for `accountId` (treating `debts.account_id == null`
 * as belonging to the default Cash wallet), writes the reconciled `openingBalance`
 * and `openingDate = today`.
 */
export const reconcileWalletBalance = async (
  userId: string,
  accountId: string,
  targetBalance: number,
  today: IsoDay,
  includeDebts: boolean,
): Promise<{openingBalance: number; currentBalance: number}> => {
  assertUserId(userId, 'account');
  if (!Number.isFinite(targetBalance)) {
    throw new Error('Target balance must be a finite number');
  }
  let reconciledOpening = 0;
  await database.write(async () => {
    const accounts = await database.get<Account>('accounts').query(Q.where('user_id', userId)).fetch();
    const targetAccount = accounts.find(a => a.id === accountId);
    if (!targetAccount) {
      throw new Error('Account does not belong to user');
    }
    const defaultCashId = findCashAndBank(accounts).cash?.id ?? targetAccount.id;

    const [expenses, refunds, incomes, debts, transfers] = await Promise.all([
      database.get('expenses').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<RawFlowAmountRow[]>,
      database.get('refunds').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<RawFlowAmountRow[]>,
      database.get('incomes').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<RawFlowAmountRow[]>,
      database.get('debts').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<RawDebtFlowRow[]>,
      database.get('account_transfers').query(Q.where('user_id', userId)).unsafeFetchRaw() as Promise<
        RawTransferFlowRow[]
      >,
    ]);

    let totalIncomesUnits = 0;
    let totalExpensesUnits = 0;
    let totalRefundsUnits = 0;
    let netDebtsUnits = 0;
    let transfersInUnits = 0;
    let transfersOutUnits = 0;

    for (const row of incomes) {
      if ((row.account_id || defaultCashId) === accountId) {
        totalIncomesUnits += toMoneyUnits(Number(row.amount));
      }
    }
    for (const row of expenses) {
      if ((row.account_id || defaultCashId) === accountId) {
        totalExpensesUnits += toMoneyUnits(Number(row.amount));
      }
    }
    for (const row of refunds) {
      if ((row.account_id || defaultCashId) === accountId) {
        totalRefundsUnits += toMoneyUnits(Number(row.amount));
      }
    }
    for (const row of debts) {
      const debtAccountId = row.account_id && row.account_id !== '' ? row.account_id : defaultCashId;
      if (debtAccountId === accountId) {
        const units = toMoneyUnits(Number(row.amount));
        netDebtsUnits += normalizeDebtType(row.type) === 'Borrow' ? units : -units;
      }
    }
    for (const row of transfers) {
      const units = toMoneyUnits(Number(row.amount));
      if (row.to_account_id === accountId) {
        transfersInUnits += units;
      }
      if (row.from_account_id === accountId) {
        transfersOutUnits += units;
      }
    }

    const walletNetFlow = computeWalletNetFlow(
      {
        totalIncomes: fromMoneyUnits(totalIncomesUnits),
        totalExpenses: fromMoneyUnits(totalExpensesUnits),
        totalRefunds: fromMoneyUnits(totalRefundsUnits),
        netDebts: fromMoneyUnits(netDebtsUnits),
        transfersIn: fromMoneyUnits(transfersInUnits),
        transfersOut: fromMoneyUnits(transfersOutUnits),
      },
      includeDebts,
    );
    reconciledOpening = computeReconciledOpeningBalance(targetBalance, walletNetFlow);

    await targetAccount.update(a => {
      a.openingBalance = reconciledOpening;
      a.openingDate = today;
    });
  });

  return {openingBalance: reconciledOpening, currentBalance: targetBalance};
};

/**
 * Prepared updates that give every account of the user the currency code
 * (2.8 is single-currency: an account's currency mirrors the user's). For the
 * currency service's own batch.
 */
export const prepareAccountCurrencyUpdates = async (userId: string, code: string): Promise<Model[]> => {
  const accounts = await database.get<Account>('accounts').query(Q.where('user_id', userId)).fetch();
  return accounts
    .filter(account => account.currency !== code)
    .map(account =>
      account.prepareUpdate(a => {
        a.currency = code;
      }),
    );
};
