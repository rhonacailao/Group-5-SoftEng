import { pool } from '../config/db.js';
import { businessTimeZone, todaySql } from '../config/business.js';

// S3-DEV-03: reads Karla's employee table (empno, lastname, firstname, gender, birthdate, hiredate, sepdate).
// The table has no deleted_at column. "Inactive" means the employee has SEPARATED: sepdate is today
// (company time zone) or earlier. An empty sepdate, or one still in the future, is Active. This is the
// same rule as Karla's view current_employee_job_department.
// Every value goes in through a $1, $2 ... placeholder, never glued into the SQL text.

const STATUS_SQL = {
  active: 'NOT b.separated',
  inactive: 'b.separated',
  all: 'TRUE',
};

// One row per employee with the job they hold TODAY: the newest job history row that has already started
// (a future-dated promotion does not count yet). LEFT JOIN, so an employee with no job history still shows up.
// Salary is deliberately NOT selected: the list is open to every HR right, the salary is not.
const BASE = (tzPlaceholder) => `
  SELECT e.empno, e.lastname, e.firstname, e.gender, e.birthdate, e.hiredate, e.sepdate,
         (e.sepdate IS NOT NULL AND e.sepdate <= ${todaySql(tzPlaceholder)}) AS separated,
         cj.jobcode, cj.jobdesc, cj.deptcode, cj.deptname, cj.effdate AS job_effdate
    FROM employee e
    LEFT JOIN LATERAL (
      SELECT h.jobcode, j.jobdesc, h.deptcode, d.deptname, h.effdate
        FROM jobhistory h
        JOIN job j ON j.jobcode = h.jobcode
        LEFT JOIN department d ON d.deptcode = h.deptcode
       WHERE h.empno = e.empno AND h.effdate <= ${todaySql(tzPlaceholder)}
       ORDER BY h.effdate DESC, h.jobcode ASC
       LIMIT 1
    ) cj ON TRUE`;

const day = (value) => {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
};

function toEmployee(row) {
  const empNo = row.empno;
  return {
    code: empNo, // the key the screen uses in the address of a row
    empNo,
    lastName: (row.lastname ?? '').trim(),
    firstName: (row.firstname ?? '').trim(),
    gender: row.gender,
    birthDate: day(row.birthdate),
    hireDate: day(row.hiredate),
    sepDate: day(row.sepdate),
    status: row.separated ? 'Inactive' : 'Active',
    currentJob: row.jobcode
      ? {
          jobCode: row.jobcode,
          jobDesc: (row.jobdesc ?? '').trim(),
          deptCode: row.deptcode,
          deptName: row.deptname === null || row.deptname === undefined ? null : row.deptname.trim(),
          effectiveDate: day(row.job_effdate),
        }
      : null,
  };
}

// Search + filter + paging for the employee list.
//   search   text in the employee number, last name, first name, or "first last" / "last first"
//   gender   'M' | 'F'
//   jobCode  / deptCode: the CURRENT job or department
//   status   'active' | 'inactive' | 'all'
// counts = the three tab numbers with search, gender, job and department applied but status ignored.
export async function list({ search, gender, jobCode, deptCode, status, limit, offset }, db = pool) {
  const where = [];
  const params = [businessTimeZone()]; // $1
  const add = (value) => {
    params.push(value);
    return `$${params.length}`; // the placeholder for the value we just added
  };

  if (search) {
    const like = add(`%${search}%`);
    where.push(
      `(b.empno ILIKE ${like} OR b.lastname ILIKE ${like} OR b.firstname ILIKE ${like}
        OR (b.firstname || ' ' || b.lastname) ILIKE ${like}
        OR (b.lastname || ' ' || b.firstname) ILIKE ${like}
        OR (b.lastname || ', ' || b.firstname) ILIKE ${like})`,
    );
  }
  if (gender) where.push(`b.gender = ${add(gender)}`);
  if (jobCode) where.push(`b.jobcode = ${add(jobCode)}`);
  if (deptCode) where.push(`b.deptcode = ${add(deptCode)}`);

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const base = `(${BASE('$1')}) b`;

  const { rows: counted } = await db.query(
    `SELECT count(*) FILTER (WHERE NOT b.separated) AS active,
            count(*) FILTER (WHERE b.separated)     AS inactive,
            count(*)                                AS everyone
       FROM ${base} ${whereSql}`,
    params,
  );
  const counts = {
    active: Number(counted[0].active),
    inactive: Number(counted[0].inactive),
    all: Number(counted[0].everyone),
  };
  const total = counts[status];
  if (total === 0 || offset >= total) return { employees: [], total, counts };

  const filters = [...where, STATUS_SQL[status]].join(' AND ');
  const limitSql = add(limit);
  const offsetSql = add(offset);
  const { rows } = await db.query(
    `SELECT b.* FROM ${base}
      WHERE ${filters}
      ORDER BY b.lastname, b.firstname, b.empno
      LIMIT ${limitSql} OFFSET ${offsetSql}`,
    params,
  );
  return { employees: rows.map(toEmployee), total, counts };
}
