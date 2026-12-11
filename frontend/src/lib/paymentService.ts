// frontend/src/lib/paymentService.ts
import { api } from "./api";
import type { Payment, PaymentFormValues, SalesRef } from "./payments";

// Uses the shared api() helper (lib/api.ts), so the server address (VITE_API_URL), the login
// cookie (credentials: "include") and the ApiError shape are the same as everywhere else.
//
// Routes used:
//   GET    /api/payments?salesid=&search=
//   GET    /api/payments/:id
//   POST   /api/payments
//   PUT    /api/payments/:id            only Active rows
//   DELETE /api/payments/:id            soft delete: status becomes "Inactive"
//   GET    /api/sales/options           sales with their computed balance, for the selector
//
// NOTE: backend/src/routes has no /api/payments or /api/sales/options yet. The back end only
// has GET/POST /api/sales/:transNo/payments (see lib/saleApi.ts).

const json = (method: "POST" | "PUT", body: PaymentFormValues) => ({ method, body });

export const paymentService = {
  /** List payments, optionally for one sale or matching a search text. */
  list(params?: { salesid?: number; search?: string }) {
    const qs = new URLSearchParams();
    if (params?.salesid) qs.set("salesid", String(params.salesid));
    if (params?.search) qs.set("search", params.search);
    const query = qs.toString();
    return api<Payment[]>(`/api/payments${query ? `?${query}` : ""}`);
  },

  /** Get a single payment. */
  get(paymentid: number) {
    return api<Payment>(`/api/payments/${paymentid}`);
  },

  /** Record a new payment. */
  create(values: PaymentFormValues) {
    return api<Payment>("/api/payments", json("POST", values));
  },

  /** Update an existing payment (only Active rows). */
  update(paymentid: number, values: PaymentFormValues) {
    return api<Payment>(`/api/payments/${paymentid}`, json("PUT", values));
  },

  /** Soft delete: sets status = "Inactive". */
  async remove(paymentid: number): Promise<void> {
    await api(`/api/payments/${paymentid}`, { method: "DELETE" });
  },

  /** Sales transactions with their computed balance, for the selector. */
  salesOptions() {
    return api<SalesRef[]>("/api/sales/options");
  },
};