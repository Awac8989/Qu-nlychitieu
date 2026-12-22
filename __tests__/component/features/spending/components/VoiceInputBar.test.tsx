import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import '../../../../../src/i18n';
import {renderWithTheme, themeColors} from '../../../../harness/render';
import {VoiceInputBar} from '../../../../../src/features/spending/components/VoiceInputBar';

describe('VoiceInputBar', () => {
  it('triggers apply callback when transcript is present', async () => {
    const colors = await themeColors();
    const onApply = jest.fn();
    const onToggleListening = jest.fn();

    await renderWithTheme(
      <VoiceInputBar
        colors={colors}
        transcript="Ăn phở 45k"
        onChangeTranscript={jest.fn()}
        isListening={false}
        statusMessage=""
        statusKind="idle"
        onToggleListening={onToggleListening}
        onApply={onApply}
      />,
    );

    await fireEvent.press(screen.getByText('Phân tích'));
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});
