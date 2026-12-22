import dayjs from 'dayjs';
import {daysInMonth} from '../dates';

interface VoiceDateMatch {
  /** Local ISO timestamp (`YYYY-MM-DDTHH:mm:ss`), matching `getISODateTime()`. */
  date: string;
  /** Original input with the matched date phrase removed. */
  cleanedText: string;
}

const stripSpan = (text: string, start: number, end: number): string =>
  `${text.slice(0, start)} ${text.slice(end)}`.replace(/\s+/g, ' ').trim();

const formatLocalIso = (target: dayjs.Dayjs): string => target.format('YYYY-MM-DDTHH:mm:ss');

/**
 * Extracts a Vietnamese or English relative/calendar date phrase from spoken
 * text. Never returns a future date (matching `DatePicker`'s `maxDate` rule).
 */
export const extractVoiceDate = (text: string, now: Date = new Date()): VoiceDateMatch | null => {
  const base = dayjs(now);
  const endOfToday = base.endOf('day');

  // 1. Two days ago ("hôm kia", "hôm trước").
  const twoDaysAgoRe = /(?:^|[\s,;:])(?:hôm\s+kia|hom\s+kia|hôm\s+trước|hom\s+truoc)(?=$|[\s,;.!?])/i;
  const twoDaysMatch = twoDaysAgoRe.exec(text);
  if (twoDaysMatch) {
    const start = twoDaysMatch.index + (twoDaysMatch[0].startsWith(' ') ? 1 : 0);
    return {
      date: formatLocalIso(base.subtract(2, 'day').hour(12).minute(0).second(0)),
      cleanedText: stripSpan(text, start, twoDaysMatch.index + twoDaysMatch[0].length),
    };
  }

  // 2. Yesterday ("hôm qua", "sáng/trưa/chiều/tối qua", "yesterday").
  const yesterdayRe =
    /(?:^|[\s,;:])(?:hôm\s+qua|hom\s+qua|sáng\s+qua|sang\s+qua|trưa\s+qua|trua\s+qua|chiều\s+qua|chieu\s+qua|tối\s+qua|toi\s+qua|yesterday)(?=$|[\s,;.!?])/i;
  const yesterdayMatch = yesterdayRe.exec(text);
  if (yesterdayMatch) {
    const start = yesterdayMatch.index + (yesterdayMatch[0].startsWith(' ') ? 1 : 0);
    return {
      date: formatLocalIso(base.subtract(1, 'day').hour(12).minute(0).second(0)),
      cleanedText: stripSpan(text, start, yesterdayMatch.index + yesterdayMatch[0].length),
    };
  }

  // 3. Today ("hôm nay", "sáng/trưa/chiều/tối nay", "today").
  const todayRe =
    /(?:^|[\s,;:])(?:hôm\s+nay|hom\s+nay|sáng\s+nay|sang\s+nay|trưa\s+nay|trua\s+nay|chiều\s+nay|chieu\s+nay|tối\s+nay|toi\s+nay|today)(?=$|[\s,;.!?])/i;
  const todayMatch = todayRe.exec(text);
  if (todayMatch) {
    const start = todayMatch.index + (todayMatch[0].startsWith(' ') ? 1 : 0);
    return {
      date: formatLocalIso(base),
      cleanedText: stripSpan(text, start, todayMatch.index + todayMatch[0].length),
    };
  }

  // 4. Explicit DD/MM or "ngày DD/MM" (past or today in current year).
  const dayMonthRe = /(?:^|[\s,;:])(?:(?:ng[aà]y|m[uù]ng)\s+)?(\d{1,2})\s*[/-]\s*(\d{1,2})(?=$|[\s,;.!?])/i;
  const dmMatch = dayMonthRe.exec(text);
  if (dmMatch) {
    const day = Number(dmMatch[1]);
    const month = Number(dmMatch[2]);
    const year = base.year();
    if (month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month - 1)) {
      const candidate = base
        .year(year)
        .month(month - 1)
        .date(day)
        .hour(12)
        .minute(0)
        .second(0);
      if (!candidate.isAfter(endOfToday)) {
        const start = dmMatch.index + (dmMatch[0].startsWith(' ') ? 1 : 0);
        return {
          date: formatLocalIso(candidate),
          cleanedText: stripSpan(text, start, dmMatch.index + dmMatch[0].length),
        };
      }
    }
  }

  // 5. Explicit "ngày D" or "mùng D" in the current month (past or today).
  const dayOnlyRe = /(?:^|[\s,;:])(?:ng[aà]y|m[uù]ng)\s+(\d{1,2})(?=$|[\s,;.!?])/i;
  const dMatch = dayOnlyRe.exec(text);
  if (dMatch) {
    const day = Number(dMatch[1]);
    const year = base.year();
    const monthIndex = base.month();
    if (day >= 1 && day <= daysInMonth(year, monthIndex)) {
      const candidate = base.date(day).hour(12).minute(0).second(0);
      if (!candidate.isAfter(endOfToday)) {
        const start = dMatch.index + (dMatch[0].startsWith(' ') ? 1 : 0);
        return {
          date: formatLocalIso(candidate),
          cleanedText: stripSpan(text, start, dMatch.index + dMatch[0].length),
        };
      }
    }
  }

  return null;
};
