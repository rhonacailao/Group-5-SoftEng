import { Fragment, useEffect, useState } from "react";
import AuditDetail from "../components/AuditDetail";
import Card from "../components/Card";
import EmptyState from "../components/EmptyState";
import ErrorBanner from "../components/ErrorBanner";
import { Field, inputClass } from "../components/reports/ReportFilters";
import { ACTIONS, listAuditLog, type AuditEntry } from "../lib/auditApi";
import { describeError, type ErrorInfo } from "../lib/errorInfo";

const blank = { actionBy: "", action: "", tableName: "", recordKey: "", start: "", end: "", limit: "100" };

/** Superadmin only (route guard in App.tsx). Read only: the log is append-only. */
export default function AuditLogPage() {
  const [draft, setDraft] = useState(blank);
  const [query, setQuery] = useState({ filters: blank, run: 0 });
  const [result, setResult] = useState<{ run: number; entries?: AuditEntry[]; error?: ErrorInfo } | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    let stale = false;
    const { filters, run } = query;
    listAuditLog(filters)
      .then((res) => { if (!stale) setResult({ run, entries: res.entries }); })
      .catch((err) => { if (!stale) setResult({ run, error: describeError(err) }); });
    return () => { stale = true; };
  }, [query]);

  const apply = (filters: typeof blank) => {
    setOpen(null);
    setQuery((q) => ({ filters, run: q.run + 1 }));
  };
  const bind = (name: keyof typeof blank) => ({
    value: draft[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDraft({ ...draft, [name]: e.target.value }),
  });

  const current = result?.run === query.run ? result : null;
  const badRange = !!draft.start && !!draft.end && draft.start > draft.end;

  return (
    <section aria-labelledby="audit-title" className="flex flex-col gap-6">
      <h1 id="audit-title" className="text-5xl font-bold leading-none">Audit Log</h1>

      <Card className="flex flex-col gap-4 p-6">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); apply(draft); }}>
          <Field label="User email" {...bind("actionBy")} />
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Action
            <select className={inputClass} {...bind("action")}>
              <option value="">All</option>
              {ACTIONS.map((a) => <option key={a}>{a}</option>)}
            </select>
          </label>
          <Field label="Table" placeholder="product" {...bind("tableName")} />
          <Field label="Record key" {...bind("recordKey")} />
          <Field label="From" type="date" {...bind("start")} />
          <Field label="To" type="date" {...bind("end")} />
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Rows
            <select className={inputClass} {...bind("limit")}>
              {["100", "500", "1000"].map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
          <button type="submit" disabled={badRange} className="rounded-full bg-fire px-5 py-2 text-sm font-bold text-white hover:bg-fire-light disabled:opacity-50">
            Apply filters
          </button>
          <button type="button" className="px-3 py-2 text-sm font-semibold underline" onClick={() => { setDraft(blank); apply(blank); }}>
            Clear
          </button>
        </form>
        {badRange && <p role="alert" className="text-sm font-semibold">End date must be on or after the start date.</p>}

        {!current && <p role="status">Loading…</p>}
        {current?.error && (
          <ErrorBanner title={current.error.title} message={current.error.message} onRetry={() => apply(query.filters)} />
        )}
        {current?.entries?.length === 0 && (
          <EmptyState title="No entries match" icon="fa-clock-rotate-left">Clear or widen the filters.</EmptyState>
        )}
        {!!current?.entries?.length && (
          <div className="overflow-x-auto">
            <p className="mb-2 text-sm text-dark-grey">
              {current.entries.length} entries, oldest first
              {current.entries.length === Number(query.filters.limit) && ". Row limit reached, so newer entries may be hidden."}
            </p>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-light-grey">
                  {["When", "User", "Action", "Table", "Record", ""].map((h, i) => (
                    <th key={i} scope="col" className="px-2 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {current.entries.map((e) => (
                  <Fragment key={e.auditId}>
                    <tr className="border-b border-light-grey/60">
                      <td className="whitespace-nowrap px-2 py-1">
                        <time dateTime={e.actionAt}>{new Date(e.actionAt).toLocaleString()}</time>
                      </td>
                      <td className="px-2">{e.actionBy}</td>
                      <td className="px-2 font-semibold">{e.action}</td>
                      <td className="px-2">{e.tableName}</td>
                      <td className="px-2">{e.recordKey}</td>
                      <td className="px-2 text-right">
                        <button type="button" aria-expanded={open === e.auditId} className="font-semibold underline" onClick={() => setOpen(open === e.auditId ? null : e.auditId)}>
                          {open === e.auditId ? "Hide" : "Details"}
                        </button>
                      </td>
                    </tr>
                    {open === e.auditId && (
                      <tr><td colSpan={6} className="bg-cream p-3"><AuditDetail entry={e} /></td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  );
}
