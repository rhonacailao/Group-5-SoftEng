import type { ReportCode } from "./reportApi";

/**
 * Per-report layout and access map (Sprint 4).
 * Access: each report needs its own right. Admin role alone opens none; Superadmin opens all.
 * The server enforces this; GET /api/reports says which ones the viewer may open.
 */
export type FilterKind = "none" | "status" | "history" | "top";
type ReportConfig = { title: string; group: string; right: string; filters: FilterKind; landscape?: boolean };

export const REPORTS: Record<ReportCode, ReportConfig> = {
  "product-master-list": { title: "Product Master List", group: "Master list", right: "REPORT_PRODUCT_MASTER_LIST", filters: "status" },
  "active-employees": { title: "Active Employees", group: "Employees", right: "REPORT_ACTIVE_EMPLOYEES", filters: "none", landscape: true },
  "all-employees": { title: "All Employees", group: "Employees", right: "REPORT_ALL_EMPLOYEES", filters: "none", landscape: true },
  "employee-job-history": { title: "Employee Job History", group: "Employees", right: "REPORT_EMPLOYEE_JOB_HISTORY", filters: "history", landscape: true },
  "top-customers": { title: "Top Customers", group: "Sales ranking", right: "REPORT_TOP_CUSTOMERS", filters: "top" },
  "top-products": { title: "Top Products", group: "Sales ranking", right: "REPORT_TOP_PRODUCTS", filters: "top" },
  "top-sales": { title: "Top Sales", group: "Sales ranking", right: "REPORT_TOP_SALES", filters: "top", landscape: true },
};

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type Filters = Record<string, string>;

export const defaultFilters = (code: ReportCode): Filters =>
  REPORTS[code].filters === "top"
    ? { start: `${new Date().getFullYear()}-01-01`, end: isoDay(new Date()), topN: "10" }
    : {};

/** Message when the Top N filters cannot be sent, otherwise null. */
export function filterProblem(code: ReportCode, f: Filters): string | null {
  if (REPORTS[code].filters !== "top") return null;
  if (!f.start || !f.end) return "Pick both dates.";
  if (f.start > f.end) return "End date must be on or after the start date.";
  const n = Number(f.topN);
  if (!Number.isInteger(n) || n < 1 || n > 100) return "Top N must be a whole number from 1 to 100.";
  return null;
}

/** Half-typed codes are held back so typing never raises a server error. */
export const sendable = (f: Filters): Filters =>
  Object.fromEntries(
    Object.entries(f).filter(([name, v]) => {
      if (name === "empNo") return v.trim().length === 5;
      if (name === "deptCode" || name === "jobCode") return v.trim().length >= 2;
      return v.trim() !== "";
    }),
  );
