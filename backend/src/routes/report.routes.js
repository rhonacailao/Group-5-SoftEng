import { Router } from 'express';
import * as reports from '../controllers/report.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permission.js';

const router = Router();

// Everything here needs a login. Each report needs ITS OWN Reports right (REPORTS module); having one
// report's right never opens another. Being an admin gives no report rights. Superadmin passes every check.
router.use(requireAuth);

const ANY_REPORT = [
  'REPORT_PRODUCT_MASTER_LIST', 'REPORT_ACTIVE_EMPLOYEES', 'REPORT_ALL_EMPLOYEES', 'REPORT_EMPLOYEE_JOB_HISTORY',
  // part 2 (S4-DEV-05) will add its reports; they already exist in the rights catalogue:
  'REPORT_TOP_CUSTOMERS', 'REPORT_TOP_PRODUCTS', 'REPORT_TOP_SALES',
];

router.get('/', requirePermission(...ANY_REPORT), reports.list);
router.get('/product-master-list', requirePermission('REPORT_PRODUCT_MASTER_LIST'), reports.productMasterList);
router.get('/active-employees', requirePermission('REPORT_ACTIVE_EMPLOYEES'), reports.activeEmployees);
router.get('/all-employees', requirePermission('REPORT_ALL_EMPLOYEES'), reports.allEmployees);
router.get('/employee-job-history', requirePermission('REPORT_EMPLOYEE_JOB_HISTORY'), reports.employeeJobHistory);

export default router;
