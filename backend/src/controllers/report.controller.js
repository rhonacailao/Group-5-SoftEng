import * as reportService from '../services/report.service.js';
import * as rightsRepo from '../repositories/rights.repository.js';

export async function list(req, res) {
  const hasRight = (code) => rightsRepo.userHasAnyRight(req.user.id, [code]);
  res.json({ ok: true, reports: await reportService.catalogue(req.user, hasRight) });
}
export async function productMasterList(req, res) {
  res.json({ ok: true, report: await reportService.productMasterList(req.query) });
}
export async function activeEmployees(req, res) {
  res.json({ ok: true, report: await reportService.activeEmployees() });
}
export async function allEmployees(req, res) {
  res.json({ ok: true, report: await reportService.allEmployees() });
}
export async function employeeJobHistory(req, res) {
  res.json({ ok: true, report: await reportService.employeeJobHistory(req.user, req.query) });
}
export async function topCustomers(req, res) {
  res.json({ ok: true, report: await reportService.topCustomers(req.query) });
}
export async function topProducts(req, res) {
  res.json({ ok: true, report: await reportService.topProducts(req.query) });
}
export async function topSales(req, res) {
  res.json({ ok: true, report: await reportService.topSales(req.query) });
}
