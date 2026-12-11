import { pool } from '../config/db.js';
import { businessTimeZone } from '../config/business.js';

// Adds one row to audit_log (same columns and actions as HopeDB_audit.sql).
// Pass the transaction `client` as `db`, so the log row is saved or rolled back together
// with the change it describes.
//   action: 'ADD' | 'EDIT' | 'DELETE' | 'RESTORE'
//   actor:  the user who did it (an object with an email)
// Never put passwords or tokens in oldValues / newValues.
export async function write({ tableName, action, recordKey, oldValues = null, newValues = null, actor }, db = pool) {
  await db.query(
    `INSERT INTO audit_log (table_name, action, record_key, old_values, new_values, action_by)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      tableName,
      action,
      String(recordKey).slice(0, 60),
      oldValues === null ? null : JSON.stringify(oldValues),
      newValues === null ? null : JSON.stringify(newValues),
      String(actor?.email ?? 'system').slice(0, 50), // action_by is VARCHAR(50)
    ],
  );
}

// S4-DEV-08: the audit log viewer (superadmin only, enforced in the route).
// The filters mirror Karla's report_audit_log() (20261210193600_audit_log_filters.sql) —
// action_by, action, table_name, record_key and a date range — plus a free-text search, a
// page total and newest-first paging, which the screen needs and the function does not offer.
//   search     text in the table name, record key, action or who did it (already escaped for LIKE)
//   tableName  exact table name, any case ('' = every table)
//   action     ADD | EDIT | DELETE | RESTORE ('' = every action)
//   actionBy   exact email / actor text, any case ('' = everyone)
//   from / to  YYYY-MM-DD days in the company time zone, both ends included ('' = open)
// Every value goes in through a $1, $2 ... placeholder, never glued into the SQL text.
function toEntry(row) {
  return {
    auditId: Number(row.audit_id),
    tableName: row.table_name,
    action: row.action,
    recordKey: row.record_key,
    actionBy: row.action_by, // the email (or 'postgres' / 'system') the log itself holds
    // the person's name when the email belongs to a user, like the stamp shows; direct
    // database changes were logged as 'postgres' and are shown as 'system'
    actorName: row.who === 'postgres' ? 'system' : row.who,
    oldValues: row.old_values ?? null,
    newValues: row.new_values ?? null,
    actionAt: row.at,
  };
}

export async function list({ search, tableName, action, actionBy, recordKey, from, to, limit, offset }, db = pool) {
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`; // the placeholder for the value we just added
  };
  const where = [];

  if (search) {
    const like = add(`%${search}%`);
    where.push(`(a.table_name ILIKE ${like} OR a.record_key ILIKE ${like}
                OR a.action ILIKE ${like} OR a.action_by ILIKE ${like})`);
  }
  if (tableName) where.push(`lower(a.table_name) = lower(${add(tableName)})`);
  if (action) where.push(`a.action = ${add(action)}`);
  if (actionBy) where.push(`lower(a.action_by) = lower(${add(actionBy)})`);
  if (recordKey) where.push(`a.record_key = ${add(recordKey)}`); // exact, like report_audit_log()

  // Whole days in the company time zone: from the first moment of `from` until the end of `to`.
  // The time zone placeholder is only added when a date filter needs it (an unused parameter
  // would be refused), and reused for the formatted time in the select below.
  let tzSql = null;
  const tz = () => (tzSql ??= add(businessTimeZone()));
  if (from) where.push(`a.action_at >= (${add(from)}::date)::timestamp AT TIME ZONE ${tz()}`);
  if (to) where.push(`a.action_at < ((${add(to)}::date) + 1)::timestamp AT TIME ZONE ${tz()}`);

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { rows: counted } = await db.query(
    `SELECT count(*) AS n FROM audit_log a ${whereSql}`,
    params,
  );
  const total = Number(counted[0].n);
  if (total === 0 || offset >= total) return { entries: [], total };

  const limitSql = add(limit);
  const offsetSql = add(offset);
  const { rows } = await db.query(
    `SELECT a.audit_id, a.table_name, a.action, a.record_key, a.action_by,
            a.old_values, a.new_values,
            COALESCE(NULLIF(btrim(u.first_name || ' ' || u.last_name), ''), a.action_by) AS who,
            to_char(a.action_at AT TIME ZONE ${tz()}, 'YYYY-MM-DD FMHH12:MI AM') AS at
       FROM audit_log a
       LEFT JOIN app_user u ON lower(u.email) = lower(a.action_by)
      ${whereSql}
      ORDER BY a.action_at DESC, a.audit_id DESC
      LIMIT ${limitSql} OFFSET ${offsetSql}`,
    params,
  );
  return { entries: rows.map(toEntry), total };
}

// The table names actually present in the log, for the viewer's filter drop-down.
export async function tables(db = pool) {
  const { rows } = await db.query(
    `SELECT DISTINCT table_name FROM audit_log ORDER BY table_name`,
  );
  return rows.map((r) => r.table_name);
}
