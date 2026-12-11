import { describe, expect, it } from 'vitest';
import {
  collectTranslationKeys,
  createTrueLabelI18n,
  LOCALE_METADATA,
  normalizeSupportedLocale,
  resources,
  SUPPORTED_LOCALES,
} from '../index.js';

describe('@truelabel/i18n catalogs & parity checks', () => {
  it('maintains 100% leaf key parity between English and Hindi translation files', () => {
    const enKeys = collectTranslationKeys(resources.en.common as Record<string, unknown>);
    const hiKeys = collectTranslationKeys(resources.hi.common as Record<string, unknown>);

    expect(enKeys.length).toBeGreaterThan(100);
    expect(hiKeys).toEqual(enKeys);
  });

  it('has non-empty Hindi strings for every key and matches interpolation placeholders', () => {
    const placeholderRe = /\{\{(\w+)\}\}/g;
    const flatten = (
      obj: Record<string, unknown>,
      prefix = '',
      out: Record<string, string> = {},
    ): Record<string, string> => {
      for (const [k, v] of Object.entries(obj)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          flatten(v as Record<string, unknown>, key, out);
        } else if (typeof v === 'string') {
          out[key] = v;
        }
      }
      return out;
    };

    const enFlat = flatten(resources.en.common as Record<string, unknown>);
    const hiFlat = flatten(resources.hi.common as Record<string, unknown>);

    for (const [key, enVal] of Object.entries(enFlat)) {
      const hiVal = hiFlat[key];
      expect(hiVal, `Missing Hindi string for ${key}`).toBeTruthy();
      expect(hiVal!.trim().length).toBeGreaterThan(0);

      const enVars = Array.from(enVal.matchAll(placeholderRe), (m) => m[1]).sort();
      const hiVars = Array.from(hiVal!.matchAll(placeholderRe), (m) => m[1]).sort();
      expect(hiVars, `Placeholder mismatch for ${key}`).toEqual(enVars);
    }
  });

  it('switches languages cleanly and preserves regional locale normalization', async () => {
    const i18n = createTrueLabelI18n('en');
    expect(i18n.t('nav.scan')).toBe('Scan');

    await i18n.changeLanguage('hi');
    expect(i18n.t('nav.scan')).toBe('स्कैन');
    expect(i18n.t('product.forYouTitle')).toBe('आपके लिए');

    expect(normalizeSupportedLocale('hi-IN')).toBe('hi');
    expect(normalizeSupportedLocale('en-IN')).toBe('en');
    expect(SUPPORTED_LOCALES).toEqual(['en', 'hi']);
    expect(LOCALE_METADATA.hi.dir).toBe('ltr');
  });
});
