import {
  cancelDailyReminder,
  cancelOneShotReminder,
  scheduleDailyReminder,
  scheduleOneShotReminder,
} from '../../../src/ui/reminderBridge';

const mockSchedule = jest.fn<Promise<boolean>, [number, number, string, string]>(async () => true);
const mockCancel = jest.fn();
const mockScheduleOneShot = jest.fn<Promise<boolean>, [string, number, string, string]>(async () => true);
const mockCancelOneShot = jest.fn<void, [string]>();

const mockNativeModule = {
  scheduleDaily: (hour: number, minute: number, title: string, body: string) => mockSchedule(hour, minute, title, body),
  cancelDaily: () => mockCancel(),
  scheduleOneShot: (id: string, triggerAtMillis: number, title: string, body: string) =>
    mockScheduleOneShot(id, triggerAtMillis, title, body),
  cancelOneShot: (id: string) => mockCancelOneShot(id),
};

let mockCurrentNativeModule: typeof mockNativeModule | null = mockNativeModule;

jest.mock('../../../src/native/specs/NativeDailyReminder', () => ({
  __esModule: true,
  get default() {
    return mockCurrentNativeModule;
  },
}));

describe('reminderBridge', () => {
  beforeEach(() => {
    mockCurrentNativeModule = mockNativeModule;
    mockSchedule.mockClear();
    mockCancel.mockClear();
    mockScheduleOneShot.mockReset();
    mockScheduleOneShot.mockResolvedValue(true);
    mockCancelOneShot.mockClear();
  });

  it('forwards schedule and cancel calls to NativeDailyReminder', async () => {
    await expect(scheduleDailyReminder(21, 0, 'Nhắc', 'Ghi chi tiêu')).resolves.toBe(true);
    expect(mockSchedule).toHaveBeenCalledWith(21, 0, 'Nhắc', 'Ghi chi tiêu');

    cancelDailyReminder();
    expect(mockCancel).toHaveBeenCalledTimes(1);
  });

  it('forwards one-shot schedule and cancel calls to NativeDailyReminder', async () => {
    const triggerAt = 1_798_000_000_000;
    await expect(scheduleOneShotReminder('rem_1', triggerAt, 'Nhắc đòi nợ Nam', '500k')).resolves.toBe(true);
    expect(mockScheduleOneShot).toHaveBeenCalledWith('rem_1', triggerAt, 'Nhắc đòi nợ Nam', '500k');

    cancelOneShotReminder('rem_1');
    expect(mockCancelOneShot).toHaveBeenCalledWith('rem_1');
  });

  it('returns false on invalid one-shot inputs or native errors and skips blank cancels', async () => {
    await expect(scheduleOneShotReminder('   ', 1_798_000_000_000, 'T', 'B')).resolves.toBe(false);
    await expect(scheduleOneShotReminder('rem_1', Number.NaN, 'T', 'B')).resolves.toBe(false);
    await expect(scheduleOneShotReminder('rem_1', Number.POSITIVE_INFINITY, 'T', 'B')).resolves.toBe(false);
    expect(mockScheduleOneShot).not.toHaveBeenCalled();

    mockScheduleOneShot.mockRejectedValueOnce(new Error('boom'));
    await expect(scheduleOneShotReminder('rem_1', 1_798_000_000_000, 'T', 'B')).resolves.toBe(false);

    mockScheduleOneShot.mockResolvedValueOnce(false);
    await expect(scheduleOneShotReminder('rem_past', 1_000, 'T', 'B')).resolves.toBe(false);

    cancelOneShotReminder('   ');
    expect(mockCancelOneShot).not.toHaveBeenCalled();
  });

  it('is null-safe when NativeDailyReminder is absent (iOS / unmocked Jest)', async () => {
    mockCurrentNativeModule = null;

    await expect(scheduleOneShotReminder('rem_ios', 1_798_000_000_000, 'Nhắc', 'Công nợ')).resolves.toBe(false);
    expect(() => cancelOneShotReminder('rem_ios')).not.toThrow();
    expect(mockScheduleOneShot).not.toHaveBeenCalled();
    expect(mockCancelOneShot).not.toHaveBeenCalled();
  });
});
