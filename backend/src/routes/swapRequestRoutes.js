// /api/swap-requests — Reqs 36, 38, 39 (normal students). Complete comes next (37).
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  listEligibleSwapRequests, listMySwapRequests, withdrawMySwapRequest,
} from '../controllers/swapRequestController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/eligible', requireAuth, requireRole(E.ROLES.STUDENT), listEligibleSwapRequests);
router.get('/mine', requireAuth, requireRole(E.ROLES.STUDENT), listMySwapRequests);
router.patch('/:id/withdraw', requireAuth, requireRole(E.ROLES.STUDENT), withdrawMySwapRequest);

export default router;
