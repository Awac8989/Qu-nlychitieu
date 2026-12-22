import React from 'react';
import {configureStore} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';
import {fireEvent, render, screen, waitFor} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import * as accountService from '../../../../../src/data/services/accountService';
import type {SpendableBreakdown} from '../../../../../src/domain/balanceMath';
import {BalanceSheet} from '../../../../../src/features/spending/sheets/BalanceSheet';
import {rootReducer} from '../../../../../src/store/rootReducer';
import {DialogProvider} from '../../../../../src/ui/context/DialogContext';
import {ThemeProvider} from '../../../../../src/ui/context/ThemeContext';
import {DialogView} from '../../../../../src/ui/molecules/DialogView';

jest.mock('react-native-actions-sheet', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      CustomHeaderComponent,
    }: {
      children: React.ReactNode;
      CustomHeaderComponent?: React.ReactNode;
    }) => ReactActual.createElement(RN.View, null, CustomHeaderComponent, children),
    ScrollView: RN.ScrollView,
    SheetManager: {show: jest.fn(), hide: jest.fn()},
  };
});

jest.mock('../../../../../src/data/services/accountService', () => ({
  reconcileWalletBalance: jest.fn().mockResolvedValue({openingBalance: 10_000_000, currentBalance: 9_000_000}),
  setWalletOpeningBalance: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../../../src/data/services/balanceService', () => ({
  BALANCE_INPUT_TABLES: [],
  getBalanceSummary: jest.fn().mockResolvedValue(null),
}));

const MOCK_SUMMARY: SpendableBreakdown = {
  wallets: [
    {
      accountId: 'w_cash',
      type: 'cash',
      name: 'Cash',
      openingBalance: 2_000_000,
      openingDate: '2026-04-01',
      isCalibrated: true,
      totalIncomes: 3_000_000,
      totalExpenses: 1_000_000,
      totalRefunds: 0,
      netDebts: 0,
      transfersIn: 0,
      transfersOut: 0,
      allTimeNetFlow: 2_000_000,
      currentBalance: 4_000_000,
    },
    {
      accountId: 'w_bank',
      type: 'bank',
      name: 'Bank',
      openingBalance: 10_000_000,
      openingDate: '2026-04-01',
      isCalibrated: true,
      totalIncomes: 0,
      totalExpenses: 0,
      totalRefunds: 0,
      netDebts: 0,
      transfersIn: 0,
      transfersOut: 0,
      allTimeNetFlow: 0,
      currentBalance: 10_000_000,
    },
  ],
  cashBalance: 4_000_000,
  bankBalance: 10_000_000,
  currentBalance: 14_000_000,
  openingBalance: 12_000_000,
  isCalibrated: true,
  totalIncomes: 3_000_000,
  totalExpenses: 1_000_000,
  totalRefunds: 0,
  netDebts: 0,
  allTimeNetFlow: 2_000_000,
  committedRecurringThisMonth: 0,
  freeCash: 14_000_000,
  monthlyBudget: 0,
  effectiveMonthRemaining: 14_000_000,
  limitSource: 'cash',
  dailyAllowance: 700_000,
  spendableToday: 700_000,
  todayOver: 0,
  spendableWeek: 3_500_000,
  spendableMonth: 14_000_000,
  daysLeftInMonth: 20,
  daysLeftInWeek: 5,
  deficit: 0,
  isNegativeBalance: false,
};

const renderWithBalanceStore = (ui: React.ReactElement) => {
  const baseState = rootReducer(undefined, {type: '@@INIT'});
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: {
      ...baseState,
      userId: {userId: 'u1'},
      balance: {summary: MOCK_SUMMARY, status: 'ready' as const, requestId: 1, activeThunkId: null},
    },
  });
  return render(
    <Provider store={store}>
      <ThemeProvider>
        <DialogProvider DialogView={DialogView}>{ui}</DialogProvider>
      </ThemeProvider>
    </Provider>,
  );
};

describe('BalanceSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reconciles selected wallet balance and hides sheet on save', async () => {
    const hideSpy = jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined as never);

    await renderWithBalanceStore(<BalanceSheet sheetId="balance-sheet" payload={{initialAccountId: 'w_cash'}} />);

    expect(screen.getByText('Điều chỉnh số dư')).toBeTruthy();
    expect(screen.getByTestId('balance-breakdown-box')).toBeTruthy();

    const input = screen.getByLabelText('Số tiền thực tế đang có');
    await fireEvent.changeText(input, '5000000');
    expect(screen.getByTestId('reconcile-preview')).toBeTruthy();

    await fireEvent.press(screen.getByText('Lưu số dư'));

    await waitFor(() => {
      expect(accountService.reconcileWalletBalance).toHaveBeenCalledWith(
        'u1',
        'w_cash',
        5_000_000,
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        true,
      );
      expect(hideSpy).toHaveBeenCalledWith('balance-sheet');
    });
  });

  it('switches to opening balance mode and calls setWalletOpeningBalance', async () => {
    await renderWithBalanceStore(<BalanceSheet sheetId="balance-sheet" payload={{initialAccountId: 'w_bank'}} />);

    await fireEvent.press(screen.getByRole('tab', {name: 'Số dư gốc'}));
    const input = screen.getByLabelText('Số dư gốc ban đầu');
    await fireEvent.changeText(input, '12000000');
    await fireEvent.press(screen.getByText('Lưu số dư'));

    await waitFor(() => {
      expect(accountService.setWalletOpeningBalance).toHaveBeenCalledWith(
        'u1',
        'w_bank',
        12_000_000,
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      );
    });
  });
});
