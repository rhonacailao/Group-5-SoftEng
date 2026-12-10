// frontend/src/lib/salesDetail.types.ts

export type Status = 'Active' | 'Inactive';

/** Raw stamp string exactly as stored, e.g.
 *  "CREATED system 2026-10-01 9:00 AM"
 *  "EDITED user1 2026-10-13 1:01 PM"
 *  "DELETED user2 2026-10-13 1:01 PM"
 */
export type StampString = string;

export type StampAction = 'CREATED' | 'EDITED' | 'DELETED';

export interface ParsedStamp {
  action: StampAction;
  user: string;
  when: string; // display-ready
  raw: StampString;
}

/** SALES header (derived total is computed, not stored). */
export interface SaleHeader {
  transNo: string;        // PK, e.g. "T-001"
  salesDate: string;      // ISO date
  custNo: string;
  custName: string;       // joined from CUSTOMER
  empNo: string;
  empName: string;        // joined from EMPLOYEE
  status: Status;
  stamp: StampString;
}

/** SALESDETAIL row, enriched with joined + derived fields for the UI. */
export interface SaleLine {
  transNo: string;        // PK part 1
  prodCode: string;       // PK part 2
  description: string;    // joined from PRODUCT
  unit: string;           // joined from PRODUCT
  quantity: number;
  /** From PRICEHIST: the price in force on salesDate. */
  unitPrice: number;
  /** Derived: quantity * unitPrice. Never stored. */
  lineTotal: number;
  status: Status;
  stamp: StampString;
}

export interface SaleLineFormValues {
  prodCode: string;
  quantity: string;       // string for controlled input
}

export interface SaleTotals {
  subtotal: number;       // sum of active lines
  lineCount: number;      // active line count
  itemCount: number;      // sum of quantities on active lines
}

/** For the product picker. */
export interface ProductOption {
  prodCode: string;
  description: string;
  unit: string;
  /** Price in force on the sale date, or null if none yet. */
  priceOnSaleDate: number | null;
}