import { api } from "./api";

// ===========================================================================
// API calls for the Balances screen (S4-DEV-06). Routes (backend/src/routes/balance.routes.js),
// all of them need at least one Sales right (the server checks it on every request):
//   GET /api/balances/transactions?search=&status=&custNo=&page=&pageSize=
//   GET /api/balances/customers?search=&filter=&page=&pageSize=
//   GET /api/balances/customers/:custNo       one customer with all of their sales
// ===========================================================================

export type Totals = { salesTotal: number; amountPaid: number; balanceDue: number };

export type BalanceStatus = "Unpaid" | "Partial" | "Paid" | "Overpaid" | "No charge";

export type TransactionBalance = {
  transNo: string;
  salesDate: string;
  customer: { custNo: string; custName: string } | null;
  salesTotal: number;
  amountPaid: number;
  balanceDue: number;
  paymentCount: number;
  status: BalanceStatus;
};

export type CustomerBalance = {
  custNo: string;
  custName: string;
  transactionCount: number;
  salesTotal: number;
  amountPaid: number;
  balanceDue: number;
};

type Page = { total: number; page: number; pageSize: number; totals: Totals };

export type TransactionBalancesResponse = Page & { ok: true; transactions: TransactionBalance[] };
export type CustomerBalancesResponse = Page & { ok: true; customers: CustomerBalance[] };

export const TRANSACTION_STATUSES = [
  { id: "", label: "All" },
  { id: "open", label: "Still owing" },
  { id: "unpaid", label: "Unpaid" },
  { id: "partial", label: "Partial" },
  { id: "paid", label: "Paid" },
  { id: "overpaid", label: "Overpaid" },
  { id: "nocharge", label: "No charge" },
] as const;

export const CUSTOMER_FILTERS = [
  { id: "", label: "All" },
  { id: "owing", label: "Owing" },
  { id: "settled", label: "Settled" },
  { id: "nosales", label: "No sales" },
] as const;

const query = (params: Record<string, string | number>) => {
  const text = new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => String(v).trim() !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();
  return text ? `?${text}` : "";
};

export const balanceApi = {
  transactions: (params: { search: string; status: string; custNo: string; page: number }) =>
    api<TransactionBalancesResponse>(`/api/balances/transactions${query(params)}`),
  customers: (params: { search: string; filter: string; page: number }) =>
    api<CustomerBalancesResponse>(`/api/balances/customers${query(params)}`),
};
