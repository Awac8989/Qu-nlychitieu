import React from 'react';
import {ScrollView, StyleSheet, Switch, TextInput, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {Amount} from '../../../../ui/atoms/Amount';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {Icon} from '../../../../ui/atoms/Icons';
import {WalletSelector} from '../../../../ui/molecules/WalletSelector';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {goBack} from '../../../../platform/navigationUtils';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {displayCategoryName} from '../../../../i18n/displayNames';
import {logRejection} from '../../../../platform/errorLog';
import {gs, hitSlop} from '../../../../ui/globalStyles';
import {useRecurring} from '../../hooks/useRecurring';

export const RecurringScreen = () => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  const rec = useRecurring();

  return (
    <PrimaryView colors={colors}>
      <View style={[gs.mt20, gs.mb12]}>
        <AppHeader onPress={goBack} colors={colors} text={t('recurring.title')} />
      </View>

      <PrimaryText size={12} color={colors.secondaryText} style={gs.mb12}>
        {t('recurring.subtitle')}
      </PrimaryText>

      <TouchableOpacity
        onPress={() => rec.setFormOpen(!rec.formOpen)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={t('recurring.addRule')}
        style={[
          gs.rowCenter,
          gs.justifyCenter,
          gs.gap8,
          gs.py10,
          gs.px14,
          gs.rounded12,
          gs.mb12,
          {backgroundColor: colors.accentGreen},
        ]}>
        <Icon name={rec.formOpen ? 'x' : 'plus'} size={18} color={colors.buttonText} />
        <PrimaryText size={14} weight="semibold" color={colors.buttonText}>
          {rec.formOpen ? t('common.cancel') : t('recurring.addRule')}
        </PrimaryText>
      </TouchableOpacity>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={gs.pb80}>
        {rec.formOpen ? (
          <View
            style={[
              gs.rounded12,
              gs.p14,
              gs.mb15,
              styles.cardBorder,
              {backgroundColor: colors.secondaryAccent, borderColor: colors.inputBorder},
            ]}>
            <View style={[gs.row, gs.gap8, gs.mb10]}>
              <TouchableOpacity
                onPress={() => rec.setKind('expense')}
                accessibilityRole="button"
                accessibilityState={{selected: rec.kind === 'expense'}}
                accessibilityLabel={t('voice.kindExpense')}
                style={[
                  gs.flex1,
                  gs.py8,
                  gs.rounded8,
                  gs.center,
                  {backgroundColor: rec.kind === 'expense' ? colors.accentGreen : colors.primaryBackground},
                ]}>
                <PrimaryText
                  size={13}
                  weight="medium"
                  color={rec.kind === 'expense' ? colors.buttonText : colors.primaryText}>
                  {t('voice.kindExpense')}
                </PrimaryText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => rec.setKind('income')}
                accessibilityRole="button"
                accessibilityState={{selected: rec.kind === 'income'}}
                accessibilityLabel={t('voice.kindIncome')}
                style={[
                  gs.flex1,
                  gs.py8,
                  gs.rounded8,
                  gs.center,
                  {backgroundColor: rec.kind === 'income' ? colors.accentGreen : colors.primaryBackground},
                ]}>
                <PrimaryText
                  size={13}
                  weight="medium"
                  color={rec.kind === 'income' ? colors.buttonText : colors.primaryText}>
                  {t('voice.kindIncome')}
                </PrimaryText>
              </TouchableOpacity>
            </View>

            <TextInput
              value={rec.title}
              onChangeText={rec.setTitle}
              placeholder={t('transaction.titlePlaceholder')}
              placeholderTextColor={colors.secondaryText}
              accessibilityLabel={t('transaction.titlePlaceholder')}
              style={[
                styles.input,
                gs.mb8,
                {color: colors.primaryText, backgroundColor: colors.primaryBackground, borderColor: colors.inputBorder},
              ]}
            />

            <TextInput
              value={rec.amountText}
              onChangeText={rec.setAmountText}
              placeholder={t('transaction.amountLabel')}
              placeholderTextColor={colors.secondaryText}
              keyboardType="decimal-pad"
              accessibilityLabel={t('transaction.amountLabel')}
              style={[
                styles.input,
                gs.mb10,
                {color: colors.primaryText, backgroundColor: colors.primaryBackground, borderColor: colors.inputBorder},
              ]}
            />

            <View style={[gs.row, gs.gap8, gs.mb10]}>
              <TouchableOpacity
                onPress={() => rec.setFrequency('monthly')}
                accessibilityRole="button"
                accessibilityState={{selected: rec.frequency === 'monthly'}}
                accessibilityLabel={t('recurring.frequencyMonthly')}
                style={[
                  gs.flex1,
                  gs.py8,
                  gs.rounded8,
                  gs.center,
                  {backgroundColor: rec.frequency === 'monthly' ? colors.accentGreen : colors.primaryBackground},
                ]}>
                <PrimaryText
                  size={12}
                  weight="medium"
                  color={rec.frequency === 'monthly' ? colors.buttonText : colors.primaryText}>
                  {t('recurring.frequencyMonthly')}
                </PrimaryText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => rec.setFrequency('weekly')}
                accessibilityRole="button"
                accessibilityState={{selected: rec.frequency === 'weekly'}}
                accessibilityLabel={t('recurring.frequencyWeekly')}
                style={[
                  gs.flex1,
                  gs.py8,
                  gs.rounded8,
                  gs.center,
                  {backgroundColor: rec.frequency === 'weekly' ? colors.accentGreen : colors.primaryBackground},
                ]}>
                <PrimaryText
                  size={12}
                  weight="medium"
                  color={rec.frequency === 'weekly' ? colors.buttonText : colors.primaryText}>
                  {t('recurring.frequencyWeekly')}
                </PrimaryText>
              </TouchableOpacity>
            </View>

            <TextInput
              value={rec.dayText}
              onChangeText={rec.setDayText}
              placeholder={rec.frequency === 'monthly' ? t('recurring.dayInputMonthly') : t('recurring.dayInputWeekly')}
              placeholderTextColor={colors.secondaryText}
              keyboardType="number-pad"
              accessibilityLabel={
                rec.frequency === 'monthly' ? t('recurring.dayInputMonthly') : t('recurring.dayInputWeekly')
              }
              style={[
                styles.input,
                gs.mb10,
                {color: colors.primaryText, backgroundColor: colors.primaryBackground, borderColor: colors.inputBorder},
              ]}
            />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[gs.gap8, gs.mb12]}>
              {rec.availableCategories.map(cat => {
                const selected = rec.categoryId === cat.id;
                const label = displayCategoryName(cat.name, t);
                return (
                  <TouchableOpacity
                    key={cat.id}
                    onPress={() => rec.setCategoryId(cat.id)}
                    accessibilityRole="button"
                    accessibilityState={{selected}}
                    accessibilityLabel={label}
                    style={[
                      gs.px10,
                      gs.py5,
                      gs.rounded16,
                      {backgroundColor: selected ? colors.accentGreen : colors.primaryBackground},
                    ]}>
                    <PrimaryText size={12} color={selected ? colors.buttonText : colors.primaryText}>
                      {label}
                    </PrimaryText>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {rec.wallets.length > 0 ? (
              <View style={gs.mb12}>
                <WalletSelector
                  wallets={rec.wallets}
                  selectedId={rec.accountId}
                  onSelect={rec.setAccountId}
                  label={t('wallet.sourceLabel')}
                  compact
                />
              </View>
            ) : null}

            <PrimaryButton
              onPress={() => logRejection(rec.addRule())}
              colors={colors}
              buttonTitle={rec.editingRuleId ? t('common.update') : t('common.add')}
              disabled={!rec.canSubmit}
            />
          </View>
        ) : null}

        {rec.rules.length === 0 ? (
          <View style={[gs.center, gs.mt30p]}>
            <View style={[gs.size50, gs.roundedFull, gs.center, {backgroundColor: colors.secondaryAccent}]}>
              <Icon name="repeat" size={22} color={colors.secondaryText} />
            </View>
            <PrimaryText size={13} color={colors.secondaryText} style={gs.mt10}>
              {t('recurring.empty')}
            </PrimaryText>
          </View>
        ) : (
          rec.rules.map(rule => (
            <View
              key={rule.id}
              style={[gs.rounded12, gs.px14, gs.py12, gs.mb10, {backgroundColor: colors.secondaryAccent}]}>
              <View style={[gs.rowBetweenCenter, gs.mb6]}>
                <View style={[gs.rowCenter, gs.gap8, gs.flex1]}>
                  <View
                    style={[
                      styles.badge,
                      {backgroundColor: rule.kind === 'income' ? colors.accentGreen : colors.accentOrange},
                    ]}>
                    <PrimaryText size={10} weight="semibold" color={colors.buttonText}>
                      {rule.kind === 'income' ? t('voice.kindIncome') : t('voice.kindExpense')}
                    </PrimaryText>
                  </View>
                  <PrimaryText size={15} weight="semibold" numberOfLines={1} style={gs.flex1}>
                    {rule.title}
                  </PrimaryText>
                </View>
                <Amount size={15} weight="bold">
                  {formatAmount(rule.amount)}
                </Amount>
              </View>

              <PrimaryText size={12} color={colors.secondaryText} style={gs.mb5}>
                {(rule.frequency === 'monthly'
                  ? t('recurring.dayOfMonth', {day: rule.dayOfPeriod})
                  : t('recurring.dayOfWeek', {day: rule.dayOfPeriod})) + ` · ${rec.resolveWalletName(rule.accountId)}`}
              </PrimaryText>

              <View style={gs.rowBetweenCenter}>
                <PrimaryText size={11} color={colors.secondaryText}>
                  {t('recurring.nextDue', {date: formatDisplayDate(rule.nextDueDate, 'date')})}
                </PrimaryText>
                <View style={[gs.rowCenter, gs.gap10]}>
                  <TouchableOpacity
                    onPress={() => rec.startEdit(rule)}
                    hitSlop={hitSlop}
                    accessibilityRole="button"
                    accessibilityLabel={t('common.edit')}>
                    <Icon name="pencil" size={16} color={colors.secondaryText} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => rec.toggleRule(rule)}
                    accessibilityRole="switch"
                    accessibilityState={{checked: rule.isActive}}
                    accessibilityLabel={rule.isActive ? t('recurring.active') : t('recurring.paused')}>
                    <View
                      pointerEvents="none"
                      importantForAccessibility="no-hide-descendants"
                      accessibilityElementsHidden>
                      <Switch
                        value={rule.isActive}
                        trackColor={{false: colors.primaryBackground, true: colors.accentGreen}}
                      />
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => rec.confirmDelete(rule)}
                    hitSlop={hitSlop}
                    accessibilityRole="button"
                    accessibilityLabel={t('common.delete')}>
                    <Icon name="trash-2" size={18} color={colors.accentRed} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </PrimaryView>
  );
};

const styles = StyleSheet.create({
  cardBorder: {borderWidth: 1},
  input: {minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 14},
  badge: {borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2},
});
