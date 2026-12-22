import React, {memo, useCallback, useState} from 'react';
import {Keyboard, ScrollView, StyleSheet, TextInput, TouchableOpacity, View} from 'react-native';
import {SheetManager, type SheetProps} from 'react-native-actions-sheet';
import {useTranslation} from 'react-i18next';
import {CustomBottomSheet} from '../../../ui/atoms/CustomBottomSheet';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {Amount} from '../../../ui/atoms/Amount';
import {Icon} from '../../../ui/atoms/Icons';
import {useThemeColors, type ThemeColors} from '../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useDialog} from '../../../ui/context/DialogContext';
import {displayCategoryName} from '../../../i18n/displayNames';
import {formatDate} from '../../../domain/dates';
import type {VoiceEntryKind} from '../../../domain/voice/parseVoiceEntries';
import {logRejection} from '../../../platform/errorLog';
import {gs, hitSlop} from '../../../ui/globalStyles';
import {useVoiceQuickBatch, type VoiceBatchItem} from '../hooks/useVoiceQuickBatch';

const isDebtKind = (kind: VoiceEntryKind): boolean =>
  kind === 'debt_lend' || kind === 'debt_borrow' || kind === 'debt_collect' || kind === 'debt_repay';

const isReminderDebtKind = (kind: VoiceEntryKind): boolean => kind === 'debt_lend' || kind === 'debt_borrow';

const kindBadgeColor = (kind: VoiceEntryKind, colors: ThemeColors): string => {
  switch (kind) {
    case 'expense':
      return colors.accentOrange;
    case 'income':
      return colors.accentGreen;
    case 'debt_lend':
      return colors.accentBlue;
    case 'debt_borrow':
      return colors.accentRed;
    case 'debt_collect':
      return colors.accentGreen;
    case 'debt_repay':
      return colors.accentOrange;
    case 'balance_set':
      return colors.primaryText;
    case 'transfer':
      return colors.accentBlue;
  }
};

const amountColorForItem = (item: VoiceBatchItem, colors: ThemeColors): string => {
  if (!item.amount) {
    return colors.accentRed;
  }
  switch (item.kind) {
    case 'income':
    case 'debt_collect':
      return colors.accentGreen;
    case 'debt_borrow':
      return colors.accentRed;
    case 'debt_lend':
      return colors.accentBlue;
    case 'balance_set':
    case 'transfer':
      return colors.primaryText;
    default:
      return colors.primaryText;
  }
};

const VoiceQuickSheetComponent: React.FC<SheetProps<'voice-quick-sheet'>> = props => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  const {showAlert} = useDialog();
  const [editingPersonKey, setEditingPersonKey] = useState<string | null>(null);

  const handleSaved = useCallback(
    (_count: number, warningMessage?: string) => {
      void SheetManager.hide(props.sheetId);
      if (warningMessage) {
        logRejection(showAlert({type: 'warning', message: warningMessage}));
      }
    },
    [props.sheetId, showAlert],
  );

  const batch = useVoiceQuickBatch(handleSaved);
  const canParse = batch.transcript.trim().length > 0;

  const handleToggleListening = useCallback(() => {
    Keyboard.dismiss();
    logRejection(batch.toggleListening());
  }, [batch]);

  const handleParse = useCallback(() => {
    Keyboard.dismiss();
    logRejection(batch.parseTranscript(batch.transcript));
  }, [batch]);

  const handleSaveAll = useCallback(() => {
    Keyboard.dismiss();
    logRejection(batch.saveAll());
  }, [batch]);

  const kindLabelOf = (kind: VoiceEntryKind): string => {
    switch (kind) {
      case 'expense':
        return t('voice.kindExpense');
      case 'income':
        return t('voice.kindIncome');
      case 'debt_lend':
        return t('voice.kindDebtLend');
      case 'debt_borrow':
        return t('voice.kindDebtBorrow');
      case 'debt_collect':
        return t('voice.kindDebtCollect');
      case 'debt_repay':
        return t('voice.kindDebtRepay');
      case 'balance_set':
        return t('voice.kindBalanceSet');
      case 'transfer':
        return t('voice.kindTransfer');
    }
  };

  const reminderLabelOf = (item: VoiceBatchItem): string => {
    if (!item.reminderEnabled) {
      return t('voice.reminderAdd');
    }
    switch (item.reminderPreset) {
      case 'tomorrow':
        return t('voice.reminderAt', {when: t('voice.reminderPresetTomorrow')});
      case '3days':
        return t('voice.reminderAt', {when: t('voice.reminderPreset3Days')});
      case '7days':
        return t('voice.reminderAt', {when: t('voice.reminderPreset7Days')});
      case 'monthEnd':
        return t('voice.reminderAt', {when: t('voice.reminderPresetMonthEnd')});
      case 'custom':
        return item.reminderAtMillis
          ? t('voice.reminderAt', {when: formatDate(item.reminderAtMillis, 'DD/MM · HH:mm')})
          : t('voice.reminderAdd');
      default:
        return t('voice.reminderAdd');
    }
  };

  const statusColor =
    batch.statusKind === 'error'
      ? colors.accentRed
      : batch.statusKind === 'warning'
        ? colors.accentOrange
        : colors.secondaryText;

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: t('voice.quickTitle'),
        showCloseButton: true,
        onClosePress: () => {
          void SheetManager.hide(props.sheetId);
        },
      }}
      gestureEnabled>
      <View style={[gs.px20, gs.pb20, gs.pt5]}>
        <PrimaryText size={12} color={colors.secondaryText} style={gs.mb10}>
          {t('voice.quickSubtitle')}
        </PrimaryText>

        <View style={[gs.rowCenter, gs.gap8, gs.mb10]}>
          <TouchableOpacity
            onPress={handleToggleListening}
            accessibilityRole="button"
            accessibilityLabel={batch.isListening ? t('voice.micStop') : t('voice.micStart')}
            style={[
              styles.micBtn,
              gs.center,
              {backgroundColor: batch.isListening ? colors.accentRed : colors.accentGreen},
            ]}>
            <Icon name={batch.isListening ? 'square' : 'mic'} size={20} color={colors.buttonText} />
          </TouchableOpacity>

          <TextInput
            value={batch.transcript}
            onChangeText={batch.setTranscript}
            placeholder={t('voice.batchPlaceholder')}
            placeholderTextColor={colors.secondaryText}
            returnKeyType="done"
            onSubmitEditing={handleParse}
            accessibilityLabel={t('voice.quickTitle')}
            style={[
              styles.input,
              gs.flex1,
              {
                color: colors.primaryText,
                backgroundColor: colors.secondaryAccent,
                borderColor: colors.inputBorder,
              },
            ]}
          />

          <TouchableOpacity
            onPress={handleParse}
            disabled={!canParse}
            accessibilityRole="button"
            accessibilityLabel={t('voice.apply')}
            style={[
              styles.parseBtn,
              gs.center,
              {backgroundColor: canParse ? colors.accentGreen : colors.inputBorder},
              !canParse && styles.disabled,
            ]}>
            <PrimaryText size={12} weight="medium" color={colors.buttonText}>
              {t('voice.apply')}
            </PrimaryText>
          </TouchableOpacity>
        </View>

        {batch.statusMessage ? (
          <PrimaryText size={12} color={statusColor} style={gs.mb10} accessibilityLiveRegion="polite">
            {batch.statusMessage}
          </PrimaryText>
        ) : null}

        {batch.items.length > 0 ? (
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {batch.items.map(item => {
              const kindLabel = kindLabelOf(item.kind);
              const debtEntry = isDebtKind(item.kind);
              const reminderCapable = isReminderDebtKind(item.kind);
              const cat = batch.expenseCategories.find(c => c.id === item.categoryId);
              const catLabel = cat ? displayCategoryName(cat.name, t) : t('voice.missingCategory');
              const personText = (item.personName ?? '').trim();
              const hasPerson = personText.length > 0;
              const isEditingPerson = editingPersonKey === item.key || !hasPerson;
              const reminderLabel = reminderLabelOf(item);
              const reminderOnlyLabel = item.reminderOnly ? t('voice.reminderOnlyOn') : t('voice.reminderOnlyOff');
              const walletLabel = item.walletType === 'bank' ? t('wallet.bank') : t('wallet.cash');
              const transferPreview =
                item.transferDirection === 'bank_to_cash'
                  ? t('voice.transferWithdrawPreview')
                  : t('voice.transferDepositPreview');
              const balancePreview = t('voice.balanceSetPreview', {
                wallet: walletLabel,
                amount: item.amount ? formatAmount(item.amount) : '—',
              });

              const walletPill = (
                <TouchableOpacity
                  onPress={() => batch.toggleWallet(item.key)}
                  hitSlop={hitSlop}
                  testID={`voice-wallet-pill-${item.key}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.fieldValue', {field: t('wallet.sourceLabel'), value: walletLabel})}
                  accessibilityHint={t('wallet.switchHint')}
                  style={[
                    styles.catChip,
                    styles.walletChip,
                    gs.rowCenter,
                    gs.gap4,
                    {backgroundColor: colors.primaryBackground, borderColor: colors.inputBorder},
                  ]}>
                  <Icon
                    name={item.walletType === 'bank' ? 'landmark' : 'wallet'}
                    size={12}
                    color={colors.primaryText}
                  />
                  <PrimaryText size={11} weight="medium" color={colors.primaryText}>
                    {walletLabel}
                  </PrimaryText>
                </TouchableOpacity>
              );

              return (
                <View
                  key={item.key}
                  style={[
                    styles.itemCard,
                    gs.mb8,
                    {backgroundColor: colors.secondaryAccent, borderColor: colors.inputBorder},
                  ]}>
                  <View style={[gs.rowBetweenCenter, gs.mb6, gs.gap8]}>
                    <View style={[gs.rowCenter, gs.gap6, gs.flex1]}>
                      <TouchableOpacity
                        onPress={() => batch.cycleKind(item.key)}
                        hitSlop={hitSlop}
                        accessibilityRole="button"
                        accessibilityLabel={t('voice.cycleKindHint', {kind: kindLabel})}
                        style={[styles.kindBadge, {backgroundColor: kindBadgeColor(item.kind, colors)}]}>
                        <PrimaryText size={10} weight="semibold" color={colors.buttonText}>
                          {kindLabel}
                        </PrimaryText>
                      </TouchableOpacity>
                      <PrimaryText size={14} weight="semibold" numberOfLines={1} style={gs.flex1}>
                        {item.title || item.rawSegment}
                      </PrimaryText>
                    </View>
                    <TouchableOpacity
                      onPress={() => batch.removeItem(item.key)}
                      hitSlop={hitSlop}
                      accessibilityRole="button"
                      accessibilityLabel={t('voice.removeEntry')}>
                      <Icon name="x" size={16} color={colors.secondaryText} />
                    </TouchableOpacity>
                  </View>

                  <View style={[gs.rowBetweenCenter, gs.gap8]}>
                    {item.kind === 'expense' ? (
                      <View style={[gs.rowCenter, gs.gap6, gs.flex1, gs.wrap]}>
                        <TouchableOpacity
                          onPress={() => batch.cycleCategory(item.key)}
                          hitSlop={hitSlop}
                          accessibilityRole="button"
                          accessibilityLabel={t('voice.pickCategory')}
                          style={[styles.catChip, {backgroundColor: colors.primaryBackground}]}>
                          <PrimaryText size={12} color={colors.secondaryText}>
                            {catLabel}
                          </PrimaryText>
                        </TouchableOpacity>
                        {walletPill}
                      </View>
                    ) : item.kind === 'income' ? (
                      <View style={[gs.rowCenter, gs.gap6, gs.flex1, gs.wrap]}>
                        <View style={[styles.catChip, {backgroundColor: colors.primaryBackground}]}>
                          <PrimaryText size={12} color={colors.secondaryText}>
                            {t('money.incomeCategory')}
                          </PrimaryText>
                        </View>
                        {walletPill}
                        {item.personName ? (
                          <View
                            style={[
                              styles.catChip,
                              gs.rowCenter,
                              gs.gap4,
                              {backgroundColor: colors.primaryBackground},
                            ]}>
                            <Icon name="user" size={12} color={colors.accentGreen} />
                            <PrimaryText size={12} color={colors.primaryText} numberOfLines={1}>
                              {t('voice.giverLabel', {name: item.personName})}
                            </PrimaryText>
                          </View>
                        ) : null}
                      </View>
                    ) : item.kind === 'balance_set' ? (
                      <View style={[gs.rowCenter, gs.gap6, gs.flex1, gs.wrap]}>
                        {walletPill}
                        <PrimaryText size={12} color={colors.secondaryText} numberOfLines={1} style={gs.flexShrink}>
                          {balancePreview}
                        </PrimaryText>
                      </View>
                    ) : item.kind === 'transfer' ? (
                      <View style={[gs.rowCenter, gs.gap6, gs.flex1, gs.wrap]}>
                        <TouchableOpacity
                          onPress={() => batch.toggleTransferDirection(item.key)}
                          hitSlop={hitSlop}
                          testID={`voice-transfer-direction-${item.key}`}
                          accessibilityRole="button"
                          accessibilityLabel={t('common.fieldValue', {
                            field: t('voice.kindTransfer'),
                            value: transferPreview,
                          })}
                          accessibilityHint={t('wallet.switchHint')}
                          style={[
                            styles.catChip,
                            styles.walletChip,
                            gs.rowCenter,
                            gs.gap4,
                            {backgroundColor: colors.primaryBackground, borderColor: colors.inputBorder},
                          ]}>
                          <Icon name="repeat" size={12} color={colors.primaryText} />
                          <PrimaryText size={11} weight="medium" color={colors.primaryText}>
                            {transferPreview}
                          </PrimaryText>
                        </TouchableOpacity>
                      </View>
                    ) : isEditingPerson ? (
                      <View style={[gs.rowCenter, gs.gap6, gs.flex1]}>
                        <Icon
                          name={item.matchedDebtorId ? 'user-check' : 'user-plus'}
                          size={14}
                          color={
                            item.matchedDebtorId
                              ? colors.accentGreen
                              : hasPerson
                                ? colors.accentBlue
                                : colors.accentOrange
                          }
                        />
                        <TextInput
                          value={item.personName ?? ''}
                          onChangeText={text => batch.setPersonName(item.key, text)}
                          placeholder={hasPerson ? t('voice.personPlaceholder') : t('voice.missingPerson')}
                          placeholderTextColor={hasPerson ? colors.secondaryText : colors.accentOrange}
                          returnKeyType="done"
                          onSubmitEditing={() => setEditingPersonKey(prev => (prev === item.key ? null : prev))}
                          onBlur={() => setEditingPersonKey(prev => (prev === item.key ? null : prev))}
                          accessibilityLabel={t('voice.editPerson')}
                          style={[
                            styles.personInput,
                            gs.flex1,
                            {
                              color: colors.primaryText,
                              backgroundColor: colors.primaryBackground,
                              borderColor: hasPerson ? colors.inputBorder : colors.accentOrange,
                            },
                          ]}
                        />
                      </View>
                    ) : (
                      <TouchableOpacity
                        onPress={() => setEditingPersonKey(item.key)}
                        accessibilityRole="button"
                        accessibilityLabel={t('common.fieldValue', {
                          field: t('voice.editPerson'),
                          value: item.matchedDebtorTitle ?? personText,
                        })}
                        style={[
                          styles.catChip,
                          gs.rowCenter,
                          gs.gap6,
                          gs.flexShrink,
                          {backgroundColor: colors.primaryBackground},
                        ]}>
                        <Icon
                          name={item.matchedDebtorId ? 'user-check' : 'user-plus'}
                          size={13}
                          color={item.matchedDebtorId ? colors.accentGreen : colors.accentBlue}
                        />
                        <PrimaryText size={12} weight="medium" color={colors.primaryText} numberOfLines={1}>
                          {item.matchedDebtorTitle ?? personText}
                        </PrimaryText>
                        {!item.matchedDebtorId ? (
                          <View style={[styles.newTag, {backgroundColor: colors.accentBlue}]}>
                            <PrimaryText size={10} weight="semibold" color={colors.buttonText}>
                              {t('voice.newPersonTag')}
                            </PrimaryText>
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    )}

                    <Amount size={15} weight="bold" color={amountColorForItem(item, colors)}>
                      {item.amount ? formatAmount(item.amount) : '—'}
                    </Amount>
                  </View>

                  {debtEntry ? (
                    <View style={[gs.rowCenter, gs.gap6, gs.mt8, gs.wrap]}>
                      {walletPill}
                      {reminderCapable ? (
                        <>
                          <TouchableOpacity
                            onPress={() => batch.cycleReminderPreset(item.key)}
                            accessibilityRole="button"
                            accessibilityState={{selected: item.reminderEnabled}}
                            accessibilityLabel={t('common.fieldValue', {
                              field: t('voice.toggleReminder'),
                              value: reminderLabel,
                            })}
                            accessibilityHint={
                              item.reminderPreset === 'custom' || item.reminderPreset === 'monthEnd'
                                ? t('voice.reminderOff')
                                : undefined
                            }
                            style={[
                              styles.catChip,
                              gs.rowCenter,
                              gs.gap4,
                              styles.reminderChip,
                              {
                                backgroundColor: colors.primaryBackground,
                                borderColor: item.reminderEnabled ? colors.accentOrange : colors.inputBorder,
                              },
                            ]}>
                            <Icon
                              name={item.reminderEnabled ? 'bell-ring' : 'bell'}
                              size={12}
                              color={item.reminderEnabled ? colors.accentOrange : colors.secondaryText}
                            />
                            <PrimaryText
                              size={11}
                              weight={item.reminderEnabled ? 'semibold' : 'regular'}
                              color={item.reminderEnabled ? colors.primaryText : colors.secondaryText}>
                              {reminderLabel}
                            </PrimaryText>
                          </TouchableOpacity>

                          {item.reminderEnabled ? (
                            <TouchableOpacity
                              onPress={() => batch.toggleReminderOnly(item.key)}
                              accessibilityRole="switch"
                              accessibilityState={{checked: item.reminderOnly}}
                              accessibilityLabel={t('common.fieldValue', {
                                field: t('voice.toggleReminderOnly'),
                                value: reminderOnlyLabel,
                              })}
                              style={[
                                styles.catChip,
                                gs.rowCenter,
                                gs.gap4,
                                styles.reminderChip,
                                {
                                  backgroundColor: item.reminderOnly ? colors.accentBlue : colors.primaryBackground,
                                  borderColor: item.reminderOnly ? colors.accentBlue : colors.inputBorder,
                                },
                              ]}>
                              <Icon
                                name="clock"
                                size={12}
                                color={item.reminderOnly ? colors.buttonText : colors.secondaryText}
                              />
                              <PrimaryText
                                size={11}
                                weight={item.reminderOnly ? 'semibold' : 'regular'}
                                color={item.reminderOnly ? colors.buttonText : colors.secondaryText}>
                                {reminderOnlyLabel}
                              </PrimaryText>
                            </TouchableOpacity>
                          ) : null}
                        </>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
        ) : null}

        {batch.validCount > 0 ? (
          <View style={gs.mt10}>
            <PrimaryButton
              onPress={handleSaveAll}
              colors={colors}
              buttonTitle={t('voice.saveAll', {count: batch.validCount})}
              disabled={batch.isSaving}
            />
          </View>
        ) : null}
      </View>
    </CustomBottomSheet>
  );
};

const styles = StyleSheet.create({
  micBtn: {width: 44, height: 44, borderRadius: 22},
  input: {minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, fontSize: 13},
  parseBtn: {minHeight: 44, borderRadius: 10, paddingHorizontal: 12},
  disabled: {opacity: 0.6},
  list: {maxHeight: 320},
  itemCard: {borderWidth: 1, borderRadius: 12, padding: 10},
  kindBadge: {borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3},
  catChip: {borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5},
  newTag: {borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1},
  personInput: {minHeight: 34, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12},
  reminderChip: {borderWidth: 1},
  walletChip: {borderWidth: 1},
});

export const VoiceQuickSheet = memo(VoiceQuickSheetComponent);
