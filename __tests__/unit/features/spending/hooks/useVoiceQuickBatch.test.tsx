import {renderHook, act} from '@testing-library/react-native';
import React from 'react';
import {Provider} from 'react-redux';
import '../../../../../src/i18n';
import * as services from '../../../../harness/services';
import {store} from '../../../../../src/store/store';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {getAllDebtorsByUserId} from '../../../../../src/data/services/debtorService';
import {getAllDebtsByUserId} from '../../../../../src/data/services/debtService';
import {getPendingDebtReminders} from '../../../../../src/data/services/debtReminderService';
import {getIncomesByMonth} from '../../../../../src/data/services/incomeService';
import {formatDate} from '../../../../../src/domain/dates';
import {BORROW, LEND} from '../../../../../src/domain/debtType';
import * as reminderBridge from '../../../../../src/ui/reminderBridge';
import {useVoiceQuickBatch} from '../../../../../src/features/spending/hooks/useVoiceQuickBatch';

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

describe('useVoiceQuickBatch', () => {
  let userId = '';
  let permissionSpy: jest.SpyInstance;
  let scheduleSpy: jest.SpyInstance;

  beforeEach(async () => {
    await services.deleteAllData();
    userId = await services.createUser('Minh Quân', '');
    await services.createCurrency('VND', '₫', 'Vietnamese Dong', userId);
    await services.createCategory('Food', userId, 'utensils', '#6E8B3D', 'expense');
    await services.createCategory('Transportation', userId, 'car', '#3A85B5', 'expense');
    await store.dispatch(fetchUserData());
    await store.dispatch(fetchCategories());
    await store.dispatch(fetchCurrency());

    permissionSpy = jest.spyOn(reminderBridge, 'requestReminderPermission').mockResolvedValue(true);
    scheduleSpy = jest.spyOn(reminderBridge, 'scheduleOneShotReminder').mockResolvedValue(true);
  });

  afterEach(() => {
    permissionSpy?.mockRestore();
    scheduleSpy?.mockRestore();
  });

  it('parses a multi-entry Vietnamese transcript into reviewable items', async () => {
    const {result} = await renderHook(() => useVoiceQuickBatch(jest.fn()), {wrapper});
    await act(async () => {
      await result.current.parseTranscript('Ăn phở 45k, đổ xăng 70k');
    });
    expect(result.current.items).toHaveLength(2);
    expect(result.current.items[0]?.amount).toBe(45000);
    expect(result.current.items[1]?.amount).toBe(70000);
  });

  it('parses and saves gift income (mẹ cho) into incomes table without touching debts', async () => {
    const onSaved = jest.fn();
    const {result} = await renderHook(() => useVoiceQuickBatch(onSaved), {wrapper});

    await act(async () => {
      await result.current.parseTranscript('Mẹ cho 500k');
    });
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]?.kind).toBe('income');
    expect(result.current.items[0]?.personName).toBe('Mẹ');
    expect(result.current.validCount).toBe(1);

    await act(async () => {
      await result.current.saveAll();
    });

    expect(onSaved).toHaveBeenCalledWith(1, undefined);
    const incomes = await getIncomesByMonth(userId, formatDate(undefined, 'YYYY-MM'));
    expect(incomes).toHaveLength(1);
    expect(incomes[0]?.amount).toBe(500_000);
    expect(incomes[0]?.note).toContain('Mẹ cho');
    expect(await getAllDebtsByUserId(userId)).toHaveLength(0);
  });

  it('matches fresh SQLite debtors on cold start and saves debt_lend + reminder + native one-shot alarm', async () => {
    // Seed debtor directly in SQLite (Redux debtor slice remains unloaded, simulating Home cold start).
    const existingNamId = await services.createDebtor('Anh Nam', userId, 'user', 'Person', '#3A85B5');
    const onSaved = jest.fn();
    const {result} = await renderHook(() => useVoiceQuickBatch(onSaved), {wrapper});

    await act(async () => {
      await result.current.parseTranscript('Cho Nam vay 1 triệu, nhắc đòi nợ ngày mai');
    });
    expect(result.current.items).toHaveLength(1);
    const item = result.current.items[0]!;
    expect(item.kind).toBe('debt_lend');
    expect(item.matchedDebtorId).toBe(existingNamId);
    expect(item.matchedDebtorTitle).toBe('Anh Nam');
    expect(item.reminderEnabled).toBe(true);
    expect(item.reminderDirection).toBe('collect');

    await act(async () => {
      await result.current.saveAll();
    });

    expect(onSaved).toHaveBeenCalledWith(1, undefined);
    expect(permissionSpy).toHaveBeenCalledTimes(1);
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    const debts = await getAllDebtsByUserId(userId);
    expect(debts).toHaveLength(1);
    expect(debts[0]).toMatchObject({debtorId: existingNamId, amount: 1_000_000, type: LEND});
    expect(debts[0]!.description.length).toBeLessThanOrEqual(25);

    const reminders = await getPendingDebtReminders(userId);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({
      debtorId: existingNamId,
      debtId: debts[0]!.id,
      direction: 'collect',
      amount: 1_000_000,
    });
  });

  it('supports reminderOnly toggle to create a debt reminder without inserting a duplicate debt row', async () => {
    const onSaved = jest.fn();
    const {result} = await renderHook(() => useVoiceQuickBatch(onSaved), {wrapper});

    await act(async () => {
      await result.current.parseTranscript('Nhắc trả nợ Lan 300k ngày mai');
    });
    expect(result.current.items).toHaveLength(1);
    const key = result.current.items[0]!.key;
    expect(result.current.items[0]?.kind).toBe('debt_borrow');
    expect(result.current.items[0]?.reminderEnabled).toBe(true);

    await act(async () => {
      result.current.toggleReminderOnly(key);
    });
    expect(result.current.items[0]?.reminderOnly).toBe(true);

    await act(async () => {
      await result.current.saveAll();
    });

    expect(onSaved).toHaveBeenCalledWith(1, undefined);
    expect(await getAllDebtsByUserId(userId)).toHaveLength(0);

    const reminders = await getPendingDebtReminders(userId);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({
      debtId: null,
      direction: 'pay',
      amount: 300_000,
    });
    expect(scheduleSpy).toHaveBeenCalledTimes(1);
  });

  it('saves debt_collect as offsetting BORROW and debt_repay as offsetting LEND, caching debtors in batch', async () => {
    const onSaved = jest.fn();
    const {result} = await renderHook(() => useVoiceQuickBatch(onSaved), {wrapper});

    await act(async () => {
      await result.current.parseTranscript('Nam trả nợ 200k, trả nợ Lan 150k, cho Nam vay 500k');
    });
    expect(result.current.items).toHaveLength(3);
    expect(result.current.items.map(i => i.kind)).toEqual(['debt_collect', 'debt_repay', 'debt_lend']);

    await act(async () => {
      await result.current.saveAll();
    });

    expect(onSaved).toHaveBeenCalledWith(3, undefined);
    const debtors = await getAllDebtorsByUserId(userId);
    expect(debtors.map(d => d.title).sort()).toEqual(['Lan', 'Nam']);

    const nam = debtors.find(d => d.title === 'Nam')!;
    const lan = debtors.find(d => d.title === 'Lan')!;
    const debts = await getAllDebtsByUserId(userId);
    expect(debts).toHaveLength(3);
    expect(debts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({debtorId: nam.id, amount: 200_000, type: BORROW}),
        expect.objectContaining({debtorId: lan.id, amount: 150_000, type: LEND}),
        expect.objectContaining({debtorId: nam.id, amount: 500_000, type: LEND}),
      ]),
    );
  });

  it('saves a mixed batch (expense + income + debt_lend + debt_repay) and handles denied reminder permission gracefully', async () => {
    permissionSpy.mockResolvedValue(false);
    const onSaved = jest.fn();
    const {result} = await renderHook(() => useVoiceQuickBatch(onSaved), {wrapper});

    await act(async () => {
      await result.current.parseTranscript('Ăn phở 45k, mẹ cho 500k, cho Tú vay 300k, trả nợ An 100k');
    });
    expect(result.current.items).toHaveLength(4);
    expect(result.current.items.map(i => i.kind)).toEqual(['expense', 'income', 'debt_lend', 'debt_repay']);

    // Cycle reminder preset on debt_lend ("Tú") from off → tomorrow → 3days.
    const lendKey = result.current.items[2]!.key;
    await act(async () => {
      result.current.cycleReminderPreset(lendKey);
    });
    expect(result.current.items[2]?.reminderEnabled).toBe(true);
    expect(result.current.items[2]?.reminderPreset).toBe('tomorrow');

    await act(async () => {
      result.current.cycleReminderPreset(lendKey);
    });
    expect(result.current.items[2]?.reminderPreset).toBe('3days');

    await act(async () => {
      await result.current.saveAll();
    });

    // Even when notification permission is denied, DB rows are saved and a non-blocking warning is surfaced.
    expect(scheduleSpy).not.toHaveBeenCalled();
    expect(result.current.statusKind).toBe('warning');
    expect(result.current.statusMessage).toContain('Đã lưu lịch nhắc');
    expect(onSaved).toHaveBeenCalledWith(4, expect.stringContaining('Đã lưu lịch nhắc'));

    const month = formatDate(undefined, 'YYYY-MM');
    expect(await services.getAllExpensesByMonth(userId, month)).toHaveLength(1);
    expect(await getIncomesByMonth(userId, month)).toHaveLength(1);
    expect(await getAllDebtsByUserId(userId)).toHaveLength(2);
    expect(await getPendingDebtReminders(userId)).toHaveLength(1);
  });

  it('supports interactive cycleKind and setPersonName edits', async () => {
    await services.createDebtor('Anh Hùng', userId, 'user', 'Person', '#3A85B5');
    const {result} = await renderHook(() => useVoiceQuickBatch(jest.fn()), {wrapper});

    await act(async () => {
      await result.current.parseTranscript('Ăn trưa 80k');
    });
    const key = result.current.items[0]!.key;
    expect(result.current.items[0]?.kind).toBe('expense');

    // expense -> income -> debt_lend
    await act(async () => {
      result.current.cycleKind(key);
      result.current.cycleKind(key);
    });
    expect(result.current.items[0]?.kind).toBe('debt_lend');
    expect(result.current.validCount).toBe(0); // Missing personName

    await act(async () => {
      result.current.setPersonName(key, 'anh hung');
    });
    expect(result.current.items[0]?.matchedDebtorTitle).toBe('Anh Hùng');
    expect(result.current.validCount).toBe(1);
  });
});
