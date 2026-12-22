import React, {memo} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {AccountType} from '../../domain/types';
import {displayAccountName} from '../../i18n/displayNames';
import {Icon} from '../atoms/Icons';
import {PrimaryText} from '../atoms/PrimaryText';
import {gs} from '../globalStyles';
import {useThemeColors} from '../hooks/useThemeColors';

export interface WalletOption {
  id: string;
  type: AccountType;
  name: string;
}

export interface WalletSelectorProps {
  wallets: ReadonlyArray<WalletOption>;
  selectedId: string | undefined;
  onSelect: (accountId: string) => void;
  label?: string;
  compact?: boolean;
}

const walletIconName = (type: AccountType): 'wallet' | 'landmark' => (type === 'bank' ? 'landmark' : 'wallet');

const WalletSelectorComponent: React.FC<WalletSelectorProps> = ({
  wallets,
  selectedId,
  onSelect,
  label,
  compact = false,
}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();

  if (wallets.length === 0) {
    return null;
  }

  return (
    <View style={compact ? gs.gap4 : gs.gap6}>
      {label ? (
        <PrimaryText size={13} weight="medium" color={colors.secondaryText}>
          {label}
        </PrimaryText>
      ) : null}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label ?? t('wallet.sourceLabel')}
        style={[gs.row, gs.gap8]}>
        {wallets.map(wallet => {
          const selected = wallet.id === selectedId;
          const displayName = displayAccountName(wallet.name, wallet.type, t);
          const textColor = selected ? colors.buttonText : colors.primaryText;

          return (
            <Pressable
              key={wallet.id}
              testID={`wallet-option-${wallet.type}`}
              onPress={() => onSelect(wallet.id)}
              accessibilityRole="radio"
              accessibilityState={{checked: selected, selected}}
              accessibilityLabel={displayName}
              accessibilityHint={t('wallet.switchHint')}
              style={[
                gs.flex1,
                gs.rowCenter,
                gs.justifyCenter,
                gs.gap6,
                gs.rounded12,
                styles.pill,
                compact ? styles.pillCompact : styles.pillRegular,
                {
                  backgroundColor: selected ? colors.primaryText : colors.containerColor,
                  borderColor: selected ? colors.primaryText : colors.inputBorder,
                },
              ]}>
              <Icon name={walletIconName(wallet.type)} size={compact ? 15 : 16} color={textColor} />
              <PrimaryText
                size={compact ? 12 : 13}
                weight={selected ? 'semibold' : 'medium'}
                color={textColor}
                numberOfLines={1}>
                {displayName}
              </PrimaryText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

export const WalletSelector = memo(WalletSelectorComponent);

const styles = StyleSheet.create({
  pill: {
    minHeight: 44,
    borderWidth: 1,
  },
  pillRegular: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  pillCompact: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
});
