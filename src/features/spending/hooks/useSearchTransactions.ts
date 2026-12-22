import {useCallback, useMemo, useState} from 'react';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectActiveCategories} from '../../../store/slices/categoryDataSlice';
import {getAllExpensesForSearch} from '../../../data/services/expenseService';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {filterTransactions, type SearchScope} from '../../../domain/filterTransactions';
import {formatDate} from '../../../domain/dates';
import {fromMoneyUnits, toMoneyUnits} from '../../../domain/money';
import type {ExpenseWithCategory} from '../../../domain/types';
import {logRejection} from '../../../platform/errorLog';

const SEARCH_TABLES = ['expenses', 'categories'] as const;

export const useSearchTransactions = () => {
  const userId = useAppSelector(selectUserId);
  const categories = useAppSelector(selectActiveCategories);
  const [allExpenses, setAllExpenses] = useState<ExpenseWithCategory[]>([]);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('month');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const referenceYearMonth = useMemo(() => formatDate(new Date(), 'YYYY-MM'), []);

  const load = useCallback(() => {
    if (!userId) {
      return;
    }
    logRejection(
      getAllExpensesForSearch(userId).then(rows => {
        setAllExpenses(rows);
      }),
    );
  }, [userId]);

  useFreshWhileFocused(load, SEARCH_TABLES);

  const results = useMemo(
    () => filterTransactions(allExpenses, {query, categoryId, scope, referenceYearMonth}),
    [allExpenses, query, categoryId, scope, referenceYearMonth],
  );

  const totalAmount = useMemo(
    () => fromMoneyUnits(results.reduce((sum, item) => sum + toMoneyUnits(item.amount), 0)),
    [results],
  );

  const clearQuery = useCallback(() => setQuery(''), []);

  return {
    query,
    setQuery,
    clearQuery,
    scope,
    setScope,
    categoryId,
    setCategoryId,
    categories,
    results,
    totalAmount,
  };
};
