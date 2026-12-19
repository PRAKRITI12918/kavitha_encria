import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import { BookOpen, Check, PenLine, RefreshCw, X } from 'lucide-react';
import { apiClient, ApiError } from '../api/client.js';
import { parseStatusFilter } from '../utils/blogFormatters.js';
import Header from './Header.jsx';
import BlogCard from './BlogCard.jsx';
import LoadingState from './LoadingState.jsx';
import ErrorState from './ErrorState.jsx';
import EmptyState from './EmptyState.jsx';
import ConfirmationDialog from './ConfirmationDialog.jsx';

const FILTERS = [
  { value: 'ALL', label: 'All', emptyTitle: null },
  { value: 'DRAFT', label: 'Draft', emptyTitle: 'No draft blogs.' },
  { value: 'PUBLISHED', label: 'Published', emptyTitle: 'No published blogs.' },
  { value: 'ARCHIVED', label: 'Archived', emptyTitle: 'No archived blogs.' },
];

export default function BlogLibrary() {
  const { openMobileNav } = useOutletContext();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawStatus = searchParams.get('status');
  const activeFilter = parseStatusFilter(rawStatus);

  const [blogs, setBlogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteNotice, setDeleteNotice] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const requestCounterRef = useRef(0);
  const abortControllerRef = useRef(null);
  const deletingIdRef = useRef(null);
  const filterButtonRefs = useRef({});

  // Strip invalid ?status=... params cleanly via replace navigation.
  useEffect(() => {
    if (rawStatus !== null && activeFilter === 'ALL') {
      setSearchParams({}, { replace: true });
    }
  }, [rawStatus, activeFilter, setSearchParams]);

  const fetchBlogs = useCallback(async (filterValue, { silent = false } = {}) => {
    const requestId = ++requestCounterRef.current;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }

    try {
      const data = await apiClient.listBlogs(filterValue, controller.signal);
      if (controller.signal.aborted || requestId !== requestCounterRef.current) {
        return;
      }
      setBlogs(Array.isArray(data) ? data : []);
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
        setLoadError(err?.message || 'Unable to load your writing library.');
      }
    }
  }, []);

  useEffect(() => {
    void fetchBlogs(activeFilter, { silent: false });
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [activeFilter, fetchBlogs]);

  useEffect(() => {
    const handleFocus = () => {
      if (deletingIdRef.current !== null) {
        return;
      }
      void fetchBlogs(activeFilter, { silent: true });
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [activeFilter, fetchBlogs]);

  const selectFilter = (nextFilter) => {
    if (nextFilter === 'ALL') {
      setSearchParams({});
    } else {
      setSearchParams({ status: nextFilter });
    }
  };

  const performDelete = async (target) => {
    if (!target || deletingIdRef.current !== null) return;
    const displayTitle = target.title?.trim() || 'Untitled';

    deletingIdRef.current = target.id;
    setDeletingId(target.id);
    setDeleteNotice(null);
    setLiveAnnouncement('');

    try {
      await apiClient.deleteBlog(target.id);
      setBlogs((prev) => prev.filter((b) => b.id !== target.id));
      setDeleteTarget(null);
      setLiveAnnouncement(`Deleted "${displayTitle}".`);
      requestAnimationFrame(() => {
        filterButtonRefs.current[activeFilter]?.focus();
      });
      void fetchBlogs(activeFilter, { silent: true });
    } catch (err) {
      if (err instanceof ApiError && err.isNotFound) {
        setBlogs((prev) => prev.filter((b) => b.id !== target.id));
        setDeleteTarget(null);
        setDeleteNotice({
          type: 'info',
          message: `"${displayTitle}" was already deleted.`,
        });
        setLiveAnnouncement('');
        requestAnimationFrame(() => {
          filterButtonRefs.current[activeFilter]?.focus();
        });
      } else {
        setDeleteTarget(null);
        setDeleteNotice({
          type: 'error',
          message: err?.message || `Failed to delete "${displayTitle}".`,
          retryTarget: target,
        });
      }
    } finally {
      deletingIdRef.current = null;
      setDeletingId(null);
    }
  };

  const activeFilterMeta = FILTERS.find((f) => f.value === activeFilter) || FILTERS[0];
  const deleteTargetTitle = deleteTarget?.title?.trim() || 'Untitled';

  return (
    <div className="flex-1">
      <Header
        title="Library"
        subtitle="Drafts, published essays, and archived notes"
        onMenuClick={openMobileNav}
        actions={
          <Link
            to="/blogs/new"
            className="kavitha-btn-primary inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium"
          >
            <PenLine className="h-4 w-4" />
            <span>New blog</span>
          </Link>
        }
      />

      <main className="kavitha-page-enter mx-auto max-w-5xl px-5 py-8 sm:px-8">
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>

        <div
          className="mb-6 flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter blogs by status"
        >
          {FILTERS.map((filter) => {
            const isActive = activeFilter === filter.value;
            return (
              <button
                key={filter.value}
                ref={(el) => {
                  filterButtonRefs.current[filter.value] = el;
                }}
                type="button"
                aria-pressed={isActive}
                onClick={() => selectFilter(filter.value)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-sm transition-all duration-150 ${
                  isActive
                    ? 'border-[#BD0000] bg-[#FEF2F2] font-semibold text-[#BD0000]'
                    : 'border-[#E5E5E5] bg-[#FFFFFF] font-medium text-[#0A0A0A] hover:border-[#D4D4D8] hover:bg-[#FAFAFA]'
                }`}
              >
                {isActive && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{filter.label}</span>
              </button>
            );
          })}
        </div>

        {deleteNotice && (
          <div
            role={deleteNotice.type === 'error' ? 'alert' : 'status'}
            className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              deleteNotice.type === 'error'
                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#BD0000]'
                : 'border-[#E5E5E5] bg-[#FFFFFF] text-[#0A0A0A]'
            }`}
          >
            <span>{deleteNotice.message}</span>
            <div className="flex items-center gap-2">
              {deleteNotice.retryTarget && (
                <button
                  type="button"
                  disabled={deletingId !== null}
                  onClick={() => performDelete(deleteNotice.retryTarget)}
                  className="kavitha-btn-secondary inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-[#BD0000] disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDeleteNotice(null)}
                aria-label="Dismiss notice"
                className="rounded-md p-1 text-current opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <LoadingState variant="cards" label="Loading your writing library…" />
        ) : loadError ? (
          <ErrorState
            title="Could not load library"
            message={loadError}
            onRetry={() => fetchBlogs(activeFilter, { silent: false })}
          />
        ) : blogs.length === 0 ? (
          activeFilter === 'ALL' ? (
            <EmptyState
              icon={BookOpen}
              title="Your writing journey starts here"
              description="You haven't written any blogs yet"
              action={
                <Link
                  to="/blogs/new"
                  className="kavitha-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
                >
                  <PenLine className="h-4 w-4" />
                  <span>Write your first blog</span>
                </Link>
              }
            />
          ) : (
            <EmptyState
              icon={BookOpen}
              title={activeFilterMeta.emptyTitle}
              action={
                <button
                  type="button"
                  onClick={() => selectFilter('ALL')}
                  className="kavitha-btn-secondary inline-flex items-center rounded-lg px-4 py-2 text-sm font-medium"
                >
                  Show all blogs
                </button>
              }
            />
          )
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {blogs.map((blog) => (
              <BlogCard
                key={blog.id}
                blog={blog}
                deleting={deletingId === blog.id}
                onRequestDelete={(target) => {
                  setDeleteNotice(null);
                  setDeleteTarget(target);
                }}
              />
            ))}
          </div>
        )}
      </main>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTargetTitle}"?`}
        message="This will permanently remove this blog from your library. This action cannot be undone."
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
