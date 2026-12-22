import {PermissionsAndroid, Platform} from 'react-native';
import NativeDailyReminder from '../native/specs/NativeDailyReminder';

/**
 * The only UI-layer gateway to NativeDailyReminder (allowed by
 * .dependency-cruiser.cjs `native-gateway`). Keeps reminders 100% offline.
 */
export const requestReminderPermission = async (): Promise<boolean> => {
  if (Platform.OS !== 'android') {
    return true;
  }
  if (typeof Platform.Version === 'number' && Platform.Version < 33) {
    return true;
  }
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (!permission) {
    return true;
  }
  try {
    const already = await PermissionsAndroid.check(permission);
    if (already) {
      return true;
    }
    const result = await PermissionsAndroid.request(permission);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
};

export const scheduleDailyReminder = async (
  hour: number,
  minute: number,
  title: string,
  body: string,
): Promise<boolean> => {
  if (!NativeDailyReminder) {
    return true;
  }
  try {
    return await NativeDailyReminder.scheduleDaily(hour, minute, title, body);
  } catch {
    return false;
  }
};

export const cancelDailyReminder = (): void => {
  NativeDailyReminder?.cancelDaily();
};

export const scheduleOneShotReminder = async (
  id: string,
  triggerAtMillis: number,
  title: string,
  body: string,
): Promise<boolean> => {
  if (!NativeDailyReminder) {
    return false;
  }
  if (!id.trim() || !Number.isFinite(triggerAtMillis)) {
    return false;
  }
  try {
    return await NativeDailyReminder.scheduleOneShot(id, triggerAtMillis, title, body);
  } catch {
    return false;
  }
};

export const cancelOneShotReminder = (id: string): void => {
  if (!id.trim()) {
    return;
  }
  NativeDailyReminder?.cancelOneShot(id);
};
