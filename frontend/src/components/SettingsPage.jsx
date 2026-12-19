import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useOutletContext } from 'react-router';
import { RefreshCw, X } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { formatRelativeDate } from '../utils/blogFormatters.js';
import Header from './Header.jsx';
import ErrorState from './ErrorState.jsx';
import ConfirmationDialog from './ConfirmationDialog.jsx';
import ProviderSettingsPanel from './ProviderSettingsPanel.jsx';

const MAX_INSTRUCTIONS_LENGTH = 1000;

function mapServerData(data) {
  return {
    values: {
      defaultTone: data?.defaultTone ?? '',
      writingStyle: data?.writingStyle ?? '',
      customInstructions: data?.customInstructions ?? '',
    },
    updatedAt: data?.updatedAt ?? null,
    toneOptions: Array.isArray(data?.toneOptions) ? data.toneOptions : [],
    styleOptions: Array.isArray(data?.styleOptions) ? data.styleOptions : [],
  };
}

function SettingsSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading writing preferences"
      className="kavitha-card space-y-6 rounded-xl p-5 sm:p-7"
    >
      <span className="sr-only">Loading writing preferences…</span>
      {Array.from({ length: 3 }).map((_, idx) => (
        <div key={idx} className="animate-pulse space-y-2">
          <div className="h-4 w-32 rounded bg-[#F4F4F5]" />
          <div className={`${idx === 2 ? 'h-28' : 'h-10'} w-full rounded-lg bg-[#FAFAFA]`} />
        </div>
      ))}
      <div className="flex animate-pulse gap-3 border-t border-[#E5E5E5] pt-5">
        <div className="h-9 w-28 rounded-lg bg-[#F4F4F5]" />
        <div className="h-9 w-32 rounded-lg bg-[#FAFAFA]" />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { openMobileNav } = useOutletContext() || {};

  const [activeTab, setActiveTab] = useState('preferences');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [toneOptions, setToneOptions] = useState([]);
  const [styleOptions, setStyleOptions] = useState([]);
  const [updatedAt, setUpdatedAt] = useState(null);

  const [baseline, setBaseline] = useState(null);
  const [draft, setDraft] = useState({
    defaultTone: '',
    writingStyle: '',
    customInstructions: '',
  });

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const requestCounterRef = useRef(0);
  const abortControllerRef = useRef(null);

  const fetchPreferences = useCallback(async () => {
    const requestId = ++requestCounterRef.current;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setLoadError(null);

    try {
      const data = await apiClient.getPreferences(controller.signal);
      if (controller.signal.aborted || requestId !== requestCounterRef.current) {
        return;
      }
      const mapped = mapServerData(data);
      setToneOptions(mapped.toneOptions);
      setStyleOptions(mapped.styleOptions);
      setUpdatedAt(mapped.updatedAt);
      setBaseline(mapped.values);
      setDraft(mapped.values);
      setSaveError(null);
      setLoading(false);
    } catch (err) {
      if (
        err?.name === 'AbortError' ||
        controller.signal.aborted ||
        requestId !== requestCounterRef.current
      ) {
        return;
      }
      setLoading(false);
      setLoadError(err?.message || 'Unable to load writing preferences.');
    }
  }, []);

  useEffect(() => {
    void fetchPreferences();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchPreferences]);

  const strippedInstructions = draft.customInstructions.trim();
  const instructionsCount = strippedInstructions.length;

  const instructionsError = useMemo(() => {
    if (!baseline) return '';
    if (instructionsCount > MAX_INSTRUCTIONS_LENGTH) {
      return `Custom instructions must be at most ${MAX_INSTRUCTIONS_LENGTH} characters.`;
    }
    return '';
  }, [baseline, instructionsCount]);

  const isDirty = useMemo(() => {
    if (!baseline) return false;
    return (
      draft.defaultTone !== baseline.defaultTone ||
      draft.writingStyle !== baseline.writingStyle ||
      strippedInstructions !== baseline.customInstructions.trim()
    );
  }, [baseline, draft.defaultTone, draft.writingStyle, strippedInstructions]);

  const hasRawEdits = useMemo(() => {
    if (!baseline) return false;
    return (
      draft.defaultTone !== baseline.defaultTone ||
      draft.writingStyle !== baseline.writingStyle ||
      draft.customInstructions !== baseline.customInstructions
    );
  }, [baseline, draft]);

  const isValid = Boolean(
    baseline &&
      draft.defaultTone &&
      draft.writingStyle &&
      !instructionsError
  );

  const shouldProtectLeave = isDirty || saving;
  const dirtyRef = useRef(false);
  dirtyRef.current = shouldProtectLeave;

  const blocker = useBlocker(
    useCallback(({ currentLocation, nextLocation }) => {
      if (currentLocation.pathname === nextLocation.pathname) {
        return false;
      }
      return dirtyRef.current;
    }, [])
  );

  useEffect(() => {
    if (blocker.state === 'blocked' && !shouldProtectLeave) {
      blocker.reset();
    }
  }, [blocker, shouldProtectLeave]);

  useEffect(() => {
    if (!shouldProtectLeave) return;

    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [shouldProtectLeave]);

  const handleFieldChange = (field) => (e) => {
    const value = e.target.value;
    setDraft((prev) => ({ ...prev, [field]: value }));
    if (statusMessage) setStatusMessage('');
    if (saveError) setSaveError(null);
    if (liveAnnouncement) setLiveAnnouncement('');
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!isDirty || !isValid || saving) {
      return;
    }

    setSaving(true);
    setSaveError(null);
    setStatusMessage('');
    if (liveAnnouncement) setLiveAnnouncement('');

    try {
      const saved = await apiClient.updatePreferences({
        defaultTone: draft.defaultTone,
        writingStyle: draft.writingStyle,
        customInstructions: draft.customInstructions,
      });

      const mapped = mapServerData(saved);
      setToneOptions(mapped.toneOptions);
      setStyleOptions(mapped.styleOptions);
      setUpdatedAt(mapped.updatedAt);
      setBaseline(mapped.values);
      setDraft(mapped.values);
      setStatusMessage('Writing preferences saved.');
      setLiveAnnouncement('Writing preferences saved.');
    } catch (err) {
      const message = err?.message || 'Unable to save writing preferences.';
      setSaveError(message);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    if (!baseline || saving || !hasRawEdits) return;
    setDraft(baseline);
    setSaveError(null);
    setStatusMessage('');
    setLiveAnnouncement('Unsaved changes discarded.');
  };

  const formattedUpdatedAt = useMemo(() => {
    if (!updatedAt) return null;
    const formatted = formatRelativeDate(updatedAt);
    return formatted.iso ? formatted : null;
  }, [updatedAt]);

  return (
    <div className="flex-1">
      <Header
        title="Settings"
        subtitle="Default writing preferences"
        onMenuClick={openMobileNav}
      />

      <main className="kavitha-page-enter mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        <div role="tablist" aria-label="Settings sections" className="flex flex-wrap gap-2 border-b border-[#E5E5E5] pb-3">
          <button
            type="button"
            role="tab"
            id="settings-tab-preferences"
            aria-selected={activeTab === 'preferences'}
            aria-controls="settings-panel-preferences"
            onClick={() => setActiveTab('preferences')}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
              activeTab === 'preferences'
                ? 'bg-[#FEF2F2] text-[#BD0000]'
                : 'text-[#4A4A4F] hover:bg-[#FAFAFA] hover:text-[#0A0A0A]'
            }`}
          >
            Writing Preferences
          </button>
          <button
            type="button"
            role="tab"
            id="settings-tab-providers"
            aria-selected={activeTab === 'providers'}
            aria-controls="settings-panel-providers"
            onClick={() => setActiveTab('providers')}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
              activeTab === 'providers'
                ? 'bg-[#FEF2F2] text-[#BD0000]'
                : 'text-[#4A4A4F] hover:bg-[#FAFAFA] hover:text-[#0A0A0A]'
            }`}
          >
            AI Providers &amp; Voice
          </button>
        </div>

        {activeTab === 'providers' ? (
          <div
            role="tabpanel"
            id="settings-panel-providers"
            aria-labelledby="settings-tab-providers"
          >
            <ProviderSettingsPanel />
          </div>
        ) : (
          <div
            role="tabpanel"
            id="settings-panel-preferences"
            aria-labelledby="settings-tab-preferences"
          >
            <div className="sr-only" role="status" aria-live="polite">
              {liveAnnouncement}
            </div>

        {loading ? (
          <SettingsSkeleton />
        ) : loadError ? (
          <ErrorState
            title="Could not load settings"
            message={loadError}
            onRetry={fetchPreferences}
          />
        ) : (
          <form
            onSubmit={handleSave}
            noValidate
            className="kavitha-card space-y-6 rounded-xl border-l-2 border-l-[#BD0000] p-5 sm:p-7"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E5E5E5] pb-4">
              <div>
                <h2 className="font-serif text-lg font-semibold text-[#0A0A0A]">
                  Writing Preferences
                </h2>
                <p className="mt-1 text-sm text-[#4A4A4F]">
                  Set your default tone, style, and custom instructions for future drafts.
                </p>
              </div>
              {formattedUpdatedAt && (
                <p className="text-xs text-[#71717A]">
                  Last updated{' '}
                  <time dateTime={formattedUpdatedAt.iso} title={formattedUpdatedAt.full}>
                    {formattedUpdatedAt.relative}
                  </time>
                </p>
              )}
            </div>

            {saveError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#BD0000]"
              >
                <span>{saveError}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || !isDirty || !isValid}
                    onClick={handleSave}
                    className="kavitha-btn-secondary inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-[#BD0000] disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Retry</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaveError(null)}
                    aria-label="Dismiss error"
                    className="rounded-md p-1 text-current opacity-70 hover:opacity-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {statusMessage && !saveError && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-3 text-sm text-[#0A0A0A]">
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#BD0000]" aria-hidden="true" />
                  <span>{statusMessage}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setStatusMessage('')}
                  aria-label="Dismiss status message"
                  className="rounded-md p-1 text-[#4A4A4F] hover:text-[#0A0A0A]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="pref-default-tone"
                  className="block text-sm font-medium text-[#0A0A0A]"
                >
                  Default tone
                </label>
                <select
                  id="pref-default-tone"
                  value={draft.defaultTone}
                  onChange={handleFieldChange('defaultTone')}
                  disabled={saving}
                  className="kavitha-input mt-1.5 w-full rounded-lg px-3 py-2 text-sm disabled:opacity-60"
                >
                  {toneOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pref-writing-style"
                  className="block text-sm font-medium text-[#0A0A0A]"
                >
                  Writing style
                </label>
                <select
                  id="pref-writing-style"
                  value={draft.writingStyle}
                  onChange={handleFieldChange('writingStyle')}
                  disabled={saving}
                  className="kavitha-input mt-1.5 w-full rounded-lg px-3 py-2 text-sm disabled:opacity-60"
                >
                  {styleOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <label
                  htmlFor="pref-custom-instructions"
                  className="block text-sm font-medium text-[#0A0A0A]"
                >
                  Custom instructions
                </label>
                <span
                  data-testid="instructions-counter"
                  className={`text-xs tabular-nums ${
                    instructionsCount > MAX_INSTRUCTIONS_LENGTH
                      ? 'font-semibold text-[#BD0000]'
                      : 'text-[#71717A]'
                  }`}
                >
                  {instructionsCount} / {MAX_INSTRUCTIONS_LENGTH}
                </span>
              </div>
              <textarea
                id="pref-custom-instructions"
                rows={5}
                value={draft.customInstructions}
                onChange={handleFieldChange('customInstructions')}
                disabled={saving}
                aria-invalid={Boolean(instructionsError)}
                aria-describedby={instructionsError ? 'pref-instructions-error' : undefined}
                placeholder="Optional plain-text guidance (e.g., prefer concrete examples, avoid jargon)."
                className={`kavitha-input mt-1.5 w-full rounded-lg px-3 py-2.5 text-sm leading-relaxed disabled:opacity-60 ${
                  instructionsError ? '!border-[#BD0000]' : ''
                }`}
              />
              {instructionsError && (
                <p
                  id="pref-instructions-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-[#BD0000]"
                >
                  {instructionsError}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-[#E5E5E5] pt-5">
              <button
                type="submit"
                disabled={!isDirty || !isValid || saving}
                className="kavitha-btn-primary inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45"
              >
                {saving ? 'Saving…' : 'Save changes'}
              </button>
              <button
                type="button"
                onClick={handleDiscard}
                disabled={saving || !hasRawEdits}
                className="kavitha-btn-secondary inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45"
              >
                Discard changes
              </button>
            </div>
          </form>
        )}
          </div>
        )}
      </main>

      <ConfirmationDialog
        open={blocker.state === 'blocked'}
        title="Leave with unsaved changes?"
        message={
          saving
            ? 'Your preferences are still being saved. Please wait for the save to finish before leaving this page.'
            : 'Your preference edits have not been saved yet. If you leave now, those changes will be lost.'
        }
        confirmLabel="Leave page"
        cancelLabel="Stay and keep editing"
        destructive
        confirmDisabled={saving}
        onConfirm={() => {
          if (!saving) blocker.proceed();
        }}
        onCancel={() => blocker.reset()}
      />
    </div>
  );
}
