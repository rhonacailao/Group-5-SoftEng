import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as histories from '../src/repositories/jobhistory.repository.js';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables(); // Karla's real job + jobHistory tables and sample rows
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
const full = () => userWith('hr@x.co', 'JOB_ADD', 'JOB_EDIT', 'JOB_DELETE').then((x) => x.c);
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const deptCount = async () => Number((await rowsOf('SELECT count(*) n FROM job'))[0].n);

describe('S3-DEV-02 list', () => {
  test('needs a login', async () => assert.equal((await anon().get('/api/jobs')).status, 401));

  test('returns the sample jobs ordered by code with the in-use count', async () => {
    const { c } = await userWith('v@x.co', 'JOB_HISTORY_VIEW');
    const r = await c.get('/api/jobs');
    assert.equal(r.status, 200);
    assert.equal(r.body.total, await deptCount());
    const codes = r.body.jobs.map((d) => d.jobCode);
    assert.deepEqual(codes, [...codes].sort());
    const vp = r.body.jobs.find((d) => d.jobCode === 'VP');
    assert.equal(vp.jobDesc, 'Vice president');
    assert.equal(vp.inUse, true);
    const expected = Number((await rowsOf(`SELECT count(*) n FROM jobhistory WHERE jobcode='VP'`))[0].n);
    assert.equal(vp.jobHistoryCount, expected);
    const unused = r.body.jobs.find((d) => d.jobCode === 'HRS');
    assert.equal(unused.inUse, unused.jobHistoryCount > 0);
  });

  test('search matches code or name, ignoring case', async () => {
    const { c } = await userWith('v@x.co', 'JOB_EDIT');
    const byName = await c.get('/api/jobs?search=sales agent');
    assert.deepEqual(byName.body.jobs.map((d) => d.jobCode), ['SA1', 'SA2']);
    const byCode = await c.get('/api/jobs?search=hrs');
    assert.deepEqual(byCode.body.jobs.map((d) => d.jobCode), ['HRS']);
    assert.equal((await c.get('/api/jobs?search=nothing-here')).body.total, 0);
  });

  test('search treats % and _ as plain characters', async () => {
    const { c } = await userWith('v@x.co', 'JOB_EDIT');
    assert.equal((await c.get('/api/jobs?search=%25')).body.total, 0);
    assert.equal((await c.get('/api/jobs?search=_')).body.total, 0);
  });

  test('paging', async () => {
    const { c } = await userWith('v@x.co', 'JOB_EDIT');
    const p1 = await c.get('/api/jobs?pageSize=5&page=1');
    const p3 = await c.get('/api/jobs?pageSize=5&page=3');
    assert.equal(p1.body.jobs.length, 5);
    assert.equal(p1.body.total, await deptCount());
    assert.equal(p3.body.jobs.length, (await deptCount()) - 10);
    assert.equal((await c.get('/api/jobs?page=99')).body.jobs.length, 0);
    assert.equal((await c.get('/api/jobs?pageSize=1000')).body.pageSize, 100);
  });

  test('a search sent twice is ignored instead of crashing', async () => {
    const { c } = await userWith('v@x.co', 'JOB_EDIT');
    assert.equal((await c.get('/api/jobs?search=a&search=b')).status, 200);
  });
});

describe('S3-DEV-02 view one', () => {
  test('returns it, accepts lower case, 404 for unknown or odd codes', async () => {
    const { c } = await userWith('v@x.co', 'JOB_EDIT');
    const ok = await c.get('/api/jobs/vp');
    assert.equal(ok.status, 200);
    assert.equal(ok.body.job.jobCode, 'VP');
    assert.equal((await c.get('/api/jobs/ZZZ')).status, 404);
    assert.equal((await c.get('/api/jobs/TOOLONG')).status, 404);
    assert.equal((await c.get('/api/jobs/a%20b')).status, 404);
  });
});

describe('S3-DEV-02 add', () => {
  test('creates a job (code upper-cased, name trimmed) with 201', async () => {
    const c = await full();
    const r = await c.post('/api/jobs', { jobCode: ' mkt ', jobDesc: '  Marketing ' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.job.jobCode, 'MKT');
    assert.equal(r.body.job.jobDesc, 'Marketing');
    assert.equal(r.body.job.inUse, false);
    const [row] = await rowsOf(`SELECT jobdesc FROM job WHERE jobcode='MKT'`);
    assert.equal(row.jobdesc, 'Marketing');
  });

  test('accepts 2-character codes like VP and codes with digits', async () => {
    const c = await full();
    assert.equal((await c.post('/api/jobs', { jobCode: 'QA', jobDesc: 'Quality' })).status, 201);
    assert.equal((await c.post('/api/jobs', { jobCode: 'B3X', jobDesc: 'Level 3X' })).status, 201);
  });

  const bad = [
    ['no body', {}, ['jobCode', 'jobDesc']],
    ['code too short', { jobCode: 'A', jobDesc: 'X' }, ['jobCode']],
    ['code too long', { jobCode: 'ABCDE', jobDesc: 'X' }, ['jobCode']],
    ['code with symbol', { jobCode: 'A-B', jobDesc: 'X' }, ['jobCode']],
    ['code not a string', { jobCode: 12, jobDesc: 'X' }, ['jobCode']],
    ['name blank', { jobCode: 'MKT', jobDesc: '   ' }, ['jobDesc']],
    ['name not a string', { jobCode: 'MKT', jobDesc: ['a'] }, ['jobDesc']],
    ['name 21 characters', { jobCode: 'MKT', jobDesc: 'x'.repeat(21) }, ['jobDesc']],
    ['name with control character', { jobCode: 'MKT', jobDesc: 'Mar\u0000keting' }, ['jobDesc']],
  ];
  for (const [label, body, fields] of bad) {
    test(`rejects: ${label} (400, nothing saved)`, async () => {
      const c = await full();
      const before = await deptCount();
      const r = await c.post('/api/jobs', body);
      assert.equal(r.status, 400, JSON.stringify(r.body));
      assert.deepEqual(Object.keys(r.body.errors).sort(), fields.sort());
      assert.equal(await deptCount(), before);
    });
  }

  test('a name of exactly 20 characters (emoji count once) is fine', async () => {
    const c = await full();
    assert.equal((await c.post('/api/jobs', { jobCode: 'EMO', jobDesc: '😀'.repeat(20) })).status, 201);
    assert.equal((await c.post('/api/jobs', { jobCode: 'EM2', jobDesc: '😀'.repeat(21) })).status, 400);
  });

  test('duplicate code -> 409 CODE_TAKEN (also in other case)', async () => {
    const c = await full();
    const r = await c.post('/api/jobs', { jobCode: 'vp', jobDesc: 'Another Desc' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'CODE_TAKEN');
    assert.ok(r.body.errors.jobCode);
  });

  test('duplicate name -> 409 DESC_TAKEN, ignoring case and outer spaces', async () => {
    const c = await full();
    const r = await c.post('/api/jobs', { jobCode: 'XYZ', jobDesc: ' VICE PRESIDENT ' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'DESC_TAKEN');
    assert.equal(r.body.errors.jobDesc.includes('VP'), true);
  });

  test('two people adding the same name at once: exactly one wins', async () => {
    const a = await full();
    const { c: b } = await userWith('hr2@x.co', 'JOB_ADD');
    const [r1, r2] = await Promise.all([
      a.post('/api/jobs', { jobCode: 'AAA', jobDesc: 'Race Dept' }),
      b.post('/api/jobs', { jobCode: 'BBB', jobDesc: 'Race Dept' }),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
    assert.equal(Number((await rowsOf(`SELECT count(*) n FROM job WHERE jobdesc='Race Dept'`))[0].n), 1);
  });

  test('two people adding the same code at once: exactly one wins', async () => {
    const a = await full();
    const { c: b } = await userWith('hr2@x.co', 'JOB_ADD');
    const [r1, r2] = await Promise.all([
      a.post('/api/jobs', { jobCode: 'RCE', jobDesc: 'Race One' }),
      b.post('/api/jobs', { jobCode: 'RCE', jobDesc: 'Race Two' }),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
  });
});

describe('S3-DEV-02 edit', () => {
  test('changes the name only; the code in the body is ignored', async () => {
    const c = await full();
    const r = await c.patch('/api/jobs/HRS', { jobDesc: 'HR Spec', jobCode: 'NEW' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.job.jobCode, 'HRS');
    assert.equal(r.body.job.jobDesc, 'HR Spec');
    assert.equal(Number((await rowsOf(`SELECT count(*) n FROM job WHERE jobcode='NEW'`))[0].n), 0);
  });

  test('a job in use can still be renamed (job history keeps pointing at the code)', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/jobs/VP', { jobDesc: 'Vice Pres' })).status, 200);
    assert.ok(Number((await rowsOf(`SELECT count(*) n FROM jobhistory WHERE jobcode='VP'`))[0].n) > 0);
  });

  test('renaming to its own name (any case) is not a clash and changes nothing', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/jobs/HRS', { jobDesc: 'hr specialist' })).status, 200);
  });

  test('another job\'s name -> 409 DESC_TAKEN', async () => {
    const c = await full();
    const r = await c.patch('/api/jobs/HRS', { jobDesc: 'Manager' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'DESC_TAKEN');
  });

  test('400 for empty body, blank or too-long name; 404 for unknown job', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/jobs/HRS', {})).status, 400);
    assert.equal((await c.patch('/api/jobs/HRS', { jobDesc: ' ' })).status, 400);
    assert.equal((await c.patch('/api/jobs/HRS', { jobDesc: 'x'.repeat(21) })).status, 400);
    assert.equal((await c.patch('/api/jobs/ZZZ', { jobDesc: 'Nope' })).status, 404);
    assert.equal((await c.patch('/api/jobs/TOOLONG', { jobDesc: 'Nope' })).status, 404);
  });
});

describe('S3-DEV-02 delete', () => {
  test('an unused job is soft deleted: it moves to Inactive, stays in the table and can be restored', async () => {
    const c = await full();
    await c.post('/api/jobs', { jobCode: 'TMP', jobDesc: 'Temporary' });
    const r = await c.delete('/api/jobs/TMP');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.job.jobCode, 'TMP');
    assert.equal(r.body.job.status, 'Inactive');
    assert.equal((await c.get('/api/jobs/TMP')).status, 200, 'still there');
    const active = await c.get('/api/jobs?status=active&search=TMP');
    const inactive = await c.get('/api/jobs?status=inactive&search=TMP');
    assert.deepEqual(active.body.items.map((x) => x.code), []);
    assert.deepEqual(inactive.body.items.map((x) => x.code), ['TMP']);
    assert.deepEqual(inactive.body.counts, { active: 0, inactive: 1, all: 1 });
    const back = await c.patch('/api/jobs/TMP/restore');
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(back.body.job.status, 'Active');
  });

  test('the screen format: items with code, name and status; code and name are accepted on add and edit', async () => {
    const c = await full();
    const made = await c.post('/api/jobs', { code: 'ZZ1', name: 'Screen Made' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal(made.body.job.jobCode, 'ZZ1');
    const edited = await c.patch('/api/jobs/ZZ1', { name: 'Screen Edited' });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const list = await c.get('/api/jobs?status=all&search=ZZ1');
    assert.equal(list.body.ok, true);
    assert.deepEqual(list.body.items.map((x) => [x.code, x.name, x.status]), [['ZZ1', 'Screen Edited', 'Active']]);
    assert.ok(list.body.counts && typeof list.body.counts.all === 'number');
  });

  test('restore rules: not deleted = 409, unknown = 404, a deleted job cannot be edited, delete twice = 409', async () => {
    const c = await full();
    await c.post('/api/jobs', { jobCode: 'TMP', jobDesc: 'Temporary' });
    const notDeleted = await c.patch('/api/jobs/TMP/restore');
    assert.equal(notDeleted.status, 409);
    assert.equal(notDeleted.body.code, 'NOT_DELETED');
    assert.equal((await c.patch('/api/jobs/ZZZ/restore')).status, 404);
    await c.delete('/api/jobs/TMP');
    assert.equal((await c.delete('/api/jobs/TMP')).status, 409);
    const edit = await c.patch('/api/jobs/TMP', { jobDesc: 'Changed' });
    assert.equal(edit.status, 409);
    assert.equal(edit.body.code, 'DELETED');
  });

  test('job history can no longer pick a deleted job; restoring brings it back', async () => {
    const c = await full();
    await c.post('/api/jobs', { jobCode: 'TMP', jobDesc: 'Temporary' });
    assert.equal(await histories.jobExists(db, 'TMP'), true);
    await c.delete('/api/jobs/TMP');
    assert.equal(await histories.jobExists(db, 'TMP'), false);
    await c.patch('/api/jobs/TMP/restore');
    assert.equal(await histories.jobExists(db, 'TMP'), true);
  });

  test('a bad status in the list is a 400; the default is active', async () => {
    const c = await full();
    assert.equal((await c.get('/api/jobs?status=bogus')).status, 400);
    const def = await c.get('/api/jobs');
    assert.equal(def.body.items.length, def.body.counts.active > 20 ? 20 : def.body.counts.active);
  });

  test('a job used by job history is refused (409) and stays', async () => {
    const c = await full();
    const before = await deptCount();
    const r = await c.delete('/api/jobs/VP');
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'HAS_ACTIVE_CHILDREN');
    assert.match(r.body.message ?? r.body.error ?? '', /job history record/);
    assert.equal(await deptCount(), before);
  });

  test('once its job history rows are gone, it can be deleted', async () => {
    const c = await full();
    await db.query(`DELETE FROM jobhistory WHERE jobcode='WMAN'`);
    assert.equal((await c.delete('/api/jobs/WMAN')).status, 200);
  });

  test('404 for unknown or odd codes; odd codes are 404', async () => {
    const c = await full();
    assert.equal((await c.delete('/api/jobs/ZZZ')).status, 404);
    assert.equal((await c.delete('/api/jobs/a%20b')).status, 404);
    await c.post('/api/jobs', { jobCode: 'TMP', jobDesc: 'Temporary' });
    assert.equal((await c.delete('/api/jobs/TMP')).status, 200);

  });
});

describe('S3-DEV-02 per-action rights', () => {
  test('each right does only its own action', async () => {
    const add = await userWith('a@x.co', 'JOB_ADD');
    const edit = await userWith('e@x.co', 'JOB_EDIT');
    const del = await userWith('d@x.co', 'JOB_DELETE');
    assert.equal((await edit.c.post('/api/jobs', { jobCode: 'AAA', jobDesc: 'A' })).status, 403);
    assert.equal((await add.c.patch('/api/jobs/HRS', { jobDesc: 'Changed' })).status, 403);
    assert.equal((await add.c.delete('/api/jobs/HRS')).status, 403);
    assert.equal((await del.c.post('/api/jobs', { jobCode: 'AAA', jobDesc: 'A' })).status, 403);
    assert.equal((await add.c.post('/api/jobs', { jobCode: 'AAA', jobDesc: 'A' })).status, 201);
    assert.equal((await edit.c.patch('/api/jobs/AAA', { jobDesc: 'AA' })).status, 200);
    assert.equal((await del.c.delete('/api/jobs/AAA')).status, 200);
  });

  test('a customer/product right does not open jobs', async () => {
    const { c } = await userWith('o@x.co', 'CUSTOMER_ADD', 'PRODUCT_ADD');
    assert.equal((await c.get('/api/jobs')).status, 403);
  });
});

describe('S3-DEV-02 audit log and stamp', () => {
  beforeEach(async () => { await loadAuditTriggers(); });

  const trail = (code) => rowsOf(
    `SELECT action, action_by FROM audit_log WHERE table_name ILIKE 'job' AND record_key=$1 ORDER BY audit_id`,
    [code],
  );

  test('add, edit and delete are each in the audit log with the user who did it', async () => {
    const { c } = await userWith('hr@x.co', 'JOB_ADD', 'JOB_EDIT', 'JOB_DELETE');
    await c.post('/api/jobs', { jobCode: 'AUD', jobDesc: 'Audit Me' });
    await c.patch('/api/jobs/AUD', { jobDesc: 'Audited' });
    await c.delete('/api/jobs/AUD');
    const rows = await trail('AUD');
    assert.deepEqual(rows.map((r) => r.action), ['ADD', 'EDIT', 'EDIT', 'DELETE']); // the delete also updates deleted_at, which the trigger logs as EDIT
    for (const r of rows) assert.equal(r.action_by, 'hr@x.co');
  });

  test('renaming to the same name writes no audit row', async () => {
    const c = await full();
    await c.post('/api/jobs', { jobCode: 'AUD', jobDesc: 'Audit Me' });
    await c.patch('/api/jobs/AUD', { jobDesc: 'Audit Me' });
    assert.equal((await trail('AUD')).length, 1);
  });

  test('a refused delete writes nothing', async () => {
    const c = await full();
    await c.delete('/api/jobs/VP');
    assert.equal((await trail('VP')).length, 0);
  });

  test('only the superadmin sees the stamp (a normal user and an admin do not)', async () => {
    const hr = await full();
    await hr.post('/api/jobs', { jobCode: 'STP', jobDesc: 'Stamped' });
    const { c: plain } = await userWith('p@x.co', 'JOB_EDIT');
    assert.equal('stamp' in (await plain.get('/api/jobs/STP')).body.job, false);

    const adminId = await seedUser({ email: 'adm@x.co', role: 'admin', first: 'Ada', last: 'Min' });
    await give(adminId, 'JOB_EDIT'); // an admin still needs a module right to open the screen
    const admin = await as('adm@x.co');
    assert.equal('stamp' in (await admin.get('/api/jobs/STP')).body.job, false); // an admin does not
    assert.equal('stamp' in (await admin.get('/api/jobs?search=STP')).body.jobs[0], false);

    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sue', last: 'Boss' });
    const sup = await as('sa@x.co');
    const one = (await sup.get('/api/jobs/STP')).body.job;
    assert.equal(one.stamp.action, 'CREATED');
    const list = (await sup.get('/api/jobs?search=STP')).body.jobs[0];
    assert.equal(list.stamp.action, 'CREATED');
    await hr.patch('/api/jobs/STP', { jobDesc: 'Stamped 2' });
    assert.equal((await sup.get('/api/jobs/STP')).body.job.stamp.action, 'EDITED');
  });

  test('admin with no module right is refused; superadmin is allowed', async () => {
    await seedUser({ email: 'adm@x.co', role: 'admin' });
    await seedUser({ email: 'sup@x.co', role: 'superadmin' });
    assert.equal((await (await as('adm@x.co')).get('/api/jobs')).status, 403);
    assert.equal((await (await as('sup@x.co')).get('/api/jobs')).status, 200);
  });
});
