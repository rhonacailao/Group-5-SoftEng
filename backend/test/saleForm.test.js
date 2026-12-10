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
const seller = () => userWith('s@x.co', 'SALE_ADD').then((x) => x.c);
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const num = async (sql, params = []) => Number((await rowsOf(sql, params))[0].n);
const saleCount = () => num('SELECT count(*) n FROM sales');

// 00005 King Don (hired 2010-06-23, still working), C0001 Globus Medical, Inc
const valid = () => ({ salesDate: '2020-11-01', custNo: 'C0001', empNo: '00005' });

describe('S4-DEV-01 next number', () => {
  test('is the highest plus 1, TR and six digits', async () => {
    const c = await seller();
    const r = await c.get('/api/sales/next-number');
    assert.equal(r.status, 200);
    assert.equal(r.body.transNo, 'TR000125');
  });

  test('follows a new sale', async () => {
    const c = await seller();
    await c.post('/api/sales', valid());
    assert.equal((await c.get('/api/sales/next-number')).body.transNo, 'TR000126');
  });

  test('on an empty table it starts at TR000001', async () => {
    const c = await seller();
    await db.query('DELETE FROM payment');
    await db.query('DELETE FROM salesdetail');
    await db.query('DELETE FROM sales');
    assert.equal((await c.get('/api/sales/next-number')).body.transNo, 'TR000001');
    assert.equal((await c.post('/api/sales', valid())).body.sale.transNo, 'TR000001');
  });

  test('a gap is not refilled: the number is always the highest plus 1', async () => {
    const c = await seller();
    await db.query(`INSERT INTO sales VALUES ('TR000200', '2020-11-01', 'C0001', '00005')`);
    assert.equal((await c.get('/api/sales/next-number')).body.transNo, 'TR000201');
  });

  test('when TR999999 is used the number is refused with 409', async () => {
    await db.query(`INSERT INTO sales VALUES ('TR999999', '2020-11-01', 'C0001', '00005')`);
    const c = await seller();
    const n = await c.get('/api/sales/next-number');
    assert.equal(n.status, 409);
    assert.equal(n.body.code, 'NUMBERS_USED_UP');
    assert.equal((await c.post('/api/sales', valid())).status, 409);
    assert.equal(await saleCount(), 125);
  });
});

describe('S4-DEV-01 create', () => {
  test('saves the header with the next number and returns it like a list row', async () => {
    const c = await seller();
    const r = await c.post('/api/sales', valid());
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const s = r.body.sale;
    assert.equal(s.transNo, 'TR000125');
    assert.equal(s.code, 'TR000125');
    assert.equal(s.salesDate, '2020-11-01');
    assert.deepEqual(s.customer, { custNo: 'C0001', custName: 'Globus Medical, Inc' });
    assert.deepEqual(s.salesperson, { empNo: '00005', lastName: 'King', firstName: 'Don' });
    assert.deepEqual([s.lineCount, s.total, s.unpricedLines], [0, 0, 0]);
    const saved = (await rowsOf(`SELECT * FROM sales WHERE transno = 'TR000125'`))[0];
    assert.deepEqual([saved.custno, saved.empno], ['C0001', '00005']);
    assert.equal(await saleCount(), 125);
    assert.equal(await num(`SELECT count(*) n FROM salesdetail WHERE transno = 'TR000125'`), 0); // header only
  });

  test('a number sent by the form is ignored: the server decides', async () => {
    const c = await seller();
    const r = await c.post('/api/sales', { ...valid(), transNo: 'TR000001', code: 'TR000001' });
    assert.equal(r.status, 201);
    assert.equal(r.body.sale.transNo, 'TR000125');
    assert.equal((await rowsOf(`SELECT empno FROM sales WHERE transno='TR000001'`))[0].empno, '00005');
    assert.equal(await saleCount(), 125);
  });

  test('trims the text and accepts a lower-case customer number', async () => {
    const c = await seller();
    const r = await c.post('/api/sales', { salesDate: ' 2020-11-01 ', custNo: ' c0002 ', empNo: ' 00005 ' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.sale.customer.custNo, 'C0002');
  });

  test('today is allowed, and a past date back to the hire day', async () => {
    const c = await seller();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
    assert.equal((await c.post('/api/sales', { ...valid(), salesDate: today })).status, 201);
    assert.equal((await c.post('/api/sales', { ...valid(), salesDate: '2010-06-23' })).status, 201); // 00005 was hired that day
  });

  test('writes an ADD line in the audit log with who did it', async () => {
    await loadAuditTriggers();
    const c = await seller();
    await c.post('/api/sales', valid());
    const log = await rowsOf(`SELECT action, action_by FROM audit_log WHERE table_name='sales' AND record_key='TR000125'`);
    assert.deepEqual(log.map((l) => [l.action, l.action_by]), [['ADD', 's@x.co']]);
  });

  test('the new sale is first in the list (newest date)', async () => {
    const c = await seller();
    await c.post('/api/sales', valid());
    const list = (await c.get('/api/sales')).body;
    assert.equal(list.total, 125);
    assert.equal(list.sales[0].transNo, 'TR000125');
  });

  test('the same person may take several sales on one day (no duplicate rule)', async () => {
    const c = await seller();
    assert.equal((await c.post('/api/sales', valid())).status, 201);
    assert.equal((await c.post('/api/sales', valid())).status, 201);
  });

  test('four adds at the same moment get four different numbers', async () => {
    const c = await seller();
    const results = await Promise.all([1, 2, 3, 4].map(() => c.post('/api/sales', valid())));
    assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => r.body)));
    const numbers = results.map((r) => r.body.sale.transNo).sort();
    assert.deepEqual(numbers, ['TR000125', 'TR000126', 'TR000127', 'TR000128']);
  });
});

describe('S4-DEV-01 header rules', () => {
  test('an empty body lists every required field', async () => {
    const c = await seller();
    const r = await c.post('/api/sales', {});
    assert.equal(r.status, 400);
    assert.deepEqual(r.body.errors, {
      salesDate: 'Sales date is required.',
      custNo: 'Customer is required.',
      empNo: 'Salesperson is required.',
    });
    assert.equal(await saleCount(), 124);
  });

  test('every wrong field is reported at once', async () => {
    const c = await seller();
    const r = await c.post('/api/sales', { salesDate: 'x', custNo: 'nope', empNo: 'abc' });
    assert.deepEqual(Object.keys(r.body.errors).sort(), ['custNo', 'empNo', 'salesDate']);
  });

  test('a body that is not an object is a 400', async () => {
    const c = await seller();
    for (const body of [[], 'text', 5]) {
      const r = await c.post('/api/sales', body);
      assert.equal(r.status, 400, JSON.stringify(body));
    }
    assert.equal(await saleCount(), 124);
  });

  test('values that are not text are a 400, never a crash', async () => {
    const c = await seller();
    for (const bad of [null, 5, true, ['C0001'], { a: 1 }]) {
      for (const field of ['salesDate', 'custNo', 'empNo']) {
        const r = await c.post('/api/sales', { ...valid(), [field]: bad });
        assert.equal(r.status, 400, `${field}=${JSON.stringify(bad)}`);
        assert.ok(r.body.errors[field]);
      }
    }
    assert.equal(await saleCount(), 124);
  });

  test('the sales date must be a real calendar day', async () => {
    const c = await seller();
    for (const bad of ['2021-02-30', '2021-13-01', '12/04/2020', '2020-4-5', 'today', '2020-11-01T00:00:00Z', '9999-99-99']) {
      const r = await c.post('/api/sales', { ...valid(), salesDate: bad });
      assert.equal(r.status, 400, bad);
      assert.equal(r.body.errors.salesDate, 'Sales date is not a valid date.');
    }
    assert.equal((await c.post('/api/sales', { ...valid(), salesDate: '2020-02-29' })).status, 201); // a real leap day
    assert.equal((await c.post('/api/sales', { ...valid(), salesDate: '2019-02-29' })).status, 400);
  });

  test('a sales date in the future is refused', async () => {
    const c = await seller();
    const r = await c.post('/api/sales', { ...valid(), salesDate: '2999-01-01' });
    assert.equal(r.status, 400);
    assert.equal(r.body.errors.salesDate, 'Sales date cannot be in the future.');
  });

  test('the customer must be written like C0001, and must exist', async () => {
    const c = await seller();
    for (const bad of ['0001', 'C001', 'C00001', 'CUST1', 'C0001; DROP TABLE sales']) {
      const r = await c.post('/api/sales', { ...valid(), custNo: bad });
      assert.equal(r.status, 400, bad);
      assert.equal(r.body.errors.custNo, 'Choose a customer from the list.');
    }
    const r = await c.post('/api/sales', { ...valid(), custNo: 'C9999' });
    assert.equal(r.status, 400);
    assert.equal(r.body.errors.custNo, 'That customer does not exist.');
  });

  test('a deleted customer cannot take a new sale, a restored one can', async () => {
    const c = await seller();
    await db.query(`UPDATE customer SET deleted_at = now() WHERE custno = 'C0001'`);
    const r = await c.post('/api/sales', valid());
    assert.equal(r.status, 400);
    assert.match(r.body.errors.custNo, /Globus Medical, Inc \(C0001\) is deleted/);
    assert.equal(await saleCount(), 124);
    await db.query(`UPDATE customer SET deleted_at = NULL WHERE custno = 'C0001'`);
    assert.equal((await c.post('/api/sales', valid())).status, 201);
  });

  test('the salesperson must be a five digit number, and must exist', async () => {
    const c = await seller();
    for (const bad of ['5', 'abcde', '0000005', '00 05']) {
      const r = await c.post('/api/sales', { ...valid(), empNo: bad });
      assert.equal(r.status, 400, bad);
      assert.equal(r.body.errors.empNo, 'Choose a salesperson from the list.');
    }
    const r = await c.post('/api/sales', { ...valid(), empNo: '77777' });
    assert.equal(r.body.errors.empNo, 'That salesperson does not exist.');
  });

  test('a salesperson who was separated before the sales date is refused; on or before it is fine', async () => {
    const c = await seller(); // 00015 Maggie Zulueta: hired 2010-07-05, separated 2011-03-30
    const late = await c.post('/api/sales', { ...valid(), salesDate: '2011-03-31', empNo: '00015' });
    assert.equal(late.status, 400);
    assert.equal(late.body.errors.empNo, 'Maggie Zulueta was not employed on 2011-03-31.');
    assert.equal((await c.post('/api/sales', { ...valid(), salesDate: '2011-03-30', empNo: '00015' })).status, 201);
    assert.equal((await c.post('/api/sales', { ...valid(), salesDate: '2010-07-05', empNo: '00015' })).status, 201);
  });

  test('a salesperson who was not hired yet on the sales date is refused', async () => {
    const c = await seller(); // 00001 John Smith hired 2010-05-11
    const r = await c.post('/api/sales', { ...valid(), salesDate: '2010-05-10', empNo: '00001' });
    assert.equal(r.status, 400);
    assert.equal(r.body.errors.empNo, 'John Smith was not employed on 2010-05-10.');
    assert.equal((await c.post('/api/sales', { ...valid(), salesDate: '2010-05-11', empNo: '00001' })).status, 201);
  });

  test('nothing is saved when the form is wrong, and the number is not used up', async () => {
    const c = await seller();
    await c.post('/api/sales', { ...valid(), custNo: 'C9999' });
    await c.post('/api/sales', { ...valid(), empNo: '77777' });
    await c.post('/api/sales', { ...valid(), salesDate: '2999-01-01' });
    assert.equal(await saleCount(), 124);
    assert.equal((await c.post('/api/sales', valid())).body.sale.transNo, 'TR000125');
  });

  test('SQL-looking text is only text', async () => {
    const c = await seller();
    const r = await c.post('/api/sales', { salesDate: "2020-11-01'; DROP TABLE sales;--", custNo: "C0001' OR '1'='1", empNo: "00005' OR '1'='1" });
    assert.equal(r.status, 400);
    assert.equal(await saleCount(), 124);
  });

  test('the sales date can be a day the person is chosen for in the drop-down', async () => {
    const c = await seller();
    const list = (await c.get('/api/sales/salespeople?date=2011-03-30')).body.salespeople;
    assert.ok(list.some((x) => x.empNo === '00015'));
    const r = await c.post('/api/sales', { salesDate: '2011-03-30', custNo: 'C0001', empNo: '00015' });
    assert.equal(r.status, 201); // everyone the drop-down offers for a date can be saved for that date
  });
});
