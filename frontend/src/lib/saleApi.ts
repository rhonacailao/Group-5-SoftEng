import { api } from "./api";
import * as demoStore from "./demoSales";
import type {
  ApiSale,
  CustomerOption,
  LineChange,
  PaymentChange,
  PaymentsResponse,
  ProductOption,
  SaleLine,
  SaleListParams,
  SaleListResponse,
  SalespersonOption,
  SaleValues,
} from "./sales";

// ===========================================================================
// API calls for Sales. `demo` picks the sample data (lib/demoSales.ts) or the real server.
// Both answer with a promise and throw the same ApiError, so the screens do not care which one runs.
//
// Routes used (backend/src/routes/sale.routes.js):
//   GET    /api/sales?search=&status=&page=&pageSize= needs any Sales right
//   GET    /api/sales/next-number                    needs SALE_ADD
//   GET    /api/sales/customers                      needs SALE_ADD
//   GET    /api/sales/salespeople?date=YYYY-MM-DD    needs SALE_ADD
//   POST   /api/sales                                needs SALE_ADD (header only: the lines come next)
//   DELETE /api/sales/:transNo                       needs SALE_DELETE (soft delete)
//   PATCH  /api/sales/:transNo/restore               needs SALE_DELETE
//   GET    /api/sales/:transNo                       needs any Sale Detail right
//   GET    /api/sales/:transNo/products              needs SALE_DETAIL_ADD
//   POST   /api/sales/:transNo/lines                 needs SALE_DETAIL_ADD
//   PATCH  /api/sales/:transNo/lines/:prodCode       needs SALE_DETAIL_EDIT   { quantity }
//   DELETE /api/sales/:transNo/lines/:prodCode       needs SALE_DETAIL_DELETE (the line is really removed)
//   GET    /api/sales/:transNo/payments              needs any Sale Detail right
//   POST   /api/sales/:transNo/payments              needs SALE_EDIT   { payDate, amount }
//
// There is no route yet to edit a header or to filter the list by date, customer or
// salesperson: the sales tables have no status column of their own besides deleted_at (S4-DEV-07).
// ===========================================================================

// Runs the demo function later, so a throw becomes a rejected promise like a failed request
const later = <T>(fn: () => T) => new Promise<T>((resolve) => resolve(fn()));

export const saleApi = {
  list: (demo: boolean, p: SaleListParams) => {
    if (demo) {
      return later<SaleListResponse>(() =>
        demoStore.demoList({ query: p.search, status: p.status, page: p.page, pageSize: p.pageSize }),
      );
    }
    const params = new URLSearchParams({
      status: p.status,
      page: String(p.page),
      pageSize: String(p.pageSize),
    });
    if (p.search.trim()) params.set("search", p.search.trim());
    return api<SaleListResponse>(`/api/sales?${params}`);
  },

  nextNumber: (demo: boolean) =>
    demo
      ? later(demoStore.demoNextNumber)
      : api<{ ok: true; transNo: string }>("/api/sales/next-number"),

  customers: (demo: boolean) =>
    demo
      ? later<{ ok: true; customers: CustomerOption[] }>(demoStore.demoCustomers)
      : api<{ ok: true; customers: CustomerOption[] }>("/api/sales/customers"),

  salespeople: (demo: boolean, date: string) =>
    demo
      ? later<{ ok: true; salespeople: SalespersonOption[] }>(() =>
          demoStore.demoSalespeople(date),
        )
      : api<{ ok: true; salespeople: SalespersonOption[] }>(
          `/api/sales/salespeople?date=${encodeURIComponent(date)}`,
        ),

  create: (demo: boolean, body: SaleValues) =>
    demo
      ? later<{ ok: true; sale: ApiSale }>(() => demoStore.demoCreate(body))
      : api<{ ok: true; sale: ApiSale }>("/api/sales", { body }),

  removeSale: (demo: boolean, transNo: string) =>
    demo
      ? later<{ ok: true; sale: ApiSale }>(() => demoStore.demoRemoveSale(transNo))
      : api<{ ok: true; sale: ApiSale }>(`/api/sales/${transNo}`, { method: "DELETE" }),

  restoreSale: (demo: boolean, transNo: string) =>
    demo
      ? later<{ ok: true; sale: ApiSale }>(() => demoStore.demoRestoreSale(transNo))
      : api<{ ok: true; sale: ApiSale }>(`/api/sales/${transNo}/restore`, {
          method: "PATCH",
        }),

  get: (demo: boolean, transNo: string) =>
    demo
      ? later<{ ok: true; sale: ApiSale; lines: SaleLine[] }>(() =>
          demoStore.demoGetSale(transNo),
        )
      : api<{ ok: true; sale: ApiSale; lines: SaleLine[] }>(
          `/api/sales/${transNo}`,
        ),

  products: (demo: boolean, transNo: string) =>
    demo
      ? later<{ ok: true; products: ProductOption[] }>(() =>
          demoStore.demoProducts(transNo),
        )
      : api<{ ok: true; products: ProductOption[] }>(
          `/api/sales/${transNo}/products`,
        ),

  addLine: (
    demo: boolean,
    transNo: string,
    body: { prodCode: string; quantity: string },
  ) =>
    demo
      ? later<LineChange>(() => demoStore.demoAddLine(transNo, body))
      : api<LineChange>(`/api/sales/${transNo}/lines`, { body }),

  updateLine: (
    demo: boolean,
    transNo: string,
    prodCode: string,
    body: { quantity: string },
  ) =>
    demo
      ? later<LineChange>(() => demoStore.demoUpdateLine(transNo, prodCode, body))
      : api<LineChange>(`/api/sales/${transNo}/lines/${prodCode}`, {
          method: "PATCH",
          body,
        }),

  removeLine: (demo: boolean, transNo: string, prodCode: string) =>
    demo
      ? later<{ ok: true; sale: ApiSale }>(() =>
          demoStore.demoRemoveLine(transNo, prodCode),
        )
      : api<{ ok: true; sale: ApiSale }>(
          `/api/sales/${transNo}/lines/${prodCode}`,
          { method: "DELETE" },
        ),

  payments: (demo: boolean, transNo: string) =>
    demo
      ? later<PaymentsResponse>(() => demoStore.demoGetPayments(transNo))
      : api<PaymentsResponse>(`/api/sales/${transNo}/payments`),

  recordPayment: (
    demo: boolean,
    transNo: string,
    body: { payDate: string; amount: string },
  ) =>
    demo
      ? later<PaymentChange>(() => demoStore.demoRecordPayment(transNo, body))
      : api<PaymentChange>(`/api/sales/${transNo}/payments`, { body }),
};
