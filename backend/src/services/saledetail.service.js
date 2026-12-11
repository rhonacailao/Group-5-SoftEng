import { withTransaction, pool } from '../config/db.js';
import * as details from '../repositories/saledetail.repository.js';
import * as sales from '../repositories/sale.repository.js';
import { addStamps } from './stamp.service.js';
import { HttpError } from '../utils/httpError.js';

const TRANSNO_PATTERN = /^TR\d{6}$/;
const PRODCODE_PATTERN = /^[A-Z]{2}\d{4}$/;
// DECIMAL(10,2): up to 8 digits before the point and 2 after
const QUANTITY_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;

function fieldError(field, message, status = 400, code) {
  return new HttpError(status, message, { errors: { [field]: message }, ...(code ? { code } : {}) });
}

// A bad-looking number in the address is a plain 404, as if the sale did not exist
function parseTransNo(raw) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!TRANSNO_PATTERN.test(value)) throw new HttpError(404, 'Sale not found');
  return value;
}

function parseProdCode(raw) {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!PRODCODE_PATTERN.test(value)) throw new HttpError(404, 'Line not found');
  return value;
}

// Reads a quantity from the form. Text and numbers both work; the result is TEXT such as "2.5", so it
// reaches the database exactly. More than two decimals, zero, negatives and anything that is not a
// plain number are refused with a message for the quantity field.
function readQuantity(raw) {
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (text === '') return { error: 'Quantity is required.' };
  if (!QUANTITY_PATTERN.test(text)) {
    return { error: 'Quantity must be a number with at most 2 decimals (up to 99999999.99).' };
  }
  if (Number(text) <= 0) return { error: 'Quantity must be more than 0.' };
  return { value: text };
}

async function loadSale(db, transNo, options) {
  const sale = await details.findSale(db, transNo, options);
  if (!sale) throw new HttpError(404, 'Sale not found');
  return sale;
}

// S4-DEV-07: a soft-deleted sale keeps its lines for history and restore, but they cannot be
// changed until the sale is restored (same rule as editing a deleted customer or product).
function assertSaleActive(sale) {
  if (sale.deleted) {
    throw new HttpError(409, 'This sale was deleted. Restore it before changing its lines.', {
      code: 'SALE_INACTIVE',
    });
  }
}

// The header row with its fresh totals, as the list shows it. Sent back after every change so the
// screen can update the total without asking again.
const header = (db, transNo) => sales.findByTransNo(transNo, db);

// S4-DEV-02: GET /api/sales/:transNo : the sale and its lines, each with the price on the sales date
export async function get(rawTransNo, viewer) {
  const transNo = parseTransNo(rawTransNo);
  const sale = await header(pool, transNo);
  if (!sale) throw new HttpError(404, 'Sale not found');
  const lines = await details.listLines(pool, transNo);
  const withStamps = await addStamps(lines, 'salesdetail', (l) => `${transNo}|${l.prodCode}`, viewer);
  return { sale, lines: withStamps };
}

// GET /api/sales/:transNo/products : the product drop-down, with each price as of the sales date
export async function productOptions(rawTransNo) {
  const transNo = parseTransNo(rawTransNo);
  await loadSale(pool, transNo);
  return details.productOptions(pool, transNo);
}

// POST /api/sales/:transNo/lines { prodCode, quantity }
export async function addLine(actor, rawTransNo, body) {
  const transNo = parseTransNo(rawTransNo);
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = {};

  const prodText = typeof input.prodCode === 'string' ? input.prodCode.trim().toUpperCase() : '';
  if (prodText === '') errors.prodCode = 'Product is required.';
  else if (!PRODCODE_PATTERN.test(prodText)) errors.prodCode = 'Choose a product from the list.';
  const quantity = readQuantity(input.quantity);
  if (quantity.error) errors.quantity = quantity.error;
  if (Object.keys(errors).length > 0) throw new HttpError(400, 'Please check the form.', { errors });

  return withTransaction(actor.email, async (db) => {
    const sale = await loadSale(db, transNo, { lock: true }); // one change at a time per sale
    assertSaleActive(sale);
    const product = await details.findProduct(db, prodText);
    if (!product) throw fieldError('prodCode', 'That product does not exist.');
    if (product.deleted) {
      throw fieldError('prodCode', `${product.description} (${product.prodCode}) is deleted and cannot be sold.`);
    }
    // The price is what the line is worth, so a product with no price on the sales date cannot be sold
    const price = await details.priceAsOf(db, product.prodCode, sale.salesDate);
    if (!price) {
      throw fieldError('prodCode', `${product.description} (${product.prodCode}) has no price on ${sale.salesDate}.`);
    }
    if (await details.findLine(db, transNo, product.prodCode)) {
      throw fieldError(
        'prodCode',
        `${product.description} (${product.prodCode}) is already on this sale. Edit its quantity instead.`,
        409,
        'DUPLICATE_LINE',
      );
    }
    await details.insertLine(db, transNo, product.prodCode, quantity.value);
    return { line: await details.findLine(db, transNo, product.prodCode), sale: await header(db, transNo) };
  });
}

// PATCH /api/sales/:transNo/lines/:prodCode { quantity } : only the quantity changes. The product is
// part of the line's identity, so to sell something else, delete the line and add a new one.
export async function updateLine(actor, rawTransNo, rawProdCode, body) {
  const transNo = parseTransNo(rawTransNo);
  const prodCode = parseProdCode(rawProdCode);
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const quantity = readQuantity(input.quantity);
  if (quantity.error) throw fieldError('quantity', quantity.error);

  return withTransaction(actor.email, async (db) => {
    assertSaleActive(await loadSale(db, transNo, { lock: true }));
    const current = await details.findLine(db, transNo, prodCode);
    if (!current) throw new HttpError(404, 'Line not found');
    // Same quantity: nothing to write, so the audit log stays clean
    if (current.quantity !== Number(quantity.value)) {
      await details.updateQuantity(db, transNo, prodCode, quantity.value);
    }
    return { line: await details.findLine(db, transNo, prodCode), sale: await header(db, transNo) };
  });
}

// DELETE /api/sales/:transNo/lines/:prodCode : removes the line for good (the table has no soft delete)
export async function removeLine(actor, rawTransNo, rawProdCode) {
  const transNo = parseTransNo(rawTransNo);
  const prodCode = parseProdCode(rawProdCode);
  return withTransaction(actor.email, async (db) => {
    assertSaleActive(await loadSale(db, transNo, { lock: true }));
    if (!(await details.findLine(db, transNo, prodCode))) throw new HttpError(404, 'Line not found');
    await details.deleteLine(db, transNo, prodCode);
    return { sale: await header(db, transNo) };
  });
}
