import { Router } from 'express';
import * as employees from '../controllers/employee.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permission.js';

const router = Router();

// Everything here needs a login. What each route needs on top is a Human Resources right.
router.use(requireAuth);

// S3-DEV-03: who may OPEN the employee list?
// Same rule as jobs and departments: at least ONE of the 13 Human Resources rights, or superadmin.
// (Job History needs to pick an employee, so a job history right is enough to read the list.)
// The list never carries a salary, so it is safe for every one of these rights.
const HR_ACCESS = [
  'JOB_ADD', 'JOB_EDIT', 'JOB_DELETE',
  'DEPARTMENT_ADD', 'DEPARTMENT_EDIT', 'DEPARTMENT_DELETE',
  'EMPLOYEE_ADD', 'EMPLOYEE_EDIT', 'EMPLOYEE_DELETE',
  'JOB_HISTORY_VIEW', 'JOB_HISTORY_ADD', 'JOB_HISTORY_EDIT', 'JOB_HISTORY_DELETE',
];

router.get('/', requirePermission(...HR_ACCESS), employees.list);

// S3-DEV-04: next-number must stay above /:empNo, or "next-number" would be read as an employee number
router.get('/next-number', requirePermission('EMPLOYEE_ADD'), employees.nextNumber);
router.get('/:empNo', requirePermission(...HR_ACCESS), employees.get);

// S3-DEV-07: the profile opens with any HR right, like the employee itself. The job timeline inside it
// (jobs, departments, salaries) is only filled in for JOB_HISTORY_VIEW; the service decides that.
router.get('/:empNo/profile', requirePermission(...HR_ACCESS), employees.profile);

// Each change needs its own right (per-action check)
router.post('/', requirePermission('EMPLOYEE_ADD'), employees.create);
router.patch('/:empNo', requirePermission('EMPLOYEE_EDIT'), employees.update);

// S3-DEV-05: separating (soft delete) and restoring both need the Delete right; the Rights dialog
// has no separate Restore right. /restore is a longer path than /:empNo, so the order does not matter.
router.delete('/:empNo', requirePermission('EMPLOYEE_DELETE'), employees.remove);
router.patch('/:empNo/restore', requirePermission('EMPLOYEE_DELETE'), employees.restore);

export default router;
