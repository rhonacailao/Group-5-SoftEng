import { Router } from 'express';
import * as jobs from '../controllers/job.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permission.js';

const router = Router();

// Everything here needs a login. What each route needs on top is a Human Resources right.
router.use(requireAuth);

// S3-DEV-02: who may OPEN the job screen?
// The Human Resources module holds 13 rights (Job, Department, Employee and Job History).
// Same rule as the other modules: at least ONE of them, or superadmin. The Employee and Job History screens
// need to read the job list too (pick a job), so a job right is not required.
const HR_ACCESS = [
  'JOB_ADD', 'JOB_EDIT', 'JOB_DELETE',
  'DEPARTMENT_ADD', 'DEPARTMENT_EDIT', 'DEPARTMENT_DELETE',
  'EMPLOYEE_ADD', 'EMPLOYEE_EDIT', 'EMPLOYEE_DELETE',
  'JOB_HISTORY_VIEW', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE',
];

router.get('/', requirePermission(...HR_ACCESS), jobs.list);
router.get('/:jobCode', requirePermission(...HR_ACCESS), jobs.get);

// Each change needs its own right (per-action check)
router.post('/', requirePermission('JOB_ADD'), jobs.create);
router.patch('/:jobCode', requirePermission('JOB_EDIT'), jobs.update);
router.delete('/:jobCode', requirePermission('JOB_DELETE'), jobs.remove);
// Restore needs the Delete right too (the Rights dialog has no separate Restore right)
router.patch('/:jobCode/restore', requirePermission('JOB_DELETE'), jobs.restore);

export default router;
