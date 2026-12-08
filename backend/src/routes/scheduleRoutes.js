import express from 'express';
import {
  createAdvisingDraft, getEligibleCoursesForAdvisingDraft,
  getStudentSchedule, getStudentScheduleVersions, getCourseScheduleForStudent, getUpcomingSlots,
  markScheduleReadyForReview, processSchedule, reopenAdvisingSchedule,
} from '../controllers/scheduleController.js';
import { deleteItemSlot, getItemSlots, putItemSlot } from '../controllers/advisingSlotController.js';
import { postAutoScheduleApply, postAutoSchedulePreview } from '../controllers/advisingAutoScheduleController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';

const router = express.Router();

router.post(
  '/:studentId/auto-schedule/preview',
  requireAuth,
  requireRole(ROLES.ADVISOR, ROLES.COORDINATOR),
  postAutoSchedulePreview,
);

router.post(
  '/:studentId/auto-schedule/apply',
  requireAuth,
  requireRole(ROLES.ADVISOR, ROLES.COORDINATOR),
  postAutoScheduleApply,
);

router.post(
  '/:studentId/drafts',
  requireAuth,
  requireRole(ROLES.ADVISOR, ROLES.COORDINATOR),
  createAdvisingDraft,
);

router.get(
  '/:studentId/:scheduleId/eligible-courses',
  requireAuth,
  requireRole(ROLES.ADVISOR, ROLES.COORDINATOR),
  getEligibleCoursesForAdvisingDraft,
);

/**
 * Get a student's schedule.
 * - Students can view their own schedule at `/`
 * - Staff can view a specific student's schedule at `/:studentId`
 */
router.get('/', requireAuth, getStudentSchedule);

// Get the logged-in user's next assigned teaching slot.
router.get('/upcoming/me', requireAuth, getUpcomingSlots);

// Req 80: only Advisors and Coordinators can expose a completed advising draft to its student.
router.patch(
  '/:scheduleId/ready-for-review',
  requireAuth,
  requireRole(ROLES.ADVISOR, ROLES.COORDINATOR),
  markScheduleReadyForReview,
);

// Req 81: processing finalizes a valid advising schedule.
router.patch(
  '/:scheduleId/process',
  requireAuth,
  requireRole(ROLES.ADVISOR, ROLES.COORDINATOR),
  processSchedule,
);

/**
 * Get all available schedule versions for an advising student.
 * Must be defined BEFORE /:studentId so it isn't captured by the param.
 */
router.get('/:studentId/versions', requireAuth, getStudentScheduleVersions);

// Req 82: Advisors and Coordinators may return a processed advising schedule to Draft.
router.patch(
  '/:scheduleId/reopen',
  requireAuth,
  requireRole(ROLES.ADVISOR, ROLES.COORDINATOR),
  reopenAdvisingSchedule,
);

// Req 75-78: the lecture / tutorial / lab slots of one course in an advising draft.
router.get('/:scheduleId/items/:itemId/slots', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), getItemSlots);
router.put('/:scheduleId/items/:itemId/slots/:type', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), putItemSlot);
router.delete('/:scheduleId/items/:itemId/slots/:type', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), deleteItemSlot);

// Get specific course timings for a student
router.get('/:studentId/course/:courseId', requireAuth, getCourseScheduleForStudent);
/**
 * Get a specific schedule for a student by ID.
 * Supports query params like `?scheduleId=123`
 */
router.get('/:studentId', requireAuth, getStudentSchedule);


export default router;
