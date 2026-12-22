import {renderHook, act} from '@testing-library/react-native';
import React from 'react';
import {Provider} from 'react-redux';
import {store} from '../../../../../src/store/store';
import {useSearchTransactions} from '../../../../../src/features/spending/hooks/useSearchTransactions';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

describe('useSearchTransactions', () => {
  it('initializes with month scope and updates query/clearQuery', async () => {
    const {result} = await renderHook(() => useSearchTransactions(), {wrapper});
    expect(result.current.scope).toBe('month');
    await act(() => result.current.setQuery('pho bo'));
    expect(result.current.query).toBe('pho bo');
    await act(() => result.current.clearQuery());
    expect(result.current.query).toBe('');
  });
});
