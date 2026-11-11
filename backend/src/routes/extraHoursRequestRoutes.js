import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  chooseMyExtraHoursSettlement,
  getMyApprovedExtraHoursRequest,
  listMyApprovedExtraHoursRequests,
} from '../controllers/extraHoursRequestController.js';

const router = Router();

router.get('/mine', requireAuth, requireRole(E.ROLES.STUDENT), listMyApprovedExtraHoursRequests);
router.post('/:id/settlement-choice', requireAuth, requireRole(E.ROLES.STUDENT), chooseMyExtraHoursSettlement);
router.get('/:id', requireAuth, requireRole(E.ROLES.STUDENT), getMyApprovedExtraHoursRequest);

export default router;
