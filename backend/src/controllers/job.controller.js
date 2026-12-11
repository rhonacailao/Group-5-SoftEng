import * as jobService from '../services/job.service.js';

export async function list(req, res) {
  res.json({ ok: true, ...(await jobService.list(req.query, req.user)) });
}

export async function get(req, res) {
  res.json({ ok: true, job: await jobService.get(req.params.jobCode, req.user) });
}

export async function create(req, res) {
  const job = await jobService.create(req.user, req.body);
  res.status(201).json({ ok: true, job });
}

export async function update(req, res) {
  const job = await jobService.update(req.user, req.params.jobCode, req.body);
  res.json({ ok: true, job });
}

export async function remove(req, res) {
  const job = await jobService.remove(req.user, req.params.jobCode);
  res.json({ ok: true, job });
}

export async function restore(req, res) {
  const job = await jobService.restore(req.user, req.params.jobCode);
  res.json({ ok: true, job });
}
