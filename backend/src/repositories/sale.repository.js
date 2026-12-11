import { pool } from '../config/db.js';
import { businessTimeZone, todaySql } from '../config/business.js';

// S4-DEV-01: reads Karla's sales table (transno, salesdate, custno, empno) for the sales list,
// gives out the next transaction number, and saves a new sale HEADER (no lines yet).
// S4-DEV-07: "Active" or "Inactive" comes from her soft-delete column deleted_at
// (20261211090000_sales_soft_delete.sql): empty = active, a date = deleted.
// Every value goes in through a $1, $2 ... placeholder, never glued into the SQL text.

const STATUS_SQL = {
  active: 's.deleted_at IS NULL',
  inactive: 's.deleted_at IS NOT NULL',
  all: 'TRUE',
};

const day = (value) => {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
};

function toSale(row) {
  return {
    transNo: row.transno,
    code: row.transno, // the key the screen uses in the address of a row
    salesDate: day(row.salesdate),
    customer: row.custno
      ? { custNo: row.custno, custName: (row.custname ?? '').trim() }
      : null,
    salesperson: row.empno
      ? { empNo: row.empno, lastName: (row.lastname ?? '').trim(), firstName: (row.firstname ?? '').trim() }
      : null,
    lineCount: Number(row.line_count ?? 0),
    status: row.deleted_at ? 'Inactive' : 'Active',
    // quantity x the unit price in force ON THE SALES DATE (the newest price whose effective date is
    // on or before it), added up over the lines. A line with no price on that date adds nothing and is
    // counted in unpricedLines, so a total that looks too small can be explained.
    total: Number(row.total ?? 0),
    unpricedLines: Number(row.unpriced_lines ?? 0),
  };
}

// One sale with its customer, salesperson and totals. The totals are worked out only for the sales
// the query is about to return (a page of 20, or the one that was just saved), never for the whole table.
const WITH_TOTALS = `
  SELECT s.transno, s.salesdate, s.custno, c.custname, s.empno, e.lastname, e.firstname, s.deleted_at,
         t.line_count, t.total, t.unpriced_lines
    FROM picked s
    LEFT JOIN customer c ON c.custno = s.custno
    LEFT JOIN employee e ON e.empno = s.empno
    LEFT JOIN LATERAL (
      SELECT count(*) AS line_count,
             count(*) FILTER (WHERE pr.unitprice IS NULL) AS unpriced_lines,
             COALESCE(round(sum(d.quantity * pr.unitprice), 2), 0) AS total
        FROM salesdetail d
        LEFT JOIN LATERAL (
          SELECT p.unitprice FROM pricehist p
           WHERE p.prodcode = d.prodcode AND p.effdate <= s.salesdate
           ORDER BY p.effdate DESC LIMIT 1
        ) pr ON TRUE
       WHERE d.transno = s.transno
    ) t ON TRUE`;

// Search + filter + paging for the sales list, newest first.
//   search  text in the transaction number, the date (YYYY-MM-DD), the customer number or name,
//           or the salesperson number or name ("first last", "last first" and "last, first" all work)
//   status  'active' (default), 'inactive' or 'all' — deleted sales stay out unless asked for
// Also returns counts = how many sales are active / inactive / in total for the SAME search,
// so the screen can show "Active (124)  Inactive (1)  All (125)".
export async function list({ search, status = 'active', limit, offset }, db = pool) {
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`; // the placeholder for the value we just added
  };

  let whereSql = '';
  if (search) {
    const like = add(`%${search}%`);
    whereSql = `WHERE (s.transno ILIKE ${like}
        OR to_char(s.salesdate, 'YYYY-MM-DD') ILIKE ${like}
        OR s.custno ILIKE ${like} OR c.custname ILIKE ${like}
        OR s.empno ILIKE ${like} OR e.lastname ILIKE ${like} OR e.firstname ILIKE ${like}
        OR (e.firstname || ' ' || e.lastname) ILIKE ${like}
        OR (e.lastname || ' ' || e.firstname) ILIKE ${like}
        OR (e.lastname || ', ' || e.firstname) ILIKE ${like})`;
  }
  const fromSearch = `FROM sales s
      LEFT JOIN customer c ON c.custno = s.custno
      LEFT JOIN employee e ON e.empno = s.empno
      ${whereSql}`;

  // One query for the three tab numbers (before the status filter is applied)
  const { rows: counted } = await db.query(
    `SELECT count(*) FILTER (WHERE s.deleted_at IS NULL)     AS active,
            count(*) FILTER (WHERE s.deleted_at IS NOT NULL) AS inactive,
            count(*)                                       AS everyone
       ${fromSearch}`,
    params,
  );
  const counts = {
    active: Number(counted[0].active),
    inactive: Number(counted[0].inactive),
    all: Number(counted[0].everyone),
  };
  const total = counts[status];
  if (total === 0 || offset >= total) return { sales: [], total, counts };

  const statusSql = STATUS_SQL[status];
  const connector = whereSql ? 'AND' : 'WHERE';
  const from = `${fromSearch} ${connector} ${statusSql}`;

  const limitSql = add(limit);
  const offsetSql = add(offset);
  const { rows } = await db.query(
    `WITH picked AS (
        SELECT s.transno, s.salesdate, s.custno, s.empno, s.deleted_at
          ${from}
         ORDER BY s.salesdate DESC, s.transno DESC
         LIMIT ${limitSql} OFFSET ${offsetSql}
      )
      ${WITH_TOTALS}
      ORDER BY s.salesdate DESC, s.transno DESC`,
    params,
  );
  return { sales: rows.map(toSale), total, counts };
}

// One sale by number (null when there is none), same shape as a list row. Deleted sales included.
export async function findByTransNo(transNo, db = pool) {
  const { rows } = await db.query(
    `WITH picked AS (SELECT transno, salesdate, custno, empno, deleted_at FROM sales WHERE transno = $1)
      ${WITH_TOTALS}`,
    [transNo],
  );
  return rows[0] ? toSale(rows[0]) : null;
}

// S4-DEV-07: the sale's number and status, locking its row until the transaction ends, so two
// people deleting (or restoring) the same sale at once take turns instead of both succeeding.
// Call it inside a transaction. Returns { transNo, status } or null.
export async function findStatus(transNo, db) {
  const { rows } = await db.query(
    `SELECT transno, deleted_at FROM sales WHERE transno = $1 FOR UPDATE`,
    [transNo],
  );
  return rows[0] ? { transNo: rows[0].transno, status: rows[0].deleted_at ? 'Inactive' : 'Active' } : null;
}

// S4-DEV-07: soft delete = put a date in deleted_at; restore = empty it again. The row is never
// removed, so the sale number, its lines and its payments stay linked and valid.
export async function setDeleted(db, transNo, deleted) {
  await db.query(
    `UPDATE sales SET deleted_at = ${deleted ? 'now()' : 'NULL'} WHERE transno = $1`,
    [transNo],
  );
  return findByTransNo(transNo, db);
}

// Transaction numbers are TR plus six digits (TR000001 ...). The next one is the highest plus 1.
// Call it inside a transaction that holds lockNumbers().
export async function nextNumber(db = pool) {
  const { rows } = await db.query(
    `SELECT COALESCE(max(substr(transno, 3)::int), 0) + 1 AS next
       FROM sales WHERE transno ~ '^TR[0-9]{6}$'`,
  );
  return Number(rows[0].next);
}

// Two people saving a sale at the same moment would be given the same number, so inserts take
// this lock first. It is released by itself when the transaction ends.
export async function lockNumbers(db) {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('sales.transno'))`);
}

export async function insert(db, { transNo, salesDate, custNo, empNo }) {
  await db.query(
    `INSERT INTO sales (transno, salesdate, custno, empno) VALUES ($1, $2, $3, $4)`,
    [transNo, salesDate, custNo, empNo],
  );
  return findByTransNo(transNo, db);
}

// The customer drop-down: customers that are not deleted, by name.
export async function customerOptions(db = pool) {
  const { rows } = await db.query(
    `SELECT custno, custname, payterm FROM customer WHERE deleted_at IS NULL ORDER BY custname, custno`,
  );
  return rows.map((r) => ({ custNo: r.custno, custName: (r.custname ?? '').trim(), payTerm: r.payterm }));
}

// One customer that may take a new sale: it must exist and not be deleted.
export async function findCustomer(db, custNo) {
  const { rows } = await db.query(
    `SELECT custno, custname, (deleted_at IS NOT NULL) AS deleted FROM customer WHERE custno = $1`,
    [custNo],
  );
  return rows[0] ? { custNo: rows[0].custno, custName: (rows[0].custname ?? '').trim(), deleted: rows[0].deleted } : null;
}

// Employees who were working here ON a given day: hired on or before it, and not separated before it.
// Shown with the job they hold today so staff can recognise them. The same rule checks a saved sale.
const EMPLOYED_ON = `e.hiredate IS NOT NULL AND e.hiredate <= $1::date
                     AND (e.sepdate IS NULL OR e.sepdate >= $1::date)`;

export async function salespersonOptions(date, db = pool) {
  const { rows } = await db.query(
    `SELECT e.empno, e.lastname, e.firstname, cj.jobdesc
       FROM employee e
       LEFT JOIN LATERAL (
         SELECT j.jobdesc FROM jobhistory h JOIN job j ON j.jobcode = h.jobcode
          WHERE h.empno = e.empno AND h.effdate <= ${todaySql('$2')}
          ORDER BY h.effdate DESC, h.jobcode ASC LIMIT 1
       ) cj ON TRUE
      WHERE ${EMPLOYED_ON}
      ORDER BY e.lastname, e.firstname, e.empno`,
    [date, businessTimeZone()],
  );
  return rows.map((r) => ({
    empNo: r.empno,
    lastName: (r.lastname ?? '').trim(),
    firstName: (r.firstname ?? '').trim(),
    jobDesc: r.jobdesc ? r.jobdesc.trim() : null,
  }));
}

// One employee and whether they were working on `date`.
export async function findSalesperson(db, empNo, date) {
  const { rows } = await db.query(
    `SELECT e.empno, e.lastname, e.firstname, e.hiredate, e.sepdate, (${EMPLOYED_ON}) AS employed
       FROM employee e WHERE e.empno = $2`,
    [date, empNo],
  );
  if (!rows[0]) return null;
  return {
    empNo: rows[0].empno,
    name: `${(rows[0].firstname ?? '').trim()} ${(rows[0].lastname ?? '').trim()}`.trim(),
    employed: rows[0].employed === true,
  };
}
