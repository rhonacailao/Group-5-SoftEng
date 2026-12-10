import * as saleService from '../services/sale.service.js';

export async function list(req, res) {
  res.json({ ok: true, ...(await saleService.list(req.query, req.user)) });
}

export async function nextNumber(req, res) {
  res.json({ ok: true, transNo: await saleService.nextNumber() });
}

export async function customers(req, res) {
  res.json({ ok: true, customers: await saleService.customerOptions() });
}

export async function salespeople(req, res) {
  res.json({ ok: true, salespeople: await saleService.salespersonOptions(req.query) });
}

export async function create(req, res) {
  const sale = await saleService.create(req.user, req.body);
  res.status(201).json({ ok: true, sale });
}

export async function remove(req, res) {
  res.json({ ok: true, sale: await saleService.remove(req.user, req.params.transNo) });
}

export async function restore(req, res) {
  res.json({ ok: true, sale: await saleService.restore(req.user, req.params.transNo) });
}
