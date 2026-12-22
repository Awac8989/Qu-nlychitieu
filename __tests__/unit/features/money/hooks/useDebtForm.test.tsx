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
import {getAllDebtsByUserId} from '../../../../../src/data/services/debtService';
import {useDebtForm} from '../../../../../src/features/money/hooks/useDebtForm';

jest.mock('../../../../../src/platform/navigationUtils', () => ({
  goBack: jest.fn(),
  navigate: jest.fn(),
}));

jest.mock('../../../../../src/ui/context/DialogContext', () => ({
  useDialog: () => ({showAlert: jest.fn().mockResolvedValue(undefined), showDialog: jest.fn().mockResolvedValue(true)}),
}));

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

describe('useDebtForm wallet wiring', () => {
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

  it('defaults to cash wallet, creates with bank wallet, and updates wallet on edit', async () => {
    const wallets = await ensureDefaultWallets(userId);
    const debtorId = await services.createDebtor('Anh Nam', userId, 'user', 'Person', '#3A85B5');
    const {result} = await renderHook(() => useDebtForm(debtorId), {wrapper});

    expect(result.current.accountId).toBe(wallets.cash.id);

    await act(async () => {
      result.current.setDebtName('Mượn tiền');
      result.current.setDebtAmount('400000');
      result.current.setAccountId(wallets.bank.id);
    });
    await act(async () => {
      await result.current.save();
    });

    let debts = await getAllDebtsByUserId(userId);
    expect(debts).toHaveLength(1);
    expect(debts[0]).toMatchObject({description: 'Mượn tiền', amount: 400_000, accountId: wallets.bank.id});

    const {result: editResult} = await renderHook(() => useDebtForm(debtorId, debts[0]), {wrapper});
    expect(editResult.current.accountId).toBe(wallets.bank.id);

    await act(async () => {
      editResult.current.setAccountId(wallets.cash.id);
    });
    await act(async () => {
      await editResult.current.save();
    });

    debts = await getAllDebtsByUserId(userId);
    expect(debts[0]?.accountId).toBe(wallets.cash.id);
  });
});
