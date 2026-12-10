import { useEffect, useId, useState } from "react";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import { money, saveMessage, today } from "../lib/products";
import { saleApi } from "../lib/saleApi";
import { checkAmount, fieldErrors, type PaymentsResponse } from "../lib/sales";
import Badge from "./Badge";
import ErrorBanner from "./ErrorBanner";
import Stamp from "./Stamp";

type Props = {
  transNo: string;
  /** The offline demo account has no server: it uses the in-memory sample sales */
  isDemo: boolean;
  /** SALE_EDIT: may record a payment. Seeing the payments needs any Sale Detail right. */
  canRecord: boolean;
  /** Admins and superadmins see who recorded each payment */
  seesStamps: boolean;
  /** The sale total the dialog shows. When a line changes it, the balance is asked for again. */
  saleTotal: number;
  /** Tells the dialog a payment was saved (it shows a message) */
  onRecorded: (message: string) => void;
};

const inputClass =
  "w-full rounded-full bg-[#e0d3ca] px-4 py-2 text-dark focus:outline-none focus:ring-2 focus:ring-fire-light disabled:opacity-60";

/**
 * Payments of one sale: what it is worth, what was paid, what is still due, and a form to record
 * the next payment. A sale can be paid in parts (a deposit first), never beyond the balance. The
 * receipt number (OR000001 ...) is given out by the server when the payment is saved.
 */
function SalePayments({
  transNo,
  isDemo,
  canRecord,
  seesStamps,
  saleTotal,
  onRecorded,
}: Props) {
  const uid = useId();
  const [data, setData] = useState<PaymentsResponse | null>(null);
  const [loadError, setLoadError] = useState<ErrorInfo | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [payDate, setPayDate] = useState(today());
  const [amount, setAmount] = useState("");
  const [amountError, setAmountError] = useState("");
  const [dateError, setDateError] = useState("");
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);

  // Loads again when the sale total changes: a line was added, changed or deleted in the dialog
  useEffect(() => {
    let stale = false;
    saleApi
      .payments(isDemo, transNo)
      .then((res) => {
        if (stale) return;
        setData(res);
        setLoadError(null);
      })
      .catch((err) => {
        if (!stale) setLoadError(describeError(err));
      });
    return () => {
      stale = true;
    };
  }, [transNo, isDemo, saleTotal, reloadKey]);

  const summary = data?.summary;
  const due = summary?.balanceDue ?? 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const problem = amount.trim() === "" ? "Amount is required." : checkAmount(amount);
    setAmountError(problem ?? "");
    setDateError(payDate ? "" : "Payment date is required.");
    setServerError("");
    if (problem || !payDate) return;
    setSaving(true);
    try {
      const res = await saleApi.recordPayment(isDemo, transNo, {
        payDate,
        amount: amount.trim(),
      });
      setData((old) =>
        old
          ? {
              ...old,
              payments: [...old.payments, res.payment].sort(
                (a, b) =>
                  a.payDate.localeCompare(b.payDate) ||
                  a.orNo.localeCompare(b.orNo),
              ),
              summary: res.summary,
            }
          : old,
      );
      setAmount("");
      onRecorded(
        `Payment ${res.payment.orNo} recorded · ${money(res.payment.amount)} · balance due ${money(res.summary.balanceDue)}`,
      );
      if (seesStamps) setReloadKey((k) => k + 1); // the new row's stamp comes from the audit log
    } catch (err) {
      const fields = fieldErrors(err);
      if (fields.payDate) setDateError(fields.payDate);
      if (fields.amount) setAmountError(fields.amount);
      if (!fields.payDate && !fields.amount) setServerError(saveMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const status =
    summary && summary.total > 0
      ? due === 0
        ? { variant: "success" as const, text: "Paid in full" }
        : due < 0
          ? { variant: "warning" as const, text: "Overpaid" }
          : summary.amountPaid > 0
            ? { variant: "info" as const, text: "Partly paid" }
            : { variant: "danger" as const, text: "Unpaid" }
      : null;

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className="flex flex-col gap-4 rounded-xl border border-light-grey p-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h3 id={`${uid}-title`} className="text-lg font-semibold">
          Payments
        </h3>
        {status && <Badge variant={status.variant}>{status.text}</Badge>}
      </div>

      {loadError && (
        <ErrorBanner
          title={loadError.title}
          message={loadError.message}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      )}

      {summary && (
        <dl className="grid gap-4 rounded-xl bg-light-grey/50 p-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-dark-grey">Sale total</dt>
            <dd className="font-semibold">{money(summary.total)}</dd>
          </div>
          <div>
            <dt className="text-sm text-dark-grey">Paid so far</dt>
            <dd className="font-semibold">{money(summary.amountPaid)}</dd>
          </div>
          <div>
            <dt className="text-sm text-dark-grey">
              {due < 0 ? "Overpaid by" : "Balance due"}
            </dt>
            <dd className="font-semibold">{money(Math.abs(due))}</dd>
          </div>
        </dl>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-left">
          <caption className="sr-only">Payments of sale {transNo}</caption>
          <thead className="text-sm text-dark-grey">
            <tr>
              <th scope="col" className="px-3 py-2 font-semibold">
                Receipt no
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                Date
              </th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                Amount
              </th>
              {seesStamps && (
                <th scope="col" className="px-3 py-2 font-semibold">
                  Stamp
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {!data && !loadError && (
              <tr className="border-t border-light-grey">
                <td
                  colSpan={seesStamps ? 4 : 3}
                  className="px-3 py-4 text-center text-dark-grey"
                >
                  Loading payments...
                </td>
              </tr>
            )}
            {data && data.payments.length === 0 && (
              <tr className="border-t border-light-grey">
                <td
                  colSpan={seesStamps ? 4 : 3}
                  className="px-3 py-4 text-center text-dark-grey"
                >
                  No payments yet.
                </td>
              </tr>
            )}
            {data?.payments.map((p) => (
              <tr key={p.orNo} className="border-t border-light-grey">
                <td className="px-3 py-2 font-semibold">{p.orNo}</td>
                <td className="px-3 py-2">{p.payDate}</td>
                <td className="px-3 py-2 text-right">{money(p.amount)}</td>
                {seesStamps && (
                  <td className="px-3 py-2">
                    <Stamp value={p.stamp} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {canRecord && summary && due > 0 && (
        <form
          noValidate
          onSubmit={submit}
          className="flex flex-col gap-3 border-t border-light-grey pt-4"
        >
          <h4 className="font-semibold">Record a payment</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-date`} className="text-md font-semibold">
                Payment date
              </label>
              <input
                id={`${uid}-date`}
                type="date"
                max={today()}
                value={payDate}
                aria-invalid={dateError ? true : undefined}
                onChange={(e) => setPayDate(e.target.value)}
                className={inputClass}
              />
              {dateError && (
                <p role="alert" className="text-sm text-red-800">
                  {dateError}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-amount`} className="text-md font-semibold">
                Amount
              </label>
              <div className="flex gap-2">
                <input
                  id={`${uid}-amount`}
                  inputMode="decimal"
                  value={amount}
                  aria-invalid={amountError ? true : undefined}
                  onChange={(e) => setAmount(e.target.value)}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => {
                    setAmount(due.toFixed(2));
                    setAmountError("");
                  }}
                  className="shrink-0 rounded-md border border-light-grey bg-white px-3 py-1 text-sm transition-colors duration-200 ease-in-out hover:bg-light-grey"
                >
                  Pay full balance
                </button>
              </div>
              {amountError && (
                <p role="alert" className="text-sm text-red-800">
                  {amountError}
                </p>
              )}
            </div>
          </div>
          <p className="text-sm text-dark-grey">
            Up to the balance due of {money(due)}. A receipt number is given when
            you save.
          </p>
          {serverError && (
            <p role="alert" className="text-sm text-red-800">
              {serverError}
            </p>
          )}
          <div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-fire px-4 py-2 text-white shadow-lg transition-colors duration-200 ease-in-out hover:bg-fire-light disabled:opacity-60"
            >
              {saving ? "Saving..." : "Record payment"}
            </button>
          </div>
        </form>
      )}

      {canRecord && summary && due <= 0 && summary.total > 0 && (
        <p className="border-t border-light-grey pt-4 text-sm text-dark-grey">
          Nothing left to pay on this sale.
        </p>
      )}
    </section>
  );
}

export default SalePayments;
