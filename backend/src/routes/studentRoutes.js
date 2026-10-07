import { Router } from 'express';
import { getStudents, getStudentById } from '../controllers/userController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';

const router = Router();

/**
 * @route   GET /api/students
 * @desc    Get list of students with search and filter (Req 6, 7, 8)
 * @access  Protected (Coordinator, Administrator)
 */
router.get('/', requireAuth, requireRole(ROLES.COORDINATOR, ROLES.ADMINISTRATOR), getStudents);

/**
 * @route   GET /api/students/:id
 * @desc    Get full details for a specific student (Req 9)
 * @access  Protected (Coordinator, Administrator)
 */
router.get('/:id', requireAuth, requireRole(ROLES.COORDINATOR, ROLES.ADMINISTRATOR), getStudentById);

export default router;
