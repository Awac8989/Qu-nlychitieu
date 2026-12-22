import {useCallback, useEffect, useMemo, useRef} from 'react';
import {useTranslation} from 'react-i18next';
import {displayAccountName} from '../../i18n/displayNames';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {fetchBalanceSummary, selectBalanceStatus, selectWalletSnapshots} from '../../store/slices/balanceSlice';
import {selectUserId} from '../../store/slices/userIdSlice';
import type {WalletOption} from '../molecules/WalletSelector';

export interface UseWalletsResult {
  wallets: WalletOption[];
  cashWallet?: WalletOption;
  bankWallet?: WalletOption;
  defaultWalletId?: string;
  resolveName: (accountId?: string | null) => string;
}

export const useWallets = (): UseWalletsResult => {
  const dispatch = useAppDispatch();
  const {t} = useTranslation();
  const userId = useAppSelector(selectUserId);
  const snapshots = useAppSelector(selectWalletSnapshots);
  const status = useAppSelector(selectBalanceStatus);
  const requestedForUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) {
      requestedForUserRef.current = null;
      return;
    }
    if (snapshots.length === 0 && status === 'idle' && requestedForUserRef.current !== userId) {
      requestedForUserRef.current = userId;
      void dispatch(fetchBalanceSummary());
    }
  }, [dispatch, snapshots.length, status, userId]);

  const wallets = useMemo<WalletOption[]>(
    () =>
      snapshots.map(snapshot => ({
        id: snapshot.accountId,
        type: snapshot.type,
        name: snapshot.name,
      })),
    [snapshots],
  );

  const cashWallet = useMemo(() => wallets.find(wallet => wallet.type === 'cash') ?? wallets[0], [wallets]);

  const bankWallet = useMemo(() => wallets.find(wallet => wallet.type === 'bank'), [wallets]);

  const defaultWalletId = cashWallet?.id;

  const resolveName = useCallback(
    (accountId?: string | null): string => {
      if (accountId) {
        const matched = wallets.find(wallet => wallet.id === accountId);
        if (matched) {
          return displayAccountName(matched.name, matched.type, t);
        }
      }
      if (cashWallet) {
        return displayAccountName(cashWallet.name, cashWallet.type, t);
      }
      return t('wallet.cash');
    },
    [cashWallet, t, wallets],
  );

  return {wallets, cashWallet, bankWallet, defaultWalletId, resolveName};
};
