import { describe, expect, it } from 'vitest';
import { formatDate, isoDate } from '../../src/lib/format';

describe('formatDate', () => {
  it('formats as day, short month, year', () => {
    expect(formatDate(new Date('2026-11-20T00:00:00Z'))).toBe('20 Nov 2026');
  });

  it('pads single-digit days', () => {
    expect(formatDate(new Date('2026-03-05T00:00:00Z'))).toBe('05 Mar 2026');
  });

  it('uses "Sep", not a locale-dependent "Sept"', () => {
    expect(formatDate(new Date('2026-09-30T00:00:00Z'))).toBe('30 Sep 2026');
  });

  it('abbreviates every month to three letters', () => {
    const months = Array.from({ length: 12 }, (_, month) =>
      formatDate(new Date(Date.UTC(2026, month, 15))).slice(3, 6),
    );
    expect(months).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  });

  it('uses the UTC day even late in the UTC evening', () => {
    expect(formatDate(new Date('2026-11-20T23:59:59Z'))).toBe('20 Nov 2026');
  });
});

describe('isoDate', () => {
  it('returns YYYY-MM-DD in UTC', () => {
    expect(isoDate(new Date('2026-11-20T23:59:59Z'))).toBe('2026-11-20');
  });
});
