import { withTransaction } from '../config/db.js';
import * as jobs from '../repositories/job.repository.js';
import { addStamps } from './stamp.service.js';
import { HttpError } from '../utils/httpError.js';
import { escapeLike, toInt } from '../utils/validators.js';

// The widths Karla's table allows: jobCode VARCHAR(4), jobDesc VARCHAR(20).
// Codes in the sample data are 2-4 capital letters/digits (VP, PRES, SA1).
const DESC_MAX = 20;
const CODE_PATTERN = /^[A-Z0-9]{2,4}$/;

// Letters count, not bytes: an emoji is ONE character even though JavaScript's .length says 2
const lengthOf = (text) => Array.from(text).length;

function checkCode(raw) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (value === '') return { error: 'Job code is required.' };
  if (!CODE_PATTERN.test(value)) {
    return { error: 'Job code must be 2 to 4 letters or digits, like VP or SA1.' };
  }
  return { value };
}

function checkDesc(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return { error: 'Job description is required.' };
  const value = raw.trim();
  if (/[\u0000-\u001f\u007f]/.test(value)) return { error: 'Job description has characters that are not allowed.' };
  if (lengthOf(value) > DESC_MAX) return { error: `Job description can be at most ${DESC_MAX} characters.` };
  return { value };
}

function readFields(body, { creating }) {
  const input = body && typeof body === 'object' ? body : {};
  const errors = {};
  const values = {};
  if (creating) {
    const code = checkCode(input.jobCode);
    if (code.error) errors.jobCode = code.error;
    else values.jobCode = code.value;
  }
  const desc = checkDesc(input.jobDesc);
  if (desc.error) errors.jobDesc = desc.error;
  else values.jobDesc = desc.value;
  if (Object.keys(errors).length > 0) throw new HttpError(400, 'Please check the form.', { errors });
  return values;
}

// A bad-looking code in the address is a plain 404, as if the job did not exist
function parseDeptCode(raw) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!CODE_PATTERN.test(value)) throw new HttpError(404, 'Job not found');
  return value;
}

function descTaken(jobDesc, otherCode) {
  const message = `Job description "${jobDesc}" is already used by ${otherCode}.`;
  return new HttpError(409, message, { errors: { jobDesc: message }, code: 'DESC_TAKEN' });
}

const stamped = async (rows, viewer) => addStamps(rows, 'job', (d) => d.jobCode, viewer);

// GET /api/jobs?search=&page=&pageSize=
export async function list(query, viewer) {
  const page = toInt(query.page, 1, 1, 1_000_000);
  const pageSize = toInt(query.pageSize, 20, 1, 100);
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';

  const { jobs: rows, total } = await jobs.list({
    search: search ? escapeLike(search) : '',
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return { jobs: await stamped(rows, viewer), total, page, pageSize };
}

// GET /api/jobs/:jobCode
export async function get(rawDeptCode, viewer) {
  const job = await jobs.findByCode(parseDeptCode(rawDeptCode));
  if (!job) throw new HttpError(404, 'Job not found');
  return (await stamped([job], viewer))[0];
}

// POST /api/jobs
export async function create(actor, body) {
  const fields = readFields(body, { creating: true });
  try {
    return await withTransaction(actor.email, async (db) => {
      await jobs.lockDescs(db);
      const other = await jobs.findByDesc(db, fields.jobDesc);
      if (other) throw descTaken(fields.jobDesc, other);
      return jobs.insert(db, fields);
    });
  } catch (err) {
    if (err.code === '23505') {
      const message = `Job code ${fields.jobCode} is already used.`;
      throw new HttpError(409, message, { errors: { jobCode: message }, code: 'CODE_TAKEN' });
    }
    throw err;
  }
}

// PATCH /api/jobs/:jobCode : only the description can change
export async function update(actor, rawDeptCode, body) {
  const jobCode = parseDeptCode(rawDeptCode);
  const input = body && typeof body === 'object' ? body : {};
  if (input.jobDesc === undefined) {
    throw new HttpError(400, 'Nothing to change.', { errors: { form: 'Send jobDesc. The code cannot be changed.' } });
  }
  const { jobDesc } = readFields(input, { creating: false });

  return withTransaction(actor.email, async (db) => {
    await jobs.lockDescs(db);
    const current = await jobs.findByCode(jobCode, db, { lock: true });
    if (!current) throw new HttpError(404, 'Job not found');
    if (current.jobDesc === jobDesc) return current; // nothing changed: leave the audit log alone
    const other = await jobs.findByDesc(db, jobDesc, jobCode);
    if (other) throw descTaken(jobDesc, other);
    return jobs.updateDesc(db, jobCode, jobDesc);
  });
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// DELETE /api/jobs/:jobCode
// The table has no soft-delete column, so this removes the row for good. Same rule as the design:
// a parent cannot be deleted while child records still point at it, so a job used by any
// job history row is refused.
export async function remove(actor, rawDeptCode) {
  const jobCode = parseDeptCode(rawDeptCode);

  return withTransaction(actor.email, async (db) => {
    // The row lock also makes a job history insert for this job wait (foreign key)
    const current = await jobs.findByCode(jobCode, db, { lock: true });
    if (!current) throw new HttpError(404, 'Job not found');
    if (current.jobHistoryCount > 0) {
      throw new HttpError(
        409,
        `${jobCode} cannot be deleted: it is still used by ${plural(current.jobHistoryCount, 'job history record')}.`,
        { code: 'HAS_ACTIVE_CHILDREN' },
      );
    }
    await jobs.remove(db, jobCode);
    return current;
  });
}
