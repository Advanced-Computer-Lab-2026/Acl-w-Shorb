// /api/swap-requests — Reqs 36, 38 (normal students). Complete / withdraw come next (37, 39).
import { Router } from 'express';
import * as E from '../constants/index.js';
import { listEligibleSwapRequests, listMySwapRequests } from '../controllers/swapRequestController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/eligible', requireAuth, requireRole(E.ROLES.STUDENT), listEligibleSwapRequests);
router.get('/mine', requireAuth, requireRole(E.ROLES.STUDENT), listMySwapRequests);

export default router;
