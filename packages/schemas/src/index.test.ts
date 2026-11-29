import { describe, expect, it } from 'vitest';
import { API_VERSION, APP_NAME, ApiErrorSchema } from './index.js';

describe('@truelabel/schemas', () => {
  it('exposes app constants', () => {
    expect(APP_NAME).toBe('TrueLabel');
    expect(API_VERSION).toBe('v1');
  });

  it('validates the standard API error shape', () => {
    const parsed = ApiErrorSchema.safeParse({
      error: { code: 'NOT_FOUND', message: 'Product not found' },
    });
    expect(parsed.success).toBe(true);
  });
});
