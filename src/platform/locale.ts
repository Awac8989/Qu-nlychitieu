import {getLocales} from 'react-native-localize';
import {createMmkvPreference, optionalString} from './mmkvPreference';
import {appendErrorLog} from './errorLog';

const DEFAULT_LOCALE_TAG = 'vi-VN';

const localeOverride = createMmkvPreference('user_locale_override', optionalString, null);

interface DeviceLocaleInfo {
  languageTag: string;
  languageCode: string;
  countryCode: string;
  isRTL: boolean;
}

let cachedLocaleInfo: DeviceLocaleInfo | null = null;

/**
 * Returns the device's primary locale info from OS settings, defaulting to vi-VN.
 */
export const getDeviceLocaleInfo = (): DeviceLocaleInfo => {
  if (cachedLocaleInfo) return cachedLocaleInfo;

  try {
    const [primary] = getLocales();
    if (primary) {
      cachedLocaleInfo = {
        languageTag: primary.languageTag,
        languageCode: primary.languageCode,
        countryCode: primary.countryCode ?? 'VN',
        isRTL: primary.isRTL,
      };
      return cachedLocaleInfo;
    }
  } catch (error) {
    appendErrorLog(error, false);
  }

  cachedLocaleInfo = {
    languageTag: DEFAULT_LOCALE_TAG,
    languageCode: 'vi',
    countryCode: 'VN',
    isRTL: false,
  };
  return cachedLocaleInfo;
};

/** Drops cached locale state (tests). @internal test */
export const invalidateLocaleCache = (): void => {
  cachedLocaleInfo = null;
  localeOverride.invalidate();
};

/**
 * Formats numbers, currency and dates with the device's locale (falling back to
 * `vi-VN`), or an explicit override.
 */
export const getFormatLocale = (): string => {
  return localeOverride.get() ?? getDeviceLocaleInfo().languageTag;
};

/** Persists a format locale override (used by formatting tests). @internal test */
export const setLocaleOverride = (locale: string | null): string => {
  localeOverride.set(locale);
  cachedLocaleInfo = null;
  return (locale && locale.split('-')[0]) || 'vi';
};
