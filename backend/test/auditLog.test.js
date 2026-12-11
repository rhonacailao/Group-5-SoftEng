import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, resetDb, loadBusinessTables, loadAuditTriggers, seedUser, client, db } from './helpers/setup.js';

let ctx;
before(async () => { ctx = await startApp(); });
after(() => { ctx?.server.close(); });
beforeEach(async () => {
  await resetDb();
  await loadBusinessTables();
  await loadAuditTriggers(); // creates through the API write their ADD row, updates their EDIT row
});

const anon = () => client(ctx.base);
const as = async (email) => { const c = anon(); const r = await c.login(email); assert.equal(r.status, 200, JSON.stringify(r.body)); return c; };
const give = async (id, ...codes) => {
  for (const code of codes) {
    await db.query(`INSERT INTO user_permission (user_id, right_id, stamp) SELECT $1, right_id, 'test' FROM rights WHERE right_code=$2`, [id, code]);
  }
};
const superadmin = async () => {
  await seedUser({ email: 'sa@x.co', role: 'superadmin', first: 'Sam', last: 'Admin' });
  return as('sa@x.co');
};

// One customer's story, told by a normal user through the API:
// ADD (database trigger) -> DELETE (the app) -> EDIT (trigger) -> RESTORE (the app) -> EDIT (trigger)
async function makeHistory() {
  const id = await seedUser({ email: 'd@x.co', role: 'user' });
  await give(id, 'CUSTOMER_ADD', 'CUSTOMER_DELETE');
  const c = await as('d@x.co');
  const created = await c.post('/api/customers', { custName: 'Watched Co', address: '1 Main St', payTerm: 'COD' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const custNo = created.body.customer.custNo;
  assert.equal((await c.delete(`/api/customers/${custNo}`)).status, 200);
  assert.equal((await c.patch(`/api/customers/${custNo}/restore`)).status, 200);
  return custNo;
}

const get = async (c, qs = '') => {
  const r = await c.get(`/api/audit-log${qs}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};

describe('S4-DEV-08 audit log viewer: superadmin only', () => {
  test('a request without a login is refused (401)', async () => {
    assert.equal((await anon().get('/api/audit-log')).status, 401);
  });

  test('a user with no rights is refused (403)', async () => {
    await seedUser({ email: 'u@x.co', role: 'user' });
    assert.equal((await (await as('u@x.co')).get('/api/audit-log')).status, 403);
  });

  test('a user with module rights is refused (403): no right opens the audit log', async () => {
    const id = await seedUser({ email: 'r@x.co', role: 'user' });
    await give(id, 'CUSTOMER_DELETE', 'PRODUCT_DELETE', 'SALE_DELETE', 'USER_MANAGE', 'REPORT_TOP_SALES');
    assert.equal((await (await as('r@x.co')).get('/api/audit-log')).status, 403);
  });

  test('an admin is refused (403), even with rights: admins see stamps, not the whole log', async () => {
    const id = await seedUser({ email: 'a@x.co', role: 'admin' });
    await give(id, 'CUSTOMER_DELETE', 'SALE_DELETE');
    assert.equal((await (await as('a@x.co')).get('/api/audit-log')).status, 403);
  });

  test('a blocked superadmin is refused at login check (403 ACCOUNT_BLOCKED)', async () => {
    await seedUser({ email: 'b@x.co', role: 'superadmin', blocked: true });
    const r = await anon().login('b@x.co');
    assert.equal(r.status, 403);
  });

  test('the superadmin gets the log, the table list and the action list', async () => {
    const custNo = await makeHistory();
    const body = await get(await superadmin());
    assert.equal(body.ok, true);
    assert.ok(body.total >= 5);
    assert.ok(body.entries.length > 0);
    assert.deepEqual(body.actions, ['ADD', 'EDIT', 'DELETE', 'RESTORE']);
    assert.ok(body.tables.includes('customer'));
    assert.ok(body.entries.every((e) => e.recordKey && e.action && e.actionAt));
    assert.ok(body.entries.some((e) => e.recordKey === custNo));
  });

  test('taking the superadmin role away stops it on the very next request', async () => {
    const id = await seedUser({ email: 'sa@x.co', role: 'superadmin' });
    const c = await as('sa@x.co');
    assert.equal((await c.get('/api/audit-log')).status, 200);
    await db.query(`UPDATE app_user SET role_id = (SELECT role_id FROM "role" WHERE lower(role_name) = 'user') WHERE user_id = $1`, [id]);
    assert.equal((await c.get('/api/audit-log')).status, 403);
  });
});

describe('S4-DEV-08 audit log viewer: what the superadmin sees', () => {
  test("entries are newest first, with who did it (name and email) and when", async () => {
    await makeHistory();
    const body = await get(await superadmin());
    const ids = body.entries.map((e) => e.auditId);
    assert.deepEqual(ids, [...ids].sort((a, b) => b - a));
    const ours = body.entries.filter((e) => e.actionBy === 'd@x.co');
    assert.ok(ours.length >= 5);
    for (const e of ours) assert.equal(e.actorName, 'Test User');
    assert.match(body.entries[0].actionAt, /^\d{4}-\d{2}-\d{2} \d{1,2}:\d{2} (AM|PM)$/);
  });

  test('the DELETE and RESTORE rows carry the status before and after; trigger rows have no values', async () => {
    const custNo = await makeHistory();
    const body = await get(await superadmin(), `?search=${custNo}&pageSize=100`);
    const deleted = body.entries.find((e) => e.action === 'DELETE');
    assert.deepEqual(deleted.oldValues, { status: 'Active' });
    assert.deepEqual(deleted.newValues, { status: 'Inactive' });
    const restored = body.entries.find((e) => e.action === 'RESTORE');
    assert.deepEqual(restored.oldValues, { status: 'Inactive' });
    assert.deepEqual(restored.newValues, { status: 'Active' });
    const added = body.entries.find((e) => e.action === 'ADD');
    assert.equal(added.newValues, null); // the database trigger logs who/when/record, not the row
  });

  test('entries written directly in the database show as system', async () => {
    await makeHistory();
    await db.query(`INSERT INTO audit_log (table_name, action, record_key, action_by) VALUES ('customer', 'EDIT', 'C0001', 'postgres')`);
    const body = await get(await superadmin(), '?search=C0001&action=EDIT');
    const manual = body.entries.find((e) => e.actionBy === 'postgres');
    assert.ok(manual);
    assert.equal(manual.actorName, 'system');
  });
});

describe('S4-DEV-08 audit log viewer: filters and paging', () => {
  let custNo;
  let sa;
  beforeEach(async () => {
    custNo = await makeHistory();
    sa = await superadmin();
  });

  test('table filter matches any case; an unknown table finds nothing', async () => {
    const byTable = await get(sa, '?table=customer&pageSize=100');
    assert.ok(byTable.total > 0);
    assert.ok(byTable.entries.every((e) => e.tableName === 'customer'));
    assert.equal((await get(sa, '?table=CUSTOMER')).total, byTable.total);
    const none = await get(sa, '?table=no_such_table');
    assert.equal(none.total, 0);
    assert.deepEqual(none.entries, []);
  });

  test('action filter matches any case; a made-up action is a 400 on the action field', async () => {
    const deleted = await get(sa, '?action=delete&pageSize=100');
    assert.ok(deleted.entries.length >= 1);
    assert.ok(deleted.entries.every((e) => e.action === 'DELETE'));
    const r = await sa.get('/api/audit-log?action=EXPLODE');
    assert.equal(r.status, 400);
    assert.ok(r.body.errors.action);
  });

  test('search looks in the record, the table, the action and who did it', async () => {
    const byRecord = await get(sa, `?search=${custNo}&pageSize=100`);
    assert.ok(byRecord.total >= 5);
    assert.ok(byRecord.entries.every((e) => e.recordKey === custNo));
    const byWho = await get(sa, '?search=d@x.co&pageSize=100');
    assert.ok(byWho.entries.every((e) => e.actionBy === 'd@x.co'));
    assert.equal((await get(sa, '?search=zzz_no_match_zzz')).total, 0);
    // a search that looks like SQL is just text, and the table survives
    assert.equal((await get(sa, `?search=${encodeURIComponent(`x'; DROP TABLE audit_log; --`)}`)).total, 0);
    assert.ok((await get(sa)).total > 0);
  });

  test('by filter is the exact email, in any case', async () => {
    const body = await get(sa, '?by=D@X.CO&pageSize=100');
    assert.ok(body.total > 0);
    assert.ok(body.entries.every((e) => e.actionBy === 'd@x.co'));
    assert.equal((await get(sa, '?by=nobody@x.co')).total, 0);
    assert.equal((await get(sa, '?by=d@x')).total, 0); // not a substring match
  });

  test('from/to are whole days in the company time zone, both ends included', async () => {
    const [{ today }] = (await db.query(`SELECT to_char((now() AT TIME ZONE 'Asia/Manila')::date, 'YYYY-MM-DD') AS today`)).rows;
    const todayEntries = await get(sa, `?from=${today}&to=${today}&pageSize=100`);
    assert.ok(todayEntries.entries.some((e) => e.recordKey === custNo));
    const [y, m, d] = today.split('-').map(Number);
    const tomorrow = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    assert.equal((await get(sa, `?from=${tomorrow}`)).total, 0);
    const yesterday = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
    assert.equal((await get(sa, `?from=${yesterday}&to=${yesterday}`)).total, 0);
  });

  test('a bad date or a reversed range is a 400 on the date field', async () => {
    for (const [qs, field] of [
      ['?from=abc', 'from'],
      ['?from=2026-02-30', 'from'], // not a real day
      ['?to=2026-13-01', 'to'],
      ['?from=2026-01-10&to=2026-01-01', 'from'], // reversed
    ]) {
      const r = await sa.get(`/api/audit-log${qs}`);
      assert.equal(r.status, 400, qs);
      assert.ok(r.body.errors[field], qs);
    }
  });

  test('paging walks the log without repeats, and a page past the end is empty with the same total', async () => {
    const first = await get(sa, '?page=1&pageSize=2');
    assert.equal(first.entries.length, 2);
    const second = await get(sa, '?page=2&pageSize=2');
    assert.equal(second.entries.length, 2);
    assert.equal(second.total, first.total);
    const seen = new Set([...first.entries, ...second.entries].map((e) => e.auditId));
    assert.equal(seen.size, 4);
    assert.ok(first.entries[0].auditId > second.entries[0].auditId); // newest first, page by page

    const pastEnd = await get(sa, `?page=9999&pageSize=2`);
    assert.deepEqual(pastEnd.entries, []);
    assert.equal(pastEnd.total, first.total);
  });

  test('filters combine: table + action + search together narrow to the one story', async () => {
    const body = await get(sa, `?table=customer&action=RESTORE&search=${custNo}`);
    assert.equal(body.total, 1);
    assert.equal(body.entries[0].action, 'RESTORE');
    assert.equal(body.entries[0].recordKey, custNo);
  });

  test('the report_audit_log spellings work too: recordKey exact, tableName and actionBy aliases', async () => {
    const body = await get(sa, `?tableName=CUSTOMER&actionBy=D@X.CO&recordKey=${custNo}&pageSize=100`);
    assert.ok(body.total >= 5);
    assert.ok(body.entries.every((e) => e.recordKey === custNo && e.tableName === 'customer' && e.actionBy === 'd@x.co'));
    assert.equal((await get(sa, `?recordKey=${custNo}X`)).total, 0); // exact, not a substring
  });
});
