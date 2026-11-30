import * as historyService from '../services/jobhistory.service.js';

export async function list(req, res) {
  res.json({ ok: true, ...(await historyService.list(req.params.empNo, req.user)) });
}

export async function get(req, res) {
  res.json({ ok: true, record: await historyService.get(req.params.empNo, req.params.recordId, req.user) });
}

export async function create(req, res) {
  const record = await historyService.create(req.user, req.params.empNo, req.body);
  res.status(201).json({ ok: true, record });
}

export async function update(req, res) {
  const record = await historyService.update(req.user, req.params.empNo, req.params.recordId, req.body);
  res.json({ ok: true, record });
}

export async function remove(req, res) {
  const record = await historyService.remove(req.user, req.params.empNo, req.params.recordId);
  res.json({ ok: true, record });
}
