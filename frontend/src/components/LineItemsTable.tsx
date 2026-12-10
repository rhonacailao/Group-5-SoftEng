// frontend/src/components/sales/LineItemsTable.tsx
import { useMemo, useState } from "react";
import type { SaleLine, Status } from "../lib/salesDetail.types";
import StampCell from "./StampCell";

interface Props {
  lines: SaleLine[];
  /** Admin/Superadmin see Status + Stamp + status tabs. */
  showAudit: boolean;
  onAdd: () => void;
  onEdit: (line: SaleLine) => void;
  onDelete: (line: SaleLine) => void;
  onRestore: (line: SaleLine) => void;
}

const peso = (n: number) =>
  n.toLocaleString("en-PH", { style: "currency", currency: "PHP" });

type Tab = Status | "All";

export default function LineItemsTable({
  lines,
  showAudit,
  onAdd,
  onEdit,
  onDelete,
  onRestore,
}: Props) {
  const [tab, setTab] = useState<Tab>("Active");

  const counts = useMemo(
    () => ({
      Active: lines.filter((l) => l.status === "Active").length,
      Inactive: lines.filter((l) => l.status === "Inactive").length,
      All: lines.length,
    }),
    [lines],
  );

  const visible = useMemo(() => {
    if (!showAudit) return lines.filter((l) => l.status === "Active");
    if (tab === "All") return lines;
    return lines.filter((l) => l.status === tab);
  }, [lines, tab, showAudit]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-800">Line Items</h2>
          {showAudit && (
            <div className="ml-2 inline-flex rounded-md border border-slate-200 p-0.5 text-xs">
              {(["Active", "Inactive", "All"] as Tab[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`rounded px-2.5 py-1 font-medium transition ${
                    tab === t
                      ? "bg-slate-800 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {t} ({counts[t]})
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          onClick={onAdd}
          className="rounded-md bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-700"
        >
          + Add Line
        </button>
      </header>

      {visible.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500">
          No {showAudit && tab !== "All" ? tab.toLowerCase() : ""} lines yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2">Product</th>
                <th className="px-4 py-2">Unit</th>
                <th className="px-4 py-2 text-right">Qty</th>
                <th className="px-4 py-2 text-right">Unit Price</th>
                <th className="px-4 py-2 text-right">Line Total</th>
                {showAudit && <th className="px-4 py-2">Status</th>}
                {showAudit && <th className="px-4 py-2">Stamp</th>}
                <th className="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((l) => {
                const deleted = l.status === "Inactive";
                return (
                  <tr
                    key={`${l.transNo}-${l.prodCode}`}
                    className={
                      deleted
                        ? "bg-slate-50/70 text-slate-400"
                        : "hover:bg-slate-50"
                    }
                  >
                    <td className="px-4 py-2">
                      <div className="font-medium text-slate-800">
                        {l.description}
                      </div>
                      <div className="font-mono text-xs text-slate-400">
                        {l.prodCode}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-slate-600">{l.unit}</td>
                    <td className="px-4 py-2 text-right">{l.quantity}</td>
                    <td className="px-4 py-2 text-right">
                      {peso(l.unitPrice)}
                    </td>
                    <td className="px-4 py-2 text-right font-semibold">
                      {peso(l.lineTotal)}
                    </td>
                    {showAudit && (
                      <td className="px-4 py-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            deleted
                              ? "bg-slate-200 text-slate-600"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {l.status}
                        </span>
                      </td>
                    )}
                    {showAudit && (
                      <td className="px-4 py-2">
                        <StampCell stamp={l.stamp} compact />
                      </td>
                    )}
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      {deleted ? (
                        <button
                          onClick={() => onRestore(l)}
                          className="rounded px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                        >
                          Restore
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => onEdit(l)}
                            className="rounded px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => onDelete(l)}
                            className="ml-1 rounded px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
