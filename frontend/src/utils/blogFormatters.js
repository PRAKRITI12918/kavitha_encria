export const VALID_BLOG_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'];

export function parseStatusFilter(rawStatus) {
  if (typeof rawStatus === 'string' && VALID_BLOG_STATUSES.includes(rawStatus)) {
    return rawStatus;
  }
  return 'ALL';
}

export function collapseExcerpt(text) {
  if (typeof text !== 'string') {
    return '';
  }
  return text.replace(/\s+/g, ' ').trim();
}

export function formatWordCount(count) {
  const safeCount = typeof count === 'number' && Number.isFinite(count) && count >= 0 ? count : 0;
  return safeCount === 1 ? '1 word' : `${safeCount} words`;
}

export function formatRelativeDate(dateInput, now = new Date()) {
  if (!dateInput) {
    return { relative: 'Unknown date', full: '', iso: undefined };
  }

  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return { relative: 'Unknown date', full: '', iso: undefined };
  }

  const nowDate = now instanceof Date ? now : new Date(now);
  const diffSeconds = Math.round((date.getTime() - nowDate.getTime()) / 1000);
  const absSeconds = Math.abs(diffSeconds);

  let relative;
  if (absSeconds < 60) {
    relative = 'Just now';
  } else {
    const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
    const units = [
      ['year', 31536000],
      ['month', 2592000],
      ['week', 604800],
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60],
    ];
    relative = 'Just now';
    for (const [unit, secondsInUnit] of units) {
      if (absSeconds >= secondsInUnit) {
        const value = Math.trunc(diffSeconds / secondsInUnit);
        relative = rtf.format(value, unit);
        break;
      }
    }
  }

  const full = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);

  return {
    relative,
    full,
    iso: date.toISOString(),
  };
}
