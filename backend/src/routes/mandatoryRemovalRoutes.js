import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';
import { postRemovalRequest } from '../controllers/mandatoryRemovalController.js';

const router = Router();

/**
 * @route   POST /api/mandatory-course-removal-requests
 * @desc    Advisor requests removing a course from a student's mandatory list, with a reason (Req 64)
 * @access  Advisor (in the advising system)
 * R65-R68 (Coordinator: GET / and GET /:id) and R69 (PATCH /:id/decision) belong in this router.
 */
router.post('/', requireAuth, requireRole(ROLES.ADVISOR), postRemovalRequest);

export default router;
