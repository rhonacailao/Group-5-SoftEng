import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Card from "../components/Card";
import ErrorBanner from "../components/ErrorBanner";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import { money } from "../lib/products";
import {
  balanceApi,
  CUSTOMER_FILTERS,
  TRANSACTION_STATUSES,
  type CustomerBalancesResponse,
  type TransactionBalancesResponse,
} from "../lib/balanceApi";

// S4-DEV-06: how much each sale and each customer still owes. Two views of the same numbers:
//   By transaction : one row per sale (total, paid, balance, status)
//   By customer    : one row per customer; "View sales" jumps to that customer's transactions
// Open from the Sales page. The server needs at least one Sales right on every request.

type View = "transactions" | "customers";

const input =
  "rounded-md border border-light-grey bg-white px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-fire-light";
const tabClass = (on: boolean) =>
  `rounded-md px-4 py-1.5 text-sm font-semibold ${
    on ? "bg-fire text-white shadow-lg" : "border border-light-grey bg-white transition-colors duration-200 ease-in-out hover:bg-light-grey"
  }`;

// A balance that is still owed is shown plainly; an overpaid one gets a minus sign
const balanceClass = (n: number) => (n > 0 ? "font-semibold" : "");

type Answer =
  | { key: string; view: "transactions"; data: TransactionBalancesResponse }
  | { key: string; view: "customers"; data: CustomerBalancesResponse }
  | { key: string; error: ErrorInfo };

export default function BalancesPage() {
  const [view, setView] = useState<View>("transactions");
  const [search, setSearch] = useState("");
  const [typed, setTyped] = useState(""); // what is in the box; `search` follows it after a short pause
  const [status, setStatus] = useState("");
  const [filter, setFilter] = useState("");
  const [custNo, setCustNo] = useState(""); // set by "View sales" on a customer row
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);

  // wait for a pause in typing before asking the server
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [typed]);

  // One key per question; the answer keeps its key, so "loading" = "the newest key has no answer yet"
  const key = JSON.stringify([view, search, status, filter, custNo, page, attempt]);
  useEffect(() => {
    let stale = false;
    const done = (a: Answer) => { if (!stale) setAnswer(a); };
    const fail = (err: unknown) => done({ key, error: describeError(err) });
    if (view === "transactions") {
      balanceApi.transactions({ search, status, custNo, page }).then((data) => done({ key, view, data })).catch(fail);
    } else {
      balanceApi.customers({ search, filter, page }).then((data) => done({ key, view, data })).catch(fail);
    }
    return () => { stale = true; };
    // `key` already holds every input of the question
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = answer && answer.key === key ? answer : null;
  const loading = current === null;
  const error = current && "error" in current ? current.error : null;
  const tx = current && "view" in current && current.view === "transactions" ? current.data : null;
  const cu = current && "view" in current && current.view === "customers" ? current.data : null;
  const data = tx ?? cu;

  const switchView = (next: View) => {
    setView(next); setPage(1); setStatus(""); setFilter(""); setCustNo("");
  };
  const showSalesOf = (c: string) => {
    setView("transactions"); setPage(1); setStatus(""); setCustNo(c); setTyped(""); setSearch("");
  };

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section aria-labelledby="balances-title" className="flex flex-col gap-6">
      <header>
        <h1 id="balances-title" className="text-5xl font-bold leading-none">Balances</h1>
        <p className="mt-2 text-dark-grey">What each sale and each customer still owes.</p>
        <Link to="/sales" className="mt-2 inline-block text-sm font-semibold underline underline-offset-2 hover:no-underline">
          ← Back to Sales
        </Link>
      </header>

      {error && <ErrorBanner title={error.title} message={error.message} onRetry={() => setAttempt((n) => n + 1)} />}

      <Card className="flex flex-col gap-4 p-6">
        <div role="tablist" aria-label="Balance view" className="flex gap-2">
          <button type="button" role="tab" aria-selected={view === "transactions"} className={tabClass(view === "transactions")} onClick={() => switchView("transactions")}>
            By transaction
          </button>
          <button type="button" role="tab" aria-selected={view === "customers"} className={tabClass(view === "customers")} onClick={() => switchView("customers")}>
            By customer
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Search
            <input
              className={input}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={view === "transactions" ? "Transaction, date or customer" : "Customer number or name"}
              maxLength={100}
            />
          </label>
          {view === "transactions" ? (
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Status
              <select className={input} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
                {TRANSACTION_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          ) : (
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Show
              <select className={input} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
                {CUSTOMER_FILTERS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          )}
          {view === "transactions" && custNo && (
            <button type="button" className="rounded-md border border-light-grey bg-white px-3 py-2 text-sm hover:bg-light-grey" onClick={() => { setCustNo(""); setPage(1); }}>
              Customer {custNo} ✕
            </button>
          )}
        </div>

        {loading && <p role="status">Loading…</p>}

        {data && !loading && (
          <>
            <dl className="grid gap-3 sm:grid-cols-3" aria-label="Totals for everything that matches">
              {[
                ["Sales total", data.totals.salesTotal],
                ["Paid", data.totals.amountPaid],
                ["Balance due", data.totals.balanceDue],
              ].map(([label, value]) => (
                <div key={label as string} className="rounded-md bg-cream px-4 py-3">
                  <dt className="text-xs uppercase tracking-wide">{label}</dt>
                  <dd className="text-xl font-bold tabular-nums">{money(value as number)}</dd>
                </div>
              ))}
            </dl>

            {data.total === 0 ? (
              <p>No rows match.</p>
            ) : (
              <div className="overflow-x-auto">
                {tx && (
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr>
                        {["Transaction", "Date", "Customer", "Total", "Paid", "Balance", "Status"].map((h, i) => (
                          <th key={h} scope="col" className={`border-b border-light-grey px-2 py-2 ${i >= 3 && i <= 5 ? "text-right" : ""}`}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {tx.transactions.map((t) => (
                        <tr key={t.transNo} className="border-b border-light-grey/60">
                          <td className="px-2 py-1">{t.transNo}</td>
                          <td className="px-2 py-1">{t.salesDate}</td>
                          <td className="px-2 py-1">{t.customer ? `${t.customer.custName} (${t.customer.custNo})` : ""}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{money(t.salesTotal)}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{money(t.amountPaid)}</td>
                          <td className={`px-2 py-1 text-right tabular-nums ${balanceClass(t.balanceDue)}`}>{money(t.balanceDue)}</td>
                          <td className="px-2 py-1">{t.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {cu && (
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr>
                        {["Customer", "Sales", "Total", "Paid", "Balance", ""].map((h, i) => (
                          <th key={h || "actions"} scope="col" className={`border-b border-light-grey px-2 py-2 ${i >= 1 && i <= 4 ? "text-right" : ""}`}>
                            {h || <span className="sr-only">Actions</span>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {cu.customers.map((c) => (
                        <tr key={c.custNo} className="border-b border-light-grey/60">
                          <td className="px-2 py-1">{c.custName} ({c.custNo})</td>
                          <td className="px-2 py-1 text-right tabular-nums">{c.transactionCount}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{money(c.salesTotal)}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{money(c.amountPaid)}</td>
                          <td className={`px-2 py-1 text-right tabular-nums ${balanceClass(c.balanceDue)}`}>{money(c.balanceDue)}</td>
                          <td className="px-2 py-1 text-right">
                            {c.transactionCount > 0 && (
                              <button type="button" className="text-sm font-semibold underline underline-offset-2 hover:no-underline" onClick={() => showSalesOf(c.custNo)}>
                                View sales
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {data.total > 0 && (
              <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <span>
                  Showing {(data.page - 1) * data.pageSize + 1}–{Math.min(data.total, data.page * data.pageSize)} of {data.total}
                </span>
                <div className="flex items-center gap-2">
                  <button type="button" className="rounded-md border border-light-grey bg-white px-3 py-1 hover:bg-light-grey disabled:opacity-60" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                  <span>Page {page} of {pageCount}</span>
                  <button type="button" className="rounded-md border border-light-grey bg-white px-3 py-1 hover:bg-light-grey disabled:opacity-60" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Next</button>
                </div>
              </nav>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
