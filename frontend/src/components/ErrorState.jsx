import { AlertCircle, RefreshCw } from 'lucide-react';

export default function ErrorState({
  title = 'Something went wrong',
  message = 'Unable to load data right now.',
  onRetry,
  retryLabel = 'Try again',
}) {
  return (
    <div
      className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-6 py-8 text-center shadow-[0_1px_2px_rgba(10,10,10,0.03)]"
      role="alert"
    >
      <AlertCircle className="mx-auto h-6 w-6 text-[#BD0000]" strokeWidth={1.85} />
      <h2 className="mt-3 font-serif text-lg font-semibold text-[#0A0A0A]">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-[#4A4A4F]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="kavitha-btn-secondary mt-5 inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#BD0000]" />
          <span>{retryLabel}</span>
        </button>
      )}
    </div>
  );
}
