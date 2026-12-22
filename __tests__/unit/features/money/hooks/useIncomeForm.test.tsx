import {renderHook, act} from '@testing-library/react-native';
import React from 'react';
import {Provider} from 'react-redux';
import '../../../../../src/i18n';
import * as services from '../../../../harness/services';
import {store} from '../../../../../src/store/store';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchBalanceSummary} from '../../../../../src/store/slices/balanceSlice';
import {ensureDefaultWallets} from '../../../../../src/data/services/accountService';
import {getIncomesByMonth} from '../../../../../src/data/services/incomeService';
import {formatDate} from '../../../../../src/domain/dates';
import {useIncomeForm} from '../../../../../src/features/money/hooks/useIncomeForm';

jest.mock('../../../../../src/platform/navigationUtils', () => ({
  goBack: jest.fn(),
  navigate: jest.fn(),
}));

jest.mock('../../../../../src/ui/context/DialogContext', () => ({
  useDialog: () => ({showAlert: jest.fn().mockResolvedValue(undefined), showDialog: jest.fn().mockResolvedValue(true)}),
}));

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

describe('useIncomeForm wallet wiring', () => {
  let userId = '';

  beforeEach(async () => {
    await services.deleteAllData();
    userId = await services.createUser('Minh Quân', '');
    await services.createCurrency('VND', '₫', 'Vietnamese Dong', userId);
    await ensureDefaultWallets(userId);
    await store.dispatch(fetchUserData());
    await store.dispatch(fetchCategories());
    await store.dispatch(fetchCurrency());
    await store.dispatch(fetchBalanceSummary());
  });

  it('defaults to cash wallet, creates with selected bank wallet, and updates wallet on edit', async () => {
    const wallets = await ensureDefaultWallets(userId);
    const {result} = await renderHook(() => useIncomeForm(), {wrapper});

    expect(result.current.accountId).toBe(wallets.cash.id);

    await act(async () => {
      result.current.setAmount('1500000');
      result.current.setNote('Thưởng dự án');
      result.current.setAccountId(wallets.bank.id);
    });
    await act(async () => {
      await result.current.save();
    });

    const month = formatDate(undefined, 'YYYY-MM');
    let incomes = await getIncomesByMonth(userId, month);
    expect(incomes).toHaveLength(1);
    expect(incomes[0]).toMatchObject({amount: 1_500_000, note: 'Thưởng dự án', accountId: wallets.bank.id});

    const {result: editResult} = await renderHook(() => useIncomeForm(incomes[0]), {wrapper});
    expect(editResult.current.accountId).toBe(wallets.bank.id);

    await act(async () => {
      editResult.current.setAccountId(wallets.cash.id);
    });
    await act(async () => {
      await editResult.current.save();
    });

    incomes = await getIncomesByMonth(userId, month);
    expect(incomes[0]?.accountId).toBe(wallets.cash.id);
  });
});
