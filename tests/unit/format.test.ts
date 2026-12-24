import { describe, expect, it } from 'vitest';
import { formatDateOnly, formatDateTime, slugify } from '@/utils/format';

describe('format utilities', () => {
  it('slugifies Spanish text with accents and spaces', () => {
    expect(slugify('Congreso Empresarial Bogotá 2026!')).toBe('congreso-empresarial-bogota-2026');
  });

  it('handles null or invalid dates safely', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('invalid-date')).toBe('—');
    expect(formatDateOnly(undefined)).toBe('—');
  });

  it('formats valid ISO dates', () => {
    const res = formatDateTime('2026-10-15T14:30:00Z');
    expect(res).not.toBe('—');
    expect(res.length).toBeGreaterThan(5);
  });
});
