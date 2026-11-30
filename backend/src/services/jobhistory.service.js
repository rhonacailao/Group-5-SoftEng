import { pool, withTransaction } from '../config/db.js';
import * as histories from '../repositories/jobhistory.repository.js';
import * as employees from '../repositories/employee.repository.js';
import * as rightsRepo from '../repositories/rights.repository.js';
import * as audit from '../repositories/audit.repository.js';
import { addStamps } from './stamp.service.js';
import { isRealDate } from './employee.service.js';
import { HttpError } from '../utils/httpError.js';

// S3-DEV-06: job history = promotions and transfers. One row says: from this effective date the
// employee holds this job in this department at this salary. Rows are kept in date order and the
// newest one that has already started is the CURRENT job.
//
// Rights (Human Resources module): JOB_HISTORY_VIEW opens the list and is the ONLY right that shows
// salaries. ADD / EDIT / DELETE each allow just their own action. The answer to an add/edit/delete
// carries the salary only when that user also holds JOB_HISTORY_VIEW (or is superadmin).

const EMPNO_PATTERN = /^\d{5}$/;
const JOB_PATTERN = /^[A-Z0-9]{2,4}$/;
const DEPT_PATTERN = /^[A-Z0-9]{2,4}$/; // jobHistory.deptCode is VARCHAR(4)
const RECORD_PATTERN = /^([A-Z0-9]{2,4})_(\d{4}-\d{2}-\d{2})$/;
const SALARY_MAX = 99_999_999.99; // salary is DECIMAL(10,2)
const FIELD_KEYS = ['jobCode', 'deptCode', 'effDate', 'salary'];

// A bad-looking number or record id in the address is a plain 404, as if it did not exist
function parseEmpNo(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!EMPNO_PATTERN.test(value)) throw new HttpError(404, 'Employee not found');
  return value;
}
function parseRecordId(raw) {
  const match = RECORD_PATTERN.exec(typeof raw === 'string' ? raw.trim().toUpperCase() : '');
  if (!match || !isRealDate(match[2])) throw new HttpError(404, 'Job history record not found');
  return { jobCode: match[1], effDate: match[2] };
}

const canSeeSalary = async (viewer) =>
  viewer?.role === 'superadmin' || (await rightsRepo.userHasAnyRight(viewer.id, ['JOB_HISTORY_VIEW']));

// The employee row, locked while we check dates against it (so a parallel edit of the hire or
// separation date, or another history change for the same person, waits its turn)
async function lockEmployee(db, empNo) {
  const employee = await employees.findByEmpNo(empNo, db, { lock: true });
  if (!employee) throw new HttpError(404, 'Employee not found');
  return employee;
}

const toPublic = ({ _salary, ...record }) => record; // eslint-disable-line no-unused-vars

// ---------- reading the form ----------

function checkCode(raw, label, pattern, hint) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (value === '') return { error: `${label} is required.` };
  if (!pattern.test(value)) return { error: `${label} must be ${hint}.` };
  return { value };
}

function checkEffDate(raw) {
  const value = typeof raw === 'string' ? raw.trim() : raw;
  if (value === undefined || value === null || value === '') return { error: 'Effective date is required.' };
  if (!isRealDate(value)) return { error: 'Effective date is not a valid date.' };
  return { value };
}

// Salary arrives as a number or as plain digits ("50000", "50000.50"), never rounded silently:
// more than two decimals is refused. Returns a number with at most 2 decimals.
function checkSalary(raw) {
  if (raw === undefined || raw === null || raw === '') return { error: 'Salary is required.' };
  let n;
  if (typeof raw === 'number') n = raw;
  else if (typeof raw === 'string' && /^-?\d+(\.\d+)?$/.test(raw.trim())) n = Number(raw.trim());
  else return { error: 'Salary must be a number like 50000 or 50000.50.' };
  if (!Number.isFinite(n)) return { error: 'Salary must be a number like 50000 or 50000.50.' };
  if (n < 0) return { error: 'Salary cannot be negative.' };
  if (n > SALARY_MAX) return { error: 'Salary is too large (the most is 99,999,999.99).' };
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return { error: 'Salary can have at most 2 decimal places.' };
  return { value: Math.round(n * 100) / 100 };
}

// creating = every field is needed. Editing = only the fields sent change.
function readFields(body, { creating }) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = {};
  const values = {};
  const take = (key, check) => {
    if (!creating && input[key] === undefined) return;
    const result = check(input[key]);
    if (result.error) errors[key] = result.error;
    else values[key] = result.value;
  };
  take('jobCode', (v) => checkCode(v, 'Job', JOB_PATTERN, '2 to 4 letters or digits, like PR2'));
  take('deptCode', (v) => checkCode(v, 'Department', DEPT_PATTERN, '2 to 4 letters or digits, like IT'));
  take('effDate', checkEffDate);
  take('salary', checkSalary);

  if (!creating && !FIELD_KEYS.some((key) => input[key] !== undefined)) {
    throw new HttpError(400, 'Nothing to change.', {
      errors: { form: 'Send at least one of: jobCode, deptCode, effDate, salary.' },
    });
  }
  if (Object.keys(errors).length > 0) throw new HttpError(400, 'Please check the form.', { errors });
  return values;
}

const fieldError = (field, message, status = 400, code) =>
  new HttpError(status, status === 400 ? 'Please check the form.' : message, { errors: { [field]: message }, code });

// The job and department must exist; the date must sit inside the time the person works here and
// must not already be used by another record of the same person.
async function checkRules(db, employee, final, ownKey) {
  if (!(await histories.jobExists(db, final.jobCode))) throw fieldError('jobCode', `Job ${final.jobCode} does not exist.`);
  if (!(await histories.departmentExists(db, final.deptCode))) {
    throw fieldError('deptCode', `Department ${final.deptCode} does not exist.`);
  }
  if (employee.hireDate && final.effDate < employee.hireDate) {
    throw fieldError('effDate', `Effective date cannot be before the hire date (${employee.hireDate}).`, 409, 'JOB_HISTORY_OUTSIDE_EMPLOYMENT');
  }
  if (employee.sepDate && final.effDate > employee.sepDate) {
    throw fieldError('effDate', `Effective date cannot be after the separation date (${employee.sepDate}).`, 409, 'JOB_HISTORY_OUTSIDE_EMPLOYMENT');
  }
  const taken = await histories.jobOnDate(db, employee.empNo, final.effDate);
  if (taken && `${taken}_${final.effDate}` !== ownKey) {
    throw fieldError('effDate', `This employee already has a job history record on ${final.effDate} (${taken}). Each date can be used once.`, 409, 'DATE_TAKEN');
  }
}

const keyOf = (r) => `${r.empNo}|${r.jobCode}|${r.effDate}`; // the key Karla's audit trigger uses

// ---------- the routes ----------

// GET /api/employees/:empNo/job-history
export async function list(rawEmpNo, viewer) {
  const empNo = parseEmpNo(rawEmpNo);
  if (!(await employees.findByEmpNo(empNo))) throw new HttpError(404, 'Employee not found');
  const rows = await histories.listByEmployee(empNo, { withSalary: await canSeeSalary(viewer) });
  const items = await addStamps(rows, 'jobhistory', keyOf, viewer);
  return { items, total: items.length };
}

// GET /api/employees/:empNo/job-history/:recordId
export async function get(rawEmpNo, rawRecordId, viewer) {
  const empNo = parseEmpNo(rawEmpNo);
  const { jobCode, effDate } = parseRecordId(rawRecordId);
  if (!(await employees.findByEmpNo(empNo))) throw new HttpError(404, 'Employee not found');
  const record = await histories.find(pool, empNo, jobCode, effDate, { withSalary: await canSeeSalary(viewer) });
  if (!record) throw new HttpError(404, 'Job history record not found');
  return (await addStamps([toPublic(record)], 'jobhistory', keyOf, viewer))[0];
}

// POST /api/employees/:empNo/job-history
export async function create(actor, rawEmpNo, body) {
  const empNo = parseEmpNo(rawEmpNo);
  const fields = readFields(body, { creating: true });
  const withSalary = await canSeeSalary(actor);

  try {
    return await withTransaction(actor.email, async (db) => {
      const employee = await lockEmployee(db, empNo);
      await checkRules(db, employee, fields, null);
      await histories.insert(db, { empNo, ...fields });
      return toPublic(await histories.find(db, empNo, fields.jobCode, fields.effDate, { withSalary }));
    });
  } catch (err) {
    if (err.code === '23505') {
      throw fieldError('effDate', `This employee already has a job history record on ${fields.effDate}. Each date can be used once.`, 409, 'DATE_TAKEN');
    }
    throw err;
  }
}

// PATCH /api/employees/:empNo/job-history/:recordId : any of job, department, effective date, salary
export async function update(actor, rawEmpNo, rawRecordId, body) {
  const empNo = parseEmpNo(rawEmpNo);
  const { jobCode, effDate } = parseRecordId(rawRecordId);
  const changes = readFields(body, { creating: false });
  const withSalary = await canSeeSalary(actor);

  try {
    return await withTransaction(actor.email, async (db) => {
      const employee = await lockEmployee(db, empNo);
      const current = await histories.find(db, empNo, jobCode, effDate, { withSalary, lock: true });
      if (!current) throw new HttpError(404, 'Job history record not found');

      // Drop what did not really change, so an unchanged save leaves the audit log alone
      const now = { jobCode: current.jobCode, deptCode: current.deptCode, effDate: current.effDate, salary: current._salary };
      for (const key of Object.keys(changes)) if (changes[key] === now[key]) delete changes[key];
      if (Object.keys(changes).length === 0) return toPublic(current);

      const final = { ...now, ...changes };
      await checkRules(db, employee, final, current.code);
      await histories.update(db, empNo, jobCode, effDate, changes);

      const saved = await histories.find(db, empNo, final.jobCode, final.effDate, { withSalary });
      if (final.jobCode !== jobCode || final.effDate !== effDate) {
        // The database trigger files this EDIT under the OLD key (job and date are the key). The row is
        // looked up by its NEW key, so the log needs one line under the new key too, or the moved
        // record would look as if it was never edited. Salaries never go into the log.
        await audit.write(
          {
            tableName: 'jobhistory', action: 'EDIT', recordKey: keyOf(saved),
            oldValues: { jobCode, effDate }, newValues: { jobCode: final.jobCode, effDate: final.effDate },
            actor,
          },
          db,
        );
      }
      return toPublic(saved);
    });
  } catch (err) {
    if (err.code === '23505') {
      throw fieldError('effDate', 'This employee already has a job history record on that date. Each date can be used once.', 409, 'DATE_TAKEN');
    }
    throw err;
  }
}

// DELETE /api/employees/:empNo/job-history/:recordId
// The table has no soft-delete column, so this removes the row for good. (The database trigger writes
// the DELETE line with the user's name.) Nothing else points at a job history row, so nothing blocks it.
export async function remove(actor, rawEmpNo, rawRecordId) {
  const empNo = parseEmpNo(rawEmpNo);
  const { jobCode, effDate } = parseRecordId(rawRecordId);
  const withSalary = await canSeeSalary(actor);

  return withTransaction(actor.email, async (db) => {
    await lockEmployee(db, empNo);
    const current = await histories.find(db, empNo, jobCode, effDate, { withSalary, lock: true });
    if (!current) throw new HttpError(404, 'Job history record not found');
    await histories.remove(db, empNo, jobCode, effDate);
    return toPublic(current);
  });
}
