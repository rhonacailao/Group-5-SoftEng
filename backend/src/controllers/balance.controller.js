import * as balanceService from '../services/balance.service.js';

export async function transactions(req, res) {
  res.json({ ok: true, ...(await balanceService.transactions(req.query)) });
}
export async function customers(req, res) {
  res.json({ ok: true, ...(await balanceService.customers(req.query)) });
}
export async function customer(req, res) {
  res.json({ ok: true, ...(await balanceService.customer(req.params.custNo)) });
}
