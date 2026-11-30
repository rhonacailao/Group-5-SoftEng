import { pool } from '../config/db.js';

// S3-DEV-01: reads and writes Karla's department table (deptcode VARCHAR(3), deptname VARCHAR(20)).
// It has no deleted_at column, so a delete here really removes the row.
// Every value goes in through a $1, $2 ... placeholder, never glued into the SQL text.

// jobCount = how many job history rows use the department. The screen uses it to grey out Delete.
const SELECT = `
  SELECT d.deptcode, d.deptname,
         (SELECT count(*) FROM jobhistory j WHERE j.deptcode = d.deptcode) AS job_count
    FROM department d`;

function toDepartment(row) {
  const jobHistoryCount = Number(row.job_count);
  return {
    deptCode: row.deptcode,
    deptName: (row.deptname ?? '').trim(),
    jobHistoryCount,
    inUse: jobHistoryCount > 0,
  };
}

// One department by code (null when there is none). lock = true makes other writers wait until
// this transaction ends (used before an edit or delete).
export async function findByCode(deptCode, db = pool, { lock = false } = {}) {
  const { rows } = await db.query(
    `${SELECT}
      WHERE d.deptcode = $1
      ${lock ? 'FOR UPDATE OF d' : ''}`,
    [deptCode],
  );
  return rows[0] ? toDepartment(rows[0]) : null;
}

// Another department that already uses this name (ignoring upper/lower case and outer spaces).
export async function findByName(db, deptName, exceptCode = null) {
  const { rows } = await db.query(
    `SELECT deptcode FROM department
      WHERE lower(trim(deptname)) = lower($1)
        AND ($2::text IS NULL OR deptcode <> $2)
      LIMIT 1`,
    [deptName, exceptCode],
  );
  return rows[0] ? rows[0].deptcode : null;
}

// Two people saving at the same moment could both pass the name check above, so name writes take
// this lock first. It is released by itself when the transaction ends.
export async function lockNames(db) {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('department.deptname'))`);
}

export async function insert(db, { deptCode, deptName }) {
  await db.query('INSERT INTO department (deptcode, deptname) VALUES ($1, $2)', [deptCode, deptName]);
  return findByCode(deptCode, db);
}

// Only the name can change: the code is the key that job history points at.
export async function updateName(db, deptCode, deptName) {
  await db.query('UPDATE department SET deptname = $2 WHERE deptcode = $1', [deptCode, deptName]);
  return findByCode(deptCode, db);
}

export async function remove(db, deptCode) {
  await db.query('DELETE FROM department WHERE deptcode = $1', [deptCode]);
}

// GET list: search in code or name, paged, ordered by code. total = rows matching the search.
export async function list({ search, limit, offset }, db = pool) {
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };
  let whereSql = '';
  if (search) {
    const like = add(`%${search}%`);
    whereSql = `WHERE d.deptcode ILIKE ${like} OR d.deptname ILIKE ${like}`;
  }

  const { rows: counted } = await db.query(`SELECT count(*) FROM department d ${whereSql}`, params);
  const total = Number(counted[0].count);
  if (total === 0 || offset >= total) return { departments: [], total };

  const limitSql = add(limit);
  const offsetSql = add(offset);
  const { rows } = await db.query(
    `${SELECT} ${whereSql} ORDER BY d.deptcode LIMIT ${limitSql} OFFSET ${offsetSql}`,
    params,
  );
  return { departments: rows.map(toDepartment), total };
}
