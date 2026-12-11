import { pool } from '../config/db.js';

// S3-DEV-01: reads and writes Karla's department table (deptcode VARCHAR(3), deptname VARCHAR(20)).
// A delete only fills deleted_at (status Inactive); restore empties it again. Nothing is removed.
// Every value goes in through a $1, $2 ... placeholder, never glued into the SQL text.

// jobCount = how many job history rows use the department. The screen uses it to grey out Delete.
const SELECT = `
  SELECT d.deptcode, d.deptname, d.deleted_at,
         (SELECT count(*) FROM jobhistory j WHERE j.deptcode = d.deptcode) AS job_count
    FROM department d`;

function toDepartment(row) {
  const jobHistoryCount = Number(row.job_count);
  return {
    deptCode: row.deptcode,
    deptName: (row.deptname ?? '').trim(),
    code: row.deptcode, // the key the Human Resources screen uses in the address of a row
    name: (row.deptname ?? '').trim(),
    status: row.deleted_at ? 'Inactive' : 'Active',
    deleted: Boolean(row.deleted_at),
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

// Soft delete / restore: sets or empties deleted_at.
export async function setDeleted(db, code, deleted) {
  await db.query(
    `UPDATE department SET deleted_at = CASE WHEN $2::boolean THEN now() ELSE NULL END WHERE deptcode = $1`,
    [code, deleted],
  );
  return findByCode(code, db);
}

// GET list: search in code or name, a status tab, paged, ordered by code.
//   status   'active' | 'inactive' | 'all'
// counts = the three tab numbers with the search applied but the status ignored.
export async function list({ search, status, limit, offset }, db = pool) {
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };
  let searchSql = '';
  if (search) {
    const like = add(`%${search}%`);
    searchSql = `WHERE (d.deptcode ILIKE ${like} OR d.deptname ILIKE ${like})`;
  }

  const { rows: counted } = await db.query(
    `SELECT count(*) FILTER (WHERE d.deleted_at IS NULL)     AS active,
            count(*) FILTER (WHERE d.deleted_at IS NOT NULL) AS inactive,
            count(*)                                         AS everyone
       FROM department d ${searchSql}`,
    params,
  );
  const counts = {
    active: Number(counted[0].active),
    inactive: Number(counted[0].inactive),
    all: Number(counted[0].everyone),
  };
  const total = counts[status];
  if (total === 0 || offset >= total) return { departments: [], total, counts };

  const statusSql = { active: 'd.deleted_at IS NULL', inactive: 'd.deleted_at IS NOT NULL', all: 'TRUE' }[status];
  const whereSql = searchSql ? `${searchSql} AND ${statusSql}` : `WHERE ${statusSql}`;
  const limitSql = add(limit);
  const offsetSql = add(offset);
  const { rows } = await db.query(
    `${SELECT} ${whereSql} ORDER BY d.deptcode LIMIT ${limitSql} OFFSET ${offsetSql}`,
    params,
  );
  return { departments: rows.map(toDepartment), total, counts };
}
