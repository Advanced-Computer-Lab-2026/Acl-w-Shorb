import express from 'express';
import {
  getGlobalScheduleActivityHistory,
  getStudentScheduleActivityHistory,
} from '../controllers/scheduleActivityController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';

const router = express.Router();
const canViewScheduleActivity = requireRole(ROLES.COORDINATOR, ROLES.ADMINISTRATOR);

// Req 123: show processing and reopening history for all advising students.
router.get('/', requireAuth, canViewScheduleActivity, getGlobalScheduleActivityHistory);

// Req 123: show processing and reopening history for one advising student.
router.get('/:studentId', requireAuth, canViewScheduleActivity, getStudentScheduleActivityHistory);

export default router;
