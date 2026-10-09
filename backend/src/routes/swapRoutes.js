import { Router } from 'express';
import {getSwapSchedule} from '../controllers/swapController.js';
import { requireAuth, requireRole } from '../middleware/auth.js'; 
import { ROLES } from '../constants/index.js';

const router = Router();
// Endpoint for students to fetch eligible swap groups
router.get(
  '/swap-destinations',
  requireAuth,
  requireRole(ROLES.STUDENT),
  getSwapSchedule
);

export default router;