import React, {memo} from 'react';
import {Pressable, StyleSheet, View, useWindowDimensions} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {SpendableBreakdown} from '../../../domain/balanceMath';
import {displayAccountName} from '../../../i18n/displayNames';
import {Amount} from '../../../ui/atoms/Amount';
import {Icon} from '../../../ui/atoms/Icons';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs} from '../../../ui/globalStyles';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useTheme} from '../../../ui/context/ThemeContext';

export interface CurrentBalanceCardProps {
  summary: SpendableBreakdown | null;
  onPressAdjust: () => void;
  onPressTransfer: () => void;
  onPressWallet: (accountId: string) => void;
}

const COMPACT_HIT_SLOP = {top: 6, bottom: 6, left: 4, right: 4};

const CurrentBalanceCardComponent: React.FC<CurrentBalanceCardProps> = ({
  summary,
  onPressAdjust,
  onPressTransfer,
  onPressWallet,
}) => {
  const {colors, isDark} = useTheme();
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  const {fontScale} = useWindowDimensions();

  if (!summary) {
    return null;
  }

  const stackSpendable = fontScale > 1.35;
  const adjustLabel = summary.isCalibrated ? t('balance.adjust') : t('balance.setup');
  const sourceLabel = summary.limitSource === 'budget' ? t('balance.sourceBudget') : t('balance.sourceCash');
  const outOfFunds = summary.effectiveMonthRemaining <= 0;

  return (
    <View
      testID="current-balance-card"
      style={[gs.px14, gs.py12, gs.rounded12, gs.mb8, {backgroundColor: colors.containerColor}]}>
      {/* Top row: Total current balance + Transfer & Adjust actions */}
      <View style={[gs.rowBetweenCenter, gs.gap8]}>
        <Pressable
          onPress={onPressAdjust}
          accessibilityRole="button"
          accessibilityLabel={t('balance.title')}
          accessibilityHint={adjustLabel}
          style={[gs.flex1, styles.totalPress]}>
          <PrimaryText size={11} color={colors.secondaryText}>
            {t('balance.title')}
          </PrimaryText>
          <Amount
            size={26}
            weight="bold"
            color={summary.isNegativeBalance ? colors.accentRed : colors.primaryText}
            style={gs.mt2}>
            {formatAmount(summary.currentBalance)}
          </Amount>
        </Pressable>

        <View style={[gs.rowCenter, gs.gap6]}>
          <Pressable
            testID="balance-transfer-btn"
            onPress={onPressTransfer}
            hitSlop={COMPACT_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t('balance.transfer')}
            style={({pressed}) => [
              gs.rowCenter,
              gs.gap4,
              gs.rounded10,
              styles.actionChip,
              {
                backgroundColor: colors.secondaryContainerColor,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <Icon name="arrow-left-right" size={13} color={colors.primaryText} />
            <PrimaryText size={11} weight="semibold" color={colors.primaryText}>
              {t('balance.transfer')}
            </PrimaryText>
          </Pressable>

          <Pressable
            testID="balance-adjust-btn"
            onPress={onPressAdjust}
            hitSlop={COMPACT_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={adjustLabel}
            style={({pressed}) => [
              gs.rowCenter,
              gs.gap4,
              gs.rounded10,
              styles.actionChip,
              {
                backgroundColor: summary.isCalibrated ? colors.secondaryContainerColor : colors.primaryText,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <Icon name="pencil" size={12} color={summary.isCalibrated ? colors.primaryText : colors.buttonText} />
            <PrimaryText
              size={11}
              weight="semibold"
              color={summary.isCalibrated ? colors.primaryText : colors.buttonText}>
              {adjustLabel}
            </PrimaryText>
          </Pressable>
        </View>
      </View>

      {/* Middle row: Dual wallet tiles (Cash & Bank) */}
      {summary.wallets.length > 0 ? (
        <View style={[gs.row, gs.gap8, gs.mt10]}>
          {summary.wallets.map(wallet => {
            const label = displayAccountName(wallet.name, wallet.type, t);
            const walletAmountColor = wallet.currentBalance < 0 && isDark ? colors.accentRed : colors.primaryText;

            return (
              <Pressable
                key={wallet.accountId}
                testID={`wallet-tile-${wallet.type}`}
                onPress={() => onPressWallet(wallet.accountId)}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${formatAmount(wallet.currentBalance)}`}
                style={({pressed}) => [
                  gs.flex1,
                  gs.rounded10,
                  styles.walletTile,
                  {
                    backgroundColor: colors.primaryBackground,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}>
                <View style={[gs.rowCenter, gs.gap4]}>
                  <Icon name={wallet.type === 'bank' ? 'landmark' : 'wallet'} size={13} color={colors.secondaryText} />
                  <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1} style={gs.flex1}>
                    {label}
                  </PrimaryText>
                </View>
                <Amount size={14} weight="semibold" color={walletAmountColor} style={gs.mt2}>
                  {formatAmount(wallet.currentBalance)}
                </Amount>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* Hairline divider */}
      <View style={[gs.hairline, gs.my10, styles.divider, {backgroundColor: colors.inputBorder}]} />

      {/* Bottom section: Spendable breakdown */}
      <View style={[gs.rowBetweenCenter, gs.wrap, gs.gap6]}>
        <PrimaryText size={12} weight="semibold" color={colors.primaryText}>
          {t('balance.spendableTitle')}
        </PrimaryText>
        <View style={[gs.px8, gs.py3, gs.rounded8, {backgroundColor: colors.secondaryContainerColor}]}>
          <PrimaryText size={10} weight="medium" color={colors.secondaryText}>
            {sourceLabel}
          </PrimaryText>
        </View>
      </View>

      {!summary.isCalibrated ? (
        <PrimaryText size={11} color={colors.secondaryText} style={gs.mt4}>
          {t('balance.setupHint')}
        </PrimaryText>
      ) : summary.committedRecurringThisMonth > 0 ? (
        <PrimaryText size={11} color={colors.secondaryText} style={gs.mt4}>
          {t('balance.reservedRecurring', {amount: formatAmount(summary.committedRecurringThisMonth)})}
        </PrimaryText>
      ) : null}

      <View testID="spendable-columns" style={[stackSpendable ? gs.col : gs.row, gs.gap8, gs.mt8]}>
        {/* Today */}
        <View style={stackSpendable ? gs.rowBetweenCenter : gs.flex1}>
          <PrimaryText size={11} color={colors.secondaryText}>
            {t('balance.today')}
          </PrimaryText>
          <View style={stackSpendable ? gs.itemsEnd : undefined}>
            <Amount size={14} weight="bold" color={colors.primaryText} style={stackSpendable ? undefined : gs.mt2}>
              {formatAmount(outOfFunds || summary.todayOver > 0 ? 0 : summary.spendableToday)}
            </Amount>
            {outOfFunds ? (
              <PrimaryText size={10} color={colors.secondaryText} numberOfLines={1}>
                {t('balance.outOfFunds')}
              </PrimaryText>
            ) : summary.todayOver > 0 ? (
              <PrimaryText size={10} color={colors.secondaryText} numberOfLines={1}>
                {t('balance.overToday', {amount: formatAmount(summary.todayOver)})}
              </PrimaryText>
            ) : null}
          </View>
        </View>

        {/* This week */}
        <View style={stackSpendable ? gs.rowBetweenCenter : gs.flex1}>
          <PrimaryText size={11} color={colors.secondaryText}>
            {t('balance.week')}
          </PrimaryText>
          <Amount size={14} weight="bold" color={colors.primaryText} style={stackSpendable ? undefined : gs.mt2}>
            {formatAmount(outOfFunds ? 0 : summary.spendableWeek)}
          </Amount>
        </View>

        {/* This month */}
        <View style={stackSpendable ? gs.rowBetweenCenter : gs.flex1}>
          <PrimaryText size={11} color={colors.secondaryText}>
            {t('balance.month')}
          </PrimaryText>
          <Amount size={14} weight="bold" color={colors.primaryText} style={stackSpendable ? undefined : gs.mt2}>
            {formatAmount(outOfFunds ? 0 : summary.spendableMonth)}
          </Amount>
        </View>
      </View>
    </View>
  );
};

export const CurrentBalanceCard = memo(CurrentBalanceCardComponent);

const styles = StyleSheet.create({
  totalPress: {
    minHeight: 44,
    justifyContent: 'center',
  },
  actionChip: {
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  walletTile: {
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  divider: {
    opacity: 0.35,
  },
});
