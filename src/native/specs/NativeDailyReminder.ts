import type {TurboModule} from 'react-native';
import {TurboModuleRegistry} from 'react-native';

/**
 * Android only (100% offline local reminders): schedules inexact AlarmManager
 * wake-ups (no SCHEDULE_EXACT_ALARM permission) and posts local
 * NotificationCompat alerts for daily spending reminders and one-shot debt
 * reminders.
 */
/** @internal codegen — RN codegen reads this to generate NativeDailyReminderSpec. */
export interface Spec extends TurboModule {
  scheduleDaily(hour: number, minute: number, title: string, body: string): Promise<boolean>;
  cancelDaily(): void;
  scheduleOneShot(id: string, triggerAtMillis: number, title: string, body: string): Promise<boolean>;
  cancelOneShot(id: string): void;
}

export default TurboModuleRegistry.get<Spec>('NativeDailyReminder');
