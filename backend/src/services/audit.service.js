import * as audit from '../repositories/audit.repository.js';
import { isRealDate } from './sale.service.js';
import { HttpError } from '../utils/httpError.js';
import { escapeLike, toInt } from '../utils/validators.js';

// S4-DEV-08: the audit log viewer. Superadmin only — the route enforces the role, so by the
// time a request gets here the person may see who changed what, including the old and new
// values of each change (the audit writers never log passwords or tokens).
export const ACTIONS = ['ADD', 'EDIT', 'DELETE', 'RESTORE'];

function badFilter(field, message) {
  return new HttpError(400, message, { errors: { [field]: message } });
}

// Only a real string counts, so a filter sent twice (a list) is simply ignored
const text = (raw) => (typeof raw === 'string' ? raw.trim() : '');

function readDay(query, field) {
  const value = text(query[field]);
  if (value === '') return '';
  if (!isRealDate(value)) throw badFilter(field, `${field === 'from' ? 'From' : 'To'} date must be a real date written YYYY-MM-DD.`);
  return value;
}

// GET /api/audit-log?search=&table=&action=&by=&recordKey=&from=&to=&page=&pageSize=
// The report_audit_log() spellings (tableName, actionBy) are accepted as aliases, so both
// parameter styles name the same filters and there is only this one endpoint to maintain.
export async function list(query) {
  const page = toInt(query.page, 1, 1, 1_000_000);
  const pageSize = toInt(query.pageSize, 20, 1, 100);

  const search = text(query.search).slice(0, 100);

  let action = '';
  if (query.action !== undefined && text(query.action) !== '') {
    action = text(query.action).toUpperCase();
    if (!ACTIONS.includes(action)) {
      throw badFilter('action', `Action must be one of: ${ACTIONS.join(', ')}.`);
    }
  }

  const from = readDay(query, 'from');
  const to = readDay(query, 'to');
  if (from && to && from > to) {
    throw badFilter('from', 'From date must be on or before the To date.');
  }

  const [result, tables] = await Promise.all([
    audit.list({
      search: search ? escapeLike(search) : '',
      tableName: (text(query.table) || text(query.tableName)).slice(0, 100),
      action,
      actionBy: (text(query.by) || text(query.actionBy)).slice(0, 100),
      recordKey: text(query.recordKey).slice(0, 100),
      from,
      to,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    }),
    audit.tables(),
  ]);
  return { entries: result.entries, total: result.total, tables, actions: ACTIONS, page, pageSize };
}
