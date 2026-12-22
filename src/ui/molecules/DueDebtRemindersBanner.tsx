import React, {memo} from 'react';
import {StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {Amount} from '../atoms/Amount';
import {Icon} from '../atoms/Icons';
import {useThemeColors} from '../hooks/useThemeColors';
import {useFormatAmount} from '../hooks/useFormatAmount';
import {gs, hitSlop} from '../globalStyles';
import type {DueDebtReminderItem} from '../hooks/useDueDebtReminders';

interface DueDebtRemindersBannerProps {
  reminders: readonly DueDebtReminderItem[];
  onSettle: (reminder: DueDebtReminderItem) => void;
  onSnooze: (reminder: DueDebtReminderItem) => void;
  onDismiss: (reminder: DueDebtReminderItem) => void;
  containerStyle?: StyleProp<ViewStyle>;
}

const DueDebtRemindersBannerComponent: React.FC<DueDebtRemindersBannerProps> = ({
  reminders,
  onSettle,
  onSnooze,
  onDismiss,
  containerStyle,
}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();

  if (reminders.length === 0) {
    return null;
  }

  return (
    <View
      style={[
        gs.rounded12,
        gs.px12,
        gs.py10,
        styles.banner,
        {backgroundColor: colors.secondaryAccent, borderColor: colors.accentOrange},
        containerStyle,
      ]}>
      <View style={[gs.rowCenter, gs.gap6, gs.mb8]}>
        <Icon name="bell-ring" size={14} color={colors.accentOrange} />
        <PrimaryText size={12} weight="semibold" color={colors.primaryText}>
          {t('debtReminder.bannerTitle', {count: reminders.length})}
        </PrimaryText>
      </View>

      {reminders.map((item, idx) => {
        const isPay = item.direction === 'pay';
        const accentColor = isPay ? colors.accentOrange : colors.accentGreen;
        const lineText = isPay
          ? t('debtReminder.payLine', {name: item.debtorTitle})
          : t('debtReminder.collectLine', {name: item.debtorTitle});
        const settleLabel = isPay ? t('debtReminder.markPaid') : t('debtReminder.markCollected');
        const snoozeLabel = t('debtReminder.snoozeTomorrow');
        const dismissLabel = t('debtReminder.dismiss');

        return (
          <View key={item.id} style={[gs.py5, idx > 0 && [styles.divider, {borderTopColor: colors.inputBorder}]]}>
            <View style={[gs.rowBetweenCenter, gs.gap8]}>
              <View style={[gs.rowCenter, gs.gap6, gs.flex1]}>
                <Icon name="hand-coins" size={14} color={accentColor} />
                <PrimaryText size={13} weight="semibold" numberOfLines={1} style={gs.flex1}>
                  {lineText}
                </PrimaryText>
              </View>
              <Amount size={13} weight="bold" color={accentColor}>
                {formatAmount(item.amount)}
              </Amount>
            </View>

            {item.note ? (
              <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1} style={gs.mt2}>
                {item.note}
              </PrimaryText>
            ) : null}

            <View style={[gs.rowCenter, gs.gap6, gs.mt6, gs.justifyEnd, gs.wrap]}>
              <TouchableOpacity
                onPress={() => onDismiss(item)}
                activeOpacity={0.7}
                hitSlop={hitSlop}
                accessibilityRole="button"
                accessibilityLabel={t('common.fieldValue', {field: dismissLabel, value: item.debtorTitle})}
                style={[
                  gs.rowCenter,
                  gs.gap4,
                  gs.px8,
                  gs.py5,
                  gs.rounded8,
                  {backgroundColor: colors.primaryBackground},
                ]}>
                <Icon name="x" size={12} color={colors.secondaryText} />
                <PrimaryText size={11} color={colors.secondaryText}>
                  {dismissLabel}
                </PrimaryText>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => onSnooze(item)}
                activeOpacity={0.7}
                hitSlop={hitSlop}
                accessibilityRole="button"
                accessibilityLabel={t('common.fieldValue', {field: snoozeLabel, value: item.debtorTitle})}
                style={[
                  gs.rowCenter,
                  gs.gap4,
                  gs.px8,
                  gs.py5,
                  gs.rounded8,
                  {backgroundColor: colors.primaryBackground},
                ]}>
                <Icon name="clock" size={12} color={colors.secondaryText} />
                <PrimaryText size={11} color={colors.secondaryText}>
                  {snoozeLabel}
                </PrimaryText>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => onSettle(item)}
                activeOpacity={0.7}
                hitSlop={hitSlop}
                accessibilityRole="button"
                accessibilityLabel={t('common.fieldValue', {field: settleLabel, value: item.debtorTitle})}
                style={[gs.rowCenter, gs.gap4, gs.px10, gs.py5, gs.rounded8, {backgroundColor: accentColor}]}>
                <Icon name="check" size={12} color={colors.buttonText} />
                <PrimaryText size={11} weight="semibold" color={colors.buttonText}>
                  {settleLabel}
                </PrimaryText>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {borderWidth: 1},
  divider: {borderTopWidth: StyleSheet.hairlineWidth, marginTop: 4, paddingTop: 8},
});

export const DueDebtRemindersBanner = memo(DueDebtRemindersBannerComponent);
