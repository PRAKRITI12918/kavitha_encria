import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useOutletContext, useSearchParams } from 'react-router';
import { Lightbulb, RefreshCw, Sparkles, X } from 'lucide-react';
import { apiClient, ApiError } from '../api/client.js';
import {
  mergeCategorySuggestions,
  summarizeThoughtForDialog,
  toCategoryKey,
} from '../utils/thoughtFormatters.js';
import Header from './Header.jsx';
import ThoughtCapture from './ThoughtCapture.jsx';
import ThoughtFilters from './ThoughtFilters.jsx';
import ThoughtCard from './ThoughtCard.jsx';
import LoadingState from './LoadingState.jsx';
import ErrorState from './ErrorState.jsx';
import EmptyState from './EmptyState.jsx';
import ConfirmationDialog from './ConfirmationDialog.jsx';

export default function ThoughtPage() {
  const { openMobileNav } = useOutletContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const rawCategory = searchParams.get('category');
  const activeCategory = rawCategory && rawCategory.trim().length > 0 ? rawCategory.trim() : null;

  const [thoughts, setThoughts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [notice, setNotice] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState({ message: '', seq: 0 });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const captureRef = useRef(null);
  const requestCounterRef = useRef(0);
  const abortControllerRef = useRef(null);
  const deletingIdRef = useRef(null);
  const liveSeqRef = useRef(0);
  const filterButtonRefs = useRef({});

  const announcePolite = useCallback((message) => {
    liveSeqRef.current += 1;
    setLiveAnnouncement({ message, seq: liveSeqRef.current });
  }, []);

  const clearPoliteAnnouncement = useCallback(() => {
    setLiveAnnouncement((prev) => (prev.message ? { message: '', seq: prev.seq } : prev));
  }, []);

  // Focus capture textarea when navigated from Sidebar "Capture thought" action.
  useEffect(() => {
    if (location.state?.focusCaptureToken) {
      captureRef.current?.focusTextarea();
    }
  }, [location.state?.focusCaptureToken]);

  const fetchAll = useCallback(async (categoryFilter, { silent = false } = {}) => {
    const requestId = ++requestCounterRef.current;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }

    try {
      const [thoughtsData, categoriesData] = await Promise.all([
        apiClient.listThoughts(categoryFilter || 'ALL', controller.signal),
        apiClient.listThoughtCategories(controller.signal),
      ]);
      if (controller.signal.aborted || requestId !== requestCounterRef.current) {
        return;
      }
      setThoughts(Array.isArray(thoughtsData) ? thoughtsData : []);
      setCategories(Array.isArray(categoriesData) ? categoriesData : []);
      setLoadError(null);
      setLoading(false);
    } catch (err) {
      if (
        err?.name === 'AbortError' ||
        controller.signal.aborted ||
        requestId !== requestCounterRef.current
      ) {
        return;
      }
      if (!silent) {
        setLoading(false);
        setLoadError(err?.message || 'Unable to load your thoughts.');
      }
    }
  }, []);

  const refreshCategoriesOnly = useCallback(async () => {
    try {
      const categoriesData = await apiClient.listThoughtCategories();
      if (Array.isArray(categoriesData)) {
        setCategories(categoriesData);
      }
    } catch {
      // Keep existing category counts if background count refresh fails.
    }
  }, []);

  useEffect(() => {
    void fetchAll(activeCategory, { silent: false });
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [activeCategory, fetchAll]);

  useEffect(() => {
    const handleFocus = () => {
      if (deletingIdRef.current !== null) {
        return;
      }
      void fetchAll(activeCategory, { silent: true });
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [activeCategory, fetchAll]);

  const selectCategory = (nextCategory) => {
    setNotice(null);
    clearPoliteAnnouncement();
    if (!nextCategory) {
      setSearchParams({});
    } else {
      setSearchParams({ category: nextCategory });
    }
  };

  const handleCreateThought = async ({ content, category }) => {
    const created = await apiClient.createThought({ content, category });
    const matchesActiveFilter =
      !activeCategory || toCategoryKey(created.category) === toCategoryKey(activeCategory);

    if (matchesActiveFilter) {
      setThoughts((prev) => [created, ...prev]);
      setNotice(null);
      announcePolite(`Thought saved in ${created.category}.`);
    } else {
      clearPoliteAnnouncement();
      setNotice({ type: 'info', message: `Saved to ${created.category}` });
    }

    void refreshCategoriesOnly();
    return created;
  };

  const handleSaveEdit = async (thoughtId, { content, category }) => {
    try {
      const updated = await apiClient.updateThought(thoughtId, { content, category });
      const matchesActiveFilter =
        !activeCategory || toCategoryKey(updated.category) === toCategoryKey(activeCategory);

      if (matchesActiveFilter) {
        setThoughts((prev) => prev.map((t) => (t.id === thoughtId ? updated : t)));
        announcePolite(`Updated thought in ${updated.category}.`);
      } else {
        setThoughts((prev) => prev.filter((t) => t.id !== thoughtId));
        clearPoliteAnnouncement();
        setNotice({ type: 'info', message: `Moved to ${updated.category}` });
      }

      void refreshCategoriesOnly();
      return updated;
    } catch (err) {
      if (err instanceof ApiError && err.isNotFound) {
        setThoughts((prev) => prev.filter((t) => t.id !== thoughtId));
        clearPoliteAnnouncement();
        setNotice({ type: 'info', message: 'This thought was deleted elsewhere' });
        void refreshCategoriesOnly();
        return null;
      }
      throw err;
    }
  };

  const performDelete = async (target) => {
    if (!target || deletingIdRef.current !== null) return;
    deletingIdRef.current = target.id;
    setDeletingId(target.id);
    setNotice(null);
    clearPoliteAnnouncement();

    const summary = summarizeThoughtForDialog(target.content, 32);

    try {
      await apiClient.deleteThought(target.id);
      setThoughts((prev) => prev.filter((t) => t.id !== target.id));
      setDeleteTarget(null);
      announcePolite(`Deleted ${summary}.`);
      requestAnimationFrame(() => {
        const focusTarget =
          (activeCategory && filterButtonRefs.current[activeCategory]) ||
          filterButtonRefs.current.__ALL__;
        focusTarget?.focus();
      });
      void fetchAll(activeCategory, { silent: true });
    } catch (err) {
      if (err instanceof ApiError && err.isNotFound) {
        setThoughts((prev) => prev.filter((t) => t.id !== target.id));
        setDeleteTarget(null);
        clearPoliteAnnouncement();
        setNotice({ type: 'info', message: `Thought ${summary} was already deleted.` });
        void refreshCategoriesOnly();
        requestAnimationFrame(() => {
          const focusTarget =
            (activeCategory && filterButtonRefs.current[activeCategory]) ||
            filterButtonRefs.current.__ALL__;
          focusTarget?.focus();
        });
      } else {
        setDeleteTarget(null);
        clearPoliteAnnouncement();
        setNotice({
          type: 'error',
          message: err?.message || `Failed to delete ${summary}.`,
          retryTarget: target,
        });
      }
    } finally {
      deletingIdRef.current = null;
      setDeletingId(null);
    }
  };

  const totalCount = useMemo(
    () => categories.reduce((sum, item) => sum + (Number(item.count) || 0), 0),
    [categories]
  );

  const suggestions = useMemo(() => mergeCategorySuggestions(categories), [categories]);
  const deleteSummary = deleteTarget ? summarizeThoughtForDialog(deleteTarget.content) : 'this thought';

  return (
    <div className="flex-1">
      <Header
        title="Thought Collection"
        subtitle="Capture ideas before they disappear."
        onMenuClick={openMobileNav}
      />

      <main className="kavitha-page-enter mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8">
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveAnnouncement.message ? (
            <span key={liveAnnouncement.seq}>{liveAnnouncement.message}</span>
          ) : null}
        </div>

        <ThoughtCapture
          ref={captureRef}
          activeCategory={activeCategory}
          suggestions={suggestions}
          onCreateThought={handleCreateThought}
        />

        <ThoughtFilters
          categories={categories}
          totalCount={totalCount}
          activeCategory={activeCategory}
          onSelectCategory={selectCategory}
          filterButtonRefs={filterButtonRefs}
        />

        {notice && (
          <div
            role={notice.type === 'error' ? 'alert' : 'status'}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              notice.type === 'error'
                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#BD0000]'
                : 'border-[#E5E5E5] bg-[#FFFFFF] text-[#0A0A0A]'
            }`}
          >
            <span>{notice.message}</span>
            <div className="flex items-center gap-2">
              {notice.retryTarget && (
                <button
                  type="button"
                  disabled={deletingId !== null}
                  onClick={() => performDelete(notice.retryTarget)}
                  className="kavitha-btn-secondary inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-[#BD0000] disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss notice"
                className="rounded-md p-1 text-current opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <LoadingState variant="cards" count={3} label="Loading your thoughts…" />
        ) : loadError ? (
          <ErrorState
            title="Could not load thoughts"
            message={loadError}
            onRetry={() => fetchAll(activeCategory, { silent: false })}
          />
        ) : thoughts.length === 0 ? (
          activeCategory ? (
            <EmptyState
              icon={Lightbulb}
              title={`No thoughts in ${activeCategory} yet.`}
              action={
                <button
                  type="button"
                  onClick={() => selectCategory(null)}
                  className="kavitha-btn-secondary inline-flex items-center rounded-lg px-4 py-2 text-sm font-medium"
                >
                  Show all thoughts
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={Lightbulb}
              title="Your thoughts start here."
              description="Capture an idea, observation or something you want to explore later."
              action={
                <button
                  type="button"
                  onClick={() => captureRef.current?.focusTextarea()}
                  className="kavitha-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Write a thought</span>
                </button>
              }
            />
          )
        ) : (
          <div className="space-y-4">
            {thoughts.map((thought) => (
              <ThoughtCard
                key={thought.id}
                thought={thought}
                suggestions={suggestions}
                deleting={deletingId === thought.id}
                onSaveEdit={handleSaveEdit}
                onRequestDelete={(target) => {
                  setNotice(null);
                  setDeleteTarget(target);
                }}
              />
            ))}
          </div>
        )}
      </main>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteSummary}?`}
        message="This will permanently remove this thought from your collection. This action cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        busy={deletingId !== null}
        onConfirm={() => performDelete(deleteTarget)}
        onCancel={() => {
          if (deletingId === null) {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
