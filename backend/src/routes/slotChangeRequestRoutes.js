// /api/slot-change-requests — Req 40-46 (requests and review lists), 47-48 (compare and decide).
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  createMySlotChangeRequest, getMySlotChangeRequests,
  withdrawMySlotChangeRequestController, requireAdvisingStudent,
  getSlotChangeRequests, getSlotChangeRequestDetails,
  getSlotChangeCourseOptions,
} from '../controllers/slotChangeRequestController.js';
import {
  getSlotChangeAlternatives, approveSlotChangeRequest, rejectSlotChangeRequest,
} from '../controllers/slotChangeDecisionController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);
router.post('/', requireRole(E.ROLES.STUDENT), requireAdvisingStudent, createMySlotChangeRequest);
router.get('/mine', requireRole(E.ROLES.STUDENT), requireAdvisingStudent, getMySlotChangeRequests);
router.patch('/:id/withdraw', requireRole(E.ROLES.STUDENT), requireAdvisingStudent, withdrawMySlotChangeRequestController);
router.get('/', requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR), getSlotChangeRequests);
router.get('/course-options', requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR), getSlotChangeCourseOptions);
router.get('/:id', requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR), getSlotChangeRequestDetails);
router.get('/:id/alternatives', requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR), getSlotChangeAlternatives); // Req 47
router.patch('/:id/approve', requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR), approveSlotChangeRequest); // Req 48
router.patch('/:id/reject', requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR), rejectSlotChangeRequest); // Req 48

export default router;
