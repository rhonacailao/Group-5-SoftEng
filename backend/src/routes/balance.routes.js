import { Router } from 'express';
import * as balances from '../controllers/balance.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permission.js';

const router = Router();

// S4-DEV-06: balance views (read only). The rights catalogue has no "balance" right, and a balance is
// the sales money, so the rule is the one that opens the Sales list: at least ONE of the 7 Sales
// rights, or superadmin. The check runs on the server and asks the database every time.
router.use(requireAuth);

const SALES_ACCESS = [
  'SALE_ADD', 'SALE_EDIT', 'SALE_DELETE',
  'SALE_DETAIL_VIEW', 'SALE_DETAIL_ADD', 'SALE_DETAIL_EDIT', 'SALE_DETAIL_DELETE',
];

router.get('/transactions', requirePermission(...SALES_ACCESS), balances.transactions);
router.get('/customers', requirePermission(...SALES_ACCESS), balances.customers);
router.get('/customers/:custNo', requirePermission(...SALES_ACCESS), balances.customer);

export default router;
