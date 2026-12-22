import {renderHook, act} from '@testing-library/react-native';
import React from 'react';
import {Provider} from 'react-redux';
import '../../../../../src/i18n';
import {store} from '../../../../../src/store/store';
import {useRecurring} from '../../../../../src/features/money/hooks/useRecurring';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

describe('useRecurring', () => {
  it('defaults to monthly expense rule and switches frequency default day', async () => {
    const {result} = await renderHook(() => useRecurring(), {wrapper});
    expect(result.current.kind).toBe('expense');
    expect(result.current.frequency).toBe('monthly');
    expect(result.current.dayText).toBe('1');
    await act(() => result.current.setFrequency('weekly'));
    expect(result.current.dayText).toBe('2');
  });
});
