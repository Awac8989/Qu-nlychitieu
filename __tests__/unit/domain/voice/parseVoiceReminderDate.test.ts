import {extractVoiceReminderDate} from '../../../../src/domain/voice/parseVoiceReminderDate';

// Tuesday, 2026-12-22 09:30:00 local time.
const FIXED_NOW = new Date(2026, 11, 22, 9, 30, 0);

const at = (year: number, monthIndex: number, day: number, hour: number, minute: number = 0): number =>
  new Date(year, monthIndex, day, hour, minute, 0, 0).getTime();

describe('extractVoiceReminderDate', () => {
  describe('tomorrow and day-after-tomorrow (tone-safe vs một & person name Mai)', () => {
    it('parses ngày mai, tomorrow, and time-of-day periods', () => {
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2026-12-23',
        reminderAtMillis: at(2026, 11, 23, 9, 0),
        cleanedText: 'nhắc trả nợ Dũng 500k',
      });
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k sáng mai', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2026-12-23',
        reminderAtMillis: at(2026, 11, 23, 9, 0),
        cleanedText: 'nhắc trả nợ Dũng 500k',
      });
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k trưa mai', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2026-12-23',
        reminderAtMillis: at(2026, 11, 23, 12, 0),
        cleanedText: 'nhắc trả nợ Dũng 500k',
      });
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k chiều mai', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2026-12-23',
        reminderAtMillis: at(2026, 11, 23, 15, 0),
        cleanedText: 'nhắc trả nợ Dũng 500k',
      });
      expect(extractVoiceReminderDate('nhắc trả nợ Dũng 500k tối mai', {now: FIXED_NOW, hasReminderCue: true})).toEqual(
        {
          reminderDate: '2026-12-23',
          reminderAtMillis: at(2026, 11, 23, 20, 0),
          cleanedText: 'nhắc trả nợ Dũng 500k',
        },
      );
      expect(extractVoiceReminderDate('remind pay 500k tomorrow', {now: FIXED_NOW, hasReminderCue: true})).toEqual({
        reminderDate: '2026-12-23',
        reminderAtMillis: at(2026, 11, 23, 9, 0),
        cleanedText: 'remind pay 500k',
      });
    });

    it('guards person name Mai while allowing bare lowercase mai for reminders', () => {
      expect(extractVoiceReminderDate('Cho Mai vay 500k', {now: FIXED_NOW})).toBeNull();
      expect(extractVoiceReminderDate('Chị Mai cho 200k', {now: FIXED_NOW})).toBeNull();
      expect(extractVoiceReminderDate('Mai trả nợ 500k', {now: FIXED_NOW})).toBeNull();

      const bareMai = extractVoiceReminderDate('nhắc trả nợ Dũng 500k mai lúc 8h tối', {
        now: FIXED_NOW,
        hasReminderCue: true,
      });
      expect(bareMai).toEqual({
        reminderDate: '2026-12-23',
        reminderAtMillis: at(2026, 11, 23, 20, 0),
        cleanedText: 'nhắc trả nợ Dũng 500k',
      });
    });

    it('parses ngày mốt / mốt / ngày kia and never collides with một', () => {
      expect(extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày mốt', {now: FIXED_NOW, hasReminderCue: true})).toEqual(
        {
          reminderDate: '2026-12-24',
          reminderAtMillis: at(2026, 11, 24, 9, 0),
          cleanedText: 'nhắc đòi nợ Nam 500k',
        },
      );
      expect(extractVoiceReminderDate('nhắc đòi nợ Nam 500k mốt', {now: FIXED_NOW, hasReminderCue: true})).toEqual({
        reminderDate: '2026-12-24',
        reminderAtMillis: at(2026, 11, 24, 9, 0),
        cleanedText: 'nhắc đòi nợ Nam 500k',
      });
      expect(extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày kia', {now: FIXED_NOW, hasReminderCue: true})).toEqual(
        {
          reminderDate: '2026-12-24',
          reminderAtMillis: at(2026, 11, 24, 9, 0),
          cleanedText: 'nhắc đòi nợ Nam 500k',
        },
      );
      expect(extractVoiceReminderDate('nhac doi no Nam 500k ngay mot', {now: FIXED_NOW, hasReminderCue: true})).toEqual(
        {
          reminderDate: '2026-12-24',
          reminderAtMillis: at(2026, 11, 24, 9, 0),
          cleanedText: 'nhac doi no Nam 500k',
        },
      );

      // Tone-safe against "một" / unaccented "mot".
      expect(extractVoiceReminderDate('một trăm nghìn', {now: FIXED_NOW})).toBeNull();
      expect(extractVoiceReminderDate('cho Nam một triệu', {now: FIXED_NOW})).toBeNull();
      expect(extractVoiceReminderDate('cho nam mot trieu', {now: FIXED_NOW})).toBeNull();
    });
  });

  describe('relative N ngày/tuần/tháng nữa and sau N ngày/tuần/tháng', () => {
    it.each([
      ['nhắc đòi nợ Nam 500k 3 ngày nữa', '2026-12-25', at(2026, 11, 25, 9, 0)],
      ['nhắc đòi nợ Nam 500k ba ngày nữa', '2026-12-25', at(2026, 11, 25, 9, 0)],
      ['nhắc đòi nợ Nam 500k sau 5 ngày', '2026-12-27', at(2026, 11, 27, 9, 0)],
      ['nhắc đòi nợ Nam 500k 2 tuần nữa', '2027-01-05', at(2027, 0, 5, 9, 0)],
      ['nhắc đòi nợ Nam 500k 1 tháng nữa', '2027-01-22', at(2027, 0, 22, 9, 0)],
      ['nhắc đòi nợ Nam 500k một tháng nữa', '2027-01-22', at(2027, 0, 22, 9, 0)],
    ])('parses "%s" → %s', (input, expectedDate, expectedMs) => {
      const result = extractVoiceReminderDate(input, {now: FIXED_NOW, hasReminderCue: true});
      expect(result?.reminderDate).toBe(expectedDate);
      expect(result?.reminderAtMillis).toBe(expectedMs);
      expect(result?.cleanedText).toBe('nhắc đòi nợ Nam 500k');
    });
  });

  describe('weekdays and week/month boundaries', () => {
    it.each([
      ['nhắc đòi nợ Huy 1tr thứ 6', '2026-12-25', at(2026, 11, 25, 9, 0)],
      ['nhắc đòi nợ Huy 1tr thứ sáu', '2026-12-25', at(2026, 11, 25, 9, 0)],
      ['nhắc đòi nợ Huy 1tr t6', '2026-12-25', at(2026, 11, 25, 9, 0)],
      ['nhắc đòi nợ Huy 1tr chủ nhật', '2026-12-27', at(2026, 11, 27, 9, 0)],
      ['nhắc đòi nợ Huy 1tr cn', '2026-12-27', at(2026, 11, 27, 9, 0)],
      ['nhắc đòi nợ Huy 1tr thứ 2', '2026-12-28', at(2026, 11, 28, 9, 0)],
      ['nhắc đòi nợ Huy 1tr thứ 3', '2026-12-29', at(2026, 11, 29, 9, 0)],
      ['nhắc đòi nợ Huy 1tr thứ 2 tuần sau', '2026-12-28', at(2026, 11, 28, 9, 0)],
      ['nhắc đòi nợ Huy 1tr thứ 6 tuần sau', '2027-01-01', at(2027, 0, 1, 9, 0)],
      ['nhắc đòi nợ Huy 1tr chủ nhật tuần sau', '2027-01-03', at(2027, 0, 3, 9, 0)],
      ['nhắc đòi nợ Huy 1tr tuần sau', '2026-12-29', at(2026, 11, 29, 9, 0)],
      ['nhắc đòi nợ Huy 1tr cuối tuần', '2026-12-26', at(2026, 11, 26, 9, 0)],
      ['nhắc đòi nợ Huy 1tr cuối tuần sau', '2027-01-02', at(2027, 0, 2, 9, 0)],
      ['nhắc đòi nợ Huy 1tr cuối tháng', '2026-12-31', at(2026, 11, 31, 9, 0)],
      ['nhắc đòi nợ Huy 1tr cuối tháng sau', '2027-01-31', at(2027, 0, 31, 9, 0)],
      ['nhắc đòi nợ Huy 1tr đầu tháng sau', '2027-01-01', at(2027, 0, 1, 9, 0)],
      ['nhắc đòi nợ Huy 1tr tháng sau', '2027-01-22', at(2027, 0, 22, 9, 0)],
    ])('parses "%s" → %s', (input, expectedDate, expectedMs) => {
      const result = extractVoiceReminderDate(input, {now: FIXED_NOW, hasReminderCue: true});
      expect(result?.reminderDate).toBe(expectedDate);
      expect(result?.reminderAtMillis).toBe(expectedMs);
      expect(result?.cleanedText).toBe('nhắc đòi nợ Huy 1tr');
    });

    it('rolls cuối tháng to next month when today is already month-end past 09:00', () => {
      const monthEndNow = new Date(2026, 11, 31, 10, 0, 0);
      const result = extractVoiceReminderDate('nhắc đòi nợ Nam 500k cuối tháng', {
        now: monthEndNow,
        hasReminderCue: true,
      });
      expect(result?.reminderDate).toBe('2027-01-31');
      expect(result?.reminderAtMillis).toBe(at(2027, 0, 31, 9, 0));
    });
  });

  describe('calendar dates DD/MM[/YYYY] and ngày D / mùng D', () => {
    it('parses future DD/MM and DD/MM/YYYY dates', () => {
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày 25/12', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2026-12-25',
        reminderAtMillis: at(2026, 11, 25, 9, 0),
        cleanedText: 'nhắc đòi nợ Nam 500k',
      });
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày 15/01/2027', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2027-01-15',
        reminderAtMillis: at(2027, 0, 15, 9, 0),
        cleanedText: 'nhắc đòi nợ Nam 500k',
      });
    });

    it('returns null for past DD/MM or ngày D when hasReminderCue is false, and rolls forward when true', () => {
      expect(extractVoiceReminderDate('ngày 15/12 đóng tiền mạng 220k', {now: FIXED_NOW})).toBeNull();
      expect(extractVoiceReminderDate('ngày 15 đóng tiền điện 500k', {now: FIXED_NOW})).toBeNull();

      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày 15/12', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({
        reminderDate: '2027-12-15',
        reminderAtMillis: at(2027, 11, 15, 9, 0),
      });

      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k mùng 5', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({
        reminderDate: '2027-01-05',
        reminderAtMillis: at(2027, 0, 5, 9, 0),
      });

      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày 28', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({
        reminderDate: '2026-12-28',
        reminderAtMillis: at(2026, 11, 28, 9, 0),
      });
    });
  });

  describe('clock times and same-day future times', () => {
    it('combines explicit clock times before or after dates', () => {
      expect(
        extractVoiceReminderDate('Nhắc trả nợ Dũng 500k ngày mai lúc 8h tối', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2026-12-23',
        reminderAtMillis: at(2026, 11, 23, 20, 0),
        cleanedText: 'Nhắc trả nợ Dũng 500k',
      });

      expect(
        extractVoiceReminderDate('Nhắc trả nợ Dũng 500k 8h30 sáng mai', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2026-12-23',
        reminderAtMillis: at(2026, 11, 23, 8, 30),
        cleanedText: 'Nhắc trả nợ Dũng 500k',
      });

      expect(
        extractVoiceReminderDate('Nhắc đòi nợ Huy 1tr thứ 6 lúc 3 giờ rưỡi chiều', {
          now: FIXED_NOW,
          hasReminderCue: true,
        }),
      ).toEqual({
        reminderDate: '2026-12-25',
        reminderAtMillis: at(2026, 11, 25, 15, 30),
        cleanedText: 'Nhắc đòi nợ Huy 1tr',
      });

      expect(
        extractVoiceReminderDate('Nhắc trả nợ Dũng 500k vào lúc 14:15 ngày 25/12', {
          now: FIXED_NOW,
          hasReminderCue: true,
        }),
      ).toEqual({
        reminderDate: '2026-12-25',
        reminderAtMillis: at(2026, 11, 25, 14, 15),
        cleanedText: 'Nhắc trả nợ Dũng 500k',
      });

      expect(
        extractVoiceReminderDate('Nhắc trả nợ Dũng 500k tối mai 8h', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2026-12-23',
        reminderAtMillis: at(2026, 11, 23, 20, 0),
        cleanedText: 'Nhắc trả nợ Dũng 500k',
      });
    });

    it('handles same-day future times only when hasReminderCue is true and never returns <= now', () => {
      expect(extractVoiceReminderDate('Tối nay ăn phở 45k', {now: FIXED_NOW, hasReminderCue: false})).toBeNull();

      const tonight = extractVoiceReminderDate('Nhắc trả nợ Dũng 500k tối nay 8h', {
        now: FIXED_NOW,
        hasReminderCue: true,
      });
      expect(tonight).toEqual({
        reminderDate: '2026-12-22',
        reminderAtMillis: at(2026, 11, 22, 20, 0),
        cleanedText: 'Nhắc trả nợ Dũng 500k',
      });

      const tonightReversed = extractVoiceReminderDate('Nhắc trả nợ Dũng 500k 8h tối nay', {
        now: FIXED_NOW,
        hasReminderCue: true,
      });
      expect(tonightReversed).toEqual({
        reminderDate: '2026-12-22',
        reminderAtMillis: at(2026, 11, 22, 20, 0),
        cleanedText: 'Nhắc trả nợ Dũng 500k',
      });

      // When 20:00 has already passed today (now = 21:00), rolls to tomorrow 20:00 (strictly > now).
      const lateNow = new Date(2026, 11, 22, 21, 0, 0);
      const rolled = extractVoiceReminderDate('Nhắc trả nợ Dũng 500k tối nay 8h', {
        now: lateNow,
        hasReminderCue: true,
      });
      expect(rolled?.reminderDate).toBe('2026-12-23');
      expect(rolled?.reminderAtMillis).toBe(at(2026, 11, 23, 20, 0));
      expect((rolled?.reminderAtMillis ?? 0) > lateNow.getTime()).toBe(true);

      // Bare "sáng nay" at 09:30 (past 09:00) returns null so parseVoiceDate handles it as a past transaction date.
      expect(
        extractVoiceReminderDate('Sáng nay cho Nam vay 500k, nhắc đòi nợ', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();

      // Same-day clock without "nay", bare future "tối nay", bare "hôm nay", and cue-only text.
      expect(extractVoiceReminderDate('Nhắc trả nợ Dũng 500k lúc 20h', {now: FIXED_NOW, hasReminderCue: true})).toEqual(
        {
          reminderDate: '2026-12-22',
          reminderAtMillis: at(2026, 11, 22, 20, 0),
          cleanedText: 'Nhắc trả nợ Dũng 500k',
        },
      );
      expect(extractVoiceReminderDate('Nhắc trả nợ Dũng 500k tối nay', {now: FIXED_NOW, hasReminderCue: true})).toEqual(
        {
          reminderDate: '2026-12-22',
          reminderAtMillis: at(2026, 11, 22, 20, 0),
          cleanedText: 'Nhắc trả nợ Dũng 500k',
        },
      );
      expect(
        extractVoiceReminderDate('Nhắc trả nợ Dũng 500k hôm nay', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();
      expect(extractVoiceReminderDate('Nhắc trả nợ Dũng 500k', {now: FIXED_NOW, hasReminderCue: true})).toBeNull();
    });
  });

  describe('additional periods, AM/PM, calendar ngày D tháng M/sau, and boundary edge cases', () => {
    it('handles blank input and default options', () => {
      expect(extractVoiceReminderDate('   ', {now: FIXED_NOW})).toBeNull();
      expect(extractVoiceReminderDate('ngày mai')).not.toBeNull();
    });

    it('parses AM/PM, noon, 24h evening, leading clock, and ignores invalid clock hours/minutes', () => {
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai 12h am', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderAtMillis: at(2026, 11, 23, 0, 0)});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai 8h am', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderAtMillis: at(2026, 11, 23, 8, 0)});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai 3h pm', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderAtMillis: at(2026, 11, 23, 15, 0)});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai 12h pm', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderAtMillis: at(2026, 11, 23, 12, 0)});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai 20h tối', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderAtMillis: at(2026, 11, 23, 20, 0)});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai 1h trưa', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderAtMillis: at(2026, 11, 23, 13, 0)});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai 12h trưa', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderAtMillis: at(2026, 11, 23, 12, 0)});
      expect(
        extractVoiceReminderDate('8h tối ngày mai nhắc trả nợ Dũng 500k', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2026-12-23', reminderAtMillis: at(2026, 11, 23, 20, 0)});

      // Out-of-range hour (25h) or minute (8h75) falls back to default 09:00.
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai lúc 25h', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderAtMillis: at(2026, 11, 23, 9, 0)});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Dũng 500k ngày mai lúc 8h75', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderAtMillis: at(2026, 11, 23, 9, 0)});
    });

    it('parses sau N tuần/tháng, rejects out-of-range counts, and handles Sunday base weekday', () => {
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k sau 2 tuần', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2027-01-05'});
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k sau 1 tháng', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2027-01-22'});
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k 0 ngày nữa', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k 400 ngày nữa', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k sau 0 ngày', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();

      // Sunday reference date exercises isoWeekday(Sunday) === 7.
      const sundayNow = new Date(2026, 11, 20, 9, 30, 0);
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Huy 1tr thứ 2', {now: sundayNow, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2026-12-21'});
    });

    it('parses ngày D tháng sau, ngày D tháng M, 2-digit years, periods, and clamping', () => {
      expect(
        extractVoiceReminderDate('nhắc trả nợ Nam 500k ngày 5 tháng sau', {now: FIXED_NOW, hasReminderCue: true}),
      ).toEqual({
        reminderDate: '2027-01-05',
        reminderAtMillis: at(2027, 0, 5, 9, 0),
        cleanedText: 'nhắc trả nợ Nam 500k',
      });
      // Clamps Jan 31 + 1 month → Feb 28 with morning period.
      const janNow = new Date(2027, 0, 10, 9, 30, 0);
      expect(
        extractVoiceReminderDate('nhắc trả nợ Nam 500k sáng ngày 31 tháng sau', {now: janNow, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2027-02-28', reminderAtMillis: at(2027, 1, 28, 9, 0)});

      expect(
        extractVoiceReminderDate('nhắc trả nợ Nam 500k ngày 25 tháng 12', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2026-12-25', reminderAtMillis: at(2026, 11, 25, 9, 0)});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Nam 500k chiều ngày 25 tháng 12', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2026-12-25', reminderAtMillis: at(2026, 11, 25, 15, 0)});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Nam 500k ngày 15 tháng 12', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2027-12-15', reminderAtMillis: at(2027, 11, 15, 9, 0)});
      expect(extractVoiceReminderDate('ngày 15 tháng 12 mua đồ 50k', {now: FIXED_NOW})).toBeNull();
      expect(
        extractVoiceReminderDate('nhắc trả nợ Nam 500k ngày 15 tháng 13', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();
      expect(
        extractVoiceReminderDate('nhắc trả nợ Nam 500k ngày 31 tháng 2', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2027-02-28'});
      expect(
        extractVoiceReminderDate('nhắc trả nợ Nam 500k ngày 40', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();

      // DD/MM/YY 2-digit year, period on DD/MM, invalid & past DD/MM/YYYY, Feb 31 clamping.
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày 15/01/27', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2027-01-15'});
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k chiều ngày 25/12', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2026-12-25', reminderAtMillis: at(2026, 11, 25, 15, 0)});
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày 15/01/2020', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày 31/02/2027', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày 15/13/2027', {now: FIXED_NOW, hasReminderCue: true}),
      ).toBeNull();
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k ngày 31/02', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2027-02-28'});
    });

    it('handles cuối tuần rollover, period on boundary, bare Mai guards, and year-9999 overflow', () => {
      // Saturday past 09:00 → cuối tuần rolls to next Saturday.
      const satLate = new Date(2026, 11, 26, 10, 0, 0);
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Huy 1tr cuối tuần', {now: satLate, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2027-01-02'});
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k tối cuối tháng', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2026-12-31', reminderAtMillis: at(2026, 11, 31, 20, 0)});

      // Mid-string capitalized Mai after non-time word is treated as person name; leading lowercase mai is tomorrow.
      expect(extractVoiceReminderDate('trả tiền Mai 500k', {now: FIXED_NOW})).toBeNull();
      expect(
        extractVoiceReminderDate('mai nhắc trả nợ Dũng 500k', {now: FIXED_NOW, hasReminderCue: true}),
      ).toMatchObject({reminderDate: '2026-12-23'});

      // Far-future year rollover past 9999 fails isIsoDay cleanly.
      const year9999End = new Date(9999, 11, 31, 10, 0, 0);
      expect(
        extractVoiceReminderDate('nhắc đòi nợ Nam 500k cuối tháng', {now: year9999End, hasReminderCue: true}),
      ).toBeNull();
    });
  });
});
