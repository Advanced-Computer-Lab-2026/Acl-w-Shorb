// /api/exit-exam-requests — Req 108 (advisor), Req 109 (coordinator), Req 115 (advising student).
// Roles are set per route.
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createRequest, decideRequest, listRequests, myRequests,
} from '../controllers/exitExamController.js';

const router = Router();

router.post('/', requireAuth, requireRole(E.ROLES.ADVISOR), createRequest);
router.get('/', requireAuth, requireRole(E.ROLES.COORDINATOR), listRequests);
router.get('/mine', requireAuth, requireRole(E.ROLES.STUDENT), myRequests);
router.patch('/:id/decision', requireAuth, requireRole(E.ROLES.COORDINATOR), decideRequest);

export default router;
