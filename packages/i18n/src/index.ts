// Phase 9 will wire full English and Hindi translations plus multi-language structure.
export const SUPPORTED_LOCALES = ['en', 'hi'] as const;
export const PLANNED_LOCALES = ['te', 'ta', 'bn', 'mr', 'kn', 'gu'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
