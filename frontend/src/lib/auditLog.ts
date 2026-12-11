import { api } from "./api";
import { demoAudit, isDemo } from "./demoReports";

// S4-DEV-08: types and calls for the audit log viewer — the ONE audit contract.
//   GET /api/audit-log?search=&table=&action=&by=&recordKey=&from=&to=&page=&pageSize=
// Superadmin only on the server (the offline demo account gets the sample entries
// from demoReports instead, with the same filters and paging).

export type AuditAction = "ADD" | "EDIT" | "DELETE" | "RESTORE";

export type AuditEntry = {
  auditId: number;
  tableName: string;
  action: AuditAction;
  recordKey: string;
  /** the email (or 'postgres' / 'system') the log itself holds */
  actionBy: string;
  /** the person's name when the email belongs to a user, otherwise the same as actionBy */
  actorName: string;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  /** "YYYY-MM-DD h:mm AM" in the company time zone */
  actionAt: string;
};

export type AuditLogParams = {
  search: string;
  table: string; // "" = every table
  action: string; // "" = every action
  by: string; // exact email / actor, "" = everyone
  recordKey: string; // exact record key, "" = every record
  from: string; // YYYY-MM-DD or ""
  to: string; // YYYY-MM-DD or ""
  page: number;
  pageSize: number;
};

export type AuditLogResponse = {
  ok: true;
  entries: AuditEntry[];
  total: number;
  tables: string[];
  actions: AuditAction[];
  page: number;
  pageSize: number;
};

export async function fetchAuditLog(p: AuditLogParams): Promise<AuditLogResponse> {
  if (isDemo()) return demoAudit(p);
  const params = new URLSearchParams({
    page: String(p.page),
    pageSize: String(p.pageSize),
  });
  for (const [key, value] of [
    ["search", p.search],
    ["table", p.table],
    ["action", p.action],
    ["by", p.by],
    ["recordKey", p.recordKey],
    ["from", p.from],
    ["to", p.to],
  ] as const) {
    if (value.trim()) params.set(key, value.trim());
  }
  return api<AuditLogResponse>(`/api/audit-log?${params}`);
}
