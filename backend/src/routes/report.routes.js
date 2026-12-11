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
  // part 2 (S4-DEV-05):
  'REPORT_TOP_CUSTOMERS', 'REPORT_TOP_PRODUCTS', 'REPORT_TOP_SALES',
];

router.get('/', requirePermission(...ANY_REPORT), reports.list);
router.get('/product-master-list', requirePermission('REPORT_PRODUCT_MASTER_LIST'), reports.productMasterList);
router.get('/active-employees', requirePermission('REPORT_ACTIVE_EMPLOYEES'), reports.activeEmployees);
router.get('/all-employees', requirePermission('REPORT_ALL_EMPLOYEES'), reports.allEmployees);
router.get('/employee-job-history', requirePermission('REPORT_EMPLOYEE_JOB_HISTORY'), reports.employeeJobHistory);

// S4-DEV-05: the Top N reports. ?start=YYYY-MM-DD&end=YYYY-MM-DD are required, ?topN= is 1 to 100 (default 10).
router.get('/top-customers', requirePermission('REPORT_TOP_CUSTOMERS'), reports.topCustomers);
router.get('/top-products', requirePermission('REPORT_TOP_PRODUCTS'), reports.topProducts);
router.get('/top-sales', requirePermission('REPORT_TOP_SALES'), reports.topSales);

export default router;
