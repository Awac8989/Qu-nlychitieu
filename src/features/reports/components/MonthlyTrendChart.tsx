import React, {memo} from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import Svg, {Rect} from 'react-native-svg';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Icon} from '../../../ui/atoms/Icons';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {hexToRgba} from '../../../ui/colorUtils';
import {gs} from '../../../ui/globalStyles';
import type {MonthDelta, MonthlyTrendPoint} from '../../../domain/trendMath';

interface MonthlyTrendChartProps {
  series: readonly MonthlyTrendPoint[];
  delta: MonthDelta;
  selectedYearMonth: string;
  onSelectMonth: (monthIndex: number, year: number) => void;
}

const BAR_HEIGHT = 88;
const BAR_WIDTH = 24;

const MonthlyTrendChartComponent: React.FC<MonthlyTrendChartProps> = ({
  series,
  delta,
  selectedYearMonth,
  onSelectMonth,
}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();

  const maxSpent = Math.max(...series.map(p => p.spent), 1);

  const deltaText =
    delta.direction === 'up'
      ? t('trends.comparedUp', {percent: `${delta.percent}%`, diff: formatAmount(delta.diff)})
      : delta.direction === 'down'
        ? t('trends.comparedDown', {percent: `${delta.percent}%`, diff: formatAmount(delta.diff)})
        : delta.direction === 'same'
          ? t('trends.comparedSame')
          : t('trends.noBaseline');

  const deltaColor =
    delta.direction === 'up'
      ? colors.accentOrange
      : delta.direction === 'down'
        ? colors.accentGreen
        : colors.secondaryText;

  return (
    <View style={[gs.rounded12, gs.px14, gs.py12, gs.mt15, {backgroundColor: colors.secondaryAccent}]}>
      <PrimaryText size={13} weight="semibold" style={gs.mb6}>
        {t('trends.title')}
      </PrimaryText>

      <View style={[gs.rowCenter, gs.gap6, gs.mb12]}>
        {delta.direction === 'up' ? (
          <Icon name="trending-up" size={14} color={deltaColor} />
        ) : delta.direction === 'down' ? (
          <Icon name="trending-down" size={14} color={deltaColor} />
        ) : null}
        <PrimaryText size={12} color={deltaColor} style={gs.flex1}>
          {deltaText}
        </PrimaryText>
      </View>

      <View style={[gs.row, gs.justifyBetween, styles.barsRow]}>
        {series.map(point => {
          const isSelected = point.yearMonth === selectedYearMonth;
          const rawHeight = point.spent > 0 ? Math.max(Math.round((point.spent / maxSpent) * BAR_HEIGHT), 6) : 3;
          const barY = BAR_HEIGHT - rawHeight;
          const fill = isSelected
            ? colors.accentGreen
            : point.spent > 0
              ? hexToRgba(colors.accentGreen, 0.35)
              : colors.secondaryContainerColor;
          const year = Number.parseInt(point.yearMonth.slice(0, 4), 10);
          const monthIndex = Number.parseInt(point.yearMonth.slice(5, 7), 10) - 1;

          return (
            <TouchableOpacity
              key={point.yearMonth}
              onPress={() => onSelectMonth(monthIndex, year)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('trends.barLabel', {month: point.shortLabel, spent: formatAmount(point.spent)})}
              style={[gs.flex1, gs.itemsCenter]}>
              <Svg width={BAR_WIDTH} height={BAR_HEIGHT}>
                <Rect x={0} y={barY} width={BAR_WIDTH} height={rawHeight} rx={6} ry={6} fill={fill} />
              </Svg>
              <PrimaryText
                size={11}
                weight={isSelected ? 'semibold' : 'regular'}
                color={isSelected ? colors.primaryText : colors.secondaryText}
                style={gs.mt6}>
                {point.shortLabel}
              </PrimaryText>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  barsRow: {alignItems: 'flex-end'},
});

export const MonthlyTrendChart = memo(MonthlyTrendChartComponent);
