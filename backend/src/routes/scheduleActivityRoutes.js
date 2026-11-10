import { Router } from 'express';
import { ROLES } from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { exportHistory, listHistory } from '../controllers/scheduleActivityController.js';

const router = Router();
router.use(requireAuth, requireRole(ROLES.COORDINATOR, ROLES.ADMINISTRATOR));
router.get('/', listHistory);
router.get('/export', exportHistory);
export default router;
