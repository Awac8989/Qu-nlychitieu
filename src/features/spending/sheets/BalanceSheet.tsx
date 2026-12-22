import React, {memo, useCallback, useEffect, useMemo, useState} from 'react';
import {Switch, TouchableOpacity, View} from 'react-native';
import {ScrollView, SheetManager, type SheetProps} from 'react-native-actions-sheet';
import {useTranslation} from 'react-i18next';
import {reconcileWalletBalance, setWalletOpeningBalance} from '../../../data/services/accountService';
import {computeReconciledOpeningBalance} from '../../../domain/balanceMath';
import {formatDate} from '../../../domain/dates';
import type {IsoDay} from '../../../domain/types';
import {balanceIncludeDebtsPreference, balanceReserveRecurringPreference} from '../../../platform/balancePrefs';
import {logRejection} from '../../../platform/errorLog';
import {weekStartPreference} from '../../../platform/weekStart';
import {useAppDispatch, useAppSelector} from '../../../store/hooks';
import {fetchBalanceSummary, selectWalletSnapshots} from '../../../store/slices/balanceSlice';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {Amount} from '../../../ui/atoms/Amount';
import {AmountInput} from '../../../ui/atoms/AmountInput';
import {CustomBottomSheet} from '../../../ui/atoms/CustomBottomSheet';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {SegmentedTabs} from '../../../ui/atoms/SegmentedTabs';
import {gs} from '../../../ui/globalStyles';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {usePreference} from '../../../ui/hooks/usePreference';
import {useReportSaveFailure} from '../../../ui/hooks/useReportFailure';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useWallets} from '../../../ui/hooks/useWallets';
import {WalletSelector} from '../../../ui/molecules/WalletSelector';

type BalanceEditMode = 'reconcile' | 'opening';

const BalanceSheetComponent: React.FC<SheetProps<'balance-sheet'>> = props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const dispatch = useAppDispatch();
  const userId = useAppSelector(selectUserId);
  const snapshots = useAppSelector(selectWalletSnapshots);
  const {wallets, defaultWalletId} = useWallets();
  const weekStart = usePreference(weekStartPreference);
  const includeDebts = usePreference(balanceIncludeDebtsPreference);
  const reserveRecurring = usePreference(balanceReserveRecurringPreference);
  const reportSaveFailure = useReportSaveFailure('settings.saveFailed');

  const initialAccountId = props.payload?.initialAccountId ?? defaultWalletId;
  const [selectedAccountId, setSelectedAccountId] = useState<string | undefined>(initialAccountId);
  const [mode, setMode] = useState<BalanceEditMode>('reconcile');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedAccountId && defaultWalletId) {
      setSelectedAccountId(defaultWalletId);
    }
  }, [defaultWalletId, selectedAccountId]);

  const selectedSnapshot = useMemo(
    () => snapshots.find(s => s.accountId === selectedAccountId) ?? snapshots[0],
    [selectedAccountId, snapshots],
  );

  const initialAmountFor = useCallback((snapshot: typeof selectedSnapshot, nextMode: BalanceEditMode): string => {
    if (!snapshot) {
      return '';
    }
    const raw = nextMode === 'reconcile' ? snapshot.currentBalance : snapshot.openingBalance;
    return raw === 0 ? '' : String(Math.max(0, raw));
  }, []);

  const [amountText, setAmountText] = useState(() => initialAmountFor(selectedSnapshot, 'reconcile'));

  const handleSelectWallet = useCallback(
    (accountId: string) => {
      setSelectedAccountId(accountId);
      const nextSnap = snapshots.find(s => s.accountId === accountId);
      setAmountText(initialAmountFor(nextSnap, mode));
    },
    [initialAmountFor, mode, snapshots],
  );

  const handleModeChange = useCallback(
    (nextMode: BalanceEditMode) => {
      setMode(nextMode);
      setAmountText(initialAmountFor(selectedSnapshot, nextMode));
    },
    [initialAmountFor, selectedSnapshot],
  );

  const refreshSummary = useCallback(
    (nextIncludeDebts = includeDebts, nextReserveRecurring = reserveRecurring) => {
      if (!userId) {
        return;
      }
      const today = formatDate(new Date(), 'YYYY-MM-DD') as IsoDay;
      void dispatch(
        fetchBalanceSummary({
          today,
          weekStart,
          includeDebts: nextIncludeDebts,
          reserveRecurring: nextReserveRecurring,
        }),
      );
    },
    [dispatch, includeDebts, reserveRecurring, userId, weekStart],
  );

  const toggleIncludeDebts = useCallback(() => {
    const next = !includeDebts;
    balanceIncludeDebtsPreference.set(next);
    refreshSummary(next, reserveRecurring);
  }, [includeDebts, refreshSummary, reserveRecurring]);

  const toggleReserveRecurring = useCallback(() => {
    const next = !reserveRecurring;
    balanceReserveRecurringPreference.set(next);
    refreshSummary(includeDebts, next);
  }, [includeDebts, refreshSummary, reserveRecurring]);

  const parsedAmount = amountText.trim() === '' ? Number.NaN : Number.parseFloat(amountText);
  const isValid = Number.isFinite(parsedAmount) && parsedAmount >= 0 && Boolean(selectedSnapshot) && Boolean(userId);

  const formatSigned = useCallback(
    (value: number): string => {
      if (value > 0) {
        return `+${formatAmount(value)}`;
      }
      if (value < 0) {
        return `-${formatAmount(Math.abs(value))}`;
      }
      return formatAmount(0);
    },
    [formatAmount],
  );

  const reconcilePreviewText = useMemo(() => {
    if (mode !== 'reconcile' || !isValid || !selectedSnapshot) {
      return '';
    }
    const nextOpening = computeReconciledOpeningBalance(parsedAmount, selectedSnapshot.allTimeNetFlow);
    const delta = nextOpening - selectedSnapshot.openingBalance;
    return t('balance.reconcilePreview', {
      delta: formatSigned(delta),
      target: formatAmount(parsedAmount),
    });
  }, [formatAmount, formatSigned, isValid, mode, parsedAmount, selectedSnapshot, t]);

  const handleClose = useCallback(() => {
    void SheetManager.hide(props.sheetId);
  }, [props.sheetId]);

  const handleSave = useCallback(async () => {
    if (!isValid || !selectedSnapshot || !userId || saving) {
      return;
    }
    setSaving(true);
    try {
      const today = formatDate(new Date(), 'YYYY-MM-DD') as IsoDay;
      if (mode === 'reconcile') {
        await reconcileWalletBalance(userId, selectedSnapshot.accountId, parsedAmount, today, includeDebts);
      } else {
        await setWalletOpeningBalance(userId, selectedSnapshot.accountId, parsedAmount, today);
      }
      refreshSummary();
      void SheetManager.hide(props.sheetId);
    } catch (error) {
      await reportSaveFailure(error);
    } finally {
      setSaving(false);
    }
  }, [
    includeDebts,
    isValid,
    mode,
    parsedAmount,
    props.sheetId,
    refreshSummary,
    reportSaveFailure,
    saving,
    selectedSnapshot,
    userId,
  ]);

  const modeTabs = useMemo(
    () => [
      {key: 'reconcile' as const, label: t('balance.modeReconcile')},
      {key: 'opening' as const, label: t('balance.modeOpening')},
    ],
    [t],
  );

  const netExpense = selectedSnapshot ? selectedSnapshot.totalExpenses - selectedSnapshot.totalRefunds : 0;
  const netTransfer = selectedSnapshot ? selectedSnapshot.transfersIn - selectedSnapshot.transfersOut : 0;

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: t('balance.sheetTitle'),
        showCloseButton: true,
        onClosePress: handleClose,
      }}
      gestureEnabled>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={[gs.px20, gs.pb20, gs.pt5, gs.gap12]}>
          <WalletSelector
            wallets={wallets}
            selectedId={selectedSnapshot?.accountId}
            onSelect={handleSelectWallet}
            label={t('wallet.sourceLabel')}
          />

          <SegmentedTabs tabs={modeTabs} value={mode} onChange={handleModeChange} colors={colors} />

          {selectedSnapshot ? (
            <View
              testID="balance-breakdown-box"
              style={[gs.p12, gs.rounded12, gs.gap6, {backgroundColor: colors.secondaryAccent}]}>
              <View style={gs.rowBetweenCenter}>
                <PrimaryText size={12} color={colors.secondaryText}>
                  {t('balance.breakdownOpening')}
                </PrimaryText>
                <Amount size={12} color={colors.primaryText}>
                  {formatAmount(selectedSnapshot.openingBalance)}
                </Amount>
              </View>
              <View style={gs.rowBetweenCenter}>
                <PrimaryText size={12} color={colors.secondaryText}>
                  {t('balance.breakdownIncome')}
                </PrimaryText>
                <Amount size={12} color={colors.primaryText}>
                  {`+${formatAmount(selectedSnapshot.totalIncomes)}`}
                </Amount>
              </View>
              <View style={gs.rowBetweenCenter}>
                <PrimaryText size={12} color={colors.secondaryText}>
                  {t('balance.breakdownExpense')}
                </PrimaryText>
                <Amount size={12} color={colors.primaryText}>
                  {`-${formatAmount(Math.max(0, netExpense))}`}
                </Amount>
              </View>
              {includeDebts ? (
                <View style={gs.rowBetweenCenter}>
                  <PrimaryText size={12} color={colors.secondaryText}>
                    {t('balance.breakdownDebt')}
                  </PrimaryText>
                  <Amount size={12} color={colors.primaryText}>
                    {formatSigned(selectedSnapshot.netDebts)}
                  </Amount>
                </View>
              ) : null}
              {selectedSnapshot.transfersIn > 0 || selectedSnapshot.transfersOut > 0 ? (
                <View style={gs.rowBetweenCenter}>
                  <PrimaryText size={12} color={colors.secondaryText}>
                    {t('balance.breakdownTransfer')}
                  </PrimaryText>
                  <Amount size={12} color={colors.primaryText}>
                    {formatSigned(netTransfer)}
                  </Amount>
                </View>
              ) : null}
              <View style={[gs.hairline, gs.my4, {backgroundColor: colors.inputBorder}]} />
              <View style={gs.rowBetweenCenter}>
                <PrimaryText size={13} weight="semibold" color={colors.primaryText}>
                  {t('balance.breakdownCalculated')}
                </PrimaryText>
                <Amount size={13} weight="semibold" color={colors.primaryText}>
                  {formatAmount(selectedSnapshot.currentBalance)}
                </Amount>
              </View>
            </View>
          ) : null}

          <View>
            <PrimaryText size={12} color={colors.secondaryText} style={gs.mb5}>
              {mode === 'reconcile' ? t('balance.actualBalanceLabel') : t('balance.openingBalanceLabel')}
            </PrimaryText>
            <AmountInput
              value={amountText}
              onChangeText={setAmountText}
              accessibilityLabel={
                mode === 'reconcile' ? t('balance.actualBalanceLabel') : t('balance.openingBalanceLabel')
              }
            />
            {reconcilePreviewText ? (
              <View testID="reconcile-preview" style={gs.mt6}>
                <PrimaryText size={12} color={colors.secondaryText}>
                  {reconcilePreviewText}
                </PrimaryText>
              </View>
            ) : null}
          </View>

          <TouchableOpacity
            testID="toggle-include-debts"
            onPress={toggleIncludeDebts}
            activeOpacity={0.7}
            accessibilityRole="switch"
            accessibilityState={{checked: includeDebts}}
            accessibilityLabel={t('balance.includeDebtsLabel')}
            style={[gs.rowBetweenCenter, gs.minTouch]}>
            <PrimaryText size={13} weight="medium" style={[gs.flex1, gs.mr10]}>
              {t('balance.includeDebtsLabel')}
            </PrimaryText>
            <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Switch value={includeDebts} trackColor={{false: colors.secondaryAccent, true: colors.accentGreen}} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            testID="toggle-reserve-recurring"
            onPress={toggleReserveRecurring}
            activeOpacity={0.7}
            accessibilityRole="switch"
            accessibilityState={{checked: reserveRecurring}}
            accessibilityLabel={t('balance.reserveRecurringLabel')}
            style={[gs.rowBetweenCenter, gs.minTouch]}>
            <PrimaryText size={13} weight="medium" style={[gs.flex1, gs.mr10]}>
              {t('balance.reserveRecurringLabel')}
            </PrimaryText>
            <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Switch value={reserveRecurring} trackColor={{false: colors.secondaryAccent, true: colors.accentGreen}} />
            </View>
          </TouchableOpacity>

          <View style={gs.mt6}>
            <PrimaryButton
              onPress={() => logRejection(handleSave())}
              colors={colors}
              buttonTitle={t('balance.save')}
              disabled={!isValid || saving}
            />
          </View>
        </View>
      </ScrollView>
    </CustomBottomSheet>
  );
};

export const BalanceSheet = memo(BalanceSheetComponent);
