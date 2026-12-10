import { api } from "./api";
import { demoAudit, isDemo } from "./demoReports";

/**
 * Audit log (read only). Backend route still to be built:
 *   GET /api/audit-log?actionBy=&action=&tableName=&recordKey=&start=&end=&limit=
 * Superadmin only. Wraps public.report_audit_log(), which returns oldest first, max 1000.
 * start / end are ISO timestamps. oldValues / newValues are optional: the SQL function
 * does not return them yet.
 */
export const ACTIONS = ["ADD", "EDIT", "DELETE", "RESTORE"] as const;

export type AuditValues = Record<string, unknown> | null;
export type AuditEntry = {
  auditId: number;
  tableName: string;
  action: (typeof ACTIONS)[number];
  recordKey: string;
  actionBy: string;
  actionAt: string;
  oldValues?: AuditValues;
  newValues?: AuditValues;
};

export function listAuditLog(filters: Record<string, string>) {
  if (isDemo()) return Promise.resolve({ ok: true as const, entries: demoAudit(filters) });
  const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v.trim() !== ""));
  // The date pickers give whole local days; send both ends inclusive.
  if (filters.start) q.set("start", new Date(`${filters.start}T00:00:00`).toISOString());
  if (filters.end) q.set("end", new Date(`${filters.end}T23:59:59.999`).toISOString());
  return api<{ ok: true; entries: AuditEntry[] }>(`/api/audit-log?${q}`);
}
