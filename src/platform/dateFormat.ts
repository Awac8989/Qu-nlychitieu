import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import calendar from 'dayjs/plugin/calendar';
import advancedFormat from 'dayjs/plugin/advancedFormat';
import isSameOrAfter from 'dayjs/plugin/isSameOrAfter';
import isSameOrBefore from 'dayjs/plugin/isSameOrBefore';
import localeData from 'dayjs/plugin/localeData';
import {getFormatLocale} from './locale';
import {appendErrorLog} from './errorLog';
import {parseDate, type DateInput} from '../domain/dates';

dayjs.extend(calendar);
dayjs.extend(advancedFormat);
dayjs.extend(isSameOrAfter);
dayjs.extend(isSameOrBefore);
dayjs.extend(localeData);
dayjs.locale('vi');

// Pure Vietnamese locale: only dayjs/locale/vi is bundled (32 unused locales dropped).
const MONTHS = dayjs.months();
const MONTHS_SHORT = dayjs.monthsShort();
const WEEKDAYS = dayjs.weekdays();
const WEEKDAYS_SHORT = dayjs.weekdaysShort();

const DISPLAY_DATE_OPTIONS = {
  dayMonth: {day: 'numeric', month: 'short'},
  monthYear: {month: 'short', year: 'numeric'},
  monthYearLong: {month: 'long', year: 'numeric'},
  date: {day: 'numeric', month: 'short', year: 'numeric'},
  dateTime: {day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'},
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

type DisplayDateStyle = keyof typeof DISPLAY_DATE_OPTIONS;

const displayDateFormatters = new Map<string, Intl.DateTimeFormat>();

export const formatDisplayDate = (
  date: DateInput,
  style: DisplayDateStyle,
  locale: string = getFormatLocale(),
): string => {
  if (date === null || date === undefined || date === '') {
    return '';
  }
  const key = `${locale}|${style}`;
  let formatter = displayDateFormatters.get(key);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat(locale, DISPLAY_DATE_OPTIONS[style]);
    } catch (error) {
      appendErrorLog(error, false);
      formatter = new Intl.DateTimeFormat('vi-VN', DISPLAY_DATE_OPTIONS[style]);
    }
    displayDateFormatters.set(key, formatter);
  }
  const parsed = parseDate(date);
  return parsed.isValid() ? formatter.format(parsed.toDate()) : parsed.format();
};

export const getMonthNames = (): string[] => MONTHS;
export const getMonthNamesShort = (): string[] => MONTHS_SHORT;
export const getWeekdayNames = (): string[] => WEEKDAYS;
export const getWeekdayShortNames = (): string[] => WEEKDAYS_SHORT;

interface CalendarLabels {
  today: string;
  tomorrow: string;
  yesterday: string;
  lastWeek: string;
}

let calendarLabels: CalendarLabels = {
  today: 'Hôm nay',
  tomorrow: 'Ngày mai',
  yesterday: 'Hôm qua',
  lastWeek: 'dddd [tuần trước]',
};

export const setCalendarLabels = (labels: CalendarLabels): void => {
  calendarLabels = labels;
};

export const formatCalendar = (date: DateInput): string => {
  const parsed = parseDate(date);
  return parsed.calendar(null, {
    sameDay: '[' + calendarLabels.today + ']',
    nextDay: '[' + calendarLabels.tomorrow + ']',
    nextWeek: 'dddd',
    lastDay: '[' + calendarLabels.yesterday + ']',
    lastWeek: calendarLabels.lastWeek,
    sameElse: '[' + formatDisplayDate(parsed, 'date') + ']',
  });
};
