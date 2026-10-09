import express from 'express';
import { getStudentSchedule , getStudentScheduleVersions } from '../controllers/scheduleController.js';
import { requireAuth } from '../middleware/auth.js';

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

/**
 * Get a specific schedule for a student by ID.
 * Supports query params like `?scheduleId=123`
 */
router.get('/:studentId', requireAuth, getStudentSchedule);

export default router;
