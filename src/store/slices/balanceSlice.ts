import {createAsyncThunk, createSlice} from '@reduxjs/toolkit';
import type {RootState} from '../rootReducer';
import {selectUserId} from './userIdSlice';
import {getBalanceSummary} from '../../data/services/balanceService';
import type {SpendableBreakdown, WalletBalanceSnapshot} from '../../domain/balanceMath';
import {formatDate} from '../../domain/dates';
import type {IsoDay, WeekStartDay} from '../../domain/types';
import {balanceIncludeDebtsPreference, balanceReserveRecurringPreference} from '../../platform/balancePrefs';
import {weekStartPreference} from '../../platform/weekStart';

export type BalanceStatus = 'idle' | 'loading' | 'ready' | 'error';

interface BalanceState {
  summary: SpendableBreakdown | null;
  status: BalanceStatus;
  requestId: number;
  activeThunkId: string | null;
}

export interface FetchBalanceArgs {
  today?: IsoDay;
  weekStart?: WeekStartDay;
  includeDebts?: boolean;
  reserveRecurring?: boolean;
}

const initialState: BalanceState = {
  summary: null,
  status: 'idle',
  requestId: 0,
  activeThunkId: null,
};

export const fetchBalanceSummary = createAsyncThunk<
  SpendableBreakdown | null,
  FetchBalanceArgs | undefined,
  {state: RootState; rejectValue: string}
>('balance/fetchSummary', async (args, {getState, rejectWithValue}) => {
  const userId = selectUserId(getState());
  if (!userId) {
    return null;
  }
  try {
    const today = args?.today ?? (formatDate(new Date()) as IsoDay);
    const weekStart = args?.weekStart ?? weekStartPreference.get();
    const includeDebts = args?.includeDebts ?? balanceIncludeDebtsPreference.get();
    const reserveRecurring = args?.reserveRecurring ?? balanceReserveRecurringPreference.get();
    return await getBalanceSummary(userId, today, weekStart, {includeDebts, reserveRecurring});
  } catch (error) {
    return rejectWithValue(error instanceof Error ? error.message : 'Failed to compute balance summary');
  }
});

const balanceSlice = createSlice({
  name: 'balance',
  initialState,
  reducers: {
    resetBalance: () => initialState,
  },
  extraReducers: builder => {
    builder
      .addCase(fetchBalanceSummary.pending, (state, action) => {
        state.requestId += 1;
        state.activeThunkId = action.meta.requestId;
        state.status = 'loading';
      })
      .addCase(fetchBalanceSummary.fulfilled, (state, action) => {
        if (state.activeThunkId !== action.meta.requestId) {
          return;
        }
        state.activeThunkId = null;
        state.summary = action.payload;
        state.status = action.payload ? 'ready' : 'idle';
      })
      .addCase(fetchBalanceSummary.rejected, (state, action) => {
        if (state.activeThunkId !== action.meta.requestId) {
          return;
        }
        state.activeThunkId = null;
        state.status = 'error';
      });
  },
});

/** @internal */
export const {resetBalance} = balanceSlice.actions;
export const balanceReducer = balanceSlice.reducer;

const NO_WALLETS: WalletBalanceSnapshot[] = [];

export const selectBalanceSummary = (state: RootState): SpendableBreakdown | null => state.balance.summary;
export const selectBalanceStatus = (state: RootState): BalanceStatus => state.balance.status;
export const selectWalletSnapshots = (state: RootState): WalletBalanceSnapshot[] =>
  state.balance.summary?.wallets ?? NO_WALLETS;
