import React, {memo, useCallback, useEffect, useMemo, useState} from 'react';
import {Pressable, StyleSheet, TextInput, View} from 'react-native';
import {ScrollView, SheetManager, type SheetProps} from 'react-native-actions-sheet';
import {useTranslation} from 'react-i18next';
import {
  createTransfer,
  deleteTransfer,
  listRecentTransfers,
  type TransferData,
} from '../../../data/services/transferService';
import {formatDate} from '../../../domain/dates';
import type {IsoDay} from '../../../domain/types';
import {displayAccountName} from '../../../i18n/displayNames';
import {formatDisplayDate} from '../../../platform/dateFormat';
import {appendErrorLog, logRejection} from '../../../platform/errorLog';
import {useAppDispatch, useAppSelector} from '../../../store/hooks';
import {fetchBalanceSummary, selectWalletSnapshots} from '../../../store/slices/balanceSlice';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {Amount} from '../../../ui/atoms/Amount';
import {AmountInput} from '../../../ui/atoms/AmountInput';
import {CustomBottomSheet} from '../../../ui/atoms/CustomBottomSheet';
import {Icon} from '../../../ui/atoms/Icons';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {useDialog} from '../../../ui/context/DialogContext';
import {gs, hitSlop} from '../../../ui/globalStyles';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useReportSaveFailure} from '../../../ui/hooks/useReportFailure';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useWallets} from '../../../ui/hooks/useWallets';

type TransferDirection = 'bank_to_cash' | 'cash_to_bank';

const RECENT_LIMIT = 5;

const TransferSheetComponent: React.FC<SheetProps<'transfer-sheet'>> = props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const dispatch = useAppDispatch();
  const userId = useAppSelector(selectUserId);
  const snapshots = useAppSelector(selectWalletSnapshots);
  const {cashWallet, bankWallet, resolveName} = useWallets();
  const {showDialog} = useDialog();
  const reportSaveFailure = useReportSaveFailure('settings.saveFailed');

  const [direction, setDirection] = useState<TransferDirection>(props.payload?.initialDirection ?? 'bank_to_cash');
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [recentTransfers, setRecentTransfers] = useState<TransferData[]>([]);

  const loadRecent = useCallback(async () => {
    if (!userId) {
      return;
    }
    try {
      const items = await listRecentTransfers(userId, RECENT_LIMIT);
      setRecentTransfers(items);
    } catch (error) {
      appendErrorLog(error, false);
    }
  }, [userId]);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  const cashSnapshot = useMemo(() => snapshots.find(s => s.type === 'cash'), [snapshots]);
  const bankSnapshot = useMemo(() => snapshots.find(s => s.type === 'bank'), [snapshots]);

  const fromAccountId = direction === 'bank_to_cash' ? bankWallet?.id : cashWallet?.id;
  const toAccountId = direction === 'bank_to_cash' ? cashWallet?.id : bankWallet?.id;

  const parsedAmount = amountText.trim() === '' ? Number.NaN : Number.parseFloat(amountText);
  const isValid =
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    Boolean(userId) &&
    Boolean(fromAccountId) &&
    Boolean(toAccountId) &&
    fromAccountId !== toAccountId;

  const handleClose = useCallback(() => {
    void SheetManager.hide(props.sheetId);
  }, [props.sheetId]);

  const handleSave = useCallback(async () => {
    if (!isValid || !userId || !fromAccountId || !toAccountId || saving) {
      return;
    }
    setSaving(true);
    try {
      const today = formatDate(new Date(), 'YYYY-MM-DD') as IsoDay;
      await createTransfer(userId, {
        fromAccountId,
        toAccountId,
        amount: parsedAmount,
        date: today,
        note,
      });
      void dispatch(fetchBalanceSummary());
      void SheetManager.hide(props.sheetId);
    } catch (error) {
      await reportSaveFailure(error);
    } finally {
      setSaving(false);
    }
  }, [
    dispatch,
    fromAccountId,
    isValid,
    note,
    parsedAmount,
    props.sheetId,
    reportSaveFailure,
    saving,
    toAccountId,
    userId,
  ]);

  const handleDelete = useCallback(
    async (transferId: string) => {
      if (!userId) {
        return;
      }
      const confirmed = await showDialog({
        type: 'warning',
        message: t('transfer.deleteConfirm'),
      });
      if (!confirmed) {
        return;
      }
      try {
        await deleteTransfer(userId, transferId);
        void dispatch(fetchBalanceSummary());
        await loadRecent();
      } catch (error) {
        await reportSaveFailure(error);
      }
    },
    [dispatch, loadRecent, reportSaveFailure, showDialog, t, userId],
  );

  const cashLabel = cashSnapshot ? displayAccountName(cashSnapshot.name, cashSnapshot.type, t) : t('wallet.cash');
  const bankLabel = bankSnapshot ? displayAccountName(bankSnapshot.name, bankSnapshot.type, t) : t('wallet.bank');

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: t('transfer.sheetTitle'),
        showCloseButton: true,
        onClosePress: handleClose,
      }}
      gestureEnabled>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={[gs.px20, gs.pb20, gs.pt5, gs.gap12]}>
          {/* Direction toggle */}
          <View style={[gs.row, gs.gap8]} accessibilityRole="radiogroup">
            {(
              [
                {
                  key: 'bank_to_cash' as const,
                  title: t('transfer.withdraw'),
                  sub: t('transfer.withdrawSub'),
                },
                {
                  key: 'cash_to_bank' as const,
                  title: t('transfer.deposit'),
                  sub: t('transfer.depositSub'),
                },
              ] as const
            ).map(option => {
              const selected = direction === option.key;
              return (
                <Pressable
                  key={option.key}
                  testID={`transfer-dir-${option.key}`}
                  onPress={() => setDirection(option.key)}
                  accessibilityRole="radio"
                  accessibilityState={{checked: selected, selected}}
                  accessibilityLabel={`${option.title}, ${option.sub}`}
                  style={[
                    gs.flex1,
                    gs.rounded12,
                    gs.p10,
                    styles.dirCard,
                    {
                      backgroundColor: selected ? colors.primaryText : colors.containerColor,
                      borderColor: selected ? colors.primaryText : colors.inputBorder,
                    },
                  ]}>
                  <PrimaryText
                    size={13}
                    weight="semibold"
                    color={selected ? colors.buttonText : colors.primaryText}
                    numberOfLines={1}>
                    {option.title}
                  </PrimaryText>
                  <PrimaryText
                    size={11}
                    color={selected ? colors.buttonText : colors.secondaryText}
                    numberOfLines={1}
                    style={gs.mt2}>
                    {option.sub}
                  </PrimaryText>
                </Pressable>
              );
            })}
          </View>

          {/* Current wallet balances */}
          <View style={[gs.row, gs.gap8]}>
            <View style={[gs.flex1, gs.p10, gs.rounded10, {backgroundColor: colors.secondaryAccent}]}>
              <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1}>
                {bankLabel}
              </PrimaryText>
              <Amount size={13} weight="semibold" color={colors.primaryText} style={gs.mt2}>
                {formatAmount(bankSnapshot?.currentBalance ?? 0)}
              </Amount>
            </View>
            <View style={[gs.flex1, gs.p10, gs.rounded10, {backgroundColor: colors.secondaryAccent}]}>
              <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1}>
                {cashLabel}
              </PrimaryText>
              <Amount size={13} weight="semibold" color={colors.primaryText} style={gs.mt2}>
                {formatAmount(cashSnapshot?.currentBalance ?? 0)}
              </Amount>
            </View>
          </View>

          {/* Amount */}
          <View>
            <PrimaryText size={12} color={colors.secondaryText} style={gs.mb5}>
              {t('transfer.amountLabel')}
            </PrimaryText>
            <AmountInput
              value={amountText}
              onChangeText={setAmountText}
              accessibilityLabel={t('transfer.amountLabel')}
            />
          </View>

          {/* Optional note */}
          <View>
            <PrimaryText size={12} color={colors.secondaryText} style={gs.mb5}>
              {t('transfer.noteLabel')}
            </PrimaryText>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t('transfer.notePlaceholder')}
              placeholderTextColor={colors.secondaryText}
              maxLength={60}
              accessibilityLabel={t('transfer.noteLabel')}
              style={[
                gs.minH48,
                gs.px14,
                gs.rounded12,
                gs.border1,
                gs.fontRegular,
                {
                  backgroundColor: colors.secondaryAccent,
                  borderColor: colors.inputBorder,
                  color: colors.primaryText,
                },
              ]}
            />
          </View>

          <PrimaryText size={11} color={colors.secondaryText}>
            {t('transfer.noTotalChangeHint')}
          </PrimaryText>

          <PrimaryButton
            onPress={() => logRejection(handleSave())}
            colors={colors}
            buttonTitle={t('transfer.save')}
            disabled={!isValid || saving}
          />

          {/* Recent transfers */}
          <View style={gs.mt6}>
            <PrimaryText size={12} weight="semibold" color={colors.secondaryText} style={gs.mb8}>
              {t('transfer.recentTitle')}
            </PrimaryText>
            {recentTransfers.length === 0 ? (
              <PrimaryText size={12} color={colors.secondaryText}>
                {t('transfer.emptyRecent')}
              </PrimaryText>
            ) : (
              <View style={gs.gap6}>
                {recentTransfers.map(item => (
                  <View
                    key={item.id}
                    testID={`transfer-row-${item.id}`}
                    style={[
                      gs.rowBetweenCenter,
                      gs.px12,
                      gs.py10,
                      gs.rounded10,
                      {backgroundColor: colors.secondaryAccent},
                    ]}>
                    <View style={[gs.flex1, gs.mr8]}>
                      <PrimaryText size={12} weight="medium" color={colors.primaryText} numberOfLines={1}>
                        {`${resolveName(item.fromAccountId)} → ${resolveName(item.toAccountId)}`}
                      </PrimaryText>
                      <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1} style={gs.mt2}>
                        {formatDisplayDate(item.date, 'dayMonth')}
                        {item.note ? ` · ${item.note}` : ''}
                      </PrimaryText>
                    </View>
                    <View style={[gs.rowCenter, gs.gap10]}>
                      <Amount size={13} weight="semibold" color={colors.primaryText}>
                        {formatAmount(item.amount)}
                      </Amount>
                      <Pressable
                        testID={`delete-transfer-${item.id}`}
                        onPress={() => logRejection(handleDelete(item.id))}
                        hitSlop={hitSlop}
                        accessibilityRole="button"
                        accessibilityLabel={t('common.delete')}
                        style={styles.deleteBtn}>
                        <Icon name="trash-2" size={16} color={colors.secondaryText} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </CustomBottomSheet>
  );
};

export const TransferSheet = memo(TransferSheetComponent);

const styles = StyleSheet.create({
  dirCard: {
    minHeight: 54,
    borderWidth: 1,
    justifyContent: 'center',
  },
  deleteBtn: {
    minWidth: 28,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
