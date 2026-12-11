// frontend/src/lib/payments.ts
// Types, constants and pure helpers for the Payments screen.

export const PAYMENT_METHODS = [
  "Cash",
  "Check",
  "Bank Transfer",
  "Credit Card",
  "Online",
] as const;

export const PAYMENT_STATUSES = ["Active", "Inactive"] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface SalesRef {
  salesid: number;
  customerid: number;
  customername: string;
  salesdate: string;
  totalamount: number;
  amountpaid: number;
  balance: number;
  status: PaymentStatus;
}

export interface Payment {
  paymentid: number;
  salesid: number;
  customername: string;
  paymentdate: string; // YYYY-MM-DD
  amount: number;
  method: PaymentMethod;
  referenceno: string | null;
  remarks: string | null;
  status: PaymentStatus;
  stamp: {
    stampedby: string;
    stampeddate: string;
  };
}

export interface PaymentFormValues {
  salesid: number | null;
  paymentdate: string;
  amount: string; // kept as a string for the controlled input
  method: PaymentMethod;
  referenceno: string;
  remarks: string;
}

export interface PaymentFilters {
  search: string;
  method: PaymentMethod | "All";
  status: PaymentStatus | "All";
  dateFrom: string;
  dateTo: string;
}

export const EMPTY_FILTERS: PaymentFilters = {
  search: "",
  method: "All",
  status: "All",
  dateFrom: "",
  dateTo: "",
};

const pesoFormat = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

export const peso = (n: number) => pesoFormat.format(n);

export interface PaymentTotals {
  total: number;
  thisMonth: number;
  cash: number;
  activeCount: number;
}

/**
 * Figures for the summary cards. Only Active payments count.
 * `monthPrefix` is "YYYY-MM"; dates are compared as plain text, the same way lib/products.ts
 * does, so a date-only string never shifts to another day or month with the time zone.
 */
export function summarizePayments(
  payments: Payment[],
  monthPrefix: string,
): PaymentTotals {
  const totals: PaymentTotals = { total: 0, thisMonth: 0, cash: 0, activeCount: 0 };
  for (const p of payments) {
    if (p.status !== "Active") continue;
    totals.activeCount += 1;
    totals.total += p.amount;
    if (p.paymentdate.startsWith(monthPrefix)) totals.thisMonth += p.amount;
    if (p.method === "Cash") totals.cash += p.amount;
  }
  return totals;
}