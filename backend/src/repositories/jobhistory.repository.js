import { pool } from '../config/db.js';
import { businessTimeZone, todaySql } from '../config/business.js';

// S3-DEV-06: reads and writes Karla's jobHistory table:
//   (empno, jobcode, effdate) is the primary key, (empno, effdate) is unique (one change per day),
//   salary DECIMAL(10,2) >= 0, deptcode optional in the table (the API asks for it).
// The table has no deleted_at column, so a delete here really removes the row.
// Every value goes in through a $1, $2 ... placeholder, never glued into the SQL text.

const SELECT = (tz) => `
  SELECT h.empno, h.jobcode, j.jobdesc, h.deptcode, d.deptname,
         to_char(h.effdate, 'YYYY-MM-DD') AS effdate,
         h.salary,
         (h.effdate > ${todaySql(tz)}) AS upcoming
    FROM jobhistory h
    JOIN job j             ON j.jobcode  = h.jobcode
    LEFT JOIN department d ON d.deptcode = h.deptcode`;

// salary is left out of the record unless the caller says the viewer may see it
function toRecord(row, { withSalary }) {
  const record = {
    // one id in the address of a row: JOBCODE_YYYY-MM-DD (a job code never contains "_")
    code: `${row.jobcode}_${row.effdate}`,
    empNo: row.empno,
    jobCode: row.jobcode,
    jobDesc: (row.jobdesc ?? '').trim(),
    deptCode: row.deptcode ?? null,
    deptName: row.deptname === null || row.deptname === undefined ? null : row.deptname.trim(),
    effDate: row.effdate,
    state: row.upcoming ? 'Upcoming' : 'Past', // the service marks the newest started row 'Current'
  };
  if (withSalary) record.salary = row.salary === null ? null : Number(row.salary);
  return record;
}

// All job history of one employee, newest effective date first.
// state: 'Upcoming' (effective date still ahead), 'Current' (the newest one that has started),
// 'Past' (everything older).
export async function listByEmployee(empNo, { withSalary }, db = pool) {
  const { rows } = await db.query(`${SELECT('$2')} WHERE h.empno = $1 ORDER BY h.effdate DESC`, [empNo, businessTimeZone()]);
  const records = rows.map((row) => toRecord(row, { withSalary }));
  const current = records.find((r) => r.state !== 'Upcoming');
  if (current) current.state = 'Current';
  return records;
}

// One record by its key (null when there is none). lock = true makes other writers wait.
export async function find(db, empNo, jobCode, effDate, { withSalary, lock = false } = {}) {
  if (lock) {
    await db.query('SELECT 1 FROM jobhistory WHERE empno = $1 AND jobcode = $2 AND effdate = $3 FOR UPDATE', [empNo, jobCode, effDate]);
  }
  const { rows } = await db.query(
    `${SELECT('$4')} WHERE h.empno = $1 AND h.jobcode = $2 AND h.effdate = $3`,
    [empNo, jobCode, effDate, businessTimeZone()],
  );
  return rows[0] ? { ...toRecord(rows[0], { withSalary }), _salary: rows[0].salary === null ? null : Number(rows[0].salary) } : null;
}

// The job of this employee that already has this effective date (null when the day is free)
export async function jobOnDate(db, empNo, effDate) {
  const { rows } = await db.query('SELECT jobcode FROM jobhistory WHERE empno = $1 AND effdate = $2', [empNo, effDate]);
  return rows[0] ? rows[0].jobcode : null;
}

export async function jobExists(db, jobCode) {
  const { rows } = await db.query('SELECT 1 FROM job WHERE jobcode = $1', [jobCode]);
  return rows.length > 0;
}

export async function departmentExists(db, deptCode) {
  const { rows } = await db.query('SELECT 1 FROM department WHERE deptcode = $1', [deptCode]);
  return rows.length > 0;
}

export async function insert(db, { empNo, jobCode, effDate, salary, deptCode }) {
  await db.query(
    'INSERT INTO jobhistory (empno, jobcode, effdate, salary, deptcode) VALUES ($1, $2, $3, $4, $5)',
    [empNo, jobCode, effDate, salary, deptCode],
  );
}

// Changes only the fields given; the key columns (job, date) may move
export async function update(db, empNo, jobCode, effDate, changes) {
  const columns = { jobCode: 'jobcode', deptCode: 'deptcode', effDate: 'effdate', salary: 'salary' };
  const sets = [];
  const params = [empNo, jobCode, effDate];
  for (const [key, column] of Object.entries(columns)) {
    if (key in changes) {
      params.push(changes[key]);
      sets.push(`${column} = $${params.length}`);
    }
  }
  if (sets.length > 0) {
    await db.query(`UPDATE jobhistory SET ${sets.join(', ')} WHERE empno = $1 AND jobcode = $2 AND effdate = $3`, params);
  }
}

export async function remove(db, empNo, jobCode, effDate) {
  await db.query('DELETE FROM jobhistory WHERE empno = $1 AND jobcode = $2 AND effdate = $3', [empNo, jobCode, effDate]);
}
