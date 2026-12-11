import { api } from "./api";
import { demoReport, isDemo } from "./demoReports";
import { REPORTS } from "./reportConfig";

// ===========================================================================
// API calls for the Reports screen (S4-DEV-04). Routes (backend/src/routes/report.routes.js):
//   GET /api/reports                          which reports this person may open
//   GET /api/reports/product-master-list      ?status=active|inactive|all   (REPORT_PRODUCT_MASTER_LIST)
//   GET /api/reports/active-employees                                       (REPORT_ACTIVE_EMPLOYEES)
//   GET /api/reports/all-employees                                          (REPORT_ALL_EMPLOYEES)
//   GET /api/reports/employee-job-history     ?empNo=&deptCode=&jobCode=    (REPORT_EMPLOYEE_JOB_HISTORY)
//   GET /api/reports/top-customers            ?start=&end=&topN=            (REPORT_TOP_CUSTOMERS)   S4-DEV-05
//   GET /api/reports/top-products             ?start=&end=&topN=            (REPORT_TOP_PRODUCTS)
//   GET /api/reports/top-sales                ?start=&end=&topN=            (REPORT_TOP_SALES)
//   start and end are YYYY-MM-DD and both required; topN is 1 to 100 (10 when left out).
// Every report answers { ok, report: { title, generatedAt, columns, rows, total, truncated, filters } }.
// ===========================================================================

export type ReportCode =
  | "product-master-list"
  | "active-employees"
  | "all-employees"
  | "employee-job-history"
  | "top-customers"
  | "top-products"
  | "top-sales";

export type ReportColumn = { key: string; label: string; type: "text" | "date" | "money" | "number" };
export type ReportRow = Record<string, string | number | null>;

export type Report = {
  code: ReportCode;
  title: string;
  generatedAt: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  total: number;
  truncated: boolean;
  filters: Record<string, string | number | null>;
  salaryVisible?: boolean;
};

export type ReportListItem = { code: ReportCode; title: string; path: string };

export function listReports() {
  if (isDemo()) {
    const reports = (Object.keys(REPORTS) as ReportCode[]).map((code) => ({ code, title: REPORTS[code].title, path: "" }));
    return Promise.resolve({ ok: true as const, reports });
  }
  return api<{ ok: true; reports: ReportListItem[] }>("/api/reports");
}

export function runReport(code: ReportCode, filters: Record<string, string> = {}) {
  if (isDemo()) return Promise.resolve({ ok: true as const, report: demoReport(code, filters) });
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value.trim() !== ""),
  ).toString();
  return api<{ ok: true; report: Report }>(`/api/reports/${code}${query ? `?${query}` : ""}`);
}
