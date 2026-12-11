import { pool } from '../config/db.js';
import { businessTimeZone, todaySql } from '../config/business.js';

// S4-DEV-04: read-only queries for the printable reports (part 1). Nothing here writes, and no salary is
// selected anywhere in this file (the job history report lives in jobhistory.repository.js).
// "Today" is the company's date (config/business.js), like the product and employee screens.
// Every value goes in through a $1, $2 ... placeholder. Reports are capped so one print stays printable.
export const REPORT_LIMIT = 5000;

const day = (value) => {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
};
const trimmed = (v) => (v === null || v === undefined ? null : String(v).trim());

const STATUS_SQL = { active: 'p.deleted_at IS NULL', inactive: 'p.deleted_at IS NOT NULL', all: 'TRUE' };

// Product Master List: code, description, unit, status and the price in effect TODAY (the newest price
// that has started). A product with no price yet shows an empty price.
export async function productMasterList({ status }, db = pool) {
  const { rows } = await db.query(
    `SELECT p.prodcode, p.description, p.unit, p.deleted_at, to_char(cp.effdate, 'YYYY-MM-DD') AS eff, cp.unitprice
       FROM product p
       LEFT JOIN LATERAL (
         SELECT h.effdate, h.unitprice FROM pricehist h
          WHERE h.prodcode = p.prodcode AND h.effdate <= ${todaySql('$1')}
          ORDER BY h.effdate DESC LIMIT 1
       ) cp ON TRUE
      WHERE ${STATUS_SQL[status]}
      ORDER BY p.prodcode
      LIMIT $2`,
    [businessTimeZone(), REPORT_LIMIT + 1],
  );
  const truncated = rows.length > REPORT_LIMIT;
  return {
    truncated,
    items: rows.slice(0, REPORT_LIMIT).map((r) => ({
      prodCode: r.prodcode,
      description: trimmed(r.description) ?? '',
      unit: r.unit,
      status: r.deleted_at ? 'Inactive' : 'Active',
      unitPrice: r.eff === null ? null : Number(r.unitprice),
      priceEffectiveDate: r.eff,
    })),
  };
}

// Employees with the job they hold today (newest job history row that has started; ties: lowest job code).
// Same rules as the employee list: separated = sepdate today or earlier; a future sepdate is still Active.
// An employee whose hire date is still ahead is "Upcoming" (not working yet), so they are NOT in the active report.
// scope 'active' = working today; 'all' = everybody, with their status.
export async function employees({ scope }, db = pool) {
  const todaySqlText = todaySql('$1');
  const { rows } = await db.query(
    `SELECT * FROM (
       SELECT e.empno, e.lastname, e.firstname, e.gender, e.birthdate, e.hiredate, e.sepdate,
              CASE WHEN e.sepdate IS NOT NULL AND e.sepdate <= ${todaySqlText} THEN 'Separated'
                   WHEN e.hiredate > ${todaySqlText} THEN 'Upcoming'
                   ELSE 'Active' END AS status,
              cj.jobcode, cj.jobdesc, cj.deptcode, cj.deptname
         FROM employee e
         LEFT JOIN LATERAL (
           SELECT h.jobcode, j.jobdesc, h.deptcode, d.deptname
             FROM jobhistory h
             JOIN job j ON j.jobcode = h.jobcode
             LEFT JOIN department d ON d.deptcode = h.deptcode
            WHERE h.empno = e.empno AND h.effdate <= ${todaySqlText}
            ORDER BY h.effdate DESC, h.jobcode ASC LIMIT 1
         ) cj ON TRUE
     ) b
      WHERE ${scope === 'active' ? `b.status = 'Active'` : 'TRUE'}
      ORDER BY b.empno
      LIMIT $2`,
    [businessTimeZone(), REPORT_LIMIT + 1],
  );
  const truncated = rows.length > REPORT_LIMIT;
  return {
    truncated,
    items: rows.slice(0, REPORT_LIMIT).map((r) => ({
      empNo: r.empno,
      lastName: trimmed(r.lastname) ?? '',
      firstName: trimmed(r.firstname) ?? '',
      gender: r.gender,
      birthDate: day(r.birthdate),
      hireDate: day(r.hiredate),
      sepDate: day(r.sepdate),
      status: r.status,
      jobCode: r.jobcode ?? null,
      jobDesc: trimmed(r.jobdesc),
      deptCode: r.deptcode ?? null,
      deptName: trimmed(r.deptname),
    })),
  };
}

// S4-DEV-05: the "Top N" reports of a date range. The ranking itself is Karla's (S4-DBA-03):
// the report_top_customers / report_top_products / report_top_sales database functions, which add up
// each sale from its lines at the price in effect on the SALE date (views sales_totals, sales_line_amounts).
// Both dates are included. The service has already checked the dates and Top N; the functions check them again.
// The rank is the position in her order (money, then name, then code), so a tie never shares a rank.
const rank = (items) => items.map((item, i) => ({ rank: i + 1, ...item }));
const num = (v) => (v === null || v === undefined ? null : Number(v));

export async function topCustomers({ start, end, topN }, db = pool) {
  const { rows } = await db.query(
    `SELECT custno, custname, transaction_count, sales_total
       FROM public.report_top_customers($1::date, $2::date, $3::int)`,
    [start, end, topN],
  );
  return rank(rows.map((r) => ({
    custNo: r.custno,
    custName: trimmed(r.custname) ?? '',
    transactionCount: Number(r.transaction_count),
    salesTotal: num(r.sales_total),
  })));
}

export async function topProducts({ start, end, topN }, db = pool) {
  const { rows } = await db.query(
    `SELECT prodcode, description, transaction_count, quantity_sold, sales_amount
       FROM public.report_top_products($1::date, $2::date, $3::int)`,
    [start, end, topN],
  );
  return rank(rows.map((r) => ({
    prodCode: r.prodcode,
    description: trimmed(r.description) ?? '',
    transactionCount: Number(r.transaction_count),
    quantitySold: num(r.quantity_sold),
    salesAmount: num(r.sales_amount),
  })));
}

export async function topSales({ start, end, topN }, db = pool) {
  const { rows } = await db.query(
    `SELECT transno, to_char(salesdate, 'YYYY-MM-DD') AS salesdate, custno, custname, empno, employee_name, sales_total
       FROM public.report_top_sales($1::date, $2::date, $3::int)`,
    [start, end, topN],
  );
  return rank(rows.map((r) => ({
    transNo: r.transno,
    salesDate: r.salesdate,
    custNo: r.custno,
    custName: trimmed(r.custname),
    empNo: r.empno,
    employee: trimmed(r.employee_name),
    salesTotal: num(r.sales_total),
  })));
}
