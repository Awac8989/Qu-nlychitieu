import dayjs from 'dayjs';
import React from 'react';
import {Provider} from 'react-redux';
import {act, renderHook, waitFor} from '@testing-library/react-native';
import '../../../../src/i18n';
import * as services from '../../../harness/services';
import {store} from '../../../../src/store/store';
import {fetchUserData} from '../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../src/store/slices/currencyDataSlice';
import {createDebtReminder, getPendingDebtReminders} from '../../../../src/data/services/debtReminderService';
import {getAllDebtsByUserIdAndDebtorId} from '../../../../src/data/services/debtService';
import {LEND} from '../../../../src/domain/debtType';
import type {IsoDay} from '../../../../src/domain/types';
import * as reminderBridge from '../../../../src/ui/reminderBridge';
import {resetDebtReminderRescheduleFlag, useDueDebtReminders} from '../../../../src/ui/hooks/useDueDebtReminders';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../harness/mocks/focusEffect'),
}));

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

const isoDay = (offsetDays: number): IsoDay => dayjs().add(offsetDays, 'day').format('YYYY-MM-DD') as IsoDay;

const futureAt = (offsetDays: number): number =>
  dayjs().add(offsetDays, 'day').hour(9).minute(0).second(0).millisecond(0).valueOf();

describe('useDueDebtReminders', () => {
  let userId = '';
  let scheduleSpy: jest.SpyInstance;
  let cancelSpy: jest.SpyInstance;

  beforeEach(async () => {
    await services.deleteAllData();
    resetDebtReminderRescheduleFlag();
    userId = await services.createUser('Minh Quân', '');
    await services.createCurrency('VND', '₫', 'Vietnamese Dong', userId);
    await store.dispatch(fetchUserData());
    await store.dispatch(fetchCurrency());

    scheduleSpy = jest.spyOn(reminderBridge, 'scheduleOneShotReminder').mockResolvedValue(true);
    cancelSpy = jest.spyOn(reminderBridge, 'cancelOneShotReminder').mockImplementation(() => {});
  });

  afterEach(() => {
    scheduleSpy.mockRestore();
    cancelSpy.mockRestore();
  });

  it('loads due pending reminders with mapped debtorTitle and idempotently reschedules future pending alarms once per session', async () => {
    const namId = await services.createDebtor('Anh Nam', userId, 'user', 'Person', '#3A85B5');
    const lanId = await services.createDebtor('Chị Lan', userId, 'user', 'Person', '#3A85B5');

    const dueId = await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'pay',
      amount: 500_000,
      note: 'Trả tiền vay',
      dueDate: isoDay(0),
      dueAt: Date.now() - 60_000,
    });
    const futureId = await createDebtReminder(userId, {
      debtorId: lanId,
      direction: 'collect',
      amount: 300_000,
      note: 'Đòi nợ Lan',
      dueDate: isoDay(3),
      dueAt: futureAt(3),
    });

    const first = await renderHook(() => useDueDebtReminders(), {wrapper});
    await waitFor(() => {
      expect(first.result.current.reminders).toHaveLength(1);
    });
    expect(first.result.current.reminders[0]).toMatchObject({
      id: dueId,
      debtorId: namId,
      debtorTitle: 'Anh Nam',
      direction: 'pay',
      amount: 500_000,
    });

    await waitFor(() => {
      expect(scheduleSpy).toHaveBeenCalledTimes(1);
    });
    expect(scheduleSpy).toHaveBeenCalledWith(
      futureId,
      expect.any(Number),
      'Nhắc đòi nợ Chị Lan',
      expect.stringContaining('Chị Lan'),
    );

    // Mounting a second time in the same app session must NOT re-schedule again.
    await first.unmount();
    const second = await renderHook(() => useDueDebtReminders(), {wrapper});
    await waitFor(() => {
      expect(second.result.current.reminders).toHaveLength(1);
    });
    expect(scheduleSpy).toHaveBeenCalledTimes(1);
    await second.unmount();
  });

  it('filters due reminders by debtorId and skips global reboot reschedule', async () => {
    const namId = await services.createDebtor('Nam', userId, 'user', 'Person', '#3A85B5');
    const lanId = await services.createDebtor('Lan', userId, 'user', 'Person', '#3A85B5');

    await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'collect',
      amount: 200_000,
      note: 'Nam',
      dueDate: isoDay(-1),
      dueAt: Date.now() - 86_400_000,
    });
    const lanReminderId = await createDebtReminder(userId, {
      debtorId: lanId,
      direction: 'pay',
      amount: 150_000,
      note: 'Lan',
      dueDate: isoDay(0),
      dueAt: Date.now() - 10_000,
    });
    await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'collect',
      amount: 100_000,
      note: 'Future',
      dueDate: isoDay(5),
      dueAt: futureAt(5),
    });

    const {result} = await renderHook(() => useDueDebtReminders({debtorId: lanId}), {wrapper});
    await waitFor(() => {
      expect(result.current.reminders).toHaveLength(1);
    });
    expect(result.current.reminders[0]?.id).toBe(lanReminderId);
    expect(result.current.reminders[0]?.debtorTitle).toBe('Lan');
    expect(scheduleSpy).not.toHaveBeenCalled();
  });

  it('settles, snoozes to tomorrow 09:00, and dismisses reminders while syncing native alarms', async () => {
    const namId = await services.createDebtor('Nam', userId, 'user', 'Person', '#3A85B5');

    const settleId = await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'pay',
      amount: 400_000,
      note: 'Trả Nam',
      dueDate: isoDay(0),
      dueAt: Date.now() - 5_000,
    });
    const snoozeId = await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'collect',
      amount: 250_000,
      note: 'Thu Nam',
      dueDate: isoDay(0),
      dueAt: Date.now() - 4_000,
    });
    const dismissId = await createDebtReminder(userId, {
      debtorId: namId,
      direction: 'pay',
      amount: 100_000,
      note: 'Bỏ qua',
      dueDate: isoDay(0),
      dueAt: Date.now() - 3_000,
    });

    const {result} = await renderHook(() => useDueDebtReminders(), {wrapper});
    await waitFor(() => {
      expect(result.current.reminders).toHaveLength(3);
    });

    const settleItem = result.current.reminders.find(r => r.id === settleId)!;
    const snoozeItem = result.current.reminders.find(r => r.id === snoozeId)!;
    const dismissItem = result.current.reminders.find(r => r.id === dismissId)!;

    await act(async () => {
      result.current.settleReminder(settleItem);
    });
    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith(settleId);
    });
    const debtsAfterSettle = await getAllDebtsByUserIdAndDebtorId(userId, namId);
    expect(debtsAfterSettle).toHaveLength(1);
    expect(debtsAfterSettle[0]?.type).toBe(LEND);
    expect(debtsAfterSettle[0]?.amount).toBe(400_000);

    await act(async () => {
      result.current.snoozeReminder(snoozeItem);
    });
    const expectedTomorrow = dayjs().add(1, 'day').hour(9).minute(0).second(0).millisecond(0);
    await waitFor(() => {
      expect(scheduleSpy).toHaveBeenCalledWith(
        snoozeId,
        expectedTomorrow.valueOf(),
        'Nhắc đòi nợ Nam',
        expect.stringContaining('Nam'),
      );
    });

    await act(async () => {
      result.current.dismissReminder(dismissItem);
    });
    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith(dismissId);
      expect(result.current.reminders).toHaveLength(0);
    });

    const remainingPending = await getPendingDebtReminders(userId);
    expect(remainingPending).toHaveLength(1);
    expect(remainingPending[0]?.id).toBe(snoozeId);
    expect(remainingPending[0]?.dueDate).toBe(expectedTomorrow.format('YYYY-MM-DD'));
  });
});
