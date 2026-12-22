import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import '../../../../src/i18n';
import {renderInApp} from '../../../harness/render';
import {DueDebtRemindersBanner} from '../../../../src/ui/molecules/DueDebtRemindersBanner';
import type {DueDebtReminderItem} from '../../../../src/ui/hooks/useDueDebtReminders';
import type {IsoDay} from '../../../../src/domain/types';

const makeReminder = (overrides: Partial<DueDebtReminderItem>): DueDebtReminderItem => ({
  id: 'rem-1',
  userId: 'u1',
  debtorId: 'd1',
  debtId: null,
  direction: 'pay',
  amount: 500_000,
  note: 'Trả tiền ăn trưa',
  dueDate: '2026-12-22' as IsoDay,
  dueAt: Date.UTC(2026, 11, 22, 9, 0),
  status: 'pending',
  debtorTitle: 'Anh Hùng',
  ...overrides,
});

describe('DueDebtRemindersBanner', () => {
  it('renders nothing when there are no due reminders', async () => {
    await renderInApp(
      <DueDebtRemindersBanner reminders={[]} onSettle={jest.fn()} onSnooze={jest.fn()} onDismiss={jest.fn()} />,
    );
    expect(screen.queryByText(/lịch nhắc công nợ/)).toBeNull();
  });

  it('renders pay reminder actions and invokes settle, snooze, and dismiss callbacks', async () => {
    const onSettle = jest.fn();
    const onSnooze = jest.fn();
    const onDismiss = jest.fn();
    const payReminder = makeReminder({});

    await renderInApp(
      <DueDebtRemindersBanner
        reminders={[payReminder]}
        onSettle={onSettle}
        onSnooze={onSnooze}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText('Có 1 lịch nhắc công nợ đến hạn')).toBeOnTheScreen();
    expect(screen.getByText('Trả Anh Hùng')).toBeOnTheScreen();
    expect(screen.getByText('Trả tiền ăn trưa')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Đã trả'));
    expect(onSettle).toHaveBeenCalledWith(payReminder);

    await fireEvent.press(screen.getByText('Nhắc mai'));
    expect(onSnooze).toHaveBeenCalledWith(payReminder);

    await fireEvent.press(screen.getByText('Bỏ qua'));
    expect(onDismiss).toHaveBeenCalledWith(payReminder);
  });

  it('renders collect reminder copy with Đã thu button', async () => {
    const onSettle = jest.fn();
    const collectReminder = makeReminder({
      id: 'rem-2',
      direction: 'collect',
      debtorTitle: 'Chị Lan',
      amount: 1_200_000,
      note: '',
    });

    await renderInApp(
      <DueDebtRemindersBanner
        reminders={[collectReminder]}
        onSettle={onSettle}
        onSnooze={jest.fn()}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.getByText('Thu từ Chị Lan')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Đã thu'));
    expect(onSettle).toHaveBeenCalledWith(collectReminder);
  });
});
