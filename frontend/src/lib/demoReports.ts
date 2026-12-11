// Sample data for the offline demo account only. All made up.
import { useAuthStore } from "../store/authStore";
import type { Report, ReportCode, ReportColumn, ReportRow } from "./reportApi";
import type { AuditEntry } from "./auditApi";
import { REPORTS } from "./reportConfig";

export const isDemo = () => useAuthStore.getState().user?.id === 0;

type Type = ReportColumn["type"];
const table = (cols: [string, Type?][], data: (string | number | null)[][]) => ({
  columns: cols.map(([label, type = "text"]) => ({ key: label, label, type })),
  rows: data.map((r) => Object.fromEntries(cols.map(([label], i) => [label, r[i]])) as ReportRow),
});

const employees = table(
  [["Emp no."], ["Last name"], ["First name"], ["Hire date", "date"], ["Job"], ["Department"]],
  [
    ["00001", "Santos", "Ana", "2019-03-04", "Programmer", "IT"],
    ["00002", "Reyes", "Ben", "2020-07-15", "Sales Rep", "Sales"],
    ["00003", "Cruz", "Carla", "2022-01-10", "Accountant", "Finance"],
  ],
);

const DATA: Record<ReportCode, ReturnType<typeof table>> = {
  "product-master-list": table(
    [["Product code"], ["Description"], ["Unit"], ["Status"], ["Current price", "money"]],
    [["AK0001", "Keyboard", "pc", "Active", 850], ["AM0001", "Mouse", "pc", "Active", 420], ["AV0001", "Monitor 24in", "unit", "Active", 7990]],
  ),
  "active-employees": employees,
  "all-employees": employees,
  "employee-job-history": table(
    [["Emp no."], ["Name"], ["Effective", "date"], ["Job"], ["Department"]],
    [["00001", "Santos, Ana", "2019-03-04", "Junior Programmer", "IT"], ["00001", "Santos, Ana", "2022-03-01", "Programmer", "IT"]],
  ),
  "top-customers": table(
    [["Rank", "number"], ["Customer"], ["Sales", "number"], ["Sales total", "money"]],
    [[1, "Northwind Trading", 14, 184500], [2, "Blue Harbor Co.", 9, 97250], [3, "Mango Office Supply", 6, 45800]],
  ),
  "top-products": table(
    [["Rank", "number"], ["Product"], ["Quantity", "number"], ["Sales amount", "money"]],
    [[1, "Monitor 24in", 31, 247690], [2, "Keyboard", 88, 74800], [3, "Mouse", 120, 50400]],
  ),
  "top-sales": table(
    [["Rank", "number"], ["Trans no."], ["Date", "date"], ["Customer"], ["Sales total", "money"]],
    [[1, "TR000231", "2026-11-18", "Northwind Trading", 63920], [2, "TR000198", "2026-09-02", "Blue Harbor Co.", 41500]],
  ),
};

export function demoReport(code: ReportCode, filters: Record<string, string>): Report {
  const { columns, rows } = DATA[code];
  const shown = filters.topN ? rows.slice(0, Number(filters.topN)) : rows;
  return {
    code, title: REPORTS[code].title, generatedAt: new Date().toISOString(),
    columns, rows: shown, total: shown.length, truncated: false, filters,
  };
}

const AUDIT: AuditEntry[] = [
  { auditId: 1, tableName: "product", action: "ADD", recordKey: "AK0001", actionBy: "admin@demo.test", actionAt: "2026-12-01T01:15:00Z", newValues: { description: "Keyboard", unit: "pc" } },
  { auditId: 2, tableName: "product", action: "EDIT", recordKey: "AK0001", actionBy: "admin@demo.test", actionAt: "2026-12-03T06:40:00Z", oldValues: { description: "Keyboard", unit: "pc" }, newValues: { description: "Keyboard", unit: "unit" } },
  { auditId: 3, tableName: "customer", action: "DELETE", recordKey: "C0007", actionBy: "super@demo.test", actionAt: "2026-12-08T09:05:00Z" },
];

export const demoAudit = (f: Record<string, string>) =>
  AUDIT.filter((e) =>
    (["actionBy", "action", "tableName", "recordKey"] as const).every(
      (k) => !f[k] || e[k].toLowerCase() === f[k].trim().toLowerCase(),
    ) &&
    (!f.start || e.actionAt.slice(0, 10) >= f.start) &&
    (!f.end || e.actionAt.slice(0, 10) <= f.end),
  );
