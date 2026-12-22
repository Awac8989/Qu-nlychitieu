import {balanceReducer, resetBalance} from '../../../../src/store/slices/balanceSlice';

describe('balanceSlice', () => {
  it('resets state back to idle and clears summary', () => {
    const dirty = {
      summary: null,
      status: 'error' as const,
      requestId: 3,
      activeThunkId: 'req-1',
    };
    expect(balanceReducer(dirty, resetBalance())).toEqual({
      summary: null,
      status: 'idle',
      requestId: 0,
      activeThunkId: null,
    });
  });
});
