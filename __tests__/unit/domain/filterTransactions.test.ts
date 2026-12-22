import {filterTransactions} from '../../../src/domain/filterTransactions';
import type {ExpenseWithCategory} from '../../../src/domain/types';

const sample = (overrides: Partial<ExpenseWithCategory>): ExpenseWithCategory => ({
  id: 'e1',
  title: 'Ăn phở bò',
  amount: 45000,
  description: 'Sáng ở quận 1',
  categoryId: 'cat-food',
  userId: 'u1',
  date: '2026-12-10T08:00:00',
  category: {
    id: 'cat-food',
    name: 'Ăn uống',
    icon: 'utensils',
    color: '#E07A5F',
  },
  ...overrides,
});

const ITEMS: ExpenseWithCategory[] = [
  sample({id: '1', title: 'Ăn phở bò', date: '2026-12-10T08:00:00'}),
  sample({
    id: '2',
    title: 'Đổ xăng xe máy',
    description: 'Cây xăng Petrolimex',
    categoryId: 'cat-transport',
    date: '2026-11-20T18:00:00',
    category: {
      id: 'cat-transport',
      name: 'Đi lại',
      icon: 'car',
      color: '#3A85B5',
    },
  }),
  sample({
    id: '3',
    title: 'Mua sách tiếng Anh',
    description: 'Tiki',
    categoryId: 'cat-edu',
    date: '2025-05-01T10:00:00',
    category: {
      id: 'cat-edu',
      name: 'Giáo dục',
      icon: 'book-open',
      color: '#8E6CEF',
    },
  }),
];

describe('filterTransactions', () => {
  it('matches Vietnamese text without diacritics across title, description, and category', () => {
    expect(
      filterTransactions(ITEMS, {query: 'an pho', categoryId: null, scope: 'all', referenceYearMonth: '2026-12'}).map(
        i => i.id,
      ),
    ).toEqual(['1']);

    expect(
      filterTransactions(ITEMS, {query: 'do xang', categoryId: null, scope: 'all', referenceYearMonth: '2026-12'}).map(
        i => i.id,
      ),
    ).toEqual(['2']);

    expect(
      filterTransactions(ITEMS, {query: 'giao duc', categoryId: null, scope: 'all', referenceYearMonth: '2026-12'}).map(
        i => i.id,
      ),
    ).toEqual(['3']);
  });

  it('respects month, year, and all scopes', () => {
    expect(
      filterTransactions(ITEMS, {query: '', categoryId: null, scope: 'month', referenceYearMonth: '2026-12'}).map(
        i => i.id,
      ),
    ).toEqual(['1']);
    expect(
      filterTransactions(ITEMS, {query: '', categoryId: null, scope: 'year', referenceYearMonth: '2026-12'}).map(
        i => i.id,
      ),
    ).toEqual(['1', '2']);
    expect(
      filterTransactions(ITEMS, {query: '', categoryId: null, scope: 'all', referenceYearMonth: '2026-12'}).map(
        i => i.id,
      ),
    ).toEqual(['1', '2', '3']);
  });

  it('filters by categoryId combined with query', () => {
    expect(
      filterTransactions(ITEMS, {
        query: 'xang',
        categoryId: 'cat-transport',
        scope: 'all',
        referenceYearMonth: '2026-12',
      }).map(i => i.id),
    ).toEqual(['2']);
    expect(
      filterTransactions(ITEMS, {
        query: 'xang',
        categoryId: 'cat-food',
        scope: 'all',
        referenceYearMonth: '2026-12',
      }),
    ).toEqual([]);
  });

  it('matches items whose category is missing', () => {
    const uncategorized = sample({id: '4', title: 'Tiền lẻ', description: '', category: undefined});
    expect(
      filterTransactions([uncategorized], {
        query: 'tien le',
        categoryId: null,
        scope: 'all',
        referenceYearMonth: '2026-12',
      }).map(i => i.id),
    ).toEqual(['4']);
  });
});
