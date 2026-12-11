import { Router } from 'express';
import * as sales from '../controllers/sale.controller.js';
import * as lines from '../controllers/saledetail.controller.js';
import * as pay from '../controllers/payment.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permission.js';

const router = Router();

// Everything here needs a login. What each route needs on top is a Sales right.
router.use(requireAuth);

// S4-DEV-01: who may OPEN the sales list?
// At least ONE of the 7 Sales rights (a sale detail right is enough, because the lines are opened
// from the list), or superadmin. The check runs on the server and asks the database every time.
const SALES_ACCESS = [
  'SALE_ADD', 'SALE_EDIT', 'SALE_DELETE',
  'SALE_DETAIL_VIEW', 'SALE_DETAIL_ADD', 'SALE_DETAIL_EDIT', 'SALE_DETAIL_DELETE',
];

router.get('/', requirePermission(...SALES_ACCESS), sales.list);

// The New Sale form: its number and its two drop-downs all need the Add right.
// They stay ABOVE any /:transNo route added later, or "next-number" would be read as a sale number.
router.get('/next-number', requirePermission('SALE_ADD'), sales.nextNumber);
router.get('/customers', requirePermission('SALE_ADD'), sales.customers);
router.get('/salespeople', requirePermission('SALE_ADD'), sales.salespeople);
router.post('/', requirePermission('SALE_ADD'), sales.create);

// S4-DEV-07: soft delete and restore both need the Sale Delete right (the Rights dialog has no
// separate Restore right, and no Sale Detail right counts here). These stay BELOW the fixed
// paths above and ABOVE nothing else: /:transNo is only read by the detail routes under it.
router.delete('/:transNo', requirePermission('SALE_DELETE'), sales.remove);
router.patch('/:transNo/restore', requirePermission('SALE_DELETE'), sales.restore);

// S4-DEV-02: the lines of one sale. These come AFTER the fixed paths above, so "next-number" and
// the two drop-downs are never read as a sale number.
// Opening a sale's lines needs at least ONE of the 4 Sale Detail rights; each change needs its own.
const DETAIL_ACCESS = ['SALE_DETAIL_VIEW', 'SALE_DETAIL_ADD', 'SALE_DETAIL_EDIT', 'SALE_DETAIL_DELETE'];

router.get('/:transNo', requirePermission(...DETAIL_ACCESS), lines.get);
router.get('/:transNo/products', requirePermission('SALE_DETAIL_ADD'), lines.products);
router.post('/:transNo/lines', requirePermission('SALE_DETAIL_ADD'), lines.addLine);
router.patch('/:transNo/lines/:prodCode', requirePermission('SALE_DETAIL_EDIT'), lines.updateLine);
router.delete('/:transNo/lines/:prodCode', requirePermission('SALE_DETAIL_DELETE'), lines.removeLine);

// S4-DEV-03: payments against a sale. There is no payment right in the rights catalogue, so:
//   seeing them needs the same rights as opening the sale (any Sale Detail right), and
//   recording one needs SALE_EDIT ("Edit sale"): it changes what is still owed on the sale.
router.get('/:transNo/payments', requirePermission(...DETAIL_ACCESS), pay.list);
router.post('/:transNo/payments', requirePermission('SALE_EDIT'), pay.record);

export default router;