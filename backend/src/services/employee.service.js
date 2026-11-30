import * as employees from '../repositories/employee.repository.js';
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
