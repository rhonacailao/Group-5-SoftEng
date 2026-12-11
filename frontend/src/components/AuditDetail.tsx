import type { AuditEntry } from "../lib/auditLog";

const show = (v: unknown) =>
  v === undefined || v === null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);

/** Field by field, before and after. Changed fields are bold. */
export default function AuditDetail({ entry }: { entry: AuditEntry }) {
  const before = entry.oldValues ?? {};
  const after = entry.newValues ?? {};
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  if (fields.length === 0) return <p className="text-sm text-dark-grey">No field values were saved for this entry.</p>;

  return (
    <table className="w-full text-left text-sm">
      <thead>
        <tr><th scope="col">Field</th><th scope="col">Before</th><th scope="col">After</th></tr>
      </thead>
      <tbody>
        {fields.map((f) => (
          <tr key={f} className={show(before[f]) !== show(after[f]) ? "font-bold" : ""}>
            <th scope="row" className="py-1 pr-3 font-[inherit]">{f}</th>
            <td className="break-all pr-3">{show(before[f])}</td>
            <td className="break-all">{show(after[f])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
