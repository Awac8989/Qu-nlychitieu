import {Q} from '@nozbe/watermelondb';
import type {Clause} from '@nozbe/watermelondb/QueryDescription';
import {database} from '../database/database';
import {Debt} from '../database/models/Debt';
import {DebtReminder} from '../database/models/DebtReminder';
import {assertUserId} from './assertUserId';
import {compareDateKeys, getISODateTime, isIsoDay} from '../../domain/dates';
import {BORROW, LEND} from '../../domain/debtType';
import {toMoneyUnits} from '../../domain/money';
import {SETTLEMENT_DESCRIPTION} from '../../i18n/displayNames';
import type {DebtReminderData, DebtReminderDirection, DebtReminderStatus, IsoDay} from '../../domain/types';

interface RawDebtReminderRow {
  id: string;
  user_id: string;
  debtor_id: string;
  debt_id: string | null;
  direction: string;
  amount: number;
  note: string | null;
  due_date: string;
  due_at: number;
  status: string;
}

const toDirection = (value: string): DebtReminderDirection => (value === 'collect' ? 'collect' : 'pay');

const toStatus = (value: string): DebtReminderStatus => {
  if (value === 'done' || value === 'dismissed') {
    return value;
  }
  return 'pending';
};

const mapRow = (row: RawDebtReminderRow): DebtReminderData | null => {
  if (!isIsoDay(row.due_date)) {
    return null;
  }
  return {
    id: row.id,
    userId: row.user_id,
    debtorId: row.debtor_id,
    debtId: row.debt_id ?? null,
    direction: toDirection(row.direction),
    amount: Number(row.amount),
    note: row.note ?? '',
    dueDate: row.due_date,
    dueAt: Number(row.due_at),
    status: toStatus(row.status),
  };
};

const sortByDueAsc = (a: DebtReminderData, b: DebtReminderData): number =>
  compareDateKeys(a.dueDate, b.dueDate, 1) || a.dueAt - b.dueAt;

const fetchReminderRows = (...clauses: Clause[]): Promise<RawDebtReminderRow[]> =>
  database
    .get<DebtReminder>('debt_reminders')
    .query(...clauses)
    .unsafeFetchRaw();

export const createDebtReminder = async (
  userId: string,
  input: {
    debtorId: string;
    debtId?: string | null;
    direction: DebtReminderDirection;
    amount: number;
    note: string;
    dueDate: IsoDay;
    dueAt: number;
  },
): Promise<string> => {
  assertUserId(userId, 'debt reminder');
  if (!input.debtorId.trim()) {
    throw new Error('Debt reminder debtorId must not be empty');
  }
  if (!Number.isFinite(input.amount) || toMoneyUnits(input.amount) <= 0) {
    throw new Error('Debt reminder amount must be positive');
  }
  if (!isIsoDay(input.dueDate)) {
    throw new Error('Debt reminder dueDate must be a valid IsoDay (YYYY-MM-DD)');
  }
  if (!Number.isFinite(input.dueAt)) {
    throw new Error('Debt reminder dueAt must be a finite timestamp');
  }
  let id = '';
  await database.write(async () => {
    const created = await database.get<DebtReminder>('debt_reminders').create(reminder => {
      reminder.userId = userId;
      reminder.debtorId = input.debtorId;
      reminder.debtId = input.debtId ?? null;
      reminder.direction = input.direction;
      reminder.amount = input.amount;
      reminder.note = input.note.trim();
      reminder.dueDate = input.dueDate;
      reminder.dueAt = input.dueAt;
      reminder.status = 'pending';
    });
    id = created.id;
  });
  return id;
};

export const getPendingDebtReminders = async (
  userId: string,
  options?: {debtorId?: string},
): Promise<DebtReminderData[]> => {
  assertUserId(userId, 'debt reminder');
  const clauses: Clause[] = [Q.where('user_id', userId), Q.where('status', 'pending')];
  if (options?.debtorId) {
    clauses.push(Q.where('debtor_id', options.debtorId));
  }
  const rows = await fetchReminderRows(...clauses);
  return rows
    .map(mapRow)
    .filter((r): r is DebtReminderData => r !== null)
    .sort(sortByDueAsc);
};

export const getDueDebtReminders = async (
  userId: string,
  today: IsoDay,
  options?: {debtorId?: string},
): Promise<DebtReminderData[]> => {
  assertUserId(userId, 'debt reminder');
  if (!isIsoDay(today)) {
    throw new Error('getDueDebtReminders today must be a valid IsoDay (YYYY-MM-DD)');
  }
  const clauses: Clause[] = [
    Q.where('user_id', userId),
    Q.where('status', 'pending'),
    Q.where('due_date', Q.lte(today)),
  ];
  if (options?.debtorId) {
    clauses.push(Q.where('debtor_id', options.debtorId));
  }
  const rows = await fetchReminderRows(...clauses);
  return rows
    .map(mapRow)
    .filter((r): r is DebtReminderData => r !== null)
    .sort(sortByDueAsc);
};

/**
 * Atomically records an offsetting debt row (`pay` -> LEND, `collect` -> BORROW)
 * and marks the reminder `done` in one batch. Returns the created debt ID.
 */
export const settleDebtReminder = async (
  reminder: DebtReminderData,
  settlementDescription?: string,
): Promise<string> => {
  assertUserId(reminder.userId, 'debt');
  if (!Number.isFinite(reminder.amount) || toMoneyUnits(reminder.amount) <= 0) {
    throw new Error('Debt reminder amount must be positive');
  }
  const settlementType = reminder.direction === 'pay' ? LEND : BORROW;
  const trimmedDescription = settlementDescription?.trim();
  const description = trimmedDescription ? trimmedDescription : SETTLEMENT_DESCRIPTION;
  let debtId = '';
  await database.write(async () => {
    const record = await database.get<DebtReminder>('debt_reminders').find(reminder.id);
    if (record.status !== 'pending') {
      throw new Error(`Debt reminder is already ${record.status}`);
    }
    const debt = database.get<Debt>('debts').prepareCreate(d => {
      d.description = description;
      d.amount = reminder.amount;
      d.debtorId = reminder.debtorId;
      d.userId = reminder.userId;
      d.date = getISODateTime();
      d.type = settlementType;
    });
    const updatedReminder = record.prepareUpdate(r => {
      r.status = 'done';
    });
    await database.batch(debt, updatedReminder);
    debtId = debt.id;
  });
  return debtId;
};

export const snoozeDebtReminder = async (reminderId: string, nextDueDate: IsoDay, nextDueAt: number): Promise<void> => {
  if (!isIsoDay(nextDueDate)) {
    throw new Error('Debt reminder nextDueDate must be a valid IsoDay (YYYY-MM-DD)');
  }
  if (!Number.isFinite(nextDueAt)) {
    throw new Error('Debt reminder nextDueAt must be a finite timestamp');
  }
  await database.write(async () => {
    const record = await database.get<DebtReminder>('debt_reminders').find(reminderId);
    await record.update(r => {
      r.dueDate = nextDueDate;
      r.dueAt = nextDueAt;
      r.status = 'pending';
    });
  });
};

export const dismissDebtReminder = async (reminderId: string): Promise<void> => {
  await database.write(async () => {
    const record = await database.get<DebtReminder>('debt_reminders').find(reminderId);
    await record.update(r => {
      r.status = 'dismissed';
    });
  });
};
