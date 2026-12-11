import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type PaymentFilters,
} from "../lib/payments";
import Card from "./Card";

type Props = {
  value: PaymentFilters;
  onChange: (value: PaymentFilters) => void;
};

const fieldClass =
  "rounded-full bg-[#e0d3ca] px-4 py-2 text-sm text-dark focus:outline-none focus:ring-2 focus:ring-fire-light";

/** Search box plus method, status and date-range filters for the Payments list. */
function PaymentFiltersBar({ value, onChange }: Props) {
  const set = <K extends keyof PaymentFilters>(
    key: K,
    next: PaymentFilters[K],
  ) => onChange({ ...value, [key]: next });

  return (
    <Card className="flex flex-wrap items-center gap-3 p-3">
      <input
        type="search"
        aria-label="Search payments"
        placeholder="Search by customer, reference…"
        className={`${fieldClass} min-w-[200px] flex-1`}
        value={value.search}
        onChange={(e) => set("search", e.target.value)}
      />
      <select
        aria-label="Payment method"
        className={fieldClass}
        value={value.method}
        onChange={(e) =>
          set("method", e.target.value as PaymentFilters["method"])
        }
      >
        <option value="All">All Methods</option>
        {PAYMENT_METHODS.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
      <select
        aria-label="Payment status"
        className={fieldClass}
        value={value.status}
        onChange={(e) =>
          set("status", e.target.value as PaymentFilters["status"])
        }
      >
        <option value="All">All Statuses</option>
        {PAYMENT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <input
        type="date"
        aria-label="From date"
        className={fieldClass}
        value={value.dateFrom}
        max={value.dateTo || undefined}
        onChange={(e) => set("dateFrom", e.target.value)}
      />
      <span className="text-sm text-dark-grey">to</span>
      <input
        type="date"
        aria-label="To date"
        className={fieldClass}
        value={value.dateTo}
        min={value.dateFrom || undefined}
        onChange={(e) => set("dateTo", e.target.value)}
      />
    </Card>
  );
}

export default PaymentFiltersBar;
