import React, {memo} from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Amount} from '../../../ui/atoms/Amount';
import {Icon} from '../../../ui/atoms/Icons';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {gs} from '../../../ui/globalStyles';
import type {RecurringRuleData} from '../../../data/services/recurringService';

interface DueRecurringBannerProps {
  dueRules: readonly RecurringRuleData[];
  onConfirm: (rule: RecurringRuleData) => void;
  onSkip: (rule: RecurringRuleData) => void;
}

const DueRecurringBannerComponent: React.FC<DueRecurringBannerProps> = ({dueRules, onConfirm, onSkip}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();

  if (dueRules.length === 0) {
    return null;
  }

  return (
    <View
      style={[
        gs.rounded12,
        gs.px12,
        gs.py10,
        gs.mt6,
        styles.banner,
        {backgroundColor: colors.secondaryAccent, borderColor: colors.accentGreen},
      ]}>
      <View style={[gs.rowCenter, gs.gap6, gs.mb8]}>
        <Icon name="repeat" size={14} color={colors.accentGreen} />
        <PrimaryText size={12} weight="semibold" color={colors.primaryText}>
          {t('recurring.dueBanner', {count: dueRules.length})}
        </PrimaryText>
      </View>

      {dueRules.map(rule => (
        <View key={rule.id} style={[gs.rowBetweenCenter, gs.gap8, gs.py5]}>
          <View style={gs.flex1}>
            <PrimaryText size={13} weight="medium" numberOfLines={1}>
              {rule.title}
            </PrimaryText>
            <Amount size={12} weight="semibold" color={colors.secondaryText}>
              {formatAmount(rule.amount)}
            </Amount>
          </View>
          <View style={[gs.rowCenter, gs.gap6]}>
            <TouchableOpacity
              onPress={() => onSkip(rule)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('common.fieldValue', {field: t('recurring.skipOnce'), value: rule.title})}
              style={[gs.px10, gs.py5, gs.rounded8, {backgroundColor: colors.primaryBackground}]}>
              <PrimaryText size={11} color={colors.secondaryText}>
                {t('recurring.skipOnce')}
              </PrimaryText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onConfirm(rule)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('common.fieldValue', {field: t('recurring.confirmNow'), value: rule.title})}
              style={[gs.px10, gs.py5, gs.rounded8, {backgroundColor: colors.accentGreen}]}>
              <PrimaryText size={11} weight="semibold" color={colors.buttonText}>
                {t('recurring.confirmNow')}
              </PrimaryText>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {borderWidth: 1},
});

export const DueRecurringBanner = memo(DueRecurringBannerComponent);
