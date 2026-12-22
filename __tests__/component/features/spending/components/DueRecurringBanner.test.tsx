import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import '../../../../../src/i18n';
import {renderInApp} from '../../../../harness/render';
import {DueRecurringBanner} from '../../../../../src/features/spending/components/DueRecurringBanner';
import type {IsoDay} from '../../../../../src/domain/types';

describe('DueRecurringBanner', () => {
  it('renders due rules and invokes confirm and skip callbacks', async () => {
    const onConfirm = jest.fn();
    const onSkip = jest.fn();
    const rule = {
      id: 'r1',
      userId: 'u1',
      kind: 'expense' as const,
      title: 'Tiền internet',
      amount: 250000,
      categoryId: 'c1',
      accountId: null,
      frequency: 'monthly' as const,
      dayOfPeriod: 15,
      nextDueDate: '2026-12-15' as IsoDay,
      isActive: true,
    };

    await renderInApp(<DueRecurringBanner dueRules={[rule]} onConfirm={onConfirm} onSkip={onSkip} />);
    expect(screen.getByText('Tiền internet')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Ghi ngay'));
    expect(onConfirm).toHaveBeenCalledWith(rule);

    await fireEvent.press(screen.getByText('Bỏ qua'));
    expect(onSkip).toHaveBeenCalledWith(rule);
  });
});
