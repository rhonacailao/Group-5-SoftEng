import { Router } from 'express';
import * as departments from '../controllers/department.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permission.js';

const router = Router();

// Everything here needs a login. What each route needs on top is a Human Resources right.
router.use(requireAuth);

// S3-DEV-01: who may OPEN the department screen?
// The Human Resources module holds 13 rights (Job, Department, Employee and Job History).
// Same rule as the other modules: at least ONE of them, or superadmin. Job and employee screens
// need to read the department list too (pick a department), so a department right is not required.
const HR_ACCESS = [
  'JOB_ADD', 'JOB_EDIT', 'JOB_DELETE',
  'DEPARTMENT_ADD', 'DEPARTMENT_EDIT', 'DEPARTMENT_DELETE',
  'EMPLOYEE_ADD', 'EMPLOYEE_EDIT', 'EMPLOYEE_DELETE',
  'JOB_HISTORY_VIEW', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE',
];

router.get('/', requirePermission(...HR_ACCESS), departments.list);
router.get('/:deptCode', requirePermission(...HR_ACCESS), departments.get);

// Each change needs its own right (per-action check)
router.post('/', requirePermission('DEPARTMENT_ADD'), departments.create);
router.patch('/:deptCode', requirePermission('DEPARTMENT_EDIT'), departments.update);
router.delete('/:deptCode', requirePermission('DEPARTMENT_DELETE'), departments.remove);
// Restore needs the Delete right too (the Rights dialog has no separate Restore right)
router.patch('/:deptCode/restore', requirePermission('DEPARTMENT_DELETE'), departments.restore);

export default router;
