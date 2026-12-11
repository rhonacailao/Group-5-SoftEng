import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loadBusinessTables, seedUser, client, db } from './helpers/setup.js';

// S4-DEV-04: Reports part 1. Each report has its own right; none of them shows a salary unless the
// viewer also holds JOB_HISTORY_VIEW (or is superadmin).
let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => { await resetDb(); await loadBusinessTables(); });

const as = async (email) => { const c = client(ctx.base); const r = await c.login(email); assert.equal(r.status, 200, JSON.stringify(r.body)); return c; };
const give = async (id, ...codes) => {
  for (const code of new Set(codes)) {
    await db.query(`INSERT INTO user_permission (user_id, right_id, stamp) SELECT $1, right_id, 'test' FROM rights WHERE right_code=$2`, [id, code]);
  }
};
const userWith = async (email, role, ...codes) => {
  const id = await seedUser({ email, role });
  await give(id, ...codes);
  return as(email);
};
const REPORTS = {
  'product-master-list': 'REPORT_PRODUCT_MASTER_LIST',
  'active-employees': 'REPORT_ACTIVE_EMPLOYEES',
  'all-employees': 'REPORT_ALL_EMPLOYEES',
  'employee-job-history': 'REPORT_EMPLOYEE_JOB_HISTORY',
};
const url = (code) => `/api/reports/${code}`;

describe('S4-DEV-04 access', () => {
  test('not logged in -> 401 on every report and the list', async () => {
    const c = client(ctx.base);
    for (const p of ['/api/reports', ...Object.keys(REPORTS).map(url)]) assert.equal((await c.get(p)).status, 401, p);
  });

  test('every right in the catalogue, one at a time: only the matching report opens', async () => {
    const rights = (await db.query('SELECT right_code FROM rights ORDER BY right_code')).rows.map((r) => r.right_code);
    assert.ok(rights.includes('REPORT_ACTIVE_EMPLOYEES') && rights.length > 20);
    const wrong = [];
    for (const code of rights) {
      const c = await userWith(`${code.toLowerCase()}@x.co`, 'user', code);
      for (const [name, need] of Object.entries(REPORTS)) {
        const status = (await c.get(url(name))).status;
        if (status !== (code === need ? 200 : 403)) wrong.push(`${code} on ${name}: ${status}`);
      }
      const listStatus = (await c.get('/api/reports')).status;
      if (listStatus !== (code.startsWith('REPORT_') ? 200 : 403)) wrong.push(`${code} on list: ${listStatus}`);
    }
    assert.deepEqual(wrong, []);
  });

  test('an admin without the right is refused; an admin WITH it is allowed; superadmin opens all seven (list)', async () => {
    const adminNone = await userWith('adm0@x.co', 'admin');
    assert.equal((await adminNone.get(url('all-employees'))).status, 403);
    const adminWith = await userWith('adm1@x.co', 'admin', 'REPORT_ALL_EMPLOYEES');
    assert.equal((await adminWith.get(url('all-employees'))).status, 200);
    const sup = await userWith('sup@x.co', 'superadmin');
    for (const name of Object.keys(REPORTS)) assert.equal((await sup.get(url(name))).status, 200, name);
    assert.equal((await sup.get('/api/reports')).body.reports.length, 7);
  });

  test('the list holds only the reports the person may open', async () => {
    const c = await userWith('two@x.co', 'user', 'REPORT_ACTIVE_EMPLOYEES', 'REPORT_PRODUCT_MASTER_LIST');
    const codes = (await c.get('/api/reports')).body.reports.map((r) => r.code).sort();
    assert.deepEqual(codes, ['active-employees', 'product-master-list']);
  });

  test('taking the right away stops the report at once', async () => {
    const id = await seedUser({ email: 'gone@x.co', role: 'user' });
    await give(id, 'REPORT_ALL_EMPLOYEES');
    const c = await as('gone@x.co');
    assert.equal((await c.get(url('all-employees'))).status, 200);
    await db.query('DELETE FROM user_permission WHERE user_id = $1', [id]);
    assert.equal((await c.get(url('all-employees'))).status, 403);
  });
});

describe('S4-DEV-04 Product Master List', () => {
  test('shows the 57 active products with the price in effect today, sorted by code', async () => {
    const c = await userWith('p@x.co', 'user', REPORTS['product-master-list']);
    const { report } = (await c.get(url('product-master-list'))).body;
    assert.equal(report.title, 'Product Master List');
    assert.equal(report.total, 57);
    assert.equal(report.rows.length, 57);
    assert.deepEqual(report.rows.map((r) => r.prodCode), [...report.rows.map((r) => r.prodCode)].sort());
    assert.ok(!Number.isNaN(Date.parse(report.generatedAt)));
    assert.deepEqual(report.columns.map((x) => x.key), ['prodCode', 'description', 'unit', 'status', 'unitPrice', 'priceEffectiveDate']);
  });

  test('the price is the newest one that has started; a future price is ignored; no price gives null', async () => {
    const c = await userWith('p2@x.co', 'user', REPORTS['product-master-list']);
    const code = (await db.query('SELECT prodcode FROM product ORDER BY prodcode LIMIT 1')).rows[0].prodcode;
    await db.query('DELETE FROM pricehist WHERE prodcode = $1', [code]);
    await db.query(`INSERT INTO pricehist (prodcode, effdate, unitprice) VALUES ($1,'2020-01-01',10),($1,'2021-01-01',20),($1,'2999-01-01',99)`, [code]);
    const row = (await c.get(url('product-master-list'))).body.report.rows.find((r) => r.prodCode === code);
    assert.equal(row.unitPrice, 20);
    assert.equal(row.priceEffectiveDate, '2021-01-01');
    await db.query('DELETE FROM pricehist WHERE prodcode = $1', [code]);
    const none = (await c.get(url('product-master-list'))).body.report.rows.find((r) => r.prodCode === code);
    assert.equal(none.unitPrice, null);
  });

  test('status filter: a deleted product is only in inactive and all; bad value is 400', async () => {
    const c = await userWith('p3@x.co', 'user', REPORTS['product-master-list']);
    const code = (await db.query('SELECT prodcode FROM product ORDER BY prodcode LIMIT 1')).rows[0].prodcode;
    await db.query('UPDATE product SET deleted_at = now() WHERE prodcode = $1', [code]);
    const count = async (status) => (await c.get(`${url('product-master-list')}?status=${status}`)).body.report;
    assert.equal((await count('active')).total, 56);
    assert.equal((await c.get(url('product-master-list'))).body.report.total, 56); // default = active
    const inactive = await count('inactive');
    assert.deepEqual(inactive.rows.map((r) => [r.prodCode, r.status]), [[code, 'Inactive']]);
    assert.equal((await count('all')).total, 57);
    const bad = await c.get(`${url('product-master-list')}?status=x`);
    assert.equal(bad.status, 400);
    assert.ok(bad.body.errors.status);
  });
});

describe('S4-DEV-04 employee reports', () => {
  const dateOffset = async (days) => (await db.query(`SELECT to_char((now() AT TIME ZONE 'Asia/Manila')::date + $1::int, 'YYYY-MM-DD') AS d`, [days])).rows[0].d;

  test('Active Employees = working today, with current job and department, and never a salary', async () => {
    const c = await userWith('e@x.co', 'user', REPORTS['active-employees']);
    const { report } = (await c.get(url('active-employees'))).body;
    assert.equal(report.total, 27);
    assert.ok(report.rows.every((r) => r.status === 'Active' && r.sepDate === null));
    assert.ok(report.rows.some((r) => r.jobDesc && r.deptName));
    assert.doesNotMatch(JSON.stringify(report), /salary/i);
  });

  test('a future separation date is still active; a past or today one is not; an upcoming hire is not active yet', async () => {
    await db.query(`INSERT INTO employee VALUES ('90001','Future','Fay','F','1990-01-01','2020-01-01',$1), ('90003','Today','Tom','M','1990-01-01','2020-01-01',$2), ('90005','Soon','Sam','M','1990-01-01',$3,NULL)`,
      [await dateOffset(5), await dateOffset(0), await dateOffset(5)]);
    const c = await userWith('e2@x.co', 'user', REPORTS['active-employees'], REPORTS['all-employees']);
    const active = (await c.get(url('active-employees'))).body.report.rows.map((r) => r.empNo);
    assert.ok(active.includes('90001'));
    assert.ok(!active.includes('90003'));
    assert.ok(!active.includes('90005'));
    const all = (await c.get(url('all-employees'))).body.report;
    const statusOf = (n) => all.rows.find((r) => r.empNo === n).status;
    assert.equal(statusOf('90001'), 'Active');
    assert.equal(statusOf('90003'), 'Separated');
    assert.equal(statusOf('90005'), 'Upcoming');
  });

  test('All Employees lists everybody with status and separation date, plus the counts', async () => {
    const c = await userWith('e3@x.co', 'user', REPORTS['all-employees']);
    const { report } = (await c.get(url('all-employees'))).body;
    assert.equal(report.total, 32);
    assert.equal(report.counts.Active + report.counts.Upcoming + report.counts.Separated, 32);
    assert.equal(report.counts.Separated, 5);
    assert.ok(report.columns.some((x) => x.key === 'sepDate') && report.columns.some((x) => x.key === 'status'));
    assert.deepEqual(report.rows.map((r) => r.empNo), [...report.rows.map((r) => r.empNo)].sort());
    assert.doesNotMatch(JSON.stringify(report), /salary/i);
  });

  test('the current job is the newest one that has started; a future promotion does not count', async () => {
    await db.query(`INSERT INTO employee VALUES ('90001','Job','Jo','F','1990-01-01','2020-01-01',NULL)`);
    await db.query(`INSERT INTO jobhistory (empno, jobcode, effdate, salary, deptcode) VALUES ('90001','PR1','2020-01-01',100,'IT'),('90001','PR2',$1,200,'IT')`, [await dateOffset(30)]);
    const c = await userWith('e4@x.co', 'user', REPORTS['active-employees']);
    const row = (await c.get(url('active-employees'))).body.report.rows.find((r) => r.empNo === '90001');
    assert.equal(row.jobCode, 'PR1');
  });

  test('an employee with no job history still appears, with an empty job', async () => {
    await db.query(`INSERT INTO employee VALUES ('90001','Nojob','Nico','M','1990-01-01','2020-01-01',NULL)`);
    const c = await userWith('e5@x.co', 'user', REPORTS['active-employees']);
    const row = (await c.get(url('active-employees'))).body.report.rows.find((r) => r.empNo === '90001');
    assert.equal(row.jobCode, null);
    assert.equal(row.deptName, null);
  });
});

describe('S4-DEV-04 Employee Job History', () => {
  test('one row per job history row, oldest first per employee, with the end date = day before the next change', async () => {
    const sup = await userWith('s@x.co', 'superadmin');
    const { report } = (await sup.get(url('employee-job-history'))).body;
    assert.equal(report.total, 54);
    const one = report.rows.filter((r) => r.empNo === '00001');
    assert.ok(one.length >= 1);
    for (let i = 0; i < one.length - 1; i += 1) {
      assert.ok(one[i].effDate < one[i + 1].effDate);
      const next = new Date(`${one[i + 1].effDate}T00:00:00Z`); next.setUTCDate(next.getUTCDate() - 1);
      assert.equal(one[i].endDate, next.toISOString().slice(0, 10));
    }
    assert.equal(one.at(-1).endDate, null);
    assert.deepEqual(report.rows.map((r) => r.empNo), [...report.rows.map((r) => r.empNo)].sort());
  });

  test('filters by employee, department and job; bad filter values are 400', async () => {
    const c = await userWith('f@x.co', 'user', REPORTS['employee-job-history']);
    const base = url('employee-job-history');
    const one = (await c.get(`${base}?empNo=00001`)).body.report;
    assert.ok(one.rows.length > 0 && one.rows.every((r) => r.empNo === '00001'));
    const dept = (await c.get(`${base}?deptCode=it`)).body.report; // case is forgiven
    assert.ok(dept.rows.length > 0 && dept.rows.every((r) => r.deptCode === 'IT'));
    const job = (await c.get(`${base}?jobCode=pr1`)).body.report;
    assert.ok(job.rows.length > 0 && job.rows.every((r) => r.jobCode === 'PR1'));
    assert.equal((await c.get(`${base}?empNo=00001&deptCode=ZZZZ`)).body.report.total, 0);
    for (const bad of ['empNo=1', "empNo=1' OR '1'='1", 'deptCode=TOOLONG', 'jobCode=a_b']) {
      const r = await c.get(`${base}?${bad}`);
      assert.equal(r.status, 400, bad);
    }
  });

  test('the SALARY column and values appear only with JOB_HISTORY_VIEW (or superadmin)', async () => {
    const base = url('employee-job-history');
    const plain = await userWith('n@x.co', 'user', REPORTS['employee-job-history']);
    const noSal = (await plain.get(base)).body.report;
    assert.equal(noSal.salaryVisible, false);
    assert.ok(!noSal.columns.some((x) => x.key === 'salary'));
    assert.doesNotMatch(JSON.stringify({ ...noSal, salaryVisible: undefined }), /salary/i); // only the flag itself may say the word

    const adminOnly = await userWith('a@x.co', 'admin', REPORTS['employee-job-history'], 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE');
    const adminReport = (await adminOnly.get(base)).body.report;
    assert.equal(adminReport.salaryVisible, false);
    assert.doesNotMatch(JSON.stringify({ ...adminReport, salaryVisible: undefined }), /salary/i);

    const viewer = await userWith('v@x.co', 'user', REPORTS['employee-job-history'], 'JOB_HISTORY_VIEW');
    const withSal = (await viewer.get(base)).body.report;
    assert.equal(withSal.salaryVisible, true);
    assert.ok(withSal.columns.some((x) => x.key === 'salary'));
    assert.ok(withSal.rows.every((r) => typeof r.salary === 'number'));

    const sup = await userWith('s2@x.co', 'superadmin');
    assert.equal((await sup.get(base)).body.report.salaryVisible, true);

    // the JOB_HISTORY_VIEW right alone does not open the report
    const onlyView = await userWith('o@x.co', 'user', 'JOB_HISTORY_VIEW');
    assert.equal((await onlyView.get(base)).status, 403);
  });

  test('past / current / upcoming state is worked out per row', async () => {
    await db.query(`INSERT INTO employee VALUES ('90001','State','Sue','F','1990-01-01','2020-01-01',NULL)`);
    const future = (await db.query(`SELECT to_char((now() AT TIME ZONE 'Asia/Manila')::date + 40, 'YYYY-MM-DD') d`)).rows[0].d;
    await db.query(`INSERT INTO jobhistory (empno, jobcode, effdate, salary, deptcode) VALUES ('90001','PR1','2020-01-01',100,'IT'),('90001','PR2','2021-01-01',200,'IT'),('90001','PR1',$1,300,'IT')`, [future]);
    const c = await userWith('st@x.co', 'user', REPORTS['employee-job-history']);
    const rows = (await c.get(`${url('employee-job-history')}?empNo=90001`)).body.report.rows;
    assert.deepEqual(rows.map((r) => r.state), ['Past', 'Current', 'Upcoming']);
  });
});

describe('S4-DEV-04 report files stay clean', () => {
  test('the reports only read: no write route exists', async () => {
    const sup = await userWith('w@x.co', 'superadmin');
    for (const name of Object.keys(REPORTS)) {
      assert.equal((await sup.post(url(name), {})).status, 404, `POST ${name}`);
      assert.equal((await sup.delete(url(name))).status, 404, `DELETE ${name}`);
    }
  });
});
