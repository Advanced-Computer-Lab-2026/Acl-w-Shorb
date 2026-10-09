import { Router } from 'express';
import { getStudents, getStudentById } from '../controllers/userController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';
import { getAcademicHistoryForStudent } from '../controllers/academicHistoryController.js';

const router = Router();

/**
 * @route   GET /api/students
 * @desc    Get list of students with search and filter (Req 6, 7, 8)
 * @access  Coordinator, Administrator; Advisor limited to advising students
 */
router.get('/', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR), getStudents);

/**
 * @route   GET /api/students/:id
 * @desc    Get full details for a specific student (Req 9)
 * @access  Coordinator, Administrator; Advisor limited to advising students
 */
router.get('/:id', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR), getStudentById);
router.get('/:id/academic-history', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), getAcademicHistoryForStudent);

export default router;
