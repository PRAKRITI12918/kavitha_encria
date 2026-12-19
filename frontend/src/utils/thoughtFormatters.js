export const MAX_THOUGHT_CONTENT_LENGTH = 10_000;
export const MAX_THOUGHT_CATEGORY_LENGTH = 60;
export const DEFAULT_THOUGHT_CATEGORY = 'General';

export const DEFAULT_CATEGORY_SUGGESTIONS = [
  'General',
  'Technology',
  'Ideas',
  'Learning',
  'Personal',
  'Research',
  'Inspiration',
];

export function normalizeThoughtContent(rawContent) {
  if (typeof rawContent !== 'string') {
    return '';
  }
  return rawContent.trim();
}

export function normalizeCategoryDisplay(rawCategory) {
  if (typeof rawCategory !== 'string') {
    return DEFAULT_THOUGHT_CATEGORY;
  }
  const collapsed = rawCategory.normalize('NFC').trim().replace(/\s+/g, ' ');
  return collapsed.length > 0 ? collapsed : DEFAULT_THOUGHT_CATEGORY;
}

export function toCategoryKey(rawCategory) {
  if (typeof rawCategory !== 'string') {
    return '';
  }
  const collapsed = rawCategory.normalize('NFC').trim().replace(/\s+/g, ' ');
  return collapsed.toLowerCase();
}

export function mergeCategorySuggestions(serverCategories = []) {
  const seen = new Set();
  const merged = [];

  const addIfUnique = (label) => {
    if (typeof label !== 'string') return;
    const normalized = normalizeCategoryDisplay(label);
    const key = normalized.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(normalized);
    }
  };

  if (Array.isArray(serverCategories)) {
    for (const item of serverCategories) {
      if (item && typeof item.category === 'string') {
        addIfUnique(item.category);
      }
    }
  }

  for (const preset of DEFAULT_CATEGORY_SUGGESTIONS) {
    addIfUnique(preset);
  }

  return merged;
}

export function isThoughtEdited(createdAt, updatedAt) {
  if (!createdAt || !updatedAt) return false;
  const createdMs = new Date(createdAt).getTime();
  const updatedMs = new Date(updatedAt).getTime();
  if (Number.isNaN(createdMs) || Number.isNaN(updatedMs)) {
    return false;
  }
  return updatedMs - createdMs > 60_000;
}

export function summarizeThoughtForDialog(content, maxLen = 48) {
  const clean = normalizeThoughtContent(content).replace(/\s+/g, ' ');
  if (!clean) return 'this thought';
  if (clean.length <= maxLen) return `"${clean}"`;
  return `"${clean.slice(0, maxLen)}…"`;
}
