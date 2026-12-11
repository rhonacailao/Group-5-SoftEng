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
    INSERT INTO employee VALUES ('90001','Nojob','Nico','M','1990-01-01','2020-01-15',NULL);          -- no history
    INSERT INTO employee VALUES ('90002','Gone','Gina','F','1990-01-01','2020-01-01','2021-06-30');    -- separated
    INSERT INTO employee VALUES ('90003','Futuro','Fred','M','1995-01-01','2099-01-01',NULL);         -- starts in the future
    INSERT INTO employee VALUES ('90004','Planned','Pia','F','1990-01-01','2020-01-15','2099-12-31');  -- leaves in the future
    INSERT INTO jobhistory VALUES ('90002','CLK1','2020-01-01',20000,'WHS');
    INSERT INTO jobhistory VALUES ('90002','CLK2','2020-09-01',22000.5,'WHS');
    INSERT INTO jobhistory VALUES ('90002','CLK2','2021-02-01',22000.5,'ACT');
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
const hr = () => userWith('hr@x.co', 'JOB_HISTORY_VIEW', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE', 'EMPLOYEE_EDIT').then((x) => x.c);
const profile = async (c, n) => (await c.get(`/api/employees/${n}/profile`));

const HR = [
  'JOB_ADD', 'JOB_EDIT', 'JOB_DELETE', 'DEPARTMENT_ADD', 'DEPARTMENT_EDIT', 'DEPARTMENT_DELETE',
  'EMPLOYEE_ADD', 'EMPLOYEE_EDIT', 'EMPLOYEE_DELETE',
  'JOB_HISTORY_VIEW', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE',
];

describe('S3-DEV-07 access', () => {
  test('needs a login', async () => assert.equal((await profile(anon(), '00001')).status, 401));

  test('no rights, other-module rights and a plain admin are refused (403)', async () => {
    await seedUser({ email: 'u@x.co', role: 'user' });
    await seedUser({ email: 'adm@x.co', role: 'admin' });
    assert.equal((await profile(await as('u@x.co'), '00001')).status, 403);
    assert.equal((await profile(await as('adm@x.co'), '00001')).status, 403);
    const { c } = await userWith('o@x.co', 'CUSTOMER_ADD', 'PRODUCT_ADD', 'SALE_ADD');
    assert.equal((await profile(c, '00001')).status, 403);
  });

  for (const code of HR) {
    test(`any one Human Resources right opens the profile (${code})`, async () => {
      const { c } = await userWith(`${code.toLowerCase()}@x.co`, code);
      assert.equal((await profile(c, '00001')).status, 200);
    });
  }

  test('superadmin is allowed and sees the timeline', async () => {
    await seedUser({ email: 'sup@x.co', role: 'superadmin' });
    const r = await profile(await as('sup@x.co'), '00001');
    assert.equal(r.status, 200);
    assert.equal(r.body.profile.timelineVisible, true);
  });
});

describe('S3-DEV-07 job history visibility', () => {
  test('without JOB_HISTORY_VIEW the timeline is null and no salary or history is in the answer', async () => {
    for (const code of HR.filter((c) => c !== 'JOB_HISTORY_VIEW')) {
      const { c } = await userWith(`${code.toLowerCase()}@x.co`, code);
      const r = await profile(c, '00001');
      assert.equal(r.body.profile.timelineVisible, false, code);
      assert.equal(r.body.profile.timeline, null, code);
      assert.doesNotMatch(JSON.stringify(r.body), /salary|48000|50000|PR1_2010/i, code);
    }
  });

  test('with JOB_HISTORY_VIEW the timeline and salaries are there', async () => {
    const { c } = await userWith('v@x.co', 'JOB_HISTORY_VIEW');
    const p = (await profile(c, '00001')).body.profile;
    assert.equal(p.timelineVisible, true);
    assert.deepEqual(p.timeline.map((t) => t.salary), [48000, 50000]);
  });

  test('the right is checked on every request: taken away, the timeline goes at once', async () => {
    const { id, c } = await userWith('rm@x.co', 'JOB_HISTORY_VIEW', 'EMPLOYEE_EDIT');
    assert.equal((await profile(c, '00001')).body.profile.timelineVisible, true);
    await db.query(`UPDATE user_permission SET status='Inactive', deleted_at=now() WHERE user_id=$1 AND right_id=(SELECT right_id FROM rights WHERE right_code='JOB_HISTORY_VIEW')`, [id]);
    const r = await profile(c, '00001');
    assert.equal(r.status, 200);
    assert.equal(r.body.profile.timeline, null);
  });
});

describe('S3-DEV-07 profile', () => {
  test('the person, the current job and the timeline for one employee', async () => {
    const c = await hr();
    const r = await profile(c, '00001');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const p = r.body.profile;
    assert.equal(p.empNo, '00001');
    assert.equal(p.lastName, 'Smith');
    assert.equal(p.firstName, 'John');
    assert.equal(p.gender, 'M');
    assert.equal(p.birthDate, '1985-02-20');
    assert.equal(p.hireDate, '2010-05-11');
    assert.equal(p.sepDate, null);
    assert.equal(p.status, 'Active');
    assert.equal(p.currentJob.jobCode, 'PR2');
    assert.deepEqual(p.timeline, [
      {
        code: 'PR1_2010-05-11', jobCode: 'PR1', jobDesc: 'Programmer 1', deptCode: 'IT', deptName: 'Information Tech',
        startDate: '2010-05-11', endDate: '2010-11-30', state: 'Past', change: 'Start', salary: 48000, salaryChange: null,
      },
      {
        code: 'PR2_2010-12-01', jobCode: 'PR2', jobDesc: 'Programmer 2', deptCode: 'IT', deptName: 'Information Tech',
        startDate: '2010-12-01', endDate: null, state: 'Current', change: 'Job change', salary: 50000, salaryChange: 2000,
      },
    ]);
  });

  test('matches the plain employee record', async () => {
    const c = await hr();
    const one = (await c.get('/api/employees/00003')).body.employee;
    const p = (await profile(c, '00003')).body.profile;
    for (const key of Object.keys(one)) assert.deepEqual(p[key], one[key], key);
  });

  test('oldest first; end date is the day before the next change; a transfer and a salary change are named', async () => {
    const c = await hr();
    const p = (await profile(c, '90002')).body.profile;
    assert.deepEqual(p.timeline.map((t) => [t.startDate, t.endDate, t.change, t.salaryChange]), [
      ['2020-01-01', '2020-08-31', 'Start', null],
      ['2020-09-01', '2021-01-31', 'Job change', 2000.5],
      ['2021-02-01', '2021-06-30', 'Transfer', 0], // the last row ends when the person left
    ]);
    assert.equal(p.timeline[0].salaryChange, null);
  });

  test('a changed job AND department, and a salary-only change, are named', async () => {
    const c = await hr();
    await c.post('/api/employees/90001/job-history', { jobCode: 'PR1', deptCode: 'IT', effDate: '2020-02-01', salary: 30000 });
    await c.post('/api/employees/90001/job-history', { jobCode: 'PR1', deptCode: 'IT', effDate: '2020-06-01', salary: 33000 });
    await c.post('/api/employees/90001/job-history', { jobCode: 'MGR', deptCode: 'EXC', effDate: '2020-09-01', salary: 40000 });
    await c.post('/api/employees/90001/job-history', { jobCode: 'MGR', deptCode: 'EXC', effDate: '2021-01-01', salary: 40000 });
    const t = (await profile(c, '90001')).body.profile.timeline;
    assert.deepEqual(t.map((x) => x.change), ['Start', 'Salary change', 'Job change and transfer', 'No change']);
    assert.deepEqual(t.map((x) => x.salaryChange), [null, 3000, 7000, 0]);
  });

  test('Upcoming / Current / Past states, and a planned promotion does not end the current row early', async () => {
    const c = await hr();
    await c.post('/api/employees/00001/job-history', { jobCode: 'MGR', deptCode: 'EXC', effDate: '2099-01-01', salary: 90000 });
    const t = (await profile(c, '00001')).body.profile.timeline;
    assert.deepEqual(t.map((x) => x.state), ['Past', 'Current', 'Upcoming']);
    assert.equal(t[1].endDate, '2098-12-31'); // current row runs until the day before the planned change
    assert.equal(t[2].endDate, null);
  });

  test('an employee with no job history has an empty timeline (visible) and no current job', async () => {
    const c = await hr();
    const p = (await profile(c, '90001')).body.profile;
    assert.deepEqual(p.timeline, []);
    assert.equal(p.currentJob, null);
  });

  test('404 for an unknown employee and odd numbers', async () => {
    const c = await hr();
    for (const n of ['99999', 'abc', '1', '000011']) assert.equal((await profile(c, n)).status, 404, n);
  });

  test('follows changes: add, edit and delete of job history show in the profile', async () => {
    const c = await hr();
    const made = await c.post('/api/employees/90001/job-history', { jobCode: 'PR1', deptCode: 'IT', effDate: '2020-03-01', salary: 30000 });
    assert.equal((await profile(c, '90001')).body.profile.timeline.length, 1);
    await c.patch(`/api/employees/90001/job-history/${made.body.record.code}`, { salary: 31000 });
    assert.equal((await profile(c, '90001')).body.profile.timeline[0].salary, 31000);
    await c.delete(`/api/employees/90001/job-history/${made.body.record.code}`);
    assert.deepEqual((await profile(c, '90001')).body.profile.timeline, []);
  });
});

describe('S3-DEV-07 time at the company', () => {
  test('active: from the hire date to today', async () => {
    const c = await hr();
    const t = (await profile(c, '90001')).body.profile.tenure;
    const [{ y, m }] = (await db.query(
      `SELECT extract(year from age((now() AT TIME ZONE 'Asia/Manila')::date, DATE '2020-01-15'))::int AS y,
              extract(month from age((now() AT TIME ZONE 'Asia/Manila')::date, DATE '2020-01-15'))::int AS m`,
    )).rows;
    assert.deepEqual(t, { years: y, months: m });
  });

  test('separated: stops at the separation date (2020-01-01 to 2021-06-30 = 1 year 5 months)', async () => {
    const c = await hr();
    assert.deepEqual((await profile(c, '90002')).body.profile.tenure, { years: 1, months: 5 });
  });

  test('not started yet: null; a planned separation does not stop the clock', async () => {
    const c = await hr();
    assert.equal((await profile(c, '90003')).body.profile.tenure, null);
    const planned = (await profile(c, '90004')).body.profile;
    assert.equal(planned.status, 'Active');
    assert.ok(planned.tenure.years >= 5);
  });

  test('tenure is shown to every HR right, not only to job history viewers', async () => {
    const { c } = await userWith('e@x.co', 'EMPLOYEE_ADD');
    assert.deepEqual((await profile(c, '90002')).body.profile.tenure, { years: 1, months: 5 });
  });
});

describe('S3-DEV-07 stamp', () => {
  beforeEach(async () => { await loadAuditTriggers(); });

  test('only the superadmin sees stamps (on the person and on each timeline row); an admin does not', async () => {
    const plain = await hr();
    const p0 = (await profile(plain, '00001')).body.profile;
    assert.equal('stamp' in p0, false);
    assert.equal('stamp' in p0.timeline[0], false);

    const adminId = await seedUser({ email: 'adm@x.co', role: 'admin', first: 'Ada', last: 'Min' });
    await give(adminId, 'JOB_HISTORY_VIEW');
    const admin = await as('adm@x.co');
    const pa = (await profile(admin, '00001')).body.profile;
    assert.equal('stamp' in pa, false); // an admin does not
    assert.equal('stamp' in pa.timeline[0], false);

    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sue', last: 'Boss' });
    const sup = await as('sa@x.co');
    let p = (await profile(sup, '00001')).body.profile;
    assert.equal(p.stamp.action, 'CREATED');
    assert.equal(p.timeline[1].stamp.action, 'CREATED');
    await plain.patch('/api/employees/00001', { firstName: 'Johnny' });
    await plain.post('/api/employees/00001/job-history', { jobCode: 'MGR', deptCode: 'IT', effDate: '2011-01-01', salary: 60000 });
    p = (await profile(sup, '00001')).body.profile;
    assert.equal(p.stamp.action, 'EDITED');
    assert.equal(p.timeline.at(-1).stamp.action, 'CREATED');
  });
});
