import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {renderInApp} from '../../../../harness/render';
import {MonthlyTrendChart} from '../../../../../src/features/reports/components/MonthlyTrendChart';

describe('MonthlyTrendChart', () => {
  it('renders 6 Vietnamese month labels and calls onSelectMonth when a bar is pressed', async () => {
    const onSelectMonth = jest.fn();
    const series = [
      {yearMonth: '2026-07', shortLabel: 'T7', spent: 100000, received: 0},
      {yearMonth: '2026-08', shortLabel: 'T8', spent: 200000, received: 0},
      {yearMonth: '2026-09', shortLabel: 'T9', spent: 150000, received: 0},
      {yearMonth: '2026-10', shortLabel: 'T10', spent: 300000, received: 0},
      {yearMonth: '2026-11', shortLabel: 'T11', spent: 400000, received: 0},
      {yearMonth: '2026-12', shortLabel: 'T12', spent: 500000, received: 0},
    ];

    await renderInApp(
      <MonthlyTrendChart
        series={series}
        delta={{diff: 100000, percent: 25, direction: 'up'}}
        selectedYearMonth="2026-12"
        onSelectMonth={onSelectMonth}
      />,
    );

    expect(screen.getByText('T7')).toBeOnTheScreen();
    expect(screen.getByText('T12')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('T10'));
    expect(onSelectMonth).toHaveBeenCalledWith(9, 2026);
  });

  it('renders down, same, and noBaseline deltas as well as zero-spend unselected bars', async () => {
    const onSelectMonth = jest.fn();
    const series = [
      {yearMonth: '2026-07', shortLabel: 'T7', spent: 0, received: 0},
      {yearMonth: '2026-08', shortLabel: 'T8', spent: 200000, received: 0},
      {yearMonth: '2026-09', shortLabel: 'T9', spent: 0, received: 0},
      {yearMonth: '2026-10', shortLabel: 'T10', spent: 300000, received: 0},
      {yearMonth: '2026-11', shortLabel: 'T11', spent: 400000, received: 0},
      {yearMonth: '2026-12', shortLabel: 'T12', spent: 300000, received: 0},
    ];

    const down = await renderInApp(
      <MonthlyTrendChart
        series={series}
        delta={{diff: -100000, percent: 25, direction: 'down'}}
        selectedYearMonth="2026-12"
        onSelectMonth={onSelectMonth}
      />,
    );
    expect(screen.getByText('trends.comparedDown')).toBeOnTheScreen();
    await down.unmount();

    const same = await renderInApp(
      <MonthlyTrendChart
        series={series}
        delta={{diff: 0, percent: 0, direction: 'same'}}
        selectedYearMonth="2026-12"
        onSelectMonth={onSelectMonth}
      />,
    );
    expect(screen.getByText('trends.comparedSame')).toBeOnTheScreen();
    await same.unmount();

    await renderInApp(
      <MonthlyTrendChart
        series={series}
        delta={{diff: 0, percent: 0, direction: 'noBaseline'}}
        selectedYearMonth="2026-12"
        onSelectMonth={onSelectMonth}
      />,
    );
    expect(screen.getByText('trends.noBaseline')).toBeOnTheScreen();
  });
});
