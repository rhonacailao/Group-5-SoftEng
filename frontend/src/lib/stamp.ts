// frontend/src/lib/stamp.ts
import type { ApiStamp } from './products';

// The stamp text the demo data uses, e.g. "CREATED system 2026-10-01 9:00 AM".
// (These types lived in the unrouted salesDetail.types.ts; stamp.ts is their home now.)
export type StampString = string;
export type StampAction = 'CREATED' | 'EDITED' | 'DELETED';
export interface ParsedStamp {
  action: StampAction;
  user: string;
  when: string; // display-ready
  raw: StampString;
}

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
// Used by components/Stamp.tsx. The back end sends { action, user, date }. The demo data still
// uses one line of text like "EDITED user1 2026-10-13 1:01 PM", so that form is understood too.
export function toStamp(
  value: ApiStamp | string | null | undefined,
): ApiStamp | null {
  if (!value) return null;
  if (typeof value !== 'string') return value;
  const match = value.match(/^(CREATED|EDITED|DELETED|RESTORED)\s+(\S+)\s*(.*)$/i);
  if (!match) return { action: 'CREATED', user: 'system', date: value || null };
  return { action: match[1].toUpperCase(), user: match[2], date: match[3] || null };
}