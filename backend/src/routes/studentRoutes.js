import { Router } from 'express';
<<<<<<< HEAD
import * as E from '../constants/index.js';
import { assignAdvisor } from '../controllers/studentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.put('/:id/advisor', requireAuth, requireRole(E.ROLES.COORDINATOR), assignAdvisor);
=======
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
>>>>>>> origin/main

export default router;
