import express from 'express';
import { getStudentSchedule } from '../controllers/scheduleController.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

/**
 * Get a student's aggregated schedule.
 * - Students can view their own.
 * - Advisors, Coordinators, and Admins can view any student's.
 */
router.get('/', requireAuth, getStudentSchedule);
router.get('/:studentId', requireAuth, getStudentSchedule);

export default router;
