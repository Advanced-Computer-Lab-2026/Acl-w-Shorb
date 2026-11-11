import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  getMyApprovedExtraHoursRequest,
  listMyApprovedExtraHoursRequests,
} from '../controllers/extraHoursRequestController.js';

const router = Router();

router.get('/mine', requireAuth, requireRole(E.ROLES.STUDENT), listMyApprovedExtraHoursRequests);
router.get('/:id', requireAuth, requireRole(E.ROLES.STUDENT), getMyApprovedExtraHoursRequest);

export default router;
