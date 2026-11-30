import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as historyService from '../src/services/jobhistory.service.js';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

// S3-DEV-08: job history and salaries are visible ONLY with JOB_HISTORY_VIEW (or superadmin).
const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, '../src');
const migrationsDir = path.resolve(here, '../../supabase/migrations');

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables();
  await db.exec(`INSERT INTO employee VALUES ('90001','Nojob','Nico','M','1990-01-01','2020-01-01',NULL);`);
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
const allRights = async () => (await db.query('SELECT right_code FROM rights ORDER BY right_code')).rows.map((r) => r.right_code);
const JH = '/api/employees/00001/job-history';
const REC = `${JH}/PR2_2010-12-01`;
const valid = () => ({ jobCode: 'PR1', deptCode: 'IT', effDate: '2021-03-01', salary: 30000 });

describe('S3-DEV-08 every right in the catalogue, one at a time', () => {
  // Reading job history, one record, and the profile timeline: only JOB_HISTORY_VIEW. Writes: own right only.
  test('only JOB_HISTORY_VIEW reads; only the matching right writes; nothing else does anything', async () => {
    const rights = await allRights();
    assert.ok(rights.includes('JOB_HISTORY_VIEW') && rights.length > 20);
    const wrong = [];
    for (const code of rights) {
      const { c } = await userWith(`${code.toLowerCase()}@x.co`, code);
      const got = {
        list: (await c.get(JH)).status,
        one: (await c.get(REC)).status,
        add: (await c.post(`/api/employees/90001/job-history`, { jobCode: 'ZZZZ' })).status, // 400 = allowed to try, 403 = refused
        edit: (await c.patch(REC, {})).status,
        del: (await c.delete(`${JH}/PR1_1999-01-01`)).status, // 404 = allowed to try, 403 = refused
      };
      const want = {
        list: code === 'JOB_HISTORY_VIEW' ? 200 : 403,
        one: code === 'JOB_HISTORY_VIEW' ? 200 : 403,
        add: code === 'JOB_HISTORY_ADD' ? 400 : 403,
        edit: code === 'JOB_HISTORY_EDIT' ? 400 : 403,
        del: code === 'JOB_HISTORY_DELETE' ? 404 : 403,
      };
      if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${code}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
    }
    assert.deepEqual(wrong, []);
  });

  test('the profile shows its timeline only for JOB_HISTORY_VIEW', async () => {
    const wrong = [];
    for (const code of (await allRights()).filter((r) => r.startsWith('EMPLOYEE_') || r.startsWith('JOB_'))) {
      const { c } = await userWith(`p-${code.toLowerCase()}@x.co`, code);
      const r = await c.get('/api/employees/00001/profile');
      const visible = r.status === 200 && r.body.profile.timelineVisible === true && Array.isArray(r.body.profile.timeline);
      if (visible !== (code === 'JOB_HISTORY_VIEW')) wrong.push(code);
    }
    assert.deepEqual([...new Set(wrong)], []);
  });
});

describe('S3-DEV-08 who may see', () => {
  test('superadmin sees; admin without the right does not; admin WITH the right does (the role itself grants nothing)', async () => {
    await seedUser({ email: 'sup@x.co', role: 'superadmin' });
    const adminId = await seedUser({ email: 'adm@x.co', role: 'admin' });
    assert.equal((await (await as('sup@x.co')).get(JH)).body.items[0].salary, 50000);
    assert.equal((await (await as('adm@x.co')).get(JH)).status, 403);
    await give(adminId, 'JOB_HISTORY_VIEW');
    assert.equal((await (await as('adm@x.co')).get(JH)).body.items[0].salary, 50000);
  });

  test('a viewer who loses the right sees nothing on the very next request, on every route', async () => {
    const { id, c } = await userWith('v@x.co', 'JOB_HISTORY_VIEW', 'EMPLOYEE_EDIT');
    assert.equal((await c.get(JH)).status, 200);
    assert.equal((await c.get('/api/employees/00001/profile')).body.profile.timelineVisible, true);
    await db.query(`UPDATE user_permission SET status='Inactive', deleted_at=now() WHERE user_id=$1 AND right_id=(SELECT right_id FROM rights WHERE right_code='JOB_HISTORY_VIEW')`, [id]);
    assert.equal((await c.get(JH)).status, 403);
    assert.equal((await c.get(REC)).status, 403);
    assert.equal((await c.get('/api/employees/00001/profile')).body.profile.timeline, null);
  });

  test('an admin who holds other HR rights still gets no timeline in the profile', async () => {
    const adminId = await seedUser({ email: 'adm@x.co', role: 'admin' });
    await give(adminId, 'EMPLOYEE_EDIT', 'JOB_HISTORY_ADD');
    const r = await (await as('adm@x.co')).get('/api/employees/00001/profile');
    assert.equal(r.status, 200);
    assert.equal(r.body.profile.timelineVisible, false);
    assert.equal(r.body.profile.timeline, null);
  });

  test('the service refuses to read for a viewer without the right even if a route forgot to check', async () => {
    const id = await seedUser({ email: 'nv@x.co', role: 'user' });
    await give(id, 'JOB_HISTORY_ADD');
    const viewer = { id, role: 'user', email: 'nv@x.co' };
    await assert.rejects(() => historyService.list('00001', viewer), (e) => e.status === 403);
    await assert.rejects(() => historyService.get('00001', 'PR2_2010-12-01', viewer), (e) => e.status === 403);
    await assert.rejects(() => historyService.list('00001', null), (e) => e.status === 403);
    const ok = await historyService.list('00001', { id, role: 'superadmin', email: 'nv@x.co' });
    assert.equal(ok.items[0].salary, 50000);
  });

  test('a right that sits in an inactive module is not a right', async () => {
    const { c } = await userWith('v@x.co', 'JOB_HISTORY_VIEW');
    await db.query(`UPDATE module SET status='Inactive' WHERE module_id=(SELECT module_id FROM rights WHERE right_code='JOB_HISTORY_VIEW')`);
    assert.equal((await c.get(JH)).status, 403);
  });
});

describe('S3-DEV-08 nothing leaks to people without the View right', () => {
  const EVERY_RIGHT_BUT_VIEW = async () => (await allRights()).filter((r) => r !== 'JOB_HISTORY_VIEW');

  test('a user holding every other right gets no salary and no job history from any read route', async () => {
    const { c } = await userWith('all@x.co', ...(await EVERY_RIGHT_BUT_VIEW()));
    const urls = [
      '/api/employees?status=all&pageSize=100', '/api/employees?status=all&search=smith', '/api/employees/00001', '/api/employees/00003',
      '/api/employees/00001/profile', '/api/employees/next-number', '/api/departments?pageSize=100', '/api/jobs?pageSize=100',
      '/api/jobs/PR2', '/api/departments/IT', '/api/auth/me',
    ];
    for (const u of urls) {
      const r = await c.get(u);
      const text = JSON.stringify(r.body);
      assert.doesNotMatch(text, /salary/i, u);
      assert.doesNotMatch(text, /"timeline":\[/, u);
      assert.doesNotMatch(text, /PR1_2010|PR2_2010|"score"/, u);
    }
    // and the job-history routes themselves are closed
    assert.equal((await c.get(JH)).status, 403);
    assert.equal((await c.get(REC)).status, 403);
  });

  test('ADD / EDIT / DELETE without View: answers hold only the record id, never job, department, date or salary', async () => {
    const { c } = await userWith('w@x.co', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE');
    const made = await c.post('/api/employees/90001/job-history', valid());
    assert.equal(made.status, 201);
    assert.deepEqual(made.body, { ok: true, record: { code: 'PR1_2021-03-01', empNo: '90001' } });
    const edited = await c.patch('/api/employees/90001/job-history/PR1_2021-03-01', { salary: 31000, deptCode: 'EXC' });
    assert.deepEqual(edited.body, { ok: true, record: { code: 'PR1_2021-03-01', empNo: '90001' } });
    const same = await c.patch('/api/employees/90001/job-history/PR1_2021-03-01', { salary: 31000 });
    assert.deepEqual(same.body, { ok: true, record: { code: 'PR1_2021-03-01', empNo: '90001' } });
    // editing an EXISTING sample record must not reveal its old values either
    const sample = await c.patch(REC, { salary: 50001 });
    assert.deepEqual(sample.body, { ok: true, record: { code: 'PR2_2010-12-01', empNo: '00001' } });
    const gone = await c.delete('/api/employees/90001/job-history/PR1_2021-03-01');
    assert.deepEqual(gone.body, { ok: true, record: { code: 'PR1_2021-03-01', empNo: '90001' } });
  });

  test('a refused duplicate date does not tell a non-viewer which job holds that date; a viewer is told', async () => {
    const { c: writer } = await userWith('w@x.co', 'JOB_HISTORY_ADD');
    const r = await writer.post('/api/employees/00001/job-history', { ...valid(), effDate: '2010-12-01' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'DATE_TAKEN');
    assert.doesNotMatch(JSON.stringify(r.body), /PR2|PR1/);
    const { c: both } = await userWith('b@x.co', 'JOB_HISTORY_ADD', 'JOB_HISTORY_VIEW');
    const v = await both.post('/api/employees/00001/job-history', { ...valid(), effDate: '2010-12-01' });
    assert.match(v.body.errors.effDate, /PR2/);
  });

  test('error answers never echo a salary', async () => {
    const { c } = await userWith('w@x.co', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT');
    const bad = await c.post('/api/employees/90001/job-history', { ...valid(), salary: 123456789.5 });
    assert.equal(bad.status, 400);
    assert.doesNotMatch(JSON.stringify(bad.body), /123456789/);
    const early = await c.post('/api/employees/90001/job-history', { ...valid(), effDate: '2019-01-01', salary: 777777 });
    assert.doesNotMatch(JSON.stringify(early.body), /777777/);
  });

  test('the audit log never holds a salary, and the stamp shows who/when only', async () => {
    await loadAuditTriggers();
    const { c } = await userWith('w@x.co', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE');
    await c.post('/api/employees/90001/job-history', { ...valid(), salary: 31415 });
    await c.patch('/api/employees/90001/job-history/PR1_2021-03-01', { salary: 27182, effDate: '2021-04-01' });
    await c.delete('/api/employees/90001/job-history/PR1_2021-04-01');
    const log = JSON.stringify((await db.query(`SELECT * FROM audit_log WHERE table_name='jobhistory'`)).rows);
    assert.doesNotMatch(log, /31415|27182|salary/i);
  });
});

describe('S3-DEV-08 guards that keep it that way', () => {
  // Every source file that mentions salary, comments removed. A new file here means a new place that
  // might show a salary, so it has to be added on purpose (and has to use jobHistoryAccess).
  const ALLOWED = [
    'repositories/jobhistory.repository.js',
    'services/jobhistory.service.js',
    'services/employeeProfile.service.js',
  ];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

  test('salary appears in the code of only the job history files', () => {
    const mentions = walk(srcDir)
      .filter((f) => f.endsWith('.js'))
      .filter((f) => /salary/i.test(stripComments(fs.readFileSync(f, 'utf8'))))
      .map((f) => path.relative(srcDir, f).split(path.sep).join('/'))
      .sort();
    assert.deepEqual(mentions, [...ALLOWED].sort());
  });

  test('both places that show job history ask the one shared rule', () => {
    for (const file of ['services/jobhistory.service.js', 'services/employeeProfile.service.js']) {
      const code = fs.readFileSync(path.join(srcDir, file), 'utf8');
      assert.match(code, /canViewJobHistory/, file);
      assert.doesNotMatch(code, /userHasAnyRight/, `${file} must not decide visibility on its own`);
    }
  });

  test('nothing but the job history files selects the jobhistory table together with salary', () => {
    for (const f of walk(srcDir).filter((x) => x.endsWith('.js'))) {
      const rel = path.relative(srcDir, f).split(path.sep).join('/');
      if (ALLOWED.includes(rel)) continue;
      const code = stripComments(fs.readFileSync(f, 'utf8'));
      assert.doesNotMatch(code, /\bh\.\*|jobhistory\.\*|SELECT\s+\*\s+FROM\s+jobhistory/i, rel);
    }
  });

  test('Karla\'s views that carry salary are closed to the browser roles in the database', () => {
    const sql = fs.readFileSync(path.join(migrationsDir, '20261125170000_employee_current_job_department.sql'), 'utf8');
    assert.match(sql, /REVOKE ALL ON TABLE public\.current_employee_job_department FROM anon, authenticated/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.active_employee_job_department FROM anon, authenticated/);
    assert.match(sql, /security_invoker = true/);
  });
});
