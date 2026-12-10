import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

// Karla's balance views (not part of the shared test setup): used here to cross-check the API
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../supabase/migrations');
const loadBalanceViews = async () => {
  for (const f of ['20261210140000_sales_totals.sql', '20261210161200_payment_balances.sql']) {
    await db.exec(fs.readFileSync(path.join(migrations, f), 'utf8'));
  }
};

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });

// Fixtures on top of Karla's sample data:
//   ZZ0001 costs 10.00 from 2019-01-01.
//   TR000125 (2019-06-01) has 10 x ZZ0001  -> total 100.00, nothing paid yet
//   TR000126 (2019-06-01) has no lines     -> total 0.00
//   TR000127 (2019-06-01) has 3 x ZZ0001   -> total 30.00, paid 0.30 on OR (set up per test)
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables();
  await loadBalanceViews();
  await db.query(`INSERT INTO product (prodcode, description, unit) VALUES ('ZZ0001', 'Test Gadget', 'pc')`);
  await db.query(`INSERT INTO pricehist VALUES ('2019-01-01', 'ZZ0001', 10)`);
  await db.query(`INSERT INTO sales VALUES ('TR000125','2019-06-01','C0001','00005'),
    ('TR000126','2019-06-01','C0001','00005'), ('TR000127','2019-06-01','C0001','00005')`);
  await db.query(`INSERT INTO salesdetail VALUES ('TR000125','ZZ0001', 10), ('TR000127','ZZ0001', 3)`);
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
  return as(email);
};
const cashier = () => userWith('cash@x.co', 'SALE_EDIT', 'SALE_DETAIL_VIEW');
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const num = async (sql, params = []) => Number((await rowsOf(sql, params))[0].n);
const paymentCount = (t) => num(`SELECT count(*) n FROM payment WHERE transno = $1`, [t]);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const pay = (c, t, body) => c.post(`/api/sales/${t}/payments`, body);

describe('S4-DEV-03 access', () => {
  test('both routes need a login', async () => {
    const a = anon();
    assert.equal((await a.get('/api/sales/TR000001/payments')).status, 401);
    assert.equal((await pay(a, 'TR000125', { payDate: '2020-01-01', amount: 1 })).status, 401);
  });

  test('a user with no rights is refused on both', async () => {
    const c = await userWith('n@x.co');
    assert.equal((await c.get('/api/sales/TR000001/payments')).status, 403);
    assert.equal((await pay(c, 'TR000125', { payDate: '2020-01-01', amount: 1 })).status, 403);
  });

  test('every one of the 4 Sale Detail rights lets a person SEE the payments', async () => {
    for (const [i, code] of ['SALE_DETAIL_VIEW', 'SALE_DETAIL_ADD', 'SALE_DETAIL_EDIT', 'SALE_DETAIL_DELETE'].entries()) {
      const c = await userWith(`v${i}@x.co`, code);
      assert.equal((await c.get('/api/sales/TR000001/payments')).status, 200, code);
    }
  });

  test('only SALE_EDIT lets a person RECORD one (no other Sales right does)', async () => {
    const others = ['SALE_ADD', 'SALE_DELETE', 'SALE_DETAIL_VIEW', 'SALE_DETAIL_ADD', 'SALE_DETAIL_EDIT', 'SALE_DETAIL_DELETE'];
    for (const [i, code] of others.entries()) {
      const c = await userWith(`o${i}@x.co`, code);
      assert.equal((await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 1 })).status, 403, code);
    }
    assert.equal(await paymentCount('TR000125'), 0);
    const c = await userWith('e@x.co', 'SALE_EDIT');
    assert.equal((await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 1 })).status, 201);
  });

  test('SALE_EDIT alone does not let a person see the payments of a sale', async () => {
    const c = await userWith('e@x.co', 'SALE_EDIT');
    assert.equal((await c.get('/api/sales/TR000125/payments')).status, 403);
  });

  test('superadmin may do both; an admin with no right may do neither', async () => {
    await seedUser({ email: 'sa@x.co', role: 'superadmin' });
    const sa = await as('sa@x.co');
    assert.equal((await sa.get('/api/sales/TR000125/payments')).status, 200);
    assert.equal((await pay(sa, 'TR000125', { payDate: '2019-07-01', amount: 5 })).status, 201);
    await seedUser({ email: 'ad@x.co', role: 'admin' });
    const ad = await as('ad@x.co');
    assert.equal((await ad.get('/api/sales/TR000125/payments')).status, 403);
    assert.equal((await pay(ad, 'TR000125', { payDate: '2019-07-01', amount: 5 })).status, 403);
  });
});

describe('S4-DEV-03 open the payments of a sale', () => {
  test('a fully paid sample sale: one payment, balance 0', async () => {
    const c = await cashier();
    const r = await c.get('/api/sales/TR000001/payments');
    assert.equal(r.status, 200);
    assert.equal(r.body.sale.transNo, 'TR000001');
    assert.deepEqual(r.body.payments, [{ orNo: 'OR000001', payDate: '2010-06-20', amount: 3284.7, transNo: 'TR000001' }]);
    assert.deepEqual(r.body.summary, { total: 3284.7, amountPaid: 3284.7, balanceDue: 0, paymentCount: 1 });
  });

  test('a sale with several payments: they add up, oldest first', async () => {
    const c = await cashier();
    const r = await c.get('/api/sales/TR000004/payments'); // paid in two parts in the sample data
    const expected = await rowsOf(`SELECT orno, paydate, amount FROM payment WHERE transno='TR000004' ORDER BY paydate, orno`);
    assert.ok(expected.length >= 2);
    assert.deepEqual(r.body.payments.map((p) => p.orNo), expected.map((e) => e.orno));
    const paid = Math.round(expected.reduce((t, e) => t + Number(e.amount) * 100, 0)) / 100;
    assert.equal(r.body.summary.amountPaid, paid);
    assert.equal(r.body.summary.balanceDue, Math.round((r.body.summary.total - paid) * 100) / 100);
    assert.equal(r.body.summary.paymentCount, expected.length);
  });

  test('every sample sale: paid and balance agree with the sales_payment_balances view', async () => {
    const c = await cashier();
    const view = await rowsOf(`SELECT transno, sales_total, amount_paid, balance_due, payment_count FROM sales_payment_balances WHERE transno IN ('TR000001','TR000004','TR000006','TR000011','TR000018','TR000050','TR000099','TR000124') ORDER BY transno`);
    assert.equal(view.length, 8);
    for (const v of view) {
      const s = (await c.get(`/api/sales/${v.transno}/payments`)).body.summary;
      assert.deepEqual(s, {
        total: Number(v.sales_total), amountPaid: Number(v.amount_paid),
        balanceDue: Number(v.balance_due), paymentCount: v.payment_count,
      }, v.transno);
    }
  });

  test('a sale with no payment: empty list, everything still due', async () => {
    const r = await (await cashier()).get('/api/sales/TR000125/payments');
    assert.deepEqual(r.body.payments, []);
    assert.deepEqual(r.body.summary, { total: 100, amountPaid: 0, balanceDue: 100, paymentCount: 0 });
  });

  test('unknown or badly written sale numbers are 404', async () => {
    const c = await cashier();
    for (const bad of ['TR999999', 'abc', 'TR1', 'TR0000001', '%20']) {
      assert.equal((await c.get(`/api/sales/${bad}/payments`)).status, 404, bad);
    }
  });

  test('a normal user gets no stamp; an admin sees who recorded the payment', async () => {
    await loadAuditTriggers();
    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sam', last: 'Admin' });
    const c = await cashier();
    await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 10 });
    assert.equal('stamp' in (await c.get('/api/sales/TR000125/payments')).body.payments[0], false);
    const sa = await as('sa@x.co');
    const rows = (await sa.get('/api/sales/TR000125/payments')).body.payments;
    assert.equal(rows[0].stamp.action, 'CREATED');
    assert.equal(rows[0].stamp.user, 'Test User');
    assert.equal((await sa.get('/api/sales/TR000001/payments')).body.payments[0].stamp.user, 'system');
  });
});

describe('S4-DEV-03 record a payment', () => {
  test('saves it, gives the next receipt number, and returns the new balance', async () => {
    const c = await cashier();
    const maxBefore = await num(`SELECT max(substr(orno,3)::int) n FROM payment`);
    const r = await pay(c, 'TR000125', { payDate: '2019-07-01', amount: '40.50' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(r.body.payment, { orNo: `OR${String(maxBefore + 1).padStart(6, '0')}`, payDate: '2019-07-01', amount: 40.5, transNo: 'TR000125' });
    assert.deepEqual(r.body.summary, { total: 100, amountPaid: 40.5, balanceDue: 59.5, paymentCount: 1 });
    assert.equal(r.body.sale.transNo, 'TR000125');
    const saved = (await rowsOf(`SELECT amount, to_char(paydate,'YYYY-MM-DD') d, transno FROM payment WHERE orno = $1`, [r.body.payment.orNo]))[0];
    assert.deepEqual([Number(saved.amount), saved.d, saved.transno], [40.5, '2019-07-01', 'TR000125']);
  });

  test('receipt numbers keep counting: a second payment is the next one', async () => {
    const c = await cashier();
    const a = await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 10 });
    const b = await pay(c, 'TR000125', { payDate: '2019-07-02', amount: 10 });
    assert.equal(Number(b.body.payment.orNo.slice(2)), Number(a.body.payment.orNo.slice(2)) + 1);
    assert.deepEqual(b.body.summary, { total: 100, amountPaid: 20, balanceDue: 80, paymentCount: 2 });
  });

  test('paying exactly the balance is allowed and leaves 0', async () => {
    const c = await cashier();
    await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 60 });
    const r = await pay(c, 'TR000125', { payDate: '2019-07-02', amount: 40 });
    assert.equal(r.status, 201);
    assert.equal(r.body.summary.balanceDue, 0);
  });

  test('more than the balance is refused, with the balance in the message; nothing is saved', async () => {
    const c = await cashier();
    await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 60 });
    const r = await pay(c, 'TR000125', { payDate: '2019-07-02', amount: '40.01' });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'OVERPAYMENT');
    assert.equal(r.body.errors.amount, 'Amount is more than the balance due of 40.00.');
    assert.equal(await paymentCount('TR000125'), 1);
  });

  test('a balance in thousands is written with a comma', async () => {
    await db.query(`INSERT INTO salesdetail VALUES ('TR000126','ZZ0001', 12345.5)`); // 123,455.00
    const r = await pay(await cashier(), 'TR000126', { payDate: '2019-07-01', amount: 999999 });
    assert.equal(r.body.errors.amount, 'Amount is more than the balance due of 123,455.00.');
  });

  test('a fully paid sale answers 409 NOTHING_DUE', async () => {
    const r = await pay(await cashier(), 'TR000001', { payDate: '2020-01-01', amount: 1 });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'NOTHING_DUE');
    assert.equal(r.body.errors.amount, 'This sale is already fully paid.');
    assert.equal(await paymentCount('TR000001'), 1);
  });

  test('a sale with no lines has nothing to pay', async () => {
    const r = await pay(await cashier(), 'TR000126', { payDate: '2019-07-01', amount: 1 });
    assert.equal(r.status, 409);
    assert.equal(r.body.errors.amount, 'This sale has no priced lines yet, so there is nothing to pay.');
  });

  test('cents add up exactly: 3 x 0.10 against a 0.30 balance, then a 4th is refused', async () => {
    await db.query(`UPDATE salesdetail SET quantity = 0.03 WHERE transno = 'TR000127'`); // 0.03 x 10 = 0.30
    const c = await cashier();
    for (let i = 0; i < 3; i++) assert.equal((await pay(c, 'TR000127', { payDate: '2019-07-01', amount: '0.10' })).status, 201, `payment ${i + 1}`);
    const r = await pay(c, 'TR000127', { payDate: '2019-07-01', amount: '0.01' });
    assert.equal(r.status, 409);
    assert.equal((await c.get('/api/sales/TR000127/payments')).body.summary.balanceDue, 0);
  });

  test('the date may be before the sales date (a deposit), today, or any past day', async () => {
    const c = await cashier();
    assert.equal((await pay(c, 'TR000125', { payDate: '2019-05-01', amount: 1 })).status, 201); // before 2019-06-01
    assert.equal((await pay(c, 'TR000125', { payDate: today(), amount: 1 })).status, 201);
    assert.equal((await pay(c, 'TR000125', { payDate: ' 2019-06-01 ', amount: 1 })).status, 201);
  });

  test('a future date is refused', async () => {
    const r = await pay(await cashier(), 'TR000125', { payDate: '2999-01-01', amount: 1 });
    assert.equal(r.status, 400);
    assert.equal(r.body.errors.payDate, 'Payment date cannot be in the future.');
  });

  test('bad dates are refused on the date field', async () => {
    const c = await cashier();
    for (const payDate of [undefined, null, '', '  ', 20190701, '2019-02-30', '2019-13-01', '07/01/2019', '2019-7-1', "2019-07-01'; DROP TABLE payment; --", ['2019-07-01'], {}]) {
      const r = await pay(c, 'TR000125', { payDate, amount: 1 });
      assert.equal(r.status, 400, JSON.stringify(payDate));
      assert.ok(r.body.errors.payDate, JSON.stringify(payDate));
    }
    assert.equal(await paymentCount('TR000125'), 0);
  });

  test('amounts: whole, decimal, text, a number, and the smallest cent', async () => {
    const c = await cashier();
    for (const amount of [1, '2', '2.5', 0.01, ' 7 ']) {
      assert.equal((await pay(c, 'TR000125', { payDate: '2019-07-01', amount })).status, 201, JSON.stringify(amount));
    }
  });

  test('bad amounts are refused on the amount field', async () => {
    const c = await cashier();
    const bad = [0, '0', '0.00', -1, '-5', '', '  ', null, undefined, 'abc', '1e3', 2.555, '1.234', '1,000', 100000000, [5], { a: 1 }, true, '.5', '5.', 'NaN', 'Infinity'];
    for (const amount of bad) {
      const r = await pay(c, 'TR000125', { payDate: '2019-07-01', amount });
      assert.equal(r.status, 400, `amount=${JSON.stringify(amount)}`);
      assert.ok(r.body.errors.amount, `amount=${JSON.stringify(amount)}`);
    }
    assert.equal(await paymentCount('TR000125'), 0);
  });

  test('every wrong field is reported at once', async () => {
    const r = await pay(await cashier(), 'TR000125', { payDate: 'x', amount: 'y' });
    assert.deepEqual(Object.keys(r.body.errors).sort(), ['amount', 'payDate']);
  });

  test('a body that is not an object is a 400', async () => {
    const c = await cashier();
    for (const body of [[], 'text', 5]) assert.equal((await pay(c, 'TR000125', body)).status, 400, JSON.stringify(body));
  });

  test('a sale number, receipt number or total in the body is ignored', async () => {
    const c = await cashier();
    const r = await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 5, transNo: 'TR000001', orNo: 'OR000001', total: 1 });
    assert.equal(r.status, 201);
    assert.equal(r.body.payment.transNo, 'TR000125');
    assert.notEqual(r.body.payment.orNo, 'OR000001');
    assert.equal(await paymentCount('TR000001'), 1);
  });

  test('unknown sale and badly written number are 404, and nothing is saved', async () => {
    const c = await cashier();
    const before = await num('SELECT count(*) n FROM payment');
    assert.equal((await pay(c, 'TR999999', { payDate: '2019-07-01', amount: 1 })).status, 404);
    assert.equal((await pay(c, 'bad', { payDate: '2019-07-01', amount: 1 })).status, 404);
    assert.equal(await num('SELECT count(*) n FROM payment'), before);
  });

  test('the sale number may be written in lower case', async () => {
    assert.equal((await pay(await cashier(), 'tr000125', { payDate: '2019-07-01', amount: 1 })).status, 201);
  });

  test('the balance follows the lines: after a line is added the sale can be paid more', async () => {
    const c = await cashier();
    await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 100 });
    assert.equal((await pay(c, 'TR000125', { payDate: '2019-07-02', amount: 1 })).status, 409);
    await db.query(`UPDATE salesdetail SET quantity = 11 WHERE transno = 'TR000125'`); // total 110
    const r = await pay(c, 'TR000125', { payDate: '2019-07-02', amount: 10 });
    assert.equal(r.status, 201);
    assert.equal(r.body.summary.balanceDue, 0);
  });

  test('a sale overpaid after its lines were cut shows a negative balance and takes no more', async () => {
    const c = await cashier();
    await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 100 });
    await db.query(`UPDATE salesdetail SET quantity = 5 WHERE transno = 'TR000125'`); // total 50, paid 100
    assert.equal((await c.get('/api/sales/TR000125/payments')).body.summary.balanceDue, -50);
    assert.equal((await pay(c, 'TR000125', { payDate: '2019-07-02', amount: 1 })).status, 409);
  });

  test('the sales list and the balance view show the payment at once', async () => {
    const c = await cashier();
    await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 30 });
    const v = (await rowsOf(`SELECT amount_paid, balance_due, payment_count FROM sales_payment_balances WHERE transno='TR000125'`))[0];
    assert.deepEqual([Number(v.amount_paid), Number(v.balance_due), v.payment_count], [30, 70, 1]);
  });

  test('writes an ADD line in the audit log with who did it, keyed by the receipt number', async () => {
    await loadAuditTriggers();
    const c = await cashier();
    const r = await pay(c, 'TR000125', { payDate: '2019-07-01', amount: 10 });
    const log = await rowsOf(`SELECT action, action_by FROM audit_log WHERE table_name='payment' AND record_key = $1`, [r.body.payment.orNo]);
    assert.deepEqual(log.map((l) => [l.action, l.action_by]), [['ADD', 'cash@x.co']]);
  });

  test('payments for different sales at the same moment all land with different numbers', async () => {
    const c = await cashier();
    const rs = await Promise.all(['TR000125', 'TR000127', 'TR000125'].map((t) => pay(c, t, { payDate: '2019-07-01', amount: 1 })));
    assert.deepEqual(rs.map((r) => r.status), [201, 201, 201]);
    assert.equal(new Set(rs.map((r) => r.body.payment.orNo)).size, 3);
  });

  test('the last balance paid at the same moment: one wins, the others get 409 (never a 500 or an overpayment)', async () => {
    const c = await cashier();
    const rs = await Promise.all([1, 2, 3].map(() => pay(c, 'TR000125', { payDate: '2019-07-01', amount: 100 })));
    assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409, 409]);
    assert.equal(await paymentCount('TR000125'), 1);
  });
});
