import { withTransaction } from '../config/db.js';
import * as departments from '../repositories/department.repository.js';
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

function readFields(body, { creating }) {
  const input = body && typeof body === 'object' ? body : {};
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

// GET /api/departments?search=&page=&pageSize=
export async function list(query, viewer) {
  const page = toInt(query.page, 1, 1, 1_000_000);
  const pageSize = toInt(query.pageSize, 20, 1, 100);
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';

  const { departments: rows, total } = await departments.list({
    search: search ? escapeLike(search) : '',
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return { departments: await stamped(rows, viewer), total, page, pageSize };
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
  const input = body && typeof body === 'object' ? body : {};
  if (input.deptName === undefined) {
    throw new HttpError(400, 'Nothing to change.', { errors: { form: 'Send deptName. The code cannot be changed.' } });
  }
  const { deptName } = readFields(input, { creating: false });

  return withTransaction(actor.email, async (db) => {
    await departments.lockNames(db);
    const current = await departments.findByCode(deptCode, db, { lock: true });
    if (!current) throw new HttpError(404, 'Department not found');
    if (current.deptName === deptName) return current; // nothing changed: leave the audit log alone
    const other = await departments.findByName(db, deptName, deptCode);
    if (other) throw nameTaken(deptName, other);
    return departments.updateName(db, deptCode, deptName);
  });
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// DELETE /api/departments/:deptCode
// The table has no soft-delete column, so this removes the row for good. Same rule as the design:
// a parent cannot be deleted while child records still point at it, so a department used by any
// job history row is refused.
export async function remove(actor, rawDeptCode) {
  const deptCode = parseDeptCode(rawDeptCode);

  return withTransaction(actor.email, async (db) => {
    // The row lock also makes a job history insert for this department wait (foreign key)
    const current = await departments.findByCode(deptCode, db, { lock: true });
    if (!current) throw new HttpError(404, 'Department not found');
    if (current.jobHistoryCount > 0) {
      throw new HttpError(
        409,
        `${deptCode} cannot be deleted: it is still used by ${plural(current.jobHistoryCount, 'job history record')}.`,
        { code: 'HAS_ACTIVE_CHILDREN' },
      );
    }
    await departments.remove(db, deptCode);
    return current;
  });
}
