// frontend/src/components/common/StampCell.tsx
import { parseStamp, stampTone } from "../lib/stamp";

interface Props {
  stamp: string | null | undefined;
  /** Optional: hide the "who" part on narrow tables. */
  compact?: boolean;
}

export default function StampCell({ stamp, compact = false }: Props) {
  const parsed = parseStamp(stamp);
  if (!parsed) {
    return <span className="text-xs text-slate-400">{stamp ?? "—"}</span>;
  }
  return (
    <span
      title={parsed.raw}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${stampTone[parsed.action]}`}
    >
      <span className="font-semibold">{parsed.action}</span>
      {!compact && <span className="opacity-80">· {parsed.user}</span>}
      <span className="opacity-70">{parsed.when}</span>
    </span>
  );
}
