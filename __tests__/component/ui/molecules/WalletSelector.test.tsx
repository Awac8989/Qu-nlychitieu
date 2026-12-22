import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {WalletSelector, type WalletOption} from '../../../../src/ui/molecules/WalletSelector';
import {renderInApp} from '../../../harness/render';

const WALLETS: WalletOption[] = [
  {id: 'acct_cash', type: 'cash', name: 'Cash'},
  {id: 'acct_bank', type: 'bank', name: 'Bank'},
];

describe('WalletSelector', () => {
  it('renders localized Cash and Bank pills and calls onSelect on press', async () => {
    const onSelect = jest.fn();
    await renderInApp(
      <WalletSelector wallets={WALLETS} selectedId="acct_cash" onSelect={onSelect} label="Nguồn tiền" />,
    );

    expect(screen.getByText('Nguồn tiền')).toBeTruthy();
    expect(screen.getByText('Tiền mặt')).toBeTruthy();
    expect(screen.getByText('Tài khoản')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('wallet-option-bank'));
    expect(onSelect).toHaveBeenCalledWith('acct_bank');
  });

  it('returns null when wallets array is empty', async () => {
    const onSelect = jest.fn();
    await renderInApp(<WalletSelector wallets={[]} selectedId={undefined} onSelect={onSelect} />);
    expect(screen.queryByTestId('wallet-option-cash')).toBeNull();
  });
});
