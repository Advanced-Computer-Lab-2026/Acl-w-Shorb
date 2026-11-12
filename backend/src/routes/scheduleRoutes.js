import express from 'express';
import {
  getStudentSchedule, getStudentScheduleVersions, getCourseScheduleForStudent, reopenAdvisingSchedule,
} from '../controllers/scheduleController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import * as E from '../constants/index.js';

const router = express.Router();

/**
 * Get a student's schedule.
 * - Students can view their own schedule at `/`
 * - Staff can view a specific student's schedule at `/:studentId`
 */
router.get('/', requireAuth, getStudentSchedule);

/**
 * Get all available schedule versions for an advising student.
 * Must be defined BEFORE /:studentId so it isn't captured by the param.
 */
router.get('/:studentId/versions', requireAuth, getStudentScheduleVersions);

// Req 82: Advisors and Coordinators may return a processed advising schedule to Draft.
router.patch(
  '/:scheduleId/reopen',
  requireAuth,
  requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR),
  reopenAdvisingSchedule,
);

// Get specific course timings for a student
router.get('/:studentId/course/:courseId', requireAuth, getCourseScheduleForStudent);
/**
 * Get a specific schedule for a student by ID.
 * Supports query params like `?scheduleId=123`
 */
router.get('/:studentId', requireAuth, getStudentSchedule);


export default router;
