import { pool } from '../config/db.js';

// S4-DEV-02: reads and writes Karla's salesDetail table (transno, prodcode, quantity).
// A line is identified by the sale number + the product code (that pair is the primary key), so
// one product can be on a sale only once. The table has no unit price and no soft-delete column:
//   - the unit price is NOT saved. It is looked up in pricehist ON THE SALES DATE every time: the
//     newest price whose effective date is on or before the sale's date. That is why a line shows
//     the same price tomorrow even if a newer price is added later.
//   - deleting a line really removes the row.
// Every value goes in through a $1, $2 ... placeholder, never glued into the SQL text.

const day = (value) => {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
};

// The price in force on the sale's date for one product (a LATERAL join, so `s.salesdate` and
// `<product>.prodcode` come from the query around it)
const PRICE_AS_OF = (productCode) => `
  LEFT JOIN LATERAL (
    SELECT h.unitprice, h.effdate FROM pricehist h
     WHERE h.prodcode = ${productCode} AND h.effdate <= s.salesdate
     ORDER BY h.effdate DESC LIMIT 1
  ) pr ON TRUE`;

function toLine(row) {
  const unitPrice = row.unitprice === null ? null : Number(row.unitprice);
  return {
    prodCode: row.prodcode,
    description: (row.description ?? '').trim(),
    unit: row.unit,
    quantity: Number(row.quantity),
    unitPrice, // null when the product has no price yet on the sales date
    priceDate: day(row.price_date), // the effective date of the price that was used
    lineTotal: row.line_total === null ? null : Number(row.line_total),
    productDeleted: row.deleted === true,
  };
}

const LINE_COLUMNS = `d.prodcode, p.description, p.unit, d.quantity, pr.unitprice, pr.effdate AS price_date,
       round(d.quantity * pr.unitprice, 2) AS line_total, (p.deleted_at IS NOT NULL) AS deleted`;

const LINE_FROM = `FROM salesdetail d
       JOIN sales s ON s.transno = d.transno
       JOIN product p ON p.prodcode = d.prodcode
       ${PRICE_AS_OF('d.prodcode')}`;

export async function listLines(db, transNo) {
  const { rows } = await db.query(
    `SELECT ${LINE_COLUMNS} ${LINE_FROM} WHERE d.transno = $1 ORDER BY d.prodcode`,
    [transNo],
  );
  return rows.map(toLine);
}

export async function findLine(db, transNo, prodCode) {
  const { rows } = await db.query(
    `SELECT ${LINE_COLUMNS} ${LINE_FROM} WHERE d.transno = $1 AND d.prodcode = $2`,
    [transNo, prodCode],
  );
  return rows[0] ? toLine(rows[0]) : null;
}

// The sale a line belongs to: its number, date and whether it is soft-deleted (S4-DEV-07), or
// null. lock = true keeps other writers waiting until this transaction ends, so two people
// changing the lines of one sale take turns.
export async function findSale(db, transNo, { lock = false } = {}) {
  const { rows } = await db.query(
    `SELECT transno, to_char(salesdate, 'YYYY-MM-DD') AS salesdate, deleted_at FROM sales WHERE transno = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [transNo],
  );
  return rows[0]
    ? { transNo: rows[0].transno, salesDate: rows[0].salesdate, deleted: rows[0].deleted_at !== null }
    : null;
}

// One product that may be put on a sale: it must exist and not be deleted.
export async function findProduct(db, prodCode) {
  const { rows } = await db.query(
    `SELECT prodcode, description, (deleted_at IS NOT NULL) AS deleted FROM product WHERE prodcode = $1`,
    [prodCode],
  );
  return rows[0]
    ? { prodCode: rows[0].prodcode, description: (rows[0].description ?? '').trim(), deleted: rows[0].deleted }
    : null;
}

// The unit price of a product on a date: { unitPrice, effectiveDate } or null when it had none yet.
export async function priceAsOf(db, prodCode, date) {
  const { rows } = await db.query(
    `SELECT unitprice, effdate FROM pricehist WHERE prodcode = $1 AND effdate <= $2::date ORDER BY effdate DESC LIMIT 1`,
    [prodCode, date],
  );
  return rows[0] ? { unitPrice: Number(rows[0].unitprice), effectiveDate: day(rows[0].effdate) } : null;
}

// The product drop-down for a sale: products that are not deleted, each with the price that would
// be used on this sale's date (null when it has none).
export async function productOptions(db, transNo) {
  const { rows } = await db.query(
    `SELECT p.prodcode, p.description, p.unit, pr.unitprice, pr.effdate AS price_date
       FROM sales s
       CROSS JOIN product p
       ${PRICE_AS_OF('p.prodcode')}
      WHERE s.transno = $1 AND p.deleted_at IS NULL
      ORDER BY p.description, p.prodcode`,
    [transNo],
  );
  return rows.map((r) => ({
    prodCode: r.prodcode,
    description: (r.description ?? '').trim(),
    unit: r.unit,
    unitPrice: r.unitprice === null ? null : Number(r.unitprice),
    priceDate: day(r.price_date),
  }));
}

// quantity is passed as TEXT ("2.50") so it reaches DECIMAL(10,2) exactly, with no floating point.
export async function insertLine(db, transNo, prodCode, quantity) {
  await db.query(`INSERT INTO salesdetail (transno, prodcode, quantity) VALUES ($1, $2, $3)`, [transNo, prodCode, quantity]);
}

export async function updateQuantity(db, transNo, prodCode, quantity) {
  await db.query(`UPDATE salesdetail SET quantity = $3 WHERE transno = $1 AND prodcode = $2`, [transNo, prodCode, quantity]);
}

export async function deleteLine(db, transNo, prodCode) {
  await db.query(`DELETE FROM salesdetail WHERE transno = $1 AND prodcode = $2`, [transNo, prodCode]);
}
