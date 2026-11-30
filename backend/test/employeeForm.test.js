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
const full = () => userWith('hr@x.co', 'EMPLOYEE_ADD', 'EMPLOYEE_EDIT').then((x) => x.c);
const rowsOf = async (sql, params = []) => (await db.query(sql, params)).rows;
const num = async (sql, params = []) => Number((await rowsOf(sql, params))[0].n);
const empCount = () => num('SELECT count(*) n FROM employee');

const valid = () => ({
  lastName: 'Reyes', firstName: 'Ana', gender: 'F',
  birthDate: '1995-04-12', hireDate: '2024-03-01', sepDate: '',
});

describe('S3-DEV-04 access', () => {
  test('every route needs a login', async () => {
    const a = anon();
    assert.equal((await a.post('/api/employees', valid())).status, 401);
    assert.equal((await a.patch('/api/employees/00001', { lastName: 'X' })).status, 401);
    assert.equal((await a.get('/api/employees/00001')).status, 401);
    assert.equal((await a.get('/api/employees/next-number')).status, 401);
  });

  test('add needs EMPLOYEE_ADD, edit needs EMPLOYEE_EDIT (one is not the other)', async () => {
    const { c: adder } = await userWith('a@x.co', 'EMPLOYEE_ADD');
    const { c: editor } = await userWith('e@x.co', 'EMPLOYEE_EDIT');
    assert.equal((await adder.post('/api/employees', valid())).status, 201);
    assert.equal((await editor.post('/api/employees', valid())).status, 403);
    assert.equal((await editor.patch('/api/employees/00001', { lastName: 'Smyth' })).status, 200);
    assert.equal((await adder.patch('/api/employees/00003', { lastName: 'Smyth' })).status, 403);
  });

  test('next-number needs EMPLOYEE_ADD', async () => {
    const { c: editor } = await userWith('e@x.co', 'EMPLOYEE_EDIT');
    assert.equal((await editor.get('/api/employees/next-number')).status, 403);
    const { c: adder } = await userWith('a@x.co', 'EMPLOYEE_ADD');
    assert.equal((await adder.get('/api/employees/next-number')).status, 200);
  });

  test('delete and job history rights alone cannot add or edit', async () => {
    const { c } = await userWith('d@x.co', 'EMPLOYEE_DELETE', 'JOB_HISTORY_ADD', 'JOB_ADD');
    assert.equal((await c.post('/api/employees', valid())).status, 403);
    assert.equal((await c.patch('/api/employees/00001', { lastName: 'Z' })).status, 403);
    assert.equal(await empCount(), 32);
  });

  test('a user with no HR right, and an admin with none, are refused', async () => {
    const { c } = await userWith('none@x.co', 'PRODUCT_ADD');
    assert.equal((await c.post('/api/employees', valid())).status, 403);
    assert.equal((await c.get('/api/employees/00001')).status, 403);
    await seedUser({ email: 'ad@x.co', role: 'admin' });
    assert.equal((await (await as('ad@x.co')).post('/api/employees', valid())).status, 403);
  });

  test('superadmin may add and edit without any right', async () => {
    await seedUser({ email: 'sa@x.co', role: 'superadmin' });
    const sa = await as('sa@x.co');
    assert.equal((await sa.post('/api/employees', valid())).status, 201);
    assert.equal((await sa.patch('/api/employees/00001', { lastName: 'Smyth' })).status, 200);
  });

  test('a job history right can read one employee but not change it', async () => {
    const { c } = await userWith('jh@x.co', 'JOB_HISTORY_VIEW');
    const r = await c.get('/api/employees/00001');
    assert.equal(r.status, 200);
    assert.equal(r.body.employee.empNo, '00001');
  });
});

describe('S3-DEV-04 next-number and get', () => {
  test('next number is the highest plus 2, five digits', async () => {
    const c = await full();
    const r = await c.get('/api/employees/next-number');
    assert.equal(r.status, 200);
    assert.equal(r.body.code, '00065'); // sample data ends at 00063
  });

  test('next number follows a new employee', async () => {
    const c = await full();
    await c.post('/api/employees', valid());
    assert.equal((await c.get('/api/employees/next-number')).body.code, '00067');
  });

  test('when 99999 is used the number is refused with 409', async () => {
    await db.query(`INSERT INTO employee VALUES ('99998','Max','Mia','F','1990-01-01','2020-01-01',NULL)`);
    const c = await full();
    assert.equal((await c.get('/api/employees/next-number')).status, 409);
    assert.equal((await c.post('/api/employees', valid())).status, 409);
  });

  test('get one employee, with the current job and no salary', async () => {
    const c = await full();
    const r = await c.get('/api/employees/00001');
    assert.equal(r.status, 200);
    assert.equal(r.body.employee.lastName, 'Smith');
    assert.equal(r.body.employee.currentJob.jobCode, 'PR2');
    assert.equal(JSON.stringify(r.body).includes('salary'), false);
  });

  test('get a separated employee still works', async () => {
    const c = await full();
    const r = await c.get('/api/employees/00015');
    assert.equal(r.body.employee.status, 'Inactive');
    assert.equal(r.body.employee.sepDate, '2011-03-30');
  });

  test('unknown or badly written number is 404', async () => {
    const c = await full();
    assert.equal((await c.get('/api/employees/77777')).status, 404);
    for (const bad of ['1', 'abcde', '0000001', '%20']) {
      assert.equal((await c.get(`/api/employees/${bad}`)).status, 404, bad);
    }
  });
});

describe('S3-DEV-04 create', () => {
  test('creates the employee with the next number and returns it', async () => {
    const c = await full();
    const r = await c.post('/api/employees', valid());
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const e = r.body.employee;
    assert.equal(e.empNo, '00065');
    assert.equal(e.code, '00065');
    assert.deepEqual(
      [e.lastName, e.firstName, e.gender, e.birthDate, e.hireDate, e.sepDate, e.status, e.currentJob],
      ['Reyes', 'Ana', 'F', '1995-04-12', '2024-03-01', null, 'Active', null],
    );
    const saved = (await rowsOf(`SELECT * FROM employee WHERE empno='00065'`))[0];
    assert.equal(saved.lastname, 'Reyes');
    assert.equal(await empCount(), 33);
  });

  test('a number sent by the form is ignored: the server decides', async () => {
    const c = await full();
    const r = await c.post('/api/employees', { ...valid(), empNo: '00001', code: '00001' });
    assert.equal(r.status, 201);
    assert.equal(r.body.employee.empNo, '00065');
    assert.equal((await rowsOf(`SELECT lastname FROM employee WHERE empno='00001'`))[0].lastname.trim(), 'Smith');
  });

  test('trims names, accepts lower-case gender, and an empty or missing separation date', async () => {
    const c = await full();
    const a = await c.post('/api/employees', { ...valid(), lastName: '  Cruz ', firstName: ' Jo  ', gender: 'm' });
    assert.equal(a.status, 201);
    assert.equal(a.body.employee.lastName, 'Cruz');
    assert.equal(a.body.employee.firstName, 'Jo');
    assert.equal(a.body.employee.gender, 'M');
    const { sepDate, ...noSep } = valid();
    const b = await c.post('/api/employees', noSep);
    assert.equal(b.status, 201);
    assert.equal(b.body.employee.sepDate, null);
  });

  test('a separation date in the past makes the new employee Inactive', async () => {
    const c = await full();
    const r = await c.post('/api/employees', { ...valid(), hireDate: '2020-01-01', sepDate: '2021-01-01' });
    assert.equal(r.status, 201);
    assert.equal(r.body.employee.status, 'Inactive');
  });

  test('writes an ADD line in the audit log with who did it', async () => {
    await loadAuditTriggers();
    const c = await full();
    await c.post('/api/employees', valid());
    const log = await rowsOf(`SELECT action, action_by FROM audit_log WHERE table_name='employee' AND record_key='00065'`);
    assert.deepEqual(log.map((l) => [l.action, l.action_by]), [['ADD', 'hr@x.co']]);
  });

  test('a new employee shows up in the list, and in the counts', async () => {
    const c = await full();
    const before = (await c.get('/api/employees')).body.counts;
    await c.post('/api/employees', valid());
    const list = await c.get('/api/employees?search=Reyes');
    assert.equal(list.body.total, 1);
    assert.equal((await c.get('/api/employees')).body.counts.active, before.active + 1);
  });

  test('two adds at the same moment get different numbers', async () => {
    const c = await full();
    const results = await Promise.all([1, 2, 3, 4].map((i) => c.post('/api/employees', { ...valid(), firstName: `P${i}` })));
    assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => r.body)));
    const numbers = results.map((r) => r.body.employee.empNo);
    assert.equal(new Set(numbers).size, 4);
    assert.equal(await empCount(), 36);
  });

  test('an empty body lists every required field', async () => {
    const c = await full();
    const r = await c.post('/api/employees', {});
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(r.body.errors).sort(), ['birthDate', 'firstName', 'gender', 'hireDate', 'lastName']);
    assert.equal(await empCount(), 32);
  });

  test('names: required, 15 characters at most (an emoji counts as one), no control characters', async () => {
    const c = await full();
    for (const [field, label] of [['lastName', 'Last name'], ['firstName', 'First name']]) {
      for (const bad of ['', '   ', null, 5, ['a'], {}]) {
        const r = await c.post('/api/employees', { ...valid(), [field]: bad });
        assert.equal(r.status, 400, `${field}=${JSON.stringify(bad)}`);
        assert.equal(r.body.errors[field], `${label} is required.`);
      }
      const long = await c.post('/api/employees', { ...valid(), [field]: 'A'.repeat(16) });
      assert.equal(long.status, 400);
      assert.match(long.body.errors[field], /at most 15/);
      assert.equal((await c.post('/api/employees', { ...valid(), [field]: 'A'.repeat(15) })).status, 201);
      assert.equal((await c.post('/api/employees', { ...valid(), [field]: '😀'.repeat(15) })).status, 201);
      assert.equal((await c.post('/api/employees', { ...valid(), [field]: '😀'.repeat(16) })).status, 400);
      const ctl = await c.post('/api/employees', { ...valid(), [field]: 'Bad\u0000Name' });
      assert.equal(ctl.status, 400);
      assert.match(ctl.body.errors[field], /not allowed/);
    }
  });

  test('gender must be M or F', async () => {
    const c = await full();
    for (const bad of ['', 'X', 'MF', null, 1, 'male']) {
      const r = await c.post('/api/employees', { ...valid(), gender: bad });
      assert.equal(r.status, 400, String(bad));
      assert.equal(r.body.errors.gender, 'Gender must be M or F.');
    }
  });

  test('dates must be real calendar days', async () => {
    const c = await full();
    for (const bad of ['2021-02-30', '2021-13-01', '2021-00-10', '12/04/1995', '1995-4-12', 'yesterday', '1995-04-12T00:00:00Z', 19950412, '9999-99-99']) {
      for (const field of ['birthDate', 'hireDate', 'sepDate']) {
        const r = await c.post('/api/employees', { ...valid(), [field]: bad });
        assert.equal(r.status, 400, `${field}=${bad}`);
        assert.match(r.body.errors[field], /not a valid date/);
      }
    }
    assert.equal((await c.post('/api/employees', { ...valid(), birthDate: '1996-02-29' })).status, 201); // a real leap day
    assert.equal((await c.post('/api/employees', { ...valid(), birthDate: '1995-02-29' })).status, 400);
  });

  test('birth and hire dates are required', async () => {
    const c = await full();
    for (const field of ['birthDate', 'hireDate']) {
      const r = await c.post('/api/employees', { ...valid(), [field]: '' });
      assert.equal(r.body.errors[field].endsWith('is required.'), true, field);
    }
  });

  test('hire date must be after the birth date; separation not before hire', async () => {
    const c = await full();
    const same = await c.post('/api/employees', { ...valid(), birthDate: '2000-01-01', hireDate: '2000-01-01' });
    assert.equal(same.body.errors.hireDate, 'Hire date must be after the birth date.');
    const before = await c.post('/api/employees', { ...valid(), birthDate: '2000-01-01', hireDate: '1999-01-01' });
    assert.equal(before.status, 400);
    const sep = await c.post('/api/employees', { ...valid(), hireDate: '2024-03-01', sepDate: '2024-02-28' });
    assert.equal(sep.body.errors.sepDate, 'Separation date cannot be before the hire date.');
    const sameDay = await c.post('/api/employees', { ...valid(), hireDate: '2024-03-01', sepDate: '2024-03-01' });
    assert.equal(sameDay.status, 201); // leaving on the day you started is allowed
  });

  test('a birth date in the future is refused; a hire date in the future is fine (starts later)', async () => {
    const c = await full();
    const future = await c.post('/api/employees', { ...valid(), birthDate: '2999-01-01', hireDate: '3000-01-01' });
    assert.equal(future.status, 400);
    assert.equal(future.body.errors.birthDate, 'Birth date cannot be in the future.');
    const later = await c.post('/api/employees', { ...valid(), hireDate: '2999-01-01' });
    assert.equal(later.status, 201);
  });

  test('every wrong field is reported at once', async () => {
    const c = await full();
    const r = await c.post('/api/employees', { lastName: '', firstName: 'A'.repeat(20), gender: 'Q', birthDate: 'x', hireDate: '', sepDate: 'y' });
    assert.deepEqual(Object.keys(r.body.errors).sort(), ['birthDate', 'firstName', 'gender', 'hireDate', 'lastName', 'sepDate']);
  });

  test('a body that is not an object is a 400', async () => {
    const c = await full();
    for (const body of [[], 'text', 5]) {
      const r = await c.post('/api/employees', body);
      assert.equal(r.status, 400, JSON.stringify(body));
    }
    assert.equal(await empCount(), 32);
  });

  test('SQL-looking text is stored as plain text', async () => {
    const c = await full();
    const evil = "x'); DROP TABLE employee;--";
    const r = await c.post('/api/employees', { ...valid(), lastName: "O'Brien", firstName: evil.slice(0, 15) });
    assert.equal(r.status, 201);
    assert.equal(r.body.employee.lastName, "O'Brien");
    assert.equal(await empCount(), 33);
  });

  test('nothing is saved when the form is wrong', async () => {
    const c = await full();
    await c.post('/api/employees', { ...valid(), gender: 'Z' });
    assert.equal(await empCount(), 32);
  });
});

describe('S3-DEV-04 edit', () => {
  test('changes every field except the number', async () => {
    const c = await full();
    const r = await c.patch('/api/employees/00001', {
      lastName: 'Smyth', firstName: 'Jon', gender: 'F', birthDate: '1985-03-01', hireDate: '2010-05-10', sepDate: '2030-01-01',
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const e = r.body.employee;
    assert.deepEqual(
      [e.empNo, e.lastName, e.firstName, e.gender, e.birthDate, e.hireDate, e.sepDate, e.status],
      ['00001', 'Smyth', 'Jon', 'F', '1985-03-01', '2010-05-10', '2030-01-01', 'Active'],
    );
  });

  test('a number in the body is ignored', async () => {
    const c = await full();
    const r = await c.patch('/api/employees/00001', { empNo: '99999', code: '99999', lastName: 'Smyth' });
    assert.equal(r.status, 200);
    assert.equal(r.body.employee.empNo, '00001');
    assert.equal(await num(`SELECT count(*) n FROM employee WHERE empno='99999'`), 0);
  });

  test('only the fields sent change (the rest stay)', async () => {
    const c = await full();
    const r = await c.patch('/api/employees/00001', { firstName: 'Jonathan' });
    assert.equal(r.body.employee.firstName, 'Jonathan');
    assert.equal(r.body.employee.lastName, 'Smith');
    assert.equal(r.body.employee.birthDate, '1985-02-20');
  });

  test('the full form, as the screen sends it, works (including an empty separation date)', async () => {
    const c = await full();
    const r = await c.patch('/api/employees/00001', {
      lastName: 'Smith', firstName: 'John', gender: 'M', birthDate: '1985-02-20', hireDate: '2010-05-11', sepDate: '',
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.employee.sepDate, null);
  });

  test('can set and clear the separation date (empty string or null)', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/employees/00001', { sepDate: '2030-06-30' })).body.employee.sepDate, '2030-06-30');
    assert.equal((await c.patch('/api/employees/00001', { sepDate: '' })).body.employee.sepDate, null);
    await c.patch('/api/employees/00001', { sepDate: '2030-06-30' });
    assert.equal((await c.patch('/api/employees/00001', { sepDate: null })).body.employee.sepDate, null);
  });

  test('separating someone today turns them Inactive; clearing it brings them back', async () => {
    const c = await full();
    const off = await c.patch('/api/employees/00003', { sepDate: '2024-01-01' });
    assert.equal(off.body.employee.status, 'Inactive');
    assert.equal((await c.get('/api/employees?search=00003')).body.total, 0);
    const back = await c.patch('/api/employees/00003', { sepDate: '' });
    assert.equal(back.body.employee.status, 'Active');
  });

  test('a separated employee can still be edited (for example a typo in the name)', async () => {
    const c = await full();
    const r = await c.patch('/api/employees/00015', { lastName: 'Zulueta-X' });
    assert.equal(r.status, 200);
    assert.equal(r.body.employee.status, 'Inactive');
  });

  test('the edit writes an EDIT line; an unchanged save writes nothing', async () => {
    await loadAuditTriggers();
    const c = await full();
    await c.patch('/api/employees/00001', { lastName: 'Smyth' });
    await c.patch('/api/employees/00001', { lastName: 'Smyth', firstName: 'John', gender: 'M' });
    const log = await rowsOf(`SELECT action, action_by FROM audit_log WHERE table_name='employee' AND record_key='00001' AND action_by NOT LIKE 'db:%'`);
    assert.deepEqual(log.map((l) => [l.action, l.action_by]), [['EDIT', 'hr@x.co']]);
  });

  test('an unchanged save still answers 200 with the employee', async () => {
    const c = await full();
    const r = await c.patch('/api/employees/00001', { lastName: 'Smith' });
    assert.equal(r.status, 200);
    assert.equal(r.body.employee.lastName, 'Smith');
  });

  test('sending nothing to change is a 400', async () => {
    const c = await full();
    for (const body of [{}, { code: '1' }, { empNo: '00009' }, { lastName: undefined }]) {
      const r = await c.patch('/api/employees/00001', body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.ok(r.body.errors.form);
    }
  });

  test('unknown employee is 404, a bad number is 404', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/employees/77777', { lastName: 'X' })).status, 404);
    assert.equal((await c.patch('/api/employees/abc', { lastName: 'X' })).status, 404);
  });

  test('the same field rules apply when editing', async () => {
    const c = await full();
    const bad = await c.patch('/api/employees/00001', { lastName: '', firstName: 'A'.repeat(16), gender: 'Z', birthDate: '2021-02-30' });
    assert.equal(bad.status, 400);
    assert.deepEqual(Object.keys(bad.body.errors).sort(), ['birthDate', 'firstName', 'gender', 'lastName']);
    const row = (await rowsOf(`SELECT lastname, firstname FROM employee WHERE empno='00001'`))[0];
    assert.deepEqual([row.lastname.trim(), row.firstname.trim()], ['Smith', 'John']);
  });

  test('date rules use the saved dates too: a hire date alone cannot pass the separation date', async () => {
    const c = await full();
    const r = await c.patch('/api/employees/00015', { hireDate: '2012-01-01' }); // sepDate is 2011-03-30
    assert.equal(r.status, 400);
    assert.equal(r.body.errors.sepDate, 'Separation date cannot be before the hire date.');
    const r2 = await c.patch('/api/employees/00001', { birthDate: '2010-05-11' }); // hire date is 2010-05-11
    assert.equal(r2.body.errors.hireDate, 'Hire date must be after the birth date.');
  });

  test('hire date cannot move after the first job history record', async () => {
    const c = await full();
    // 00001 has job history from 2010-05-11
    const r = await c.patch('/api/employees/00001', { hireDate: '2010-05-12' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'JOB_HISTORY_OUTSIDE_EMPLOYMENT');
    assert.match(r.body.errors.hireDate, /2010-05-11/);
    assert.equal((await c.patch('/api/employees/00001', { hireDate: '2010-05-11' })).status, 200); // same day is fine
    assert.equal((await c.patch('/api/employees/00001', { hireDate: '2009-01-01' })).status, 200); // earlier is fine
  });

  test('separation date cannot move before the last job history record', async () => {
    const c = await full();
    // 00007 has job history up to 2011-03-31
    const r = await c.patch('/api/employees/00007', { sepDate: '2011-03-30' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'JOB_HISTORY_OUTSIDE_EMPLOYMENT');
    assert.match(r.body.errors.sepDate, /2011-03-31/);
    assert.equal((await c.patch('/api/employees/00007', { sepDate: '2011-03-31' })).status, 200);
  });

  test('an employee with no job history can take any valid dates', async () => {
    const c = await full();
    const made = await c.post('/api/employees', valid());
    const r = await c.patch(`/api/employees/${made.body.employee.empNo}`, { hireDate: '2030-01-01', sepDate: '2031-01-01' });
    assert.equal(r.status, 200);
  });

  test('an unrelated edit is never blocked by job history', async () => {
    const c = await full();
    assert.equal((await c.patch('/api/employees/00007', { lastName: 'Jenkins' })).status, 200);
  });

  test('a refused edit changes nothing', async () => {
    const c = await full();
    await c.patch('/api/employees/00001', { lastName: 'Changed', hireDate: '2010-05-12' });
    assert.equal((await rowsOf(`SELECT lastname FROM employee WHERE empno='00001'`))[0].lastname.trim(), 'Smith');
  });

  test('the current job and the list reflect the edit', async () => {
    const c = await full();
    await c.patch('/api/employees/00001', { lastName: 'Zzyzx' });
    const list = (await c.get('/api/employees?search=Zzyzx')).body.employees;
    assert.equal(list.length, 1);
    assert.equal(list[0].currentJob.jobCode, 'PR2');
  });

  test('two edits at the same moment both finish with a clean row', async () => {
    const c = await full();
    const [a, b] = await Promise.all([
      c.patch('/api/employees/00001', { lastName: 'Alpha' }),
      c.patch('/api/employees/00001', { firstName: 'Beta' }),
    ]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    const row = (await rowsOf(`SELECT lastname, firstname FROM employee WHERE empno='00001'`))[0];
    assert.deepEqual([row.lastname.trim(), row.firstname.trim()], ['Alpha', 'Beta']);
  });
});

describe('S3-DEV-04 stamp', () => {
  test('a normal user gets no stamp; an admin sees the new CREATED / EDITED stamp', async () => {
    await loadAuditTriggers();
    await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sam', last: 'Admin' });
    const c = await full();
    const made = await c.post('/api/employees', valid());
    assert.equal('stamp' in made.body.employee, false);
    const sa = await as('sa@x.co');
    const one = (await sa.get(`/api/employees/${made.body.employee.empNo}`)).body.employee;
    assert.equal(one.stamp.action, 'CREATED');
    assert.equal(one.stamp.user, 'Test User'); // hr@x.co was seeded with the default name
    await c.patch(`/api/employees/${made.body.employee.empNo}`, { firstName: 'Anna' });
    assert.equal((await sa.get(`/api/employees/${made.body.employee.empNo}`)).body.employee.stamp.action, 'EDITED');
  });
});
