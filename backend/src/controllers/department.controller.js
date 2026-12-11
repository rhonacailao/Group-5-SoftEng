import * as departmentService from '../services/department.service.js';

export async function list(req, res) {
  res.json({ ok: true, ...(await departmentService.list(req.query, req.user)) });
}

export async function get(req, res) {
  res.json({ ok: true, department: await departmentService.get(req.params.deptCode, req.user) });
}

export async function create(req, res) {
  const department = await departmentService.create(req.user, req.body);
  res.status(201).json({ ok: true, department });
}

export async function update(req, res) {
  const department = await departmentService.update(req.user, req.params.deptCode, req.body);
  res.json({ ok: true, department });
}

export async function remove(req, res) {
  const department = await departmentService.remove(req.user, req.params.deptCode);
  res.json({ ok: true, department });
}

export async function restore(req, res) {
  const department = await departmentService.restore(req.user, req.params.deptCode);
  res.json({ ok: true, department });
}
