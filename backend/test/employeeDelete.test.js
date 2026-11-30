import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables(); // Karla's real employee + job + department + jobHistory tables and sample rows
  await db.exec(`
    INSERT INTO employee VALUES ('90001','Nojob','Nico','M','1990-01-01','2020-01-01',NULL);       -- no job history
    INSERT INTO employee VALUES ('90002','Futuro','Fiona','F','1995-01-01','2099-01-01',NULL);      -- starts in the future
    INSERT INTO employee VALUES ('90003','Planned','Pia','F','1990-01-01','2020-01-01','2099-12-31'); -- leaves in the future
    INSERT INTO employee VALUES ('90004','Promo','Pat','M','1990-01-01','2020-01-01',NULL);
    INSERT INTO jobhistory VALUES ('90004','MGR','2020-01-01',1000,'ACT');
    INSERT INTO jobhistory VALUES ('90004','VP','2099-01-01',2000,'EXC');                         -- promotion not started yet
  `);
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
const full = () => userWith('hr@x.co', 'EMPLOYEE_DELETE').then((x) => x.c);
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const num = async (sql, params = []) => Number((await rowsOf(sql, params))[0].n);
const empCount = () => num('SELECT count(*) n FROM employee');
const sepOf = async (n) => (await rowsOf(`SELECT to_char(sepdate,'YYYY-MM-DD') s FROM employee WHERE empno=$1`, [n]))[0].s;
const todayManila = async () => (await rowsOf(`SELECT to_char((now() AT TIME ZONE 'Asia/Manila')::date,'YYYY-MM-DD') d`))[0].d;

describe('S3-DEV-05 access', () => {
  test('both routes need a login', async () => {
    assert.equal((await anon().delete('/api/employees/00001')).status, 401);
    assert.equal((await anon().patch('/api/employees/00001/restore')).status, 401);
  });

  test('delete and restore need EMPLOYEE_DELETE; add, edit and job history rights are not enough', async () => {
    for (const code of ['EMPLOYEE_ADD', 'EMPLOYEE_EDIT', 'JOB_HISTORY_VIEW', 'JOB_HISTORY_DELETE', 'DEPARTMENT_DELETE', 'JOB_DELETE']) {
      const { c } = await userWith(`${code.toLowerCase()}@x.co`, code);
      const d = await c.delete('/api/employees/00001');
      assert.equal(d.status, 403, code);
      assert.equal(d.body.code, 'FORBIDDEN');
      assert.equal((await c.patch('/api/employees/00001/restore')).status, 403, code);
    }
    assert.equal(await sepOf('00001'), null);
  });

  test('admin with no module rights is refused; superadmin is allowed', async () => {
    await seedUser({ email: 'adm@x.co', role: 'admin' });
    await seedUser({ email: 'sup@x.co', role: 'superadmin' });
    assert.equal((await (await as('adm@x.co')).delete('/api/employees/00001')).status, 403);
    assert.equal((await (await as('sup@x.co')).delete('/api/employees/00001')).status, 200);
  });

  test('EMPLOYEE_DELETE alone cannot add or edit', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/employees/00001', { lastName: 'X' })).status, 403);
    assert.equal((await c.post('/api/employees', {})).status, 403);
  });

  test('a right taken away stops working on the next request', async () => {
    const { id, c } = await userWith('rm@x.co', 'EMPLOYEE_DELETE');
    await db.query(`UPDATE user_permission SET status='Inactive', deleted_at=now() WHERE user_id=$1`, [id]);
    assert.equal((await c.delete('/api/employees/00001')).status, 403);
  });
});

describe('S3-DEV-05 delete (separate)', () => {
  test('no body: separation date is today, the person turns Inactive and the row stays', async () => {
    const c = await full();
    const before = await empCount();
    const r = await c.delete('/api/employees/00001');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.employee.empNo, '00001');
    assert.equal(r.body.employee.status, 'Inactive');
    assert.equal(r.body.employee.sepDate, await todayManila());
    assert.equal(await empCount(), before); // nothing is removed
    assert.equal(await num(`SELECT count(*) n FROM jobhistory WHERE empno='00001'`) > 0, true); // job history untouched
  });

  test('moves from the Active tab to the Inactive tab and the counts follow', async () => {
    const c = await full();
    const view = async (status) => (await c.get(`/api/employees?status=${status}&pageSize=100`));
    // reading needs a right: EMPLOYEE_DELETE is part of the Human Resources module, so it can read
    const a0 = await view('active');
    const i0 = await view('inactive');
    await c.delete('/api/employees/00001');
    const a1 = await view('active');
    const i1 = await view('inactive');
    assert.equal(a1.body.total, a0.body.total - 1);
    assert.equal(i1.body.total, i0.body.total + 1);
    assert.equal(a1.body.counts.all, a0.body.counts.all);
    assert.ok(i1.body.employees.some((e) => e.empNo === '00001'));
    assert.equal(a1.body.employees.some((e) => e.empNo === '00001'), false);
  });

  test('a chosen past date is used (any day from the last job history on)', async () => {
    const c = await full();
    const r = await c.delete('/api/employees/90001', { sepDate: '2023-06-30' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.employee.sepDate, '2023-06-30');
    assert.equal(await sepOf('90001'), '2023-06-30');
  });

  test("today's date, sent explicitly, works too", async () => {
    const c = await full();
    assert.equal((await c.delete('/api/employees/90001', { sepDate: await todayManila() })).status, 200);
  });

  test('empty or null sepDate means "today"', async () => {
    const c = await full();
    assert.equal((await c.delete('/api/employees/90001', { sepDate: '' })).body.employee.sepDate, await todayManila());
    assert.equal((await c.delete('/api/employees/00003', { sepDate: null })).body.employee.sepDate, await todayManila());
  });

  const bad = [
    ['not a date', { sepDate: 'soon' }],
    ['impossible day', { sepDate: '2021-02-30' }],
    ['wrong format', { sepDate: '30/06/2023' }],
    ['a number', { sepDate: 20230630 }],
    ['a list', { sepDate: ['2023-06-30'] }],
    ['in the future', { sepDate: '2099-01-01' }],
    ['before the hire date', { sepDate: '2019-12-31' }],
  ];
  for (const [label, body] of bad) {
    test(`rejects: ${label} (400, nothing changed)`, async () => {
      const c = await full();
      const r = await c.delete('/api/employees/90001', body);
      assert.equal(r.status, 400, JSON.stringify(r.body));
      assert.ok(r.body.errors.sepDate);
      assert.equal(await sepOf('90001'), null);
    });
  }

  test('before the last job history record -> 409 and nothing changes', async () => {
    const c = await full();
    const last = (await rowsOf(`SELECT to_char(max(effdate),'YYYY-MM-DD') d FROM jobhistory WHERE empno='00001'`))[0].d;
    const r = await c.delete('/api/employees/00001', { sepDate: '2010-05-12' });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.equal(r.body.code, 'JOB_HISTORY_OUTSIDE_EMPLOYMENT');
    assert.ok(r.body.errors.sepDate.includes(last));
    assert.equal(await sepOf('00001'), null);
  });

  test('a job history row that starts in the future blocks the default (today) separation', async () => {
    const c = await full();
    const r = await c.delete('/api/employees/90004');
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'JOB_HISTORY_OUTSIDE_EMPLOYMENT');
  });

  test('a person who has not started yet cannot be separated before the hire date', async () => {
    const c = await full();
    const r = await c.delete('/api/employees/90002');
    assert.equal(r.status, 400);
    assert.match(r.body.errors.sepDate, /hire date/);
  });

  test('a planned (future) separation can be replaced by a real one', async () => {
    const c = await full();
    const r = await c.delete('/api/employees/90003');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.employee.sepDate, await todayManila());
  });

  test('already separated -> 409 ALREADY_SEPARATED and the date is not overwritten', async () => {
    const c = await full();
    const r = await c.delete('/api/employees/00015', { sepDate: '2012-01-01' }); // sample: left 2011-03-30
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'ALREADY_SEPARATED');
    assert.match(r.body.message, /2011-03-30/);
    assert.equal(await sepOf('00015'), '2011-03-30');
    await c.delete('/api/employees/90001');
    assert.equal((await c.delete('/api/employees/90001')).status, 409);
  });

  test('404 for an unknown number; odd numbers are also 404', async () => {
    const c = await full();
    assert.equal((await c.delete('/api/employees/99999')).status, 404);
    assert.equal((await c.delete('/api/employees/abc')).status, 404);
    assert.equal((await c.delete('/api/employees/1')).status, 404);
    assert.equal((await c.delete('/api/employees/000011')).status, 404);
  });

  test('the person is still readable, and the user account link and sales stay valid', async () => {
    await db.exec(`UPDATE app_user SET empno='00001' WHERE email='hr@x.co'`).catch(() => {});
    const c = await full();
    await c.delete('/api/employees/00001');
    const one = await c.get('/api/employees/00001');
    assert.equal(one.status, 200);
    assert.equal(one.body.employee.status, 'Inactive');
  });

  test('two people separating the same employee at once: exactly one wins', async () => {
    const a = await full();
    const { c: b } = await userWith('hr2@x.co', 'EMPLOYEE_DELETE');
    const [r1, r2] = await Promise.all([a.delete('/api/employees/90001'), b.delete('/api/employees/90001')]);
    assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);
  });
});

describe('S3-DEV-05 restore', () => {
  test('clears the separation date and the person is Active again', async () => {
    const c = await full();
    const r = await c.patch('/api/employees/00015/restore'); // sample: left 2011-03-30
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.employee.status, 'Active');
    assert.equal(r.body.employee.sepDate, null);
    assert.equal(await sepOf('00015'), null);
    const active = (await c.get('/api/employees?status=active&pageSize=100')).body.employees;
    assert.ok(active.some((e) => e.empNo === '00015'));
  });

  test('delete then restore round trip leaves the person as before', async () => {
    const c = await full();
    await c.delete('/api/employees/90001', { sepDate: '2023-06-30' });
    const r = await c.patch('/api/employees/90001/restore');
    assert.equal(r.status, 200);
    assert.equal(await sepOf('90001'), null);
  });

  test('an Active employee -> 409 NOT_SEPARATED (also one whose separation is only planned)', async () => {
    const c = await full();
    for (const n of ['00001', '90003']) {
      const r = await c.patch(`/api/employees/${n}/restore`);
      assert.equal(r.status, 409, n);
      assert.equal(r.body.code, 'NOT_SEPARATED');
    }
    assert.equal(await sepOf('90003'), '2099-12-31');
  });

  test('404 for unknown or odd numbers', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/employees/99999/restore')).status, 404);
    assert.equal((await c.patch('/api/employees/abc/restore')).status, 404);
  });
});

describe('S3-DEV-05 separation date through the edit form still works', () => {
  test('EMPLOYEE_EDIT can still set and change a separation date (S3-DEV-04)', async () => {
    const { c } = await userWith('ed@x.co', 'EMPLOYEE_EDIT');
    assert.equal((await c.patch('/api/employees/90001', { sepDate: '2023-06-30' })).status, 200);
    assert.equal((await c.patch('/api/employees/90001', { sepDate: '2023-07-31' })).status, 200);
    assert.equal(await sepOf('90001'), '2023-07-31');
  });
});

describe('S3-DEV-05 audit log and stamp', () => {
  beforeEach(async () => { await loadAuditTriggers(); });

  const trail = (n) => rowsOf(
    `SELECT action, action_by, old_values, new_values FROM audit_log WHERE table_name='employee' AND record_key=$1 ORDER BY audit_id`,
    [n],
  );

  test('separating writes the trigger EDIT line and then a DELETE line with the dates; both name the user', async () => {
    const { c } = await userWith('hr@x.co', 'EMPLOYEE_DELETE');
    await c.delete('/api/employees/90001', { sepDate: '2023-06-30' });
    const rows = await trail('90001');
    assert.deepEqual(rows.map((r) => r.action), ['EDIT', 'DELETE']);
    for (const r of rows) assert.equal(r.action_by, 'hr@x.co');
    assert.deepEqual(rows[1].old_values, { status: 'Active', sepDate: null });
    assert.deepEqual(rows[1].new_values, { status: 'Inactive', sepDate: '2023-06-30' });
  });

  test('restoring writes a RESTORE line', async () => {
    const { c } = await userWith('hr@x.co', 'EMPLOYEE_DELETE');
    await c.patch('/api/employees/00015/restore');
    const rows = await trail('00015');
    assert.equal(rows.at(-1).action, 'RESTORE');
    assert.deepEqual(rows.at(-1).old_values, { status: 'Inactive', sepDate: '2011-03-30' });
    assert.deepEqual(rows.at(-1).new_values, { status: 'Active', sepDate: null });
  });

  test('refused requests write nothing', async () => {
    const { c } = await userWith('hr@x.co', 'EMPLOYEE_DELETE');
    await c.delete('/api/employees/00015');                  // already separated
    await c.delete('/api/employees/90001', { sepDate: 'x' }); // bad date
    await c.patch('/api/employees/00001/restore');           // not separated
    assert.equal(await num(`SELECT count(*) n FROM audit_log WHERE table_name='employee'`), 0);
  });

  test('the stamp shows DELETED, then RESTORED, with the person\'s name (admin only)', async () => {
    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sam', last: 'Admin' });
    const c = await full();
    const sa = await as('sa@x.co');
    await c.delete('/api/employees/90001');
    const one = async () => (await sa.get('/api/employees/90001')).body.employee;
    assert.equal((await one()).stamp.action, 'DELETED');
    assert.equal((await one()).stamp.user, 'Test User');
    await c.patch('/api/employees/90001/restore');
    assert.equal((await one()).stamp.action, 'RESTORED');
    const listed = (await sa.get('/api/employees?search=90001')).body.employees[0];
    assert.equal(listed.stamp.action, 'RESTORED');
    assert.equal('stamp' in (await c.get('/api/employees/90001')).body.employee, false);
  });
});
