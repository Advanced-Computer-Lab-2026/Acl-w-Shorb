// /api/slot-change-requests — Req 40 (advising students).
import { Router } from 'express';
import * as E from '../constants/index.js';
import { createMySlotChangeRequest } from '../controllers/slotChangeRequestController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.post('/', requireAuth, requireRole(E.ROLES.STUDENT), createMySlotChangeRequest);

export default router;
