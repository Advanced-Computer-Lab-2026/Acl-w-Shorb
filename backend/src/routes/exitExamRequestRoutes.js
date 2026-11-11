// /api/exit-exam-requests — Req 108 (advisor). Req 109 (coordinator) and 115 (student) are added here later,
// so roles are set per route.
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { createRequest } from '../controllers/exitExamController.js';

const router = Router();

router.post('/', requireAuth, requireRole(E.ROLES.ADVISOR), createRequest);

export default router;
