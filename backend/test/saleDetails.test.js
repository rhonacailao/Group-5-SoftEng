import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });

// Test fixtures, on top of Karla's sample data (124 sales, TR000001 ... TR000124):
//   product ZZ0001 "Test Gadget" has THREE prices: 8.00 from 2019-01-01, 10.00 from 2020-01-01,
//   and 99.00 from 2999-01-01 (not started).
//   TR000125 is a header-only sale dated 2019-06-01  -> the price in force is 8.00
//   TR000126 is a header-only sale dated 2020-11-01  -> the price in force is 10.00
//   TR000127 is a header-only sale dated 2018-01-01  -> ZZ0001 has NO price yet
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables();
  await db.query(`INSERT INTO product (prodcode, description, unit) VALUES ('ZZ0001', 'Test Gadget', 'pc'), ('ZZ0002', 'Other Gadget', 'ea')`);
  await db.query(`INSERT INTO pricehist (effdate, prodcode, unitprice) VALUES
    ('2019-01-01','ZZ0001', 8), ('2020-01-01','ZZ0001', 10), ('2999-01-01','ZZ0001', 99),
    ('2019-01-01','ZZ0002', 2.5)`);
  await db.query(`INSERT INTO sales VALUES ('TR000125','2019-06-01','C0001','00005'),
    ('TR000126','2020-11-01','C0001','00005'), ('TR000127','2018-01-01','C0001','00005')`);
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
const full = () => userWith('d@x.co', ...DETAIL).then((x) => x.c);
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const num = async (sql, params = []) => Number((await rowsOf(sql, params))[0].n);
const lineCount = (t) => num(`SELECT count(*) n FROM salesdetail WHERE transno = $1`, [t]);

describe('S4-DEV-02 access', () => {
  test('every route needs a login', async () => {
    const a = anon();
    assert.equal((await a.get('/api/sales/TR000001')).status, 401);
    assert.equal((await a.get('/api/sales/TR000001/products')).status, 401);
    assert.equal((await a.post('/api/sales/TR000125/lines', {})).status, 401);
    assert.equal((await a.patch('/api/sales/TR000001/lines/AK0002', {})).status, 401);
    assert.equal((await a.delete('/api/sales/TR000001/lines/AK0002')).status, 401);
  });

  test('a user with no Sale Detail right is refused (even with every other Sales right)', async () => {
    const { c } = await userWith('x@x.co', 'SALE_ADD', 'SALE_EDIT', 'SALE_DELETE', 'PRODUCT_ADD');
    assert.equal((await c.get('/api/sales/TR000001')).status, 403);
    assert.equal((await c.get('/api/sales/TR000125/products')).status, 403);
    assert.equal((await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 })).status, 403);
    assert.equal((await c.patch('/api/sales/TR000001/lines/AK0002', { quantity: 1 })).status, 403);
    assert.equal((await c.delete('/api/sales/TR000001/lines/AK0002')).status, 403);
  });

  test('every one of the 4 Sale Detail rights opens a sale', async () => {
    for (const [i, code] of DETAIL.entries()) {
      const { c } = await userWith(`o${i}@x.co`, code);
      assert.equal((await c.get('/api/sales/TR000001')).status, 200, code);
    }
  });

  test('each change needs its own right', async () => {
    const view = (await userWith('v@x.co', 'SALE_DETAIL_VIEW')).c;
    const add = (await userWith('a@x.co', 'SALE_DETAIL_ADD')).c;
    const edit = (await userWith('e@x.co', 'SALE_DETAIL_EDIT')).c;
    const del = (await userWith('l@x.co', 'SALE_DETAIL_DELETE')).c;
    await db.query(`INSERT INTO salesdetail VALUES ('TR000126','ZZ0001', 1), ('TR000126','ZZ0002', 1)`);

    // adding
    for (const c of [view, edit, del]) assert.equal((await c.post('/api/sales/TR000126/lines', { prodCode: 'AD0001', quantity: 1 })).status, 403);
    for (const c of [view, edit, del]) assert.equal((await c.get('/api/sales/TR000126/products')).status, 403);
    assert.equal((await add.get('/api/sales/TR000126/products')).status, 200);
    // editing
    for (const c of [view, add, del]) assert.equal((await c.patch('/api/sales/TR000126/lines/ZZ0001', { quantity: 5 })).status, 403);
    assert.equal((await edit.patch('/api/sales/TR000126/lines/ZZ0001', { quantity: 5 })).status, 200);
    // deleting
    for (const c of [view, add, edit]) assert.equal((await c.delete('/api/sales/TR000126/lines/ZZ0002')).status, 403);
    assert.equal((await del.delete('/api/sales/TR000126/lines/ZZ0002')).status, 200);
    assert.equal(await lineCount('TR000126'), 1);
  });

  test('superadmin may do everything without any right; an admin with none is refused', async () => {
    await seedUser({ email: 'sa@x.co', role: 'superadmin' });
    const sa = await as('sa@x.co');
    assert.equal((await sa.get('/api/sales/TR000001')).status, 200);
    assert.equal((await sa.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 })).status, 201);
    await seedUser({ email: 'ad@x.co', role: 'admin' });
    const ad = await as('ad@x.co');
    assert.equal((await ad.get('/api/sales/TR000001')).status, 403);
    assert.equal((await ad.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 })).status, 403);
  });
});

describe('S4-DEV-02 open a sale', () => {
  test('returns the header and every line with the price on the sales date', async () => {
    const c = await full();
    const r = await c.get('/api/sales/TR000001');
    assert.equal(r.status, 200);
    assert.equal(r.body.sale.transNo, 'TR000001');
    assert.equal(r.body.sale.salesDate, '2010-06-27');
    assert.equal(r.body.sale.customer.custName, 'Globus Medical, Inc');
    assert.equal(r.body.sale.salesperson.lastName, 'King');
    assert.equal(r.body.lines.length, 4);
    const expected = await rowsOf(
      `SELECT d.prodcode, d.quantity,
              (SELECT p.unitprice FROM pricehist p WHERE p.prodcode = d.prodcode AND p.effdate <= s.salesdate ORDER BY p.effdate DESC LIMIT 1) AS price,
              (SELECT to_char(p.effdate,'YYYY-MM-DD') FROM pricehist p WHERE p.prodcode = d.prodcode AND p.effdate <= s.salesdate ORDER BY p.effdate DESC LIMIT 1) AS pdate
         FROM salesdetail d JOIN sales s USING (transno) WHERE d.transno = 'TR000001' ORDER BY d.prodcode`);
    assert.deepEqual(r.body.lines.map((l) => l.prodCode), expected.map((e) => e.prodcode)); // ordered by product code
    for (const [i, line] of r.body.lines.entries()) {
      assert.equal(line.quantity, Number(expected[i].quantity));
      assert.equal(line.unitPrice, Number(expected[i].price));
      assert.equal(line.priceDate, expected[i].pdate);
      assert.equal(line.lineTotal, Math.round(Number(expected[i].quantity) * Number(expected[i].price) * 100) / 100);
      assert.ok(line.description.length > 0 && line.description === line.description.trim());
      assert.ok(['pc', 'ea', 'mtr', 'pkg', 'ltr'].includes(line.unit));
      assert.equal(line.productDeleted, false);
    }
  });

  test('the lines add up to the total the list shows (3,284.70 for TR000001)', async () => {
    const c = await full();
    const r = await c.get('/api/sales/TR000001');
    const sum = Math.round(r.body.lines.reduce((t, l) => t + l.lineTotal, 0) * 100) / 100;
    assert.equal(sum, 3284.7);
    assert.equal(r.body.sale.total, 3284.7);
    assert.equal(r.body.sale.lineCount, 4);
  });

  test('every sample sale agrees with the list: lines add up to the total', async () => {
    const c = await full();
    for (const t of ['TR000002', 'TR000003', 'TR000050', 'TR000099', 'TR000124']) {
      const r = await c.get(`/api/sales/${t}`);
      const sum = Math.round(r.body.lines.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100;
      assert.equal(sum, r.body.sale.total, t);
      assert.equal(r.body.lines.length, r.body.sale.lineCount, t);
    }
  });

  test('a sale with no lines opens with an empty list', async () => {
    const c = await full();
    const r = await c.get('/api/sales/TR000125');
    assert.deepEqual(r.body.lines, []);
    assert.deepEqual([r.body.sale.lineCount, r.body.sale.total], [0, 0]);
  });

  test('an unknown or badly written number is 404', async () => {
    const c = await full();
    for (const bad of ['TR999999', 'abc', 'TR1', 'TR0000001', '1234', '%20']) {
      assert.equal((await c.get(`/api/sales/${bad}`)).status, 404, bad);
    }
  });

  test('the number may be written in lower case', async () => {
    const c = await full();
    assert.equal((await c.get('/api/sales/tr000001')).status, 200);
  });

  test('a normal user gets no stamp; an admin or superadmin sees who added the line', async () => {
    await loadAuditTriggers();
    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sam', last: 'Admin' });
    const c = await full();
    await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 2 });
    const mine = (await c.get('/api/sales/TR000125')).body.lines[0];
    assert.equal('stamp' in mine, false);
    const sa = await as('sa@x.co');
    const line = (await sa.get('/api/sales/TR000125')).body.lines[0];
    assert.equal(line.stamp.action, 'CREATED');
    assert.equal(line.stamp.user, 'Test User');
    const old = (await sa.get('/api/sales/TR000001')).body.lines[0];
    assert.equal(old.stamp.user, 'system');
  });
});

describe('S4-DEV-02 product drop-down', () => {
  test('lists products that are not deleted, each with the price on THIS sale\'s date', async () => {
    await db.query(`UPDATE product SET deleted_at = now() WHERE prodcode = 'ZZ0002'`);
    const c = await full();
    const r = await c.get('/api/sales/TR000125/products'); // dated 2019-06-01
    assert.equal(r.status, 200);
    assert.equal(r.body.products.length, await num('SELECT count(*) n FROM product WHERE deleted_at IS NULL'));
    assert.equal(r.body.products.some((p) => p.prodCode === 'ZZ0002'), false);
    const gadget = r.body.products.find((p) => p.prodCode === 'ZZ0001');
    assert.deepEqual(gadget, { prodCode: 'ZZ0001', description: 'Test Gadget', unit: 'pc', unitPrice: 8, priceDate: '2019-01-01' });
  });

  test('the same product shows another price for a sale of another date', async () => {
    const c = await full();
    const later = (await c.get('/api/sales/TR000126/products')).body.products.find((p) => p.prodCode === 'ZZ0001');
    assert.equal(later.unitPrice, 10);
    assert.equal(later.priceDate, '2020-01-01'); // the 99.00 price of 2999 has not started
    const early = (await c.get('/api/sales/TR000127/products')).body.products.find((p) => p.prodCode === 'ZZ0001');
    assert.equal(early.unitPrice, null); // no price on 2018-01-01
    assert.equal(early.priceDate, null);
  });

  test('ordered by description; unknown sale is 404', async () => {
    const c = await full();
    const list = (await c.get('/api/sales/TR000125/products')).body.products;
    const expected = (await rowsOf(`SELECT prodcode FROM product WHERE deleted_at IS NULL ORDER BY description, prodcode`)).map((x) => x.prodcode);
    assert.deepEqual(list.map((p) => p.prodCode), expected);
    assert.equal((await c.get('/api/sales/TR999999/products')).status, 404);
    assert.equal((await c.get('/api/sales/nonsense/products')).status, 404);
  });
});

describe('S4-DEV-02 add a line', () => {
  test('saves the line, prices it from the sales date, and returns the line and the new totals', async () => {
    const c = await full();
    const r = await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 3 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(r.body.line, {
      prodCode: 'ZZ0001', description: 'Test Gadget', unit: 'pc', quantity: 3,
      unitPrice: 8, priceDate: '2019-01-01', lineTotal: 24, productDeleted: false,
    });
    assert.deepEqual([r.body.sale.transNo, r.body.sale.lineCount, r.body.sale.total], ['TR000125', 1, 24]);
    const saved = (await rowsOf(`SELECT quantity FROM salesdetail WHERE transno='TR000125' AND prodcode='ZZ0001'`))[0];
    assert.equal(Number(saved.quantity), 3);
  });

  test('the price comes from the SALES DATE, not from today', async () => {
    const c = await full();
    assert.equal((await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 })).body.line.unitPrice, 8); // 2019-06-01
    assert.equal((await c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0001', quantity: 1 })).body.line.unitPrice, 10); // 2020-11-01
  });

  test('a price that starts after the sales date is never used', async () => {
    const c = await full();
    const r = await c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0001', quantity: 1 });
    assert.equal(r.body.line.unitPrice, 10); // not the 99.00 of 2999-01-01
  });

  test('a price added LATER with a newer date does not change an old line', async () => {
    const c = await full();
    await c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0001', quantity: 2 });
    await db.query(`INSERT INTO pricehist VALUES ('2021-01-01','ZZ0001', 50)`);
    const line = (await c.get('/api/sales/TR000126')).body.lines[0];
    assert.equal(line.unitPrice, 10);
    assert.equal(line.lineTotal, 20);
  });

  test('a price dated EXACTLY on the sales date is used', async () => {
    await db.query(`INSERT INTO pricehist VALUES ('2019-06-01','ZZ0001', 9)`);
    const c = await full();
    const r = await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 });
    assert.equal(r.body.line.unitPrice, 9);
    assert.equal(r.body.line.priceDate, '2019-06-01');
  });

  test('a product with no price on the sales date cannot be sold, and says why', async () => {
    const c = await full();
    const r = await c.post('/api/sales/TR000127/lines', { prodCode: 'ZZ0001', quantity: 1 }); // dated 2018-01-01
    assert.equal(r.status, 400);
    assert.equal(r.body.errors.prodCode, 'Test Gadget (ZZ0001) has no price on 2018-01-01.');
    assert.equal(await lineCount('TR000127'), 0);
  });

  test('quantities: whole, decimal, text, and the largest the column holds', async () => {
    const c = await full();
    const cases = [[1, 1], ['3', 3], ['2.5', 2.5], [0.01, 0.01], [' 7 ', 7], ['99999999.99', 99999999.99]];
    for (const [input, stored] of cases) {
      await db.query(`DELETE FROM salesdetail WHERE transno='TR000125'`);
      const r = await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: input });
      assert.equal(r.status, 201, `${JSON.stringify(input)} ${JSON.stringify(r.body)}`);
      assert.equal(r.body.line.quantity, stored, JSON.stringify(input));
    }
  });

  test('a line total is rounded to cents', async () => {
    await db.query(`INSERT INTO pricehist VALUES ('2019-03-01','ZZ0002', 0.07)`);
    const c = await full();
    const r = await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0002', quantity: '2.5' });
    assert.equal(r.body.line.unitPrice, 0.07);
    assert.equal(r.body.line.lineTotal, 0.18); // 0.175 -> 0.18
  });

  test('bad quantities are refused on the quantity field', async () => {
    const c = await full();
    const bad = [0, '0', '0.00', -1, '-2', '', '   ', null, undefined, 'abc', '1e3', 2.555, '1.234', '1,000', 100000000, '100000000', [1], { a: 1 }, true, '.5', '5.', 'NaN', 'Infinity'];
    for (const quantity of bad) {
      const r = await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity });
      assert.equal(r.status, 400, `quantity=${JSON.stringify(quantity)}`);
      assert.ok(r.body.errors.quantity, `quantity=${JSON.stringify(quantity)}`);
    }
    assert.equal(await lineCount('TR000125'), 0);
  });

  test('the product is required, must look like AB1234 and must exist', async () => {
    const c = await full();
    for (const bad of [undefined, null, '', '   ', 5, ['ZZ0001'], {}]) {
      const r = await c.post('/api/sales/TR000125/lines', { prodCode: bad, quantity: 1 });
      assert.equal(r.status, 400, JSON.stringify(bad));
      assert.equal(r.body.errors.prodCode, 'Product is required.');
    }
    for (const bad of ['ZZ001', 'Z0001', 'ZZZ0001', '000001', "ZZ0001' OR '1'='1", 'ZZ0001; DROP TABLE salesdetail']) {
      const r = await c.post('/api/sales/TR000125/lines', { prodCode: bad, quantity: 1 });
      assert.equal(r.status, 400, bad);
      assert.equal(r.body.errors.prodCode, 'Choose a product from the list.');
    }
    const r = await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ9999', quantity: 1 });
    assert.equal(r.body.errors.prodCode, 'That product does not exist.');
    assert.equal(await num('SELECT count(*) n FROM salesdetail'), await num('SELECT count(*) n FROM salesdetail'));
  });

  test('every wrong field is reported at once', async () => {
    const c = await full();
    const r = await c.post('/api/sales/TR000125/lines', { prodCode: 'bad', quantity: 'x' });
    assert.deepEqual(Object.keys(r.body.errors).sort(), ['prodCode', 'quantity']);
  });

  test('a deleted product cannot be sold', async () => {
    await db.query(`UPDATE product SET deleted_at = now() WHERE prodcode = 'ZZ0001'`);
    const c = await full();
    const r = await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 });
    assert.equal(r.status, 400);
    assert.equal(r.body.errors.prodCode, 'Test Gadget (ZZ0001) is deleted and cannot be sold.');
    await db.query(`UPDATE product SET deleted_at = NULL WHERE prodcode = 'ZZ0001'`);
    assert.equal((await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 })).status, 201); // restored: fine
  });

  test('the same product twice on one sale is a 409 that points to the edit', async () => {
    const c = await full();
    await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 });
    const r = await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 4 });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'DUPLICATE_LINE');
    assert.match(r.body.errors.prodCode, /already on this sale\. Edit its quantity instead/);
    assert.equal(Number((await rowsOf(`SELECT quantity FROM salesdetail WHERE transno='TR000125'`))[0].quantity), 1); // untouched
  });

  test('the same product may be on two different sales', async () => {
    const c = await full();
    assert.equal((await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 })).status, 201);
    assert.equal((await c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0001', quantity: 1 })).status, 201);
  });

  test('a lower-case or padded product code works', async () => {
    const c = await full();
    const r = await c.post('/api/sales/TR000125/lines', { prodCode: ' zz0001 ', quantity: 1 });
    assert.equal(r.status, 201);
    assert.equal(r.body.line.prodCode, 'ZZ0001');
  });

  test('an unknown sale is 404, a bad number is 404, and nothing is saved', async () => {
    const c = await full();
    const before = await num('SELECT count(*) n FROM salesdetail');
    assert.equal((await c.post('/api/sales/TR999999/lines', { prodCode: 'ZZ0001', quantity: 1 })).status, 404);
    assert.equal((await c.post('/api/sales/xyz/lines', { prodCode: 'ZZ0001', quantity: 1 })).status, 404);
    assert.equal(await num('SELECT count(*) n FROM salesdetail'), before);
  });

  test('a body that is not an object is a 400', async () => {
    const c = await full();
    for (const body of [[], 'text', 5]) {
      assert.equal((await c.post('/api/sales/TR000125/lines', body)).status, 400, JSON.stringify(body));
    }
  });

  test('the sale list shows the new line count and total at once', async () => {
    const c = await full();
    await c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0001', quantity: 4 });
    await c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0002', quantity: 2 });
    const s = (await c.get('/api/sales?search=TR000126')).body.sales[0];
    assert.equal(s.lineCount, 2);
    assert.equal(s.total, 4 * 10 + 2 * 2.5);
    assert.equal(s.unpricedLines, 0);
  });

  test('writes an ADD line in the audit log with who did it', async () => {
    await loadAuditTriggers();
    const c = await full();
    await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0001', quantity: 1 });
    const log = await rowsOf(`SELECT action, action_by FROM audit_log WHERE table_name='salesdetail' AND record_key='TR000125|ZZ0001'`);
    assert.deepEqual(log.map((l) => [l.action, l.action_by]), [['ADD', 'd@x.co']]);
  });

  test('two different products added at the same moment both land', async () => {
    const c = await full();
    const [a, b] = await Promise.all([
      c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0001', quantity: 1 }),
      c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0002', quantity: 1 }),
    ]);
    assert.deepEqual([a.status, b.status], [201, 201]);
    assert.equal(await lineCount('TR000126'), 2);
  });

  test('the same product added at the same moment: one wins, one gets the 409 (never a 500)', async () => {
    const c = await full();
    const results = await Promise.all([1, 2, 3].map(() => c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0001', quantity: 1 })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
    assert.equal(await lineCount('TR000126'), 1);
  });
});

describe('S4-DEV-02 edit a line', () => {
  beforeEach(async () => {
    await db.query(`INSERT INTO salesdetail VALUES ('TR000126','ZZ0001', 2), ('TR000126','ZZ0002', 4)`);
  });

  test('changes the quantity and returns the new line and totals', async () => {
    const c = await full();
    const r = await c.patch('/api/sales/TR000126/lines/ZZ0001', { quantity: 5 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.line.quantity, 5);
    assert.equal(r.body.line.unitPrice, 10);
    assert.equal(r.body.line.lineTotal, 50);
    assert.equal(r.body.sale.total, 50 + 4 * 2.5);
    assert.equal(Number((await rowsOf(`SELECT quantity FROM salesdetail WHERE transno='TR000126' AND prodcode='ZZ0001'`))[0].quantity), 5);
  });

  test('only that line changes', async () => {
    const c = await full();
    await c.patch('/api/sales/TR000126/lines/ZZ0001', { quantity: '7.25' });
    assert.equal(Number((await rowsOf(`SELECT quantity FROM salesdetail WHERE transno='TR000126' AND prodcode='ZZ0002'`))[0].quantity), 4);
    assert.equal(Number((await rowsOf(`SELECT quantity FROM salesdetail WHERE transno='TR000126' AND prodcode='ZZ0001'`))[0].quantity), 7.25);
  });

  test('the product cannot be changed: a product or sale number in the body is ignored', async () => {
    const c = await full();
    const r = await c.patch('/api/sales/TR000126/lines/ZZ0001', { quantity: 3, prodCode: 'ZZ0002', transNo: 'TR000125' });
    assert.equal(r.status, 200);
    assert.equal(r.body.line.prodCode, 'ZZ0001');
    assert.deepEqual((await rowsOf(`SELECT transno, prodcode, quantity FROM salesdetail WHERE transno IN ('TR000125','TR000126') ORDER BY 1, 2`)).map((x) => [x.transno, x.prodcode, Number(x.quantity)]),
      [['TR000126', 'ZZ0001', 3], ['TR000126', 'ZZ0002', 4]]);
  });

  test('the same quantity answers 200 and writes nothing to the audit log', async () => {
    await loadAuditTriggers();
    const c = await full();
    assert.equal((await c.patch('/api/sales/TR000126/lines/ZZ0001', { quantity: 2 })).status, 200);
    assert.equal((await c.patch('/api/sales/TR000126/lines/ZZ0001', { quantity: '2.00' })).status, 200);
    assert.equal(await num(`SELECT count(*) n FROM audit_log WHERE table_name='salesdetail' AND record_key='TR000126|ZZ0001'`), 0);
    await c.patch('/api/sales/TR000126/lines/ZZ0001', { quantity: 9 });
    const log = await rowsOf(`SELECT action, action_by FROM audit_log WHERE table_name='salesdetail' AND record_key='TR000126|ZZ0001'`);
    assert.deepEqual(log.map((l) => [l.action, l.action_by]), [['EDIT', 'd@x.co']]);
  });

  test('bad quantities are refused and nothing changes', async () => {
    const c = await full();
    for (const quantity of [0, -3, '', null, undefined, 'abc', 1.234, '1e2', 1000000000, [2], {}]) {
      const r = await c.patch('/api/sales/TR000126/lines/ZZ0001', { quantity });
      assert.equal(r.status, 400, JSON.stringify(quantity));
      assert.ok(r.body.errors.quantity);
    }
    assert.equal(Number((await rowsOf(`SELECT quantity FROM salesdetail WHERE transno='TR000126' AND prodcode='ZZ0001'`))[0].quantity), 2);
  });

  test('unknown line, unknown sale and badly written codes are 404', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/sales/TR000126/lines/AD0001', { quantity: 1 })).status, 404); // not on this sale
    assert.equal((await c.patch('/api/sales/TR000125/lines/ZZ0001', { quantity: 1 })).status, 404); // other sale
    assert.equal((await c.patch('/api/sales/TR999999/lines/ZZ0001', { quantity: 1 })).status, 404);
    assert.equal((await c.patch('/api/sales/TR000126/lines/bad', { quantity: 1 })).status, 404);
    assert.equal((await c.patch('/api/sales/nope/lines/ZZ0001', { quantity: 1 })).status, 404);
  });

  test('a line whose product was deleted later can still be corrected', async () => {
    await db.query(`UPDATE product SET deleted_at = now() WHERE prodcode = 'ZZ0001'`);
    const c = await full();
    const r = await c.patch('/api/sales/TR000126/lines/ZZ0001', { quantity: 1 });
    assert.equal(r.status, 200);
    assert.equal(r.body.line.productDeleted, true);
  });

  test('a lower-case product code in the address works', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/sales/TR000126/lines/zz0001', { quantity: 6 })).status, 200);
  });
});

describe('S4-DEV-02 delete a line', () => {
  beforeEach(async () => {
    await db.query(`INSERT INTO salesdetail VALUES ('TR000126','ZZ0001', 2), ('TR000126','ZZ0002', 4)`);
  });

  test('removes the line and returns the new totals', async () => {
    const c = await full();
    const r = await c.delete('/api/sales/TR000126/lines/ZZ0001');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.sale.lineCount, r.body.sale.total], [1, 10]);
    assert.equal(await lineCount('TR000126'), 1);
    assert.equal((await rowsOf(`SELECT prodcode FROM salesdetail WHERE transno='TR000126'`))[0].prodcode, 'ZZ0002');
  });

  test('deleting the last line leaves the sale itself, empty', async () => {
    const c = await full();
    await c.delete('/api/sales/TR000126/lines/ZZ0001');
    const r = await c.delete('/api/sales/TR000126/lines/ZZ0002');
    assert.deepEqual([r.body.sale.lineCount, r.body.sale.total], [0, 0]);
    assert.equal(await num(`SELECT count(*) n FROM sales WHERE transno='TR000126'`), 1);
  });

  test('a second delete, an unknown line and an unknown sale are 404', async () => {
    const c = await full();
    assert.equal((await c.delete('/api/sales/TR000126/lines/ZZ0001')).status, 200);
    assert.equal((await c.delete('/api/sales/TR000126/lines/ZZ0001')).status, 404);
    assert.equal((await c.delete('/api/sales/TR000126/lines/AD0001')).status, 404);
    assert.equal((await c.delete('/api/sales/TR999999/lines/ZZ0001')).status, 404);
    assert.equal((await c.delete('/api/sales/TR000126/lines/bad')).status, 404);
    assert.equal(await lineCount('TR000126'), 1);
  });

  test('other sales with the same product are not touched', async () => {
    await db.query(`INSERT INTO salesdetail VALUES ('TR000125','ZZ0001', 9)`);
    const c = await full();
    await c.delete('/api/sales/TR000126/lines/ZZ0001');
    assert.equal(await lineCount('TR000125'), 1);
  });

  test('writes a DELETE line in the audit log', async () => {
    await loadAuditTriggers();
    const c = await full();
    await c.delete('/api/sales/TR000126/lines/ZZ0001');
    const log = await rowsOf(`SELECT action, action_by FROM audit_log WHERE table_name='salesdetail' AND record_key='TR000126|ZZ0001'`);
    assert.deepEqual(log.map((l) => [l.action, l.action_by]), [['DELETE', 'd@x.co']]);
  });

  test('a deleted line can be added again', async () => {
    const c = await full();
    await c.delete('/api/sales/TR000126/lines/ZZ0001');
    assert.equal((await c.post('/api/sales/TR000126/lines', { prodCode: 'ZZ0001', quantity: 1 })).status, 201);
  });
});

describe('S4-DEV-02 with the rest of the system', () => {
  test('the only price a sale line relies on cannot be deleted, and the product cannot be deleted', async () => {
    const c = await full();
    await c.post('/api/sales/TR000125/lines', { prodCode: 'ZZ0002', quantity: 1 });
    const { c: pm } = await userWith('pm@x.co', 'PRICE_DELETE', 'PRODUCT_DELETE');
    const price = await pm.delete('/api/products/ZZ0002/prices/2019-01-01'); // the only price ZZ0002 has
    assert.equal(price.status, 409);
    assert.equal(price.body.code, 'PRICE_NEEDED_BY_SALES');
    const product = await pm.delete('/api/products/ZZ0002');
    assert.equal(product.status, 409);
    assert.equal(product.body.code, 'HAS_ACTIVE_CHILDREN');
  });
});
