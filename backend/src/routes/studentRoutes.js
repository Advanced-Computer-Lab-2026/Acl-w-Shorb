import { Router } from 'express';
import { getStudents, getStudentById, getWorkflowDashboard } from '../controllers/userController.js';
import { assignAdvisor, getAdvisorFilterOptions, getMyAdvisor } from '../controllers/studentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';
import { getAcademicHistoryForStudent } from '../controllers/academicHistoryController.js';
import { getSchedulingPreferencesForStudent } from '../controllers/schedulingPreferenceController.js';
import {
  deleteEligibleCourse, getMandatoryCourses, getStudentAdvisingProfile,
  deleteBachelorRegistration, postBachelorProject, postEligibleCourse, postMandatoryCourses,
} from '../controllers/advisingController.js';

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
 * @route   GET /api/students/:id/advising-profile?termId=
 * @desc    Advising reasons, calculated credit-hour allowance, schedule status, bachelor eligibility (Req 59)
 * @access  Advisor, Coordinator, Administrator (advising students only)
 */
router.get('/:id/advising-profile', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR), getStudentAdvisingProfile);

/**
 * @route   GET|POST /api/students/:id/advising-schedule/mandatory-courses   POST { courseIds, termId? }
 * @desc    Mandatory-course candidates for the draft term; add the selected ones to the draft (Req 61, 63)
 * @access  Advisor (in the advising system), Coordinator
 */
router.get('/:id/advising-schedule/mandatory-courses', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), getMandatoryCourses);
router.post('/:id/advising-schedule/mandatory-courses', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), postMandatoryCourses);

/**
 * @route   POST /api/students/:id/advising-schedule/courses { scheduleId, courseId }
 * @desc    Add an eligible non-mandatory course to the open advising draft (Req 71)
 * @access  Advisor (in the advising system), Coordinator
 */
router.post('/:id/advising-schedule/courses', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), postEligibleCourse);

/**
 * @route   DELETE /api/students/:id/advising-schedule/:scheduleId/courses/:itemId
 * @desc    Remove a non-mandatory eligible course from the open advising draft (Req 72)
 * @access  Advisor (in the advising system), Coordinator
 */
router.delete('/:id/advising-schedule/:scheduleId/courses/:itemId', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), deleteEligibleCourse);

/**
 * @route   POST /api/students/:id/advising-schedule/bachelor-project   { season: 'winter' | 'spring', termId? }
 * @desc    Add the bachelor project to an eligible student's draft (Req 60)
 * @access  Advisor (in the advising system), Coordinator
 */
router.post('/:id/advising-schedule/bachelor-project', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), postBachelorProject);

/**
 * @route   DELETE /api/students/:id/advising-schedule/bachelor-project/registration
 * @desc    Cancel the bachelor project registered for a later Winter / Spring term (Req 60)
 * @access  Advisor (in the advising system), Coordinator
 */
router.delete('/:id/advising-schedule/bachelor-project/registration', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), deleteBachelorRegistration);

/**
 * @route   PUT /api/students/:id/advisor   { advisorEmail }
 * @desc    Assign or reassign an advisor to an advising student (Req 14)
 * @access  Protected (Coordinator)
 */
router.put('/:id/advisor', requireAuth, requireRole(ROLES.COORDINATOR), assignAdvisor);

export default router;
