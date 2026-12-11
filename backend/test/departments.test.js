import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as histories from '../src/repositories/jobhistory.repository.js';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables(); // Karla's real department + jobHistory tables and sample rows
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
const full = () => userWith('hr@x.co', 'DEPARTMENT_ADD', 'DEPARTMENT_EDIT', 'DEPARTMENT_DELETE').then((x) => x.c);
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const deptCount = async () => Number((await rowsOf('SELECT count(*) n FROM department'))[0].n);

describe('S3-DEV-01 list', () => {
  test('needs a login', async () => assert.equal((await anon().get('/api/departments')).status, 401));

  test('returns the sample departments ordered by code with the in-use count', async () => {
    const { c } = await userWith('v@x.co', 'JOB_HISTORY_VIEW');
    const r = await c.get('/api/departments');
    assert.equal(r.status, 200);
    assert.equal(r.body.total, await deptCount());
    const codes = r.body.departments.map((d) => d.deptCode);
    assert.deepEqual(codes, [...codes].sort());
    const it = r.body.departments.find((d) => d.deptCode === 'IT');
    assert.equal(it.deptName, 'Information Tech');
    assert.equal(it.inUse, true);
    const expected = Number((await rowsOf(`SELECT count(*) n FROM jobhistory WHERE deptcode='IT'`))[0].n);
    assert.equal(it.jobHistoryCount, expected);
    const unused = r.body.departments.find((d) => d.deptCode === 'EXC');
    assert.equal(unused.inUse, unused.jobHistoryCount > 0);
  });

  test('search matches code or name, ignoring case', async () => {
    const { c } = await userWith('v@x.co', 'DEPARTMENT_EDIT');
    const byName = await c.get('/api/departments?search=sales');
    assert.deepEqual(byName.body.departments.map((d) => d.deptCode), ['BR1', 'BR2']);
    const byCode = await c.get('/api/departments?search=whs');
    assert.deepEqual(byCode.body.departments.map((d) => d.deptCode), ['WHS']);
    assert.equal((await c.get('/api/departments?search=nothing-here')).body.total, 0);
  });

  test('search treats % and _ as plain characters', async () => {
    const { c } = await userWith('v@x.co', 'DEPARTMENT_EDIT');
    assert.equal((await c.get('/api/departments?search=%25')).body.total, 0);
    assert.equal((await c.get('/api/departments?search=_')).body.total, 0);
  });

  test('paging', async () => {
    const { c } = await userWith('v@x.co', 'DEPARTMENT_EDIT');
    const p1 = await c.get('/api/departments?pageSize=3&page=1');
    const p3 = await c.get('/api/departments?pageSize=3&page=3');
    assert.equal(p1.body.departments.length, 3);
    assert.equal(p1.body.total, await deptCount());
    assert.equal(p3.body.departments.length, (await deptCount()) - 6);
    assert.equal((await c.get('/api/departments?page=99')).body.departments.length, 0);
    assert.equal((await c.get('/api/departments?pageSize=1000')).body.pageSize, 100);
  });

  test('a search sent twice is ignored instead of crashing', async () => {
    const { c } = await userWith('v@x.co', 'DEPARTMENT_EDIT');
    assert.equal((await c.get('/api/departments?search=a&search=b')).status, 200);
  });
});

describe('S3-DEV-01 view one', () => {
  test('returns it, accepts lower case, 404 for unknown or odd codes', async () => {
    const { c } = await userWith('v@x.co', 'DEPARTMENT_EDIT');
    const ok = await c.get('/api/departments/it');
    assert.equal(ok.status, 200);
    assert.equal(ok.body.department.deptCode, 'IT');
    assert.equal((await c.get('/api/departments/ZZZ')).status, 404);
    assert.equal((await c.get('/api/departments/TOOLONG')).status, 404);
    assert.equal((await c.get('/api/departments/a%20b')).status, 404);
  });
});

describe('S3-DEV-01 add', () => {
  test('creates a department (code upper-cased, name trimmed) with 201', async () => {
    const c = await full();
    const r = await c.post('/api/departments', { deptCode: ' mkt ', deptName: '  Marketing ' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.department.deptCode, 'MKT');
    assert.equal(r.body.department.deptName, 'Marketing');
    assert.equal(r.body.department.inUse, false);
    const [row] = await rowsOf(`SELECT deptname FROM department WHERE deptcode='MKT'`);
    assert.equal(row.deptname, 'Marketing');
  });

  test('accepts 2-character codes like IT and codes with digits', async () => {
    const c = await full();
    assert.equal((await c.post('/api/departments', { deptCode: 'QA', deptName: 'Quality' })).status, 201);
    assert.equal((await c.post('/api/departments', { deptCode: 'B3X', deptName: 'Branch 3X' })).status, 201);
  });

  const bad = [
    ['no body', {}, ['deptCode', 'deptName']],
    ['code too short', { deptCode: 'A', deptName: 'X' }, ['deptCode']],
    ['code too long', { deptCode: 'ABCD', deptName: 'X' }, ['deptCode']],
    ['code with symbol', { deptCode: 'A-B', deptName: 'X' }, ['deptCode']],
    ['code not a string', { deptCode: 12, deptName: 'X' }, ['deptCode']],
    ['name blank', { deptCode: 'MKT', deptName: '   ' }, ['deptName']],
    ['name not a string', { deptCode: 'MKT', deptName: ['a'] }, ['deptName']],
    ['name 21 characters', { deptCode: 'MKT', deptName: 'x'.repeat(21) }, ['deptName']],
    ['name with control character', { deptCode: 'MKT', deptName: 'Mar\u0000keting' }, ['deptName']],
  ];
  for (const [label, body, fields] of bad) {
    test(`rejects: ${label} (400, nothing saved)`, async () => {
      const c = await full();
      const before = await deptCount();
      const r = await c.post('/api/departments', body);
      assert.equal(r.status, 400, JSON.stringify(r.body));
      assert.deepEqual(Object.keys(r.body.errors).sort(), fields.sort());
      assert.equal(await deptCount(), before);
    });
  }

  test('a name of exactly 20 characters (emoji count once) is fine', async () => {
    const c = await full();
    assert.equal((await c.post('/api/departments', { deptCode: 'EMO', deptName: '😀'.repeat(20) })).status, 201);
    assert.equal((await c.post('/api/departments', { deptCode: 'EM2', deptName: '😀'.repeat(21) })).status, 400);
  });

  test('duplicate code -> 409 CODE_TAKEN (also in other case)', async () => {
    const c = await full();
    const r = await c.post('/api/departments', { deptCode: 'it', deptName: 'Another Name' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'CODE_TAKEN');
    assert.ok(r.body.errors.deptCode);
  });

  test('duplicate name -> 409 NAME_TAKEN, ignoring case and outer spaces', async () => {
    const c = await full();
    const r = await c.post('/api/departments', { deptCode: 'XYZ', deptName: ' information TECH ' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'NAME_TAKEN');
    assert.equal(r.body.errors.deptName.includes('IT'), true);
  });

  test('two people adding the same name at once: exactly one wins', async () => {
    const a = await full();
    const { c: b } = await userWith('hr2@x.co', 'DEPARTMENT_ADD');
    const [r1, r2] = await Promise.all([
      a.post('/api/departments', { deptCode: 'AAA', deptName: 'Race Dept' }),
      b.post('/api/departments', { deptCode: 'BBB', deptName: 'Race Dept' }),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
    assert.equal(Number((await rowsOf(`SELECT count(*) n FROM department WHERE deptname='Race Dept'`))[0].n), 1);
  });

  test('two people adding the same code at once: exactly one wins', async () => {
    const a = await full();
    const { c: b } = await userWith('hr2@x.co', 'DEPARTMENT_ADD');
    const [r1, r2] = await Promise.all([
      a.post('/api/departments', { deptCode: 'RCE', deptName: 'Race One' }),
      b.post('/api/departments', { deptCode: 'RCE', deptName: 'Race Two' }),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
  });
});

describe('S3-DEV-01 edit', () => {
  test('changes the name only; the code in the body is ignored', async () => {
    const c = await full();
    const r = await c.patch('/api/departments/EXC', { deptName: 'Executives', deptCode: 'NEW' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.department.deptCode, 'EXC');
    assert.equal(r.body.department.deptName, 'Executives');
    assert.equal(Number((await rowsOf(`SELECT count(*) n FROM department WHERE deptcode='NEW'`))[0].n), 0);
  });

  test('a department in use can still be renamed (job history keeps pointing at the code)', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/departments/IT', { deptName: 'Info Technology' })).status, 200);
    assert.ok(Number((await rowsOf(`SELECT count(*) n FROM jobhistory WHERE deptcode='IT'`))[0].n) > 0);
  });

  test('renaming to its own name (any case) is not a clash and changes nothing', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/departments/EXC', { deptName: 'executive' })).status, 200);
  });

  test('another department\'s name -> 409 NAME_TAKEN', async () => {
    const c = await full();
    const r = await c.patch('/api/departments/EXC', { deptName: 'Warehouse' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'NAME_TAKEN');
  });

  test('400 for empty body, blank or too-long name; 404 for unknown department', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/departments/EXC', {})).status, 400);
    assert.equal((await c.patch('/api/departments/EXC', { deptName: ' ' })).status, 400);
    assert.equal((await c.patch('/api/departments/EXC', { deptName: 'x'.repeat(21) })).status, 400);
    assert.equal((await c.patch('/api/departments/ZZZ', { deptName: 'Nope' })).status, 404);
    assert.equal((await c.patch('/api/departments/TOOLONG', { deptName: 'Nope' })).status, 404);
  });
});

describe('S3-DEV-01 delete', () => {
  test('an unused department is soft deleted: it moves to Inactive, stays in the table and can be restored', async () => {
    const c = await full();
    await c.post('/api/departments', { deptCode: 'TMP', deptName: 'Temporary' });
    const r = await c.delete('/api/departments/TMP');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.department.deptCode, 'TMP');
    assert.equal(r.body.department.status, 'Inactive');
    assert.equal((await c.get('/api/departments/TMP')).status, 200, 'still there');
    const active = await c.get('/api/departments?status=active&search=TMP');
    const inactive = await c.get('/api/departments?status=inactive&search=TMP');
    assert.deepEqual(active.body.items.map((x) => x.code), []);
    assert.deepEqual(inactive.body.items.map((x) => x.code), ['TMP']);
    assert.deepEqual(inactive.body.counts, { active: 0, inactive: 1, all: 1 });
    const back = await c.patch('/api/departments/TMP/restore');
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(back.body.department.status, 'Active');
  });

  test('the screen format: items with code, name and status; code and name are accepted on add and edit', async () => {
    const c = await full();
    const made = await c.post('/api/departments', { code: 'ZZ1', name: 'Screen Made' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal(made.body.department.deptCode, 'ZZ1');
    const edited = await c.patch('/api/departments/ZZ1', { name: 'Screen Edited' });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const list = await c.get('/api/departments?status=all&search=ZZ1');
    assert.equal(list.body.ok, true);
    assert.deepEqual(list.body.items.map((x) => [x.code, x.name, x.status]), [['ZZ1', 'Screen Edited', 'Active']]);
    assert.ok(list.body.counts && typeof list.body.counts.all === 'number');
  });

  test('restore rules: not deleted = 409, unknown = 404, a deleted department cannot be edited, delete twice = 409', async () => {
    const c = await full();
    await c.post('/api/departments', { deptCode: 'TMP', deptName: 'Temporary' });
    const notDeleted = await c.patch('/api/departments/TMP/restore');
    assert.equal(notDeleted.status, 409);
    assert.equal(notDeleted.body.code, 'NOT_DELETED');
    assert.equal((await c.patch('/api/departments/ZZZ/restore')).status, 404);
    await c.delete('/api/departments/TMP');
    assert.equal((await c.delete('/api/departments/TMP')).status, 409);
    const edit = await c.patch('/api/departments/TMP', { deptName: 'Changed' });
    assert.equal(edit.status, 409);
    assert.equal(edit.body.code, 'DELETED');
  });

  test('job history can no longer pick a deleted department; restoring brings it back', async () => {
    const c = await full();
    await c.post('/api/departments', { deptCode: 'TMP', deptName: 'Temporary' });
    assert.equal(await histories.departmentExists(db, 'TMP'), true);
    await c.delete('/api/departments/TMP');
    assert.equal(await histories.departmentExists(db, 'TMP'), false);
    await c.patch('/api/departments/TMP/restore');
    assert.equal(await histories.departmentExists(db, 'TMP'), true);
  });

  test('a bad status in the list is a 400; the default is active', async () => {
    const c = await full();
    assert.equal((await c.get('/api/departments?status=bogus')).status, 400);
    const def = await c.get('/api/departments');
    assert.equal(def.body.items.length, def.body.counts.active > 20 ? 20 : def.body.counts.active);
  });

  test('a department used by job history is refused (409) and stays', async () => {
    const c = await full();
    const before = await deptCount();
    const r = await c.delete('/api/departments/IT');
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'HAS_ACTIVE_CHILDREN');
    assert.match(r.body.message ?? r.body.error ?? '', /job history record/);
    assert.equal(await deptCount(), before);
  });

  test('once its job history rows are gone, it can be deleted', async () => {
    const c = await full();
    await db.query(`DELETE FROM jobhistory WHERE deptcode='BR1'`);
    assert.equal((await c.delete('/api/departments/BR1')).status, 200);
  });

  test('404 for unknown or odd codes; odd codes are 404', async () => {
    const c = await full();
    assert.equal((await c.delete('/api/departments/ZZZ')).status, 404);
    assert.equal((await c.delete('/api/departments/a%20b')).status, 404);
    await c.post('/api/departments', { deptCode: 'TMP', deptName: 'Temporary' });
    assert.equal((await c.delete('/api/departments/TMP')).status, 200);

  });
});

describe('S3-DEV-01 per-action rights', () => {
  test('each right does only its own action', async () => {
    const add = await userWith('a@x.co', 'DEPARTMENT_ADD');
    const edit = await userWith('e@x.co', 'DEPARTMENT_EDIT');
    const del = await userWith('d@x.co', 'DEPARTMENT_DELETE');
    assert.equal((await edit.c.post('/api/departments', { deptCode: 'AAA', deptName: 'A' })).status, 403);
    assert.equal((await add.c.patch('/api/departments/EXC', { deptName: 'Changed' })).status, 403);
    assert.equal((await add.c.delete('/api/departments/EXC')).status, 403);
    assert.equal((await del.c.post('/api/departments', { deptCode: 'AAA', deptName: 'A' })).status, 403);
    assert.equal((await add.c.post('/api/departments', { deptCode: 'AAA', deptName: 'A' })).status, 201);
    assert.equal((await edit.c.patch('/api/departments/AAA', { deptName: 'AA' })).status, 200);
    assert.equal((await del.c.delete('/api/departments/AAA')).status, 200);
  });

  test('a customer/product right does not open departments', async () => {
    const { c } = await userWith('o@x.co', 'CUSTOMER_ADD', 'PRODUCT_ADD');
    assert.equal((await c.get('/api/departments')).status, 403);
  });
});

describe('S3-DEV-01 audit log and stamp', () => {
  beforeEach(async () => { await loadAuditTriggers(); });

  const trail = (code) => rowsOf(
    `SELECT action, action_by FROM audit_log WHERE table_name ILIKE 'department' AND record_key=$1 ORDER BY audit_id`,
    [code],
  );

  test('add, edit and delete are each in the audit log with the user who did it', async () => {
    const { c } = await userWith('hr@x.co', 'DEPARTMENT_ADD', 'DEPARTMENT_EDIT', 'DEPARTMENT_DELETE');
    await c.post('/api/departments', { deptCode: 'AUD', deptName: 'Audit Me' });
    await c.patch('/api/departments/AUD', { deptName: 'Audited' });
    await c.delete('/api/departments/AUD');
    const rows = await trail('AUD');
    assert.deepEqual(rows.map((r) => r.action), ['ADD', 'EDIT', 'EDIT', 'DELETE']); // the delete also updates deleted_at, which the trigger logs as EDIT
    for (const r of rows) assert.equal(r.action_by, 'hr@x.co');
  });

  test('renaming to the same name writes no audit row', async () => {
    const c = await full();
    await c.post('/api/departments', { deptCode: 'AUD', deptName: 'Audit Me' });
    await c.patch('/api/departments/AUD', { deptName: 'Audit Me' });
    assert.equal((await trail('AUD')).length, 1);
  });

  test('a refused delete writes nothing', async () => {
    const c = await full();
    await c.delete('/api/departments/IT');
    assert.equal((await trail('IT')).length, 0);
  });

  test('only the superadmin sees the stamp (a normal user and an admin do not)', async () => {
    const hr = await full();
    await hr.post('/api/departments', { deptCode: 'STP', deptName: 'Stamped' });
    const { c: plain } = await userWith('p@x.co', 'DEPARTMENT_EDIT');
    assert.equal('stamp' in (await plain.get('/api/departments/STP')).body.department, false);

    const adminId = await seedUser({ email: 'adm@x.co', role: 'admin', first: 'Ada', last: 'Min' });
    await give(adminId, 'DEPARTMENT_EDIT'); // an admin still needs a module right to open the screen
    const admin = await as('adm@x.co');
    assert.equal('stamp' in (await admin.get('/api/departments/STP')).body.department, false); // an admin does not
    assert.equal('stamp' in (await admin.get('/api/departments?search=STP')).body.departments[0], false);

    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sue', last: 'Boss' });
    const sup = await as('sa@x.co');
    const one = (await sup.get('/api/departments/STP')).body.department;
    assert.equal(one.stamp.action, 'CREATED');
    const list = (await sup.get('/api/departments?search=STP')).body.departments[0];
    assert.equal(list.stamp.action, 'CREATED');
    await hr.patch('/api/departments/STP', { deptName: 'Stamped 2' });
    assert.equal((await sup.get('/api/departments/STP')).body.department.stamp.action, 'EDITED');
  });

  test('admin with no module right is refused; superadmin is allowed', async () => {
    await seedUser({ email: 'adm@x.co', role: 'admin' });
    await seedUser({ email: 'sup@x.co', role: 'superadmin' });
    assert.equal((await (await as('adm@x.co')).get('/api/departments')).status, 403);
    assert.equal((await (await as('sup@x.co')).get('/api/departments')).status, 200);
  });
});
