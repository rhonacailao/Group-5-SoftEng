import { useMemo } from "react";
import { peso, summarizePayments, type Payment } from "../lib/payments";
import { today } from "../lib/products";

type Props = {
  payments: Payment[];
};

/** Four totals over the Active payments: all time, this month, cash only, and a record count. */
function PaymentSummaryCards({ payments }: Props) {
  const monthPrefix = today().slice(0, 7); // "YYYY-MM"
  const totals = useMemo(
    () => summarizePayments(payments, monthPrefix),
    [payments, monthPrefix],
  );

  const cards = [
    {
      label: "Total Collected",
      value: peso(totals.total),
      color: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "This Month",
      value: peso(totals.thisMonth),
      color: "bg-sky-50 text-sky-700",
    },
    {
      label: "Cash Payments",
      value: peso(totals.cash),
      color: "bg-indigo-50 text-indigo-700",
    },
    {
      label: "Active Records",
      value: String(totals.activeCount),
      color: "bg-amber-50 text-amber-700",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((c) => (
        <div key={c.label} className={`rounded-xl p-4 ${c.color}`}>
          <p className="text-xs font-medium uppercase tracking-wide opacity-80">
            {c.label}
          </p>
          <p className="mt-1 text-2xl font-bold">{c.value}</p>
        </div>
      ))}
    </div>
  );
}

export default PaymentSummaryCards;
