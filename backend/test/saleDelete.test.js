import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables();
  await loadAuditTriggers(); // so we also see that our own DELETE / RESTORE rows sit next to the trigger's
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
const DETAIL = ['SALE_DETAIL_VIEW', 'SALE_DETAIL_ADD', 'SALE_DETAIL_EDIT', 'SALE_DETAIL_DELETE'];
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const num = async (sql, params = []) => Number((await rowsOf(sql, params))[0].n);
const saleRow = async (transNo) =>
  (await db.query('SELECT transno, salesdate, custno, empno, deleted_at FROM sales WHERE transno = $1', [transNo])).rows[0];
const lineCount = (transNo) => num(`SELECT count(*) n FROM salesdetail WHERE transno = $1`, [transNo]);
const ours = async (transNo) =>
  (await db.query(
    `SELECT action, action_by, old_values, new_values FROM audit_log
      WHERE table_name = 'sales' AND record_key = $1 AND action IN ('DELETE', 'RESTORE') ORDER BY audit_id`,
    [transNo],
  )).rows;

// TR000001 has 4 lines and a payment (OR000001): deletable, with everything kept
const TARGET = 'TR000001';

describe('S4-DEV-07 soft delete and restore: permission check', () => {
  test('both routes need a login (401) and nothing changes', async () => {
    assert.equal((await anon().delete(`/api/sales/${TARGET}`)).status, 401);
    assert.equal((await anon().patch(`/api/sales/${TARGET}/restore`)).status, 401);
    assert.equal((await saleRow(TARGET)).deleted_at, null);
  });

  test('a user with no rights is refused (403) and nothing changes', async () => {
    await seedUser({ email: 'u@x.co', role: 'user' });
    const c = await as('u@x.co');
    const r = await c.delete(`/api/sales/${TARGET}`);
    assert.equal(r.status, 403);
    assert.equal(r.body.code, 'FORBIDDEN');
    assert.equal((await saleRow(TARGET)).deleted_at, null);
  });

  for (const code of ['SALE_ADD', 'SALE_EDIT', ...DETAIL]) {
    test(`${code} alone is not enough to delete or restore a sale (403)`, async () => {
      const { c } = await userWith(`${code.toLowerCase()}@x.co`, code);
      assert.equal((await c.delete(`/api/sales/${TARGET}`)).status, 403);
      await db.query(`UPDATE sales SET deleted_at = now() WHERE transno = $1`, [TARGET]);
      assert.equal((await c.patch(`/api/sales/${TARGET}/restore`)).status, 403);
      assert.notEqual((await saleRow(TARGET)).deleted_at, null);
    });
  }

  test('a Delete right from another module is not enough (403)', async () => {
    const { c } = await userWith('p@x.co', 'PRODUCT_DELETE', 'CUSTOMER_DELETE', 'EMPLOYEE_DELETE');
    assert.equal((await c.delete(`/api/sales/${TARGET}`)).status, 403);
    assert.equal((await c.patch(`/api/sales/${TARGET}/restore`)).status, 403);
  });

  test('being an admin gives no sale rights (403)', async () => {
    await seedUser({ email: 'a@x.co', role: 'admin' });
    assert.equal((await (await as('a@x.co')).delete(`/api/sales/${TARGET}`)).status, 403);
  });

  test('the Sale Delete right can delete and restore', async () => {
    const { c } = await userWith('d@x.co', 'SALE_DELETE');
    assert.equal((await c.delete(`/api/sales/${TARGET}`)).status, 200);
    assert.equal((await c.patch(`/api/sales/${TARGET}/restore`)).status, 200);
  });

  test('the superadmin can always delete and restore', async () => {
    await seedUser({ email: 'sa@x.co', role: 'superadmin' });
    const c = await as('sa@x.co');
    assert.equal((await c.delete(`/api/sales/${TARGET}`)).status, 200);
    assert.equal((await c.patch(`/api/sales/${TARGET}/restore`)).status, 200);
  });

  test('taking the right away stops it on the very next request', async () => {
    const { id, c } = await userWith('t@x.co', 'SALE_DELETE');
    await db.query('DELETE FROM user_permission WHERE user_id = $1', [id]);
    assert.equal((await c.delete(`/api/sales/${TARGET}`)).status, 403);
    assert.equal((await saleRow(TARGET)).deleted_at, null);
  });

  test('the Sale Delete right opens the list but NOT the sale lines; a Sale Detail right opens the lines but cannot delete', async () => {
    const deleter = (await userWith('d@x.co', 'SALE_DELETE')).c;
    assert.equal((await deleter.get('/api/sales')).status, 200);
    assert.equal((await deleter.get(`/api/sales/${TARGET}`)).status, 403);
    assert.equal((await deleter.post(`/api/sales/${TARGET}/payments`, { payDate: '2020-01-01', amount: 1 })).status, 403);

    const viewer = (await userWith('v@x.co', 'SALE_DETAIL_VIEW')).c;
    assert.equal((await viewer.get(`/api/sales/${TARGET}`)).status, 200);
    assert.equal((await viewer.delete(`/api/sales/${TARGET}`)).status, 403);
    assert.equal((await saleRow(TARGET)).deleted_at, null);
  });
});

describe('S4-DEV-07 soft delete', () => {
  let c;
  beforeEach(async () => {
    c = (await userWith('d@x.co', 'SALE_DELETE')).c;
  });

  test('marks the sale Inactive and keeps the row, its lines and its payments', async () => {
    const before = await saleRow(TARGET);
    const linesBefore = await lineCount(TARGET);
    const paymentsBefore = await num(`SELECT count(*) n FROM payment WHERE transno = $1`, [TARGET]);
    const r = await c.delete(`/api/sales/${TARGET}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.ok, true);
    assert.equal(r.body.sale.transNo, TARGET);
    assert.equal(r.body.sale.status, 'Inactive');
    const after = await saleRow(TARGET);
    assert.notEqual(after.deleted_at, null);
    assert.equal(after.salesdate.toISOString().slice(0, 10), before.salesdate.toISOString().slice(0, 10));
    assert.equal(after.custno, before.custno);
    assert.equal(after.empno, before.empno);
    assert.equal(await lineCount(TARGET), linesBefore);
    assert.equal(await num(`SELECT count(*) n FROM payment WHERE transno = $1`, [TARGET]), paymentsBefore);
  });

  test('a sale with lines and payments can be deleted (the lines belong to the sale)', async () => {
    assert.ok((await lineCount(TARGET)) > 0);
    assert.ok((await num(`SELECT count(*) n FROM payment WHERE transno = $1`, [TARGET])) > 0);
    assert.equal((await c.delete(`/api/sales/${TARGET}`)).status, 200);
  });

  test('the sale leaves the Active list and shows under Inactive; the tab counts follow', async () => {
    const before = (await c.get('/api/sales?pageSize=100')).body;
    assert.equal(before.sales[0].status, 'Active');
    await c.delete(`/api/sales/${TARGET}`);
    const active = (await c.get('/api/sales?pageSize=100')).body;
    assert.equal(active.total, before.total - 1);
    assert.ok(!active.sales.some((s) => s.transNo === TARGET));
    assert.deepEqual(active.counts, { active: before.counts.active - 1, inactive: before.counts.inactive + 1, all: before.counts.all });
    const inactive = (await c.get('/api/sales?status=inactive')).body;
    assert.deepEqual(inactive.sales.map((s) => s.transNo), [TARGET]);
    assert.equal(inactive.sales[0].status, 'Inactive');
    const all = (await c.get('/api/sales?status=all&search=TR000001')).body;
    assert.equal(all.total, 1);
    assert.equal(all.sales[0].status, 'Inactive');
    assert.equal((await c.get('/api/sales?search=TR000001')).body.total, 0); // default tab is Active
  });

  test('every list row carries its status; a bad status is a 400 on the status field', async () => {
    const body = (await c.get('/api/sales?search=TR000002')).body;
    assert.equal(body.sales[0].status, 'Active');
    assert.deepEqual(body.counts, { active: 1, inactive: 0, all: 1 });
    for (const bad of ['deleted', 'ACTIVE ', 'x']) {
      const r = await c.get(`/api/sales?status=${encodeURIComponent(bad)}`);
      if (bad === 'ACTIVE ') assert.equal(r.status, 200, bad); // trimmed and lower-cased: fine
      else {
        assert.equal(r.status, 400, bad);
        assert.ok(r.body.errors.status, bad);
      }
    }
  });

  test('the number is lower or upper case, and spaces around it do not matter', async () => {
    const r = await c.delete(`/api/sales/${encodeURIComponent(` ${TARGET.toLowerCase()} `)}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.sale.transNo, TARGET);
  });

  test('deleting an already deleted sale is a 409', async () => {
    await c.delete(`/api/sales/${TARGET}`);
    const r = await c.delete(`/api/sales/${TARGET}`);
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'ALREADY_DELETED');
  });

  test('a sale that does not exist, or a badly shaped number, is a 404 and the table survives', async () => {
    for (const bad of ['TR999999', 'abc', 'TR1', 'TR0000001', "TR000001'; DROP TABLE sales; --"]) {
      assert.equal((await c.delete(`/api/sales/${encodeURIComponent(bad)}`)).status, 404, bad);
      assert.equal((await c.patch(`/api/sales/${encodeURIComponent(bad)}/restore`)).status, 404, bad);
    }
    assert.equal(await num('SELECT count(*) n FROM sales'), 124);
  });

  test('a deleted sale can still be opened and read, lines included', async () => {
    await c.delete(`/api/sales/${TARGET}`);
    const viewer = (await userWith('v@x.co', 'SALE_DETAIL_VIEW')).c;
    const r = await viewer.get(`/api/sales/${TARGET}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.sale.status, 'Inactive');
    assert.equal(r.body.lines.length, 4);
    assert.equal(r.body.sale.lineCount, 4);
  });

  test('the lines of a deleted sale cannot be added, edited or deleted (409 SALE_INACTIVE)', async () => {
    await c.delete(`/api/sales/${TARGET}`);
    const full = (await userWith('f@x.co', ...DETAIL)).c;
    const responses = [
      await full.post(`/api/sales/${TARGET}/lines`, { prodCode: 'AD0001', quantity: 1 }),
      await full.patch(`/api/sales/${TARGET}/lines/AK0002`, { quantity: 5 }),
      await full.delete(`/api/sales/${TARGET}/lines/AK0002`),
    ];
    for (const r of responses) {
      assert.equal(r.status, 409, JSON.stringify(r.body));
      assert.equal(r.body.code, 'SALE_INACTIVE');
    }
    assert.equal(await lineCount(TARGET), 4); // untouched
  });

  test('no payment can be recorded against a deleted sale (409 SALE_INACTIVE)', async () => {
    await c.delete(`/api/sales/${TARGET}`);
    const cashier = (await userWith('cash@x.co', 'SALE_EDIT', 'SALE_DETAIL_VIEW')).c;
    const r = await cashier.post(`/api/sales/${TARGET}/payments`, { payDate: '2020-01-01', amount: 10 });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'SALE_INACTIVE');
    assert.equal(await num(`SELECT count(*) n FROM payment WHERE transno = $1`, [TARGET]), 1); // only OR000001
  });
});

describe('S4-DEV-07 restore', () => {
  let c;
  beforeEach(async () => {
    c = (await userWith('d@x.co', 'SALE_DELETE')).c;
    await c.delete(`/api/sales/${TARGET}`);
  });

  test('puts the sale back in the Active list, with every field and line as it was', async () => {
    const deletedRow = await saleRow(TARGET);
    const r = await c.patch(`/api/sales/${TARGET}/restore`);
    assert.equal(r.status, 200);
    assert.equal(r.body.sale.status, 'Active');
    assert.equal(r.body.sale.transNo, TARGET);
    const after = await saleRow(TARGET);
    assert.equal(after.deleted_at, null);
    assert.equal(after.custno, deletedRow.custno);
    assert.equal(after.empno, deletedRow.empno);
    assert.equal(await lineCount(TARGET), 4);
    const found = (await c.get(`/api/sales?search=${TARGET}`)).body;
    assert.equal(found.total, 1);
    assert.equal(found.sales[0].status, 'Active');
    assert.equal((await c.get('/api/sales?status=inactive')).body.total, 0);
  });

  test('restoring a sale that is not deleted is a 409', async () => {
    await c.patch(`/api/sales/${TARGET}/restore`);
    const r = await c.patch(`/api/sales/${TARGET}/restore`);
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'NOT_DELETED');
  });

  test('a restored sale can be changed and deleted again', async () => {
    await c.patch(`/api/sales/${TARGET}/restore`);
    const full = (await userWith('f@x.co', ...DETAIL)).c;
    assert.equal((await full.patch(`/api/sales/${TARGET}/lines/AK0002`, { quantity: 3 })).status, 200);
    assert.equal((await c.delete(`/api/sales/${TARGET}`)).status, 200);
    assert.equal((await saleRow(TARGET)).deleted_at !== null, true);
  });
});

describe('S4-DEV-07 audit log and stamp', () => {
  test('a delete and a restore are each logged with who did it and the status before and after', async () => {
    const { c } = await userWith('d@x.co', 'SALE_DELETE');
    await c.delete(`/api/sales/${TARGET}`);
    await c.patch(`/api/sales/${TARGET}/restore`);
    assert.deepEqual(await ours(TARGET), [
      { action: 'DELETE', action_by: 'd@x.co', old_values: { status: 'Active' }, new_values: { status: 'Inactive' } },
      { action: 'RESTORE', action_by: 'd@x.co', old_values: { status: 'Inactive' }, new_values: { status: 'Active' } },
    ]);
  });

  test('the database audit trigger also saw the change, under the same user', async () => {
    const { c } = await userWith('d@x.co', 'SALE_DELETE');
    await c.delete(`/api/sales/${TARGET}`);
    const { rows } = await db.query(`SELECT action_by FROM audit_log WHERE table_name = 'sales' AND record_key = $1 AND action = 'EDIT'`, [TARGET]);
    assert.deepEqual(rows, [{ action_by: 'd@x.co' }]);
  });

  test('a refused request (wrong state) writes nothing to the log', async () => {
    const { c } = await userWith('d@x.co', 'SALE_DELETE');
    assert.equal((await c.patch(`/api/sales/${TARGET}/restore`)).status, 409); // not deleted
    assert.equal((await c.delete(`/api/sales/TR999999`)).status, 404);
    assert.deepEqual(await ours(TARGET), []);
  });

  test('stamp: a normal user gets none; an admin/superadmin sees DELETED, then RESTORED, with who and when', async () => {
    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sam', last: 'Admin' });
    const { c } = await userWith('d@x.co', 'SALE_DELETE');
    await c.delete(`/api/sales/${TARGET}`);
    assert.equal('stamp' in (await c.get('/api/sales?status=inactive')).body.sales[0], false);

    const sa = await as('sa@x.co');
    const deleted = (await sa.get('/api/sales?status=inactive')).body.sales[0];
    assert.equal(deleted.stamp.action, 'DELETED');
    assert.equal(deleted.stamp.user, 'Test User');
    assert.match(deleted.stamp.date, /^\d{4}-\d{2}-\d{2} \d{1,2}:\d{2} (AM|PM)$/);

    await c.patch(`/api/sales/${TARGET}/restore`);
    const restored = (await sa.get(`/api/sales?search=${TARGET}`)).body.sales[0];
    assert.equal(restored.stamp.action, 'RESTORED');
    assert.equal(restored.stamp.user, 'Test User');
  });
});

describe('S4-DEV-07 with the rest of the system', () => {
  test("a customer whose sales are all deleted can be deleted; an active sale still blocks", async () => {
    await db.query(`INSERT INTO customer (custno, custname, address, payterm) VALUES ('C9990', 'Short Lived', '1 Test St', 'COD')`);
    await db.query(`INSERT INTO sales (transno, salesdate, custno, empno) VALUES ('TR000900', '2020-01-01', 'C9990', '00005')`);
    const custDeleter = (await userWith('cd@x.co', 'CUSTOMER_DELETE')).c;

    const blocked = await custDeleter.delete('/api/customers/C9990');
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.code, 'HAS_ACTIVE_CHILDREN');

    const saleDeleter = (await userWith('sd@x.co', 'SALE_DELETE')).c;
    assert.equal((await saleDeleter.delete('/api/sales/TR000900')).status, 200);
    assert.equal((await custDeleter.delete('/api/customers/C9990')).status, 200);
  });

  test('a product used only by a deleted sale can be deleted; an active sale still blocks', async () => {
    await db.query(`INSERT INTO product (prodcode, description, unit) VALUES ('ZZ0001', 'One Sale Wonder', 'pc')`);
    await db.query(`INSERT INTO sales (transno, salesdate, custno, empno) VALUES ('TR000901', '2020-01-01', 'C0001', '00005')`);
    await db.query(`INSERT INTO salesdetail (transno, prodcode, quantity) VALUES ('TR000901', 'ZZ0001', 1)`);
    const prodDeleter = (await userWith('pd@x.co', 'PRODUCT_DELETE')).c;

    const blocked = await prodDeleter.delete('/api/products/ZZ0001');
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.code, 'HAS_ACTIVE_CHILDREN');

    const saleDeleter = (await userWith('sd@x.co', 'SALE_DELETE')).c;
    assert.equal((await saleDeleter.delete('/api/sales/TR000901')).status, 200);
    assert.equal((await prodDeleter.delete('/api/products/ZZ0001')).status, 200);
  });

  test('the sale views count ACTIVE sales only: totals and balances drop the deleted sale', async () => {
    await db.query(`INSERT INTO sales (transno, salesdate, custno, empno) VALUES ('TR000902', '2020-01-01', 'C0001', '00005')`);
    await db.query(`INSERT INTO salesdetail (transno, prodcode, quantity) VALUES ('TR000902', 'AK0002', 2)`);
    // AK0002's price timeline comes from the sample data; whatever the total is, it must vanish on delete
    const before = (await rowsOf(`SELECT sales_total FROM public.sales_totals WHERE transno = 'TR000902'`))[0];
    assert.ok(before, 'sales_totals has the new sale');
    const saleDeleter = (await userWith('sd@x.co', 'SALE_DELETE')).c;
    assert.equal((await saleDeleter.delete('/api/sales/TR000902')).status, 200);
    assert.deepEqual(await rowsOf(`SELECT transno FROM public.sales_totals WHERE transno = 'TR000902'`), []);
    assert.deepEqual(await rowsOf(`SELECT transno FROM public.active_sales WHERE transno = 'TR000902'`), []);
  });
});
