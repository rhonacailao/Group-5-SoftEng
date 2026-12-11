import { Router } from 'express';
import * as audit from '../controllers/audit.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// S4-DEV-08: the audit log viewer is for the superadmin only. Not admins (who see stamps but
// not who-changed-what in bulk), not users with any module right, and superadmin needs no
// right at all. The check is the role itself, verified against the database on every request.
router.get('/', requireAuth, requireRole('superadmin'), audit.list);

export default router;
