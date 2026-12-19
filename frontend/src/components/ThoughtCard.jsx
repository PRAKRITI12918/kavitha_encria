import { useRef, useState } from 'react';
import { Check, Loader2, Pencil, Trash2, X } from 'lucide-react';
import { formatRelativeDate } from '../utils/blogFormatters.js';
import {
  isThoughtEdited,
  MAX_THOUGHT_CATEGORY_LENGTH,
  MAX_THOUGHT_CONTENT_LENGTH,
  normalizeCategoryDisplay,
  normalizeThoughtContent,
  summarizeThoughtForDialog,
} from '../utils/thoughtFormatters.js';

export default function ThoughtCard({
  thought,
  suggestions,
  deleting = false,
  onSaveEdit,
  onRequestDelete,
}) {
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(thought.content || '');
  const [editCategory, setEditCategory] = useState(thought.category || 'General');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const editButtonRef = useRef(null);

  const { relative, full, iso } = formatRelativeDate(thought.createdAt);
  const edited = isThoughtEdited(thought.createdAt, thought.updatedAt);
  const shortLabel = summarizeThoughtForDialog(thought.content, 32);

  const beginEdit = () => {
    setEditContent(thought.content || '');
    setEditCategory(thought.category || 'General');
    setEditError('');
    setEditing(true);
  };

  const cancelEdit = () => {
    if (saving) return;
    setEditing(false);
    setEditError('');
    requestAnimationFrame(() => {
      editButtonRef.current?.focus();
    });
  };

  const normalizedContent = normalizeThoughtContent(editContent);
  const contentLength = normalizedContent.length;
  const isContentOverLimit = contentLength > MAX_THOUGHT_CONTENT_LENGTH;
  const isContentEmpty = contentLength === 0;

  const normalizedCategory = normalizeCategoryDisplay(editCategory);
  const isCategoryOverLimit = normalizedCategory.length > MAX_THOUGHT_CATEGORY_LENGTH;

  const canSave = !saving && !isContentEmpty && !isContentOverLimit && !isCategoryOverLimit;

  const contentHelpId = `edit-thought-content-help-${thought.id}`;
  const contentErrorId = `edit-thought-content-error-${thought.id}`;
  const submitErrorId = `edit-thought-submit-error-${thought.id}`;
  const categoryErrorId = `edit-thought-category-error-${thought.id}`;
  const categorySuggestionsId = Array.isArray(suggestions)
    ? `edit-thought-category-suggestions-${thought.id}`
    : 'thought-category-suggestions';

  const editContentDescribedBy = [
    contentHelpId,
    isContentOverLimit ? contentErrorId : null,
    editError ? submitErrorId : null,
  ]
    .filter(Boolean)
    .join(' ');

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!canSave) return;

    setSaving(true);
    setEditError('');
    try {
      const saved = await onSaveEdit(thought.id, {
        content: normalizedContent,
        category: normalizedCategory,
      });
      setEditing(false);
      if (saved !== null) {
        requestAnimationFrame(() => {
          if (editButtonRef.current?.isConnected) {
            editButtonRef.current.focus();
          }
        });
      }
    } catch (err) {
      setEditError(err?.message || 'Unable to update thought. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleEditKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancelEdit();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleSave();
    }
  };

  if (editing) {
    return (
      <article className="rounded-xl border border-[#BD0000] bg-[#FFFFFF] p-5 shadow-[0_4px_14px_-4px_rgba(10,10,10,0.08)]">
        <form onSubmit={handleSave} onKeyDown={handleEditKeyDown} className="space-y-3.5">
          <div>
            <label
              htmlFor={`edit-thought-content-${thought.id}`}
              className="block text-xs font-medium text-[#4A4A4F]"
            >
              Edit thought
            </label>
            <textarea
              id={`edit-thought-content-${thought.id}`}
              value={editContent}
              onChange={(e) => {
                setEditContent(e.target.value);
                if (editError) setEditError('');
              }}
              rows={3}
              autoFocus
              aria-required="true"
              aria-invalid={isContentOverLimit || Boolean(editError)}
              aria-describedby={editContentDescribedBy}
              className="kavitha-input mt-1.5 w-full resize-y rounded-lg px-3 py-2 text-sm leading-relaxed"
            />
            <div className="mt-1 flex items-center justify-between text-xs">
              <span id={contentHelpId} className="text-[#71717A]">
                Esc to cancel · Ctrl+Enter to save
              </span>
              <span className={isContentOverLimit ? 'font-semibold text-[#BD0000]' : 'text-[#71717A]'}>
                {contentLength.toLocaleString()} / 10,000
              </span>
            </div>
            {isContentOverLimit && (
              <p id={contentErrorId} role="alert" className="mt-1 text-xs font-medium text-[#BD0000]">
                Thought exceeds the 10,000 character limit.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1 sm:max-w-xs">
              <label
                htmlFor={`edit-thought-category-${thought.id}`}
                className="block text-xs font-medium text-[#4A4A4F]"
              >
                Category
              </label>
              <input
                id={`edit-thought-category-${thought.id}`}
                type="text"
                list={categorySuggestionsId}
                value={editCategory}
                onChange={(e) => {
                  setEditCategory(e.target.value);
                  if (editError) setEditError('');
                }}
                aria-invalid={isCategoryOverLimit}
                aria-describedby={isCategoryOverLimit ? categoryErrorId : undefined}
                placeholder="General"
                className="kavitha-input mt-1 w-full rounded-lg px-3 py-1.5 text-sm"
              />
              {Array.isArray(suggestions) && (
                <datalist id={categorySuggestionsId}>
                  {suggestions.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              )}
              {isCategoryOverLimit && (
                <p id={categoryErrorId} role="alert" className="mt-1 text-xs font-medium text-[#BD0000]">
                  Category must be 60 characters or fewer.
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={cancelEdit}
                className="kavitha-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
              <button
                type="submit"
                disabled={!canSave}
                className="kavitha-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-45"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Save</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {editError && (
            <p id={submitErrorId} role="alert" className="text-xs font-medium text-[#BD0000]">
              {editError}
            </p>
          )}
        </form>
      </article>
    );
  }

  return (
    <article className="kavitha-card rounded-xl p-5 transition-all duration-150 hover:border-[#D4D4D8] hover:shadow-[0_4px_14px_-4px_rgba(10,10,10,0.06)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex max-w-full items-center rounded-full border border-[#E5E5E5] bg-[#FAFAFA] px-2.5 py-0.5 text-xs font-medium text-[#0A0A0A] [overflow-wrap:anywhere]">
            {thought.category}
          </span>
          <time
            dateTime={iso}
            title={full || undefined}
            className="text-xs text-[#71717A]"
          >
            {relative}
          </time>
          {edited && <span className="text-xs italic text-[#71717A]">Edited</span>}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            ref={editButtonRef}
            type="button"
            disabled={deleting}
            onClick={beginEdit}
            aria-label={`Edit thought ${shortLabel}`}
            title="Edit thought"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4A4A4F] transition-colors hover:bg-[#FAFAFA] hover:text-[#0A0A0A] disabled:opacity-40"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={deleting}
            onClick={() => onRequestDelete(thought)}
            aria-label={`Delete thought ${shortLabel}`}
            title="Delete thought"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4A4A4F] transition-colors hover:bg-[#FEF2F2] hover:text-[#BD0000] disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-[#0A0A0A]">
        {thought.content}
      </p>
    </article>
  );
}
