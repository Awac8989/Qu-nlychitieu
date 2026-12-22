import dayjs from 'dayjs';
import {StorageService} from '../../../src/platform/storage';
import {i18n} from '../../../src/i18n';
import {setLocaleOverride} from '../../../src/platform/locale';
import {formatCalendar, formatDisplayDate} from '../../../src/platform/dateFormat';

afterEach(() => {
  setLocaleOverride(null);
});

it('setLocaleOverride persists format locale override and defaults back to vi', () => {
  expect(setLocaleOverride('vi-VN')).toBe('vi');
  expect(StorageService.getItemSync('user_locale_override')).toBe('vi-VN');
  expect(setLocaleOverride(null)).toBe('vi');
});

it('initializes i18next and dayjs on Vietnamese', () => {
  expect(i18n.language).toBe('vi');
  expect(dayjs.locale()).toBe('vi');
});

it('calendar labels come from Vietnamese translations', () => {
  expect(formatCalendar(dayjs())).toBe('Hôm nay');
  expect(formatCalendar('2020-03-01')).toBe(formatDisplayDate('2020-03-01', 'date'));
  expect(formatCalendar('2020-03-01')).not.toContain('1st');
});
