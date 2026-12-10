import * as paymentService from '../services/payment.service.js';

export async function list(req, res) {
  res.json({ ok: true, ...(await paymentService.get(req.params.transNo, req.user)) });
}

export async function record(req, res) {
  const result = await paymentService.record(req.user, req.params.transNo, req.body);
  res.status(201).json({ ok: true, ...result });
}
