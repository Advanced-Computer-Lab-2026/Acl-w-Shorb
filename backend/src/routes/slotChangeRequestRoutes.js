// /api/slot-change-requests — Req 40 (advising students).
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  createMySlotChangeRequest, getMySlotChangeRequests,
  withdrawMySlotChangeRequestController, requireAdvisingStudent,
} from '../controllers/slotChangeRequestController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRole(E.ROLES.STUDENT), requireAdvisingStudent);
router.post('/', createMySlotChangeRequest);
router.get('/mine', getMySlotChangeRequests);
router.patch('/:id/withdraw', withdrawMySlotChangeRequestController);

export default router;
