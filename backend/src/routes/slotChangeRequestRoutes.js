// /api/slot-change-requests — Req 40 (advising students).
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  createMySlotChangeRequest, getMySlotChangeRequests,
  withdrawMySlotChangeRequestController, requireAdvisingStudent,
  getSlotChangeRequests, getSlotChangeRequestDetails,
  getSlotChangeCourseOptions,
} from '../controllers/slotChangeRequestController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);
router.post('/', requireRole(E.ROLES.STUDENT), requireAdvisingStudent, createMySlotChangeRequest);
router.get('/mine', requireRole(E.ROLES.STUDENT), requireAdvisingStudent, getMySlotChangeRequests);
router.patch('/:id/withdraw', requireRole(E.ROLES.STUDENT), requireAdvisingStudent, withdrawMySlotChangeRequestController);
router.get('/', requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR), getSlotChangeRequests);
router.get('/course-options', requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR), getSlotChangeCourseOptions);
router.get('/:id', requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR), getSlotChangeRequestDetails);

export default router;
