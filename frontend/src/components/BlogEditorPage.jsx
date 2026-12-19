import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, useLocation, useNavigate, useOutletContext, useParams } from 'react-router';
import { apiClient, ApiError } from '../api/client.js';
import { extractPlainText } from '../autosave/AutosaveController.js';
import { useAutosave } from '../autosave/useAutosave.js';
import Header from './Header.jsx';
import LoadingState from './LoadingState.jsx';
import ErrorState from './ErrorState.jsx';
import AutosaveIndicator from './AutosaveIndicator.jsx';
import ConflictBanner from './ConflictBanner.jsx';
import DeletedBlogBanner from './DeletedBlogBanner.jsx';
import ConfirmationDialog from './ConfirmationDialog.jsx';
import TiptapEditor, { EMPTY_TIPTAP_DOC } from './TiptapEditor.jsx';

const STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'ARCHIVED', label: 'Archived' },
];

export default function BlogEditorPage() {
  const { id } = useParams();
  const location = useLocation();
  const activeSessionRef = useRef(null);

  const hasMatchingLocationSession =
    typeof location.state?.editorSessionKey === 'string' &&
    location.state?.editorSessionBlogId === id;

  let editorSessionKey;
  if (hasMatchingLocationSession) {
    editorSessionKey = location.state.editorSessionKey;
  } else if (id !== 'new' && activeSessionRef.current?.blogId === id) {
    editorSessionKey = activeSessionRef.current.sessionKey;
  } else {
    editorSessionKey = id === 'new' ? `new:${location.key}` : `blog:${id}`;
  }

  activeSessionRef.current = { blogId: id, sessionKey: editorSessionKey };

  return <BlogEditorSession key={editorSessionKey} routeId={id} sessionKey={editorSessionKey} />;
}

function BlogEditorSession({ routeId, sessionKey }) {
  const navigate = useNavigate();
  const { openMobileNav } = useOutletContext();

  const initialRouteIdRef = useRef(routeId);
  const isNewSession = initialRouteIdRef.current === 'new';
  const activeBlogIdRef = useRef(isNewSession ? null : initialRouteIdRef.current);
  const editorRef = useRef(null);
  const loadCounterRef = useRef(0);
  const loadControllerRef = useRef(null);

  const allowNextNavigationPathRef = useRef(null);
  const isBlockedFlushRef = useRef(false);
  const blockedNavigationHandledRef = useRef(false);

  const [title, setTitle] = useState('');
  const [status, setStatus] = useState('DRAFT');
  const [contentJson, setContentJson] = useState(EMPTY_TIPTAP_DOC);
  const [loading, setLoading] = useState(!isNewSession);
  const [loadError, setLoadError] = useState(null);

  const [confirmLoadLatestOpen, setConfirmLoadLatestOpen] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [conflictLoadError, setConflictLoadError] = useState('');
  const [isFlushingNavigation, setIsFlushingNavigation] = useState(false);

  const latestTitleRef = useRef('');
  const latestStatusRef = useRef('DRAFT');
  const latestContentRef = useRef(EMPTY_TIPTAP_DOC);

  const syncCreatedUrl = useCallback(
    (createdId) => {
      if (!createdId) return;
      navigate(`/blogs/${createdId}`, {
        replace: true,
        state: {
          editorSessionKey: sessionKey,
          editorSessionBlogId: createdId,
        },
      });
    },
    [navigate, sessionKey]
  );

  const handleCreated = useCallback(
    (saved) => {
      activeBlogIdRef.current = saved.id;
      if (!isBlockedFlushRef.current) {
        syncCreatedUrl(saved.id);
      }
    },
    [syncCreatedUrl]
  );

  const {
    autosaveState,
    resetNew,
    initializeExisting,
    resolveConflictWithRemote,
    markDeleted,
    recordEdit,
    flush,
    flushWithOutcome,
    retry,
    hasUnsavedChanges,
    getLatestSnapshot,
  } = useAutosave({
    onCreated: handleCreated,
  });

  const isDeleted = autosaveState.status === 'deleted';
  const isConflict = autosaveState.status === 'conflict';

  const isDirty =
    autosaveState.editorRevision > autosaveState.lastSavedRevision ||
    autosaveState.status === 'unsaved' ||
    autosaveState.status === 'saving' ||
    autosaveState.status === 'failed' ||
    isConflict ||
    isDeleted;

  const dirtyRef = useRef(false);
  dirtyRef.current = hasUnsavedChanges();

  const statusRef = useRef(autosaveState.status);
  statusRef.current = autosaveState.status;

  const routeIdRef = useRef(routeId);
  routeIdRef.current = routeId;

  // Block in-app navigation when unsaved changes exist, except explicit recovery/creation transitions.
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) => {
        if (
          allowNextNavigationPathRef.current &&
          nextLocation.pathname === allowNextNavigationPathRef.current
        ) {
          allowNextNavigationPathRef.current = null;
          return false;
        }
        if (
          nextLocation.state?.editorSessionKey === sessionKey &&
          nextLocation.state?.editorSessionBlogId &&
          nextLocation.state.editorSessionBlogId === activeBlogIdRef.current
        ) {
          return false;
        }
        if (
          currentLocation.pathname === '/blogs/new' &&
          activeBlogIdRef.current &&
          nextLocation.pathname === `/blogs/${activeBlogIdRef.current}`
        ) {
          return false;
        }
        if (currentLocation.pathname === nextLocation.pathname) {
          if (
            currentLocation.pathname === '/blogs/new' &&
            nextLocation.key !== currentLocation.key
          ) {
            return dirtyRef.current;
          }
          return false;
        }
        return dirtyRef.current;
      },
      [sessionKey]
    )
  );

  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;

  // Flush pending save before showing leave warning when blocked.
  useEffect(() => {
    if (blocker.state !== 'blocked') {
      isBlockedFlushRef.current = false;
      blockedNavigationHandledRef.current = false;
      setIsFlushingNavigation(false);
      return;
    }

    if (blockedNavigationHandledRef.current) {
      return;
    }

    if (
      statusRef.current === 'failed' ||
      statusRef.current === 'conflict' ||
      statusRef.current === 'deleted'
    ) {
      setIsFlushingNavigation(false);
      return;
    }

    let cancelled = false;
    isBlockedFlushRef.current = true;
    setIsFlushingNavigation(true);

    flushWithOutcome().then(({ ok, outcome }) => {
      if (cancelled) return;
      isBlockedFlushRef.current = false;
      setIsFlushingNavigation(false);

      if (blockedNavigationHandledRef.current) {
        return;
      }

      if (ok && outcome === 'saved' && !hasUnsavedChanges()) {
        blockedNavigationHandledRef.current = true;
        blockerRef.current.proceed();
        return;
      }

      if (outcome === 'conflict' || outcome === 'deleted') {
        blockedNavigationHandledRef.current = true;
        blockerRef.current.reset();
        if (routeIdRef.current === 'new' && activeBlogIdRef.current) {
          syncCreatedUrl(activeBlogIdRef.current);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [blocker.state, flushWithOutcome, hasUnsavedChanges, syncCreatedUrl]);

  // Attach beforeunload only while dirty.
  useEffect(() => {
    if (!isDirty) return;

    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Best-effort flush when tab becomes hidden.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && hasUnsavedChanges()) {
        void flush();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [flush, hasUnsavedChanges]);

  const loadInitialBlog = useCallback(() => {
    const initialId = initialRouteIdRef.current;
    if (initialId === 'new') {
      resetNew();
      return;
    }

    const requestId = ++loadCounterRef.current;
    loadControllerRef.current?.abort();
    const controller = new AbortController();
    loadControllerRef.current = controller;

    setLoading(true);
    setLoadError(null);

    apiClient
      .getBlog(initialId, controller.signal)
      .then((blog) => {
        if (
          controller.signal.aborted ||
          requestId !== loadCounterRef.current ||
          blog.id !== initialId
        ) {
          return;
        }
        const nextTitle = blog.title || '';
        const nextStatus = blog.status || 'DRAFT';
        const nextDoc = blog.contentJson || EMPTY_TIPTAP_DOC;

        latestTitleRef.current = nextTitle;
        latestStatusRef.current = nextStatus;
        latestContentRef.current = nextDoc;

        setTitle(nextTitle);
        setStatus(nextStatus);
        setContentJson(nextDoc);
        initializeExisting({
          blogId: blog.id,
          serverVersion: blog.version,
          snapshot: { title: nextTitle, contentJson: nextDoc, status: nextStatus },
        });
        setLoading(false);
      })
      .catch((err) => {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          requestId !== loadCounterRef.current
        ) {
          return;
        }
        setLoading(false);
        if (err instanceof ApiError && err.isNotFound) {
          setLoadError({
            title: 'Blog not found',
            message: 'This blog does not exist or may have been deleted.',
            actionLabel: 'Back to Library',
            isNotFound: true,
          });
        } else {
          setLoadError({
            title: 'Unable to load blog',
            message: err?.message || 'Could not retrieve this document.',
            isNotFound: false,
          });
        }
      });
  }, [initializeExisting, resetNew]);

  // Initialize session once per mounted editorSessionKey.
  useEffect(() => {
    loadInitialBlog();
    return () => {
      loadControllerRef.current?.abort();
    };
  }, [loadInitialBlog]);

  const handleTitleChange = (e) => {
    if (statusRef.current === 'deleted') return;
    const nextTitle = e.target.value;
    latestTitleRef.current = nextTitle;
    setTitle(nextTitle);
    recordEdit({
      title: nextTitle,
      contentJson: latestContentRef.current,
      status: latestStatusRef.current,
    });
  };

  const handleStatusChange = (e) => {
    if (statusRef.current === 'deleted') return;
    const nextStatus = e.target.value;
    latestStatusRef.current = nextStatus;
    setStatus(nextStatus);
    recordEdit(
      {
        title: latestTitleRef.current,
        contentJson: latestContentRef.current,
        status: nextStatus,
      },
      { immediate: true }
    );
  };

  const handleEditorChange = useCallback(
    (nextJson) => {
      if (statusRef.current === 'deleted') return;
      latestContentRef.current = nextJson;
      setContentJson(nextJson);
      recordEdit({
        title: latestTitleRef.current,
        contentJson: nextJson,
        status: latestStatusRef.current,
      });
    },
    [recordEdit]
  );

  const handleCopyMyText = useCallback(async () => {
    const snapshot = getLatestSnapshot();
    const rawTitle = snapshot ? snapshot.title : latestTitleRef.current;
    const plainBody = snapshot
      ? extractPlainText(snapshot.contentJson)
      : editorRef.current?.getText() || '';
    const combined = [rawTitle.trim(), plainBody].filter(Boolean).join('\n\n');

    if (!navigator?.clipboard?.writeText) {
      return false;
    }

    try {
      await navigator.clipboard.writeText(combined);
      return true;
    } catch {
      return false;
    }
  }, [getLatestSnapshot]);

  const handleBackToLibrary = useCallback(() => {
    allowNextNavigationPathRef.current = '/blogs';
    try {
      navigate('/blogs');
    } finally {
      allowNextNavigationPathRef.current = null;
    }
  }, [navigate]);

  const handleConfirmLoadLatest = async () => {
    const targetId = autosaveState.blogId || (routeId !== 'new' ? routeId : null);
    if (!targetId) return;

    setLoadingRemote(true);
    setConflictLoadError('');
    try {
      const remote = await apiClient.getBlog(targetId);
      const nextTitle = remote.title || '';
      const nextStatus = remote.status || 'DRAFT';
      const nextDoc = remote.contentJson || EMPTY_TIPTAP_DOC;

      latestTitleRef.current = nextTitle;
      latestStatusRef.current = nextStatus;
      latestContentRef.current = nextDoc;

      setTitle(nextTitle);
      setStatus(nextStatus);
      setContentJson(nextDoc);
      editorRef.current?.setContentSilently(nextDoc);

      resolveConflictWithRemote({
        blogId: remote.id,
        serverVersion: remote.version,
        snapshot: { title: nextTitle, contentJson: nextDoc, status: nextStatus },
      });
      setConfirmLoadLatestOpen(false);
    } catch (err) {
      if (err instanceof ApiError && err.isNotFound) {
        setConfirmLoadLatestOpen(false);
        setConflictLoadError('');
        markDeleted(err.message || 'This blog was deleted elsewhere.');
      } else {
        setConflictLoadError(err?.message || 'Failed to load the latest version.');
      }
    } finally {
      setLoadingRemote(false);
    }
  };

  const showConflictLoadDialog = confirmLoadLatestOpen && !isDeleted;
  const showLeaveDialog = blocker.state === 'blocked' && !isFlushingNavigation;

  return (
    <div className="flex-1">
      <Header
        title={isNewSession && !autosaveState.blogId ? 'New Blog' : title.trim() || 'Untitled'}
        subtitle="Editorial studio"
        onMenuClick={openMobileNav}
        actions={
          <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            {!loading && !loadError && (
              <AutosaveIndicator
                status={autosaveState.status}
                error={autosaveState.error}
                onRetry={retry}
              />
            )}
            <label htmlFor="blog-status" className="sr-only">
              Blog status
            </label>
            <select
              id="blog-status"
              name="status"
              value={status}
              onChange={handleStatusChange}
              disabled={loading || Boolean(loadError) || isDeleted}
              className="kavitha-input rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        }
      />

      <main className="kavitha-page-enter mx-auto max-w-[74ch] px-5 py-8 sm:px-8">
        {loading ? (
          <LoadingState label="Opening your document…" />
        ) : loadError ? (
          <ErrorState
            title={loadError.title}
            message={loadError.message}
            onRetry={loadError.isNotFound ? () => navigate('/blogs') : loadInitialBlog}
            retryLabel={loadError.actionLabel}
          />
        ) : (
          <div className="space-y-5">
            {isDeleted && (
              <DeletedBlogBanner
                onCopyMyText={handleCopyMyText}
                onBackToLibrary={handleBackToLibrary}
              />
            )}

            {isConflict && (
              <div className="space-y-2">
                <ConflictBanner
                  currentVersion={autosaveState.conflictDetails?.currentVersion}
                  loadingRemote={loadingRemote}
                  onRequestLoadLatest={() => setConfirmLoadLatestOpen(true)}
                  onCopyMyText={handleCopyMyText}
                />
                {conflictLoadError && (
                  <p className="text-xs font-medium text-[#BD0000]">{conflictLoadError}</p>
                )}
              </div>
            )}

            <label htmlFor="blog-title" className="sr-only">
              Blog title
            </label>
            <input
              id="blog-title"
              name="title"
              type="text"
              value={title}
              onChange={handleTitleChange}
              readOnly={isDeleted}
              maxLength={200}
              placeholder="Untitled"
              aria-label="Blog title"
              className="w-full min-w-0 rounded-md border-0 bg-transparent font-serif text-3xl font-semibold tracking-tight text-[#0A0A0A] placeholder:text-[#71717A] focus:outline-2 focus:outline-transparent focus-visible:ring-2 focus-visible:ring-[#BD0000]/70 sm:text-4xl"
            />
            <TiptapEditor
              ref={editorRef}
              initialContent={contentJson}
              onUserChange={handleEditorChange}
              editable={!isDeleted}
            />
          </div>
        )}
      </main>

      <ConfirmationDialog
        open={showConflictLoadDialog}
        title="Load latest saved version?"
        message="This will replace your current title, status, and editor text with the newer version from the server. Any unsaved local edits will be lost."
        confirmLabel="Load latest version"
        cancelLabel="Keep my text"
        destructive
        busy={loadingRemote}
        onConfirm={handleConfirmLoadLatest}
        onCancel={() => setConfirmLoadLatestOpen(false)}
      />

      <ConfirmationDialog
        open={showLeaveDialog}
        title="Leave with unsaved changes?"
        message="Your latest edits have not been saved yet. If you leave now, those unsaved changes may be lost."
        confirmLabel="Leave page"
        cancelLabel="Stay and keep editing"
        destructive
        onConfirm={() => {
          if (!blockedNavigationHandledRef.current) {
            blockedNavigationHandledRef.current = true;
            blocker.proceed();
          }
        }}
        onCancel={() => {
          if (!blockedNavigationHandledRef.current) {
            blockedNavigationHandledRef.current = true;
            blocker.reset();
            if (routeIdRef.current === 'new' && activeBlogIdRef.current) {
              syncCreatedUrl(activeBlogIdRef.current);
            }
          }
        }}
      />
    </div>
  );
}
