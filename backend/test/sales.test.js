import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables(); // Karla's real tables and sample rows: 124 sales, TR000001 ... TR000124
});

const anon = () => client(ctx.base);
const as = async (email) => { const c = anon(); const r = await c.login(email); assert.equal(r.status, 200, JSON.stringify(r.body)); return c; };
const give = async (id, ...codes) => {
  for (const code of codes) {
    await db.query(`INSERT INTO user_permission (user_id, right_id, stamp) SELECT $1, right_id, 'test' FROM rights WHERE right_code=$2`, [id, code]);
  }
};
const userWith = async (email, ...codes) => {
  const id = await seedUser({ email, role: 'user' });
  await give(id, ...codes);
  return { id, c: await as(email) };
};
const viewer = () => userWith('v@x.co', 'SALE_DETAIL_VIEW').then((x) => x.c);
const seller = () => userWith('s@x.co', 'SALE_ADD').then((x) => x.c);
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const num = async (sql, params = []) => Number((await rowsOf(sql, params))[0].n);
const TODAY = `(now() AT TIME ZONE 'Asia/Manila')::date`;
const SALES_RIGHTS = ['SALE_ADD', 'SALE_EDIT', 'SALE_DELETE', 'SALE_DETAIL_VIEW', 'SALE_DETAIL_ADD', 'SALE_DETAIL_EDIT', 'SALE_DETAIL_DELETE'];
const ids = (r) => r.body.sales.map((s) => s.transNo);

describe('S4-DEV-01 access', () => {
  test('every route needs a login', async () => {
    const a = anon();
    for (const path of ['/api/sales', '/api/sales/next-number', '/api/sales/customers', '/api/sales/salespeople']) {
      assert.equal((await a.get(path)).status, 401, path);
    }
    assert.equal((await a.post('/api/sales', {})).status, 401);
  });

  test('a user with no Sales right is refused everywhere', async () => {
    const { c } = await userWith('none@x.co', 'PRODUCT_ADD', 'CUSTOMER_ADD', 'EMPLOYEE_ADD');
    for (const path of ['/api/sales', '/api/sales/next-number', '/api/sales/customers', '/api/sales/salespeople']) {
      assert.equal((await c.get(path)).status, 403, path);
    }
    assert.equal((await c.post('/api/sales', {})).status, 403);
  });

  test('every one of the 7 Sales rights opens the list', async () => {
    for (const [i, code] of SALES_RIGHTS.entries()) {
      const { c } = await userWith(`u${i}@x.co`, code);
      assert.equal((await c.get('/api/sales')).status, 200, code);
    }
  });

  test('only the Add right opens the New Sale form routes (the other six do not)', async () => {
    for (const [i, code] of SALES_RIGHTS.filter((x) => x !== 'SALE_ADD').entries()) {
      const { c } = await userWith(`o${i}@x.co`, code);
      for (const path of ['/api/sales/next-number', '/api/sales/customers', '/api/sales/salespeople']) {
        assert.equal((await c.get(path)).status, 403, `${code} ${path}`);
      }
      assert.equal((await c.post('/api/sales', {})).status, 403, code);
    }
    const c = await seller();
    for (const path of ['/api/sales/next-number', '/api/sales/customers', '/api/sales/salespeople']) {
      assert.equal((await c.get(path)).status, 200, path);
    }
  });

  test('superadmin may do everything without any right; an admin with no right is refused', async () => {
    await seedUser({ email: 'sa@x.co', role: 'superadmin' });
    const sa = await as('sa@x.co');
    assert.equal((await sa.get('/api/sales')).status, 200);
    assert.equal((await sa.get('/api/sales/next-number')).status, 200);
    await seedUser({ email: 'ad@x.co', role: 'admin' });
    const ad = await as('ad@x.co');
    assert.equal((await ad.get('/api/sales')).status, 403);
    assert.equal((await ad.get('/api/sales/customers')).status, 403);
  });
});

describe('S4-DEV-01 list', () => {
  test('lists every sale, newest first (date, then number)', async () => {
    const c = await viewer();
    const r = await c.get('/api/sales?pageSize=100');
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 124);
    assert.equal(r.body.sales.length, 100);
    const expected = (await rowsOf(`SELECT transno FROM sales ORDER BY salesdate DESC, transno DESC LIMIT 100`)).map((x) => x.transno);
    assert.deepEqual(ids(r), expected);
  });

  test('a row has the fields the screen shows', async () => {
    const c = await viewer();
    const s = (await c.get('/api/sales?search=TR000001')).body.sales[0];
    assert.equal(s.transNo, 'TR000001');
    assert.equal(s.code, 'TR000001');
    assert.equal(s.salesDate, '2010-06-27');
    assert.deepEqual(s.customer, { custNo: 'C0001', custName: 'Globus Medical, Inc' });
    assert.deepEqual(s.salesperson, { empNo: '00005', lastName: 'King', firstName: 'Don' });
    assert.equal(s.lineCount, 4);
    assert.equal(s.total, 3284.7); // matches payment OR000001 of 3284.70
    assert.equal(s.unpricedLines, 0);
  });

  test('the total uses the price in force on the sales date, and every sample total is exact', async () => {
    const c = await viewer();
    const expected = new Map((await rowsOf(
      `SELECT s.transno,
              COALESCE((SELECT round(sum(d.quantity * (SELECT p.unitprice FROM pricehist p
                          WHERE p.prodcode = d.prodcode AND p.effdate <= s.salesdate
                          ORDER BY p.effdate DESC LIMIT 1)), 2) FROM salesdetail d WHERE d.transno = s.transno), 0) AS total
         FROM sales s`)).map((r) => [r.transno, Number(r.total)]));
    const a = (await c.get('/api/sales?pageSize=100&page=1')).body.sales;
    const b = (await c.get('/api/sales?pageSize=100&page=2')).body.sales;
    assert.equal(a.length + b.length, 124);
    for (const s of [...a, ...b]) assert.equal(s.total, expected.get(s.transNo), s.transNo);
    assert.equal((await c.get('/api/sales?search=TR000002')).body.sales[0].total, 1581.72);
  });

  test('a price that starts AFTER the sales date is ignored', async () => {
    const c = await viewer();
    await db.query(`INSERT INTO pricehist (effdate, prodcode, unitprice) VALUES ('2011-01-01', 'AK0002', 99999)`);
    assert.equal((await c.get('/api/sales?search=TR000001')).body.sales[0].total, 3284.7);
  });

  test('a newer price that is already in force on the sales date wins over an older one', async () => {
    const c = await viewer();
    const before = (await c.get('/api/sales?search=TR000001')).body.sales[0].total;
    const old = (await rowsOf(`SELECT unitprice FROM pricehist WHERE prodcode='AK0002' AND effdate <= '2010-06-27' ORDER BY effdate DESC LIMIT 1`))[0];
    await db.query(`INSERT INTO pricehist (effdate, prodcode, unitprice) VALUES ('2010-06-26', 'AK0002', $1)`, [Number(old.unitprice) + 1]);
    const after = (await c.get('/api/sales?search=TR000001')).body.sales[0].total;
    assert.equal(after, Math.round((before + 10) * 100) / 100); // quantity 10 x 1.00 more
  });

  test('a sale with no lines shows 0 lines and a total of 0', async () => {
    await db.query(`INSERT INTO sales VALUES ('TR000125', '2020-11-01', 'C0001', '00005')`);
    const c = await viewer();
    const s = (await c.get('/api/sales?search=TR000125')).body.sales[0];
    assert.equal(s.lineCount, 0);
    assert.equal(s.total, 0);
    assert.equal(s.unpricedLines, 0);
  });

  test('a line with no price on the sales date is counted as unpriced, not hidden', async () => {
    await db.query(`INSERT INTO product (prodcode, description, unit) VALUES ('ZZ0001', 'No price yet', 'pc')`);
    await db.query(`INSERT INTO salesdetail VALUES ('TR000001', 'ZZ0001', 5)`);
    const c = await viewer();
    const s = (await c.get('/api/sales?search=TR000001')).body.sales[0];
    assert.equal(s.lineCount, 5);
    assert.equal(s.unpricedLines, 1);
    assert.equal(s.total, 3284.7); // the unpriced line adds nothing
  });

  test('paging: pageSize and page slice the list, total stays the same', async () => {
    const c = await viewer();
    const all = ids(await c.get('/api/sales?pageSize=100'));
    const p1 = await c.get('/api/sales?pageSize=5&page=1');
    const p2 = await c.get('/api/sales?pageSize=5&page=2');
    assert.deepEqual(ids(p1), all.slice(0, 5));
    assert.deepEqual(ids(p2), all.slice(5, 10));
    assert.equal(p1.body.total, 124);
    assert.equal(p2.body.page, 2);
    assert.equal(p2.body.pageSize, 5);
  });

  test('a page past the end is empty but still reports the total', async () => {
    const c = await viewer();
    const r = await c.get('/api/sales?page=999');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.sales, []);
    assert.equal(r.body.total, 124);
  });

  test('pageSize is capped at 100; a bad page or pageSize falls back', async () => {
    const c = await viewer();
    assert.equal((await c.get('/api/sales?pageSize=5000')).body.pageSize, 100);
    assert.equal((await c.get('/api/sales?pageSize=abc&page=xyz')).body.pageSize, 20);
    assert.equal((await c.get('/api/sales?page=-4')).body.page, 1);
  });

  test('sales of a deleted customer, and of a separated employee, are still listed', async () => {
    await db.query(`UPDATE customer SET deleted_at = now() WHERE custno = 'C0001'`);
    const c = await viewer();
    const s = (await c.get('/api/sales?search=TR000001')).body.sales[0];
    assert.equal(s.customer.custName, 'Globus Medical, Inc');
    const t = (await c.get('/api/sales?search=TR000003')).body.sales[0]; // 00015 Zulueta, separated 2011-03-30
    assert.equal(t.salesperson.lastName, 'Zulueta');
  });
});

describe('S4-DEV-01 search', () => {
  test('matches the transaction number, any case, and part of it', async () => {
    const c = await viewer();
    assert.deepEqual(ids(await c.get('/api/sales?search=TR000124')), ['TR000124']);
    assert.deepEqual(ids(await c.get('/api/sales?search=tr000124')), ['TR000124']);
    assert.equal((await c.get('/api/sales?search=TR0000')).body.total, 99);
  });

  test('matches the sales date written YYYY-MM-DD, or a month', async () => {
    const c = await viewer();
    const day = await num(`SELECT count(*) n FROM sales WHERE salesdate = '2010-07-10'`);
    assert.ok(day > 1);
    assert.equal((await c.get('/api/sales?search=2010-07-10')).body.total, day);
    const month = await num(`SELECT count(*) n FROM sales WHERE to_char(salesdate,'YYYY-MM') = '2010-07'`);
    assert.equal((await c.get('/api/sales?search=2010-07&pageSize=100')).body.total, month);
  });

  test('matches the customer number or name, ignoring case', async () => {
    const c = await viewer();
    const c1 = await num(`SELECT count(*) n FROM sales WHERE custno = 'C0001'`);
    assert.equal((await c.get('/api/sales?search=c0001')).body.total, c1);
    assert.ok((await c.get('/api/sales?search=GLOBUS')).body.total >= c1);
    assert.ok((await c.get('/api/sales?search=globus&pageSize=100')).body.sales.every((s) => /globus/i.test(s.customer.custName)));
  });

  test('matches the salesperson number, or the name written either way round', async () => {
    const c = await viewer();
    const mine = await num(`SELECT count(*) n FROM sales WHERE empno = '00005'`);
    assert.equal(mine, 14);
    // "00005" is also part of transaction numbers such as TR000050, so it matches those too
    const byNumber = await num(`SELECT count(*) n FROM sales WHERE empno ILIKE '%00005%' OR transno ILIKE '%00005%'`);
    assert.ok(byNumber > mine);
    assert.equal((await c.get('/api/sales?search=00005&pageSize=100')).body.total, byNumber);
    for (const text of ['King', 'Don King', 'King Don', 'King, Don', 'don king']) {
      const r = await c.get(`/api/sales?search=${encodeURIComponent(text)}&pageSize=100`);
      assert.ok(r.body.sales.some((s) => s.salesperson.empNo === '00005'), text);
    }
    for (const text of ['Don King', 'King Don', 'King, Don']) {
      const r = await c.get(`/api/sales?search=${encodeURIComponent(text)}&pageSize=100`);
      assert.equal(r.body.total, mine, text);
      assert.ok(r.body.sales.every((s) => s.salesperson.empNo === '00005'), text);
    }
  });

  test('outer spaces are ignored; an empty search shows everything', async () => {
    const c = await viewer();
    assert.equal((await c.get('/api/sales?search=%20%20TR000124%20')).body.total, 1);
    assert.equal((await c.get('/api/sales?search=')).body.total, 124);
  });

  test('no match is an empty list, not an error', async () => {
    const c = await viewer();
    const r = await c.get('/api/sales?search=nothing-like-this');
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 0);
    assert.deepEqual(r.body.sales, []);
  });

  test('% and _ are plain characters', async () => {
    const c = await viewer();
    assert.equal((await c.get('/api/sales?search=%25')).body.total, 0);
    assert.equal((await c.get('/api/sales?search=_')).body.total, 0);
  });

  test('a quote or SQL text in the search is only text', async () => {
    const c = await viewer();
    const r = await c.get(`/api/sales?search=${encodeURIComponent("x'; DROP TABLE sales; --")}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 0);
    assert.equal(await num('SELECT count(*) n FROM sales'), 124);
  });

  test('a search sent twice is ignored instead of crashing', async () => {
    const c = await viewer();
    const r = await c.get('/api/sales?search=a&search=b');
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 124);
  });

  test('search and paging work together', async () => {
    const c = await viewer();
    const q = encodeURIComponent('King, Don'); // 14 sales
    const p1 = await c.get(`/api/sales?search=${q}&pageSize=10&page=1`);
    const p2 = await c.get(`/api/sales?search=${q}&pageSize=10&page=2`);
    assert.equal(p1.body.sales.length, 10);
    assert.equal(p2.body.sales.length, 4);
    assert.equal(p2.body.total, 14);
    assert.equal(new Set([...ids(p1), ...ids(p2)]).size, 14); // no row twice, none missing
  });
});

describe('S4-DEV-01 customer drop-down', () => {
  test('lists customers that are not deleted, by name', async () => {
    await db.query(`UPDATE customer SET deleted_at = now() WHERE custno = 'C0001'`);
    const c = await seller();
    const r = await c.get('/api/sales/customers');
    assert.equal(r.status, 200);
    assert.equal(r.body.customers.length, await num('SELECT count(*) n FROM customer WHERE deleted_at IS NULL'));
    assert.equal(r.body.customers.some((x) => x.custNo === 'C0001'), false);
    const expected = (await rowsOf(`SELECT custno FROM customer WHERE deleted_at IS NULL ORDER BY custname, custno`)).map((x) => x.custno);
    assert.deepEqual(r.body.customers.map((x) => x.custNo), expected);
    assert.deepEqual(Object.keys(r.body.customers[0]).sort(), ['custName', 'custNo', 'payTerm']);
  });

  test('a restored customer is back, a newly deleted one is gone', async () => {
    const c = await seller();
    const n0 = (await c.get('/api/sales/customers')).body.customers.length;
    await db.query(`UPDATE customer SET deleted_at = now() WHERE custno IN ('C0002','C0003')`);
    assert.equal((await c.get('/api/sales/customers')).body.customers.length, n0 - 2);
    await db.query(`UPDATE customer SET deleted_at = NULL WHERE custno = 'C0002'`);
    assert.equal((await c.get('/api/sales/customers')).body.customers.length, n0 - 1);
  });
});

describe('S4-DEV-01 salesperson drop-down', () => {
  test('default is the people working here today (separated ones are left out)', async () => {
    const c = await seller();
    const r = await c.get('/api/sales/salespeople');
    assert.equal(r.status, 200);
    const expected = await num(`SELECT count(*) n FROM employee WHERE hiredate <= ${TODAY} AND (sepdate IS NULL OR sepdate >= ${TODAY})`);
    assert.equal(r.body.salespeople.length, expected);
    assert.equal(r.body.salespeople.some((x) => x.empNo === '00015'), false); // separated 2011-03-30
    assert.deepEqual(Object.keys(r.body.salespeople[0]).sort(), ['empNo', 'firstName', 'jobDesc', 'lastName']);
  });

  test('ordered by last name, first name, number; shows the current job', async () => {
    const c = await seller();
    const list = (await c.get('/api/sales/salespeople')).body.salespeople;
    const expected = (await rowsOf(
      `SELECT empno FROM employee WHERE hiredate <= ${TODAY} AND (sepdate IS NULL OR sepdate >= ${TODAY}) ORDER BY lastname, firstname, empno`,
    )).map((x) => x.empno);
    assert.deepEqual(list.map((x) => x.empNo), expected);
    assert.equal(list.find((x) => x.empNo === '00001').jobDesc, 'Programmer 2');
  });

  test('for a past date it lists who was working then, including people separated since', async () => {
    const c = await seller();
    const r = await c.get('/api/sales/salespeople?date=2010-07-05');
    const expected = await num(`SELECT count(*) n FROM employee WHERE hiredate <= '2010-07-05' AND (sepdate IS NULL OR sepdate >= '2010-07-05')`);
    assert.equal(r.body.salespeople.length, expected);
    assert.equal(r.body.salespeople.some((x) => x.empNo === '00015'), true); // hired 2010-07-05, separated 2011
    assert.equal(r.body.salespeople.some((x) => x.empNo === '00063'), false); // hired later
  });

  test('the hire day and the separation day both count as working days', async () => {
    const c = await seller();
    const has = async (date, no) => (await c.get(`/api/sales/salespeople?date=${date}`)).body.salespeople.some((x) => x.empNo === no);
    assert.equal(await has('2010-07-05', '00015'), true); // hire date
    assert.equal(await has('2010-07-04', '00015'), false); // day before
    assert.equal(await has('2011-03-30', '00015'), true); // separation date
    assert.equal(await has('2011-03-31', '00015'), false); // day after
  });

  test('a bad or repeated date is a 400 on the date field', async () => {
    const c = await seller();
    for (const bad of ['2021-02-30', 'yesterday', '12/04/2010', '2010-7-5']) {
      const r = await c.get(`/api/sales/salespeople?date=${encodeURIComponent(bad)}`);
      assert.equal(r.status, 400, bad);
      assert.ok(r.body.errors.date);
    }
    assert.equal((await c.get('/api/sales/salespeople?date=2010-07-05&date=2010-07-06')).status, 400);
    assert.equal((await c.get('/api/sales/salespeople?date=')).status, 200); // empty = today
  });
});

describe('S4-DEV-01 stamp', () => {
  test('a normal user gets no stamp; an admin or superadmin sees who created the sale', async () => {
    await loadAuditTriggers();
    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sam', last: 'Admin' });
    const c = await seller();
    const made = await c.post('/api/sales', { salesDate: '2020-11-01', custNo: 'C0001', empNo: '00005' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal('stamp' in made.body.sale, false);
    assert.equal('stamp' in (await c.get('/api/sales?search=TR000125')).body.sales[0], false);
    const sa = await as('sa@x.co');
    const s = (await sa.get('/api/sales?search=TR000125')).body.sales[0];
    assert.equal(s.stamp.action, 'CREATED');
    assert.equal(s.stamp.user, 'Test User');
    assert.match(s.stamp.date, /^\d{4}-\d{2}-\d{2} \d{1,2}:\d{2} (AM|PM)$/);
    const old = (await sa.get('/api/sales?search=TR000001')).body.sales[0];
    assert.equal(old.stamp.user, 'system');
    assert.equal(old.stamp.date, null);
  });
});
