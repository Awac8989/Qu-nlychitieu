import React, {memo} from 'react';
import {StyleSheet, TextInput, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {Icon} from '../../../ui/atoms/Icons';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import type {ThemeColors} from '../../../ui/hooks/useThemeColors';
import {gs} from '../../../ui/globalStyles';
import type {VoiceStatusKind} from '../hooks/useVoiceExpense';

interface VoiceInputBarProps {
  colors: ThemeColors;
  transcript: string;
  onChangeTranscript: (text: string) => void;
  isListening: boolean;
  onToggleListening: () => void;
  onApply: () => void;
  statusKind: VoiceStatusKind;
  statusMessage: string;
}

const VoiceInputBarComponent: React.FC<VoiceInputBarProps> = ({
  colors,
  transcript,
  onChangeTranscript,
  isListening,
  onToggleListening,
  onApply,
  statusKind,
  statusMessage,
}) => {
  const {t} = useTranslation();
  const canApply = transcript.trim().length > 0;
  const statusColor =
    statusKind === 'applied'
      ? colors.accentGreen
      : statusKind === 'error'
        ? colors.accentRed
        : statusKind === 'warning'
          ? colors.accentOrange
          : colors.secondaryText;

  return (
    <View
      style={[
        styles.card,
        gs.mb15,
        {
          backgroundColor: colors.containerColor,
          borderColor: isListening ? colors.accentRed : colors.inputBorder,
        },
      ]}>
      <View style={[gs.rowCenter, gs.gap6, gs.mb8]}>
        <Icon name="sparkles" size={14} color={isListening ? colors.accentRed : colors.accentGreen} />
        <PrimaryText size={12} weight="medium" color={colors.primaryText} numberOfLines={1}>
          {t('voice.cardTitle')}
        </PrimaryText>
      </View>

      <View style={[gs.rowCenter, gs.gap8]}>
        <TouchableOpacity
          onPress={onToggleListening}
          accessibilityRole="button"
          accessibilityLabel={isListening ? t('voice.micStop') : t('voice.micStart')}
          style={[styles.micButton, gs.center, {backgroundColor: isListening ? colors.accentRed : colors.accentGreen}]}>
          <Icon name={isListening ? 'square' : 'mic'} size={18} color={colors.buttonText} />
        </TouchableOpacity>

        <TextInput
          value={transcript}
          onChangeText={onChangeTranscript}
          placeholder={t('voice.placeholder')}
          placeholderTextColor={colors.secondaryText}
          returnKeyType="done"
          onSubmitEditing={onApply}
          accessibilityLabel={t('voice.cardTitle')}
          style={[
            styles.input,
            gs.flex1,
            {
              color: colors.primaryText,
              backgroundColor: colors.primaryBackground,
              borderColor: colors.inputBorder,
            },
          ]}
        />

        <TouchableOpacity
          onPress={onApply}
          disabled={!canApply}
          accessibilityRole="button"
          accessibilityLabel={t('voice.apply')}
          style={[
            styles.applyButton,
            gs.center,
            {backgroundColor: canApply ? colors.accentGreen : colors.inputBorder},
            !canApply && styles.applyDisabled,
          ]}>
          <PrimaryText size={12} weight="medium" color={colors.buttonText}>
            {t('voice.apply')}
          </PrimaryText>
        </TouchableOpacity>
      </View>

      {statusMessage ? (
        <PrimaryText size={11} color={statusColor} style={gs.mt6} accessibilityLiveRegion="polite">
          {statusMessage}
        </PrimaryText>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  micButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  input: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  applyButton: {
    minHeight: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  applyDisabled: {
    opacity: 0.6,
  },
});

export const VoiceInputBar = memo(VoiceInputBarComponent);
