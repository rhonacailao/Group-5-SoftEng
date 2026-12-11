import { api } from "./api";

// S4-DEV-08: types for the audit log viewer. GET /api/audit-log is superadmin only
// (the back end checks the role on every request); the offline demo account is an
// admin, so it cannot open this page and there is no demo data here.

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
  const params = new URLSearchParams({
    page: String(p.page),
    pageSize: String(p.pageSize),
  });
  for (const [key, value] of [
    ["search", p.search],
    ["table", p.table],
    ["action", p.action],
    ["by", p.by],
    ["from", p.from],
    ["to", p.to],
  ] as const) {
    if (value.trim()) params.set(key, value.trim());
  }
  return api<AuditLogResponse>(`/api/audit-log?${params}`);
}

/** One field of an old/new values object, written the way a person reads it */
export function displayValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** The fields of an audit row's old/new values, in the order they were written */
export function valueRows(values: Record<string, unknown> | null): [string, string][] {
  if (!values) return [];
  return Object.entries(values).map(([field, value]) => [field, displayValue(value)]);
}
