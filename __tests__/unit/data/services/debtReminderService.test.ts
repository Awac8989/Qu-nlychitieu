import * as services from '../../../harness/services';
import {
  createDebtReminder,
  dismissDebtReminder,
  getDueDebtReminders,
  getPendingDebtReminders,
  settleDebtReminder,
  snoozeDebtReminder,
} from '../../../../src/data/services/debtReminderService';
import {deleteDebtorById, findOrCreatePersonDebtor} from '../../../../src/data/services/debtorService';
import {getAllDebtsByUserIdAndDebtorId} from '../../../../src/data/services/debtService';
import {netDebt} from '../../../../src/domain/debtType';
import {SETTLEMENT_DESCRIPTION} from '../../../../src/i18n/displayNames';
import type {IsoDay} from '../../../../src/domain/types';

beforeEach(async () => {
  await services.deleteAllData();
});

describe('debtReminderService', () => {
  it('creates pending reminders, orders them by dueDate/dueAt, and filters by userId and debtorId', async () => {
    const user1 = await services.createUser('An', '');
    const user2 = await services.createUser('Binh', '');
    const namId = await services.createDebtor('Nam', user1, 'user', 'Person', '#3A85B5');
    const lanId = await services.createDebtor('Lan', user1, 'user', 'Person', '#3A85B5');
    const otherId = await services.createDebtor('Other', user2, 'user', 'Person', '#3A85B5');

    const laterId = await createDebtReminder(user1, {
      debtorId: namId,
      direction: 'collect',
      amount: 500_000,
      note: '  Thu nợ Nam  ',
      dueDate: '2026-12-30' as IsoDay,
      dueAt: Date.UTC(2026, 11, 30, 9, 0),
    });
    const earlierId = await createDebtReminder(user1, {
      debtorId: lanId,
      debtId: 'debt-1',
      direction: 'pay',
      amount: 200_000,
      note: 'Trả tiền ăn',
      dueDate: '2026-12-23' as IsoDay,
      dueAt: Date.UTC(2026, 11, 23, 8, 0),
    });
    const sameDayLaterId = await createDebtReminder(user1, {
      debtorId: lanId,
      direction: 'pay',
      amount: 100_000,
      note: 'Trả tiền xe',
      dueDate: '2026-12-23' as IsoDay,
      dueAt: Date.UTC(2026, 11, 23, 20, 0),
    });
    await createDebtReminder(user2, {
      debtorId: otherId,
      direction: 'collect',
      amount: 50_000,
      note: 'User 2',
      dueDate: '2026-12-20' as IsoDay,
      dueAt: Date.UTC(2026, 11, 20, 9, 0),
    });

    const allPending = await getPendingDebtReminders(user1);
    expect(allPending.map(r => r.id)).toEqual([earlierId, sameDayLaterId, laterId]);
    expect(allPending[0]).toMatchObject({
      id: earlierId,
      userId: user1,
      debtorId: lanId,
      debtId: 'debt-1',
      direction: 'pay',
      amount: 200_000,
      note: 'Trả tiền ăn',
      dueDate: '2026-12-23',
      status: 'pending',
    });
    expect(allPending[2]?.debtId).toBeNull();
    expect(allPending[2]?.note).toBe('Thu nợ Nam');

    const lanOnly = await getPendingDebtReminders(user1, {debtorId: lanId});
    expect(lanOnly.map(r => r.id)).toEqual([earlierId, sameDayLaterId]);
  });

  it('returns only pending reminders due on or before today', async () => {
    const userId = await services.createUser('An', '');
    const namId = await services.createDebtor('Nam', userId, 'user', 'Person', '#3A85B5');
    const lanId = await services.createDebtor('Lan', userId, 'user', 'Person', '#3A85B5');

    const overdueId = await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'collect',
      amount: 500_000,
      note: 'Quá hạn',
      dueDate: '2026-12-20' as IsoDay,
      dueAt: Date.UTC(2026, 11, 20, 9, 0),
    });
    const todayId = await createDebtReminder(userId, {
      debtorId: lanId,
      direction: 'pay',
      amount: 300_000,
      note: 'Hôm nay',
      dueDate: '2026-12-22' as IsoDay,
      dueAt: Date.UTC(2026, 11, 22, 9, 0),
    });
    await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'collect',
      amount: 100_000,
      note: 'Tương lai',
      dueDate: '2026-12-25' as IsoDay,
      dueAt: Date.UTC(2026, 11, 25, 9, 0),
    });

    const due = await getDueDebtReminders(userId, '2026-12-22' as IsoDay);
    expect(due.map(r => r.id)).toEqual([overdueId, todayId]);

    const namDue = await getDueDebtReminders(userId, '2026-12-22' as IsoDay, {debtorId: namId});
    expect(namDue.map(r => r.id)).toEqual([overdueId]);
  });

  it('settles a pay reminder atomically by inserting an offsetting Lend debt and marking it done', async () => {
    const userId = await services.createUser('An', '');
    const lanId = await services.createDebtor('Lan', userId, 'user', 'Person', '#3A85B5');
    const debtId = await services.createDebt(userId, 500_000, 'Vay Lan', lanId, '2026-12-20T10:00:00', 'Borrow');

    await createDebtReminder(userId, {
      debtorId: lanId,
      debtId,
      direction: 'pay',
      amount: 500_000,
      note: 'Trả nợ Lan',
      dueDate: '2026-12-22' as IsoDay,
      dueAt: Date.UTC(2026, 11, 22, 9, 0),
    });

    const [reminder] = await getDueDebtReminders(userId, '2026-12-22' as IsoDay);
    const settlementDebtId = await settleDebtReminder(reminder!);

    const debts = await getAllDebtsByUserIdAndDebtorId(userId, lanId);
    const settlement = debts.find(d => d.id === settlementDebtId);
    expect(settlement).toMatchObject({
      type: 'Lend',
      amount: 500_000,
      description: SETTLEMENT_DESCRIPTION,
      debtorId: lanId,
      userId,
    });
    expect(netDebt(debts)).toBe(0);
    expect(await getPendingDebtReminders(userId)).toEqual([]);

    // Second settle attempt must not duplicate the offsetting debt row.
    await expect(settleDebtReminder(reminder!)).rejects.toThrow(/already done/);
    expect(await getAllDebtsByUserIdAndDebtorId(userId, lanId)).toHaveLength(2);
  });

  it('settles a collect reminder with an offsetting Borrow debt and supports custom description', async () => {
    const userId = await services.createUser('An', '');
    const namId = await services.createDebtor('Nam', userId, 'user', 'Person', '#3A85B5');
    await services.createDebt(userId, 1_000_000, 'Cho Nam vay', namId, '2026-12-10T10:00:00', 'Lend');

    await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'collect',
      amount: 1_000_000,
      note: 'Đòi nợ Nam',
      dueDate: '2026-12-22' as IsoDay,
      dueAt: Date.UTC(2026, 11, 22, 9, 0),
    });

    const [reminder] = await getDueDebtReminders(userId, '2026-12-22' as IsoDay);
    const settlementDebtId = await settleDebtReminder(reminder!, '  Nam trả nợ  ');

    const debts = await getAllDebtsByUserIdAndDebtorId(userId, namId);
    const settlement = debts.find(d => d.id === settlementDebtId);
    expect(settlement).toMatchObject({
      type: 'Borrow',
      amount: 1_000_000,
      description: 'Nam trả nợ',
    });
    expect(netDebt(debts)).toBe(0);
    expect(await getDueDebtReminders(userId, '2026-12-22' as IsoDay)).toEqual([]);
  });

  it('snoozes and dismisses reminders without touching debts', async () => {
    const userId = await services.createUser('An', '');
    const namId = await services.createDebtor('Nam', userId, 'user', 'Person', '#3A85B5');

    const reminderId = await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'collect',
      amount: 250_000,
      note: 'Đòi tiền cà phê',
      dueDate: '2026-12-22' as IsoDay,
      dueAt: Date.UTC(2026, 11, 22, 9, 0),
    });

    const snoozedAt = Date.UTC(2026, 11, 25, 19, 0);
    await snoozeDebtReminder(reminderId, '2026-12-25' as IsoDay, snoozedAt);

    expect(await getDueDebtReminders(userId, '2026-12-22' as IsoDay)).toEqual([]);
    const dueLater = await getDueDebtReminders(userId, '2026-12-25' as IsoDay);
    expect(dueLater).toHaveLength(1);
    expect(dueLater[0]?.dueAt).toBe(snoozedAt);

    await dismissDebtReminder(reminderId);
    expect(await getPendingDebtReminders(userId)).toEqual([]);
    expect(await getDueDebtReminders(userId, '2026-12-31' as IsoDay)).toEqual([]);
    expect(await getAllDebtsByUserIdAndDebtorId(userId, namId)).toEqual([]);
  });

  it('rejects invalid input arguments', async () => {
    const userId = await services.createUser('An', '');
    const namId = await services.createDebtor('Nam', userId, 'user', 'Person', '#3A85B5');

    await expect(
      createDebtReminder('', {
        debtorId: namId,
        direction: 'pay',
        amount: 100,
        note: '',
        dueDate: '2026-12-22' as IsoDay,
        dueAt: 1000,
      }),
    ).rejects.toThrow();

    await expect(
      createDebtReminder(userId, {
        debtorId: namId,
        direction: 'pay',
        amount: 0,
        note: '',
        dueDate: '2026-12-22' as IsoDay,
        dueAt: 1000,
      }),
    ).rejects.toThrow(/positive/);

    await expect(
      createDebtReminder(userId, {
        debtorId: namId,
        direction: 'pay',
        amount: 100,
        note: '',
        dueDate: 'not-a-day' as IsoDay,
        dueAt: 1000,
      }),
    ).rejects.toThrow(/IsoDay/);

    await expect(snoozeDebtReminder('any', 'bad' as IsoDay, 1000)).rejects.toThrow(/IsoDay/);
    await expect(snoozeDebtReminder('any', '2026-12-25' as IsoDay, Number.NaN)).rejects.toThrow(/finite/);
  });

  it('cascades debt_reminders deletion when deleteDebtorById runs', async () => {
    const userId = await services.createUser('An', '');
    const namId = await services.createDebtor('Nam', userId, 'user', 'Person', '#3A85B5');
    const lanId = await services.createDebtor('Lan', userId, 'user', 'Person', '#3A85B5');

    await services.createDebt(userId, 500_000, 'Cho Nam vay', namId, '2026-12-20T10:00:00', 'Lend');
    await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'collect',
      amount: 500_000,
      note: 'Đòi Nam',
      dueDate: '2026-12-25' as IsoDay,
      dueAt: Date.UTC(2026, 11, 25, 9, 0),
    });
    const lanReminderId = await createDebtReminder(userId, {
      debtorId: lanId,
      direction: 'pay',
      amount: 100_000,
      note: 'Trả Lan',
      dueDate: '2026-12-26' as IsoDay,
      dueAt: Date.UTC(2026, 11, 26, 9, 0),
    });

    await deleteDebtorById(namId);

    expect(await services.getDebtorByDebtorId(namId)).toBeNull();
    expect(await getAllDebtsByUserIdAndDebtorId(userId, namId)).toEqual([]);
    const remaining = await getPendingDebtReminders(userId);
    expect(remaining.map(r => r.id)).toEqual([lanReminderId]);
  });

  it('findOrCreatePersonDebtor creates canonical Person debtors and deduplicates accent-insensitively', async () => {
    const userId = await services.createUser('An', '');

    const first = await findOrCreatePersonDebtor(userId, 'anh hùng');
    expect(first.created).toBe(true);
    expect(first.title).toBe('Anh Hùng');

    const createdRow = await services.getDebtorByDebtorId(first.id);
    expect(createdRow).toMatchObject({
      title: 'Anh Hùng',
      type: 'Person',
      icon: 'user',
      color: '#3A85B5',
      debtorStatus: true,
    });

    const second = await findOrCreatePersonDebtor(userId, 'anh hung');
    expect(second).toEqual({id: first.id, title: 'Anh Hùng', created: false});

    await expect(findOrCreatePersonDebtor(userId, '   ')).rejects.toThrow(/empty/);
  });
});
