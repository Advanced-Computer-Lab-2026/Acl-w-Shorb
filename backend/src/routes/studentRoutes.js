import { Router } from 'express';
import { getStudents, getStudentById, getWorkflowDashboard } from '../controllers/userController.js';
import { assignAdvisor, getAdvisorFilterOptions, getMyAdvisor } from '../controllers/studentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';
import { getAcademicHistoryForStudent } from '../controllers/academicHistoryController.js';
import { getSchedulingPreferencesForStudent } from '../controllers/schedulingPreferenceController.js';

const router = Router();

/**
 * @route   GET /api/students/me/advisor
 * @desc    An advising student sees their assigned advisor's name and GUC email (Req 15)
 * @access  Protected (Student)
 */
router.get('/me/advisor', requireAuth, requireRole(ROLES.STUDENT), getMyAdvisor);

/**
 * @route   GET /api/students/advisor-options
 * @desc    Advisor filter choices for the student directory (Req 8, 52). Declared before /:id.
 * @access  Advisor, Coordinator, Administrator
 */
router.get('/advisor-options', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR), getAdvisorFilterOptions);

router.get('/workflow-dashboard', requireAuth, requireRole(ROLES.COORDINATOR, ROLES.ADMINISTRATOR), getWorkflowDashboard);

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
router.get('/:id/scheduling-preferences', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), getSchedulingPreferencesForStudent);

/**
 * @route   PUT /api/students/:id/advisor   { advisorEmail }
 * @desc    Assign or reassign an advisor to an advising student (Req 14)
 * @access  Protected (Coordinator)
 */
router.put('/:id/advisor', requireAuth, requireRole(ROLES.COORDINATOR), assignAdvisor);

export default router;
