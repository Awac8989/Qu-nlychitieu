import dayjs, {type Dayjs} from 'dayjs';
import {daysInMonth, isIsoDay} from '../dates';
import type {IsoDay} from '../types';

interface VoiceReminderDateMatch {
  reminderDate: IsoDay;
  reminderAtMillis: number;
  cleanedText: string;
}

interface ExtractVoiceReminderDateOptions {
  now?: Date;
  hasReminderCue?: boolean;
}

type DayPeriod = 'morning' | 'noon' | 'afternoon' | 'evening';

interface ClockTimeMatch {
  hour: number;
  minute: number;
  period: DayPeriod | null;
  start: number;
  end: number;
}

interface DateTargetMatch {
  date: Dayjs;
  period: DayPeriod | null;
  start: number;
  end: number;
}

const DEFAULT_HOUR = 9;
const DEFAULT_MINUTE = 0;
const DIACRITIC_RE = /[\u00C0-\u024F\u1E00-\u1EFF]/;

const stripSpans = (text: string, spans: ReadonlyArray<{start: number; end: number}>): string => {
  const ordered = [...spans].sort((a, b) => a.start - b.start);
  let cursor = 0;
  let out = '';
  for (const span of ordered) {
    if (span.start > cursor) {
      out += `${text.slice(cursor, span.start)} `;
    }
    cursor = Math.max(cursor, span.end);
  }
  out += text.slice(cursor);
  return out
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*$/g, '')
    .trim();
};

const parsePeriod = (raw: string | undefined): DayPeriod | null => {
  if (!raw) {
    return null;
  }
  const lower = raw.trim().toLowerCase();
  if (lower === 'sáng' || lower === 'sang' || lower === 'am') {
    return 'morning';
  }
  if (lower === 'trưa' || lower === 'trua') {
    return 'noon';
  }
  if (lower === 'chiều' || lower === 'chieu') {
    return 'afternoon';
  }
  return 'evening';
};

const defaultHourForPeriod = (period: DayPeriod | null): number => {
  switch (period) {
    case 'morning':
      return 9;
    case 'noon':
      return 12;
    case 'afternoon':
      return 15;
    case 'evening':
      return 20;
    default:
      return DEFAULT_HOUR;
  }
};

const applyPeriodToHour = (hour: number, period: DayPeriod | null, rawPeriod?: string): number => {
  const lower = rawPeriod?.trim().toLowerCase();
  if (lower === 'am') {
    return hour === 12 ? 0 : hour;
  }
  if (lower === 'pm') {
    return hour >= 1 && hour <= 11 ? hour + 12 : hour;
  }
  if (period === 'afternoon' || period === 'evening') {
    return hour >= 1 && hour <= 11 ? hour + 12 : hour;
  }
  if (period === 'noon') {
    return hour >= 1 && hour <= 3 ? hour + 12 : hour;
  }
  return hour;
};

const extractClockTime = (text: string): ClockTimeMatch | null => {
  // Matches: "lúc 8h tối", "vào lúc 8 giờ 30 sáng", "8h30", "20:00", "3 giờ rưỡi chiều".
  const re =
    /(?:^|[\s,;:])(?:(?:vào\s+lúc|vao\s+luc|vào|vao|lúc|luc)\s+)?(?:(\d{1,2})\s*(?:giờ|gio|h)\s*(?:(\d{1,2})(?:\s*(?:phút|phut))?|(rưỡi|ruoi))?|(\d{1,2}):(\d{2}))(?:\s*(sáng|sang|trưa|trua|chiều|chieu|tối|toi|đêm|dem|am|pm))?(?=$|[\s,;.!?])/i;
  const m = re.exec(text);
  if (!m) {
    return null;
  }
  const rawHour = Number(m[1] ?? m[4]);
  const rawMinute = m[3] ? 30 : m[2] !== undefined ? Number(m[2]) : m[5] !== undefined ? Number(m[5]) : 0;
  if (!Number.isInteger(rawHour) || rawHour < 0 || rawHour > 23) {
    return null;
  }
  if (!Number.isInteger(rawMinute) || rawMinute < 0 || rawMinute > 59) {
    return null;
  }
  const rawPeriod = m[6];
  const period = parsePeriod(rawPeriod);
  const hour = applyPeriodToHour(rawHour, period, rawPeriod);
  const start = m.index + (/^[\s,;:]/.test(m[0]) ? 1 : 0);
  return {hour, minute: rawMinute, period, start, end: m.index + m[0].length};
};

const SPOKEN_COUNT_WORDS: Readonly<Record<string, number>> = {
  một: 1,
  mot: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  bon: 4,
  năm: 5,
  nam: 5,
  sáu: 6,
  sau: 6,
  bảy: 7,
  bay: 7,
  tám: 8,
  tam: 8,
  chín: 9,
  chin: 9,
  mười: 10,
  muoi: 10,
  'mười một': 11,
  'muoi mot': 11,
  'mười hai': 12,
  'muoi hai': 12,
  'mười lăm': 15,
  'muoi lam': 15,
  'hai mươi': 20,
  'hai muoi': 20,
  'ba mươi': 30,
  'ba muoi': 30,
};

const parseSmallCount = (raw: string): number | null => {
  const trimmed = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return n >= 1 && n <= 365 ? n : null;
  }
  return Number(SPOKEN_COUNT_WORDS[trimmed]);
};

const WEEKDAY_ISO: Readonly<Record<string, number>> = {
  '2': 1,
  hai: 1,
  '3': 2,
  ba: 2,
  '4': 3,
  tư: 3,
  tu: 3,
  bốn: 3,
  bon: 3,
  '5': 4,
  năm: 4,
  nam: 4,
  '6': 5,
  sáu: 5,
  sau: 5,
  '7': 6,
  bảy: 6,
  bẩy: 6,
  bay: 6,
};

const isoWeekday = (d: Dayjs): number => (d.day() === 0 ? 7 : d.day());

const buildAtTime = (day: Dayjs, hour: number, minute: number): Dayjs =>
  day.hour(hour).minute(minute).second(0).millisecond(0);

const toMatch = (
  candidate: Dayjs,
  nowMs: number,
  text: string,
  spans: ReadonlyArray<{start: number; end: number}>,
): VoiceReminderDateMatch | null => {
  if (candidate.valueOf() <= nowMs) {
    return null;
  }
  const dayStr = candidate.format('YYYY-MM-DD');
  if (!isIsoDay(dayStr)) {
    return null;
  }
  return {
    reminderDate: dayStr,
    reminderAtMillis: candidate.valueOf(),
    cleanedText: stripSpans(text, spans),
  };
};

const matchStart = (m: RegExpExecArray): number => m.index + (/^[\s,;:]/.test(m[0]) ? 1 : 0);

/** Guard bare "mai" so person names ("Cho Mai vay 500k", "Chị Mai cho 200k") are never stripped as tomorrow. */
const isBareMaiPersonContext = (text: string, maiStart: number, maiEnd: number, hasReminderCue: boolean): boolean => {
  const before = text.slice(0, maiStart).trimEnd();
  const prevWordMatch = /([\p{L}]+)$/u.exec(before);
  const prevWord = prevWordMatch?.[1]?.toLowerCase() ?? '';
  const PERSON_PRECEDERS = new Set([
    'anh',
    'chị',
    'chi',
    'em',
    'cô',
    'co',
    'chú',
    'chu',
    'bác',
    'bac',
    'bạn',
    'ban',
    'dì',
    'di',
    'mợ',
    'mo',
    'thím',
    'thim',
    'bà',
    'ba',
    'ông',
    'ong',
    'sếp',
    'sep',
    'khách',
    'khach',
    'cho',
    'đưa',
    'dua',
    'mượn',
    'muon',
    'vay',
    'nợ',
    'no',
    'của',
    'cua',
    'từ',
    'tu',
    'tặng',
    'tang',
    'biếu',
    'bieu',
    'hộ',
    'ho',
    'giúp',
    'giup',
    'nhà',
    'nha',
    'gặp',
    'gap',
  ]);
  if (prevWord && PERSON_PRECEDERS.has(prevWord)) {
    return true;
  }

  const rawMai = text.slice(maiStart, maiEnd);
  const isCapitalized = rawMai.charAt(0) === 'M';
  const TIME_PRECEDERS = new Set([
    'ngày',
    'ngay',
    'vào',
    'vao',
    'lúc',
    'luc',
    'đến',
    'den',
    'tới',
    'toi',
    'nhắc',
    'nhac',
    'hẹn',
    'hen',
  ]);
  if (isCapitalized && maiStart > 0 && !TIME_PRECEDERS.has(prevWord)) {
    return true;
  }

  const after = text.slice(maiEnd).trimStart();
  if (
    isCapitalized &&
    !hasReminderCue &&
    /^(?:vừa|vua|mới|moi|đã|da)?\s*(?:vay|mượn|muon|nợ|no|cho|tặng|tang|biếu|bieu|chuyển|chuyen|gửi|gui|trả\s+nợ|tra\s+no)(?=$|\s)/i.test(
      after,
    )
  ) {
    return true;
  }
  return false;
};

const extractFutureDateTarget = (
  text: string,
  base: Dayjs,
  nowMs: number,
  hasDiacritics: boolean,
  hasReminderCue: boolean,
  resolvedHour: number,
  resolvedMinute: number,
): DateTargetMatch | null => {
  const prefixOpt = '(?:(?:vào|vao|tới|toi|đến|den)\\s+)?(?:(sáng|sang|trưa|trua|chiều|chieu|tối|toi|đêm|dem)\\s+)?';

  // 1. Weekdays FIRST so "thứ 2 tuần sau" / "thứ 6 tuần sau" never match "<N> tuần sau".
  const weekdayRe = new RegExp(
    `(?:^|[\\s,;:])${prefixOpt}(?:(?:thứ|thu)\\s+(2|3|4|5|6|7|hai|ba|tư|tu|bốn|bon|năm|nam|sáu|sau|bảy|bẩy|bay)|t([2-7])|(chủ\\s+nhật|chu\\s+nhat|cn))(?:\\s+(tuần\\s+(?:sau|tới|này)|tuan\\s+(?:sau|toi|nay)))?(?=$|[\\s,;.!?])`,
    'i',
  );
  const weekdayMatch = weekdayRe.exec(text);
  if (weekdayMatch) {
    const period = parsePeriod(weekdayMatch[1]);
    const rawDay = (weekdayMatch[2] ?? weekdayMatch[3] ?? '').toLowerCase();
    const targetIso = weekdayMatch[4] ? 7 : Number(WEEKDAY_ISO[rawDay]);
    const weekMod = (weekdayMatch[5] ?? '').toLowerCase();
    const todayIso = isoWeekday(base);
    let target: Dayjs;
    if (/sau|tới|toi/.test(weekMod)) {
      const nextMon = base.add(8 - todayIso, 'day');
      target = nextMon.add(targetIso - 1, 'day');
    } else {
      const rawDiff = (targetIso - todayIso + 7) % 7;
      const diff = rawDiff === 0 ? 7 : rawDiff;
      target = base.add(diff, 'day');
    }
    return {
      date: target,
      period,
      start: matchStart(weekdayMatch),
      end: weekdayMatch.index + weekdayMatch[0].length,
    };
  }

  // 2. Explicit DD/MM[/YYYY] calendar date (before relative offsets so "ngày 5 tháng sau" is never stolen by "5 tháng sau").
  const dmyRe = new RegExp(
    `(?:^|[\\s,;:])${prefixOpt}(?:(?:ngày|ngay|mùng|mung)\\s+)?(\\d{1,2})\\s*[/-]\\s*(\\d{1,2})(?:\\s*[/-]\\s*(\\d{2,4}))?(?=$|[\\s,;.!?])`,
    'i',
  );
  const dmyMatch = dmyRe.exec(text);
  if (dmyMatch) {
    const period = parsePeriod(dmyMatch[1]);
    const day = Number(dmyMatch[2]);
    const month = Number(dmyMatch[3]);
    const rawYear = dmyMatch[4];
    const hour = period ? defaultHourForPeriod(period) : resolvedHour;
    if (month >= 1 && month <= 12 && day >= 1) {
      if (rawYear) {
        const year = rawYear.length === 2 ? 2000 + Number(rawYear) : Number(rawYear);
        if (day <= daysInMonth(year, month - 1)) {
          const candidate = buildAtTime(
            base
              .year(year)
              .month(month - 1)
              .date(day),
            hour,
            resolvedMinute,
          );
          if (candidate.valueOf() > nowMs) {
            return {date: candidate, period, start: matchStart(dmyMatch), end: dmyMatch.index + dmyMatch[0].length};
          }
        }
      } else {
        const thisYear = base.year();
        if (day <= daysInMonth(thisYear, month - 1)) {
          const candidate = buildAtTime(
            base
              .year(thisYear)
              .month(month - 1)
              .date(day),
            hour,
            resolvedMinute,
          );
          if (candidate.valueOf() > nowMs) {
            return {date: candidate, period, start: matchStart(dmyMatch), end: dmyMatch.index + dmyMatch[0].length};
          }
        }
        if (hasReminderCue) {
          const nextYear = thisYear + 1;
          const clampedDay = Math.min(day, daysInMonth(nextYear, month - 1));
          const candidate = buildAtTime(
            base
              .year(nextYear)
              .month(month - 1)
              .date(clampedDay),
            hour,
            resolvedMinute,
          );
          return {date: candidate, period, start: matchStart(dmyMatch), end: dmyMatch.index + dmyMatch[0].length};
        }
      }
    }
  }

  // 3. Explicit "ngày D [tháng M | tháng sau]" or "mùng D".
  const dayOnlyRe = new RegExp(
    `(?:^|[\\s,;:])${prefixOpt}(?:ngày|ngay|mùng|mung)\\s+(\\d{1,2})(?:\\s+(?:tháng|thang)\\s+(sau|tới|toi|\\d{1,2}))?(?=$|[\\s,;.!?])`,
    'i',
  );
  const dayOnlyMatch = dayOnlyRe.exec(text);
  if (dayOnlyMatch) {
    const period = parsePeriod(dayOnlyMatch[1]);
    const day = Number(dayOnlyMatch[2]);
    const monthSpec = dayOnlyMatch[3]?.toLowerCase();
    const hour = period ? defaultHourForPeriod(period) : resolvedHour;
    if (day >= 1 && day <= 31) {
      if (monthSpec === 'sau' || monthSpec === 'tới' || monthSpec === 'toi') {
        const nextMonth = base.date(1).add(1, 'month');
        const clampedDay = Math.min(day, daysInMonth(nextMonth.year(), nextMonth.month()));
        const candidate = buildAtTime(nextMonth.date(clampedDay), hour, resolvedMinute);
        return {
          date: candidate,
          period,
          start: matchStart(dayOnlyMatch),
          end: dayOnlyMatch.index + dayOnlyMatch[0].length,
        };
      } else if (monthSpec && /^\d{1,2}$/.test(monthSpec)) {
        const month = Number(monthSpec);
        if (month >= 1 && month <= 12) {
          const thisYear = base.year();
          if (day <= daysInMonth(thisYear, month - 1)) {
            const candidate = buildAtTime(
              base
                .year(thisYear)
                .month(month - 1)
                .date(day),
              hour,
              resolvedMinute,
            );
            if (candidate.valueOf() > nowMs) {
              return {
                date: candidate,
                period,
                start: matchStart(dayOnlyMatch),
                end: dayOnlyMatch.index + dayOnlyMatch[0].length,
              };
            }
          }
          if (hasReminderCue) {
            const nextYear = thisYear + 1;
            const clampedDay = Math.min(day, daysInMonth(nextYear, month - 1));
            const candidate = buildAtTime(
              base
                .year(nextYear)
                .month(month - 1)
                .date(clampedDay),
              hour,
              resolvedMinute,
            );
            return {
              date: candidate,
              period,
              start: matchStart(dayOnlyMatch),
              end: dayOnlyMatch.index + dayOnlyMatch[0].length,
            };
          }
        }
      } else {
        const thisMonthMax = daysInMonth(base.year(), base.month());
        if (day <= thisMonthMax) {
          const candidate = buildAtTime(base.date(day), hour, resolvedMinute);
          if (candidate.valueOf() > nowMs) {
            return {
              date: candidate,
              period,
              start: matchStart(dayOnlyMatch),
              end: dayOnlyMatch.index + dayOnlyMatch[0].length,
            };
          }
        }
        if (hasReminderCue) {
          const nextMonth = base.date(1).add(1, 'month');
          const clampedDay = Math.min(day, daysInMonth(nextMonth.year(), nextMonth.month()));
          const candidate = buildAtTime(nextMonth.date(clampedDay), hour, resolvedMinute);
          return {
            date: candidate,
            period,
            start: matchStart(dayOnlyMatch),
            end: dayOnlyMatch.index + dayOnlyMatch[0].length,
          };
        }
      }
    }
  }

  // 4. Relative offsets: "<N> ngày/tuần/tháng nữa|sau|tới" or "sau <N> ngày/tuần/tháng".
  const countToken =
    '(?:\\d{1,3}|mười\\s+một|muoi\\s+mot|mười\\s+hai|muoi\\s+hai|mười\\s+lăm|muoi\\s+lam|hai\\s+mươi|hai\\s+muoi|ba\\s+mươi|ba\\s+muoi|một|mot|hai|ba|bốn|bon|năm|nam|sáu|sau|bảy|bay|tám|tam|chín|chin|mười|muoi)';
  const relAfterRe = new RegExp(
    `(?:^|[\\s,;:])${prefixOpt}(${countToken})\\s+(ngày|ngay|tuần|tuan|tháng|thang)\\s+(?:nữa|nua|sau|tới|toi)(?=$|[\\s,;.!?])`,
    'i',
  );
  const relAfterMatch = relAfterRe.exec(text);
  if (relAfterMatch) {
    const count = parseSmallCount(String(relAfterMatch[2]));
    const unitRaw = String(relAfterMatch[3]).toLowerCase();
    if (count !== null) {
      const unit = unitRaw.startsWith('ng') ? 'day' : unitRaw.startsWith('tu') ? 'week' : 'month';
      return {
        date: base.add(count, unit),
        period: parsePeriod(relAfterMatch[1]),
        start: matchStart(relAfterMatch),
        end: relAfterMatch.index + relAfterMatch[0].length,
      };
    }
  }

  const relBeforeRe = new RegExp(
    `(?:^|[\\s,;:])(?:(sáng|sang|trưa|trua|chiều|chieu|tối|toi|đêm|dem)\\s+)?sau\\s+(${countToken})\\s+(ngày|ngay|tuần|tuan|tháng|thang)(?:\\s+(?:nữa|nua))?(?=$|[\\s,;.!?])`,
    'i',
  );
  const relBeforeMatch = relBeforeRe.exec(text);
  if (relBeforeMatch) {
    const count = parseSmallCount(String(relBeforeMatch[2]));
    const unitRaw = String(relBeforeMatch[3]).toLowerCase();
    if (count !== null) {
      const unit = unitRaw.startsWith('ng') ? 'day' : unitRaw.startsWith('tu') ? 'week' : 'month';
      return {
        date: base.add(count, unit),
        period: parsePeriod(relBeforeMatch[1]),
        start: matchStart(relBeforeMatch),
        end: relBeforeMatch.index + relBeforeMatch[0].length,
      };
    }
  }

  // 4. Month & week boundaries: "cuối tháng sau", "đầu tháng sau", "cuối tháng", "tháng sau", "cuối tuần sau", "cuối tuần".
  const boundaryRe = new RegExp(
    `(?:^|[\\s,;:])${prefixOpt}(cuối\\s+tháng\\s+(?:sau|tới)|cuoi\\s+thang\\s+(?:sau|toi)|đầu\\s+tháng\\s+(?:sau|tới)|dau\\s+thang\\s+(?:sau|toi)|cuối\\s+tháng(?:\\s+này)?|cuoi\\s+thang(?:\\s+nay)?|tháng\\s+(?:sau|tới)|thang\\s+(?:sau|toi)|cuối\\s+tuần\\s+(?:sau|tới)|cuoi\\s+tuan\\s+(?:sau|toi)|cuối\\s+tuần(?:\\s+này)?|cuoi\\s+tuan(?:\\s+nay)?)(?=$|[\\s,;.!?])`,
    'i',
  );
  const boundaryMatch = boundaryRe.exec(text);
  if (boundaryMatch) {
    const period = parsePeriod(boundaryMatch[1]);
    const phrase = String(boundaryMatch[2]).toLowerCase().replace(/\s+/g, ' ');
    const hour = period ? defaultHourForPeriod(period) : resolvedHour;
    let target: Dayjs;
    if (/(?:cuối|cuoi)\s+(?:tháng|thang)\s+(?:sau|tới|toi)/.test(phrase)) {
      const next = base.date(1).add(1, 'month');
      target = next.date(daysInMonth(next.year(), next.month()));
    } else if (/(?:đầu|dau)\s+(?:tháng|thang)\s+(?:sau|tới|toi)/.test(phrase)) {
      target = base.date(1).add(1, 'month');
    } else if (/(?:cuối|cuoi)\s+(?:tháng|thang)/.test(phrase)) {
      const endOfThis = buildAtTime(base.date(daysInMonth(base.year(), base.month())), hour, resolvedMinute);
      if (endOfThis.valueOf() > nowMs) {
        target = endOfThis;
      } else {
        const next = base.date(1).add(1, 'month');
        target = next.date(daysInMonth(next.year(), next.month()));
      }
    } else if (/^(?:tháng|thang)\s+(?:sau|tới|toi)$/.test(phrase)) {
      target = base.add(1, 'month');
    } else if (/(?:cuối|cuoi)\s+(?:tuần|tuan)\s+(?:sau|tới|toi)/.test(phrase)) {
      const daysToNextMon = 8 - isoWeekday(base);
      target = base.add(daysToNextMon + 5, 'day');
    } else {
      // "cuối tuần" → upcoming Saturday.
      const daysToSat = (6 - base.day() + 7) % 7;
      const sat = buildAtTime(base.add(daysToSat, 'day'), hour, resolvedMinute);
      target = sat.valueOf() > nowMs ? sat : sat.add(7, 'day');
    }
    return {
      date: target,
      period,
      start: matchStart(boundaryMatch),
      end: boundaryMatch.index + boundaryMatch[0].length,
    };
  }

  // 6. Bare "tuần sau / tuần tới".
  const nextWeekRe = new RegExp(`(?:^|[\\s,;:])${prefixOpt}(?:tuần|tuan)\\s+(?:sau|tới|toi)(?=$|[\\s,;.!?])`, 'i');
  const nextWeekMatch = nextWeekRe.exec(text);
  if (nextWeekMatch) {
    return {
      date: base.add(7, 'day'),
      period: parsePeriod(nextWeekMatch[1]),
      start: matchStart(nextWeekMatch),
      end: nextWeekMatch.index + nextWeekMatch[0].length,
    };
  }

  // 7. Day after tomorrow: "ngày mốt / mốt / ngày kia" (tone-safe against "một").
  const dayAfterRe = hasDiacritics
    ? new RegExp(`(?:^|[\\s,;:])${prefixOpt}(?:ngày\\s+mốt|mốt|ngày\\s+kia)(?=$|[\\s,;.!?])`, 'i')
    : /(?:^|[\s,;:])(?:(?:vao|toi|den)\s+)?(?:(?:(sang|trua|chieu|toi|dem)\s+)(?:ngay\s+mot|mot|ngay\s+kia)|(?:ngay\s+mot|ngay\s+kia))(?=$|[\s,;.!?])/i;
  const dayAfterMatch = dayAfterRe.exec(text);
  if (dayAfterMatch) {
    return {
      date: base.add(2, 'day'),
      period: parsePeriod(dayAfterMatch[1]),
      start: matchStart(dayAfterMatch),
      end: dayAfterMatch.index + dayAfterMatch[0].length,
    };
  }

  // 8. Tomorrow: "ngày mai / sáng|trưa|chiều|tối|đêm mai / tomorrow / bare mai" (guarded against person name "Mai").
  const explicitTomorrowRe = hasDiacritics
    ? /(?:^|[\s,;:])(?:(?:vào|tới|đến)\s+)?(?:(?:(sáng|trưa|chiều|tối|đêm)\s+(?:ngày\s+)?mai)|(?:ngày\s+mai)|tomorrow)(?=$|[\s,;.!?])/i
    : /(?:^|[\s,;:])(?:(?:vao|toi|den)\s+)?(?:(?:(sang|trua|chieu|toi|dem)\s+(?:ngay\s+)?mai)|(?:ngay\s+mai)|tomorrow)(?=$|[\s,;.!?])/i;
  const explicitTomorrowMatch = explicitTomorrowRe.exec(text);
  if (explicitTomorrowMatch) {
    return {
      date: base.add(1, 'day'),
      period: parsePeriod(explicitTomorrowMatch[1]),
      start: matchStart(explicitTomorrowMatch),
      end: explicitTomorrowMatch.index + explicitTomorrowMatch[0].length,
    };
  }

  const bareMaiRe = /(?:^|[\s,;:])(?:(?:vào|vao|tới|toi|đến|den)\s+)?(mai)(?=$|[\s,;.!?])/gi;
  let maiMatch: RegExpExecArray | null;
  while ((maiMatch = bareMaiRe.exec(text)) !== null) {
    const fullStart = maiMatch.index;
    const rawWord = String(maiMatch[1]);
    const maiStart = fullStart + maiMatch[0].lastIndexOf(rawWord);
    const maiEnd = maiStart + rawWord.length;
    if (!isBareMaiPersonContext(text, maiStart, maiEnd, hasReminderCue)) {
      return {
        date: base.add(1, 'day'),
        period: null,
        start: fullStart + (/^[\s,;:]/.test(maiMatch[0]) ? 1 : 0),
        end: fullStart + maiMatch[0].length,
      };
    }
  }

  return null;
};

/**
 * Extracts a future Vietnamese or English reminder date/time expression from a
 * spoken clause. Never returns a timestamp `<= now.getTime()`. Defaults to
 * `09:00` local time when no explicit clock hour or day period is given.
 */
export const extractVoiceReminderDate = (
  text: string,
  options?: ExtractVoiceReminderDateOptions,
): VoiceReminderDateMatch | null => {
  const nfcText = text.normalize('NFC');
  if (!nfcText.trim()) {
    return null;
  }

  const now = options?.now ?? new Date();
  const base = dayjs(now);
  const nowMs = now.getTime();
  const hasReminderCue = options?.hasReminderCue ?? false;
  const hasDiacritics = DIACRITIC_RE.test(nfcText);

  const clockMatch = extractClockTime(nfcText);
  const preHour = clockMatch ? clockMatch.hour : DEFAULT_HOUR;
  const preMinute = clockMatch ? clockMatch.minute : DEFAULT_MINUTE;

  // Mask out clock span while searching for the date so clock numbers aren't re-read as calendar days.
  const searchText = clockMatch
    ? `${nfcText.slice(0, clockMatch.start)}${' '.repeat(clockMatch.end - clockMatch.start)}${nfcText.slice(clockMatch.end)}`
    : nfcText;

  const dateMatch = extractFutureDateTarget(searchText, base, nowMs, hasDiacritics, hasReminderCue, preHour, preMinute);

  if (dateMatch) {
    let finalHour: number;
    let finalMinute: number;
    if (clockMatch) {
      // Combine clock hour with the date's period if the clock itself had no period (e.g. "tối mai 8h").
      const effectivePeriod = clockMatch.period ?? dateMatch.period;
      finalHour = clockMatch.period ? clockMatch.hour : applyPeriodToHour(clockMatch.hour, effectivePeriod);
      finalMinute = clockMatch.minute;
    } else {
      finalHour = defaultHourForPeriod(dateMatch.period);
      finalMinute = DEFAULT_MINUTE;
    }
    const candidate = buildAtTime(dateMatch.date, finalHour, finalMinute);
    const spans = clockMatch
      ? [
          {start: dateMatch.start, end: dateMatch.end},
          {start: clockMatch.start, end: clockMatch.end},
        ]
      : [{start: dateMatch.start, end: dateMatch.end}];
    return toMatch(candidate, nowMs, nfcText, spans);
  }

  // Same-day future reminder time (ONLY when a reminder cue was spoken).
  if (!hasReminderCue) {
    return null;
  }

  // Check for "sáng/trưa/chiều/tối/đêm/hôm nay" (with or without explicit clock time).
  const todayWordRe =
    /(?:^|[\s,;:])(?:(sáng|sang|trưa|trua|chiều|chieu|tối|toi|đêm|dem)|(?:hôm|hom))\s+nay(?=$|[\s,;.!?])/i;
  const todayWordMatch = todayWordRe.exec(searchText);
  // Also catch bare trailing "nay" directly after a clock with period, e.g. "8h tối nay".
  const bareNayAfterClockRe = clockMatch ? /^\s+(nay)(?=$|[\s,;.!?])/i : null;
  const bareNayMatch =
    clockMatch && bareNayAfterClockRe ? bareNayAfterClockRe.exec(nfcText.slice(clockMatch.end)) : null;

  if (clockMatch) {
    const todayPeriod = parsePeriod(todayWordMatch?.[1]);
    const finalHour = clockMatch.period ? clockMatch.hour : applyPeriodToHour(clockMatch.hour, todayPeriod);
    let candidate = buildAtTime(base, finalHour, clockMatch.minute);
    if (candidate.valueOf() <= nowMs) {
      candidate = candidate.add(1, 'day');
    }
    const spans: Array<{start: number; end: number}> = [{start: clockMatch.start, end: clockMatch.end}];
    if (todayWordMatch) {
      spans.push({start: matchStart(todayWordMatch), end: todayWordMatch.index + todayWordMatch[0].length});
    } else if (bareNayMatch) {
      spans.push({start: clockMatch.end, end: clockMatch.end + bareNayMatch[0].length});
    }
    return toMatch(candidate, nowMs, nfcText, spans);
  }

  if (todayWordMatch && todayWordMatch[1]) {
    const period = parsePeriod(todayWordMatch[1]);
    const candidate = buildAtTime(base, defaultHourForPeriod(period), DEFAULT_MINUTE);
    // Only accept bare today period when still in the future (do not roll "sáng nay" to tomorrow).
    return toMatch(candidate, nowMs, nfcText, [
      {start: matchStart(todayWordMatch), end: todayWordMatch.index + todayWordMatch[0].length},
    ]);
  }

  return null;
};
