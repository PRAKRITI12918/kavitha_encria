export default function LoadingState({ label = 'Loading…', variant = 'spinner', count = 6 }) {
  if (variant === 'cards') {
    return (
      <div role="status" aria-live="polite" aria-label={label}>
        <span className="sr-only">{label}</span>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: count }).map((_, idx) => (
            <div
              key={idx}
              className="kavitha-card flex h-48 animate-pulse flex-col justify-between rounded-xl p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="h-5 w-16 rounded-full bg-[#F4F4F5]" />
                  <div className="h-6 w-6 rounded-md bg-[#F4F4F5]" />
                </div>
                <div className="mt-4 h-5 w-4/5 rounded bg-[#F4F4F5]" />
                <div className="mt-3 space-y-2">
                  <div className="h-3.5 w-full rounded bg-[#FAFAFA]" />
                  <div className="h-3.5 w-5/6 rounded bg-[#FAFAFA]" />
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-[#E5E5E5] pt-3">
                <div className="h-3 w-16 rounded bg-[#F4F4F5]" />
                <div className="h-3 w-20 rounded bg-[#F4F4F5]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="kavitha-card flex flex-col items-center justify-center rounded-xl px-6 py-14 text-center"
      role="status"
      aria-live="polite"
    >
      <div className="relative flex h-8 w-8 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#E5E5E5] border-t-[#BD0000]" />
        <span className="absolute h-2 w-2 rounded-full bg-[#BD0000]" aria-hidden="true" />
      </div>
      <p className="mt-3 text-sm text-[#4A4A4F]">{label}</p>
    </div>
  );
}
