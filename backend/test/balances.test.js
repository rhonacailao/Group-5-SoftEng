import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startApp, resetDb, loadBusinessTables, seedUser, client, db } from './helpers/setup.js';

// Karla's views (S4-DBA-01, S4-DBA-02) are loaded here, like payments.test.js does, so this file stands alone
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../supabase/migrations');
const loadBalanceViews = async () => {
  for (const f of ['20261210140000_sales_totals.sql', '20261210161200_payment_balances.sql']) {
    await db.exec(fs.readFileSync(path.join(migrations, f), 'utf8'));
  }
};

// S4-DEV-06: balance per transaction and per customer (read only, any Sales right opens it).
let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });

// Fixtures on top of Karla's sample data (124 sales, 50ish customers):
//   ZZ0001 costs 10.00 from 2019-01-01. Customer C9001 "Zed Co" and C9002 "Yan Co" (no sales at all).
//   TR900001 (2019-06-01, C9001): 10 x ZZ0001 = 100.00, paid 40.00 + 10.00  -> Partial, balance 50.00
//   TR900002 (2019-06-02, C9001):  3 x ZZ0001 =  30.00, paid 30.00          -> Paid,    balance 0.00
//   TR900003 (2019-06-03, C9001): no lines                                  -> No charge
//   TR900004 (2019-06-04, C9001):  2 x ZZ0001 =  20.00, nothing paid        -> Unpaid
//   TR900005 (2019-06-05, C9001):  1 x ZZ0001 =  10.00, paid 15.00          -> Overpaid, balance -5.00
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables();
  await loadBalanceViews();
  await db.query(`INSERT INTO product VALUES ('ZZ0001','Test Gadget','pc')`);
  await db.query(`INSERT INTO pricehist VALUES ('2019-01-01','ZZ0001',10)`);
  await db.query(`INSERT INTO customer VALUES ('C9001','Zed Co','Somewhere','COD'),('C9002','Yan Co','Elsewhere','30D')`);
  const emp = (await db.query('SELECT empno FROM employee ORDER BY empno LIMIT 1')).rows[0].empno;
  await db.query(`INSERT INTO sales VALUES ('TR900001','2019-06-01','C9001',$1),('TR900002','2019-06-02','C9001',$1),
    ('TR900003','2019-06-03','C9001',$1),('TR900004','2019-06-04','C9001',$1),('TR900005','2019-06-05','C9001',$1)`, [emp]);
  await db.query(`INSERT INTO salesdetail VALUES ('TR900001','ZZ0001',10),('TR900002','ZZ0001',3),('TR900004','ZZ0001',2),('TR900005','ZZ0001',1)`);
  await db.query(`INSERT INTO payment VALUES ('OR900001','2019-06-10',40,'TR900001'),('OR900002','2019-06-11',10,'TR900001'),
    ('OR900003','2019-06-12',30,'TR900002'),('OR900004','2019-06-13',15,'TR900005')`);
});

const as = async (email) => { const c = client(ctx.base); const r = await c.login(email); assert.equal(r.status, 200, JSON.stringify(r.body)); return c; };
const give = async (id, ...codes) => {
  for (const code of new Set(codes)) {
    await db.query(`INSERT INTO user_permission (user_id, right_id, stamp) SELECT $1, right_id, 'test' FROM rights WHERE right_code=$2`, [id, code]);
  }
};
const userWith = async (email, role, ...codes) => { const id = await seedUser({ email, role }); await give(id, ...codes); return as(email); };
const sup = () => userWith('sup@x.co', 'superadmin');
const SALES_RIGHTS = ['SALE_ADD', 'SALE_EDIT', 'SALE_DELETE', 'SALE_DETAIL_VIEW', 'SALE_DETAIL_ADD', 'SALE_DETAIL_EDIT', 'SALE_DETAIL_DELETE'];
const PATHS = ['/api/balances/transactions', '/api/balances/customers', '/api/balances/customers/C9001'];
const mine = (r) => r.body.transactions.filter((t) => t.customer?.custNo === 'C9001');
const byNo = (r, n) => r.body.transactions.find((t) => t.transNo === n);

describe('S4-DEV-06 access', () => {
  test('not logged in -> 401 on every balance route', async () => {
    const c = client(ctx.base);
    for (const p of PATHS) assert.equal((await c.get(p)).status, 401, p);
  });

  test('every right in the catalogue, one at a time: only the 7 Sales rights open the balances', async () => {
    const rights = (await db.query('SELECT right_code FROM rights ORDER BY right_code')).rows.map((r) => r.right_code);
    const wrong = [];
    for (const code of rights) {
      const c = await userWith(`${code.toLowerCase()}@x.co`, 'user', code);
      for (const p of PATHS) {
        const status = (await c.get(p)).status;
        if (status !== (SALES_RIGHTS.includes(code) ? 200 : 403)) wrong.push(`${code} on ${p}: ${status}`);
      }
    }
    assert.deepEqual(wrong, []);
  });

  test('an admin without a Sales right is refused, with one it is allowed; superadmin always', async () => {
    assert.equal((await (await userWith('a0@x.co', 'admin')).get(PATHS[0])).status, 403);
    assert.equal((await (await userWith('a1@x.co', 'admin', 'SALE_DETAIL_VIEW')).get(PATHS[0])).status, 200);
    const s = await sup();
    for (const p of PATHS) assert.equal((await s.get(p)).status, 200, p);
  });

  test('taking the right away stops it at once', async () => {
    const id = await seedUser({ email: 'g@x.co', role: 'user' });
    await give(id, 'SALE_EDIT');
    const c = await as('g@x.co');
    assert.equal((await c.get(PATHS[1])).status, 200);
    await db.query('DELETE FROM user_permission WHERE user_id = $1', [id]);
    assert.equal((await c.get(PATHS[1])).status, 403);
  });
});

describe('S4-DEV-06 balance per transaction', () => {
  test('shows total, paid, balance, count of payments and a one-word status for each sale', async () => {
    const r = await (await sup()).get('/api/balances/transactions?custNo=C9001');
    assert.equal(r.status, 200);
    const t = (n) => byNo(r, n);
    assert.deepEqual([t('TR900001').salesTotal, t('TR900001').amountPaid, t('TR900001').balanceDue, t('TR900001').paymentCount, t('TR900001').status], [100, 50, 50, 2, 'Partial']);
    assert.deepEqual([t('TR900002').balanceDue, t('TR900002').status], [0, 'Paid']);
    assert.deepEqual([t('TR900003').salesTotal, t('TR900003').balanceDue, t('TR900003').status], [0, 0, 'No charge']);
    assert.deepEqual([t('TR900004').amountPaid, t('TR900004').balanceDue, t('TR900004').status], [0, 20, 'Unpaid']);
    assert.deepEqual([t('TR900005').balanceDue, t('TR900005').status], [-5, 'Overpaid']);
    assert.equal(t('TR900001').salesDate, '2019-06-01');
    assert.deepEqual(t('TR900001').customer, { custNo: 'C9001', custName: 'Zed Co' });
    assert.deepEqual(r.body.transactions.map((x) => x.transNo), ['TR900005', 'TR900004', 'TR900003', 'TR900002', 'TR900001']); // newest first
  });

  test('the totals row adds up everything that matches the filter, not only the page', async () => {
    const s = await sup();
    const r = await s.get('/api/balances/transactions?custNo=C9001&pageSize=2');
    assert.equal(r.body.transactions.length, 2);
    assert.equal(r.body.total, 5);
    assert.deepEqual(r.body.totals, { salesTotal: 160, amountPaid: 95, balanceDue: 65 });
    const all = await s.get('/api/balances/transactions?pageSize=100');
    const check = (await db.query(`SELECT sum(sales_total) t, sum(amount_paid) p, sum(balance_due) b, count(*)::int n FROM sales_payment_balances`)).rows[0];
    assert.equal(all.body.total, check.n);
    assert.equal(all.body.totals.salesTotal, Number(check.t));
    assert.equal(all.body.totals.balanceDue, Number(check.b));
  });

  test('every status filter returns exactly its sales; "open" is unpaid + partial; bad value is 400', async () => {
    const s = await sup();
    const ids = async (status) => (await s.get(`/api/balances/transactions?custNo=C9001&status=${status}`)).body.transactions.map((x) => x.transNo).sort();
    assert.deepEqual(await ids('unpaid'), ['TR900004']);
    assert.deepEqual(await ids('partial'), ['TR900001']);
    assert.deepEqual(await ids('paid'), ['TR900002']);
    assert.deepEqual(await ids('overpaid'), ['TR900005']);
    assert.deepEqual(await ids('nocharge'), ['TR900003']);
    assert.deepEqual(await ids('open'), ['TR900001', 'TR900004']);
    assert.deepEqual(await ids('PAID'), ['TR900002']); // case is forgiven
    const bad = await s.get('/api/balances/transactions?status=late');
    assert.equal(bad.status, 400);
    assert.ok(bad.body.errors.status);
  });

  test('search finds by transaction number, date, customer number and customer name; wildcards are plain text', async () => {
    const s = await sup();
    const find = async (q) => (await s.get(`/api/balances/transactions?search=${encodeURIComponent(q)}`)).body;
    assert.deepEqual((await find('TR900003')).transactions.map((x) => x.transNo), ['TR900003']);
    assert.equal((await find('2019-06-04')).transactions[0].transNo, 'TR900004');
    assert.equal((await find('c9001')).total, 5);
    assert.equal((await find('zed')).total, 5);
    assert.equal((await find('%')).total, 0);
    assert.equal((await find('_')).total, 0);
  });

  test('paging: 20 per page by default, pageSize up to 100, a page past the end is empty', async () => {
    const s = await sup();
    const first = (await s.get('/api/balances/transactions')).body;
    assert.equal(first.pageSize, 20);
    assert.equal(first.transactions.length, 20);
    assert.equal(first.total, 129); // 124 sample sales + 5
    const last = (await s.get('/api/balances/transactions?page=7')).body;
    assert.equal(last.transactions.length, 9);
    assert.equal((await s.get('/api/balances/transactions?page=99')).body.transactions.length, 0);
    assert.equal((await s.get('/api/balances/transactions?pageSize=500')).body.pageSize, 100);
  });

  test('bad customer number is 400; wrong-shaped input never reaches the database as SQL', async () => {
    const s = await sup();
    for (const q of ['custNo=9001', "custNo=C9001' OR '1'='1", 'custNo=C90011']) {
      assert.equal((await s.get(`/api/balances/transactions?${q}`)).status, 400, q);
    }
    assert.equal((await s.get(`/api/balances/transactions?search=${encodeURIComponent("'; DROP TABLE sales;--")}`)).status, 200);
    assert.equal((await db.query('SELECT count(*)::int n FROM sales')).rows[0].n, 129);
  });

  test('agrees with the payments screen of each sale (same total, paid and balance)', async () => {
    const s = await sup();
    const list = (await s.get('/api/balances/transactions?custNo=C9001')).body.transactions;
    for (const t of list) {
      const p = (await s.get(`/api/sales/${t.transNo}/payments`)).body.summary;
      assert.deepEqual([t.salesTotal, t.amountPaid, t.balanceDue, t.paymentCount], [p.total, p.amountPaid, p.balanceDue, p.paymentCount], t.transNo);
    }
  });

  test('a new payment lowers the balance at once; a new line raises it; the price is the one on the SALES date', async () => {
    const s = await sup();
    await db.query(`INSERT INTO payment VALUES ('OR900009','2019-06-20',50,'TR900001')`);
    assert.equal(byNo(await s.get('/api/balances/transactions?custNo=C9001'), 'TR900001').balanceDue, 0);
    await db.query(`INSERT INTO pricehist VALUES ('2019-06-03','ZZ0001',99)`); // later price: TR900001 (06-01) must not change
    await db.query(`INSERT INTO salesdetail VALUES ('TR900003','ZZ0001',1)`);   // TR900003 (06-03) now prices at 99
    const r = await s.get('/api/balances/transactions?custNo=C9001');
    assert.equal(byNo(r, 'TR900001').salesTotal, 100);
    assert.equal(byNo(r, 'TR900003').salesTotal, 99);
    assert.equal(byNo(r, 'TR900003').status, 'Unpaid');
  });
});

describe('S4-DEV-06 balance per customer', () => {
  test('adds up each customer; a customer with no sale appears with zeros', async () => {
    const r = await (await sup()).get('/api/balances/customers?search=Co&pageSize=100');
    const zed = r.body.customers.find((c) => c.custNo === 'C9001');
    assert.deepEqual(zed, { custNo: 'C9001', custName: 'Zed Co', transactionCount: 5, salesTotal: 160, amountPaid: 95, balanceDue: 65 });
    const yan = r.body.customers.find((c) => c.custNo === 'C9002');
    assert.deepEqual(yan, { custNo: 'C9002', custName: 'Yan Co', transactionCount: 0, salesTotal: 0, amountPaid: 0, balanceDue: 0 });
  });

  test('is ordered biggest balance first and its totals equal the per-transaction totals', async () => {
    const s = await sup();
    const r = (await s.get('/api/balances/customers?pageSize=100')).body;
    const balances = r.customers.map((c) => c.balanceDue);
    assert.deepEqual(balances, [...balances].sort((a, b) => b - a));
    const t = (await s.get('/api/balances/transactions')).body.totals;
    assert.equal(r.totals.salesTotal, t.salesTotal);
    assert.equal(r.totals.amountPaid, t.amountPaid);
    assert.equal(r.totals.balanceDue, t.balanceDue);
  });

  test('filters: owing, settled, nosales; bad value is 400', async () => {
    const s = await sup();
    const get = async (f) => (await s.get(`/api/balances/customers?filter=${f}&pageSize=100`)).body.customers;
    assert.ok((await get('owing')).every((c) => c.balanceDue > 0));
    assert.ok((await get('owing')).some((c) => c.custNo === 'C9001'));
    assert.ok((await get('settled')).every((c) => c.transactionCount > 0 && c.balanceDue <= 0));
    const none = await get('nosales');
    assert.ok(none.every((c) => c.transactionCount === 0) && none.some((c) => c.custNo === 'C9002'));
    assert.equal((await s.get('/api/balances/customers?filter=x')).status, 400);
  });

  test('one customer: totals and all of their sales with balances; unknown or malformed number is 404', async () => {
    const s = await sup();
    const r = await s.get('/api/balances/customers/c9001'); // case is forgiven
    assert.equal(r.status, 200);
    assert.equal(r.body.customer.balanceDue, 65);
    assert.equal(r.body.total, 5);
    assert.equal(r.body.transactions.length, 5);
    assert.equal((await s.get('/api/balances/customers/C9002')).body.transactions.length, 0);
    assert.equal((await s.get('/api/balances/customers/C0000')).status, 404);
    assert.equal((await s.get('/api/balances/customers/abc')).status, 404);
    assert.equal((await s.get("/api/balances/customers/C9001'--")).status, 404);
  });
});

describe('S4-DEV-06 read only', () => {
  test('no route writes anything', async () => {
    const s = await sup();
    const before = (await db.query('SELECT (SELECT count(*) FROM payment)::int p, (SELECT count(*) FROM sales)::int s')).rows[0];
    for (const p of PATHS) {
      assert.equal((await s.post(p, {})).status, 404, `POST ${p}`);
      assert.equal((await s.delete(p)).status, 404, `DELETE ${p}`);
    }
    assert.deepEqual((await db.query('SELECT (SELECT count(*) FROM payment)::int p, (SELECT count(*) FROM sales)::int s')).rows[0], before);
  });
});
