import {buildSixMonthSeries, computeMonthDelta, sixMonthWindow} from '../../../src/domain/trendMath';

describe('trendMath', () => {
  it('computes month-over-month delta directions accurately', () => {
    expect(computeMonthDelta(1200000, 1000000)).toEqual({diff: 200000, percent: 20, direction: 'up'});
    expect(computeMonthDelta(750000, 1000000)).toEqual({diff: 250000, percent: 25, direction: 'down'});
    expect(computeMonthDelta(500000, 500000)).toEqual({diff: 0, percent: 0, direction: 'same'});
    expect(computeMonthDelta(500000, 0)).toEqual({diff: 500000, percent: 0, direction: 'noBaseline'});
  });

  it('builds a 6-month window crossing year boundary', () => {
    expect(sixMonthWindow('2026-02')).toEqual(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02']);
  });

  it('builds Vietnamese short labels and zeroes missing months', () => {
    const series = buildSixMonthSeries('2026-02', {
      '2025-12': {spent: 3000000, received: 10000000},
      '2026-02': {spent: 1500000, received: 0},
    });
    expect(series.map(p => p.shortLabel)).toEqual(['T9', 'T10', 'T11', 'T12', 'T1', 'T2']);
    expect(series[3]?.spent).toBe(3000000);
    expect(series[4]?.spent).toBe(0);
    expect(series[5]?.spent).toBe(1500000);
  });
});
