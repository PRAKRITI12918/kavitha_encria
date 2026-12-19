import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router';
import {
  ArrowRight,
  ExternalLink,
  Link2,
  LoaderCircle,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiClient } from '../api/client.js';
import { formatRelativeDate } from '../utils/blogFormatters.js';
import Header from './Header.jsx';
import LoadingState from './LoadingState.jsx';
import ErrorState from './ErrorState.jsx';
import EmptyState from './EmptyState.jsx';
import ResearchBriefReview from './ResearchBriefReview.jsx';

const POLL_INTERVAL_MS = 1500;

const PROJECT_STATUS_LABELS = {
  CREATED: 'Ready to research',
  RESEARCHING: 'Researching…',
  BRIEF_READY: 'Brief ready',
  GENERATING_DRAFT: 'Writing draft…',
  DRAFT_READY: 'Draft ready',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

const SOURCE_TYPE_BADGE = {
  OFFICIAL_DOCS: 'border-[#BD0000]/25 bg-[#FEF2F2] text-[#BD0000]',
  ENGINEERING_BLOG: 'border-[#E5E5E5] bg-[#FAFAFA] text-[#0A0A0A]',
  PAPER: 'border-[#E5E5E5] bg-[#FAFAFA] text-[#0A0A0A]',
  USER_LINK: 'border-[#E5E5E5] bg-[#FFFFFF] text-[#4A4A4F]',
  GENERAL: 'border-[#E5E5E5] bg-[#FAFAFA] text-[#71717A]',
};

export default function ResearchWorkspacePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { openMobileNav } = useOutletContext() || {};

  const [projects, setProjects] = useState([]);
  const [thoughts, setThoughts] = useState([]);
  const [openAiConfigured, setOpenAiConfigured] = useState(true);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState(null);

  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);

  const [showNewForm, setShowNewForm] = useState(!id);
  const [topic, setTopic] = useState('');
  const [userBackground, setUserBackground] = useState('');
  const [roughNotes, setRoughNotes] = useState('');
  const [seedUrlsText, setSeedUrlsText] = useState('');
  const [preferredDomainsText, setPreferredDomainsText] = useState('');
  const [selectedThoughtIds, setSelectedThoughtIds] = useState([]);
  const [creatingProject, setCreatingProject] = useState(false);
  const [actionError, setActionError] = useState('');

  const [manualUrl, setManualUrl] = useState('');
  const [addingSource, setAddingSource] = useState(false);

  const [activeRun, setActiveRun] = useState(null);
  const [startingRun, setStartingRun] = useState(false);

  const listAbortRef = useRef(null);
  const detailAbortRef = useRef(null);
  const pollTimerRef = useRef(null);
  const pollAbortRef = useRef(null);

  const loadWorkspaceLists = useCallback(async () => {
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;

    setLoadingList(true);
    setListError(null);
    try {
      const [projectList, thoughtList, providerList] = await Promise.all([
        apiClient.listResearchProjects(controller.signal),
        apiClient.listThoughts(undefined, controller.signal).catch(() => []),
        apiClient.listProviders(controller.signal).catch(() => []),
      ]);
      if (controller.signal.aborted) return;

      const safeProjects = Array.isArray(projectList) ? projectList : [];
      setProjects(safeProjects);
      setThoughts(Array.isArray(thoughtList) ? thoughtList : []);

      if (Array.isArray(providerList)) {
        const openai = providerList.find((p) => p.id === 'openai');
        if (openai) {
          setOpenAiConfigured(Boolean(openai.configured));
        }
      }
      setLoadingList(false);
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      setLoadingList(false);
      setListError(err?.message || 'Unable to load research projects.');
    }
  }, []);

  const loadProjectDetail = useCallback(async (projectId) => {
    if (!projectId) {
      setDetail(null);
      setActiveRun(null);
      setDetailError(null);
      return;
    }

    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;

    setLoadingDetail(true);
    setDetailError(null);
    try {
      const data = await apiClient.getResearchProject(projectId, controller.signal);
      if (controller.signal.aborted) return;
      setDetail(data);
      setShowNewForm(false);
      setLoadingDetail(false);

      const running = Array.isArray(data?.runs)
        ? data.runs.find((r) => r.status === 'QUEUED' || r.status === 'RUNNING')
        : null;
      setActiveRun(running || null);
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      setLoadingDetail(false);
      setDetailError(err?.message || 'Unable to load this research project.');
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceLists();
    return () => listAbortRef.current?.abort();
  }, [loadWorkspaceLists]);

  useEffect(() => {
    if (id) {
      void loadProjectDetail(id);
    } else {
      setDetail(null);
      setActiveRun(null);
      setShowNewForm(true);
    }
    return () => detailAbortRef.current?.abort();
  }, [id, loadProjectDetail]);

  useEffect(() => {
    if (!activeRun || (activeRun.status !== 'QUEUED' && activeRun.status !== 'RUNNING')) {
      return undefined;
    }

    let disposed = false;
    const pollOnce = async () => {
      pollAbortRef.current?.abort();
      const controller = new AbortController();
      pollAbortRef.current = controller;

      try {
        const updatedRun = await apiClient.getResearchRun(activeRun.id, controller.signal);
        if (disposed || controller.signal.aborted) return;

        setActiveRun(updatedRun);
        if (updatedRun.status === 'COMPLETED' || updatedRun.status === 'FAILED' || updatedRun.status === 'CANCELLED') {
          await Promise.all([loadWorkspaceLists(), loadProjectDetail(updatedRun.projectId)]);
          if (!disposed && updatedRun.status === 'COMPLETED' && updatedRun.resultBlogId) {
            navigate(`/blogs/${updatedRun.resultBlogId}`);
          }
          return;
        }
        if (!disposed) {
          pollTimerRef.current = setTimeout(pollOnce, POLL_INTERVAL_MS);
        }
      } catch (err) {
        if (err?.name === 'AbortError' || disposed) return;
        pollTimerRef.current = setTimeout(pollOnce, POLL_INTERVAL_MS * 2);
      }
    };

    pollTimerRef.current = setTimeout(pollOnce, POLL_INTERVAL_MS);

    return () => {
      disposed = true;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      pollAbortRef.current?.abort();
    };
  }, [activeRun?.id, activeRun?.status, loadProjectDetail, loadWorkspaceLists, navigate]);

  const sourcesById = useMemo(() => {
    const map = new Map();
    if (Array.isArray(detail?.sources)) {
      for (const s of detail.sources) {
        if (s?.id) map.set(s.id, s);
      }
    }
    return map;
  }, [detail?.sources]);

  const handleCreateProject = async (e) => {
    e.preventDefault();
    if (creatingProject) return;
    if (!topic.trim()) {
      setActionError('Please enter a research topic.');
      return;
    }

    setCreatingProject(true);
    setActionError('');

    const seedUrls = seedUrlsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const preferredDomains = preferredDomainsText
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const created = await apiClient.createResearchProject({
        topic: topic.trim(),
        userBackground: userBackground.trim(),
        roughNotes: roughNotes.trim(),
        seedUrls,
        seedThoughtIds: selectedThoughtIds,
        preferredDomains,
      });
      setTopic('');
      setUserBackground('');
      setRoughNotes('');
      setSeedUrlsText('');
      setPreferredDomainsText('');
      setSelectedThoughtIds([]);
      setShowNewForm(false);
      await loadWorkspaceLists();
      navigate(`/research/${created.id}`);
    } catch (err) {
      setActionError(err?.message || 'Unable to create research project.');
    } finally {
      setCreatingProject(false);
    }
  };

  const handleStartDiscovery = async () => {
    if (!detail?.id || startingRun) return;
    setStartingRun(true);
    setActionError('');
    try {
      const run = await apiClient.startResearchDiscovery(detail.id);
      setActiveRun(run);
      if (run.status === 'COMPLETED') {
        await Promise.all([loadWorkspaceLists(), loadProjectDetail(detail.id)]);
      }
    } catch (err) {
      setActionError(err?.message || 'Unable to start research discovery.');
    } finally {
      setStartingRun(false);
    }
  };

  const handleCancelRun = async () => {
    if (!activeRun?.id) return;
    try {
      const cancelled = await apiClient.cancelResearchRun(activeRun.id);
      setActiveRun(cancelled);
      await Promise.all([loadWorkspaceLists(), loadProjectDetail(detail.id)]);
    } catch (err) {
      setActionError(err?.message || 'Unable to cancel active run.');
    }
  };

  const handleAddManualSource = async (e) => {
    e.preventDefault();
    if (!detail?.id || !manualUrl.trim() || addingSource) return;
    setAddingSource(true);
    setActionError('');
    try {
      await apiClient.addResearchSource(detail.id, manualUrl.trim());
      setManualUrl('');
      await loadProjectDetail(detail.id);
    } catch (err) {
      setActionError(err?.message || 'Unable to fetch source URL.');
    } finally {
      setAddingSource(false);
    }
  };

  const handleSaveBrief = async (payload) => {
    if (!detail?.id) return;
    setActionError('');
    try {
      const updated = await apiClient.updateResearchBrief(detail.id, payload);
      setDetail((prev) => (prev ? { ...prev, latestBrief: updated } : prev));
    } catch (err) {
      setActionError(err?.message || 'Unable to save research brief.');
    }
  };

  const handleGenerateBlog = async (payload) => {
    if (!detail?.id || startingRun) return;
    setStartingRun(true);
    setActionError('');
    try {
      const run = await apiClient.generateResearchBlog(detail.id, payload);
      setActiveRun(run);
      if (run.status === 'COMPLETED' && run.resultBlogId) {
        navigate(`/blogs/${run.resultBlogId}`);
      }
    } catch (err) {
      setActionError(err?.message || 'Unable to start blog generation.');
    } finally {
      setStartingRun(false);
    }
  };

  const handleDeleteProject = async (projectId) => {
    setActionError('');
    try {
      await apiClient.deleteResearchProject(projectId);
      await loadWorkspaceLists();
      if (id === projectId) {
        navigate('/research');
      }
    } catch (err) {
      setActionError(err?.message || 'Unable to delete research project.');
    }
  };

  const isBusy =
    startingRun ||
    (activeRun !== null && (activeRun.status === 'QUEUED' || activeRun.status === 'RUNNING'));

  return (
    <div className="flex-1">
      <Header
        title="Research Studio"
        subtitle="Turn topics, notes, and cited sources into voice-matched drafts"
        onMenuClick={openMobileNav}
        actions={
          <button
            type="button"
            onClick={() => {
              setShowNewForm(true);
              if (id) navigate('/research');
            }}
            className="kavitha-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>New Research</span>
          </button>
        }
      />

      <main className="kavitha-page-enter mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        {!openAiConfigured && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BD0000]/25 bg-[#FEF2F2] px-4 py-3 text-sm text-[#0A0A0A]"
          >
            <span>
              OpenAI API key is not configured yet. Configure <code>OPENAI_API_KEY</code> on the backend before running AI analysis or draft generation.
            </span>
            <Link
              to="/settings"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#BD0000] hover:underline"
            >
              <span>Check AI Providers in Settings</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#BD0000]"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError('')}
              aria-label="Dismiss error"
              className="rounded p-1 hover:bg-[#FFFFFF]"
            >
              <XCircle className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <aside className="space-y-3 lg:col-span-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#4A4A4F]">
              Research Projects ({projects.length})
            </h2>

            {loadingList ? (
              <LoadingState variant="cards" count={2} label="Loading research projects…" />
            ) : listError ? (
              <ErrorState title="Could not load projects" message={listError} onRetry={loadWorkspaceLists} />
            ) : projects.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No research projects yet"
                description="Start a research project with a topic, your notes, and helpful links."
              />
            ) : (
              <ul className="space-y-2.5">
                {projects.map((proj) => {
                  const isSelected = proj.id === id && !showNewForm;
                  const { relative } = formatRelativeDate(proj.updatedAt);
                  return (
                    <li
                      key={proj.id}
                      className={`kavitha-card flex items-start justify-between gap-2 rounded-xl p-3.5 transition-colors ${
                        isSelected ? 'border-[#BD0000] bg-[#FEF2F2]/40' : ''
                      }`}
                    >
                      <Link to={`/research/${proj.id}`} className="min-w-0 flex-1 space-y-1">
                        <p className="truncate font-serif text-sm font-semibold text-[#0A0A0A]">
                          {proj.topic}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#71717A]">
                          <span>{PROJECT_STATUS_LABELS[proj.status] || proj.status}</span>
                          <span>•</span>
                          <span>{proj.sourceCount} sources</span>
                          <span>•</span>
                          <span>{relative}</span>
                        </div>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(proj.id)}
                        aria-label={`Delete project ${proj.topic}`}
                        className="rounded p-1 text-[#71717A] hover:bg-[#FEF2F2] hover:text-[#BD0000]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          <section className="space-y-6 lg:col-span-8">
            {showNewForm || !id ? (
              <form
                onSubmit={handleCreateProject}
                className="kavitha-card space-y-5 rounded-xl border-l-2 border-l-[#BD0000] p-5 sm:p-7"
              >
                <div className="border-b border-[#E5E5E5] pb-4">
                  <h2 className="font-serif text-lg font-semibold text-[#0A0A0A]">
                    Start New Research
                  </h2>
                  <p className="mt-1 text-sm text-[#4A4A4F]">
                    Provide your technical topic, what you already know, rough notes, and reference links.
                  </p>
                </div>

                <div>
                  <label htmlFor="research-topic" className="block text-sm font-medium text-[#0A0A0A]">
                    Topic <span className="text-[#BD0000]">*</span>
                  </label>
                  <input
                    id="research-topic"
                    type="text"
                    required
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="e.g., Java Collections Framework"
                    className="kavitha-input mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="research-background" className="block text-sm font-medium text-[#0A0A0A]">
                    What I already know
                  </label>
                  <textarea
                    id="research-background"
                    rows={2}
                    value={userBackground}
                    onChange={(e) => setUserBackground(e.target.value)}
                    placeholder="Optional baseline knowledge so the research skips basics you already mastered."
                    className="kavitha-input mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="research-notes" className="block text-sm font-medium text-[#0A0A0A]">
                    Rough notes
                  </label>
                  <textarea
                    id="research-notes"
                    rows={4}
                    value={roughNotes}
                    onChange={(e) => setRoughNotes(e.target.value)}
                    placeholder="Paste ideas, questions, comparisons, or outlines you want covered..."
                    className="kavitha-input mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="research-seed-urls" className="block text-sm font-medium text-[#0A0A0A]">
                      Useful links (one URL per line)
                    </label>
                    <textarea
                      id="research-seed-urls"
                      rows={3}
                      value={seedUrlsText}
                      onChange={(e) => setSeedUrlsText(e.target.value)}
                      placeholder="https://docs.oracle.com/..."
                      className="kavitha-input mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="research-domains" className="block text-sm font-medium text-[#0A0A0A]">
                      Preferred documentation domains
                    </label>
                    <input
                      id="research-domains"
                      type="text"
                      value={preferredDomainsText}
                      onChange={(e) => setPreferredDomainsText(e.target.value)}
                      placeholder="docs.oracle.com, docs.spring.io"
                      className="kavitha-input mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {thoughts.length > 0 && (
                  <div>
                    <span className="block text-sm font-medium text-[#0A0A0A]">
                      Attach captured thoughts ({selectedThoughtIds.length} selected)
                    </span>
                    <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-[#E5E5E5] p-2.5">
                      {thoughts.map((t) => {
                        const checked = selectedThoughtIds.includes(t.id);
                        return (
                          <label key={t.id} className="flex cursor-pointer items-start gap-2 text-xs text-[#4A4A4F]">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedThoughtIds((prev) =>
                                  prev.includes(t.id)
                                    ? prev.filter((item) => item !== t.id)
                                    : [...prev, t.id]
                                )
                              }
                              className="mt-0.5 accent-[#BD0000]"
                            />
                            <span className="line-clamp-2">{t.content}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={creatingProject}
                  className="kavitha-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium disabled:opacity-50"
                >
                  {creatingProject ? 'Creating project…' : 'Create Research Project'}
                </button>
              </form>
            ) : loadingDetail ? (
              <LoadingState label="Opening research workspace…" />
            ) : detailError ? (
              <ErrorState
                title="Could not load research project"
                message={detailError}
                onRetry={() => loadProjectDetail(id)}
              />
            ) : detail ? (
              <div className="space-y-6">
                <section className="kavitha-card space-y-4 rounded-xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h2 className="font-serif text-xl font-semibold text-[#0A0A0A]">
                        {detail.topic}
                      </h2>
                      <p className="text-xs text-[#71717A]">
                        Status: {PROJECT_STATUS_LABELS[detail.status] || detail.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleStartDiscovery}
                      className="kavitha-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
                    >
                      <Search className="h-4 w-4" />
                      <span>{detail.latestBrief ? 'Re-run Research' : 'Run Research Discovery'}</span>
                    </button>
                  </div>

                  {activeRun && (activeRun.status === 'QUEUED' || activeRun.status === 'RUNNING') && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-3"
                    >
                      <div className="flex items-center gap-2.5 text-sm text-[#0A0A0A]">
                        <LoaderCircle className="h-4 w-4 animate-spin text-[#BD0000]" />
                        <span>
                          {activeRun.progressStep || 'Running…'} ({activeRun.progressPercent || 0}%)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCancelRun}
                        className="kavitha-btn-secondary rounded-md px-3 py-1 text-xs font-medium text-[#BD0000]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {detail.lastError && !activeRun && (
                    <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#BD0000]">
                      Last run issue: {detail.lastError}
                    </p>
                  )}

                  {Array.isArray(detail.generatedBlogIds) && detail.generatedBlogIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#E5E5E5] pt-3">
                      <span className="text-xs font-medium text-[#4A4A4F]">Generated drafts:</span>
                      {detail.generatedBlogIds.map((blogId, idx) => (
                        <Link
                          key={blogId}
                          to={`/blogs/${blogId}`}
                          className="inline-flex items-center gap-1 rounded-full border border-[#BD0000]/25 bg-[#FEF2F2] px-3 py-0.5 text-xs font-medium text-[#BD0000] hover:underline"
                        >
                          <span>Open Draft #{idx + 1} in Editor</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      ))}
                    </div>
                  )}
                </section>

                <section className="kavitha-card space-y-4 rounded-xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-serif text-base font-semibold text-[#0A0A0A]">
                      Retrieved &amp; Cited Sources ({detail.sources?.length || 0})
                    </h3>
                  </div>

                  <form onSubmit={handleAddManualSource} className="flex flex-wrap gap-2">
                    <label htmlFor="manual-source-url" className="sr-only">
                      Add reference URL
                    </label>
                    <input
                      id="manual-source-url"
                      type="url"
                      value={manualUrl}
                      onChange={(e) => setManualUrl(e.target.value)}
                      placeholder="https://docs.oracle.com/... (fetch additional reference)"
                      className="kavitha-input min-w-0 flex-1 rounded-lg px-3 py-1.5 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={addingSource || !manualUrl.trim()}
                      className="kavitha-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>{addingSource ? 'Fetching…' : 'Add URL'}</span>
                    </button>
                  </form>

                  {!detail.sources || detail.sources.length === 0 ? (
                    <p className="text-xs text-[#71717A]">
                      No sources fetched yet. Run discovery or add a reference URL above.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E5E5E5]">
                      {detail.sources.map((src) => (
                        <li key={src.id} className="py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <a
                              href={src.canonicalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-[#0A0A0A] hover:text-[#BD0000]"
                            >
                              <span className="truncate">{src.title || src.canonicalUrl}</span>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                            </a>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                SOURCE_TYPE_BADGE[src.sourceType] || SOURCE_TYPE_BADGE.GENERAL
                              }`}
                            >
                              {src.sourceType} · {src.fetchStatus}
                            </span>
                          </div>
                          {src.excerpt && (
                            <p className="mt-1 line-clamp-2 text-xs text-[#4A4A4F]">{src.excerpt}</p>
                          )}
                          {src.fetchError && (
                            <p className="mt-1 text-xs text-[#BD0000]">{src.fetchError}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <ResearchBriefReview
                  brief={detail.latestBrief}
                  sourcesById={sourcesById}
                  busy={isBusy}
                  onSaveBrief={handleSaveBrief}
                  onGenerateBlog={handleGenerateBlog}
                />
              </div>
            ) : null}
          </section>
        </div>
      </main>
    </div>
  );
}
