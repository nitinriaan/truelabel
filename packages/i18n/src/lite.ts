import enCommon from './locales/en/common.json' with { type: 'json' };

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

export function normalizeSupportedLocale(raw: string | null | undefined): SupportedLocale {
  if (!raw) return 'en';
  const base = raw.trim().toLowerCase().split(/[-_]/)[0];
  return base === 'hi' ? 'hi' : 'en';
}

export const defaultEnResource = enCommon;

export async function loadLocaleBundle(locale: SupportedLocale): Promise<Record<string, unknown>> {
  if (locale === 'hi') {
    const mod = await import('./locales/hi/common.json', { with: { type: 'json' } });
    return mod.default as Record<string, unknown>;
  }
  return enCommon as Record<string, unknown>;
}
