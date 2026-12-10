import { api } from "./api";

// ===========================================================================
// API calls for the Reports screen (S4-DEV-04). Routes (backend/src/routes/report.routes.js):
//   GET /api/reports                          which reports this person may open
//   GET /api/reports/product-master-list      ?status=active|inactive|all   (REPORT_PRODUCT_MASTER_LIST)
//   GET /api/reports/active-employees                                       (REPORT_ACTIVE_EMPLOYEES)
//   GET /api/reports/all-employees                                          (REPORT_ALL_EMPLOYEES)
//   GET /api/reports/employee-job-history     ?empNo=&deptCode=&jobCode=    (REPORT_EMPLOYEE_JOB_HISTORY)
// Every report answers { ok, report: { title, generatedAt, columns, rows, total, truncated, filters } }.
// ===========================================================================

export type ReportCode =
  | "product-master-list"
  | "active-employees"
  | "all-employees"
  | "employee-job-history";

export type ReportColumn = { key: string; label: string; type: "text" | "date" | "money" };
export type ReportRow = Record<string, string | number | null>;

export type Report = {
  code: ReportCode;
  title: string;
  generatedAt: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  total: number;
  truncated: boolean;
  filters: Record<string, string | null>;
  salaryVisible?: boolean;
};

export type ReportListItem = { code: ReportCode; title: string; path: string };

export function listReports() {
  return api<{ ok: true; reports: ReportListItem[] }>("/api/reports");
}

export function runReport(code: ReportCode, filters: Record<string, string> = {}) {
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value.trim() !== ""),
  ).toString();
  return api<{ ok: true; report: Report }>(`/api/reports/${code}${query ? `?${query}` : ""}`);
}
