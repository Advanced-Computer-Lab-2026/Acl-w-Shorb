// /api/swap-requests — Reqs 35–39 (normal students).
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  completeMySwapRequest, createMySwapRequest, getSwapAvailability, listEligibleSwapRequests, listMySwapRequests, withdrawMySwapRequest,
} from '../controllers/swapRequestController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.post('/', requireAuth, requireRole(E.ROLES.STUDENT), createMySwapRequest);
router.get('/eligible', requireAuth, requireRole(E.ROLES.STUDENT), listEligibleSwapRequests);
router.get('/availability', requireAuth, requireRole(E.ROLES.STUDENT), getSwapAvailability);
router.get('/mine', requireAuth, requireRole(E.ROLES.STUDENT), listMySwapRequests);
router.patch('/:id/withdraw', requireAuth, requireRole(E.ROLES.STUDENT), withdrawMySwapRequest);
router.post('/:id/complete', requireAuth, requireRole(E.ROLES.STUDENT), completeMySwapRequest);

export default router;
