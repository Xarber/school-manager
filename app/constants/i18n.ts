import { getLocales } from 'expo-localization';
import { I18n } from 'i18n-js';
import { LocaleConfig } from 'react-native-calendars';

import en from '@/locales/en.json';
import it from '@/locales/it.json';

export const localeMap: Record<string, string> = {
  en: 'en-GB',
  it: 'it-IT',
};

export const translations = {
  en,
  it,
};

const i18n = new I18n(translations);

export const systemLocale = getLocales()[0]?.languageCode ?? 'en';
let currentLocale = systemLocale;

export const setLocale = (locale: string) => {
  currentLocale = locale;
  i18n.locale = locale;
  LocaleConfig.locales[locale] = i18n.t("components.calendar.localeconfig");
  LocaleConfig.defaultLocale = locale;
};

export const getLocale = () => currentLocale;

i18n.enableFallback = true;
i18n.defaultLocale = 'en';
setLocale(currentLocale);

export default i18n;