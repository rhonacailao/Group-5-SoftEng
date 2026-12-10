import * as detailService from '../services/saledetail.service.js';

export async function get(req, res) {
  res.json({ ok: true, ...(await detailService.get(req.params.transNo, req.user)) });
}

export async function products(req, res) {
  res.json({ ok: true, products: await detailService.productOptions(req.params.transNo) });
}

export async function addLine(req, res) {
  const result = await detailService.addLine(req.user, req.params.transNo, req.body);
  res.status(201).json({ ok: true, ...result });
}

export async function updateLine(req, res) {
  res.json({ ok: true, ...(await detailService.updateLine(req.user, req.params.transNo, req.params.prodCode, req.body)) });
}

export async function removeLine(req, res) {
  res.json({ ok: true, ...(await detailService.removeLine(req.user, req.params.transNo, req.params.prodCode)) });
}
