import {
  LOCALE_METADATA,
  LOCALE_STORAGE_KEY,
  normalizeSupportedLocale,
  resources,
  type SupportedLocale,
} from '@truelabel/i18n';
import i18next, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { loadUserProfile, saveUserProfile } from './profile-store.js';

export function getInitialAppLocale(): SupportedLocale {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved) return normalizeSupportedLocale(saved);
    const profileLang = loadUserProfile().language;
    if (profileLang) return normalizeSupportedLocale(profileLang);
    return normalizeSupportedLocale(window.navigator?.language);
  } catch {
    return 'en';
  }
}

export function applyDocumentLocale(locale: SupportedLocale): void {
  if (typeof document === 'undefined') return;
  const meta = LOCALE_METADATA[locale];
  document.documentElement.lang = meta.code;
  document.documentElement.dir = meta.dir;
}

const initialLocale = getInitialAppLocale();
export const appI18n: I18nInstance = i18next.createInstance();
void appI18n.use(initReactI18next).init({
  lng: initialLocale,
  fallbackLng: 'en',
  ns: ['common'],
  defaultNS: 'common',
  resources,
  interpolation: {
    escapeValue: false,
  },
});
applyDocumentLocale(initialLocale);

export async function changeAppLocale(locale: SupportedLocale): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage quota errors cleanly.
    }
  }
  applyDocumentLocale(locale);
  const currentProfile = loadUserProfile();
  if (currentProfile.language !== locale) {
    saveUserProfile({ ...currentProfile, language: locale });
  }
  await appI18n.changeLanguage(locale);
}
