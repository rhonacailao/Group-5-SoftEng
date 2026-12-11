import * as auditService from '../services/audit.service.js';

export async function list(req, res) {
  res.json({ ok: true, ...(await auditService.list(req.query)) });
}
