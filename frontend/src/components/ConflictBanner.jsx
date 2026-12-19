import { useState } from 'react';
import { AlertTriangle, Check, Copy, RefreshCw } from 'lucide-react';

export default function ConflictBanner({
  currentVersion,
  loadingRemote = false,
  onRequestLoadLatest,
  onCopyMyText,
}) {
  const [copyStatus, setCopyStatus] = useState('idle');

  const handleCopy = async () => {
    const ok = await onCopyMyText();
    if (ok) {
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus((prev) => (prev === 'copied' ? 'idle' : prev)), 2500);
    } else {
      setCopyStatus('failed');
    }
  };

  return (
    <div
      role="alert"
      className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-5 py-4 text-[#0A0A0A]"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#BD0000]" strokeWidth={1.85} />
          <div>
            <h2 className="font-serif text-base font-semibold text-[#0A0A0A]">
              This document changed elsewhere
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[#4A4A4F]">
              Autosave is paused to protect your edits. A newer version
              {typeof currentVersion === 'number' ? ` (v${currentVersion})` : ''} exists on the
              server. Copy your text first or load the latest saved version.
            </p>
            <div aria-live="polite" aria-atomic="true">
              {copyStatus === 'copied' && (
                <span className="sr-only">Copied your text to clipboard.</span>
              )}
              {copyStatus === 'failed' && (
                <p className="mt-1.5 text-xs font-medium text-[#BD0000]">
                  Could not copy automatically. Select your title and body text below and copy
                  manually (Ctrl+C or Cmd+C).
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="kavitha-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
          >
            {copyStatus === 'copied' ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#BD0000]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy my text</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={loadingRemote}
            onClick={onRequestLoadLatest}
            className="kavitha-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingRemote ? 'animate-spin' : ''}`} />
            <span>{loadingRemote ? 'Loading…' : 'Load latest version'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
