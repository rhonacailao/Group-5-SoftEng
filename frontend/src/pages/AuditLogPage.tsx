import { useCallback, useEffect, useState, Fragment } from "react";
import Card from "../components/Card";
import Badge, { type BadgeVariant } from "../components/Badge";
import ErrorBanner from "../components/ErrorBanner";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import {
  fetchAuditLog,
  valueRows,
  type AuditAction,
  type AuditEntry,
  type AuditLogResponse,
} from "../lib/auditLog";

const PAGE_SIZE = 20;

const ACTION_VARIANT: Record<AuditAction, BadgeVariant> = {
  ADD: "success",
  EDIT: "info",
  DELETE: "danger",
  RESTORE: "warning",
};

const inputClass =
  "rounded-full bg-[#e0d3ca] px-4 py-2 text-dark focus:outline-none focus:ring-2 focus:ring-fire-light disabled:opacity-60";
const selectClass =
  "rounded-full bg-[#e0d3ca] px-4 py-2 text-dark focus:outline-none focus:ring-2 focus:ring-fire-light disabled:opacity-60";
const actionButton =
  "rounded-md border border-light-grey bg-white px-3 py-1 text-sm transition-colors duration-200 ease-in-out hover:bg-light-grey disabled:opacity-60";

/** The old and new values of one entry, as two short lists of "field: value" */
function ValuesList({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div>
      <h5 className="mb-1 text-xs font-semibold uppercase text-dark-grey">{title}</h5>
      {rows.length === 0 ? (
        <p className="text-sm text-dark-grey">—</p>
      ) : (
        <dl className="flex flex-col gap-0.5 text-sm">
          {rows.map(([field, value]) => (
            <div key={field} className="flex gap-2">
              <dt className="font-semibold">{field}:</dt>
              <dd className="break-all">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/**
 * S4-DEV-08: the audit log viewer (superadmin only — the route and the back end both check).
 * Every create, edit, delete and restore saved through the app lands here with who did it,
 * when, and the values before and after. Newest first; filter by table, action, who, search
 * words and a date range. This page is read-only: entries cannot be edited or removed here.
 */
function AuditLogPage() {
  const [data, setData] = useState<AuditLogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ErrorInfo | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState("");
  const [table, setTable] = useState("");
  const [action, setAction] = useState("");
  const [by, setBy] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null); // the entry showing its old/new values

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      setLoading(true);
      fetchAuditLog({ search, table, action, by, from, to, page, pageSize: PAGE_SIZE })
        .then((res) => {
          if (stale) return;
          setData(res);
          setLoadError(null);
          setLoading(false);
        })
        .catch((err) => {
          if (stale) return;
          setLoadError(describeError(err));
          setLoading(false);
        });
    }, 300); // typing quickly should not ask the server for every keystroke
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [search, table, action, by, from, to, page, reloadKey]);

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtering =
    search.trim() !== "" || table !== "" || action !== "" || by.trim() !== "" || from !== "" || to !== "";

  const clearFilters = () => {
    setSearch("");
    setTable("");
    setAction("");
    setBy("");
    setFrom("");
    setTo("");
    setPage(1);
  };

  return (
    <section aria-labelledby="audit-title" className="p-8">
      <header className="mb-6">
        <h1 id="audit-title" className="text-3xl font-bold">
          Audit Log
        </h1>
        <p className="mt-1 text-sm text-dark-grey">
          Superadmin only. Who changed what in every module, newest first. Entries are
          recorded by the system and cannot be edited or deleted here.
        </p>
      </header>

      {loadError && !data && (
        <ErrorBanner title={loadError.title} message={loadError.message} onRetry={reload} />
      )}
      {loadError && data && (
        <div className="mb-4">
          <ErrorBanner title={loadError.title} message={loadError.message} onRetry={reload} />
        </div>
      )}

      {/*----------Filters----------*/}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative">
          <i
            className="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dark-grey"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search table, record, action, who..."
            aria-label="Search the audit log"
            className="w-72 rounded-full bg-[#e0d3ca] py-2 pl-9 pr-3 placeholder:text-dark-grey focus:outline-none focus:ring-2 focus:ring-fire-light"
          />
        </div>

        <label className="flex items-center gap-2 text-sm font-semibold">
          Table
          <select
            value={table}
            onChange={(e) => {
              setTable(e.target.value);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">All tables</option>
            {(data?.tables ?? []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 text-sm font-semibold">
          Action
          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">All actions</option>
            {(data?.actions ?? ["ADD", "EDIT", "DELETE", "RESTORE"]).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>

        <input
          type="search"
          value={by}
          onChange={(e) => {
            setBy(e.target.value);
            setPage(1);
          }}
          placeholder="Who (email)..."
          aria-label="Who did it (email)"
          className="w-52 rounded-full bg-[#e0d3ca] py-2 px-3 placeholder:text-dark-grey focus:outline-none focus:ring-2 focus:ring-fire-light"
        />

        <label className="flex items-center gap-2 text-sm font-semibold">
          From
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
            className={inputClass}
          />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          To
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
            className={inputClass}
          />
        </label>

        {filtering && (
          <button type="button" onClick={clearFilters} className={actionButton}>
            Clear filters
          </button>
        )}
      </div>

      {/*----------Entries----------*/}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-left">
          <caption className="sr-only">Audit log entries</caption>
          <thead>
            <tr className="text-sm text-dark-grey">
              <th scope="col" className="px-4 py-3 font-semibold">When</th>
              <th scope="col" className="px-4 py-3 font-semibold">Table</th>
              <th scope="col" className="px-4 py-3 font-semibold">Action</th>
              <th scope="col" className="px-4 py-3 font-semibold">Record</th>
              <th scope="col" className="px-4 py-3 font-semibold">Who</th>
              <th scope="col" className="px-4 py-3 font-semibold">
                <span className="sr-only">Values</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && (
              <tr className="border-t border-light-grey">
                <td colSpan={6} className="px-4 py-6 text-center text-dark-grey">
                  Loading the audit log...
                </td>
              </tr>
            )}
            {!loading && data && data.entries.length === 0 && (
              <tr className="border-t border-light-grey">
                <td colSpan={6} className="px-4 py-6 text-center text-dark-grey">
                  {filtering ? (
                    <>
                      No audit entries match these filters.{" "}
                      <button type="button" onClick={clearFilters} className="font-semibold underline">
                        Clear filters
                      </button>
                    </>
                  ) : (
                    "No audit entries yet. Changes saved through the app will appear here."
                  )}
                </td>
              </tr>
            )}
            {data?.entries.map((e: AuditEntry) => (
              <Fragment key={e.auditId}>
                <tr className="border-t border-light-grey align-top">
                  <td className="whitespace-nowrap px-4 py-3">{e.actionAt}</td>
                  <td className="px-4 py-3">{e.tableName}</td>
                  <td className="px-4 py-3">
                    <Badge variant={ACTION_VARIANT[e.action]}>{e.action}</Badge>
                  </td>
                  <td className="px-4 py-3 font-semibold">{e.recordKey}</td>
                  <td className="px-4 py-3">
                    {e.actorName}
                    {e.actorName !== e.actionBy && (
                      <span className="block text-xs text-dark-grey">{e.actionBy}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setOpenId(openId === e.auditId ? null : e.auditId)}
                      aria-expanded={openId === e.auditId}
                      aria-label={`${openId === e.auditId ? "Hide" : "Show"} values of ${e.tableName} ${e.recordKey}`}
                      className={actionButton}
                    >
                      {openId === e.auditId ? "Hide" : "Values"}
                    </button>
                  </td>
                </tr>
                {openId === e.auditId && (
                  <tr className="border-t border-light-grey bg-cream">
                    <td colSpan={6} className="px-4 py-3">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <ValuesList title="Before" rows={valueRows(e.oldValues)} />
                        <ValuesList title="After" rows={valueRows(e.newValues)} />
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>

      {/*----------Paging----------*/}
      {total > PAGE_SIZE && (
        <nav
          aria-label="Pagination"
          className="mt-4 flex items-center justify-between px-2 text-sm text-dark-grey"
        >
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(total, page * PAGE_SIZE)} of {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={actionButton}
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span>
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              className={actionButton}
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}

export default AuditLogPage;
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
