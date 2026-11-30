import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables(); // Karla's real employee + job + department + jobHistory tables and sample rows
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
const viewer = () => userWith('v@x.co', 'EMPLOYEE_EDIT').then((x) => x.c);
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const num = async (sql, params = []) => Number((await rowsOf(sql, params))[0].n);
const TODAY = `(now() AT TIME ZONE 'Asia/Manila')::date`;

describe('S3-DEV-03 access', () => {
  test('needs a login', async () => assert.equal((await anon().get('/api/employees')).status, 401));

  test('a user with no Human Resources right is refused', async () => {
    const { c } = await userWith('none@x.co', 'PRODUCT_ADD');
    assert.equal((await c.get('/api/employees')).status, 403);
  });

  test('every one of the 13 Human Resources rights opens the list', async () => {
    const codes = [
      'JOB_ADD', 'JOB_EDIT', 'JOB_DELETE', 'DEPARTMENT_ADD', 'DEPARTMENT_EDIT', 'DEPARTMENT_DELETE',
      'EMPLOYEE_ADD', 'EMPLOYEE_EDIT', 'EMPLOYEE_DELETE',
      'JOB_HISTORY_VIEW', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE',
    ];
    for (const [i, code] of codes.entries()) {
      const { c } = await userWith(`u${i}@x.co`, code);
      assert.equal((await c.get('/api/employees')).status, 200, code);
    }
  });

  test('superadmin may open it without any right', async () => {
    await seedUser({ email: 'sa@x.co', role: 'superadmin' });
    assert.equal((await (await as('sa@x.co')).get('/api/employees')).status, 200);
  });

  test('an admin with no HR right is refused (admin grants no module rights)', async () => {
    await seedUser({ email: 'ad@x.co', role: 'admin' });
    assert.equal((await (await as('ad@x.co')).get('/api/employees')).status, 403);
  });

  test('a viewer cannot delete or restore (needs EMPLOYEE_DELETE, S3-DEV-05)', async () => {
    const c = await viewer();
    assert.equal((await c.delete('/api/employees/00001')).status, 403);
    assert.equal((await c.patch('/api/employees/00001/restore')).status, 403);
  });
});

describe('S3-DEV-03 list', () => {
  test('returns active employees ordered by last name, first name, number', async () => {
    const c = await viewer();
    const r = await c.get('/api/employees?pageSize=100');
    assert.equal(r.status, 200);
    const active = await num(`SELECT count(*) n FROM employee WHERE sepdate IS NULL OR sepdate > ${TODAY}`);
    assert.equal(r.body.total, active);
    assert.equal(r.body.employees.length, active);
    assert.ok(r.body.employees.every((e) => e.status === 'Active'));
    const expected = (await rowsOf(
      `SELECT empno FROM employee WHERE sepdate IS NULL OR sepdate > ${TODAY} ORDER BY lastname, firstname, empno`,
    )).map((x) => x.empno);
    assert.deepEqual(r.body.employees.map((e) => e.empNo), expected);
  });

  test('an employee row has the fields the screen shows', async () => {
    const c = await viewer();
    const r = await c.get('/api/employees?search=00001');
    assert.equal(r.body.total, 1);
    const e = r.body.employees[0];
    assert.equal(e.code, '00001');
    assert.equal(e.empNo, '00001');
    assert.equal(e.lastName, 'Smith');
    assert.equal(e.firstName, 'John');
    assert.equal(e.gender, 'M');
    assert.equal(e.birthDate, '1985-02-20');
    assert.equal(e.hireDate, '2010-05-11');
    assert.equal(e.sepDate, null);
    assert.equal(e.status, 'Active');
    assert.deepEqual(r.body.items, r.body.employees);
  });

  test('shows the CURRENT job and department, and never a salary', async () => {
    const c = await viewer();
    const e = (await c.get('/api/employees?search=00001')).body.employees[0];
    // 00001 was PR1 from 2010-05-11 and PR2 from 2010-12-01 (both in IT): PR2 is the current one
    assert.equal(e.currentJob.jobCode, 'PR2');
    assert.equal(e.currentJob.deptCode, 'IT');
    assert.equal(e.currentJob.effectiveDate, '2010-12-01');
    assert.ok(e.currentJob.jobDesc.length > 0);
    assert.ok(e.currentJob.deptName.length > 0);
    assert.equal(JSON.stringify(e).includes('salary'), false);
    assert.equal(JSON.stringify(e).toLowerCase().includes('50000'), false);
  });

  test('a job that starts in the future is not the current job yet', async () => {
    await db.query(`INSERT INTO jobhistory (empno, jobcode, effdate, salary, deptcode) VALUES ('00001','VP', ${TODAY} + 30, 90000, 'EXC')`);
    const c = await viewer();
    const e = (await c.get('/api/employees?search=00001')).body.employees[0];
    assert.equal(e.currentJob.jobCode, 'PR2');
    assert.equal(e.currentJob.deptCode, 'IT');
  });

  test('an employee with no job history is listed with currentJob null', async () => {
    await db.query(`INSERT INTO employee VALUES ('99999','Zed','Zoe','F','1990-01-01','2020-01-01',NULL)`);
    const c = await viewer();
    const e = (await c.get('/api/employees?search=99999')).body.employees[0];
    assert.equal(e.currentJob, null);
    assert.equal(e.status, 'Active');
  });

  test('paging: pageSize and page slice the list, total stays the same', async () => {
    const c = await viewer();
    const all = (await c.get('/api/employees?pageSize=100')).body;
    const p1 = (await c.get('/api/employees?pageSize=5&page=1')).body;
    const p2 = (await c.get('/api/employees?pageSize=5&page=2')).body;
    assert.equal(p1.employees.length, 5);
    assert.equal(p1.total, all.total);
    assert.deepEqual(p1.employees.map((e) => e.empNo), all.employees.slice(0, 5).map((e) => e.empNo));
    assert.deepEqual(p2.employees.map((e) => e.empNo), all.employees.slice(5, 10).map((e) => e.empNo));
    assert.equal(p2.page, 2);
    assert.equal(p2.pageSize, 5);
  });

  test('a page past the end is empty but still reports the total', async () => {
    const c = await viewer();
    const r = await c.get('/api/employees?page=999');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.employees, []);
    assert.ok(r.body.total > 0);
  });

  test('pageSize is capped at 100 and a bad page or pageSize falls back', async () => {
    const c = await viewer();
    assert.equal((await c.get('/api/employees?pageSize=5000')).body.pageSize, 100);
    assert.equal((await c.get('/api/employees?pageSize=abc&page=xyz')).body.pageSize, 20);
    assert.equal((await c.get('/api/employees?page=-4')).body.page, 1);
  });
});

describe('S3-DEV-03 status', () => {
  test('separated employees are Inactive and only show under inactive / all', async () => {
    const c = await viewer();
    const sep = await num(`SELECT count(*) n FROM employee WHERE sepdate <= ${TODAY}`);
    assert.ok(sep > 0, 'sample data has separated employees');
    const inactive = (await c.get('/api/employees?status=inactive&pageSize=100')).body;
    assert.equal(inactive.total, sep);
    assert.ok(inactive.employees.every((e) => e.status === 'Inactive' && e.sepDate));
    const zulueta = inactive.employees.find((e) => e.empNo === '00015');
    assert.equal(zulueta.sepDate, '2011-03-30');
    const active = (await c.get('/api/employees?pageSize=100')).body;
    assert.equal(active.employees.some((e) => e.empNo === '00015'), false);
    const all = (await c.get('/api/employees?status=all&pageSize=100')).body;
    assert.equal(all.total, active.total + inactive.total);
  });

  test('counts give the three tab numbers whatever tab is open', async () => {
    const c = await viewer();
    const a = (await c.get('/api/employees')).body.counts;
    const b = (await c.get('/api/employees?status=inactive')).body.counts;
    assert.deepEqual(a, b);
    assert.equal(a.all, a.active + a.inactive);
    assert.equal(a.all, await num('SELECT count(*) n FROM employee'));
  });

  test('a separation date in the future still counts as Active', async () => {
    await db.query(`UPDATE employee SET sepdate = ${TODAY} + 10 WHERE empno = '00001'`);
    const c = await viewer();
    const e = (await c.get('/api/employees?search=00001')).body.employees[0];
    assert.equal(e.status, 'Active');
  });

  test('a separation date of today is Inactive', async () => {
    await db.query(`UPDATE employee SET sepdate = ${TODAY} WHERE empno = '00001'`);
    const c = await viewer();
    const r = await c.get('/api/employees?search=00001');
    assert.equal(r.body.total, 0);
    assert.equal((await c.get('/api/employees?search=00001&status=inactive')).body.total, 1);
  });

  test('a bad status is a 400 on the status field', async () => {
    const c = await viewer();
    const r = await c.get('/api/employees?status=fired');
    assert.equal(r.status, 400);
    assert.ok(r.body.errors.status);
  });
});

describe('S3-DEV-03 search', () => {
  test('matches the last name, first name or number, ignoring case', async () => {
    const c = await viewer();
    const smiths = (await c.get('/api/employees?search=smith')).body.employees.map((e) => e.empNo);
    assert.deepEqual(smiths, ['00003', '00001']); // Smith, Jane then Smith, John
    assert.deepEqual((await c.get('/api/employees?search=OLIVE')).body.employees.map((e) => e.empNo), ['00013']);
    assert.deepEqual((await c.get('/api/employees?search=00013')).body.employees.map((e) => e.empNo), ['00013']);
  });

  test('matches a full name written either way round', async () => {
    const c = await viewer();
    assert.deepEqual((await c.get('/api/employees?search=John Smith')).body.employees.map((e) => e.empNo), ['00001']);
    assert.deepEqual((await c.get('/api/employees?search=Smith John')).body.employees.map((e) => e.empNo), ['00001']);
    assert.deepEqual((await c.get('/api/employees?search=Smith, John')).body.employees.map((e) => e.empNo), ['00001']);
  });

  test('search ignores outer spaces; an empty search shows everybody', async () => {
    const c = await viewer();
    assert.equal((await c.get('/api/employees?search=%20%20smith%20')).body.total, 2);
    assert.equal((await c.get('/api/employees?search=')).body.total, (await c.get('/api/employees')).body.total);
  });

  test('no match gives an empty list, not an error', async () => {
    const c = await viewer();
    const r = await c.get('/api/employees?search=nobody-here');
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 0);
    assert.deepEqual(r.body.counts, { active: 0, inactive: 0, all: 0 });
  });

  test('% and _ are plain characters', async () => {
    const c = await viewer();
    assert.equal((await c.get('/api/employees?search=%25')).body.total, 0);
    assert.equal((await c.get('/api/employees?search=_')).body.total, 0);
  });

  test('counts follow the search but not the status', async () => {
    const c = await viewer();
    const r = (await c.get('/api/employees?search=Zulueta')).body; // 00015 is separated
    assert.deepEqual(r.counts, { active: 0, inactive: 1, all: 1 });
    assert.equal(r.total, 0);
  });

  test('a quote or SQL text in the search is only text', async () => {
    const c = await viewer();
    const r = await c.get(`/api/employees?search=${encodeURIComponent("x'; DROP TABLE employee; --")}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 0);
    assert.ok((await num('SELECT count(*) n FROM employee')) > 0);
  });

  test('a search sent twice is ignored instead of crashing', async () => {
    const c = await viewer();
    const r = await c.get('/api/employees?search=a&search=b');
    assert.equal(r.status, 200);
  });
});

describe('S3-DEV-03 filters', () => {
  test('gender filter, case-insensitive, and a bad value is a 400', async () => {
    const c = await viewer();
    const f = (await c.get('/api/employees?gender=f&pageSize=100')).body;
    assert.ok(f.total > 0);
    assert.ok(f.employees.every((e) => e.gender === 'F'));
    const m = (await c.get('/api/employees?gender=M&pageSize=100')).body;
    assert.equal(f.total + m.total, (await c.get('/api/employees')).body.total);
    const bad = await c.get('/api/employees?gender=X');
    assert.equal(bad.status, 400);
    assert.ok(bad.body.errors.gender);
  });

  test('department filter uses the CURRENT department', async () => {
    const c = await viewer();
    const r = (await c.get('/api/employees?deptCode=act&status=all&pageSize=100')).body;
    assert.ok(r.total > 0);
    assert.ok(r.employees.every((e) => e.currentJob.deptCode === 'ACT'));
    // 00013 moved BR1 -> BR2 -> BR1: only the newest row counts
    const br2 = (await c.get('/api/employees?deptCode=BR2&status=all&pageSize=100')).body.employees.map((e) => e.empNo);
    assert.equal(br2.includes('00013'), false);
  });

  test('job filter uses the CURRENT job', async () => {
    const c = await viewer();
    const r = (await c.get('/api/employees?jobCode=VP&status=all&pageSize=100')).body;
    assert.ok(r.employees.every((e) => e.currentJob.jobCode === 'VP'));
    assert.ok(r.employees.some((e) => e.empNo === '00007')); // 00007: ANYS, MGR, then VP
    const mgr = (await c.get('/api/employees?jobCode=mgr&status=all&pageSize=100')).body.employees.map((e) => e.empNo);
    assert.equal(mgr.includes('00007'), false); // was MGR once, not any more
  });

  test('filters combine with search and status, and counts follow them', async () => {
    const c = await viewer();
    const r = (await c.get('/api/employees?gender=F&deptCode=BR1&search=a&status=all&pageSize=100')).body;
    assert.ok(r.employees.every((e) => e.gender === 'F' && e.currentJob.deptCode === 'BR1' && /a/i.test(`${e.firstName}${e.lastName}${e.empNo}`)));
    assert.equal(r.counts.all, r.total);
    assert.equal(r.counts.active + r.counts.inactive, r.counts.all);
  });

  test('an unknown job or department gives an empty list', async () => {
    const c = await viewer();
    assert.equal((await c.get('/api/employees?jobCode=ZZZZ')).body.total, 0);
    assert.equal((await c.get('/api/employees?deptCode=ZZZ')).body.total, 0);
  });

  test('a filter sent twice is a 400', async () => {
    const c = await viewer();
    assert.equal((await c.get('/api/employees?gender=M&gender=F')).status, 400);
  });

  test('empty filters are not applied', async () => {
    const c = await viewer();
    const base = (await c.get('/api/employees')).body.total;
    assert.equal((await c.get('/api/employees?gender=&jobCode=&deptCode=&status=')).body.total, base);
  });
});

describe('S3-DEV-03 stamp', () => {
  test('a normal user gets no stamp', async () => {
    const c = await viewer();
    const e = (await c.get('/api/employees?search=00001')).body.employees[0];
    assert.equal('stamp' in e, false);
  });

  test('an admin or superadmin sees who changed the row last', async () => {
    await loadAuditTriggers();
    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sam', last: 'Admin' });
    await db.query(`SELECT set_config('app.username','sa@x.co', false)`);
    await db.query(`UPDATE employee SET lastname = 'Smyth' WHERE empno = '00001'`);
    await db.query(`SELECT set_config('app.username','', false)`);
    const sa = await as('sa@x.co');
    const e = (await sa.get('/api/employees?search=00001')).body.employees[0];
    assert.equal(e.stamp.action, 'EDITED');
    assert.equal(e.stamp.user, 'Sam Admin');
    assert.match(e.stamp.date, /^\d{4}-\d{2}-\d{2} \d{1,2}:\d{2} (AM|PM)$/);
    const untouched = (await sa.get('/api/employees?search=00003')).body.employees[0];
    assert.equal(untouched.stamp.user, 'system');
    assert.equal(untouched.stamp.date, null);
  });
});
