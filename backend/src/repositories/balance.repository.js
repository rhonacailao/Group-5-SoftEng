import { pool } from '../config/db.js';

// S4-DEV-06: the balance views. The numbers come from Karla's two views (S4-DBA-02):
//   sales_payment_balances    one row per sale: sales_total, amount_paid, balance_due, payment_count
//   customer_payment_balances one row per customer (also those with no sale): the same, added up
// Both are built on sales_totals, so a sale is worth quantity x the price in force on its SALES date,
// and a payment counts against the sale named in payment.transno. Nothing here writes.
// Every value goes in through a $1, $2 ... placeholder, never glued into the SQL text.

const day = (value) => {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
};
const num = (v) => Number(v ?? 0);

// What a sale's money looks like, in one word. balance_due > 0 is still owed; < 0 is overpaid
// (lines were removed after payments were taken).
//   Paid       something was due and it is all paid
//   Partial    some paid, some still owed
//   Unpaid     nothing paid, something owed
//   Overpaid   paid more than the sale is now worth
//   No charge  worth 0 and nothing paid (no priced lines yet)
const STATUS_CASE = `CASE
    WHEN b.balance_due < 0 THEN 'Overpaid'
    WHEN b.balance_due > 0 AND b.amount_paid > 0 THEN 'Partial'
    WHEN b.balance_due > 0 THEN 'Unpaid'
    WHEN b.sales_total > 0 THEN 'Paid'
    ELSE 'No charge' END`;

export const SALE_STATUSES = ['unpaid', 'partial', 'paid', 'overpaid', 'nocharge', 'open'];
const STATUS_SQL = {
  unpaid: `b.balance_due > 0 AND b.amount_paid = 0`,
  partial: `b.balance_due > 0 AND b.amount_paid > 0`,
  paid: `b.balance_due = 0 AND b.sales_total > 0`,
  overpaid: `b.balance_due < 0`,
  nocharge: `b.balance_due = 0 AND b.sales_total = 0`,
  open: `b.balance_due > 0`, // anything still owed: unpaid + partial
};

function toTransaction(row) {
  return {
    transNo: row.transno,
    salesDate: day(row.salesdate),
    customer: row.custno ? { custNo: row.custno, custName: (row.custname ?? '').trim() } : null,
    salesTotal: num(row.sales_total),
    amountPaid: num(row.amount_paid),
    balanceDue: num(row.balance_due),
    paymentCount: Number(row.payment_count),
    status: row.status,
  };
}

// Balance per sale, newest sale first. Filters (all optional):
//   search  text in the transaction number, the date (YYYY-MM-DD), the customer number or name
//   status  one of SALE_STATUSES
//   custNo  one customer
// `totals` is added up over ALL sales that match, not only the page that is returned.
export async function transactions({ search, status, custNo, limit, offset }, db = pool) {
  const params = [];
  const add = (value) => { params.push(value); return `$${params.length}`; };
  const where = [];
  if (search) {
    const like = add(`%${search}%`);
    where.push(`(b.transno ILIKE ${like} OR to_char(b.salesdate, 'YYYY-MM-DD') ILIKE ${like}
                 OR b.custno ILIKE ${like} OR c.custname ILIKE ${like})`);
  }
  if (status) where.push(STATUS_SQL[status]);
  if (custNo) where.push(`b.custno = ${add(custNo)}`);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = `FROM public.sales_payment_balances b LEFT JOIN public.customer c ON c.custno = b.custno ${whereSql}`;

  const { rows: sums } = await db.query(
    `SELECT count(*)::int AS n, COALESCE(sum(b.sales_total), 0) AS sales_total,
            COALESCE(sum(b.amount_paid), 0) AS amount_paid, COALESCE(sum(b.balance_due), 0) AS balance_due ${from}`,
    params,
  );
  const total = sums[0].n;
  const totals = { salesTotal: num(sums[0].sales_total), amountPaid: num(sums[0].amount_paid), balanceDue: num(sums[0].balance_due) };
  if (total === 0 || offset >= total) return { items: [], total, totals };

  const limitSql = add(limit);
  const offsetSql = add(offset);
  const { rows } = await db.query(
    `SELECT b.transno, b.salesdate, b.custno, c.custname, b.sales_total, b.amount_paid, b.balance_due,
            b.payment_count, ${STATUS_CASE} AS status
       ${from}
      ORDER BY b.salesdate DESC, b.transno DESC
      LIMIT ${limitSql} OFFSET ${offsetSql}`,
    params,
  );
  return { items: rows.map(toTransaction), total, totals };
}

function toCustomer(row) {
  return {
    custNo: row.custno,
    custName: (row.custname ?? '').trim(),
    transactionCount: Number(row.transaction_count),
    salesTotal: num(row.sales_total),
    amountPaid: num(row.amount_paid),
    balanceDue: num(row.balance_due),
  };
}

export const CUSTOMER_FILTERS = ['owing', 'settled', 'nosales'];
const CUSTOMER_FILTER_SQL = {
  owing: 'v.balance_due > 0',
  settled: 'v.transaction_count > 0 AND v.balance_due <= 0',
  nosales: 'v.transaction_count = 0',
};

// Balance per customer, biggest balance first (then name, then number), including customers with no sale.
//   search  text in the customer number or name
//   filter  owing (balance above 0) | settled (has sales, nothing owed) | nosales
export async function customers({ search, filter, limit, offset }, db = pool) {
  const params = [];
  const add = (value) => { params.push(value); return `$${params.length}`; };
  const where = [];
  if (search) {
    const like = add(`%${search}%`);
    where.push(`(v.custno ILIKE ${like} OR v.custname ILIKE ${like})`);
  }
  if (filter) where.push(CUSTOMER_FILTER_SQL[filter]);
  const from = `FROM public.customer_payment_balances v ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;

  const { rows: sums } = await db.query(
    `SELECT count(*)::int AS n, COALESCE(sum(v.sales_total), 0) AS sales_total,
            COALESCE(sum(v.amount_paid), 0) AS amount_paid, COALESCE(sum(v.balance_due), 0) AS balance_due ${from}`,
    params,
  );
  const total = sums[0].n;
  const totals = { salesTotal: num(sums[0].sales_total), amountPaid: num(sums[0].amount_paid), balanceDue: num(sums[0].balance_due) };
  if (total === 0 || offset >= total) return { items: [], total, totals };

  const limitSql = add(limit);
  const offsetSql = add(offset);
  const { rows } = await db.query(
    `SELECT v.custno, v.custname, v.transaction_count, v.sales_total, v.amount_paid, v.balance_due ${from}
      ORDER BY v.balance_due DESC, v.custname, v.custno
      LIMIT ${limitSql} OFFSET ${offsetSql}`,
    params,
  );
  return { items: rows.map(toCustomer), total, totals };
}

export async function findCustomer(custNo, db = pool) {
  const { rows } = await db.query(
    `SELECT v.custno, v.custname, v.transaction_count, v.sales_total, v.amount_paid, v.balance_due
       FROM public.customer_payment_balances v WHERE v.custno = $1`,
    [custNo],
  );
  return rows[0] ? toCustomer(rows[0]) : null;
}
