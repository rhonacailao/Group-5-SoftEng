import { Router } from 'express';
import * as history from '../controllers/jobhistory.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permission.js';

// Mounted at /api/employees/:empNo/job-history (mergeParams lets the controller read :empNo)
const router = Router({ mergeParams: true });

// Everything here needs a login. What each route needs on top is a Human Resources right.
router.use(requireAuth);

// S3-DEV-06: job history holds SALARIES, so reading it needs JOB_HISTORY_VIEW specifically.
// Unlike the other HR screens, "any HR right" is NOT enough here, and neither is admin.
router.get('/', requirePermission('JOB_HISTORY_VIEW'), history.list);
router.get('/:recordId', requirePermission('JOB_HISTORY_VIEW'), history.get);

// Each change needs its own right (per-action check)
router.post('/', requirePermission('JOB_HISTORY_ADD'), history.create);
router.patch('/:recordId', requirePermission('JOB_HISTORY_EDIT'), history.update);
router.delete('/:recordId', requirePermission('JOB_HISTORY_DELETE'), history.remove);

export default router;
