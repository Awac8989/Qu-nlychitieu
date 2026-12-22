import {renderHook, waitFor} from '@testing-library/react-native';
import React from 'react';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import {store} from '../../../../../src/store/store';
import {rootReducer} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import * as periodSummaryService from '../../../../../src/data/services/periodSummaryService';
import {useReportsTrend} from '../../../../../src/features/reports/hooks/useReportsTrend';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const wrapper = ({children}: {children: React.ReactNode}) => <Provider store={store}>{children}</Provider>;

describe('useReportsTrend', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns a 6-month series ending at the requested month', async () => {
    const {result} = await renderHook(() => useReportsTrend('2026-12'), {wrapper});
    expect(result.current.series).toHaveLength(6);
    expect(result.current.series[5]?.yearMonth).toBe('2026-12');
    expect(result.current.delta.direction).toBe('noBaseline');
    expect(result.current.hasAnySpend).toBe(false);
  });

  it('loads 6 monthly summaries when a userId is present and computes month-over-month delta', async () => {
    const localStore = configureStore({reducer: rootReducer});
    localStore.dispatch(
      fetchUserData.fulfilled({userId: 'user-1', userName: 'Tester', userEmail: 't@example.com'}, 'req-1'),
    );

    const spentByMonth: Record<string, number> = {
      '2026-07': 0,
      '2026-08': 100000,
      '2026-09': 150000,
      '2026-10': 200000,
      '2026-11': 400000,
      '2026-12': 500000,
    };
    const spy = jest.spyOn(periodSummaryService, 'getMonthSummary').mockImplementation(async (_uid, ym) => ({
      spent: spentByMonth[ym] ?? 0,
      refunded: 0,
      received: ym === '2026-12' ? 1000000 : 0,
      kept: 0,
      count: 1,
    }));

    const localWrapper = ({children}: {children: React.ReactNode}) => (
      <Provider store={localStore}>{children}</Provider>
    );

    const {result} = await renderHook(() => useReportsTrend('2026-12'), {wrapper: localWrapper});

    await waitFor(() => {
      expect(result.current.hasAnySpend).toBe(true);
    });

    expect(spy).toHaveBeenCalledTimes(6);
    expect(result.current.series.map(p => p.spent)).toEqual([0, 100000, 150000, 200000, 400000, 500000]);
    expect(result.current.series[5]?.received).toBe(1000000);
    expect(result.current.delta).toEqual({diff: 100000, percent: 25, direction: 'up'});
  });
});
