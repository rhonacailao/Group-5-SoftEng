import { withTransaction } from '../config/db.js';
import { businessTimeZone } from '../config/business.js';
import * as employees from '../repositories/employee.repository.js';
import * as audit from '../repositories/audit.repository.js';
import { addStamps } from './stamp.service.js';
import { HttpError } from '../utils/httpError.js';
import { escapeLike, toInt } from '../utils/validators.js';

export const STATUSES = ['active', 'inactive', 'all'];
export const GENDERS = ['M', 'F'];

function badFilter(field, message) {
  return new HttpError(400, message, { errors: { [field]: message } });
}

// A filter that is left out (or empty) is simply not applied. A filter that is sent twice (a list) or is
// not text is a mistake worth a 400, so a typo never silently shows everybody.
function textFilter(query, name) {
  const raw = query[name];
  if (raw === undefined || raw === '') return undefined;
  if (typeof raw !== 'string') throw badFilter(name, `${name} must be a single value.`);
  return raw.trim();
}

// S3-DEV-03: GET /api/employees?search=&gender=&jobCode=&deptCode=&status=&page=&pageSize=
export async function list(query, viewer) {
  const page = toInt(query.page, 1, 1, 1_000_000);
  const pageSize = toInt(query.pageSize, 20, 1, 100);

  // Only real strings count, so a search sent twice (a list) is simply ignored
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';

  let gender;
  const rawGender = textFilter(query, 'gender');
  if (rawGender !== undefined) {
    gender = rawGender.toUpperCase();
    if (!GENDERS.includes(gender)) throw badFilter('gender', `Gender must be one of: ${GENDERS.join(', ')}.`);
  }

  const rawJob = textFilter(query, 'jobCode');
  const jobCode = rawJob === undefined || rawJob === '' ? undefined : rawJob.toUpperCase().slice(0, 4);
  const rawDept = textFilter(query, 'deptCode');
  const deptCode = rawDept === undefined || rawDept === '' ? undefined : rawDept.toUpperCase().slice(0, 4);

  // Separated employees stay out of the list unless the screen asks for them
  let status = 'active';
  const rawStatus = textFilter(query, 'status');
  if (rawStatus !== undefined) {
    status = rawStatus.toLowerCase();
    if (!STATUSES.includes(status)) throw badFilter('status', `Status must be one of: ${STATUSES.join(', ')}.`);
  }

  const { employees: rows, total, counts } = await employees.list({
    search: search ? escapeLike(search) : '',
    gender,
    jobCode,
    deptCode,
    status,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const withStamps = await addStamps(rows, 'employee', (e) => e.empNo, viewer);
  // `items` is the name the Human Resources screen reads; `employees` follows the other modules.
  return { employees: withStamps, items: withStamps, total, counts, page, pageSize };
}

// ---------- S3-DEV-04: create and edit ----------

// The widths Karla's table allows: employee.lastname and firstname VARCHAR(15), empno VARCHAR(5), gender CHAR(1)
const NAME_MAX = 15;
const EMPNO_PATTERN = /^\d{5}$/;
const FIELD_KEYS = ['lastName', 'firstName', 'gender', 'birthDate', 'hireDate', 'sepDate'];

// Letters count, not bytes: an emoji is ONE character even though JavaScript's .length says 2
const lengthOf = (text) => Array.from(text).length;

// "2021-02-30" looks like a date but is not one (JavaScript would quietly turn it into 2 March).
// Writing the date back out and getting the same text proves it is a real calendar day.
export function isRealDate(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}

// Today's date in the company time zone, as YYYY-MM-DD
export const todayText = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: businessTimeZone(), year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date());

function checkName(raw, label) {
  if (typeof raw !== 'string' || raw.trim() === '') return { error: `${label} is required.` };
  const value = raw.trim();
  if (/[\u0000-\u001f\u007f]/.test(value)) return { error: `${label} has characters that are not allowed.` };
  if (lengthOf(value) > NAME_MAX) return { error: `${label} can be at most ${NAME_MAX} characters.` };
  return { value };
}

function checkGender(raw) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!GENDERS.includes(value)) return { error: 'Gender must be M or F.' };
  return { value };
}

function checkDate(raw, label, { required }) {
  const value = typeof raw === 'string' ? raw.trim() : raw;
  if (value === undefined || value === null || value === '') {
    return required ? { error: `${label} is required.` } : { value: null };
  }
  if (!isRealDate(value)) return { error: `${label} is not a valid date.` };
  return { value };
}

// Reads the form. creating = every field is needed. Editing = only the fields sent change, and the
// date rules are checked on the whole picture (what is sent + what is saved), so sending just a
// hire date still cannot put it after the separation date.
function readFields(body, current) {
  const input = body && typeof body === 'object' ? body : {};
  const creating = current === null;
  const errors = {};
  const values = {};
  const sent = (key) => creating || input[key] !== undefined;

  const take = (key, check) => {
    if (!sent(key)) return;
    const result = check(input[key]);
    if (result.error) errors[key] = result.error;
    else values[key] = result.value;
  };
  take('lastName', (v) => checkName(v, 'Last name'));
  take('firstName', (v) => checkName(v, 'First name'));
  take('gender', checkGender);
  take('birthDate', (v) => checkDate(v, 'Birth date', { required: true }));
  take('hireDate', (v) => checkDate(v, 'Hire date', { required: true }));
  take('sepDate', (v) => checkDate(v, 'Separation date', { required: false }));

  if (!creating && !FIELD_KEYS.some((key) => input[key] !== undefined)) {
    throw new HttpError(400, 'Nothing to change.', {
      errors: { form: 'Send at least one field to change. The employee number cannot be changed.' },
    });
  }

  // Date rules, on the final values
  const final = { ...(current ?? {}), ...values };
  if (!errors.birthDate && !errors.hireDate && final.birthDate && final.hireDate && final.hireDate <= final.birthDate) {
    errors.hireDate = 'Hire date must be after the birth date.';
  }
  if (!errors.birthDate && final.birthDate && final.birthDate > todayText() && sent('birthDate')) {
    errors.birthDate = 'Birth date cannot be in the future.';
  }
  if (!errors.sepDate && !errors.hireDate && final.sepDate && final.hireDate && final.sepDate < final.hireDate) {
    errors.sepDate = 'Separation date cannot be before the hire date.';
  }
  if (Object.keys(errors).length > 0) throw new HttpError(400, 'Please check the form.', { errors });
  return values;
}

// A bad-looking number in the address is a plain 404, as if the employee did not exist
export function parseEmpNo(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!EMPNO_PATTERN.test(value)) throw new HttpError(404, 'Employee not found');
  return value;
}

const numberText = (n) => String(n).padStart(5, '0');
const NUMBERS_USED_UP = () =>
  new HttpError(409, 'No employee numbers are left (the highest is 99999).', { code: 'NUMBERS_USED_UP' });

// GET /api/employees/next-number : what the Add form shows. The number is only given out for real
// when the employee is saved, so two people looking at the form at once can see the same one.
export async function nextNumber() {
  const next = await employees.nextNumber();
  if (next > 99999) throw NUMBERS_USED_UP();
  return numberText(next);
}

// GET /api/employees/:empNo
export async function get(rawEmpNo, viewer) {
  const employee = await employees.findByEmpNo(parseEmpNo(rawEmpNo));
  if (!employee) throw new HttpError(404, 'Employee not found');
  return (await addStamps([employee], 'employee', (e) => e.empNo, viewer))[0];
}

// POST /api/employees : the number is chosen by the server, never by the form
export async function create(actor, body) {
  const fields = readFields(body, null);
  return withTransaction(actor.email, async (db) => {
    await employees.lockNumbers(db);
    const next = await employees.nextNumber(db);
    if (next > 99999) throw NUMBERS_USED_UP();
    return employees.insert(db, { empNo: numberText(next), ...fields });
  });
}

// PATCH /api/employees/:empNo : everything except the number can change
export async function update(actor, rawEmpNo, body) {
  const empNo = parseEmpNo(rawEmpNo);
  return withTransaction(actor.email, async (db) => {
    const current = await employees.findByEmpNo(empNo, db, { lock: true });
    if (!current) throw new HttpError(404, 'Employee not found');
    const changes = readFields(body, current);
    // Drop what did not really change, so an unchanged save leaves the audit log alone
    for (const key of Object.keys(changes)) if (changes[key] === current[key]) delete changes[key];
    if (Object.keys(changes).length === 0) return current;

    // Job history must stay inside the time the person worked here
    if ('hireDate' in changes || 'sepDate' in changes) {
      const range = await employees.jobHistoryRange(db, empNo);
      if ('hireDate' in changes && range.first && changes.hireDate > range.first) {
        const message = `Hire date cannot be after ${range.first}, the first job history record.`;
        throw new HttpError(409, message, { errors: { hireDate: message }, code: 'JOB_HISTORY_OUTSIDE_EMPLOYMENT' });
      }
      if ('sepDate' in changes && changes.sepDate && range.last && changes.sepDate < range.last) {
        const message = `Separation date cannot be before ${range.last}, the last job history record.`;
        throw new HttpError(409, message, { errors: { sepDate: message }, code: 'JOB_HISTORY_OUTSIDE_EMPLOYMENT' });
      }
    }
    return employees.update(db, empNo, changes);
  });
}

// ---------- S3-DEV-05: soft delete (separation) and restore ----------
// The employee table has no deleted_at column, and a person who leaves the company is not erased:
// job history, sales and the user account still point at them. So "delete" here means SEPARATE:
// the separation date is filled in and the person moves to the Inactive tab. "Restore" empties the
// separation date again (the person is back on the Active tab). Nothing is ever removed.
// (Karla's employee_delete_guard trigger still protects a real DELETE FROM employee.)

// DELETE /api/employees/:empNo   body (optional): { sepDate: 'YYYY-MM-DD' }, today when left out
export async function remove(actor, rawEmpNo, body) {
  const empNo = parseEmpNo(rawEmpNo);
  const input = body && typeof body === 'object' ? body : {};
  const today = todayText();

  // The separation date: left out = today. It has to be a real day that is not in the future, because
  // a delete takes effect now. (A future separation can still be planned with the normal edit.)
  let sepDate = today;
  if (input.sepDate !== undefined && input.sepDate !== null && input.sepDate !== '') {
    const checked = checkDate(input.sepDate, 'Separation date', { required: true });
    if (checked.error) throw new HttpError(400, 'Please check the form.', { errors: { sepDate: checked.error } });
    if (checked.value > today) {
      const message = 'Separation date cannot be in the future. To plan a later separation, edit the employee instead.';
      throw new HttpError(400, 'Please check the form.', { errors: { sepDate: message } });
    }
    sepDate = checked.value;
  }

  return withTransaction(actor.email, async (db) => {
    const current = await employees.findByEmpNo(empNo, db, { lock: true });
    if (!current) throw new HttpError(404, 'Employee not found');
    if (current.status === 'Inactive') {
      throw new HttpError(409, `This employee already separated on ${current.sepDate}.`, { code: 'ALREADY_SEPARATED' });
    }
    if (current.hireDate && sepDate < current.hireDate) {
      const message = `Separation date cannot be before the hire date (${current.hireDate}).`;
      throw new HttpError(400, 'Please check the form.', { errors: { sepDate: message } });
    }
    // Job history must stay inside the time the person worked here (same rule as the edit form)
    const range = await employees.jobHistoryRange(db, empNo);
    if (range.last && sepDate < range.last) {
      const message = `Separation date cannot be before ${range.last}, the last job history record.`;
      throw new HttpError(409, message, { errors: { sepDate: message }, code: 'JOB_HISTORY_OUTSIDE_EMPLOYMENT' });
    }

    const separated = await employees.update(db, empNo, { sepDate });
    await audit.write(
      {
        tableName: 'employee', action: 'DELETE', recordKey: empNo,
        oldValues: { status: 'Active', sepDate: current.sepDate }, newValues: { status: 'Inactive', sepDate },
        actor,
      },
      db,
    );
    return separated;
  });
}

// PATCH /api/employees/:empNo/restore : puts a separated employee back on the Active tab
export async function restore(actor, rawEmpNo) {
  const empNo = parseEmpNo(rawEmpNo);

  return withTransaction(actor.email, async (db) => {
    const current = await employees.findByEmpNo(empNo, db, { lock: true });
    if (!current) throw new HttpError(404, 'Employee not found');
    if (current.status !== 'Inactive') {
      throw new HttpError(409, 'This employee has not separated.', { code: 'NOT_SEPARATED' });
    }

    const restored = await employees.update(db, empNo, { sepDate: null });
    await audit.write(
      {
        tableName: 'employee', action: 'RESTORE', recordKey: empNo,
        oldValues: { status: 'Inactive', sepDate: current.sepDate }, newValues: { status: 'Active', sepDate: null },
        actor,
      },
      db,
    );
    return restored;
  });
}
