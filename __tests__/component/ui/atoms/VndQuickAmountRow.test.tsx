import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {renderWithTheme, themeColors} from '../../../harness/render';
import {VndQuickAmountRow} from '../../../../src/ui/atoms/VndQuickAmountRow';

describe('VndQuickAmountRow', () => {
  it('fills preset VND amounts and multiplies typed input by 1,000', async () => {
    const colors = await themeColors();
    const onPick = jest.fn();

    await renderWithTheme(<VndQuickAmountRow colors={colors} value="" onPick={onPick} />);
    await fireEvent.press(screen.getByText('50k'));
    expect(onPick).toHaveBeenCalledWith('50000');

    await renderWithTheme(<VndQuickAmountRow colors={colors} value="45" onPick={onPick} />);
    await fireEvent.press(screen.getByText('45.000'));
    expect(onPick).toHaveBeenCalledWith('45000');
  });
});
