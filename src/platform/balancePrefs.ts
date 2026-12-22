import {booleanValue, createMmkvPreference} from './mmkvPreference';

/**
 * Whether net debt balance (+Borrow -Lend) is included when computing spendable
 * wallet balances.
 */
export const balanceIncludeDebtsPreference = createMmkvPreference<boolean>('balanceIncludeDebts', booleanValue, true);

/**
 * Whether upcoming active recurring expenses in the current month are reserved
 * from free cash before computing daily/weekly/monthly spendable allowances.
 */
export const balanceReserveRecurringPreference = createMmkvPreference<boolean>(
  'balanceReserveRecurring',
  booleanValue,
  true,
);
