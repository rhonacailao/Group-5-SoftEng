

// S4-DEV-03: reads and writes Karla's payment table (orno, paydate, amount, transno).
// One sale can have many payments (a deposit, then the rest). Every value goes in through a
// $1, $2 ... placeholder, never glued into the SQL text.

const day = (value) => {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
};

function toPayment(row) {
  return {
    orNo: row.orno,
    payDate: day(row.paydate),
    amount: Number(row.amount),
    transNo: row.transno,
  };
}

// The payments of one sale, oldest first
export async function listByTransNo(db, transNo) {
  const { rows } = await db.query(
    `SELECT orno, paydate, amount, transno FROM payment WHERE transno = $1 ORDER BY paydate, orno`,
    [transNo],
  );
  return rows.map(toPayment);
}

export async function findByOrNo(db, orNo) {
  const { rows } = await db.query(`SELECT orno, paydate, amount, transno FROM payment WHERE orno = $1`, [orNo]);
  return rows[0] ? toPayment(rows[0]) : null;
}

// Everything paid so far on one sale, in cents (a whole number, so adding never drifts)
export async function paidCents(db, transNo) {
  const { rows } = await db.query(
    `SELECT COALESCE(sum(round(amount * 100)), 0)::bigint AS cents FROM payment WHERE transno = $1`,
    [transNo],
  );
  return Number(rows[0].cents);
}

// Official receipt numbers are OR plus six digits (OR000001 ...). The next one is the highest plus 1.
// Call it inside a transaction that holds lockNumbers().
export async function nextNumber(db) {
  const { rows } = await db.query(
    `SELECT COALESCE(max(substr(orno, 3)::int), 0) + 1 AS next FROM payment WHERE orno ~ '^OR[0-9]{6}$'`,
  );
  return Number(rows[0].next);
}

// Two people recording a payment at the same moment would be given the same receipt number, so
// inserts take this lock first. It is released by itself when the transaction ends.
export async function lockNumbers(db) {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('payment.orno'))`);
}

// amount is passed as TEXT ("150.50") so it reaches DECIMAL(10,2) exactly, with no floating point.
export async function insert(db, { orNo, payDate, amount, transNo }) {
  await db.query(
    `INSERT INTO payment (orno, paydate, amount, transno) VALUES ($1, $2, $3, $4)`,
    [orNo, payDate, amount, transNo],
  );
  return findByOrNo(db, orNo);
}

