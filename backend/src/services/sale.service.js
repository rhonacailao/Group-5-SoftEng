import { withTransaction } from '../config/db.js';
import { businessTimeZone } from '../config/business.js';
import * as sales from '../repositories/sale.repository.js';
import * as audit from '../repositories/audit.repository.js';
import { addStamps } from './stamp.service.js';
import { HttpError } from '../utils/httpError.js';
import { escapeLike, toInt } from '../utils/validators.js';

const CUSTNO_PATTERN = /^C\d{4}$/;
const EMPNO_PATTERN = /^\d{5}$/;
const TRANSNO_PATTERN = /^TR\d{6}$/;
const MAX_NUMBER = 999999;

export const STATUSES = ['active', 'inactive', 'all'];

// "2021-02-30" looks like a date but is not one (JavaScript would quietly turn it into 2 March).
// Writing the date back out and getting the same text proves it is a real calendar day.
export function isRealDate(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}

// Today's date in the company time zone, as YYYY-MM-DD
export const todayText = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: businessTimeZone(), year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date());

const numberText = (n) => `TR${String(n).padStart(6, '0')}`;
const NUMBERS_USED_UP = () =>
  new HttpError(409, `No transaction numbers are left (the highest is ${numberText(MAX_NUMBER)}).`, {
    code: 'NUMBERS_USED_UP',
  });

// S4-DEV-01: GET /api/sales?search=&status=&page=&pageSize=
export async function list(query, viewer) {
  const page = toInt(query.page, 1, 1, 1_000_000);
  const pageSize = toInt(query.pageSize, 20, 1, 100);

  // Only real strings count, so a search sent twice (a list) is simply ignored
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';

  // Deleted sales stay out of the list unless the screen asks for them (S4-DEV-07)
  let status = 'active';
  if (query.status !== undefined && query.status !== '') {
    status = typeof query.status === 'string' ? query.status.trim().toLowerCase() : '';
    if (!STATUSES.includes(status)) {
      const message = `Status must be one of: ${STATUSES.join(', ')}.`;
      throw new HttpError(400, message, { errors: { status: message } });
    }
  }

  const { sales: rows, total, counts } = await sales.list({
    search: search ? escapeLike(search) : '',
    status,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const withStamps = await addStamps(rows, 'sales', (s) => s.transNo, viewer);
  return { sales: withStamps, total, counts, page, pageSize };
}

// GET /api/sales/next-number : what the New Sale form shows. The number is only given out for real
// when the sale is saved, so two people looking at the form at once can see the same one.
export async function nextNumber() {
  const next = await sales.nextNumber();
  if (next > MAX_NUMBER) throw NUMBERS_USED_UP();
  return numberText(next);
}

// GET /api/sales/customers : the customer drop-down (deleted customers are left out)
export const customerOptions = () => sales.customerOptions();

// GET /api/sales/salespeople?date=YYYY-MM-DD : the salesperson drop-down for that sales date
// (today when no date is given): the employees who were working here on that day.
export async function salespersonOptions(query) {
  let date = todayText();
  const raw = query.date;
  if (raw !== undefined && raw !== '') {
    if (typeof raw !== 'string' || !isRealDate(raw.trim())) {
      const message = 'Date must be a real date written YYYY-MM-DD.';
      throw new HttpError(400, message, { errors: { date: message } });
    }
    date = raw.trim();
  }
  return sales.salespersonOptions(date);
}

// Reads the New Sale header. Every field is needed; every wrong field is reported at once.
function readHeader(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = {};
  const text = (v) => (typeof v === 'string' ? v.trim() : '');

  const salesDate = text(input.salesDate);
  if (salesDate === '') errors.salesDate = 'Sales date is required.';
  else if (!isRealDate(salesDate)) errors.salesDate = 'Sales date is not a valid date.';
  else if (salesDate > todayText()) errors.salesDate = 'Sales date cannot be in the future.';

  const custNo = text(input.custNo).toUpperCase();
  if (custNo === '') errors.custNo = 'Customer is required.';
  else if (!CUSTNO_PATTERN.test(custNo)) errors.custNo = 'Choose a customer from the list.';

  const empNo = text(input.empNo);
  if (empNo === '') errors.empNo = 'Salesperson is required.';
  else if (!EMPNO_PATTERN.test(empNo)) errors.empNo = 'Choose a salesperson from the list.';

  if (Object.keys(errors).length > 0) throw new HttpError(400, 'Please check the form.', { errors });
  return { salesDate, custNo, empNo };
}

function fieldError(field, message) {
  return new HttpError(400, message, { errors: { [field]: message } });
}

// POST /api/sales : saves the header only (the lines come next). The number is chosen by the
// server, never by the form.
export async function create(actor, body) {
  const header = readHeader(body);
  return withTransaction(actor.email, async (db) => {
    const customer = await sales.findCustomer(db, header.custNo);
    if (!customer) throw fieldError('custNo', 'That customer does not exist.');
    if (customer.deleted) {
      throw fieldError('custNo', `${customer.custName} (${customer.custNo}) is deleted and cannot take a new sale.`);
    }
    const person = await sales.findSalesperson(db, header.empNo, header.salesDate);
    if (!person) throw fieldError('empNo', 'That salesperson does not exist.');
    if (!person.employed) {
      throw fieldError('empNo', `${person.name} was not employed on ${header.salesDate}.`);
    }

    await sales.lockNumbers(db);
    const next = await sales.nextNumber(db);
    if (next > MAX_NUMBER) throw NUMBERS_USED_UP();
    return sales.insert(db, { transNo: numberText(next), ...header });
  });
}

// ---------- S4-DEV-07: soft delete and restore ----------

// "tr000001" or " TR000001 " -> "TR000001". Anything not shaped like a sale number is a plain
// 404, as if the sale did not exist.
function parseTransNo(raw) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!TRANSNO_PATTERN.test(value)) throw new HttpError(404, 'Sale not found');
  return value;
}

// DELETE /api/sales/:transNo
// A soft delete only sets deleted_at, so nothing is lost and the sale (with its lines and
// payments) can be restored. The lines belong to the sale, so they do not block the delete the
// way a customer's sales block the customer: while the sale is Inactive, its lines and payments
// simply cannot be changed (see saledetail.service.js and payment.service.js).
export async function remove(actor, rawTransNo) {
  const transNo = parseTransNo(rawTransNo);

  return withTransaction(actor.email, async (db) => {
    const current = await sales.findStatus(transNo, db); // locks the sale row
    if (!current) throw new HttpError(404, 'Sale not found');
    if (current.status === 'Inactive') {
      throw new HttpError(409, 'This sale is already deleted.', { code: 'ALREADY_DELETED' });
    }

    const deleted = await sales.setDeleted(db, transNo, true);
    await audit.write(
      { tableName: 'sales', action: 'DELETE', recordKey: transNo, oldValues: { status: 'Active' }, newValues: { status: 'Inactive' }, actor },
      db,
    );
    return deleted;
  });
}

// PATCH /api/sales/:transNo/restore : puts a deleted sale back in the Active list
export async function restore(actor, rawTransNo) {
  const transNo = parseTransNo(rawTransNo);

  return withTransaction(actor.email, async (db) => {
    const current = await sales.findStatus(transNo, db); // locks the sale row
    if (!current) throw new HttpError(404, 'Sale not found');
    if (current.status === 'Active') {
      throw new HttpError(409, 'This sale is not deleted.', { code: 'NOT_DELETED' });
    }

    const restored = await sales.setDeleted(db, transNo, false);
    await audit.write(
      { tableName: 'sales', action: 'RESTORE', recordKey: transNo, oldValues: { status: 'Inactive' }, newValues: { status: 'Active' }, actor },
      db,
    );
    return restored;
  });
}
