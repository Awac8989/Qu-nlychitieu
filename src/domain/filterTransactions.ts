import {stripVietnameseDiacritics} from './voice/normalizeText';
import {toDayKey} from './dates';
import type {ExpenseWithCategory} from './types';

export type SearchScope = 'month' | 'year' | 'all';

interface FilterTransactionsOptions {
  query: string;
  categoryId: string | null;
  scope: SearchScope;
  /** Reference YYYY-MM for 'month' scope and YYYY for 'year' scope. */
  referenceYearMonth: string;
}

/**
 * Pure accent-insensitive Vietnamese/English search & filter over expenses.
 */
export const filterTransactions = (
  items: readonly ExpenseWithCategory[],
  options: FilterTransactionsOptions,
): ExpenseWithCategory[] => {
  const normQuery = stripVietnameseDiacritics(options.query);
  const yearPrefix = options.referenceYearMonth.slice(0, 4);

  return items.filter(item => {
    if (options.categoryId && item.category?.id !== options.categoryId) {
      return false;
    }
    const dayKey = toDayKey(item.date);
    if (options.scope === 'month' && !dayKey.startsWith(options.referenceYearMonth)) {
      return false;
    }
    if (options.scope === 'year' && !dayKey.startsWith(yearPrefix)) {
      return false;
    }
    if (!normQuery) {
      return true;
    }
    const haystack = stripVietnameseDiacritics(`${item.title} ${item.description} ${item.category?.name ?? ''}`);
    return haystack.includes(normQuery);
  });
};
