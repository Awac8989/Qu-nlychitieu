import React from 'react';
import {configureStore} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';
import {fireEvent, render, screen, waitFor} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import * as transferService from '../../../../../src/data/services/transferService';
import type {SpendableBreakdown} from '../../../../../src/domain/balanceMath';
import {TransferSheet} from '../../../../../src/features/spending/sheets/TransferSheet';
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

jest.mock('../../../../../src/data/services/transferService', () => ({
  createTransfer: jest.fn().mockResolvedValue('tr_1'),
  listRecentTransfers: jest.fn().mockResolvedValue([]),
  deleteTransfer: jest.fn().mockResolvedValue(true),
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
      openingBalance: 1_000_000,
      openingDate: '2026-04-01',
      isCalibrated: true,
      totalIncomes: 0,
      totalExpenses: 0,
      totalRefunds: 0,
      netDebts: 0,
      transfersIn: 0,
      transfersOut: 0,
      allTimeNetFlow: 0,
      currentBalance: 1_000_000,
    },
    {
      accountId: 'w_bank',
      type: 'bank',
      name: 'Bank',
      openingBalance: 9_000_000,
      openingDate: '2026-04-01',
      isCalibrated: true,
      totalIncomes: 0,
      totalExpenses: 0,
      totalRefunds: 0,
      netDebts: 0,
      transfersIn: 0,
      transfersOut: 0,
      allTimeNetFlow: 0,
      currentBalance: 9_000_000,
    },
  ],
  cashBalance: 1_000_000,
  bankBalance: 9_000_000,
  currentBalance: 10_000_000,
  openingBalance: 10_000_000,
  isCalibrated: true,
  totalIncomes: 0,
  totalExpenses: 0,
  totalRefunds: 0,
  netDebts: 0,
  allTimeNetFlow: 0,
  committedRecurringThisMonth: 0,
  freeCash: 10_000_000,
  monthlyBudget: 0,
  effectiveMonthRemaining: 10_000_000,
  limitSource: 'cash',
  dailyAllowance: 500_000,
  spendableToday: 500_000,
  todayOver: 0,
  spendableWeek: 2_500_000,
  spendableMonth: 10_000_000,
  daysLeftInMonth: 20,
  daysLeftInWeek: 5,
  deficit: 0,
  isNegativeBalance: false,
};

const renderWithTransferStore = (ui: React.ReactElement) => {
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

describe('TransferSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(transferService.listRecentTransfers).mockResolvedValue([]);
  });

  it('creates a bank-to-cash transfer and hides the sheet', async () => {
    const hideSpy = jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined as never);

    await renderWithTransferStore(
      <TransferSheet sheetId="transfer-sheet" payload={{initialDirection: 'bank_to_cash'}} />,
    );

    expect(screen.getByText('Chuyển tiền giữa 2 ví')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Số tiền chuyển'), '2000000');
    await fireEvent.changeText(screen.getByLabelText('Ghi chú (tùy chọn)'), 'Rút ATM');
    await fireEvent.press(screen.getByText('Xác nhận chuyển'));

    await waitFor(() => {
      expect(transferService.createTransfer).toHaveBeenCalledWith('u1', {
        fromAccountId: 'w_bank',
        toAccountId: 'w_cash',
        amount: 2_000_000,
        date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        note: 'Rút ATM',
      });
      expect(hideSpy).toHaveBeenCalledWith('transfer-sheet');
    });
  });

  it('switches direction to cash_to_bank and renders recent transfers', async () => {
    jest.mocked(transferService.listRecentTransfers).mockResolvedValue([
      {
        id: 'tr_9',
        userId: 'u1',
        fromAccountId: 'w_bank',
        toAccountId: 'w_cash',
        amount: 500_000,
        date: '2026-04-10',
        note: 'ATM',
        createdAt: 1,
        updatedAt: 1,
      },
    ]);

    await renderWithTransferStore(<TransferSheet sheetId="transfer-sheet" />);

    await waitFor(() => {
      expect(screen.getByTestId('transfer-row-tr_9')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('transfer-dir-cash_to_bank'));
    await fireEvent.changeText(screen.getByLabelText('Số tiền chuyển'), '300000');
    await fireEvent.press(screen.getByText('Xác nhận chuyển'));

    await waitFor(() => {
      expect(transferService.createTransfer).toHaveBeenCalledWith('u1', {
        fromAccountId: 'w_cash',
        toAccountId: 'w_bank',
        amount: 300_000,
        date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        note: '',
      });
    });
  });
});
