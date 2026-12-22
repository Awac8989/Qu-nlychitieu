import i18n from 'i18next';
import {initReactI18next} from 'react-i18next';
import {setCalendarLabels} from '../platform/dateFormat';
import vi from './locales/vi.json';

const resources = {
  vi: {translation: vi},
} as const;

const syncCalendarLabels = (): void => {
  setCalendarLabels({
    today: i18n.t('calendar.today'),
    tomorrow: i18n.t('calendar.tomorrow'),
    yesterday: i18n.t('calendar.yesterday'),
    lastWeek: i18n.t('calendar.lastWeek'),
  });
};

i18n.on('languageChanged', syncCalendarLabels);

// Pure Vietnamese (vi-VN) single-language bundle: zero remote backend, zero extra locales.
void i18n.use(initReactI18next).init({
  resources,
  lng: 'vi',
  fallbackLng: 'vi',
  interpolation: {escapeValue: false},
  react: {useSuspense: false},
});

syncCalendarLabels();

export {i18n};
