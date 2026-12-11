import { withTransaction, pool } from '../config/db.js';
import * as payments from '../repositories/payment.repository.js';
import * as details from '../repositories/saledetail.repository.js';
import * as sales from '../repositories/sale.repository.js';
import { isRealDate, todayText } from './sale.service.js';
import { addStamps } from './stamp.service.js';
import { HttpError } from '../utils/httpError.js';

const TRANSNO_PATTERN = /^TR\d{6}$/;
// DECIMAL(10,2): up to 8 digits before the point and 2 after
const AMOUNT_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;
const MAX_NUMBER = 999999;

const numberText = (n) => `OR${String(n).padStart(6, '0')}`;
const money = (cents) => (cents / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function fieldError(field, message, status = 400, code) {
  return new HttpError(status, message, { errors: { [field]: message }, ...(code ? { code } : {}) });
}

// A bad-looking number in the address is a plain 404, as if the sale did not exist
function parseTransNo(raw) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!TRANSNO_PATTERN.test(value)) throw new HttpError(404, 'Sale not found');
  return value;
}

// Money as whole cents, so comparing and subtracting never meets floating point
const toCents = (amount) => Math.round(Number(amount) * 100);

// What the sale is worth, what was paid, and what is left. Balance can be negative if lines were
// removed after payments were taken (the sale is then overpaid).
async function summaryOf(db, transNo) {
  const sale = await sales.findByTransNo(transNo, db);
  if (!sale) throw new HttpError(404, 'Sale not found');
  const totalCents = toCents(sale.total);
  const paid = await payments.paidCents(db, transNo);
  const list = await payments.listByTransNo(db, transNo);
  return {
    sale,
    list,
    summary: {
      total: totalCents / 100,
      amountPaid: paid / 100,
      balanceDue: (totalCents - paid) / 100,
      paymentCount: list.length,
    },
    balanceCents: totalCents - paid,
  };
}

// S4-DEV-03: GET /api/sales/:transNo/payments : the sale, its payments (oldest first) and the balance
export async function get(rawTransNo, viewer) {
  const transNo = parseTransNo(rawTransNo);
  const { sale, list, summary } = await summaryOf(pool, transNo);
  const withStamps = await addStamps(list, 'payment', (p) => p.orNo, viewer);
  return { sale, payments: withStamps, summary };
}

// POST /api/sales/:transNo/payments { payDate, amount } : records one payment against the sale.
// The receipt number (OR000001 ...) is given out by the server. A payment can be less than the
// balance (a deposit), never more.
export async function record(actor, rawTransNo, body) {
  const transNo = parseTransNo(rawTransNo);
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = {};

  const dateText = typeof input.payDate === 'string' ? input.payDate.trim() : '';
  if (dateText === '') errors.payDate = 'Payment date is required.';
  else if (!isRealDate(dateText)) errors.payDate = 'Payment date is not a valid date.';
  else if (dateText > todayText()) errors.payDate = 'Payment date cannot be in the future.';

  const amountText = typeof input.amount === 'number' ? String(input.amount) : typeof input.amount === 'string' ? input.amount.trim() : '';
  if (amountText === '') errors.amount = 'Amount is required.';
  else if (!AMOUNT_PATTERN.test(amountText)) {
    errors.amount = 'Amount must be a number with at most 2 decimals (up to 99999999.99).';
  } else if (Number(amountText) <= 0) errors.amount = 'Amount must be more than 0.';

  if (Object.keys(errors).length > 0) throw new HttpError(400, 'Please check the form.', { errors });

  return withTransaction(actor.email, async (db) => {
    // One payment at a time per sale, so two cashiers cannot both pay the last balance
    const found = await details.findSale(db, transNo, { lock: true });
    if (!found) throw new HttpError(404, 'Sale not found');
    // S4-DEV-07: no payments against a deleted sale until it is restored
    if (found.deleted) {
      throw new HttpError(409, 'This sale was deleted. Restore it before recording a payment.', {
        code: 'SALE_INACTIVE',
      });
    }
    const { summary, balanceCents } = await summaryOf(db, transNo);
    if (balanceCents <= 0) {
      const message = summary.total === 0
        ? 'This sale has no priced lines yet, so there is nothing to pay.'
        : 'This sale is already fully paid.';
      throw fieldError('amount', message, 409, 'NOTHING_DUE');
    }
    if (toCents(amountText) > balanceCents) {
      throw fieldError('amount', `Amount is more than the balance due of ${money(balanceCents)}.`, 400, 'OVERPAYMENT');
    }

    await payments.lockNumbers(db);
    const next = await payments.nextNumber(db);
    if (next > MAX_NUMBER) {
      throw new HttpError(409, `No receipt numbers are left (the highest is ${numberText(MAX_NUMBER)}).`, { code: 'NUMBERS_USED_UP' });
    }
    const payment = await payments.insert(db, { orNo: numberText(next), payDate: dateText, amount: amountText, transNo });
    const after = await summaryOf(db, transNo);
    return { payment, sale: after.sale, summary: after.summary };
  });
}
