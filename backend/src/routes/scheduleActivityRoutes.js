import express from 'express';
import {
  exportGlobalScheduleActivityHistory,
  exportStudentScheduleActivityHistory,
  getGlobalScheduleActivityHistory,
  getStudentScheduleActivityHistory,
} from '../controllers/scheduleActivityController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';

const router = express.Router();
const canViewScheduleActivity = requireRole(ROLES.COORDINATOR, ROLES.ADMINISTRATOR);

// Req 123: show processing and reopening history for all advising students.
router.get('/', requireAuth, canViewScheduleActivity, getGlobalScheduleActivityHistory);

// Req 126: export the same filtered history shown by the global page.
router.get('/export', requireAuth, canViewScheduleActivity, exportGlobalScheduleActivityHistory);

// Req 126: export the same filtered history shown for one advising student.
router.get('/:studentId/export', requireAuth, canViewScheduleActivity, exportStudentScheduleActivityHistory);

// Req 123: show processing and reopening history for one advising student.
router.get('/:studentId', requireAuth, canViewScheduleActivity, getStudentScheduleActivityHistory);

export default router;
