import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, LoaderCircle, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiClient } from '../api/client.js';
import ErrorState from './ErrorState.jsx';

export default function ProviderSettingsPanel() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [providers, setProviders] = useState([]);
  const [usage, setUsage] = useState(null);
  const [publishedBlogs, setPublishedBlogs] = useState([]);

  const [sampleBlogIds, setSampleBlogIds] = useState([]);
  const [customExcerptsText, setCustomExcerptsText] = useState('');
  const [voiceSummary, setVoiceSummary] = useState('');

  const [testingId, setTestingId] = useState(null);
  const [testResults, setTestResults] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');
  const [profileError, setProfileError] = useState('');

  const controllerRef = useRef(null);

  const loadData = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setLoading(true);
    setLoadError(null);

    try {
      const [providerList, usageData, profileData, blogList] = await Promise.all([
        apiClient.listProviders(controller.signal),
        apiClient.getTodayAiUsage(controller.signal),
        apiClient.getWritingProfile(controller.signal),
        apiClient.listBlogs('PUBLISHED', controller.signal),
      ]);
      if (controller.signal.aborted) return;

      setProviders(Array.isArray(providerList) ? providerList : []);
      setUsage(usageData || null);
      setPublishedBlogs(Array.isArray(blogList) ? blogList : []);
      setSampleBlogIds(Array.isArray(profileData?.sampleBlogIds) ? profileData.sampleBlogIds : []);
      setCustomExcerptsText(
        Array.isArray(profileData?.customSampleExcerpts)
          ? profileData.customSampleExcerpts.join('\n---\n')
          : ''
      );
      setVoiceSummary(profileData?.derivedVoiceSummary || '');
      setLoading(false);
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      setLoading(false);
      setLoadError(err?.message || 'Unable to load AI provider settings.');
    }
  }, []);

  useEffect(() => {
    void loadData();
    return () => controllerRef.current?.abort();
  }, [loadData]);

  const handleTestConnection = async (providerId) => {
    if (testingId) return;
    setTestingId(providerId);
    try {
      const result = await apiClient.testProviderConnection(providerId);
      setTestResults((prev) => ({ ...prev, [providerId]: result }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [providerId]: {
          providerId,
          ok: false,
          latencyMs: 0,
          message: err?.message || 'Connection test failed.',
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const toggleSampleBlog = (blogId) => {
    setProfileNotice('');
    setProfileError('');
    setSampleBlogIds((prev) => {
      if (prev.includes(blogId)) {
        return prev.filter((id) => id !== blogId);
      }
      if (prev.length >= 3) {
        setProfileError('Select at most 3 published blogs for your voice profile.');
        return prev;
      }
      return [...prev, blogId];
    });
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setProfileError('');
    setProfileNotice('');

    const excerpts = customExcerptsText
      .split(/\n---\n/)
      .map((item) => item.trim())
      .filter(Boolean);

    if (excerpts.length > 2) {
      setSavingProfile(false);
      setProfileError('Enter at most 2 custom excerpts (separated by ---).');
      return;
    }

    try {
      const updated = await apiClient.updateWritingProfile({
        sampleBlogIds,
        customSampleExcerpts: excerpts,
        derivedVoiceSummary: voiceSummary,
      });
      setSampleBlogIds(Array.isArray(updated?.sampleBlogIds) ? updated.sampleBlogIds : []);
      setVoiceSummary(updated?.derivedVoiceSummary || '');
      setProfileNotice('Author voice profile saved.');
    } catch (err) {
      setProfileError(err?.message || 'Unable to save author voice profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="kavitha-card flex items-center gap-2 rounded-xl p-6 text-sm text-[#4A4A4F]"
      >
        <LoaderCircle className="h-4 w-4 animate-spin text-[#BD0000]" />
        <span>Loading AI provider status and voice profile…</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorState
        title="Could not load AI provider settings"
        message={loadError}
        onRetry={loadData}
      />
    );
  }

  return (
    <div className="space-y-6">
      <section className="kavitha-card space-y-4 rounded-xl border-l-2 border-l-[#BD0000] p-5 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E5E5E5] pb-4">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#0A0A0A]">
              AI &amp; Search Providers
            </h2>
            <p className="mt-1 text-sm text-[#4A4A4F]">
              API keys live only in backend environment variables (never in browser storage or responses).
            </p>
          </div>
          {usage && (
            <p className="text-xs font-medium text-[#4A4A4F]" data-testid="ai-usage-summary">
              Today&apos;s spend: ${Number(usage.spendUsd || 0).toFixed(4)} / $
              {Number(usage.dailyCapUsd || 0).toFixed(2)} ({usage.runCount || 0} runs)
            </p>
          )}
        </div>

        <ul className="divide-y divide-[#E5E5E5]">
          {providers.map((provider) => {
            const check = testResults[provider.id];
            const isTesting = testingId === provider.id;
            const isDeprecated =
              provider.available === false &&
              /deprecated/i.test(provider.statusMessage || '');
            const badgeText = isDeprecated
              ? 'Deprecated'
              : provider.configured
                ? 'Configured'
                : 'Not configured';

            return (
              <li key={provider.id} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#0A0A0A]">{provider.displayName}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        isDeprecated
                          ? 'border-[#E5E5E5] bg-[#FAFAFA] text-[#71717A]'
                          : provider.configured
                            ? 'border-[#BD0000]/25 bg-[#FEF2F2] text-[#BD0000]'
                            : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#4A4A4F]'
                      }`}
                    >
                      {!isDeprecated && provider.configured ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <ShieldAlert className="h-3 w-3" />
                      )}
                      <span>{badgeText}</span>
                    </span>
                    {provider.defaultModel && (
                      <span className="text-xs text-[#71717A]">{provider.defaultModel}</span>
                    )}
                  </div>
                  <p className="text-xs text-[#4A4A4F]">{provider.statusMessage}</p>
                  {check && (
                    <p
                      role="status"
                      className={`text-xs font-medium ${
                        check.ok ? 'text-[#0A0A0A]' : 'text-[#BD0000]'
                      }`}
                    >
                      {check.message}
                      {check.latencyMs > 0 ? ` (${check.latencyMs} ms)` : ''}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isTesting || isDeprecated}
                  onClick={() => handleTestConnection(provider.id)}
                  className="kavitha-btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                  <span>{isTesting ? 'Testing…' : 'Test connection'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <form
        onSubmit={handleSaveProfile}
        className="kavitha-card space-y-5 rounded-xl p-5 sm:p-7"
      >
        <div className="border-b border-[#E5E5E5] pb-4">
          <h2 className="font-serif text-lg font-semibold text-[#0A0A0A]">
            Author Voice Profile
          </h2>
          <p className="mt-1 text-sm text-[#4A4A4F]">
            Optionally pick up to 3 published posts or paste short writing samples so generated drafts match your natural rhythm without copying wording.
          </p>
        </div>

        {profileError && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#BD0000]">
            {profileError}
          </p>
        )}
        {profileNotice && (
          <p role="status" className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-xs font-medium text-[#0A0A0A]">
            {profileNotice}
          </p>
        )}

        <div>
          <label htmlFor="voice-summary" className="block text-sm font-medium text-[#0A0A0A]">
            Voice summary traits
          </label>
          <textarea
            id="voice-summary"
            rows={3}
            value={voiceSummary}
            onChange={(e) => {
              setVoiceSummary(e.target.value);
              setProfileNotice('');
            }}
            placeholder="e.g., Clear intuitive opening, short paragraphs, concrete code examples before formal rules."
            className="kavitha-input mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <span className="block text-sm font-medium text-[#0A0A0A]">
            Published blog samples ({sampleBlogIds.length} / 3 selected)
          </span>
          {publishedBlogs.length === 0 ? (
            <p className="mt-1.5 text-xs text-[#71717A]">
              No published blogs yet. Publish a post or add custom excerpts below.
            </p>
          ) : (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {publishedBlogs.map((blog) => {
                const checked = sampleBlogIds.includes(blog.id);
                return (
                  <label
                    key={blog.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                      checked
                        ? 'border-[#BD0000]/40 bg-[#FEF2F2] text-[#0A0A0A]'
                        : 'border-[#E5E5E5] bg-[#FFFFFF] text-[#4A4A4F]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSampleBlog(blog.id)}
                      className="accent-[#BD0000]"
                    />
                    <span className="truncate font-medium">{blog.title || 'Untitled'}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="voice-excerpts" className="block text-sm font-medium text-[#0A0A0A]">
            Custom voice excerpts (up to 2 excerpts, separate with a line containing <code>---</code>)
          </label>
          <textarea
            id="voice-excerpts"
            rows={4}
            value={customExcerptsText}
            onChange={(e) => {
              setCustomExcerptsText(e.target.value);
              setProfileNotice('');
            }}
            placeholder="Paste 1–2 short paragraphs in your own natural voice..."
            className="kavitha-input mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="kavitha-btn-primary inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {savingProfile ? 'Saving voice profile…' : 'Save voice profile'}
        </button>
      </form>
    </div>
  );
}
