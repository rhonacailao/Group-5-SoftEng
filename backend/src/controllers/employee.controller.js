import * as employeeService from '../services/employee.service.js';

export async function list(req, res) {
  res.json({ ok: true, ...(await employeeService.list(req.query, req.user)) });
}
