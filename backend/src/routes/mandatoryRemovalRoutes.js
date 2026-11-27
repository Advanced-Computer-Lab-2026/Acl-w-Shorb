import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';
import {
  getRemovalAdvisorOptions, getRemovalCourseOptions, getRemovalRequestDetails, getRemovalRequests, patchRemovalDecision, postRemovalRequest,
} from '../controllers/mandatoryRemovalController.js';

const router = Router();

router.use(requireAuth);

/**
 * @route   POST /api/mandatory-course-removal-requests
 * @desc    Advisor requests removing a course from a student's mandatory list, with a reason (Req 64)
 * @access  Advisor (in the advising system)
 */
router.post('/', requireRole(ROLES.ADVISOR), postRemovalRequest);

/**
 * @route   GET /api/mandatory-course-removal-requests
 * @desc    List (Req 65), search (Req 66) and filter (Req 67) removal requests, newest first
 * @access  Coordinator
 */
router.get('/', requireRole(ROLES.COORDINATOR), getRemovalRequests);

/**
 * @route   GET /api/mandatory-course-removal-requests/advisor-options
 * @desc    Advisors who have submitted requests, for the Advisor filter (Req 67)
 * @access  Coordinator
 */
router.get('/advisor-options', requireRole(ROLES.COORDINATOR), getRemovalAdvisorOptions);

/**
 * @route   GET /api/mandatory-course-removal-requests/course-options
 * @desc    Courses that have removal requests, for the Course filter
 * @access  Coordinator
 */
router.get('/course-options', requireRole(ROLES.COORDINATOR), getRemovalCourseOptions);

/**
 * @route   GET /api/mandatory-course-removal-requests/:id
 * @desc    One request's details and history (Req 68)
 * @access  Coordinator
 */
router.get('/:id', requireRole(ROLES.COORDINATOR), getRemovalRequestDetails);

/**
 * @route   PATCH /api/mandatory-course-removal-requests/:id/decision
 * @desc    Approve or reject a pending request with a response note (Req 69)
 * @access  Coordinator
 */
router.patch('/:id/decision', requireRole(ROLES.COORDINATOR), patchRemovalDecision);

export default router;
