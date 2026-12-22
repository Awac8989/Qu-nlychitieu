import {createMmkvPreference} from './mmkvPreference';
import {StorageService} from './storage';

export interface ReminderConfig {
  enabled: boolean;
  hour: number;
  minute: number;
}

const DEFAULT_REMINDER: ReminderConfig = {enabled: false, hour: 21, minute: 0};

const reminderForm = {
  read: (key: string): ReminderConfig | undefined => {
    const raw = StorageService.getItemSync(key);
    if (!raw) {
      return undefined;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<ReminderConfig>;
      if (typeof parsed.enabled === 'boolean' && typeof parsed.hour === 'number' && typeof parsed.minute === 'number') {
        return {
          enabled: parsed.enabled,
          hour: Math.min(Math.max(Math.round(parsed.hour), 0), 23),
          minute: Math.min(Math.max(Math.round(parsed.minute), 0), 59),
        };
      }
      return undefined;
    } catch {
      return undefined;
    }
  },
  write: (key: string, value: ReminderConfig): void => {
    StorageService.setItemSync(key, JSON.stringify(value));
  },
};

export const reminderPreference = createMmkvPreference('dailyReminder', reminderForm, DEFAULT_REMINDER);

export const formatReminderTime = (hour: number, minute: number): string =>
  `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
