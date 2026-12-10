import { useEffect, useState } from "react";
import Card from "../components/Card";
import ErrorBanner from "../components/ErrorBanner";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import {
  listReports,
  runReport,
  type Report,
  type ReportColumn,
  type ReportCode,
  type ReportListItem,
  type ReportRow,
} from "../lib/reportApi";

// S4-DEV-04: Reports part 1. The list on the left is whatever the server says this person may open
// (one right per report). "Print / Save as PDF" calls window.print(): the browser's print dialog has a
// "Save as PDF" destination, so no PDF library is needed. The print rules at the bottom hide everything
// except the report itself (.print-area).

const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

function cell(value: ReportRow[string], type: ReportColumn["type"]) {
  if (value === null || value === undefined || value === "") return "";
  if (type === "money" && typeof value === "number") return money.format(value);
  return String(value);
}

// S4-DEV-05: the three Top reports need a date range and a Top N. They start on January 1 of this year
// up to today, Top 10, so the first look already shows something.
const TOP_REPORTS: ReportCode[] = ["top-customers", "top-products", "top-sales"];
const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const topDefaults = (): Record<string, string> => ({
  start: `${new Date().getFullYear()}-01-01`,
  end: isoDay(new Date()),
  topN: "10",
});

const input =
  "rounded-md border border-light-grey bg-white px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-fire-light";

export default function ReportsPage() {
  const [available, setAvailable] = useState<ReportListItem[] | null>(null);
  const [selected, setSelected] = useState<ReportCode | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0); // "Try again" bumps this to run the same report again
  const [result, setResult] = useState<{ key: string; report?: Report; error?: ErrorInfo } | null>(null);
  const [listError, setListError] = useState<ErrorInfo | null>(null);

  useEffect(() => {
    listReports()
      .then((res) => {
        setAvailable(res.reports);
        setSelected(res.reports[0]?.code ?? null);
        if (res.reports[0] && TOP_REPORTS.includes(res.reports[0].code)) setFilters(topDefaults());
      })
      .catch((err) => setListError(describeError(err)));
  }, []);

  // One key per (report, filters, attempt). The answer is kept with its key, so "loading" is simply
  // "the newest key has no answer yet" and the effect never has to set state before it fetches.
  // A half-typed code (the server wants 5 digits, or 2 to 4 characters) is not sent yet, so typing never shows an error.
  const sent = Object.fromEntries(
    Object.entries(filters).filter(([name, value]) => {
      const v = value.trim();
      if (name === "empNo") return v.length === 5;
      if (name === "deptCode" || name === "jobCode") return v.length >= 2;
      if (name === "start" || name === "end") return /^\d{4}-\d{2}-\d{2}$/.test(v); // a half-picked date is not sent
      if (name === "topN") return /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 100;
      return v !== "";
    }),
  );
  const key = selected ? JSON.stringify([selected, sent, attempt]) : null;

  useEffect(() => {
    if (!selected || !key) return;
    let stale = false;
    runReport(selected, sent)
      .then((res) => { if (!stale) setResult({ key, report: res.report }); })
      .catch((err) => { if (!stale) setResult({ key, error: describeError(err) }); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `sent` is rebuilt every render; `key` already holds its content
  }, [selected, key]);

  const current = result && result.key === key ? result : null;
  const loading = key !== null && current === null;
  const report = current?.report ?? null;
  const error = listError ?? current?.error ?? null;

  const pick = (code: ReportCode) => {
    setSelected(code);
    setFilters(TOP_REPORTS.includes(code) ? topDefaults() : {}); // filters belong to one report
  };
  const setFilter = (key: string, value: string) => setFilters((f) => ({ ...f, [key]: value }));

  return (
    <section aria-labelledby="reports-title" className="flex flex-col gap-6">
      <h1 id="reports-title" className="text-5xl font-bold leading-none print:hidden">Reports</h1>

      {error && <ErrorBanner title={error.title} message={error.message} onRetry={() => setAttempt((n) => n + 1)} />}

      {available && available.length === 0 && (
        <p className="print:hidden">You have no report rights yet. Ask an administrator.</p>
      )}

      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Reports" className="flex flex-col gap-2 print:hidden">
          {(available ?? []).map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => pick(item.code)}
              aria-current={item.code === selected ? "page" : undefined}
              className={`rounded-md px-4 py-2 text-left text-sm font-semibold transition-colors duration-200 ease-in-out ${
                item.code === selected ? "bg-fire text-white" : "bg-cream hover:bg-light-grey"
              }`}
            >
              {item.title}
            </button>
          ))}
        </nav>

        <Card className="print-area flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-end gap-3 print:hidden">
            {selected === "product-master-list" && (
              <label className="flex flex-col gap-1 text-sm font-semibold">
                Status
                <select
                  className={input}
                  value={filters.status ?? "active"}
                  onChange={(e) => setFilter("status", e.target.value)}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="all">All</option>
                </select>
              </label>
            )}
            {selected && TOP_REPORTS.includes(selected) && (
              <>
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  From
                  <input type="date" className={input} value={filters.start ?? ""} max={filters.end || undefined} onChange={(e) => setFilter("start", e.target.value)} />
                </label>
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  To
                  <input type="date" className={input} value={filters.end ?? ""} min={filters.start || undefined} onChange={(e) => setFilter("end", e.target.value)} />
                </label>
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  Top N (1 to 100)
                  <input type="number" min={1} max={100} className={`${input} w-28`} value={filters.topN ?? ""} onChange={(e) => setFilter("topN", e.target.value)} />
                </label>
              </>
            )}
            {selected === "employee-job-history" && (
              <>
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  Employee no.
                  <input className={input} maxLength={5} value={filters.empNo ?? ""} onChange={(e) => setFilter("empNo", e.target.value)} placeholder="00001" />
                </label>
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  Department code
                  <input className={input} maxLength={4} value={filters.deptCode ?? ""} onChange={(e) => setFilter("deptCode", e.target.value)} placeholder="IT" />
                </label>
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  Job code
                  <input className={input} maxLength={4} value={filters.jobCode ?? ""} onChange={(e) => setFilter("jobCode", e.target.value)} placeholder="PR1" />
                </label>
              </>
            )}
            <button
              type="button"
              disabled={!report}
              onClick={() => window.print()}
              className="ml-auto rounded-full bg-fire px-5 py-2 text-sm font-bold text-white transition-colors duration-200 ease-in-out hover:bg-fire-light disabled:opacity-50"
            >
              <i className="fa-solid fa-print mr-2" aria-hidden="true" />
              Print / Save as PDF
            </button>
          </div>

          {loading && <p role="status">Loading…</p>}

          {report && !loading && (
            <>
              <header>
                <h2 className="text-2xl font-bold">{report.title}</h2>
                <p className="text-sm">
                  Generated {new Date(report.generatedAt).toLocaleString()} · {report.total} row{report.total === 1 ? "" : "s"}
                </p>
                {report.filters.start && (
                  <p className="text-sm">
                    {report.filters.start} to {report.filters.end} · Top {report.filters.topN}
                  </p>
                )}
                {report.truncated && (
                  <p className="text-sm font-semibold">Only the first {report.total} rows are shown. Narrow the filters.</p>
                )}
              </header>
              {report.total === 0 ? (
                <p>No rows match.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr>
                        {report.columns.map((c) => (
                          <th key={c.key} scope="col" className={`border-b border-light-grey px-2 py-2 ${c.type === "money" || c.type === "number" ? "text-right" : ""}`}>
                            {c.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.rows.map((row, i) => (
                        <tr key={i} className="break-inside-avoid border-b border-light-grey/60">
                          {report.columns.map((c) => (
                            <td key={c.key} className={`px-2 py-1 ${c.type === "money" || c.type === "number" ? "text-right tabular-nums" : ""}`}>
                              {cell(row[c.key], c.type)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    </section>
  );
}
