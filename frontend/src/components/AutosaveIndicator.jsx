import { AlertTriangle, Check, Loader2, RefreshCw } from 'lucide-react';

export default function AutosaveIndicator({ status, error, onRetry }) {
  if (status === 'idle') {
    return <span className="text-xs text-[#4A4A4F]">Ready</span>;
  }

  if (status === 'unsaved') {
    return <span className="text-xs font-medium text-[#4A4A4F]">Unsaved changes</span>;
  }

  if (status === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[#4A4A4F]">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#BD0000]" />
        <span>Saving…</span>
      </span>
    );
  }

  if (status === 'saved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0A0A0A]">
        <Check className="h-3.5 w-3.5 text-[#BD0000]" />
        <span>Saved</span>
      </span>
    );
  }

  if (status === 'conflict') {
    return (
      <span
        className="inline-flex items-center gap-1 text-xs font-medium text-[#BD0000]"
        role="status"
        aria-atomic="true"
      >
        <AlertTriangle className="h-3.5 w-3.5" />
        <span>Conflict</span>
      </span>
    );
  }

  if (status === 'deleted') {
    return (
      <span
        className="inline-flex max-w-full min-w-0 items-center gap-1 text-xs font-medium text-[#BD0000]"
        role="status"
        aria-atomic="true"
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span className="max-w-[12rem] truncate sm:max-w-none">
          Blog deleted — changes not saved
        </span>
      </span>
    );
  }

  return (
    <div
      className="flex max-w-full min-w-0 flex-wrap items-center gap-2"
      role="status"
      aria-atomic="true"
    >
      <span
        className="max-w-[12rem] truncate text-xs font-medium text-[#BD0000] sm:max-w-xs"
        title={error || 'Save failed'}
      >
        Save failed{error ? `: ${error}` : ''}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-xs font-medium text-[#BD0000] transition-colors hover:bg-[#FEE2E2]"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}
