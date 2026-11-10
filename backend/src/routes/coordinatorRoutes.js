import { Router } from 'express';
import { ROLES } from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getPendingWork } from '../controllers/pendingWorkController.js';
const router = Router();
router.use(requireAuth, requireRole(ROLES.COORDINATOR));
router.get('/pending-work', getPendingWork);
export default router;
