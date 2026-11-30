import * as employeeService from '../services/employee.service.js';
import * as profileService from '../services/employeeProfile.service.js';

export async function list(req, res) {
  res.json({ ok: true, ...(await employeeService.list(req.query, req.user)) });
}

export async function nextNumber(req, res) {
  res.json({ ok: true, code: await employeeService.nextNumber() });
}

export async function get(req, res) {
  res.json({ ok: true, employee: await employeeService.get(req.params.empNo, req.user) });
}

export async function create(req, res) {
  const employee = await employeeService.create(req.user, req.body);
  res.status(201).json({ ok: true, employee });
}

export async function update(req, res) {
  const employee = await employeeService.update(req.user, req.params.empNo, req.body);
  res.json({ ok: true, employee });
}

export async function remove(req, res) {
  const employee = await employeeService.remove(req.user, req.params.empNo, req.body);
  res.json({ ok: true, employee });
}

export async function restore(req, res) {
  const employee = await employeeService.restore(req.user, req.params.empNo);
  res.json({ ok: true, employee });
}

export async function profile(req, res) {
  res.json({ ok: true, profile: await profileService.get(req.params.empNo, req.user) });
}
