import { withTransaction } from '../config/db.js';
import * as departments from '../repositories/department.repository.js';
import * as audit from '../repositories/audit.repository.js';
import { addStamps } from './stamp.service.js';
import { HttpError } from '../utils/httpError.js';
import { escapeLike, toInt } from '../utils/validators.js';

// The widths Karla's table allows: deptCode VARCHAR(3), deptName VARCHAR(20).
// Codes in the sample data are 2-3 capital letters/digits (IT, ACT, BR1).
const NAME_MAX = 20;
const CODE_PATTERN = /^[A-Z0-9]{2,3}$/;

// Letters count, not bytes: an emoji is ONE character even though JavaScript's .length says 2
const lengthOf = (text) => Array.from(text).length;

function checkCode(raw) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (value === '') return { error: 'Department code is required.' };
  if (!CODE_PATTERN.test(value)) {
    return { error: 'Department code must be 2 or 3 letters or digits, like IT or BR1.' };
  }
  return { value };
}

function checkName(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return { error: 'Department name is required.' };
  const value = raw.trim();
  if (/[\u0000-\u001f\u007f]/.test(value)) return { error: 'Department name has characters that are not allowed.' };
  if (lengthOf(value) > NAME_MAX) return { error: `Department name can be at most ${NAME_MAX} characters.` };
  return { value };
}

// The Human Resources screen sends { code, name }; the API's own names are { deptCode, deptName }. Both work.
function withAliases(body) {
  const input = body && typeof body === 'object' ? { ...body } : {};
  if (input.deptCode === undefined && input.code !== undefined) input.deptCode = input.code;
  if (input.deptName === undefined && input.name !== undefined) input.deptName = input.name;
  return input;
}

function readFields(body, { creating }) {
  const input = withAliases(body);
  const errors = {};
  const values = {};
  if (creating) {
    const code = checkCode(input.deptCode);
    if (code.error) errors.deptCode = code.error;
    else values.deptCode = code.value;
  }
  const name = checkName(input.deptName);
  if (name.error) errors.deptName = name.error;
  else values.deptName = name.value;
  if (Object.keys(errors).length > 0) throw new HttpError(400, 'Please check the form.', { errors });
  return values;
}

// A bad-looking code in the address is a plain 404, as if the department did not exist
function parseDeptCode(raw) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!CODE_PATTERN.test(value)) throw new HttpError(404, 'Department not found');
  return value;
}

function nameTaken(deptName, otherCode) {
  const message = `Department name "${deptName}" is already used by ${otherCode}.`;
  return new HttpError(409, message, { errors: { deptName: message }, code: 'NAME_TAKEN' });
}

const stamped = async (rows, viewer) => addStamps(rows, 'department', (d) => d.deptCode, viewer);

const STATUSES = ['active', 'inactive', 'all'];

// GET /api/departments?status=active|inactive|all&search=&page=&pageSize=
// `items` is the name the Human Resources screen reads; `departments` follows the other modules.
export async function list(query, viewer) {
  const page = toInt(query.page, 1, 1, 1_000_000);
  const pageSize = toInt(query.pageSize, 20, 1, 100);
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  const status = query.status === undefined || query.status === '' ? 'active' : String(query.status).toLowerCase();
  if (!STATUSES.includes(status)) {
    throw new HttpError(400, 'status must be active, inactive or all.', { errors: { status: 'Use active, inactive or all.' } });
  }

  const { departments: rows, total, counts } = await departments.list({
    search: search ? escapeLike(search) : '',
    status,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const withStamps = await stamped(rows, viewer);
  return { departments: withStamps, items: withStamps, total, counts, page, pageSize };
}

// GET /api/departments/:deptCode
export async function get(rawDeptCode, viewer) {
  const department = await departments.findByCode(parseDeptCode(rawDeptCode));
  if (!department) throw new HttpError(404, 'Department not found');
  return (await stamped([department], viewer))[0];
}

// POST /api/departments
export async function create(actor, body) {
  const fields = readFields(body, { creating: true });
  try {
    return await withTransaction(actor.email, async (db) => {
      await departments.lockNames(db);
      const other = await departments.findByName(db, fields.deptName);
      if (other) throw nameTaken(fields.deptName, other);
      return departments.insert(db, fields);
    });
  } catch (err) {
    if (err.code === '23505') {
      const message = `Department code ${fields.deptCode} is already used.`;
      throw new HttpError(409, message, { errors: { deptCode: message }, code: 'CODE_TAKEN' });
    }
    throw err;
  }
}

// PATCH /api/departments/:deptCode : only the name can change
export async function update(actor, rawDeptCode, body) {
  const deptCode = parseDeptCode(rawDeptCode);
  const input = withAliases(body);
  if (input.deptName === undefined) {
    throw new HttpError(400, 'Nothing to change.', { errors: { form: 'Send deptName. The code cannot be changed.' } });
  }
  const { deptName } = readFields(input, { creating: false });

  return withTransaction(actor.email, async (db) => {
    await departments.lockNames(db);
    const current = await departments.findByCode(deptCode, db, { lock: true });
    if (!current) throw new HttpError(404, 'Department not found');
    if (current.deleted) throw new HttpError(409, 'This department is deleted. Restore it before editing.', { code: 'DELETED' });
    if (current.deptName === deptName) return current; // nothing changed: leave the audit log alone
    const other = await departments.findByName(db, deptName, deptCode);
    if (other) throw nameTaken(deptName, other);
    return departments.updateName(db, deptCode, deptName);
  });
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// DELETE /api/departments/:deptCode : soft delete. The row stays, deleted_at is filled and the department moves to the
// Inactive tab. A parent cannot be deleted while child records still point at it, so a department used by any
// job history row is refused.
export async function remove(actor, rawDepartmentCode) {
  const code = parseDeptCode(rawDepartmentCode);

  return withTransaction(actor.email, async (db) => {
    // The row lock also makes a job history insert for this department wait (foreign key)
    const current = await departments.findByCode(code, db, { lock: true });
    if (!current) throw new HttpError(404, 'Department not found');
    if (current.deleted) throw new HttpError(409, 'This department is already deleted.', { code: 'ALREADY_DELETED' });
    if (current.jobHistoryCount > 0) {
      throw new HttpError(
        409,
        `${code} cannot be deleted: it is still used by ${plural(current.jobHistoryCount, 'job history record')}.`,
        { code: 'HAS_ACTIVE_CHILDREN' },
      );
    }
    const deleted = await departments.setDeleted(db, code, true);
    await audit.write(
      {
        tableName: 'department', action: 'DELETE', recordKey: code,
        oldValues: { status: 'Active' }, newValues: { status: 'Inactive' }, actor,
      },
      db,
    );
    return deleted;
  });
}

// PATCH /api/departments/:deptCode/restore : puts a deleted department back on the Active tab
export async function restore(actor, rawDepartmentCode) {
  const code = parseDeptCode(rawDepartmentCode);

  return withTransaction(actor.email, async (db) => {
    const current = await departments.findByCode(code, db, { lock: true });
    if (!current) throw new HttpError(404, 'Department not found');
    if (!current.deleted) throw new HttpError(409, 'This department is not deleted.', { code: 'NOT_DELETED' });
    const restored = await departments.setDeleted(db, code, false);
    await audit.write(
      {
        tableName: 'department', action: 'RESTORE', recordKey: code,
        oldValues: { status: 'Inactive' }, newValues: { status: 'Active' }, actor,
      },
      db,
    );
    return restored;
  });
}
