import {formatReminderTime, reminderPreference} from '../../../src/platform/reminderPreference';

describe('reminderPreference', () => {
  beforeEach(() => {
    reminderPreference.invalidate();
  });

  it('defaults to disabled at 21:00 and persists updates', () => {
    expect(reminderPreference.get()).toEqual({enabled: false, hour: 21, minute: 0});
    reminderPreference.set({enabled: true, hour: 21, minute: 30});
    reminderPreference.invalidate();
    expect(reminderPreference.get()).toEqual({enabled: true, hour: 21, minute: 30});
  });

  it('formats reminder time with zero padding', () => {
    expect(formatReminderTime(8, 5)).toBe('08:05');
    expect(formatReminderTime(21, 30)).toBe('21:30');
  });
});
