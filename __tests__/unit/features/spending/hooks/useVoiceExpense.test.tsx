import {renderHook, act} from '@testing-library/react-native';
import React from 'react';
import {Provider} from 'react-redux';
import '../../../../../src/i18n';
import {store} from '../../../../../src/store/store';
import {useVoiceExpense} from '../../../../../src/features/spending/hooks/useVoiceExpense';

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

describe('useVoiceExpense', () => {
  it('parses Vietnamese transcript and calls onApply with extracted amount', async () => {
    const onApply = jest.fn();
    const {result} = await renderHook(() => useVoiceExpense(onApply), {wrapper});

    await act(async () => {
      await result.current.applyTranscript('Ăn phở 45k');
    });
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({amountText: '45000', title: 'Ăn phở'}));
  });
});
