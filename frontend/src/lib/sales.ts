import { ApiError } from "./api";
import type { ApiStamp } from "./products";

// Shared types and helpers for the Sales screen, the New sale form and the Sale details dialog.

export const SALES_PAGE_SIZE = 20;

// One sale as the back end sends it (GET /api/sales, and the `sale` of every line change).
// The stamp only comes with the list, and only for Admin and Superadmin.
export type ApiSale = {
  transNo: string;
  salesDate: string; // YYYY-MM-DD
  /** Active, or Inactive when soft-deleted (S4-DEV-07) */
  status: "Active" | "Inactive";
  customer: { custNo: string; custName: string } | null;
  salesperson: { empNo: string; lastName: string; firstName: string } | null;
  lineCount: number;
  total: number;
  /** Lines whose product has no price on the sales date. They add nothing to the total. */
  unpricedLines: number;
  stamp?: ApiStamp;
};

export type SaleTab = "active" | "inactive" | "all";

export type SaleListResponse = {
  ok: true;
  sales: ApiSale[];
  total: number;
  counts: { active: number; inactive: number; all: number };
  page: number;
  pageSize: number;
};

export type SaleListParams = {
  search: string;
  status: SaleTab;
  page: number;
  pageSize: number;
};

// The header form (step 1 of a new sale)
export type SaleValues = { salesDate: string; custNo: string; empNo: string };
export type CustomerOption = { custNo: string; custName: string };
export type SalespersonOption = {
  empNo: string;
  lastName: string;
  firstName: string;
  jobDesc: string | null;
};

// One line of a sale (GET /api/sales/:transNo)
export type SaleLine = {
  prodCode: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number | null; // null = the product has no price on the sales date
  priceDate: string | null; // when the price that was used took effect
  lineTotal: number | null;
  productDeleted: boolean;
  stamp?: ApiStamp;
};

// One entry of the product drop-down (GET /api/sales/:transNo/products)
export type ProductOption = {
  prodCode: string;
  description: string;
  unit: string;
  unitPrice: number | null;
  priceDate: string | null;
};

// One payment against a sale (GET /api/sales/:transNo/payments). orNo is the official receipt number.
export type ApiPayment = {
  orNo: string;
  payDate: string; // YYYY-MM-DD
  amount: number;
  transNo: string;
  stamp?: ApiStamp;
};

// What the sale is worth, what was paid and what is left. balanceDue is negative when lines were
// cut after the sale was paid (it is overpaid then).
export type PaymentSummary = {
  total: number;
  amountPaid: number;
  balanceDue: number;
  paymentCount: number;
};

export type PaymentsResponse = {
  ok: true;
  sale: ApiSale;
  payments: ApiPayment[];
  summary: PaymentSummary;
};

export type PaymentChange = {
  ok: true;
  payment: ApiPayment;
  sale: ApiSale;
  summary: PaymentSummary;
};

// What the server answers to a change of one line
export type LineChange = { ok: true; line: SaleLine; sale: ApiSale };

export const RIGHTS = {
  add: "SALE_ADD",
  edit: "SALE_EDIT", // also what records a payment: there is no separate payment right
  delete: "SALE_DELETE", // soft delete AND restore (S4-DEV-07)

  detailView: "SALE_DETAIL_VIEW",
  detailAdd: "SALE_DETAIL_ADD",
  detailEdit: "SALE_DETAIL_EDIT",
  detailDelete: "SALE_DETAIL_DELETE",
} as const;

export const personName = (p: { lastName: string; firstName: string }) =>
  `${p.lastName}, ${p.firstName}`;

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const QUANTITY_MESSAGE =
  "Quantity must be more than 0, with up to 2 decimals.";

// The same rule as the server (saledetail.service.js): up to 8 digits, 2 decimals, more than 0.
// The server has the last word; checking here only saves a round trip and keeps the typed text.
export function checkQuantity(text: string): string | null {
  const value = text.trim();
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
    return QUANTITY_MESSAGE;
  }
  return null;
}

export const AMOUNT_MESSAGE =
  "Amount must be more than 0, with up to 2 decimals.";

// Same rule as the server (payment.service.js): up to 8 digits, 2 decimals, more than 0
export function checkAmount(text: string): string | null {
  const value = text.trim();
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
    return AMOUNT_MESSAGE;
  }
  return null;
}

// Messages the server attached to single fields, e.g. { custNo: "Customer is required." }
export const fieldErrors = (err: unknown): Record<string, string> =>
  err instanceof ApiError && err.errors ? err.errors : {};
