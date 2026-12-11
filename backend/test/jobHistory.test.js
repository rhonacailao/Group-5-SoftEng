import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables(); // Karla's real employee, job, department and jobHistory tables + sample rows
  await db.exec(`
    INSERT INTO employee VALUES ('90001','Nojob','Nico','M','1990-01-01','2020-01-01',NULL);        -- no history yet
    INSERT INTO employee VALUES ('90002','Gone','Gina','F','1990-01-01','2020-01-01','2021-06-30');  -- separated
    INSERT INTO employee VALUES ('90003','Futuro','Fred','M','1995-01-01','2099-01-01',NULL);       -- starts in the future
    INSERT INTO jobhistory VALUES ('90002','CLK1','2020-01-01',20000,'WHS');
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
const full = () => userWith('hr@x.co', 'JOB_HISTORY_VIEW', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE').then((x) => x.c);
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const num = async (sql, params = []) => Number((await rowsOf(sql, params))[0].n);
const countFor = (n) => num('SELECT count(*) n FROM jobhistory WHERE empno=$1', [n]);
const url = (n, id = '') => `/api/employees/${n}/job-history${id ? `/${id}` : ''}`;

const valid = () => ({ jobCode: 'PR1', deptCode: 'IT', effDate: '2021-03-01', salary: 30000 });

describe('S3-DEV-06 access', () => {
  test('every route needs a login', async () => {
    const a = anon();
    assert.equal((await a.get(url('00001'))).status, 401);
    assert.equal((await a.get(url('00001', 'PR1_2010-05-11'))).status, 401);
    assert.equal((await a.post(url('00001'), valid())).status, 401);
    assert.equal((await a.patch(url('00001', 'PR1_2010-05-11'), { salary: 1 })).status, 401);
    assert.equal((await a.delete(url('00001', 'PR1_2010-05-11'))).status, 401);
  });

  test('each right does only its own action', async () => {
    const view = await userWith('v@x.co', 'JOB_HISTORY_VIEW');
    const add = await userWith('a@x.co', 'JOB_HISTORY_ADD');
    const edit = await userWith('e@x.co', 'JOB_HISTORY_EDIT');
    const del = await userWith('d@x.co', 'JOB_HISTORY_DELETE');
    const rec = 'PR1_2010-05-11';
    // reading needs VIEW and nothing else
    assert.equal((await view.c.get(url('00001'))).status, 200);
    for (const u of [add, edit, del]) {
      assert.equal((await u.c.get(url('00001'))).status, 403);
      assert.equal((await u.c.get(url('00001', rec))).status, 403);
    }
    // writing: one right, one action
    assert.equal((await view.c.post(url('90001'), valid())).status, 403);
    assert.equal((await edit.c.post(url('90001'), valid())).status, 403);
    assert.equal((await del.c.post(url('90001'), valid())).status, 403);
    assert.equal((await view.c.patch(url('00001', rec), { salary: 1 })).status, 403);
    assert.equal((await add.c.patch(url('00001', rec), { salary: 1 })).status, 403);
    assert.equal((await view.c.delete(url('00001', rec))).status, 403);
    assert.equal((await edit.c.delete(url('00001', rec))).status, 403);
    assert.equal((await add.c.post(url('90001'), valid())).status, 201);
    assert.equal((await edit.c.patch(url('00001', rec), { salary: 49000 })).status, 200);
    assert.equal((await del.c.delete(url('00001', rec))).status, 200);
  });

  test('other Human Resources rights (employee, job, department) do not open job history', async () => {
    const { c } = await userWith('o@x.co', 'EMPLOYEE_ADD', 'EMPLOYEE_EDIT', 'EMPLOYEE_DELETE', 'JOB_ADD', 'DEPARTMENT_ADD');
    assert.equal((await c.get(url('00001'))).status, 403);
    assert.equal((await c.post(url('90001'), valid())).status, 403);
  });

  test('admin without the right is refused; superadmin is allowed', async () => {
    await seedUser({ email: 'adm@x.co', role: 'admin' });
    await seedUser({ email: 'sup@x.co', role: 'superadmin' });
    assert.equal((await (await as('adm@x.co')).get(url('00001'))).status, 403);
    assert.equal((await (await as('sup@x.co')).get(url('00001'))).status, 200);
  });

  test('a right taken away stops working on the next request', async () => {
    const { id, c } = await userWith('rm@x.co', 'JOB_HISTORY_VIEW');
    assert.equal((await c.get(url('00001'))).status, 200);
    await db.query(`UPDATE user_permission SET status='Inactive', deleted_at=now() WHERE user_id=$1`, [id]);
    assert.equal((await c.get(url('00001'))).status, 403);
  });
});

describe('S3-DEV-06 salary visibility', () => {
  test('only JOB_HISTORY_VIEW (or superadmin) ever sees a salary', async () => {
    const viewer = await userWith('v@x.co', 'JOB_HISTORY_VIEW');
    const list = await viewer.c.get(url('00001'));
    assert.deepEqual(list.body.items.map((r) => r.salary), [50000, 48000]);
    assert.equal((await viewer.c.get(url('00001', 'PR1_2010-05-11'))).body.record.salary, 48000);

    // ADD / EDIT / DELETE without VIEW: the answer holds no salary
    const writer = await userWith('w@x.co', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE');
    const made = await writer.c.post(url('90001'), valid());
    assert.equal(made.status, 201);
    assert.equal('salary' in made.body.record, false);
    assert.doesNotMatch(JSON.stringify(made.body), /30000/);
    const edited = await writer.c.patch(url('90001', made.body.record.code), { salary: 31000 });
    assert.equal('salary' in edited.body.record, false);
    const unchanged = await writer.c.patch(url('90001', made.body.record.code), { salary: 31000 });
    assert.equal('salary' in unchanged.body.record, false);
    const gone = await writer.c.delete(url('90001', made.body.record.code));
    assert.equal('salary' in gone.body.record, false);

    // with VIEW as well, the answer carries it
    const both = await userWith('b@x.co', 'JOB_HISTORY_VIEW', 'JOB_HISTORY_ADD');
    assert.equal((await both.c.post(url('90001'), valid())).body.record.salary, 30000);

    await seedUser({ email: 'sup@x.co', role: 'superadmin' });
    assert.equal((await (await as('sup@x.co')).get(url('00001'))).body.items[0].salary, 50000);
  });

  test('the employee list and employee page never carry a salary', async () => {
    const { c } = await userWith('v@x.co', 'JOB_HISTORY_VIEW');
    assert.doesNotMatch(JSON.stringify((await c.get('/api/employees?status=all&pageSize=100')).body), /salary|48000|50000/i);
    assert.doesNotMatch(JSON.stringify((await c.get('/api/employees/00001')).body), /salary|48000|50000/i);
  });
});

describe('S3-DEV-06 list and view', () => {
  test('newest first, with Current / Past / Upcoming and the record id', async () => {
    const c = await full();
    await c.post(url('00001'), { jobCode: 'MGR', deptCode: 'EXC', effDate: '2099-01-01', salary: 90000 });
    const r = await c.get(url('00001'));
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 3);
    assert.deepEqual(r.body.items.map((i) => [i.code, i.state]), [
      ['MGR_2099-01-01', 'Upcoming'], ['PR2_2010-12-01', 'Current'], ['PR1_2010-05-11', 'Past'],
    ]);
    assert.deepEqual(r.body.items[1], {
      code: 'PR2_2010-12-01', empNo: '00001', jobCode: 'PR2', jobDesc: 'Programmer 2',
      deptCode: 'IT', deptName: 'Information Tech', effDate: '2010-12-01', state: 'Current', salary: 50000,
    });
  });

  test('an employee with no history gets an empty list; a person who has not started yet works too', async () => {
    const c = await full();
    assert.deepEqual((await c.get(url('90001'))).body.items, []);
    assert.equal((await c.get(url('90003'))).status, 200);
  });

  test('one record by id (lower case accepted); 404s for unknown employee, record or odd ids', async () => {
    const c = await full();
    assert.equal((await c.get(url('00001', 'pr2_2010-12-01'))).body.record.jobCode, 'PR2');
    assert.equal((await c.get(url('99999'))).status, 404);
    assert.equal((await c.get(url('abc'))).status, 404);
    assert.equal((await c.get(url('00001', 'PR9_2010-12-01'))).status, 404);
    assert.equal((await c.get(url('00001', 'PR2_2010-12-02'))).status, 404);
    for (const bad of ['PR2', 'PR2_2010-13-01', 'PR2_2010-02-30', 'P_2010-12-01', 'TOOLONG_2010-12-01', 'PR2__2010-12-01']) {
      assert.equal((await c.get(url('00001', bad))).status, 404, bad);
    }
    // a record of ANOTHER employee is not found under this one
    assert.equal((await c.get(url('00003', 'PR1_2010-05-11'))).status, 404);
  });
});

describe('S3-DEV-06 add', () => {
  test('creates a record (201), codes upper-cased, salary shown', async () => {
    const c = await full();
    const r = await c.post(url('90001'), { jobCode: 'pr1', deptCode: 'it', effDate: '2021-03-01', salary: '30000.50' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(r.body.record, {
      code: 'PR1_2021-03-01', empNo: '90001', jobCode: 'PR1', jobDesc: 'Programmer 1',
      deptCode: 'IT', deptName: 'Information Tech', effDate: '2021-03-01', state: 'Past', salary: 30000.5,
    });
    assert.equal(await countFor('90001'), 1);
  });

  test('a promotion and a transfer: new job, new department, later date', async () => {
    const c = await full();
    assert.equal((await c.post(url('00005'), { jobCode: 'MGR', deptCode: 'BR1', effDate: '2012-01-01', salary: 45000 })).status, 201); // promotion
    assert.equal((await c.post(url('00005'), { jobCode: 'MGR', deptCode: 'WHS', effDate: '2013-01-01', salary: 45000 })).status, 201); // transfer
    const first = (await c.get(url('00005'))).body.items[0];
    assert.equal(first.deptCode, 'WHS');
    assert.equal(first.state, 'Current');
  });

  test('a future effective date is allowed and is Upcoming; today counts as Current', async () => {
    const c = await full();
    const f = await c.post(url('90001'), { ...valid(), effDate: '2099-05-05' });
    assert.equal(f.body.record.state, 'Upcoming');
    const today = (await rowsOf(`SELECT to_char((now() AT TIME ZONE 'Asia/Manila')::date,'YYYY-MM-DD') d`))[0].d;
    await c.post(url('90001'), { ...valid(), jobCode: 'PR2', effDate: today });
    const items = (await c.get(url('90001'))).body.items;
    assert.equal(items.find((i) => i.effDate === today).state, 'Current');
  });

  const bad = [
    ['empty body', {}, ['jobCode', 'deptCode', 'effDate', 'salary']],
    ['job too short', { ...valid(), jobCode: 'P' }, ['jobCode']],
    ['job with symbol', { ...valid(), jobCode: 'P-1' }, ['jobCode']],
    ['job not a string', { ...valid(), jobCode: 5 }, ['jobCode']],
    ['unknown job', { ...valid(), jobCode: 'ZZZZ' }, ['jobCode']],
    ['department too long', { ...valid(), deptCode: 'ABCDE' }, ['deptCode']],
    ['unknown department', { ...valid(), deptCode: 'ZZZ' }, ['deptCode']],
    ['no department', { ...valid(), deptCode: undefined }, ['deptCode']],
    ['date not a date', { ...valid(), effDate: 'soon' }, ['effDate']],
    ['impossible date', { ...valid(), effDate: '2021-02-30' }, ['effDate']],
    ['date with time', { ...valid(), effDate: '2021-03-01T00:00:00Z' }, ['effDate']],
    ['date a number', { ...valid(), effDate: 20210301 }, ['effDate']],
    ['no salary', { ...valid(), salary: undefined }, ['salary']],
    ['salary blank', { ...valid(), salary: '' }, ['salary']],
    ['salary negative', { ...valid(), salary: -1 }, ['salary']],
    ['salary text', { ...valid(), salary: 'abc' }, ['salary']],
    ['salary with comma', { ...valid(), salary: '50,000' }, ['salary']],
    ['salary exponent', { ...valid(), salary: '1e5' }, ['salary']],
    ['salary 3 decimals', { ...valid(), salary: 100.123 }, ['salary']],
    ['salary too large', { ...valid(), salary: 100000000 }, ['salary']],
    ['salary a list', { ...valid(), salary: [1] }, ['salary']],
    ['salary null', { ...valid(), salary: null }, ['salary']],
  ];
  for (const [label, body, fields] of bad) {
    test(`rejects: ${label} (400, nothing saved)`, async () => {
      const c = await full();
      const before = await countFor('90001');
      const r = await c.post(url('90001'), body);
      assert.equal(r.status, 400, JSON.stringify(r.body));
      assert.deepEqual(Object.keys(r.body.errors).sort(), fields.sort());
      assert.equal(await countFor('90001'), before);
    });
  }

  test('a body that is a list or text is refused with field errors, not a crash', async () => {
    const c = await full();
    assert.equal((await c.post(url('90001'), [1, 2])).status, 400);
    assert.equal((await c.post(url('90001'), 'x')).status, 400);
  });

  test('salary 0 and the largest value are fine; 2-decimal strings are kept exactly', async () => {
    const c = await full();
    assert.equal((await c.post(url('90001'), { ...valid(), effDate: '2021-01-01', salary: 0 })).status, 201);
    assert.equal((await c.post(url('90001'), { ...valid(), effDate: '2021-01-02', salary: 99999999.99 })).body.record.salary, 99999999.99);
    assert.equal((await c.post(url('90001'), { ...valid(), effDate: '2021-01-03', salary: '0.10' })).body.record.salary, 0.1);
  });

  test('404 for an unknown employee (nothing saved)', async () => {
    const c = await full();
    assert.equal((await c.post(url('99999'), valid())).status, 404);
    assert.equal((await c.post(url('abc'), valid())).status, 404);
  });

  test('before the hire date -> 409; the hire date itself is fine', async () => {
    const c = await full();
    const r = await c.post(url('90001'), { ...valid(), effDate: '2019-12-31' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'JOB_HISTORY_OUTSIDE_EMPLOYMENT');
    assert.match(r.body.errors.effDate, /2020-01-01/);
    assert.equal((await c.post(url('90001'), { ...valid(), effDate: '2020-01-01' })).status, 201);
  });

  test('after the separation date -> 409; on the separation date is fine', async () => {
    const c = await full();
    const r = await c.post(url('90002'), { ...valid(), effDate: '2021-07-01' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'JOB_HISTORY_OUTSIDE_EMPLOYMENT');
    assert.equal((await c.post(url('90002'), { ...valid(), effDate: '2021-06-30' })).status, 201);
  });

  test('an employee who has not started yet cannot get a record before the hire date', async () => {
    const c = await full();
    assert.equal((await c.post(url('90003'), { ...valid(), effDate: '2020-01-01' })).status, 409);
    assert.equal((await c.post(url('90003'), { ...valid(), effDate: '2099-01-01' })).status, 201);
  });

  test('the same effective date twice is refused, even with another job (409 DATE_TAKEN)', async () => {
    const c = await full();
    await c.post(url('90001'), valid());
    for (const jobCode of ['PR1', 'PR2']) {
      const r = await c.post(url('90001'), { ...valid(), jobCode });
      assert.equal(r.status, 409, jobCode);
      assert.equal(r.body.code, 'DATE_TAKEN');
      assert.ok(r.body.errors.effDate);
    }
    assert.equal(await countFor('90001'), 1);
    // another employee may use the same date
    assert.equal((await c.post(url('00001'), { ...valid(), effDate: '2021-03-01' })).status, 201);
  });

  test('two people adding the same date at once: exactly one wins', async () => {
    const a = await full();
    const { c: b } = await userWith('hr2@x.co', 'JOB_HISTORY_ADD');
    const results = await Promise.all([
      a.post(url('90001'), { ...valid(), jobCode: 'PR1' }),
      b.post(url('90001'), { ...valid(), jobCode: 'PR2' }),
      a.post(url('90001'), { ...valid(), jobCode: 'MGR' }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
    assert.equal(await countFor('90001'), 1);
  });
});

describe('S3-DEV-06 edit', () => {
  const REC = 'PR2_2010-12-01'; // 00001: PR2, IT, 50000

  test('changes salary and department only', async () => {
    const c = await full();
    const r = await c.patch(url('00001', REC), { salary: '52000.25', deptCode: 'EXC' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.record.salary, 52000.25);
    assert.equal(r.body.record.deptCode, 'EXC');
    assert.equal(r.body.record.code, REC);
  });

  test('can correct the job and the effective date; the record id follows', async () => {
    const c = await full();
    const r = await c.patch(url('00001', REC), { jobCode: 'MGR', effDate: '2011-01-15' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.record.code, 'MGR_2011-01-15');
    assert.equal((await c.get(url('00001', REC))).status, 404);
    assert.equal((await c.get(url('00001', 'MGR_2011-01-15'))).status, 200);
    assert.equal(await countFor('00001'), 2);
  });

  test('only what is sent changes', async () => {
    const c = await full();
    await c.patch(url('00001', REC), { salary: 51000 });
    const r = (await c.get(url('00001', REC))).body.record;
    assert.equal(r.jobCode, 'PR2');
    assert.equal(r.deptCode, 'IT');
    assert.equal(r.effDate, '2010-12-01');
  });

  const bad = [
    ['empty body', {}, 'form'],
    ['only unknown fields', { colour: 'red' }, 'form'],
    ['bad salary', { salary: -5 }, 'salary'],
    ['blank salary', { salary: '' }, 'salary'],
    ['bad date', { effDate: '2010-02-30' }, 'effDate'],
    ['unknown job', { jobCode: 'ZZZZ' }, 'jobCode'],
    ['unknown department', { deptCode: 'ZZZ' }, 'deptCode'],
    ['blank department', { deptCode: '' }, 'deptCode'],
  ];
  for (const [label, body, field] of bad) {
    test(`rejects: ${label} (400, nothing changed)`, async () => {
      const c = await full();
      const r = await c.patch(url('00001', REC), body);
      assert.equal(r.status, 400, JSON.stringify(r.body));
      assert.ok(r.body.errors[field]);
      assert.equal((await c.get(url('00001', REC))).body.record.salary, 50000);
    });
  }

  test('moving onto a date the person already uses -> 409; keeping its own date is fine', async () => {
    const c = await full();
    const r = await c.patch(url('00001', REC), { effDate: '2010-05-11' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'DATE_TAKEN');
    assert.equal((await c.patch(url('00001', REC), { effDate: '2010-12-01', salary: 50500 })).status, 200);
  });

  test('moving outside the time the person worked here -> 409', async () => {
    const c = await full();
    const early = await c.patch(url('00001', REC), { effDate: '2010-05-10' }); // hired 2010-05-11
    assert.equal(early.status, 409);
    assert.equal(early.body.code, 'JOB_HISTORY_OUTSIDE_EMPLOYMENT');
    const late = await c.patch(url('90002', 'CLK1_2020-01-01'), { effDate: '2021-07-01' }); // left 2021-06-30
    assert.equal(late.status, 409);
  });

  test('404 for unknown record, unknown employee or a record of someone else', async () => {
    const c = await full();
    assert.equal((await c.patch(url('00001', 'PR2_2010-12-02'), { salary: 1 })).status, 404);
    assert.equal((await c.patch(url('99999', REC), { salary: 1 })).status, 404);
    assert.equal((await c.patch(url('00003', 'PR1_2010-05-11'), { salary: 1 })).status, 404);
    assert.equal((await c.patch(url('00001', 'bad'), { salary: 1 })).status, 404);
  });

  test('an unchanged save changes nothing (still 200)', async () => {
    const c = await full();
    const r = await c.patch(url('00001', REC), { salary: 50000, jobCode: 'pr2', deptCode: 'it', effDate: '2010-12-01' });
    assert.equal(r.status, 200);
    assert.equal(r.body.record.salary, 50000);
  });
});

describe('S3-DEV-06 delete', () => {
  test('removes the record for good; the employee stays and Current moves back', async () => {
    const c = await full();
    const r = await c.delete(url('00001', 'PR2_2010-12-01'));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.record.code, 'PR2_2010-12-01');
    assert.equal(await countFor('00001'), 1);
    assert.equal(await num(`SELECT count(*) n FROM employee WHERE empno='00001'`), 1);
    assert.equal((await c.get(url('00001'))).body.items[0].state, 'Current');
    assert.equal((await c.get(url('00001'))).body.items[0].jobCode, 'PR1');
  });

  test('the last record can be deleted too, leaving a person with no job history', async () => {
    const c = await full();
    assert.equal((await c.delete(url('90002', 'CLK1_2020-01-01'))).status, 200);
    assert.deepEqual((await c.get(url('90002'))).body.items, []);
  });

  test('deleting twice is 404 the second time; unknown things are 404', async () => {
    const c = await full();
    assert.equal((await c.delete(url('00001', 'PR1_2010-05-11'))).status, 200);
    assert.equal((await c.delete(url('00001', 'PR1_2010-05-11'))).status, 404);
    assert.equal((await c.delete(url('99999', 'PR1_2010-05-11'))).status, 404);
    assert.equal((await c.delete(url('00001', 'nope'))).status, 404);
    assert.equal((await c.delete(url('00003', 'PR1_2010-05-11'))).status, 404);
  });

  test('can be added again after a delete', async () => {
    const c = await full();
    await c.delete(url('00001', 'PR2_2010-12-01'));
    assert.equal((await c.post(url('00001'), { jobCode: 'PR2', deptCode: 'IT', effDate: '2010-12-01', salary: 50000 })).status, 201);
  });
});

describe('S3-DEV-06 audit log and stamp', () => {
  beforeEach(async () => { await loadAuditTriggers(); });

  const trail = (key) => rowsOf(
    `SELECT action, action_by, old_values, new_values FROM audit_log WHERE table_name='jobhistory' AND record_key=$1 ORDER BY audit_id`,
    [key],
  );

  test('add, edit and delete each leave a line with the user who did it, and never a salary', async () => {
    const c = await full();
    const made = await c.post(url('90001'), valid());
    await c.patch(url('90001', made.body.record.code), { salary: 31000 });
    await c.delete(url('90001', made.body.record.code));
    const rows = await trail('90001|PR1|2021-03-01');
    assert.deepEqual(rows.map((r) => r.action), ['ADD', 'EDIT', 'DELETE']);
    for (const r of rows) assert.equal(r.action_by, 'hr@x.co');
    assert.doesNotMatch(JSON.stringify(await rowsOf(`SELECT * FROM audit_log WHERE table_name='jobhistory'`)), /31000|30000/);
  });

  test('moving the job or date writes a line under the NEW key as well', async () => {
    const c = await full();
    await c.patch(url('00001', 'PR2_2010-12-01'), { effDate: '2011-02-02' });
    const under = await trail('00001|PR2|2011-02-02');
    assert.equal(under.length, 1);
    assert.equal(under[0].action, 'EDIT');
    assert.deepEqual(under[0].old_values, { jobCode: 'PR2', effDate: '2010-12-01' });
    assert.deepEqual(under[0].new_values, { jobCode: 'PR2', effDate: '2011-02-02' });
    assert.equal((await trail('00001|PR2|2010-12-01')).length, 1); // the trigger's line under the old key
  });

  test('an unchanged save and refused requests write nothing', async () => {
    const c = await full();
    await c.patch(url('00001', 'PR2_2010-12-01'), { salary: 50000 });
    await c.post(url('90001'), { ...valid(), salary: -1 });
    await c.post(url('90001'), { ...valid(), effDate: '2019-01-01' });
    await c.delete(url('00001', 'PR2_2010-12-02'));
    assert.equal(await num(`SELECT count(*) n FROM audit_log WHERE table_name='jobhistory'`), 0);
  });

  test('only the superadmin sees the stamp (a normal user and an admin do not)', async () => {
    const c = await full();
    assert.equal('stamp' in (await c.get(url('00001'))).body.items[0], false);

    const adminId = await seedUser({ email: 'adm@x.co', role: 'admin', first: 'Ada', last: 'Min' });
    await give(adminId, 'JOB_HISTORY_VIEW');
    const admin = await as('adm@x.co');
    assert.equal('stamp' in (await admin.get(url('00001'))).body.items[0], false); // an admin does not
    assert.equal('stamp' in (await admin.get(url('00001', 'PR2_2010-12-01'))).body.record, false);

    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sue', last: 'Boss' });
    const sup = await as('sa@x.co');
    const before = (await sup.get(url('00001'))).body.items[0];
    assert.equal(before.stamp.action, 'CREATED'); // sample data
    await c.patch(url('00001', 'PR2_2010-12-01'), { salary: 51000 });
    const after = (await sup.get(url('00001', 'PR2_2010-12-01'))).body.record;
    assert.equal(after.stamp.action, 'EDITED');
    assert.equal(after.stamp.user, 'Test User');
    // a moved record keeps its stamp
    await c.patch(url('00001', 'PR2_2010-12-01'), { effDate: '2011-02-02' });
    assert.equal((await sup.get(url('00001', 'PR2_2011-02-02'))).body.record.stamp.action, 'EDITED');
  });
});

describe('S3-DEV-06 fits the employee rules of S3-DEV-04 and S3-DEV-05', () => {
  test('the hire date can no longer be moved past a record added here (DEV-04 guard)', async () => {
    const hr = await full();
    await hr.post(url('90001'), { ...valid(), effDate: '2020-06-01' });
    const { c: editor } = await userWith('ed@x.co', 'EMPLOYEE_EDIT');
    assert.equal((await editor.patch('/api/employees/90001', { hireDate: '2020-07-01' })).status, 409);
  });

  test('a record dated after "today" blocks separating the person now (DEV-05 guard)', async () => {
    const hr = await full();
    await hr.post(url('90001'), { ...valid(), effDate: '2099-01-01' });
    const { c: deleter } = await userWith('dl@x.co', 'EMPLOYEE_DELETE');
    assert.equal((await deleter.delete('/api/employees/90001')).status, 409);
  });

  test('Karla\'s guard still refuses a real delete of an employee that has job history', async () => {
    await assert.rejects(() => db.query(`DELETE FROM employee WHERE empno='00001'`));
  });
});
