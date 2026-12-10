import { useCallback, useEffect, useRef, useState } from "react";

export type Toast = { id: number; message: string };

const TOAST_MS = 4000;

/** Short confirmations ("Quantity saved ..."). They fade after 4 s. Show them with <ToastRegion>. */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => window.clearTimeout(t));
  }, []);

  const notify = useCallback((message: string) => {
    const id = nextId.current++;
    setToasts((list) => [...list, { id, message }]);
    timers.current.push(
      window.setTimeout(
        () => setToasts((list) => list.filter((t) => t.id !== id)),
        TOAST_MS,
      ),
    );
  }, []);

  return { toasts, notify };
}