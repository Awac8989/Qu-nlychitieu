/**
 * Pure Vietnamese (vi-VN) localization contract: verifies vi.json plural keys,
 * placeholder interpolation, Vietnamese dayjs month names, and calendar labels.
 */
import {i18n} from '../../src/i18n';
import vi from '../../src/i18n/locales/vi.json';
import {formatCalendar, getMonthNames} from '../../src/platform/dateFormat';

type Tree = {[key: string]: string | Tree};

const leaves = (tree: Tree, prefix = ''): Array<[string, string]> =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[prefix + key, value]] : leaves(value, `${prefix}${key}.`),
  );

describe('Vietnamese locale (vi-VN)', () => {
  it('interpolates values cleanly into Vietnamese sentences', () => {
    expect(i18n.language).toBe('vi');
    expect(i18n.t('home.amountLeft', {amount: '400.000 ₫'})).toBe('Còn lại 400.000 ₫');
    expect(i18n.t('home.todayAmount', {amount: '45.000 ₫'})).toBe('Hôm nay: 45.000 ₫');
    expect(i18n.t('home.transactionCount', {count: 1})).toBe('1 giao dịch');
    expect(i18n.t('home.transactionCount', {count: 5})).toBe('5 giao dịch');
  });

  it('uses Vietnamese dayjs month names and calendar labels', () => {
    expect(getMonthNames()[0]).toMatch(/tháng 1/i);
    expect(formatCalendar(new Date())).toBe('Hôm nay');
  });
});

describe('vi.json', () => {
  const all = leaves(vi);
  const keys = new Set(all.map(([key]) => key));

  it('every sentence with a count has "one" and "other" forms', () => {
    const missing = all
      .filter(([key, value]) => value.includes('{{count}}') && !/_(one|other)$/.test(key))
      .map(([key]) => key);
    expect(missing).toEqual([]);
  });

  it('every plural form has its pair and a count in it', () => {
    const broken = all
      .filter(([key]) => /_(one|other)$/.test(key))
      .filter(([key, value]) => {
        const base = key.replace(/_(one|other)$/, '');
        return (
          !keys.has(`${base}_one`) ||
          !keys.has(`${base}_other`) ||
          (key.endsWith('_other') && !value.includes('{{count}}'))
        );
      })
      .map(([key]) => key);
    expect(broken).toEqual([]);
  });
});
