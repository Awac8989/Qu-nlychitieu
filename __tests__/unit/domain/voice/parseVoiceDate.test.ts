import {extractVoiceDate} from '../../../../src/domain/voice/parseVoiceDate';

describe('extractVoiceDate', () => {
  const ref = new Date(2026, 11, 22, 10, 0, 0);

  it('parses Vietnamese relative days at start or mid-string', () => {
    expect(extractVoiceDate('hôm nay ăn trưa', ref)).toEqual({
      date: '2026-12-22T10:00:00',
      cleanedText: 'ăn trưa',
    });
    expect(extractVoiceDate('ăn trưa hôm nay', ref)).toEqual({
      date: '2026-12-22T10:00:00',
      cleanedText: 'ăn trưa',
    });
    expect(extractVoiceDate('hôm qua đổ xăng', ref)).toEqual({
      date: '2026-12-21T12:00:00',
      cleanedText: 'đổ xăng',
    });
    expect(extractVoiceDate('đổ xăng hôm qua', ref)).toEqual({
      date: '2026-12-21T12:00:00',
      cleanedText: 'đổ xăng',
    });
    expect(extractVoiceDate('hôm kia mua thuốc', ref)).toEqual({
      date: '2026-12-20T12:00:00',
      cleanedText: 'mua thuốc',
    });
    expect(extractVoiceDate('mua thuốc hôm kia', ref)).toEqual({
      date: '2026-12-20T12:00:00',
      cleanedText: 'mua thuốc',
    });
    expect(extractVoiceDate('hôm qua')).not.toBeNull();
  });

  it('parses DD/MM calendar dates and rejects invalid or future ones', () => {
    expect(extractVoiceDate('đóng tiền mạng ngày 15/12', ref)).toEqual({
      date: '2026-12-15T12:00:00',
      cleanedText: 'đóng tiền mạng',
    });
    expect(extractVoiceDate('ngày 31/2 mua đồ', ref)).toBeNull();
    expect(extractVoiceDate('ngày 15/13 mua đồ', ref)).toBeNull();
    expect(extractVoiceDate('ngày 25/12 mua quà', ref)).toBeNull();
  });

  it('parses day-only ngày D / mùng D in current month and rejects invalid or future days', () => {
    expect(extractVoiceDate('ngày 5 ăn phở', ref)).toEqual({
      date: '2026-12-05T12:00:00',
      cleanedText: 'ăn phở',
    });
    expect(extractVoiceDate('ăn phở mùng 5', ref)).toEqual({
      date: '2026-12-05T12:00:00',
      cleanedText: 'ăn phở',
    });
    expect(extractVoiceDate('ngày 25 ăn phở', ref)).toBeNull();
    expect(extractVoiceDate('ngày 35 ăn phở', ref)).toBeNull();
    expect(extractVoiceDate('ngày 0 ăn phở', ref)).toBeNull();
  });
});
