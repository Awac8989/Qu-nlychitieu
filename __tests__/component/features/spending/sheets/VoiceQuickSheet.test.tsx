import React from 'react';
import {Provider} from 'react-redux';
import {fireEvent, screen} from '@testing-library/react-native';
import '../../../../../src/i18n';
import {store} from '../../../../../src/store/store';
import {renderWithTheme} from '../../../../harness/render';
import {VoiceQuickSheet} from '../../../../../src/features/spending/sheets/VoiceQuickSheet';

jest.mock('../../../../../src/ui/context/DialogContext', () => ({
  useDialog: () => ({showAlert: jest.fn().mockResolvedValue(undefined), showDialog: jest.fn().mockResolvedValue(true)}),
}));

jest.mock('../../../../../src/ui/atoms/CustomBottomSheet', () => ({
  CustomBottomSheet: ({children}: {children: React.ReactNode}) => children,
}));
import type {VoiceBatchItem} from '../../../../../src/features/spending/hooks/useVoiceQuickBatch';

const mockToggleWallet = jest.fn();
const mockToggleTransferDirection = jest.fn();
const mockCycleKind = jest.fn();
const mockSaveAll = jest.fn();
const mockParseTranscript = jest.fn();

const MOCK_ITEMS: VoiceBatchItem[] = [
  {
    key: '0-expense',
    kind: 'expense',
    title: 'Ăn phở',
    amountText: '50000',
    amount: 50_000,
    categoryId: 'cat-food',
    rawSegment: 'Ăn phở 50k',
    walletType: 'cash',
    transferDirection: 'bank_to_cash',
    matchedDebtorId: null,
    matchedDebtorTitle: null,
    reminderEnabled: false,
    reminderPreset: 'off',
    reminderOnly: false,
  },
  {
    key: '1-income',
    kind: 'income',
    title: 'Lương',
    amountText: '10000000',
    amount: 10_000_000,
    categoryId: 'cat-inc',
    rawSegment: 'Lương 10 triệu',
    walletType: 'bank',
    transferDirection: 'bank_to_cash',
    matchedDebtorId: null,
    matchedDebtorTitle: null,
    reminderEnabled: false,
    reminderPreset: 'off',
    reminderOnly: false,
  },
  {
    key: '2-lend',
    kind: 'debt_lend',
    title: 'Cho Nam vay',
    amountText: '500000',
    amount: 500_000,
    personName: 'Nam',
    rawSegment: 'Cho Nam vay 500k',
    walletType: 'cash',
    transferDirection: 'bank_to_cash',
    matchedDebtorId: 'd-nam',
    matchedDebtorTitle: 'Nam',
    reminderEnabled: false,
    reminderPreset: 'off',
    reminderOnly: false,
  },
  {
    key: '3-borrow',
    kind: 'debt_borrow',
    title: 'Vay Lan',
    amountText: '300000',
    amount: 300_000,
    personName: 'Lan',
    rawSegment: 'Vay Lan 300k',
    walletType: 'bank',
    transferDirection: 'bank_to_cash',
    matchedDebtorId: null,
    matchedDebtorTitle: null,
    reminderEnabled: false,
    reminderPreset: 'off',
    reminderOnly: false,
  },
  {
    key: '4-collect',
    kind: 'debt_collect',
    title: 'Nam trả nợ',
    amountText: '200000',
    amount: 200_000,
    personName: 'Nam',
    rawSegment: 'Nam trả nợ 200k',
    walletType: 'cash',
    transferDirection: 'bank_to_cash',
    matchedDebtorId: 'd-nam',
    matchedDebtorTitle: 'Nam',
    reminderEnabled: false,
    reminderPreset: 'off',
    reminderOnly: false,
  },
  {
    key: '5-repay',
    kind: 'debt_repay',
    title: 'Trả nợ Lan',
    amountText: '100000',
    amount: 100_000,
    personName: 'Lan',
    rawSegment: 'Trả nợ Lan 100k',
    walletType: 'bank',
    transferDirection: 'bank_to_cash',
    matchedDebtorId: null,
    matchedDebtorTitle: null,
    reminderEnabled: false,
    reminderPreset: 'off',
    reminderOnly: false,
  },
  {
    key: '6-balance',
    kind: 'balance_set',
    title: 'Số dư tiền mặt',
    amountText: '2000000',
    amount: 2_000_000,
    rawSegment: 'Tiền mặt đang có 2 triệu',
    walletType: 'cash',
    transferDirection: 'bank_to_cash',
    matchedDebtorId: null,
    matchedDebtorTitle: null,
    reminderEnabled: false,
    reminderPreset: 'off',
    reminderOnly: false,
  },
  {
    key: '7-transfer',
    kind: 'transfer',
    title: 'Rút ATM',
    amountText: '500000',
    amount: 500_000,
    rawSegment: 'Rút ATM 500k',
    walletType: 'cash',
    transferDirection: 'bank_to_cash',
    matchedDebtorId: null,
    matchedDebtorTitle: null,
    reminderEnabled: false,
    reminderPreset: 'off',
    reminderOnly: false,
  },
];

jest.mock('../../../../../src/features/spending/hooks/useVoiceQuickBatch', () => ({
  useVoiceQuickBatch: () => ({
    transcript: 'test transcript',
    setTranscript: jest.fn(),
    items: MOCK_ITEMS,
    validCount: MOCK_ITEMS.length,
    expenseCategories: [{id: 'cat-food', name: 'Food'}],
    isListening: false,
    isSaving: false,
    statusKind: 'applied',
    statusMessage: '',
    toggleListening: jest.fn(),
    parseTranscript: mockParseTranscript,
    removeItem: jest.fn(),
    cycleCategory: jest.fn(),
    cycleKind: mockCycleKind,
    setPersonName: jest.fn(),
    cycleReminderPreset: jest.fn(),
    toggleReminderOnly: jest.fn(),
    toggleWallet: mockToggleWallet,
    toggleTransferDirection: mockToggleTransferDirection,
    saveAll: mockSaveAll,
  }),
}));

describe('VoiceQuickSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders all 8 voice entry kinds, wallet pills, balance preview, and transfer direction toggle', async () => {
    await renderWithTheme(
      <Provider store={store}>
        <VoiceQuickSheet sheetId="voice-quick-sheet" />
      </Provider>,
    );

    expect(screen.getByText('Chi tiêu')).toBeTruthy();
    expect(screen.getByText('Tiền vào')).toBeTruthy();
    expect(screen.getByText('Cho vay')).toBeTruthy();
    expect(screen.getByText('Đi vay')).toBeTruthy();
    expect(screen.getByText('Thu nợ')).toBeTruthy();
    expect(screen.getByText('Trả nợ')).toBeTruthy();
    expect(screen.getByText('Số dư hiện có')).toBeTruthy();
    expect(screen.getByText('Chuyển ví')).toBeTruthy();

    expect(screen.getByText(/Đặt số dư Tiền mặt →/)).toBeTruthy();
    expect(screen.getByText('Tài khoản → Tiền mặt')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('voice-wallet-pill-0-expense'));
    expect(mockToggleWallet).toHaveBeenCalledWith('0-expense');

    await fireEvent.press(screen.getByTestId('voice-wallet-pill-6-balance'));
    expect(mockToggleWallet).toHaveBeenCalledWith('6-balance');

    await fireEvent.press(screen.getByTestId('voice-transfer-direction-7-transfer'));
    expect(mockToggleTransferDirection).toHaveBeenCalledWith('7-transfer');
  });
});
