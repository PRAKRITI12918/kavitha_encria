import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import {
  DEFAULT_THOUGHT_CATEGORY,
  MAX_THOUGHT_CATEGORY_LENGTH,
  MAX_THOUGHT_CONTENT_LENGTH,
  normalizeCategoryDisplay,
  normalizeThoughtContent,
} from '../utils/thoughtFormatters.js';

const ThoughtCapture = forwardRef(function ThoughtCapture(
  { activeCategory, suggestions, onCreateThought },
  ref
) {
  const textareaRef = useRef(null);
  const categoryTouchedRef = useRef(false);
  const prevActiveCategoryRef = useRef(activeCategory);

  const [content, setContent] = useState('');
  const [category, setCategory] = useState(activeCategory || DEFAULT_THOUGHT_CATEGORY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useImperativeHandle(
    ref,
    () => ({
      focusTextarea() {
        textareaRef.current?.focus();
      },
    }),
    []
  );

  // Sync category to active filter only when the filter itself changes and user has not customized category.
  useEffect(() => {
    if (prevActiveCategoryRef.current !== activeCategory) {
      prevActiveCategoryRef.current = activeCategory;
      if (!categoryTouchedRef.current) {
        setCategory(activeCategory || DEFAULT_THOUGHT_CATEGORY);
      }
    }
  }, [activeCategory]);

  const normalizedContent = normalizeThoughtContent(content);
  const contentLength = normalizedContent.length;
  const isContentOverLimit = contentLength > MAX_THOUGHT_CONTENT_LENGTH;
  const isContentEmpty = contentLength === 0;

  const normalizedCategory = normalizeCategoryDisplay(category);
  const isCategoryOverLimit = normalizedCategory.length > MAX_THOUGHT_CATEGORY_LENGTH;

  const canSave = !saving && !isContentEmpty && !isContentOverLimit && !isCategoryOverLimit;

  const contentDescribedBy = [
    'thought-capture-content-help',
    isContentOverLimit ? 'thought-capture-content-error' : null,
    error ? 'thought-capture-submit-error' : null,
  ]
    .filter(Boolean)
    .join(' ');

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!canSave) return;

    setSaving(true);
    setError('');
    try {
      const saved = await onCreateThought({
        content: normalizedContent,
        category: normalizedCategory,
      });
      setContent('');
      setCategory(activeCategory || saved?.category || normalizedCategory);
      categoryTouchedRef.current = false;
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    } catch (err) {
      setError(err?.message || 'Unable to save thought. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = () => {
    setContent('');
    setError('');
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <section
      aria-label="Capture thought"
      className="kavitha-card rounded-xl border-l-2 border-l-[#BD0000] p-5"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="thought-capture-content"
            className="block text-xs font-semibold uppercase tracking-wider text-[#4A4A4F]"
          >
            Capture a thought
          </label>
          <textarea
            ref={textareaRef}
            id="thought-capture-content"
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              if (error) setError('');
            }}
            onKeyDown={handleKeyDown}
            autoFocus
            rows={3}
            aria-required="true"
            aria-invalid={isContentOverLimit || Boolean(error)}
            aria-describedby={contentDescribedBy}
            placeholder="Jot down an observation, spark, or question…"
            className="kavitha-input mt-2 w-full resize-y rounded-lg px-3.5 py-2.5 text-sm leading-relaxed"
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span id="thought-capture-content-help" className="text-[#71717A]">
              Press Ctrl+Enter (or Cmd+Enter) to save
            </span>
            <span
              className={
                isContentOverLimit
                  ? 'font-semibold text-[#BD0000]'
                  : contentLength >= 9000
                  ? 'font-medium text-[#0A0A0A]'
                  : 'text-[#71717A]'
              }
            >
              {contentLength.toLocaleString()} / 10,000
            </span>
          </div>
          {isContentOverLimit && (
            <p
              id="thought-capture-content-error"
              role="alert"
              className="mt-1 text-xs font-medium text-[#BD0000]"
            >
              Thought exceeds the 10,000 character limit. Trim it before saving.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <label
              htmlFor="thought-capture-category"
              className="block text-xs font-medium text-[#4A4A4F]"
            >
              Category
            </label>
            <input
              id="thought-capture-category"
              type="text"
              list="thought-category-suggestions"
              value={category}
              onChange={(e) => {
                categoryTouchedRef.current = true;
                setCategory(e.target.value);
                if (error) setError('');
              }}
              onKeyDown={handleKeyDown}
              aria-invalid={isCategoryOverLimit}
              aria-describedby={isCategoryOverLimit ? 'thought-capture-category-error' : undefined}
              placeholder="General"
              className="kavitha-input mt-1 w-full rounded-lg px-3 py-2 text-sm"
            />
            <datalist id="thought-category-suggestions">
              {suggestions.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
            {isCategoryOverLimit && (
              <p
                id="thought-capture-category-error"
                role="alert"
                className="mt-1 text-xs font-medium text-[#BD0000]"
              >
                Category must be 60 characters or fewer.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleClear}
              disabled={saving || content.length === 0}
              className="kavitha-btn-secondary rounded-lg px-3.5 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45"
            >
              Clear
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="kavitha-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Save thought</span>
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <p
            id="thought-capture-submit-error"
            role="alert"
            className="text-xs font-medium text-[#BD0000]"
          >
            {error}
          </p>
        )}
      </form>
    </section>
  );
});

export default ThoughtCapture;
