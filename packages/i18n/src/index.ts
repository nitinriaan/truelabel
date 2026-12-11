import i18next, { type i18n as I18nInstance } from 'i18next';
import enCommon from './locales/en/common.json' with { type: 'json' };
import hiCommon from './locales/hi/common.json' with { type: 'json' };

export const SUPPORTED_LOCALES = ['en', 'hi'] as const;
export const PLANNED_LOCALES = ['te', 'ta', 'bn', 'mr', 'kn', 'gu'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export interface LocaleMetadata {
  code: SupportedLocale;
  label: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
}

export const LOCALE_METADATA: Record<SupportedLocale, LocaleMetadata> = {
  en: { code: 'en', label: 'English', nativeLabel: 'EN', dir: 'ltr' },
  hi: { code: 'hi', label: 'Hindi', nativeLabel: 'हिं', dir: 'ltr' },
};

export const LOCALE_STORAGE_KEY = 'truelabel:locale:v1';

export const resources = {
  en: { common: enCommon },
  hi: { common: hiCommon },
} as const;

export function normalizeSupportedLocale(raw: string | null | undefined): SupportedLocale {
  if (!raw) return 'en';
  const base = raw.trim().toLowerCase().split(/[-_]/)[0];
  return base === 'hi' ? 'hi' : 'en';
}

export function createTrueLabelI18n(initialLocale: SupportedLocale = 'en'): I18nInstance {
  const instance = i18next.createInstance();
  void instance.init({
    lng: initialLocale,
    fallbackLng: 'en',
    ns: ['common'],
    defaultNS: 'common',
    resources,
    interpolation: {
      escapeValue: false,
    },
  });
  return instance;
}

/**
 * Helper to recursively collect leaf dot-paths in a translation dictionary
 * so tests and CI can verify 100% key parity across locales.
 */
export function collectTranslationKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectTranslationKeys(v as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}
