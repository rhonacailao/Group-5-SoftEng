import { useEffect, useState } from "react";
import Card from "../components/Card";
import EmptyState from "../components/EmptyState";
import ErrorBanner from "../components/ErrorBanner";
import ReportFilters from "../components/reports/ReportFilters";
import ReportSheet from "../components/reports/ReportSheet";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import { listReports, runReport, type Report, type ReportCode } from "../lib/reportApi";
import { REPORTS, defaultFilters, filterProblem, sendable, type Filters } from "../lib/reportConfig";

// Reports the viewer has no right to stay listed but locked, so they know what to ask for.
// "Print / Save as PDF" uses the browser print dialog; print rules live in index.css.

const codes = Object.keys(REPORTS) as ReportCode[];
const groups = [...new Set(codes.map((c) => REPORTS[c].group))];

export default function ReportsPage() {
  const [allowed, setAllowed] = useState<ReportCode[] | null>(null);
  const [selected, setSelected] = useState<ReportCode | null>(null);
  const [filters, setFilters] = useState<Filters>({});
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; report?: Report; error?: ErrorInfo } | null>(null);
  const [listError, setListError] = useState<ErrorInfo | null>(null);

  const pick = (code: ReportCode) => {
    setSelected(code);
    setFilters(defaultFilters(code));
  };

  useEffect(() => {
    listReports()
      .then((res) => {
        setListError(null);
        setAllowed(res.reports.map((r) => r.code));
        if (res.reports[0]) pick(res.reports[0].code);
      })
      .catch((err) => setListError(describeError(err)));
  }, [attempt]);

  const problem = selected ? filterProblem(selected, filters) : null;
  const sent = sendable(filters);
  const key = selected && !problem ? JSON.stringify([selected, sent, attempt]) : null;

  useEffect(() => {
    if (!selected || !key) return;
    let stale = false;
    runReport(selected, sent)
      .then((res) => { if (!stale) setResult({ key, report: res.report }); })
      .catch((err) => { if (!stale) setResult({ key, error: describeError(err) }); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` already holds the content of `sent`
  }, [selected, key]);

  const current = result && result.key === key ? result : null;
  const report = current?.report ?? null;
  const error = listError ?? current?.error ?? null;

  return (
    <section aria-labelledby="reports-title" className="flex flex-col gap-6">
      {selected && REPORTS[selected].landscape && <style>{"@page { size: landscape; }"}</style>}
      <h1 id="reports-title" className="text-5xl font-bold leading-none print:hidden">Reports</h1>

      {error && <ErrorBanner title={error.title} message={error.message} onRetry={() => setAttempt((n) => n + 1)} />}
      {!allowed && !listError && <p role="status">Loading…</p>}
      {allowed?.length === 0 && (
        <EmptyState title="No report access yet" icon="fa-lock">Ask an administrator to give you a report right.</EmptyState>
      )}

      {selected && allowed && (
        <div className="grid gap-6 lg:grid-cols-[16rem_1fr] print:block">
          <nav aria-label="Reports" className="flex flex-col gap-4 print:hidden">
            {groups.map((group) => (
              <div key={group} className="flex flex-col gap-1">
                <h2 className="text-sm font-bold text-dark-grey">{group}</h2>
                {codes.filter((c) => REPORTS[c].group === group).map((code) => {
                  const locked = !allowed.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      disabled={locked}
                      title={locked ? `Needs the ${REPORTS[code].right} right` : undefined}
                      onClick={() => pick(code)}
                      aria-current={code === selected ? "page" : undefined}
                      className={`flex items-center justify-between rounded-md px-4 py-2 text-left text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                        code === selected ? "bg-fire text-white" : "bg-cream enabled:hover:bg-light-grey"
                      }`}
                    >
                      {REPORTS[code].title}
                      {locked && <i className="fa-solid fa-lock" role="img" aria-label="No access" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <Card className="flex min-w-0 flex-col gap-4 p-6 print:bg-transparent print:p-0 print:shadow-none">
            <div className="flex flex-wrap items-end gap-3 print:hidden">
              <ReportFilters kind={REPORTS[selected].filters} value={filters} onChange={setFilters} />
              <button
                type="button"
                disabled={!report}
                onClick={() => window.print()}
                className="ml-auto rounded-full bg-fire px-5 py-2 text-sm font-bold text-white hover:bg-fire-light disabled:opacity-50"
              >
                <i className="fa-solid fa-print mr-2" aria-hidden="true" />
                Print / Save as PDF
              </button>
            </div>
            {problem && <p role="alert" className="text-sm font-semibold print:hidden">{problem}</p>}
            {key && !current && <p role="status">Loading…</p>}
            {report && <ReportSheet report={report} />}
          </Card>
        </div>
      )}
    </section>
  );
}
