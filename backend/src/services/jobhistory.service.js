import { pool, withTransaction } from '../config/db.js';
import * as histories from '../repositories/jobhistory.repository.js';
import * as employees from '../repositories/employee.repository.js';
import * as audit from '../repositories/audit.repository.js';
import { addStamps } from './stamp.service.js';
import { canViewJobHistory } from './jobHistoryAccess.js';
import { isRealDate } from './employee.service.js';
import { HttpError } from '../utils/httpError.js';

// A second lock behind the route's own check: if a route were ever wired without JOB_HISTORY_VIEW,
// reading would still be refused here.
async function requireView(viewer) {
  if (!(await canViewJobHistory(viewer))) {
    throw new HttpError(403, 'You do not have permission to do this.', { code: 'FORBIDDEN' });
  }
}

// S3-DEV-06: job history = promotions and transfers. One row says: from this effective date the
// employee holds this job in this department at this salary. Rows are kept in date order and the
// newest one that has already started is the CURRENT job.
//
// Rights (Human Resources module): JOB_HISTORY_VIEW opens the list and is the ONLY right that shows
// job history or salaries (S3-DEV-08, see jobHistoryAccess.js). ADD / EDIT / DELETE each allow just
// their own action. The answer to an add/edit/delete holds the record only when that user also has
// JOB_HISTORY_VIEW (or is superadmin); otherwise it is just the record id.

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


// The employee row, locked while we check dates against it (so a parallel edit of the hire or
// separation date, or another history change for the same person, waits its turn)
async function lockEmployee(db, empNo) {
  const employee = await employees.findByEmpNo(empNo, db, { lock: true });
  if (!employee) throw new HttpError(404, 'Employee not found');
  return employee;
}

// What a caller may get back about a record. A person who may VIEW job history gets the whole record.
// Someone who may only add, edit or delete gets nothing about the job, department, date or salary
// beyond the record id (which they typed themselves): otherwise a write right would leak history.
function forViewer(record, canView) {
  if (!canView) return { code: record.code, empNo: record.empNo };
  const { _salary, ...rest } = record; // eslint-disable-line no-unused-vars
  return rest;
}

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
async function checkRules(db, employee, final, ownKey, canView) {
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
    // The job on that day is job history, so only a viewer is told which job it is
    const which = canView ? ` (${taken})` : '';
    throw fieldError('effDate', `This employee already has a job history record on ${final.effDate}${which}. Each date can be used once.`, 409, 'DATE_TAKEN');
  }
}

const keyOf = (r) => `${r.empNo}|${r.jobCode}|${r.effDate}`; // the key Karla's audit trigger uses

// ---------- the routes ----------

// GET /api/employees/:empNo/job-history
export async function list(rawEmpNo, viewer) {
  await requireView(viewer);
  const empNo = parseEmpNo(rawEmpNo);
  if (!(await employees.findByEmpNo(empNo))) throw new HttpError(404, 'Employee not found');
  const rows = await histories.listByEmployee(empNo, { withSalary: true });
  const items = await addStamps(rows, 'jobhistory', keyOf, viewer);
  return { items, total: items.length };
}

// GET /api/employees/:empNo/job-history/:recordId
export async function get(rawEmpNo, rawRecordId, viewer) {
  await requireView(viewer);
  const empNo = parseEmpNo(rawEmpNo);
  const { jobCode, effDate } = parseRecordId(rawRecordId);
  if (!(await employees.findByEmpNo(empNo))) throw new HttpError(404, 'Employee not found');
  const record = await histories.find(pool, empNo, jobCode, effDate, { withSalary: true });
  if (!record) throw new HttpError(404, 'Job history record not found');
  return (await addStamps([forViewer(record, true)], 'jobhistory', keyOf, viewer))[0];
}

// POST /api/employees/:empNo/job-history
export async function create(actor, rawEmpNo, body) {
  const empNo = parseEmpNo(rawEmpNo);
  const fields = readFields(body, { creating: true });
  const canView = await canViewJobHistory(actor);

  try {
    return await withTransaction(actor.email, async (db) => {
      const employee = await lockEmployee(db, empNo);
      await checkRules(db, employee, fields, null, canView);
      await histories.insert(db, { empNo, ...fields });
      return forViewer(await histories.find(db, empNo, fields.jobCode, fields.effDate, { withSalary: true }), canView);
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
  const canView = await canViewJobHistory(actor);

  try {
    return await withTransaction(actor.email, async (db) => {
      const employee = await lockEmployee(db, empNo);
      const current = await histories.find(db, empNo, jobCode, effDate, { withSalary: true, lock: true });
      if (!current) throw new HttpError(404, 'Job history record not found');

      // Drop what did not really change, so an unchanged save leaves the audit log alone
      const now = { jobCode: current.jobCode, deptCode: current.deptCode, effDate: current.effDate, salary: current._salary };
      for (const key of Object.keys(changes)) if (changes[key] === now[key]) delete changes[key];
      if (Object.keys(changes).length === 0) return forViewer(current, canView);

      const final = { ...now, ...changes };
      await checkRules(db, employee, final, current.code, canView);
      await histories.update(db, empNo, jobCode, effDate, changes);

      const saved = await histories.find(db, empNo, final.jobCode, final.effDate, { withSalary: true });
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
      return forViewer(saved, canView);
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
  const canView = await canViewJobHistory(actor);

  return withTransaction(actor.email, async (db) => {
    await lockEmployee(db, empNo);
    const current = await histories.find(db, empNo, jobCode, effDate, { withSalary: true, lock: true });
    if (!current) throw new HttpError(404, 'Job history record not found');
    await histories.remove(db, empNo, jobCode, effDate);
    return forViewer(current, canView);
  });
}

// S4-DEV-04: the rows of the Employee Job History report. The REPORT_EMPLOYEE_JOB_HISTORY right (checked
// on the route) opens the report; the salary column is added ONLY for a viewer who also passes the one
// shared rule, canViewJobHistory (JOB_HISTORY_VIEW or superadmin).
export async function reportRows(viewer, { empNo, deptCode, jobCode } = {}) {
  const errors = {};
  const pick = (raw, pattern, label) => {
    if (raw === undefined || raw === null || raw === '') return null;
    const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (!pattern.test(value)) { errors[label] = 'Not a valid value.'; return null; }
    return value;
  };
  const filters = {
    empNo: pick(empNo, EMPNO_PATTERN, 'empNo'),
    deptCode: pick(deptCode, DEPT_PATTERN, 'deptCode'),
    jobCode: pick(jobCode, JOB_PATTERN, 'jobCode'),
  };
  if (Object.keys(errors).length) throw new HttpError(400, 'Check the filters.', { errors });
  const withSalary = await canViewJobHistory(viewer);
  const result = await histories.reportRows({ ...filters, withSalary });
  // the extra column and the flag are built here so the report files never mention a salary
  return {
    ...result,
    filters,
    extraColumns: withSalary ? [{ key: 'salary', label: 'Salary', type: 'money' }] : [],
    extra: { salaryVisible: withSalary },
  };
}
