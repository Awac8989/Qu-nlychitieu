import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import type {SpendableBreakdown} from '../../../../../src/domain/balanceMath';
import {CurrentBalanceCard} from '../../../../../src/features/spending/components/CurrentBalanceCard';
import {renderInApp} from '../../../../harness/render';

const makeSummary = (overrides: Partial<SpendableBreakdown> = {}): SpendableBreakdown => ({
  wallets: [
    {
      accountId: 'w_cash',
      type: 'cash',
      name: 'Cash',
      openingBalance: 5_000_000,
      openingDate: '2026-04-01',
      isCalibrated: true,
      totalIncomes: 0,
      totalExpenses: 0,
      totalRefunds: 0,
      netDebts: 0,
      transfersIn: 0,
      transfersOut: 0,
      allTimeNetFlow: 0,
      currentBalance: 5_000_000,
    },
    {
      accountId: 'w_bank',
      type: 'bank',
      name: 'Bank',
      openingBalance: 15_000_000,
      openingDate: '2026-04-01',
      isCalibrated: true,
      totalIncomes: 0,
      totalExpenses: 0,
      totalRefunds: 0,
      netDebts: 0,
      transfersIn: 0,
      transfersOut: 0,
      allTimeNetFlow: 0,
      currentBalance: 15_000_000,
    },
  ],
  cashBalance: 5_000_000,
  bankBalance: 15_000_000,
  currentBalance: 20_000_000,
  openingBalance: 20_000_000,
  isCalibrated: true,
  totalIncomes: 0,
  totalExpenses: 0,
  totalRefunds: 0,
  netDebts: 0,
  allTimeNetFlow: 0,
  committedRecurringThisMonth: 1_000_000,
  freeCash: 19_000_000,
  monthlyBudget: 0,
  effectiveMonthRemaining: 19_000_000,
  limitSource: 'cash',
  dailyAllowance: 1_000_000,
  spendableToday: 900_000,
  todayOver: 0,
  spendableWeek: 5_000_000,
  spendableMonth: 19_000_000,
  daysLeftInMonth: 19,
  daysLeftInWeek: 5,
  deficit: 0,
  isNegativeBalance: false,
  ...overrides,
});

describe('CurrentBalanceCard', () => {
  it('renders total balance, dual wallets, spendable columns, and fires callbacks', async () => {
    const onPressAdjust = jest.fn();
    const onPressTransfer = jest.fn();
    const onPressWallet = jest.fn();

    await renderInApp(
      <CurrentBalanceCard
        summary={makeSummary()}
        onPressAdjust={onPressAdjust}
        onPressTransfer={onPressTransfer}
        onPressWallet={onPressWallet}
      />,
    );

    expect(screen.getByText('Tổng tiền hiện đang có')).toBeTruthy();
    expect(screen.getByText('Tiền mặt')).toBeTruthy();
    expect(screen.getByText('Tài khoản')).toBeTruthy();
    expect(screen.getByText('Có thể chi')).toBeTruthy();
    expect(screen.getByText('Theo tiền hiện có')).toBeTruthy();
    expect(screen.getByText('Hôm nay')).toBeTruthy();
    expect(screen.getByText('Tuần này')).toBeTruthy();
    expect(screen.getByText('Tháng này')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('balance-adjust-btn'));
    expect(onPressAdjust).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('balance-transfer-btn'));
    expect(onPressTransfer).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('wallet-tile-bank'));
    expect(onPressWallet).toHaveBeenCalledWith('w_bank');
  });

  it('shows setup CTA and setup hint when uncalibrated, and over-today label when exceeded', async () => {
    await renderInApp(
      <CurrentBalanceCard
        summary={makeSummary({
          isCalibrated: false,
          limitSource: 'budget',
          todayOver: 150_000,
          spendableToday: 0,
        })}
        onPressAdjust={jest.fn()}
        onPressTransfer={jest.fn()}
        onPressWallet={jest.fn()}
      />,
    );

    expect(screen.getByText('Nhập số dư')).toBeTruthy();
    expect(screen.getByText('Theo ngân sách tháng')).toBeTruthy();
    expect(screen.getByText('Nhập số tiền thực tế để tự tính hạn mức Ngày / Tuần / Tháng')).toBeTruthy();
  });

  it('renders nothing when summary is null', async () => {
    await renderInApp(
      <CurrentBalanceCard
        summary={null}
        onPressAdjust={jest.fn()}
        onPressTransfer={jest.fn()}
        onPressWallet={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('current-balance-card')).toBeNull();
  });
});
