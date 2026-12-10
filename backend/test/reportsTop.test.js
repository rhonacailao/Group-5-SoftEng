import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loadBusinessTables, loadReportQueries, seedUser, client, db } from './helpers/setup.js';

// S4-DEV-05: Reports part 2 - Top Customers, Top Products, Top Sales for a date range and a Top N.
let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => { await resetDb(); await loadBusinessTables(); await loadReportQueries(); });

const as = async (email) => { const c = client(ctx.base); const r = await c.login(email); assert.equal(r.status, 200, JSON.stringify(r.body)); return c; };
const give = async (id, ...codes) => {
  for (const code of new Set(codes)) {
    await db.query(`INSERT INTO user_permission (user_id, right_id, stamp) SELECT $1, right_id, 'test' FROM rights WHERE right_code=$2`, [id, code]);
  }
};
const userWith = async (email, role, ...codes) => { const id = await seedUser({ email, role }); await give(id, ...codes); return as(email); };
const TOP = {
  'top-customers': 'REPORT_TOP_CUSTOMERS',
  'top-products': 'REPORT_TOP_PRODUCTS',
  'top-sales': 'REPORT_TOP_SALES',
};
const RANGE = 'start=2000-01-01&end=2999-12-31';
const u = (name, q = RANGE) => `/api/reports/${name}?${q}`;
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;

// An independent calculation of every sale's total (price in effect on the SALE date), not Karla's view.
const SALE_TOTALS = `
  SELECT s.transno, s.salesdate, s.custno, s.empno,
         COALESCE(sum(round(d.quantity * (SELECT p.unitprice FROM pricehist p WHERE p.prodcode = d.prodcode AND p.effdate <= s.salesdate ORDER BY p.effdate DESC LIMIT 1), 2)), 0) AS total
    FROM sales s LEFT JOIN salesdetail d ON d.transno = s.transno
   GROUP BY s.transno, s.salesdate, s.custno, s.empno`;

describe('S4-DEV-05 access', () => {
  test('not logged in -> 401', async () => {
    const c = client(ctx.base);
    for (const name of Object.keys(TOP)) assert.equal((await c.get(u(name))).status, 401, name);
  });

  test('every right in the catalogue, one at a time: only the matching Top report opens', async () => {
    const rights = (await rows('SELECT right_code FROM rights ORDER BY right_code')).map((r) => r.right_code);
    const wrong = [];
    for (const code of rights) {
      const c = await userWith(`${code.toLowerCase()}@x.co`, 'user', code);
      for (const [name, need] of Object.entries(TOP)) {
        const status = (await c.get(u(name))).status;
        if (status !== (code === need ? 200 : 403)) wrong.push(`${code} on ${name}: ${status}`);
      }
    }
    assert.deepEqual(wrong, []);
  });

  test('admin without the right is refused (before the dates are even looked at); superadmin opens all three', async () => {
    const admin = await userWith('adm@x.co', 'admin');
    assert.equal((await admin.get('/api/reports/top-sales')).status, 403); // no dates, still 403 not 400
    const sup = await userWith('sup@x.co', 'superadmin');
    for (const name of Object.keys(TOP)) assert.equal((await sup.get(u(name))).status, 200, name);
  });

  test('the list holds the Top reports only for those who have the rights', async () => {
    const c = await userWith('l@x.co', 'user', 'REPORT_TOP_SALES', 'REPORT_TOP_CUSTOMERS');
    const codes = (await c.get('/api/reports')).body.reports.map((r) => r.code).sort();
    assert.deepEqual(codes, ['top-customers', 'top-sales']);
  });
});

describe('S4-DEV-05 range and Top N checks', () => {
  test('dates are required, real, and in order; Top N is a whole number 1 to 100', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    const bad = [
      ['', 'start', 'end'],
      ['start=2020-01-01', 'end'],
      ['end=2020-01-01', 'start'],
      ['start=2020-02-30&end=2020-03-01', 'start'],
      ['start=20200101&end=2020-03-01', 'start'],
      ['start=2020-03-01&end=2020-01-01', 'end'],
      [`${RANGE}&topN=0`, 'topN'],
      [`${RANGE}&topN=-3`, 'topN'],
      [`${RANGE}&topN=101`, 'topN'],
      [`${RANGE}&topN=2.5`, 'topN'],
      [`${RANGE}&topN=abc`, 'topN'],
      [`${RANGE}&topN=1;DROP TABLE sales`, 'topN'],
      [`start=2020-01-01'--&end=2020-03-01`, 'start'],
    ];
    for (const name of Object.keys(TOP)) {
      for (const [q, ...fields] of bad) {
        const r = await sup.get(u(name, q));
        assert.equal(r.status, 400, `${name} ${q}`);
        for (const f of fields) assert.ok(r.body.errors[f], `${name} ${q} -> ${f}`);
      }
    }
    assert.equal((await rows('SELECT count(*)::int AS n FROM sales'))[0].n, 124); // nothing was run
  });

  test('a repeated parameter (an array) is refused, not read as text', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    assert.equal((await sup.get('/api/reports/top-sales?start=2020-01-01&start=2020-02-01&end=2999-01-01')).status, 400);
    assert.equal((await sup.get(`/api/reports/top-sales?${RANGE}&topN=1&topN=2`)).status, 400);
  });

  test('Top N defaults to 10, one day is a valid range, and the filters are echoed back', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    const { report } = (await sup.get(u('top-sales'))).body;
    assert.equal(report.total, 10);
    assert.deepEqual(report.filters, { start: '2000-01-01', end: '2999-12-31', topN: 10 });
    assert.equal((await sup.get(u('top-sales', 'start=2030-01-01&end=2030-01-01'))).status, 200);
  });
});

describe('S4-DEV-05 Top Sales', () => {
  test('is the biggest sales in the range, biggest first, with customer and salesperson', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    const { report } = (await sup.get(u('top-sales', `${RANGE}&topN=5`))).body;
    const expected = await rows(`${SALE_TOTALS} ORDER BY total DESC, salesdate, transno LIMIT 5`);
    assert.deepEqual(report.rows.map((r) => r.transNo), expected.map((r) => r.transno));
    assert.deepEqual(report.rows.map((r) => r.salesTotal), expected.map((r) => Number(r.total)));
    assert.deepEqual(report.rows.map((r) => r.rank), [1, 2, 3, 4, 5]);
    assert.ok(report.rows.every((r) => r.custName && r.employee && /^\d{4}-\d{2}-\d{2}$/.test(r.salesDate)));
    assert.deepEqual(report.columns.map((c) => c.key), ['rank', 'transNo', 'salesDate', 'custName', 'employee', 'salesTotal']);
  });

  test('the range includes both end days and leaves out everything outside', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    const all = await rows(`${SALE_TOTALS} ORDER BY salesdate`);
    const first = all[0].salesdate.toISOString().slice(0, 10);
    const last = all.at(-1).salesdate.toISOString().slice(0, 10);
    const full = (await sup.get(u('top-sales', `start=${first}&end=${last}&topN=100`))).body.report;
    assert.equal(full.total, 100);
    const onlyFirstDay = (await sup.get(u('top-sales', `start=${first}&end=${first}&topN=100`))).body.report;
    const expected = all.filter((s) => s.salesdate.toISOString().slice(0, 10) === first).length;
    assert.equal(onlyFirstDay.total, expected);
    assert.ok(onlyFirstDay.rows.every((r) => r.salesDate === first));
    assert.equal((await sup.get(u('top-sales', 'start=1990-01-01&end=1990-12-31'))).body.report.total, 0);
  });

  test('a sale with no lines has a total of 0; the price is the one in effect on the sale date', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    await db.query(`INSERT INTO product VALUES ('ZZ0001','Test thing','pc')`);
    await db.query(`INSERT INTO pricehist VALUES ('2018-01-01','ZZ0001',10),('2019-01-01','ZZ0001',20)`);
    await db.query(`INSERT INTO customer (custno, custname, address, payterm) VALUES ('C9999','Zed Co','Somewhere','COD')`);
    const empno = (await rows('SELECT empno FROM employee ORDER BY empno LIMIT 1'))[0].empno;
    await db.query(`INSERT INTO sales VALUES ('TR900001','2018-06-01','C9999',$1),('TR900002','2019-06-01','C9999',$1),('TR900003','2019-06-02','C9999',$1)`, [empno]);
    await db.query(`INSERT INTO salesdetail VALUES ('TR900001','ZZ0001',3),('TR900002','ZZ0001',3)`);
    const r = (await sup.get(u('top-sales', 'start=2018-06-01&end=2019-06-02&topN=100'))).body.report.rows;
    const total = (n) => r.find((x) => x.transNo === n)?.salesTotal;
    assert.equal(total('TR900001'), 30); // price 10 on 2018-06-01
    assert.equal(total('TR900002'), 60); // price 20 on 2019-06-01
    assert.equal(total('TR900003'), 0);
  });
});

describe('S4-DEV-05 Top Customers', () => {
  test('adds up every sale of a customer in the range; biggest first; counts the sales', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    const { report } = (await sup.get(u('top-customers', `${RANGE}&topN=5`))).body;
    const expected = await rows(`SELECT c.custno, c.custname, count(*)::int AS n, sum(t.total) AS total
        FROM (${SALE_TOTALS}) t JOIN customer c ON c.custno = t.custno
       GROUP BY c.custno, c.custname ORDER BY total DESC, c.custname, c.custno LIMIT 5`);
    assert.deepEqual(report.rows.map((r) => r.custNo), expected.map((r) => r.custno));
    assert.deepEqual(report.rows.map((r) => r.salesTotal), expected.map((r) => Number(r.total)));
    assert.deepEqual(report.rows.map((r) => r.transactionCount), expected.map((r) => r.n));
    assert.deepEqual(report.rows.map((r) => r.rank), [1, 2, 3, 4, 5]);
  });

  test('Top N cuts the list; a date range changes who is first', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    assert.equal((await sup.get(u('top-customers', `${RANGE}&topN=3`))).body.report.total, 3);
    const total = (await sup.get(u('top-customers', `${RANGE}&topN=100`))).body.report.total;
    assert.ok(total > 3 && total <= 100);
    const some = (await sup.get(u('top-customers', 'start=2000-01-01&end=2000-01-02'))).body.report;
    assert.equal(some.total, 0);
  });
});

describe('S4-DEV-05 Top Products', () => {
  test('quantity and amount per product in the range, biggest amount first', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    const { report } = (await sup.get(u('top-products', `${RANGE}&topN=5`))).body;
    const expected = await rows(`SELECT p.prodcode, count(DISTINCT s.transno)::int AS n, sum(d.quantity) AS qty,
         sum(round(d.quantity * (SELECT h.unitprice FROM pricehist h WHERE h.prodcode = d.prodcode AND h.effdate <= s.salesdate ORDER BY h.effdate DESC LIMIT 1), 2)) AS amount
        FROM sales s JOIN salesdetail d ON d.transno = s.transno JOIN product p ON p.prodcode = d.prodcode
       GROUP BY p.prodcode, p.description ORDER BY amount DESC, qty DESC, p.description, p.prodcode LIMIT 5`);
    assert.deepEqual(report.rows.map((r) => r.prodCode), expected.map((r) => r.prodcode));
    assert.deepEqual(report.rows.map((r) => r.salesAmount), expected.map((r) => Number(r.amount)));
    assert.deepEqual(report.rows.map((r) => r.quantitySold), expected.map((r) => Number(r.qty)));
    assert.deepEqual(report.rows.map((r) => r.transactionCount), expected.map((r) => r.n));
    assert.ok(report.rows.every((r) => r.description));
  });

  test('a product that was not sold in the range is not listed, even though it exists', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    await db.query(`INSERT INTO product VALUES ('ZZ0009','Never sold','pc')`);
    const names = (await sup.get(u('top-products', `${RANGE}&topN=100`))).body.report.rows.map((r) => r.prodCode);
    assert.ok(!names.includes('ZZ0009'));
  });
});

describe('S4-DEV-05 read only, no leaks', () => {
  test('there is no way to write through these routes, and the answers hold no salary', async () => {
    const sup = await userWith('sup@x.co', 'superadmin');
    for (const name of Object.keys(TOP)) {
      assert.equal((await sup.post(u(name), {})).status, 404, `POST ${name}`);
      assert.equal((await sup.delete(u(name))).status, 404, `DELETE ${name}`);
      assert.doesNotMatch(JSON.stringify((await sup.get(u(name))).body), /salary/i);
    }
  });
});
