import type { Toast } from "../lib/useToasts";

/**
 * Shows the messages from useToasts() (lib/useToasts.ts); they are read out by screen readers.
 * Put this INSIDE an open <dialog> when the message belongs to it: a modal dialog sits above
 * everything else on the page, so a toast outside it would be hidden behind the backdrop.
 */
export function ToastRegion({ toasts }: { toasts: Toast[] }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2"
    >
      {toasts.map((t) => (
        <p
          key={t.id}
          className="rounded-md bg-dark px-4 py-2 text-sm text-white shadow-lg"
        >
          {t.message}
        </p>
      ))}
    </div>
  );
}

export default ToastRegion;
