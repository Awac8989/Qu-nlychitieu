import {renderHook} from '@testing-library/react-native';
import React from 'react';
import {Provider} from 'react-redux';
import {store} from '../../../../../src/store/store';
import {useDueRecurring} from '../../../../../src/features/spending/hooks/useDueRecurring';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

describe('useDueRecurring', () => {
  it('starts with an empty due list when no rules exist', async () => {
    const {result} = await renderHook(() => useDueRecurring(), {wrapper});
    expect(result.current.dueRules).toEqual([]);
  });
});
