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
import {getRecurringRules} from '../../../../../src/data/services/recurringService';
import {useRecurring} from '../../../../../src/features/money/hooks/useRecurring';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

describe('useRecurring', () => {
  let userId = '';

  beforeEach(async () => {
    await services.deleteAllData();
    userId = await services.createUser('Minh Quân', '');
    await services.createCurrency('VND', '₫', 'Vietnamese Dong', userId);
    await services.createCategory('Food', userId, 'utensils', '#6E8B3D', 'expense');
    await ensureDefaultWallets(userId);
    await store.dispatch(fetchUserData());
    await store.dispatch(fetchCategories());
    await store.dispatch(fetchCurrency());
    await store.dispatch(fetchBalanceSummary());
  });

  it('defaults to monthly expense rule and switches frequency default day', async () => {
    const {result} = await renderHook(() => useRecurring(), {wrapper});
    expect(result.current.kind).toBe('expense');
    expect(result.current.frequency).toBe('monthly');
    expect(result.current.dayText).toBe('1');
    await act(() => result.current.setFrequency('weekly'));
    expect(result.current.dayText).toBe('2');
  });

  it('creates and updates recurring rules with selected wallet accountId', async () => {
    const wallets = await ensureDefaultWallets(userId);
    const {result} = await renderHook(() => useRecurring(), {wrapper});

    expect(result.current.accountId).toBe(wallets.cash.id);

    await act(async () => {
      result.current.setTitle('Tiền nhà');
      result.current.setAmountText('5000000');
      result.current.setAccountId(wallets.bank.id);
    });
    await act(async () => {
      await result.current.addRule();
    });

    let rules = await getRecurringRules(userId);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({title: 'Tiền nhà', amount: 5_000_000, accountId: wallets.bank.id});

    // Edit existing rule back to cash wallet
    await act(async () => {
      result.current.startEdit(rules[0]!);
    });
    expect(result.current.editingRuleId).toBe(rules[0]!.id);
    await act(async () => {
      result.current.setAccountId(wallets.cash.id);
      result.current.setAmountText('5200000');
    });
    await act(async () => {
      await result.current.addRule();
    });

    rules = await getRecurringRules(userId);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({title: 'Tiền nhà', amount: 5_200_000, accountId: wallets.cash.id});
  });
});
