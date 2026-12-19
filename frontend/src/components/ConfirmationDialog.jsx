import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true'
  );
}

export default function ConfirmationDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const previousFocusRef = useRef(null);
  const wasOpenRef = useRef(false);
  const busyRef = useRef(busy);
  const onCancelRef = useRef(onCancel);

  busyRef.current = busy;
  onCancelRef.current = onCancel;

  const restorePreviousFocus = () => {
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev && prev.isConnected && typeof prev.focus === 'function') {
      prev.focus();
    }
  };

  useEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        previousFocusRef.current = document.activeElement;
        wasOpenRef.current = true;
      }

      const initialTarget =
        (cancelRef.current && !cancelRef.current.disabled && cancelRef.current) ||
        getFocusableElements(dialogRef.current)[0] ||
        dialogRef.current;
      initialTarget?.focus();

      const onKeyDown = (e) => {
        if (e.key === 'Escape') {
          if (!busyRef.current) {
            e.preventDefault();
            onCancelRef.current?.();
          }
          return;
        }

        if (e.key === 'Tab') {
          const container = dialogRef.current;
          const focusables = getFocusableElements(container);
          if (focusables.length === 0) {
            e.preventDefault();
            container?.focus();
            return;
          }

          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement;

          if (!container?.contains(active)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
            return;
          }

          if (e.shiftKey) {
            if (active === first || active === container) {
              e.preventDefault();
              last.focus();
            }
          } else if (active === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };

      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      restorePreviousFocus();
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        restorePreviousFocus();
      }
    };
  }, []);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0A]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="kavitha-page-enter w-full max-w-md rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 shadow-[0_16px_40px_-12px_rgba(10,10,10,0.2)] focus:outline-none"
      >
        <div className="flex items-center gap-2">
          <span
            className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#BD0000]"
            aria-hidden="true"
          />
          <h2 id="confirm-dialog-title" className="font-serif text-lg font-semibold text-[#0A0A0A]">
            {title}
          </h2>
        </div>
        <p className="mt-2.5 text-sm leading-relaxed text-[#4A4A4F]">{message}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="kavitha-btn-secondary rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy || confirmDisabled}
            onClick={onConfirm}
            className="kavitha-btn-primary rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
