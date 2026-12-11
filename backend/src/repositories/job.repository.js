import { pool } from '../config/db.js';

// S3-DEV-02: reads and writes Karla's job table (jobcode VARCHAR(4), jobdesc VARCHAR(20)).
// A delete only fills deleted_at (status Inactive); restore empties it again. Nothing is removed.
// Every value goes in through a $1, $2 ... placeholder, never glued into the SQL text.

// jobCount = how many job history rows use the job. The screen uses it to grey out Delete.
const SELECT = `
  SELECT d.jobcode, d.jobdesc, d.deleted_at,
         (SELECT count(*) FROM jobhistory j WHERE j.jobcode = d.jobcode) AS job_count
    FROM job d`;

function toJob(row) {
  const jobHistoryCount = Number(row.job_count);
  return {
    jobCode: row.jobcode,
    jobDesc: (row.jobdesc ?? '').trim(),
    code: row.jobcode, // the key the Human Resources screen uses in the address of a row
    name: (row.jobdesc ?? '').trim(),
    status: row.deleted_at ? 'Inactive' : 'Active',
    deleted: Boolean(row.deleted_at),
    jobHistoryCount,
    inUse: jobHistoryCount > 0,
  };
}

// One job by code (null when there is none). lock = true makes other writers wait until
// this transaction ends (used before an edit or delete).
export async function findByCode(jobCode, db = pool, { lock = false } = {}) {
  const { rows } = await db.query(
    `${SELECT}
      WHERE d.jobcode = $1
      ${lock ? 'FOR UPDATE OF d' : ''}`,
    [jobCode],
  );
  return rows[0] ? toJob(rows[0]) : null;
}

// Another job that already uses this description (ignoring upper/lower case and outer spaces).
export async function findByDesc(db, jobDesc, exceptCode = null) {
  const { rows } = await db.query(
    `SELECT jobcode FROM job
      WHERE lower(trim(jobdesc)) = lower($1)
        AND ($2::text IS NULL OR jobcode <> $2)
      LIMIT 1`,
    [jobDesc, exceptCode],
  );
  return rows[0] ? rows[0].jobcode : null;
}

// Two people saving at the same moment could both pass the description check above, so description writes take
// this lock first. It is released by itself when the transaction ends.
export async function lockDescs(db) {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('job.jobdesc'))`);
}

export async function insert(db, { jobCode, jobDesc }) {
  await db.query('INSERT INTO job (jobcode, jobdesc) VALUES ($1, $2)', [jobCode, jobDesc]);
  return findByCode(jobCode, db);
}

// Only the description can change: the code is the key that job history points at.
export async function updateDesc(db, jobCode, jobDesc) {
  await db.query('UPDATE job SET jobdesc = $2 WHERE jobcode = $1', [jobCode, jobDesc]);
  return findByCode(jobCode, db);
}

// Soft delete / restore: sets or empties deleted_at.
export async function setDeleted(db, code, deleted) {
  await db.query(
    `UPDATE job SET deleted_at = CASE WHEN $2::boolean THEN now() ELSE NULL END WHERE jobcode = $1`,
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
    searchSql = `WHERE (d.jobcode ILIKE ${like} OR d.jobdesc ILIKE ${like})`;
  }

  const { rows: counted } = await db.query(
    `SELECT count(*) FILTER (WHERE d.deleted_at IS NULL)     AS active,
            count(*) FILTER (WHERE d.deleted_at IS NOT NULL) AS inactive,
            count(*)                                         AS everyone
       FROM job d ${searchSql}`,
    params,
  );
  const counts = {
    active: Number(counted[0].active),
    inactive: Number(counted[0].inactive),
    all: Number(counted[0].everyone),
  };
  const total = counts[status];
  if (total === 0 || offset >= total) return { jobs: [], total, counts };

  const statusSql = { active: 'd.deleted_at IS NULL', inactive: 'd.deleted_at IS NOT NULL', all: 'TRUE' }[status];
  const whereSql = searchSql ? `${searchSql} AND ${statusSql}` : `WHERE ${statusSql}`;
  const limitSql = add(limit);
  const offsetSql = add(offset);
  const { rows } = await db.query(
    `${SELECT} ${whereSql} ORDER BY d.jobcode LIMIT ${limitSql} OFFSET ${offsetSql}`,
    params,
  );
  return { jobs: rows.map(toJob), total, counts };
}
