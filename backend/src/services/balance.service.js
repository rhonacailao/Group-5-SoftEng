import * as balances from '../repositories/balance.repository.js';
import { HttpError } from '../utils/httpError.js';
import { escapeLike, toInt } from '../utils/validators.js';

// S4-DEV-06: balance per transaction and per customer (read only).
// Paging works like the sales list: ?page=&pageSize= (20 per page, at most 100); ?search= is plain text.
const CUSTNO_PATTERN = /^C\d{4}$/;

const text = (raw, max = 100) => (typeof raw === 'string' ? raw.trim().slice(0, max) : '');
const one = (raw) => (raw === undefined || raw === '' ? null : typeof raw === 'string' ? raw.trim().toLowerCase() : '');

function paging(query) {
  const page = toInt(query.page, 1, 1, 1_000_000);
  const pageSize = toInt(query.pageSize, 20, 1, 100);
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}

const bad = (field, message) => new HttpError(400, 'Check the filters.', { errors: { [field]: message } });

// GET /api/balances/transactions?search=&status=&custNo=&page=&pageSize=
export async function transactions(query) {
  const { page, pageSize, limit, offset } = paging(query);
  const status = one(query.status);
  if (status !== null && !balances.SALE_STATUSES.includes(status)) {
    throw bad('status', `Use one of: ${balances.SALE_STATUSES.join(', ')}.`);
  }
  let custNo = null;
  if (query.custNo !== undefined && query.custNo !== '') {
    custNo = typeof query.custNo === 'string' ? query.custNo.trim().toUpperCase() : '';
    if (!CUSTNO_PATTERN.test(custNo)) throw bad('custNo', 'A customer number looks like C0001.');
  }
  const search = text(query.search);
  const result = await balances.transactions({ search: search ? escapeLike(search) : '', status, custNo, limit, offset });
  return { transactions: result.items, total: result.total, totals: result.totals, page, pageSize };
}

// GET /api/balances/customers?search=&filter=&page=&pageSize=
export async function customers(query) {
  const { page, pageSize, limit, offset } = paging(query);
  const filter = one(query.filter);
  if (filter !== null && !balances.CUSTOMER_FILTERS.includes(filter)) {
    throw bad('filter', `Use one of: ${balances.CUSTOMER_FILTERS.join(', ')}.`);
  }
  const search = text(query.search);
  const result = await balances.customers({ search: search ? escapeLike(search) : '', filter, limit, offset });
  return { customers: result.items, total: result.total, totals: result.totals, page, pageSize };
}

// GET /api/balances/customers/:custNo : one customer's totals and ALL of their sales with balances
export async function customer(rawCustNo) {
  const custNo = typeof rawCustNo === 'string' ? rawCustNo.trim().toUpperCase() : '';
  if (!CUSTNO_PATTERN.test(custNo)) throw new HttpError(404, 'Customer not found');
  const found = await balances.findCustomer(custNo);
  if (!found) throw new HttpError(404, 'Customer not found');
  const sales = await balances.transactions({ search: '', status: null, custNo, limit: 1000, offset: 0 });
  return { customer: found, transactions: sales.items, total: sales.total };
}
