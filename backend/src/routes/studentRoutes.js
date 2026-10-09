import { Router } from 'express';
import { getStudents, getStudentById } from '../controllers/userController.js';
import { assignAdvisor, getMyAdvisor } from '../controllers/studentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';

const router = Router();

/**
 * @route   GET /api/students/me/advisor
 * @desc    An advising student sees their assigned advisor's name and GUC email (Req 15)
 * @access  Protected (Student)
 */
router.get('/me/advisor', requireAuth, requireRole(ROLES.STUDENT), getMyAdvisor);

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

/**
 * @route   PUT /api/students/:id/advisor   { advisorEmail }
 * @desc    Assign or reassign an advisor to an advising student (Req 14)
 * @access  Protected (Coordinator)
 */
router.put('/:id/advisor', requireAuth, requireRole(ROLES.COORDINATOR), assignAdvisor);

export default router;
