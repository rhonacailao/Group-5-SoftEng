// frontend/src/lib/stamp.ts
import type { ParsedStamp, StampAction, StampString } from './salesDetail.types';

const RE = /^(CREATED|EDITED|DELETED)\s+(\S+)\s+(.+)$/;

/**
 * Parse a stamp string. Returns null if the string doesn't match the
 * documented format — the UI should then fall back to showing the raw text.
 */
export function parseStamp(stamp: StampString | null | undefined): ParsedStamp | null {
  if (!stamp) return null;
  const m = RE.exec(stamp.trim());
  if (!m) return null;
  return {
    action: m[1] as StampAction,
    user: m[2],
    when: m[3],
    raw: stamp,
  };
}

export const stampTone: Record<StampAction, string> = {
  CREATED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  EDITED: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  DELETED: 'bg-rose-50 text-rose-700 ring-rose-600/20',
};