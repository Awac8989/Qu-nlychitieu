import React, {memo, useMemo} from 'react';
import {ScrollView, StyleSheet, TouchableOpacity} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from './PrimaryText';
import type {ThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';

interface VndQuickAmountRowProps {
  colors: ThemeColors;
  /** Plain numeric text currently in the amount field (e.g. "" or "45"). */
  value: string;
  onPick: (nextValue: string) => void;
}

const PRESET_CHIPS: ReadonlyArray<{label: string; value: string}> = [
  {label: '20k', value: '20000'},
  {label: '50k', value: '50000'},
  {label: '100k', value: '100000'},
  {label: '200k', value: '200000'},
  {label: '500k', value: '500000'},
];

const formatVndChip = (amount: number): string => amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const MAX_VND = 1e11;

/**
 * Fast VND entry chips under AmountInput:
 * - Empty field: one-tap common amounts (20k..500k).
 * - Small integer typed (e.g. "45"): one-tap multipliers ("45.000", "450.000", "4.500.000")
 *   so users never have to tap 3–6 zeros manually.
 */
const VndQuickAmountRowComponent: React.FC<VndQuickAmountRowProps> = ({colors, value, onPick}) => {
  const {t} = useTranslation();

  const chips = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed || trimmed === '0') {
      return PRESET_CHIPS.map(item => ({
        key: item.value,
        label: item.label,
        value: item.value,
        a11y: t('quickAmount.presetLabel', {label: item.label}),
      }));
    }
    if (!/^\d{1,5}$/.test(trimmed)) {
      return [];
    }
    const base = Number(trimmed);
    if (!Number.isFinite(base) || base <= 0 || base >= 10_000) {
      return [];
    }
    const multipliers = [1_000, 10_000, 100_000, 1_000_000];
    return multipliers
      .map(mult => base * mult)
      .filter(candidate => candidate >= 1_000 && candidate < MAX_VND)
      .slice(0, 3)
      .map(candidate => {
        const label = formatVndChip(candidate);
        return {
          key: String(candidate),
          label,
          value: String(candidate),
          a11y: t('quickAmount.multiplyLabel', {label}),
        };
      });
  }, [t, value]);

  if (chips.length === 0) {
    return null;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always"
      contentContainerStyle={[gs.rowCenter, gs.gap6, gs.mt6]}>
      {chips.map(chip => (
        <TouchableOpacity
          key={chip.key}
          onPress={() => onPick(chip.value)}
          accessibilityRole="button"
          accessibilityLabel={chip.a11y}
          style={[styles.chip, {backgroundColor: colors.secondaryContainerColor, borderColor: colors.inputBorder}]}>
          <PrimaryText size={12} weight="medium" variant="number" color={colors.primaryText}>
            {chip.label}
          </PrimaryText>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  chip: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
});

export const VndQuickAmountRow = memo(VndQuickAmountRowComponent);
