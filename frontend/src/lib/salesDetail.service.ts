// frontend/src/lib/salesDetail.service.ts
import type {
  ProductOption,
  SaleHeader,
  SaleLine,
  SaleLineFormValues,
} from './salesDetail.types';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const salesDetailService = {
  /** Sale header with joined customer + employee names. */
  async getHeader(transNo: string): Promise<SaleHeader> {
    const res = await fetch(`${API_BASE}/sales/${encodeURIComponent(transNo)}`);
    return handle<SaleHeader>(res);
  },

  /** All lines for a sale. Backend returns unitPrice + lineTotal derived. */
  async listLines(transNo: string): Promise<SaleLine[]> {
    const res = await fetch(`${API_BASE}/sales/${encodeURIComponent(transNo)}/lines`);
    return handle<SaleLine[]>(res);
  },

  /** Products with price-as-of-sale-date (PRICEHIST lookup). */
  async productOptions(transNo: string): Promise<ProductOption[]> {
    const res = await fetch(
      `${API_BASE}/sales/${encodeURIComponent(transNo)}/product-options`,
    );
    return handle<ProductOption[]>(res);
  },

  /** Add a line. Backend enforces composite PK uniqueness. */
  async addLine(transNo: string, values: SaleLineFormValues): Promise<SaleLine> {
    const res = await fetch(`${API_BASE}/sales/${encodeURIComponent(transNo)}/lines`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    });
    return handle<SaleLine>(res);
  },

  /** Edit quantity only — product (part of PK) is immutable once added. */
  async updateLine(
    transNo: string,
    prodCode: string,
    values: Pick<SaleLineFormValues, 'quantity'>,
  ): Promise<SaleLine> {
    const res = await fetch(
      `${API_BASE}/sales/${encodeURIComponent(transNo)}/lines/${encodeURIComponent(prodCode)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      },
    );
    return handle<SaleLine>(res);
  },

  /** Soft delete → status = 'Inactive'. */
  async deleteLine(transNo: string, prodCode: string): Promise<void> {
    const res = await fetch(
      `${API_BASE}/sales/${encodeURIComponent(transNo)}/lines/${encodeURIComponent(prodCode)}`,
      { method: 'DELETE' },
    );
    if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
  },

  /** Restore a soft-deleted line (Admin/Superadmin only). */
  async restoreLine(transNo: string, prodCode: string): Promise<void> {
    const res = await fetch(
      `${API_BASE}/sales/${encodeURIComponent(transNo)}/lines/${encodeURIComponent(prodCode)}/restore`,
      { method: 'POST' },
    );
    if (!res.ok) throw new Error(`Restore failed: ${res.status}`);
  },
};