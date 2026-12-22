import {Q} from '@nozbe/watermelondb';
import {database} from '../database/database';
import {Account} from '../database/models/Account';
import {AccountTransfer} from '../database/models/AccountTransfer';
import {assertUserId} from './assertUserId';
import {compareDateKeys} from '../../domain/dates';
import {toMoneyUnits} from '../../domain/money';

type TransferRule = 'sameAccount' | 'amountNotPositive' | 'accountNotFound';

class TransferRuleError extends Error {
  readonly rule: TransferRule;
  constructor(rule: TransferRule) {
    super(`Transfer rule broken: ${rule}`);
    this.name = 'TransferRuleError';
    this.rule = rule;
  }
}

export interface TransferData {
  id: string;
  userId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  date: string;
  note: string;
  createdAt: number;
  updatedAt: number;
}

interface RawTransferRow {
  id: string;
  user_id: string;
  from_account_id: string;
  to_account_id: string;
  amount: number;
  date: string;
  note: string | null;
  created_at: number;
  updated_at: number;
}

const mapRow = (row: RawTransferRow): TransferData => ({
  id: row.id,
  userId: row.user_id,
  fromAccountId: row.from_account_id,
  toAccountId: row.to_account_id,
  amount: Number(row.amount),
  date: row.date,
  note: row.note ?? '',
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

/**
 * Records an internal transfer between two distinct wallets belonging to `userId`.
 */
export const createTransfer = async (
  userId: string,
  input: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    date: string;
    note: string;
  },
): Promise<string> => {
  assertUserId(userId, 'transfer');
  if (input.fromAccountId === input.toAccountId) {
    throw new TransferRuleError('sameAccount');
  }
  if (!Number.isFinite(input.amount) || toMoneyUnits(input.amount) <= 0) {
    throw new TransferRuleError('amountNotPositive');
  }
  let id = '';
  await database.write(async () => {
    const accounts = await database
      .get<Account>('accounts')
      .query(Q.where('user_id', userId), Q.where('id', Q.oneOf([input.fromAccountId, input.toAccountId])))
      .fetch();
    if (accounts.length < 2) {
      throw new TransferRuleError('accountNotFound');
    }
    const created = await database.get<AccountTransfer>('account_transfers').create(t => {
      t.userId = userId;
      t.fromAccountId = input.fromAccountId;
      t.toAccountId = input.toAccountId;
      t.amount = input.amount;
      t.date = input.date;
      t.note = input.note.trim();
    });
    id = created.id;
  });
  return id;
};

/**
 * Lists the user's most recent wallet-to-wallet transfers, newest first.
 */
export const listRecentTransfers = async (userId: string, limit = 20): Promise<TransferData[]> => {
  assertUserId(userId, 'transfer');
  const rows = (await database
    .get<AccountTransfer>('account_transfers')
    .query(Q.where('user_id', userId))
    .unsafeFetchRaw()) as RawTransferRow[];
  return rows
    .map(mapRow)
    .sort((a, b) => compareDateKeys(a.date, b.date, -1) || b.createdAt - a.createdAt)
    .slice(0, Math.max(0, limit));
};

/**
 * Deletes a transfer if it exists and belongs to `userId`. Returns true if deleted.
 */
export const deleteTransfer = async (userId: string, transferId: string): Promise<boolean> => {
  assertUserId(userId, 'transfer');
  let deleted = false;
  await database.write(async () => {
    const [transfer] = await database
      .get<AccountTransfer>('account_transfers')
      .query(Q.where('id', transferId), Q.where('user_id', userId), Q.take(1))
      .fetch();
    if (!transfer) {
      return;
    }
    await transfer.destroyPermanently();
    deleted = true;
  });
  return deleted;
};
