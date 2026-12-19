import { describe, expect, it } from 'vitest';
import {
  collapseExcerpt,
  formatRelativeDate,
  formatWordCount,
  parseStatusFilter,
} from './blogFormatters.js';

describe('parseStatusFilter', () => {
  it('accepts valid uppercase blog statuses', () => {
    expect(parseStatusFilter('DRAFT')).toBe('DRAFT');
    expect(parseStatusFilter('PUBLISHED')).toBe('PUBLISHED');
    expect(parseStatusFilter('ARCHIVED')).toBe('ARCHIVED');
  });

  it('falls back to ALL for null, empty, or invalid values', () => {
    expect(parseStatusFilter(null)).toBe('ALL');
    expect(parseStatusFilter(undefined)).toBe('ALL');
    expect(parseStatusFilter('')).toBe('ALL');
    expect(parseStatusFilter('banana')).toBe('ALL');
    expect(parseStatusFilter('draft')).toBe('ALL');
  });
});

describe('formatRelativeDate', () => {
  const now = new Date('2026-12-06T12:00:00Z');

  it('returns Just now under 60 seconds', () => {
    const thirtySecondsAgo = new Date('2026-12-06T11:59:30Z');
    const result = formatRelativeDate(thirtySecondsAgo, now);
    expect(result.relative).toBe('Just now');
    expect(result.iso).toBe('2026-12-06T11:59:30.000Z');
    expect(result.full.length).toBeGreaterThan(0);
  });

  it('formats minutes, hours, and yesterday using RelativeTimeFormat auto', () => {
    expect(formatRelativeDate('2026-12-06T11:55:00Z', now).relative).toBe('5 minutes ago');
    expect(formatRelativeDate('2026-12-06T10:00:00Z', now).relative).toBe('2 hours ago');
    expect(formatRelativeDate('2026-12-05T12:00:00Z', now).relative).toBe('yesterday');
  });

  it('handles missing or invalid dates gracefully', () => {
    expect(formatRelativeDate(null, now)).toEqual({
      relative: 'Unknown date',
      full: '',
      iso: undefined,
    });
    expect(formatRelativeDate('not-a-date', now)).toEqual({
      relative: 'Unknown date',
      full: '',
      iso: undefined,
    });
  });
});

describe('collapseExcerpt and formatWordCount', () => {
  it('collapses newlines and repeated whitespace in excerpts', () => {
    expect(collapseExcerpt('  First line\n\nSecond   line\tthird  ')).toBe(
      'First line Second line third'
    );
  });

  it('formats singular and plural word counts', () => {
    expect(formatWordCount(0)).toBe('0 words');
    expect(formatWordCount(1)).toBe('1 word');
    expect(formatWordCount(42)).toBe('42 words');
  });
});
